/**
 * Live checks against the real MakerWorld API (`npm run e2e`). Read-only and slow on purpose:
 * MakerWorld limits requests per IP address, so this file makes few calls with a pause between
 * them. Not part of `npm test`.
 */
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect } from "../helpers.js";

let s: Awaited<ReturnType<typeof connect>>;
beforeAll(async () => {
  s = await connect(null, { throttleMs: 1500 });
});
afterAll(async () => {
  await s?.close();
});

describe("live: public reads", () => {
  let modelId = 0;
  let creatorUid = 0;

  it("searches models", async () => {
    const res = await s.call("search_models", { query: "benchy", limit: 3 });
    expect(res.isError, res.text).toBeFalsy();
    expect(res.structured?.total).toBeGreaterThan(10);
    const first = res.structured?.models[0];
    expect(first.id).toBeGreaterThan(0);
    expect(first.url).toMatch(/^https:\/\/makerworld\.com\/en\/models\/\d+/);
    modelId = first.id;
    creatorUid = first.creator?.uid ?? 0;
  });

  it("filters by category, printer and print time", async () => {
    const res = await s.call("search_models", {
      category: "Toys & Games",
      printer: "A1 mini",
      max_print_minutes: 120,
      sort: "downloads",
      limit: 3,
    });
    expect(res.isError, res.text).toBeFalsy();
    expect(res.structured?.models.length).toBeGreaterThan(0);
  });

  it("reads a model with its print profiles", async () => {
    const res = await s.call("get_model", { model: modelId, profiles: 2 });
    expect(res.isError, res.text).toBeFalsy();
    const m = res.structured?.model;
    expect(m.id).toBe(modelId);
    expect(m.license).toBeTruthy();
    expect(m.profile_count).toBeGreaterThan(0);
    expect(m.profiles[0].printer).toBeTruthy();
  });

  it("reads the default print profile (cached model)", async () => {
    const res = await s.call("get_print_profile", { model: modelId });
    expect(res.isError, res.text).toBeFalsy();
    expect(res.structured?.profile.profile_id).toBeGreaterThan(0);
  });

  it("lists comments and ratings", async () => {
    const res = await s.call("list_comments", { model: modelId, kind: "comments", limit: 3 });
    expect(res.isError, res.text).toBeFalsy();
    expect(Array.isArray(res.structured?.comments)).toBe(true);
    // Comments name their author in a different field than ratings.
    expect(res.structured?.comments.some((c: { author?: { handle?: string } }) => c.author?.handle)).toBe(
      true,
    );
  });

  it("lists homepage sections and opens Trending", async () => {
    const sections = await s.call("browse_models");
    expect(sections.isError, sections.text).toBeFalsy();
    expect(sections.structured?.sections.map((x: { name: string }) => x.name)).toContain("Trending");
    const res = await s.call("browse_models", { section: "Trending", limit: 3 });
    expect(res.isError, res.text).toBeFalsy();
    expect(res.structured?.models.length).toBeGreaterThan(0);
  });

  it("reads the creator and their models", async () => {
    expect(creatorUid).toBeGreaterThan(0);
    const user = await s.call("get_user", { user: creatorUid });
    expect(user.isError, user.text).toBeFalsy();
    expect(user.structured?.user.handle).toBeTruthy();
    const byHandle = await s.call("list_user_models", { user: `@${user.structured?.user.handle}`, limit: 2 });
    expect(byHandle.isError, byHandle.text).toBeFalsy();
  });

  it("lists contests and collections", async () => {
    const contests = await s.call("list_contests", { limit: 2 });
    expect(contests.isError, contests.text).toBeFalsy();
    expect(contests.structured?.contests.length).toBeGreaterThan(0);
    const cols = await s.call("search_collections", { query: "gridfinity", limit: 2 });
    expect(cols.isError, cols.text).toBeFalsy();
  });
});

/**
 * Account checks, only with a token in the environment (`MAKERWORLD_TOKEN=… npm run e2e`). They
 * read; nothing is liked, saved, posted or rated. The download counts as one on MakerWorld and
 * therefore needs `MW_E2E_DOWNLOAD=1` on top.
 */
const token = process.env.MAKERWORLD_TOKEN?.trim();
describe.skipIf(!token)("live: account reads", () => {
  let a: Awaited<ReturnType<typeof connect>>;
  let dir: string;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "mw-e2e-"));
    a = await connect(null, { token, throttleMs: 1500, env: { MW_DOWNLOAD_DIR: dir } });
  });
  afterAll(async () => {
    await a?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("whoami names the account without its token or e-mail address", async () => {
    const res = await a.call("whoami");
    expect(res.isError, res.text).toBeFalsy();
    expect(res.structured?.user.uid).toBeGreaterThan(0);
    expect(JSON.stringify(res)).not.toContain(token as string);
    expect(res.text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });

  it("lists liked models and collections", async () => {
    const liked = await a.call("list_my_library", { limit: 3 });
    expect(liked.isError, liked.text).toBeFalsy();
    const collections = await a.call("list_my_library", { kind: "collections" });
    expect(collections.isError, collections.text).toBeFalsy();
  });

  it("opens the Following section as the account's following feed", async () => {
    const res = await a.call("browse_models", { section: "Following", limit: 2 });
    expect(res.isError, res.text).toBeFalsy();
  });

  // Model 40146 names a default profile it no longer lists: the download must still work.
  it.skipIf(process.env.MW_E2E_DOWNLOAD !== "1")("downloads a print profile", async () => {
    const res = await a.call("download_model", { model: 40146 });
    expect(res.isError, res.text).toBeFalsy();
    expect(statSync(res.structured?.path as string).size).toBeGreaterThan(1000);
    expect(JSON.stringify(res)).not.toContain("makerworld.bblmw.com/makerworld/model/");
  });
});
