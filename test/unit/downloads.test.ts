import { describe, expect, it } from "vitest";
import { flatFiles, isDownloadHost, safeFileName } from "../../src/tools/downloads.js";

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
    expect(safeFileName("a".repeat(400), "x")).toHaveLength(180);
  });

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
