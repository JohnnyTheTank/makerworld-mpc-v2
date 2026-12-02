/** Lists that must agree with each other: a typo in one of them fails silently otherwise. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCOUNT_TOOLS, CONFIRMED_TOOLS, TOOL_GROUPS } from "../../src/tools/groups.js";
import { OUTPUT_SHAPES } from "../../src/tools/output.js";
import { connect, fakeApi } from "../helpers.js";

const root = new URL("../../", import.meta.url);
const readJson = (file: string) => JSON.parse(readFileSync(new URL(file, root), "utf8"));

describe("tool lists", () => {
  it("name registered tools only, and every registered tool is in a group", async () => {
    const s = await connect(null, { token: "tok-123456" });
    try {
      const registered = new Set((await s.client.listTools()).tools.map((t) => t.name));
      const grouped = new Set(TOOL_GROUPS.flatMap((g) => g.tools));
      expect(
        [...registered].filter((t) => !grouped.has(t)),
        "tools in no group",
      ).toEqual([]);
      expect(
        [...grouped].filter((t) => !registered.has(t)),
        "grouped tools that do not exist",
      ).toEqual([]);
      expect(
        Object.keys(OUTPUT_SHAPES).filter((t) => !registered.has(t)),
        "output shapes of no tool",
      ).toEqual([]);
      expect(
        CONFIRMED_TOOLS.filter((t) => !ACCOUNT_TOOLS.has(t)),
        "confirmed tools outside the account groups",
      ).toEqual([]);
    } finally {
      await s.close();
    }
  });
});

describe("tool inputs", () => {
  it("every tool rejects an unknown argument before it sends a request", async () => {
    const api = fakeApi([]);
    const s = await connect(api, { token: "tok-123456" });
    try {
      for (const { name } of (await s.client.listTools()).tools) {
        const res = await s.call(name, { __unknown_argument: 1 });
        expect(res.isError, name).toBe(true);
        expect(res.text, name).toContain('unknown argument "__unknown_argument"');
      }
      expect(api.calls, "requests to MakerWorld").toEqual([]);
    } finally {
      await s.close();
    }
  });

  it("an unknown argument comes with the closest known one", async () => {
    const s = await connect(fakeApi([]));
    try {
      const res = await s.call("search_models", { query: "clip", limt: 3 });
      expect(res.isError).toBe(true);
      expect(res.text).toContain('Did you mean "limit"?');
    } finally {
      await s.close();
    }
  });
});

describe("version", () => {
  it("is the same in package.json, server.json and the newest CHANGELOG heading", () => {
    const { version } = readJson("package.json");
    const server = readJson("server.json");
    expect(server.version).toBe(version);
    for (const p of server.packages ?? []) expect(p.version, p.identifier).toBe(version);
    const changelog = readFileSync(new URL("CHANGELOG.md", root), "utf8");
    expect(changelog.match(/^## (\d+\.\d+\.\d+)/m)?.[1]).toBe(version);
  });
});
