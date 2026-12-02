import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";
import { didYouMean } from "../../src/lib/text.js";
import { MakerWorldApiError } from "../../src/mw/client.js";
import { ACCOUNT_TOOLS, TOOL_GROUPS, toolKind, toolSummary } from "../../src/tools/groups.js";
import {
  bullet,
  InputError,
  paging,
  pagingLine,
  parseModelId,
  parseProfileIdFromUrl,
  toolError,
} from "../../src/tools/util.js";

describe("model references", () => {
  it("accepts ids and MakerWorld URLs", () => {
    expect(parseModelId(40146)).toBe(40146);
    expect(parseModelId(" 40146 ")).toBe(40146);
    expect(parseModelId("https://makerworld.com/en/models/40146-benchy?from=search#profileId-1")).toBe(40146);
    expect(parseModelId("makerworld.com/de/models/7")).toBe(7);
    expect(parseModelId("/en/models/8-x")).toBe(8);
    expect(parseModelId("40146-benchy-test-boat")).toBe(40146);
  });

  it("rejects everything else", () => {
    for (const bad of ["benchy", "https://example.com/models/5", "-3", "0", "1e3", "../../etc/passwd"])
      expect(() => parseModelId(bad), bad).toThrow(InputError);
  });

  it("reads the profile from a URL fragment", () => {
    expect(parseProfileIdFromUrl("https://makerworld.com/en/models/1#profileId-555")).toBe(555);
    expect(parseProfileIdFromUrl("https://makerworld.com/en/models/1")).toBeUndefined();
    expect(parseProfileIdFromUrl(1)).toBeUndefined();
  });
});

describe("paging and text helpers", () => {
  it("computes the next offset", () => {
    expect(paging(100, 0, 10)).toEqual({ total: 100, next_offset: 10 });
    expect(paging(10, 0, 10).next_offset).toBeNull();
    expect(pagingLine(3254, 0, 2, "models")).toBe("Models 1–2 of 3,254. More: offset 2.");
    expect(pagingLine(0, 0, 0, "models")).toMatch(/No models/);
  });

  it("skips empty bullet lines", () => {
    expect(bullet(["a", false, undefined, 0, null, "b"])).toBe("- a\n- b");
  });

  it("suggests close names", () => {
    expect(didYouMean("Trendng", ["Trending", "Toys & Games"])).toContain("Trending");
  });
});

describe("toolError", () => {
  it("explains API errors and hides internals of unknown ones", () => {
    const api = toolError(
      new MakerWorldApiError(404, "/design-service/design/5", "MakerWorld answered HTTP 404."),
    );
    expect(api.isError).toBe(true);
    expect(JSON.stringify(api.content)).toContain("HTTP 404");
    const input = toolError(new InputError("Pass a model id."));
    expect(JSON.stringify(input.content)).toContain("Pass a model id.");
  });
});

describe("tool groups", () => {
  it("lists every tool once", () => {
    const names = TOOL_GROUPS.flatMap((g) => g.tools);
    expect(new Set(names).size).toBe(names.length);
    for (const name of ACCOUNT_TOOLS) expect(names).toContain(name);
  });

  it("derives kind and summary", () => {
    expect(toolKind("search_models", { readOnlyHint: true })).toBe("read");
    expect(toolKind("x", { readOnlyHint: false })).toBe("write");
    expect(toolSummary("MakerWorld: search models. More text.")).toBe("Search models.");
  });
});

describe("loadConfig", () => {
  it("reads the environment and expands ~", () => {
    const c = loadConfig({
      MAKERWORLD_TOKEN: " tok ",
      MW_DOWNLOAD_DIR: "~/prints",
      MW_REQUEST_TIMEOUT_MS: "5000",
      MW_MIN_REQUEST_INTERVAL_MS: "abc",
      MW_REQUIRE_ELICITATION: "true",
    });
    expect(c.token).toBe("tok");
    expect(c.downloadDir).toMatch(/\/prints$/);
    expect(c.downloadDir).not.toContain("~");
    expect(c.requestTimeoutMs).toBe(5000);
    expect(c.minRequestIntervalMs).toBeUndefined();
    expect(c.requireElicitation).toBe(true);
    expect(c.version).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("has defaults without any variable", () => {
    const c = loadConfig({});
    expect(c.token).toBeUndefined();
    expect(c.downloadDir).toMatch(/Downloads\/makerworld$/);
    expect(c.configDir).toMatch(/makerworld-mcp$/);
  });
});
