/** Tool input schemas report unknown arguments instead of dropping them. */
import { describe, expect, it } from "vitest";
import * as z from "zod/v4";
import { findUnknownKeys, toolInput, unknownKeyMessage } from "../../src/tools/input.js";

const schema = z.object({
  query: z.string(),
  limit: z.number().int().optional(),
  sort: z.enum(["new", "hot"]).default("hot"),
  files: z.array(z.object({ path: z.string() })).optional(),
});

describe("findUnknownKeys", () => {
  it("names unknown keys with the names their object accepts", () => {
    expect(findUnknownKeys(schema, { query: "clip", limt: 3 })).toEqual([
      { path: [], key: "limt", known: ["query", "limit", "sort", "files"] },
    ]);
  });

  it("looks into arrays of objects and through optional and default wrappers", () => {
    expect(findUnknownKeys(schema, { query: "x", files: [{ path: "a" }, { pth: "b" }] })).toEqual([
      { path: ["files", 1], key: "pth", known: ["path"] },
    ]);
  });

  it("does not take inherited names for fields", () => {
    expect(findUnknownKeys(schema, { query: "x", toString: 1 }).map((u) => u.key)).toEqual(["toString"]);
  });

  it("accepts any key where the object has a catchall", () => {
    expect(findUnknownKeys(z.object({ a: z.string() }).catchall(z.unknown()), { a: "x", b: 1 })).toEqual([]);
  });

  it("reports at most ten keys", () => {
    const many = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${i}`, i]));
    expect(findUnknownKeys(schema, { query: "x", ...many })).toHaveLength(10);
  });
});

describe("unknownKeyMessage", () => {
  it("suggests the closest name", () => {
    expect(unknownKeyMessage({ path: [], key: "limt", known: ["query", "limit"] })).toBe(
      'unknown argument "limt" (it would be ignored). Did you mean "limit"?',
    );
  });

  it("lists all names when none is close, and says when there are none", () => {
    expect(unknownKeyMessage({ path: [], key: "zzzzzz", known: ["query", "limit"] })).toContain(
      "Known arguments: query, limit.",
    );
    expect(unknownKeyMessage({ path: [], key: "x", known: [] })).toContain("takes no arguments");
  });
});

describe("toolInput", () => {
  const input = toolInput(schema);

  it("validates and transforms like the schema when every key is known", async () => {
    const res = await input["~standard"].validate({ query: "clip", limit: 3 });
    expect(res).toEqual({ value: { query: "clip", limit: 3, sort: "hot" } });
  });

  it("adds an issue per unknown key to the schema's own issues", async () => {
    const res = await input["~standard"].validate({ limt: 3 });
    const messages = ("issues" in res ? (res.issues ?? []) : []).map((i) => i.message);
    expect(messages[0]).toContain('unknown argument "limt"');
    expect(messages.slice(1).join(" ")).toMatch(/expected string/i);
  });

  it("shows the schema's own JSON Schema", () => {
    const shown = input["~standard"].jsonSchema.input({ target: "draft-2020-12" });
    expect(shown).toEqual(schema["~standard"].jsonSchema.input({ target: "draft-2020-12" }));
  });
});
