/**
 * Downloads to the user's disk. Local servers only: a hosted server has no account and no disk of
 * the user's.
 *
 * MakerWorld answers a download call with a signed URL on its CDN. The file is fetched from there
 * (Bambu Lab hosts only, https only, no redirects), limited in size and written below the download
 * folder. The signed URL never leaves this module.
 */
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { basename, join, resolve, sep } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import * as z from "zod/v4";
import { didYouMean } from "../lib/text.js";
import { type FetchLike, MakerWorldApiError } from "../mw/client.js";
import { fileSize, modelUrl } from "../mw/mappers.js";
import type { ModelFile } from "../mw/types.js";
import { requireAccount } from "./account.js";
import {
  bullet,
  InputError,
  modelRef,
  parseModelId,
  parseProfileIdFromUrl,
  safe,
  type ToolEnv,
  text,
} from "./util.js";

/** Hosts MakerWorld serves files from. */
const DOWNLOAD_HOSTS = [".bblmw.com", ".bambulab.com", ".bambulab.cn"];

export function isDownloadHost(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && DOWNLOAD_HOSTS.some((h) => u.hostname.endsWith(h));
  } catch {
    return false;
  }
}

/** A file name that is safe inside the download folder: no path parts, no control characters. */
export function safeFileName(name: string | undefined, fallback: string): string {
  const cleaned = basename((name ?? "").replace(/\\/g, "/"))
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed
    .replace(/[\u0000-\u001f<>:"|?*]/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 180);
  return cleaned || fallback;
}

interface FlatFile {
  name: string;
  key?: string;
  size?: number;
}

/** The creator's model files without their folders. */
export function flatFiles(files: ModelFile[] | undefined | null, prefix = ""): FlatFile[] {
  return (files ?? []).flatMap((f) => {
    const name = `${prefix}${f.modelName ?? ""}`;
    if (f.isDir || f.children?.length) return flatFiles(f.children, `${name}/`);
    return f.modelName ? [{ name, key: f.unikey || undefined, size: f.modelSize }] : [];
  });
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

/** `name.ext`, or `name (2).ext` … when that exists and must be kept. */
async function freePath(dir: string, name: string, overwrite: boolean): Promise<string> {
  const first = join(dir, name);
  if (overwrite || !(await exists(first))) return first;
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let i = 2; i < 1000; i++) {
    const candidate = join(dir, `${stem} (${i})${ext}`);
    if (!(await exists(candidate))) return candidate;
  }
  throw new InputError(`Too many files named ${name} in ${dir}. Pass overwrite: true or tidy the folder.`);
}

const foreignHost = () =>
  new MakerWorldApiError(
    502,
    "",
    "MakerWorld answered with a download address outside its own file servers; nothing was downloaded.",
  );

export interface SavedFile {
  path: string;
  bytes: number;
}

/** Fetches a signed URL into `target`. Partial files are removed on failure. */
export async function saveDownload(
  fetchImpl: FetchLike,
  url: string,
  target: string,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<SavedFile> {
  if (!isDownloadHost(url)) throw foreignHost();
  const res = await fetchImpl(url, { redirect: "error", signal });
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => undefined);
    throw new MakerWorldApiError(
      res.status,
      "",
      `The file server answered HTTP ${res.status}. Download links are valid for a short time only; call the tool again.`,
    );
  }
  const tooBig = () =>
    new MakerWorldApiError(
      413,
      "",
      `The file is larger than the download limit of ${fileSize(maxBytes)} (MW_MAX_DOWNLOAD_MB); nothing was kept.`,
    );
  if (Number(res.headers.get("content-length") ?? 0) > maxBytes) {
    await res.body.cancel().catch(() => undefined);
    throw tooBig();
  }
  const part = `${target}.part`;
  let bytes = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      bytes += chunk.length;
      done(bytes > maxBytes ? tooBig() : null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(res.body as never), counter, createWriteStream(part), { signal });
    await rename(part, target);
  } catch (e) {
    await rm(part, { force: true });
    throw e;
  }
  return { path: target, bytes };
}

export function registerDownloadTools(env: ToolEnv) {
  const { server, config } = env;

  server.registerTool(
    "download_model",
    {
      title: "Download model",
      description:
        "MakerWorld: download a file of a model to this computer and return its path. Without file: the 3MF of a print profile (profile_id, default: the model's default profile), ready to open in Bambu Studio or OrcaSlicer. With file: one of the creator's model files (STL, STEP, …) by its name from get_model. Counts as a download on MakerWorld. Needs the signed-in account.",
      inputSchema: z.object({
        model: modelRef,
        profile_id: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Print profile; default: the model's default profile."),
        file: z.string().min(1).max(300).optional().describe("Name of a model file as listed by get_model."),
        overwrite: z
          .boolean()
          .optional()
          .describe("Replace an existing file of the same name (default: keep both)."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    safe(async (a, ctx) => {
      const c = requireAccount(env.client());
      const signal = ctx.mcpReq.signal;
      const id = parseModelId(a.model);
      const design = await c.design(id, signal);
      const title = design.title?.trim() || `model ${id}`;

      let info: { name?: string; url?: string };
      let fallbackName: string;
      let what: string;
      if (a.file !== undefined) {
        const files = flatFiles(design.designExtension?.model_files);
        const wanted = a.file.trim().toLowerCase();
        const file =
          files.find((f) => f.name.toLowerCase() === wanted) ??
          files.find((f) => basename(f.name).toLowerCase() === wanted);
        if (!file)
          throw new InputError(
            `"${title}" has no model file named "${a.file}".${didYouMean(
              a.file,
              files.map((f) => f.name),
            )} Files: ${
              files
                .map((f) => f.name)
                .slice(0, 30)
                .join(", ") || "none"
            }.`,
          );
        if (!file.key)
          throw new InputError(
            `MakerWorld offers no download for "${file.name}". Download a print profile instead (omit file).`,
          );
        info = await c.modelFileDownload(id, file.key, signal);
        fallbackName = basename(file.name);
        what = `model file ${file.name}`;
      } else {
        const instances = design.instances ?? [];
        const profileId =
          a.profile_id ?? parseProfileIdFromUrl(a.model) ?? design.defaultInstanceId ?? instances[0]?.id;
        if (!profileId)
          throw new InputError(`"${title}" has no print profile. Pass file to download a model file.`);
        const instance = instances.find((i) => i.id === profileId);
        if (instances.length && !instance)
          throw new InputError(
            `"${title}" has no print profile ${profileId}. Profiles: ${instances.map((i) => i.id).join(", ")}.`,
          );
        info = await c.profileDownload(profileId, signal);
        fallbackName = `${id}-profile-${profileId}.3mf`;
        what = `print profile ${profileId}${instance?.title ? ` "${instance.title}"` : ""}`;
      }
      if (!info.url)
        throw new MakerWorldApiError(
          502,
          "",
          "MakerWorld returned no download link. The model may cost points or be exclusive to members; open it on makerworld.com.",
        );

      // Checked before anything is created on disk.
      if (!isDownloadHost(info.url)) throw foreignHost();

      const root = resolve(config.downloadDir);
      const dir = join(root, safeFileName(`${id}-${design.slug ?? ""}`.replace(/-$/, ""), String(id)));
      // The folder and file names come from MakerWorld: they must stay below the download folder.
      if (!dir.startsWith(root + sep))
        throw new InputError("The download folder could not be built for this model.");
      await mkdir(dir, { recursive: true });
      const target = await freePath(
        dir,
        safeFileName(info.name, safeFileName(fallbackName, `${id}.bin`)),
        !!a.overwrite,
      );
      if (!target.startsWith(dir + sep))
        throw new InputError("The file name of this download is not usable.");
      const saved = await saveDownload(c.fetchImpl, info.url, target, config.maxDownloadBytes, signal);

      const license = design.license || undefined;
      return text(
        [
          `Downloaded ${what} of "${title}" (${fileSize(saved.bytes) ?? "0 B"}).`,
          bullet([
            `File: ${saved.path}`,
            `Model: ${modelUrl(id, design.slug)}`,
            license && `License: ${license}. The license decides what the file may be used for.`,
          ]),
        ].join("\n"),
        {
          structuredContent: {
            path: saved.path,
            bytes: saved.bytes,
            model_id: id,
            title,
            license,
            url: modelUrl(id, design.slug),
          },
        },
      );
    }),
  );
}
