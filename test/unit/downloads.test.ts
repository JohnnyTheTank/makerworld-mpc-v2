import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MakerWorldApiError } from "../../src/mw/client.js";
import { flatFiles, isDownloadHost, safeFileName, saveDownload } from "../../src/tools/downloads.js";

describe("download helpers", () => {
  it("accepts only https addresses on Bambu Lab hosts", () => {
    expect(isDownloadHost("https://makerworld.bblmw.com/a/b.3mf?x=1")).toBe(true);
    expect(isDownloadHost("https://public-cdn.bambulab.com/a.stl")).toBe(true);
    for (const url of [
      "http://makerworld.bblmw.com/a.3mf",
      "https://bblmw.com.example.org/a.3mf",
      "https://examplebblmw.com/a.3mf",
      "https://127.0.0.1/a.3mf",
      "https://user@evil.example/?.bblmw.com",
      "ftp://makerworld.bblmw.com/a",
      "not a url",
      "",
    ])
      expect(isDownloadHost(url), url).toBe(false);
  });

  it("makes file names safe for the download folder", () => {
    expect(safeFileName("Benchy A1.3mf", "x")).toBe("Benchy A1.3mf");
    expect(safeFileName("../../etc/passwd", "x")).toBe("passwd");
    expect(safeFileName("..\\..\\boot.ini", "x")).toBe("boot.ini");
    expect(safeFileName("...hidden", "x")).toBe("hidden");
    expect(safeFileName('a<b>:"c"|d?*\u0000.stl', "x")).toBe("a_b___c__d___.stl");
    expect(safeFileName("", "fallback.3mf")).toBe("fallback.3mf");
    expect(safeFileName(undefined, "fallback.3mf")).toBe("fallback.3mf");
    expect(safeFileName("..", "fallback.3mf")).toBe("fallback.3mf");
    expect(safeFileName("a".repeat(400), "x")).toHaveLength(200);
  });

  it("keeps names short in bytes, keeps the extension and avoids Windows device names", () => {
    const long = safeFileName(`${"模型".repeat(200)}.3mf`, "x");
    expect(long.endsWith(".3mf")).toBe(true);
    expect(Buffer.byteLength(long)).toBeLessThanOrEqual(200);
    expect(long).not.toContain("\uFFFD");
    expect(safeFileName(" .zshrc", "x")).toBe("zshrc");
    expect(safeFileName("CON.stl", "x")).toBe("_CON.stl");
    expect(safeFileName("nul", "x")).toBe("_nul");
    expect(safeFileName("model.stl. ", "x")).toBe("model.stl");
  });
});

describe("saveDownload", () => {
  const URL = "https://makerworld.bblmw.com/f/file.stl?sig=secret";
  const body = (text: string) => async () => new Response(text, { status: 200 });
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "mw-dl-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("never overwrites a file unless asked, also when two downloads race", async () => {
    const target = join(dir, "a.stl");
    await writeFile(target, "old");
    const [x, y] = await Promise.all([
      saveDownload(body("one"), URL, target, 1000),
      saveDownload(body("two"), URL, target, 1000),
    ]);
    expect(new Set([x.path, y.path])).toEqual(new Set([join(dir, "a (2).stl"), join(dir, "a (3).stl")]));
    expect(await readFile(target, "utf8")).toBe("old");
    expect((await readdir(dir)).sort()).toEqual(["a (2).stl", "a (3).stl", "a.stl"]);
    const replaced = await saveDownload(body("new"), URL, target, 1000, undefined, { overwrite: true });
    expect(replaced.path).toBe(target);
    expect(await readFile(target, "utf8")).toBe("new");
  });

  it("gives up on a stalled file server and leaves no partial file", async () => {
    const stalled = async () =>
      new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode("x")) }));
    const e = await saveDownload(stalled, URL, join(dir, "b.stl"), 1000, undefined, { stallMs: 50 }).catch(
      (err) => err,
    );
    expect(e).toBeInstanceOf(MakerWorldApiError);
    expect(e.message).toContain("sent nothing");
    expect(await readdir(dir)).toEqual([]);
  });

  it("explains network errors without the signed address", async () => {
    const failing = async () => {
      throw new TypeError("fetch failed", { cause: Object.assign(new Error(URL), { code: "ECONNRESET" }) });
    };
    const e = await saveDownload(failing, URL, join(dir, "c.stl"), 1000).catch((err) => err);
    expect(e).toBeInstanceOf(MakerWorldApiError);
    expect(e.message).toContain("ECONNRESET");
    expect(e.message).not.toContain("secret");
  });
});

describe("download helpers (files)", () => {
  it("flattens model files with their folders", () => {
    expect(
      flatFiles([
        { modelName: "a.3mf", unikey: "k1", modelSize: 5 },
        {
          modelName: "parts",
          isDir: true,
          children: [{ modelName: "b.stl", unikey: "k2" }, { modelName: "" }],
        },
      ]),
    ).toEqual([
      { name: "a.3mf", key: "k1", size: 5 },
      { name: "parts/b.stl", key: "k2", size: undefined },
    ]);
    expect(flatFiles(null)).toEqual([]);
  });
});
