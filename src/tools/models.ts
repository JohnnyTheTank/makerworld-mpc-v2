/** One model in depth: details, print profiles, related models, comments and ratings. */
import type { CallToolResult } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { withTimeout } from "../lib/abort.js";
import type { MakerWorldClient } from "../mw/client.js";
import { commentSummary, modelDetail, modelSummary, profileDetail, thumbnail } from "../mw/mappers.js";
import { commentLine, modelList, modelText, profileText, UNTRUSTED } from "./format.js";
import {
  InputError,
  limitArg,
  modelRef,
  offsetArg,
  paging,
  pagingLine,
  parseModelId,
  parseProfileIdFromUrl,
  READ,
  safe,
  type ToolEnv,
  text,
} from "./util.js";

const IMAGE_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_TIMEOUT_MS = 15_000;

/** The model's cover as a small JPEG, or undefined when it cannot be fetched (never an error). */
export async function coverImage(
  c: MakerWorldClient,
  url: string | undefined,
  signal?: AbortSignal,
): Promise<{ data: string; mimeType: string } | undefined> {
  const small = thumbnail(url, 640);
  if (!small) return undefined;
  let host: string;
  try {
    host = new URL(small).hostname;
  } catch {
    return undefined;
  }
  // Only MakerWorld's own image CDN is fetched: the URL comes from user-editable model data.
  if (!host.endsWith(".bblmw.com")) return undefined;
  try {
    const limit = withTimeout(signal, IMAGE_TIMEOUT_MS);
    const res = await c.fetchImpl(small, { signal: limit.signal, redirect: "error" });
    const mimeType = (res.headers.get("content-type") ?? "").split(";")[0]!.trim();
    if (!res.ok || !/^image\/(jpeg|png|webp|gif)$/.test(mimeType)) {
      await res.body?.cancel().catch(() => undefined);
      return undefined;
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length || bytes.length > IMAGE_MAX_BYTES) return undefined;
    return { data: Buffer.from(bytes).toString("base64"), mimeType };
  } catch (e) {
    if (signal?.aborted) throw e;
    return undefined;
  }
}

const COMMENT_KIND = { all: 0, comments: 1, ratings: 2 } as const;
const COMMENT_SORT = { top: 3, most_liked: 0, newest: 1, most_replies: 2 } as const;

export function registerModelTools(env: ToolEnv) {
  const { server } = env;

  server.registerTool(
    "get_model",
    {
      title: "Get model",
      description:
        "MakerWorld: one model with description, license, creator, counts, categories, tags, file list, image URLs and its print profiles (printer, print time, filament, rating). include_image adds the cover picture to the result.",
      inputSchema: z.object({
        model: modelRef,
        profiles: z
          .number()
          .int()
          .min(0)
          .max(30)
          .optional()
          .describe("How many print profiles to list (default 5, most downloaded first)."),
        description_chars: z
          .number()
          .int()
          .min(0)
          .max(20_000)
          .optional()
          .describe("Longest description to return (default 4000)."),
        include_image: z
          .boolean()
          .optional()
          .describe("true adds the cover image (a small JPEG) for looking at the model."),
      }),
      annotations: READ,
    },
    safe(async (a, ctx) => {
      const c = env.client();
      const signal = ctx.mcpReq.signal;
      const id = parseModelId(a.model);
      const raw = await c.design(id, signal);
      const model = modelDetail(raw, { maxChars: a.description_chars ?? 4000, profiles: a.profiles ?? 5 });
      const content: CallToolResult["content"] = [{ type: "text", text: modelText(model) }];
      if (a.include_image) {
        const image = await coverImage(c, model.cover, signal);
        if (image) content.push({ type: "image", ...image });
        else content.push({ type: "text", text: "The cover image could not be loaded." });
      }
      return { content, structuredContent: { model } };
    }),
  );

  server.registerTool(
    "get_print_profile",
    {
      title: "Get print profile",
      description:
        "MakerWorld: one print profile of a model (a sliced 3MF for a printer): printer and other printers it is sliced for, plates, print time, filaments, slicer settings, rating distribution and the uploader's notes. Without profile_id it returns the model's default profile.",
      inputSchema: z.object({
        model: modelRef,
        profile_id: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Profile id from get_model (the number after #profileId- in a URL)."),
      }),
      annotations: READ,
    },
    safe(async (a, ctx) => {
      const id = parseModelId(a.model);
      const raw = await env.client().design(id, ctx.mcpReq.signal);
      const instances = raw.instances ?? [];
      if (!instances.length) throw new InputError(`Model ${id} has no print profiles.`);
      const wanted = a.profile_id ?? parseProfileIdFromUrl(a.model) ?? raw.defaultInstanceId;
      const instance = instances.find((i) => i.id === wanted) ?? (a.profile_id ? undefined : instances[0]);
      if (!instance)
        throw new InputError(
          `Model ${id} has no print profile ${wanted}. Its profiles: ${instances
            .slice(0, 20)
            .map((i) => i.id)
            .join(", ")}${instances.length > 20 ? ", …" : ""}.`,
        );
      const profile = profileDetail(instance, raw.defaultInstanceId);
      return text(profileText(profile, raw.title), { structuredContent: { model_id: id, profile } });
    }),
  );

  server.registerTool(
    "list_related_models",
    {
      title: "List related models",
      description: "MakerWorld: models similar to a model, or the remixes made from it.",
      inputSchema: z.object({
        model: modelRef,
        relation: z.enum(["similar", "remixes"]).optional().describe("Default: similar."),
        limit: limitArg(50, 10),
        offset: offsetArg,
      }),
      annotations: READ,
    },
    safe(async (a, ctx) => {
      const c = env.client();
      const id = parseModelId(a.model);
      const limit = a.limit ?? 10;
      const offset = a.offset ?? 0;
      const res =
        a.relation === "remixes"
          ? await c.remixes(id, { limit, offset }, ctx.mcpReq.signal)
          : await c.relatedModels(id, { limit, offset }, ctx.mcpReq.signal);
      const models = (res.hits ?? []).map(modelSummary);
      const what = a.relation === "remixes" ? "remixes" : "similar models";
      return text(
        [pagingLine(res.total, offset, models.length, what), modelList(models, offset)]
          .filter(Boolean)
          .join("\n\n"),
        { structuredContent: { ...paging(res.total, offset, models.length), models } },
      );
    }),
  );

  server.registerTool(
    "list_comments",
    {
      title: "List comments and ratings",
      description:
        "MakerWorld: comments and print-profile ratings of a model, with stars, text, reported print issues, like and reply counts and the first replies.",
      inputSchema: z.object({
        model: modelRef,
        kind: z.enum(["all", "comments", "ratings"]).optional(),
        sort: z.enum(["top", "most_liked", "newest", "most_replies"]).optional().describe("Default: top."),
        limit: limitArg(30, 10),
        offset: offsetArg,
      }),
      annotations: READ,
    },
    safe(async (a, ctx) => {
      const id = parseModelId(a.model);
      const limit = a.limit ?? 10;
      const offset = a.offset ?? 0;
      const res = await env
        .client()
        .comments(
          id,
          { limit, offset, type: COMMENT_KIND[a.kind ?? "all"], sort: COMMENT_SORT[a.sort ?? "top"] },
          ctx.mcpReq.signal,
        );
      const comments = (res.hits ?? [])
        .map((h) => commentSummary(h))
        .filter((x): x is NonNullable<typeof x> => !!x);
      return text(
        [
          `${pagingLine(res.total, offset, comments.length, "comments")} ${UNTRUSTED}`,
          comments.map((x, i) => commentLine(x, offset + i + 1)).join("\n"),
        ]
          .filter(Boolean)
          .join("\n\n"),
        { structuredContent: { ...paging(res.total, offset, comments.length), model_id: id, comments } },
      );
    }),
  );
}
