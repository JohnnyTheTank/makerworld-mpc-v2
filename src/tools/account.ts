/** The signed-in account: who it is, what it published, what it liked and saved. */
import * as z from "zod/v4";
import { readStoredToken } from "../mw/auth.js";
import { LOGIN_HINT, MakerWorldApiError, type MakerWorldClient } from "../mw/client.js";
import { day, modelSummary, oneLine, profileSummary, userDetail } from "../mw/mappers.js";
import type { MyCollection, MyRating } from "../mw/types.js";
import { modelLine, profileLine, userText } from "./format.js";
import { toolInput } from "./input.js";
import { bullet, limitArg, listResult, n, offsetArg, READ, safe, type ToolEnv, text } from "./util.js";

/** Stops a tool before its first request when the server has no account. */
export function requireAccount(c: MakerWorldClient): MakerWorldClient {
  if (!c.authenticated) throw new MakerWorldApiError(401, "", LOGIN_HINT);
  return c;
}

export interface MyCollectionSummary {
  id: number;
  title?: string;
  models?: number;
  private?: boolean;
  is_default?: boolean;
}

export function myCollectionSummary(c: MyCollection): MyCollectionSummary {
  return {
    id: c.id ?? 0,
    title: oneLine(c.title),
    models: c.designCnt,
    private: c.status === 1 || undefined,
    is_default: c.isDefault || undefined,
  };
}

export interface MyRatingSummary {
  rating_id: number;
  model_id?: number;
  model?: string;
  profile_id?: number;
  profile?: string;
  stars?: number;
  text?: string;
  printed?: boolean;
  /** No stars yet: MakerWorld waits for this rating. */
  pending?: boolean;
  date?: string;
}

export function myRatingSummary(r: MyRating): MyRatingSummary {
  return {
    rating_id: r.id ?? 0,
    model_id: r.designId || r.design?.id || undefined,
    model: oneLine(r.design?.title),
    profile_id: r.instanceId || r.instance?.id || undefined,
    profile: oneLine(r.instance?.title),
    stars: r.score || undefined,
    text: r.content?.trim() || undefined,
    printed: r.score ? r.successPrinted : undefined,
    pending: !r.score || undefined,
    date: day(r.latestEditTime || r.createTime),
  };
}

export function registerAccountTools(env: ToolEnv) {
  const { server } = env;

  server.registerTool(
    "whoami",
    {
      title: "Who am I",
      description:
        "MakerWorld: the signed-in account with name, handle, uid, points, boosts, follower and model counts, and the number of unread notifications.",
      inputSchema: toolInput(z.object({})),
      annotations: READ,
    },
    safe(async (_a, ctx) => {
      const c = requireAccount(env.client());
      const signal = ctx.mcpReq.signal;
      const me = await c.myProfile(signal);
      // The profile carries the account's e-mail address; it stays out of the result.
      const user = userDetail(me);
      const unread = await c.messageCount(signal).catch(() => undefined);
      const account = {
        points: me.point,
        boosts: me.boost,
        liked_models: me.myLikeCount,
        default_license: me.defaultLicense || undefined,
        unread_notifications: unread?.unreadTotal ?? unread?.total,
        // Only the date: the token itself never leaves the server. MAKERWORLD_TOKEN has no known expiry.
        token_expires: env.config.token
          ? undefined
          : readStoredToken(env.config.configDir)?.expiresAt?.slice(0, 10),
      };
      return text(
        [
          userText(user),
          "",
          bullet([
            account.points !== undefined && `Points: ${n(account.points)}`,
            account.boosts !== undefined && `Boosts to give: ${n(account.boosts)}`,
            account.liked_models !== undefined && `Liked models: ${n(account.liked_models)}`,
            account.default_license && `Default license for uploads: ${account.default_license}`,
            unread &&
              `Unread notifications: ${n(account.unread_notifications)} (comments ${n(unread.commentCount)}, models ${n(unread.designCount)}, system ${n(unread.systemCount)})`,
            account.token_expires &&
              `Sign-in valid until ${account.token_expires}; then run \`makerworld-mcp login\` again.`,
          ]),
        ].join("\n"),
        { structuredContent: { user, account } },
      );
    }),
  );

  server.registerTool(
    "list_my_models",
    {
      title: "List my models",
      description:
        "MakerWorld: the signed-in account's own uploads as a list: published models (kind: published, the default), drafts that are not yet public (drafts), or print profiles added to own or other people's models (print_profiles).",
      inputSchema: toolInput(
        z.object({
          kind: z.enum(["published", "drafts", "print_profiles"]).optional(),
          limit: limitArg(50, 20),
          offset: offsetArg,
        }),
      ),
      annotations: READ,
    },
    safe(async (a, ctx) => {
      const c = requireAccount(env.client());
      const signal = ctx.mcpReq.signal;
      const kind = a.kind ?? "published";
      const page = { limit: a.limit ?? 20, offset: a.offset ?? 0 };
      if (kind === "print_profiles") {
        const res = await c.myPrintProfiles(page, signal);
        const hits = res.hits ?? [];
        return listResult({
          page: { ...page, total: res.total, raw: hits.length },
          noun: "print profiles",
          items: hits.map((i) => profileSummary(i)),
          key: "profiles",
          line: (p, i) => `${i}. ${profileLine(p)}`,
          extra: { kind },
        });
      }
      const res =
        kind === "drafts" ? await c.myDrafts(page, signal) : await c.myPublished("ALL", page, signal);
      const hits = res.hits ?? [];
      return listResult({
        page: { ...page, total: res.total, raw: hits.length },
        noun: kind === "drafts" ? "drafts" : "published models",
        items: hits.map(modelSummary),
        key: "models",
        line: modelLine,
        extra: { kind },
      });
    }),
  );

  server.registerTool(
    "list_my_library",
    {
      title: "List my library",
      description:
        "MakerWorld: the signed-in account's library as a list: liked models (kind: liked, the default), own collections with their ids for save_to_collection (collections), recently viewed models (history), new models of followed creators (following), or given ratings and print profiles that wait for one, with ids for rate_print_profile (ratings).",
      inputSchema: toolInput(
        z.object({
          kind: z.enum(["liked", "collections", "history", "following", "ratings"]).optional(),
          limit: limitArg(50, 20),
          offset: offsetArg,
        }),
      ),
      annotations: READ,
    },
    safe(async (a, ctx) => {
      const c = requireAccount(env.client());
      const signal = ctx.mcpReq.signal;
      const kind = a.kind ?? "liked";
      const page = { limit: a.limit ?? 20, offset: a.offset ?? 0 };
      if (kind === "collections") {
        const res = await c.myCollections(page, signal);
        const hits = res.hits ?? [];
        return listResult({
          page: { ...page, total: res.total, raw: hits.length },
          noun: "collections",
          items: hits.map(myCollectionSummary),
          key: "collections",
          line: (x, i) =>
            `${i}. ${x.title ?? "(untitled)"} — collection ${x.id}${x.is_default ? " (default)" : ""}${x.private ? " · private" : ""} · ${n(x.models)} models`,
          extra: { kind },
        });
      }
      if (kind === "ratings") {
        const res = await c.myRatings(page, signal);
        const hits = res.hits ?? [];
        return listResult({
          page: { ...page, total: res.total, raw: hits.length },
          noun: "ratings",
          items: hits.map(myRatingSummary),
          key: "ratings",
          line: (r, i) =>
            `${i}. ${r.pending ? "Waiting for your rating" : `★ ${r.stars}`} — ${r.model ?? "model"} (id ${r.model_id ?? "?"}), profile ${r.profile_id ?? "?"}${r.profile ? ` "${r.profile}"` : ""} · rating ${r.rating_id}${r.date ? ` · ${r.date}` : ""}${r.text ? `\n   ${r.text}` : ""}`,
          extra: { kind },
        });
      }
      const res =
        kind === "history"
          ? await c.myHistory(page, signal).then((r) => ({
              total: r.total,
              raw: r.hits?.length ?? 0,
              hits: (r.hits ?? []).flatMap((h) => (h.design ? [h.design] : [])),
            }))
          : await (kind === "following" ? c.myFollowingFeed(page, signal) : c.myLikes(page, signal)).then(
              (r) => ({ total: r.total, raw: r.hits?.length ?? 0, hits: r.hits ?? [] }),
            );
      return listResult({
        page: { ...page, total: res.total, raw: res.raw },
        noun: {
          liked: "liked models",
          history: "viewed models",
          following: "models of followed creators",
        }[kind],
        items: res.hits.map(modelSummary),
        key: "models",
        line: modelLine,
        extra: { kind },
      });
    }),
  );
}
