/** The signed-in account: who it is, what it published, what it liked and saved. Local servers only. */
import * as z from "zod/v4";
import { LOGIN_HINT, MakerWorldApiError, type MakerWorldClient } from "../mw/client.js";
import { day, modelSummary, profileSummary, userDetail } from "../mw/mappers.js";
import type { MyCollection, MyRating } from "../mw/types.js";
import { modelList, profileLine, userText } from "./format.js";
import {
  bullet,
  limitArg,
  n,
  offsetArg,
  paging,
  pagingLine,
  READ,
  safe,
  type ToolEnv,
  text,
} from "./util.js";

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
    title: c.title?.trim() || undefined,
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
    model: r.design?.title || undefined,
    profile_id: r.instanceId || r.instance?.id || undefined,
    profile: r.instance?.title || undefined,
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
      inputSchema: z.object({}),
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
      inputSchema: z.object({
        kind: z.enum(["published", "drafts", "print_profiles"]).optional(),
        limit: limitArg(50, 20),
        offset: offsetArg,
      }),
      annotations: READ,
    },
    safe(async (a, ctx) => {
      const c = requireAccount(env.client());
      const signal = ctx.mcpReq.signal;
      const kind = a.kind ?? "published";
      const page = { limit: a.limit ?? 20, offset: a.offset ?? 0 };
      if (kind === "print_profiles") {
        const res = await c.myPrintProfiles(page, signal);
        const profiles = (res.hits ?? []).map((i) => profileSummary(i));
        return text(
          [
            pagingLine(res.total, page.offset, profiles.length, "print profiles"),
            profiles.map((p, i) => `${page.offset + i + 1}. ${profileLine(p)}`).join("\n"),
          ]
            .filter(Boolean)
            .join("\n\n"),
          { structuredContent: { ...paging(res.total, page.offset, profiles.length), kind, profiles } },
        );
      }
      const res =
        kind === "drafts" ? await c.myDrafts(page, signal) : await c.myPublished("ALL", page, signal);
      const models = (res.hits ?? []).map(modelSummary);
      const noun = kind === "drafts" ? "drafts" : "published models";
      return text(
        [pagingLine(res.total, page.offset, models.length, noun), modelList(models, page.offset)]
          .filter(Boolean)
          .join("\n\n"),
        { structuredContent: { ...paging(res.total, page.offset, models.length), kind, models } },
      );
    }),
  );

  server.registerTool(
    "list_my_library",
    {
      title: "List my library",
      description:
        "MakerWorld: the signed-in account's library as a list: liked models (kind: liked, the default), own collections with their ids for save_to_collection (collections), recently viewed models (history), new models of followed creators (following), or given ratings and print profiles that wait for one, with ids for rate_print_profile (ratings).",
      inputSchema: z.object({
        kind: z.enum(["liked", "collections", "history", "following", "ratings"]).optional(),
        limit: limitArg(50, 20),
        offset: offsetArg,
      }),
      annotations: READ,
    },
    safe(async (a, ctx) => {
      const c = requireAccount(env.client());
      const signal = ctx.mcpReq.signal;
      const kind = a.kind ?? "liked";
      const page = { limit: a.limit ?? 20, offset: a.offset ?? 0 };
      if (kind === "collections") {
        const res = await c.myCollections(page, signal);
        const collections = (res.hits ?? []).map(myCollectionSummary);
        return text(
          [
            pagingLine(res.total, page.offset, collections.length, "collections"),
            collections
              .map(
                (x, i) =>
                  `${page.offset + i + 1}. ${x.title ?? "(untitled)"} — collection ${x.id}${x.is_default ? " (default)" : ""}${x.private ? " · private" : ""} · ${n(x.models)} models`,
              )
              .join("\n"),
          ]
            .filter(Boolean)
            .join("\n\n"),
          { structuredContent: { ...paging(res.total, page.offset, collections.length), kind, collections } },
        );
      }
      if (kind === "ratings") {
        const res = await c.myRatings(page, signal);
        const ratings = (res.hits ?? []).map(myRatingSummary);
        return text(
          [
            pagingLine(res.total, page.offset, ratings.length, "ratings"),
            ratings
              .map(
                (r, i) =>
                  `${page.offset + i + 1}. ${r.pending ? "Waiting for your rating" : `★ ${r.stars}`} — ${r.model ?? "model"} (id ${r.model_id ?? "?"}), profile ${r.profile_id ?? "?"}${r.profile ? ` "${r.profile}"` : ""} · rating ${r.rating_id}${r.date ? ` · ${r.date}` : ""}${r.text ? `\n   ${r.text}` : ""}`,
              )
              .join("\n"),
          ]
            .filter(Boolean)
            .join("\n\n"),
          { structuredContent: { ...paging(res.total, page.offset, ratings.length), kind, ratings } },
        );
      }
      const res =
        kind === "history"
          ? await c.myHistory(page, signal).then((r) => ({
              total: r.total,
              hits: (r.hits ?? []).flatMap((h) => (h.design ? [h.design] : [])),
            }))
          : kind === "following"
            ? await c.myFollowingFeed(page, signal)
            : await c.myLikes(page, signal);
      const models = (res.hits ?? []).map(modelSummary);
      const noun = {
        liked: "liked models",
        history: "viewed models",
        following: "models of followed creators",
      }[kind];
      return text(
        [pagingLine(res.total, page.offset, models.length, noun), modelList(models, page.offset)]
          .filter(Boolean)
          .join("\n\n"),
        { structuredContent: { ...paging(res.total, page.offset, models.length), kind, models } },
      );
    }),
  );
}
