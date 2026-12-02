/**
 * Public writing with the signed-in account: comments and ratings.
 *
 * Everything here is visible to other people under the user's name, so every tool shows the exact
 * text and asks for the user's confirmation first.
 */
import * as z from "zod/v4";
import type { MakerWorldClient } from "../mw/client.js";
import { dialogTitle, modelUrl } from "../mw/mappers.js";
import type { MyRating } from "../mw/types.js";
import { requireAccount } from "./account.js";
import { toolInput } from "./input.js";
import {
  bullet,
  confirmAction,
  declinedText,
  InputError,
  modelRef,
  notConfirmed,
  PUBLIC_WRITE,
  parseModelId,
  safe,
  type ToolEnv,
  text,
  userConfirmed,
} from "./util.js";

const quote = (s: string) =>
  s
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");

/** The account's rating entry of a print profile: MakerWorld creates it when the profile was downloaded or printed. */
async function findRating(
  c: MakerWorldClient,
  want: { ratingId?: number; profileId?: number },
  signal?: AbortSignal,
): Promise<MyRating | undefined> {
  const size = 50;
  for (let offset = 0; offset < 200; offset += size) {
    const res = await c.myRatings({ limit: size, offset }, signal);
    const hits = res.hits ?? [];
    const hit = hits.find((r) =>
      want.ratingId ? r.id === want.ratingId : (r.instanceId || r.instance?.id) === want.profileId,
    );
    if (hit) return hit;
    if (hits.length < size || (res.total !== undefined && offset + hits.length >= res.total)) break;
  }
  return undefined;
}

export function registerCommunityTools(env: ToolEnv) {
  const { server, config } = env;

  /** Runs the confirmation; returns what to answer when the action must not run (yet). */
  const confirm = (
    ctx: Parameters<typeof confirmAction>[1],
    message: string,
    cancelled: string,
    flag?: boolean,
  ) =>
    notConfirmed(
      confirmAction(server, ctx, message, flag, config.requireElicitation),
      declinedText(cancelled, config.requireElicitation),
      `${message}\n\nThis is public under the user's name. Show the user this text, and call again with user_confirmed: true only after they agreed.`,
    );

  server.registerTool(
    "post_comment",
    {
      title: "Post comment",
      description:
        "MakerWorld: post a public comment on a model with the signed-in account, or reply to a comment (reply_to: comment id from list_comments). Plain text. The comment appears under the user's name; the user is asked for confirmation. Show the user the exact text first.",
      inputSchema: toolInput(
        z.object({
          model: modelRef,
          text: z.string().trim().min(1).max(2000).describe("The comment, plain text."),
          reply_to: z.number().int().positive().optional().describe("Comment id to reply to."),
          user_confirmed: userConfirmed,
        }),
      ),
      annotations: PUBLIC_WRITE,
    },
    safe(async (a, ctx) => {
      const c = requireAccount(env.client());
      const signal = ctx.mcpReq.signal;
      const id = parseModelId(a.model);
      const design = await c.design(id, signal);
      const title = dialogTitle(design.title, `model ${id}`);
      const stop = confirm(
        ctx,
        `Post this public ${a.reply_to ? `reply to comment ${a.reply_to}` : "comment"} on "${title}" (${modelUrl(id, design.slug)})?\n\n${quote(a.text)}`,
        "The comment was not posted.",
        a.user_confirmed,
      );
      if (stop) return stop;
      const made = a.reply_to
        ? await c.replyToComment(a.reply_to, a.text, signal)
        : await c.postComment(id, a.text, signal);
      return text(
        [
          `Posted the ${a.reply_to ? "reply" : "comment"} on "${title}".`,
          bullet([
            made?.id ? `Comment id: ${made.id} (delete_comment removes it)` : undefined,
            `Model: ${modelUrl(id, design.slug)}`,
          ]),
        ].join("\n"),
        { structuredContent: { model_id: id, comment_id: made?.id ?? null, reply_to: a.reply_to ?? null } },
      );
    }),
  );

  server.registerTool(
    "rate_print_profile",
    {
      title: "Rate print profile",
      description:
        "MakerWorld: rate a print profile with 1–5 stars and an optional text, or change the account's rating. MakerWorld allows a rating only for profiles the account downloaded or printed; list_my_library (kind: ratings) lists them with rating_id. Pass rating_id, or profile_id. The rating is public under the user's name; the user is asked for confirmation.",
      inputSchema: toolInput(
        z.object({
          rating_id: z.number().int().positive().optional().describe("From list_my_library (kind: ratings)."),
          profile_id: z.number().int().positive().optional().describe("Print profile, instead of rating_id."),
          stars: z.number().int().min(1).max(5),
          text: z
            .string()
            .trim()
            .max(2000)
            .optional()
            .describe(
              "Public review text, plain text. Omit to keep the current text of a changed rating; an empty string removes it.",
            ),
          printed: z
            .boolean()
            .optional()
            .describe("The print succeeded (default: the current value of a changed rating, else true)."),
          user_confirmed: userConfirmed,
        }),
      ),
      annotations: PUBLIC_WRITE,
    },
    safe(async (a, ctx) => {
      const c = requireAccount(env.client());
      const signal = ctx.mcpReq.signal;
      if (!a.rating_id && !a.profile_id) throw new InputError("Pass rating_id or profile_id.");
      const rating = await findRating(c, { ratingId: a.rating_id, profileId: a.profile_id }, signal);
      if (!rating?.id)
        throw new InputError(
          a.rating_id
            ? `The account has no rating ${a.rating_id}. list_my_library (kind: ratings) lists them.`
            : `MakerWorld offers the account no rating for print profile ${a.profile_id}. A profile can be rated after it was downloaded or printed with this account; list_my_library (kind: ratings) lists the ones that can.`,
        );
      if (rating.userCanRating === false)
        throw new InputError(
          `MakerWorld does not let the account rate this print profile (rating ${rating.id}).`,
        );
      const ratedProfile = rating.instanceId || rating.instance?.id;
      if (a.rating_id && a.profile_id && ratedProfile && ratedProfile !== a.profile_id)
        throw new InputError(
          `Rating ${rating.id} belongs to print profile ${ratedProfile}, not ${a.profile_id}. Pass only one of them.`,
        );
      // A PUT replaces the whole rating: keep what the user did not ask to change.
      const existing = rating.score ? rating : undefined;
      const content = a.text ?? existing?.content ?? "";
      const printed = a.printed ?? existing?.successPrinted ?? true;
      const what = `print profile ${rating.instance?.title ? `"${dialogTitle(rating.instance.title, "")}" ` : ""}of "${dialogTitle(rating.design?.title, `model ${rating.designId ?? "?"}`)}"`;
      const stars = "★".repeat(a.stars) + "☆".repeat(5 - a.stars);
      const stop = confirm(
        ctx,
        `${rating.score ? `Change the public rating (now ${rating.score} stars)` : "Publish this rating"} for ${what}?\n\n${stars}${content ? `\n${quote(content)}` : ""}${printed ? "" : "\nPrint did not succeed."}`,
        "The rating was not saved.",
        a.user_confirmed,
      );
      if (stop) return stop;
      await c.updateRating(rating.id, { score: a.stars, content, successPrinted: printed }, signal);
      const modelId = rating.designId || rating.design?.id;
      return text(
        [
          `Saved ${a.stars} stars for ${what}.`,
          bullet([`Rating id: ${rating.id}`, modelId ? `Model: ${modelUrl(modelId)}` : undefined]),
        ].join("\n"),
        {
          structuredContent: {
            rating_id: rating.id,
            model_id: modelId ?? null,
            profile_id: ratedProfile || null,
            stars: a.stars,
          },
        },
      );
    }),
  );

  server.registerTool(
    "delete_comment",
    {
      title: "Delete comment",
      description:
        "MakerWorld: delete one of the signed-in account's own comments or replies (comment_id) or take back one of its ratings (rating_id). Cannot be undone, and a deleted rating cannot be given again for that print profile; the user is asked for confirmation.",
      inputSchema: toolInput(
        z.object({
          comment_id: z.number().int().positive().optional(),
          rating_id: z.number().int().positive().optional(),
          user_confirmed: userConfirmed,
        }),
      ),
      annotations: PUBLIC_WRITE,
    },
    safe(async (a, ctx) => {
      const c = requireAccount(env.client());
      const signal = ctx.mcpReq.signal;
      if (!a.comment_id === !a.rating_id)
        throw new InputError("Pass exactly one of comment_id and rating_id.");
      const what = a.comment_id ? `comment ${a.comment_id}` : `rating ${a.rating_id}`;
      // For a rating, show what the user is about to take back (comments have no lookup by id).
      const rating = a.rating_id ? await findRating(c, { ratingId: a.rating_id }, signal) : undefined;
      const shown = rating?.score
        ? `\n\n${"★".repeat(rating.score)}${"☆".repeat(Math.max(0, 5 - rating.score))} for print profile ${rating.instance?.title ? `"${dialogTitle(rating.instance.title, "")}" ` : ""}of "${dialogTitle(rating.design?.title, `model ${rating.designId ?? "?"}`)}"${rating.content ? `\n${quote(rating.content)}` : ""}`
        : "";
      const stop = confirm(
        ctx,
        `Delete the account's ${what} on MakerWorld? This cannot be undone.${a.rating_id ? " MakerWorld then offers no new rating for that print profile." : ""}${shown}`,
        `The ${a.comment_id ? "comment" : "rating"} was not deleted.`,
        a.user_confirmed,
      );
      if (stop) return stop;
      if (a.comment_id) await c.deleteComment(a.comment_id, signal);
      else await c.deleteRating(a.rating_id!, signal);
      return text(`Deleted ${what}.`, {
        structuredContent: {
          comment_id: a.comment_id ?? null,
          rating_id: a.rating_id ?? null,
          deleted: true,
        },
      });
    }),
  );
}
