/**
 * The Bambu Lab account token of a local server: where it comes from and how `makerworld-mcp login`
 * gets one.
 *
 * - `MAKERWORLD_TOKEN` wins. Otherwise the token file written by `login` is read.
 * - The token is the one the website keeps in its `token` cookie. It is valid for about three
 *   months and also opens the account's printers and cloud files, so the file is readable by the
 *   user only (0600) and the token never appears in tool results, errors or logs.
 * - Login uses the e-mail code flow of the Bambu Lab account API (no password is ever asked for).
 *   Accounts with two-factor authentication cannot finish it here; they use `MAKERWORLD_TOKEN`.
 */
import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { withTimeout } from "../lib/abort.js";
import { DEFAULT_BASE_URL, type FetchLike } from "./client.js";

export interface StoredToken {
  token: string;
  /** When the token stops working (ISO date), if the login answer said so. */
  expiresAt?: string;
  savedAt: string;
}

export const tokenFile = (configDir: string) => join(configDir, "token.json");

/** The stored token, or undefined when there is none, it is unreadable or it has expired. */
export function readStoredToken(configDir: string, now = Date.now()): StoredToken | undefined {
  try {
    const stored = JSON.parse(readFileSync(tokenFile(configDir), "utf8")) as Partial<StoredToken>;
    if (typeof stored.token !== "string" || !stored.token.trim()) return undefined;
    if (stored.expiresAt && Date.parse(stored.expiresAt) <= now) return undefined;
    return { token: stored.token.trim(), expiresAt: stored.expiresAt, savedAt: stored.savedAt ?? "" };
  } catch {
    return undefined;
  }
}

export function storeToken(
  configDir: string,
  token: string,
  expiresInSeconds?: number,
  now = Date.now(),
): string {
  mkdirSync(configDir, { recursive: true, mode: 0o700 });
  // `mode` above only applies to a new folder.
  chmodSync(configDir, 0o700);
  const file = tokenFile(configDir);
  const stored: StoredToken = {
    token,
    expiresAt: expiresInSeconds ? new Date(now + expiresInSeconds * 1000).toISOString() : undefined,
    savedAt: new Date(now).toISOString(),
  };
  // A new file with 0600 from the start, then renamed over the old one: the token is never readable
  // through the permissions of an existing file, and a crash leaves no half-written token file.
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    writeFileSync(tmp, `${JSON.stringify(stored, null, 1)}\n`, { mode: 0o600, flag: "wx" });
    renameSync(tmp, file);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
  return file;
}

/** Deletes the token file. Returns whether there was one. */
export function forgetToken(configDir: string): boolean {
  const had = readStoredToken(configDir, 0) !== undefined;
  rmSync(tokenFile(configDir), { force: true });
  return had;
}

/** The token a local server uses: the environment variable, else the token file. */
export function resolveToken(config: { token?: string; configDir: string }): string | undefined {
  return config.token ?? readStoredToken(config.configDir)?.token;
}

export class LoginError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LoginError";
  }
}

export interface LoginOptions {
  baseUrl?: string;
  fetch?: FetchLike;
  userAgent?: string;
  timeoutMs?: number;
}

const TOKEN_HINT =
  "Use the token of your browser session instead: sign in on makerworld.com, open the developer tools → Application → Cookies → makerworld.com, copy the value of the cookie named `token` and set it as MAKERWORLD_TOKEN.";

async function post(path: string, body: unknown, opts: LoginOptions): Promise<Record<string, unknown>> {
  const f = opts.fetch ?? globalThis.fetch.bind(globalThis);
  const limit = withTimeout(undefined, opts.timeoutMs ?? 30_000);
  let res: Response;
  try {
    res = await f(`${(opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": opts.userAgent ?? "makerworld-mcp",
      },
      body: JSON.stringify(body),
      signal: limit.signal,
    });
  } catch (e) {
    throw new LoginError(
      limit.timedOut()
        ? "The Bambu Lab account service did not answer in time. Try again in a minute."
        : `Could not reach the Bambu Lab account service (${(e as Error).message}).`,
    );
  }
  const text = await res.text();
  // Sending the e-mail code answers 200 with an empty body (checked live, 2 December 2026).
  if (res.ok && !text.trim()) return {};
  let json: Record<string, unknown> | undefined;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    /* not JSON: a block page */
  }
  if (!json)
    throw new LoginError(
      `The Bambu Lab account service answered HTTP ${res.status} without JSON; it may be blocking scripted sign-ins from this network. ${TOKEN_HINT}`,
    );
  if (!res.ok) {
    const reason = String(json.error ?? json.message ?? "").trim();
    throw new LoginError(
      `The Bambu Lab account service answered HTTP ${res.status}${reason ? `: ${reason.replace(/[.\s]+$/, "")}` : ""}.`,
    );
  }
  return json;
}

/** Sends a sign-in code to the account's e-mail address. */
export async function requestLoginCode(email: string, opts: LoginOptions = {}): Promise<void> {
  await post("/user-service/user/sendemail/code", { email, type: "codeLogin" }, opts);
}

export interface LoginResult {
  token: string;
  expiresInSeconds?: number;
}

/** Exchanges the e-mailed code for a token. */
export async function loginWithCode(
  email: string,
  code: string,
  opts: LoginOptions = {},
): Promise<LoginResult> {
  const res = await post("/user-service/user/login", { account: email, code }, opts);
  const token = typeof res.accessToken === "string" ? res.accessToken.trim() : "";
  if (token)
    return { token, expiresInSeconds: typeof res.expiresIn === "number" ? res.expiresIn : undefined };
  if (res.loginType === "tfa" || res.tfaKey)
    throw new LoginError(
      `This account uses two-factor authentication, which this command cannot complete. ${TOKEN_HINT}`,
    );
  throw new LoginError(
    `The sign-in did not return a token (the code may be wrong or expired). Try again, or: ${TOKEN_HINT}`,
  );
}
