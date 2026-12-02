/** The terminal commands next to the server: `login` and `logout`. */
import { createInterface } from "node:readline/promises";
import type { Config } from "./config.js";
import {
  forgetToken,
  type LoginOptions,
  loginWithCode,
  readStoredToken,
  requestLoginCode,
  storeToken,
  tokenFile,
} from "./mw/auth.js";
import { MakerWorldClient } from "./mw/client.js";

export interface CliIo {
  /** Asks one question and returns the typed answer. */
  ask: (question: string) => Promise<string>;
  print: (line: string) => void;
  fetch?: typeof fetch;
}

function terminalIo(): CliIo & { close: () => void } {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  // Ctrl+D (end of input) leaves a pending question unanswered forever: end the sign-in instead.
  const closed = new Promise<never>((_, reject) =>
    rl.once("close", () => reject(new Error("\nSign-in cancelled; nothing was stored."))),
  );
  closed.catch(() => {});
  return {
    ask: (q) => Promise.race([rl.question(q), closed]),
    print: (l) => console.error(l),
    close: () => rl.close(),
  };
}

/**
 * `makerworld-mcp login`: asks for the account's e-mail address, has Bambu Lab send a code to it and
 * stores the token that the code buys. Returns the process exit code.
 */
export async function login(config: Config, io: CliIo): Promise<number> {
  const opts: LoginOptions = {
    baseUrl: config.baseUrl,
    fetch: io.fetch,
    userAgent: `makerworld-mcp/${config.version}`,
  };
  io.print(
    "Sign in to your Bambu Lab account (the one you use on makerworld.com).\nThe token is stored on this computer only and also gives access to your printers: keep it private.",
  );
  try {
    const email = (await io.ask("E-mail address: ")).trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      io.print("That is not an e-mail address.");
      return 1;
    }
    await requestLoginCode(email, opts);
    io.print("Bambu Lab sent a sign-in code to that address.");
    const code = (await io.ask("Code from the e-mail: ")).trim();
    if (!code) {
      io.print("No code entered; nothing was stored.");
      return 1;
    }
    const { token, expiresInSeconds } = await loginWithCode(email, code, opts);
    const file = storeToken(config.configDir, token, expiresInSeconds);
    let who = "";
    try {
      const me = await new MakerWorldClient({ token, baseUrl: config.baseUrl, fetch: io.fetch }).myProfile();
      who = me.handle ? ` as @${me.handle}` : me.name ? ` as ${me.name}` : "";
    } catch {
      /* the token is stored; whoami shows problems later */
    }
    const days = expiresInSeconds
      ? ` It is valid for about ${Math.round(expiresInSeconds / 86_400)} days.`
      : "";
    io.print(
      `Signed in${who}. Token stored in ${file}.${days}\nRestart your MCP client so the server picks it up.`,
    );
    return 0;
  } catch (e) {
    io.print((e as Error).message);
    return 1;
  }
}

/** `makerworld-mcp logout`: deletes the stored token. */
export function logout(config: Config, io: Pick<CliIo, "print">): number {
  const file = tokenFile(config.configDir);
  const had = forgetToken(config.configDir);
  io.print(had ? `Removed the stored token (${file}).` : `No stored token (${file}).`);
  if (config.token) io.print("MAKERWORLD_TOKEN is still set in the environment; remove it there too.");
  io.print(
    "This only removes the token from this computer. Bambu Lab may accept it until it expires (about three months after sign-in).",
  );
  return 0;
}

/**
 * `makerworld-mcp status`: says whether a token is configured, without showing it, and checks a
 * configured one with a single request. Returns 1 when MakerWorld refuses the token.
 */
export async function status(config: Config, io: Pick<CliIo, "print" | "fetch">): Promise<number> {
  const stored = readStoredToken(config.configDir);
  const token = config.token ?? stored?.token;
  if (config.token) io.print("Account: token from MAKERWORLD_TOKEN.");
  else if (stored)
    io.print(
      `Account: token from ${tokenFile(config.configDir)}${stored.expiresAt ? `, valid until ${stored.expiresAt.slice(0, 10)}` : ""}.`,
    );
  else io.print("Account: none. Public data works; run `makerworld-mcp login` for account features.");
  if (!token) return 0;
  try {
    const me = await new MakerWorldClient({
      token,
      baseUrl: config.baseUrl,
      fetch: io.fetch,
      userAgent: `makerworld-mcp/${config.version}`,
    }).myProfile();
    io.print(
      `MakerWorld accepts it: signed in as ${me.handle ? `@${me.handle}` : (me.name ?? `uid ${me.uid}`)}.`,
    );
    return 0;
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 401 || status === 403) {
      io.print(
        `MakerWorld refuses the token (expired or revoked). Run \`makerworld-mcp login\` again${config.token ? " or replace MAKERWORLD_TOKEN" : ""}.`,
      );
      return 1;
    }
    io.print(`The token could not be checked: ${(e as Error).message}`);
    return 0;
  }
}

export async function runCommand(name: "login" | "logout" | "status", config: Config): Promise<number> {
  if (name === "logout") return logout(config, { print: (l) => console.error(l) });
  if (name === "status") return status(config, { print: (l) => console.error(l) });
  const io = terminalIo();
  try {
    return await login(config, io);
  } finally {
    io.close();
  }
}
