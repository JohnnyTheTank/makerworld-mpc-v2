import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { login, logout, status } from "../../src/cli.js";
import { loadConfig } from "../../src/config.js";
import {
  forgetToken,
  LoginError,
  loginWithCode,
  readStoredToken,
  requestLoginCode,
  resolveToken,
  storeToken,
  tokenFile,
} from "../../src/mw/auth.js";
import { myProfile } from "../fixtures/account.js";
import { challenge, fakeApi, json, type Route } from "../helpers.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mw-auth-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

// Windows has no Unix permission bits: Node reports 0o666/0o777 whatever was asked for.
const posix = process.platform !== "win32";
const mode = (path: string) => statSync(path).mode & 0o777;

describe("token file", () => {
  it("is written for the user only and read back", () => {
    const file = storeToken(join(dir, "nested"), "tok-1", 3600, Date.parse("2026-12-01T00:00:00Z"));
    expect(file).toBe(tokenFile(join(dir, "nested")));
    if (posix) {
      expect(mode(file)).toBe(0o600);
      expect(mode(join(dir, "nested"))).toBe(0o700);
    }
    expect(readStoredToken(join(dir, "nested"), Date.parse("2026-12-01T00:30:00Z"))).toMatchObject({
      token: "tok-1",
      expiresAt: "2026-12-01T01:00:00.000Z",
    });
  });

  it("tightens the permissions of an existing file and folder and leaves no temporary file", () => {
    writeFileSync(tokenFile(dir), "{}", { mode: 0o644 });
    chmodSync(dir, 0o755);
    storeToken(dir, "tok-2");
    if (posix) {
      expect(mode(tokenFile(dir))).toBe(0o600);
      expect(mode(dir)).toBe(0o700);
    }
    expect(readdirSync(dir)).toEqual([basename(tokenFile(dir))]);
  });

  it("ignores expired, empty and broken files", () => {
    storeToken(dir, "tok-3", 60, 0);
    expect(readStoredToken(dir, 61_000)).toBeUndefined();
    writeFileSync(tokenFile(dir), "not json");
    expect(readStoredToken(dir)).toBeUndefined();
    writeFileSync(tokenFile(dir), JSON.stringify({ token: "  " }));
    expect(readStoredToken(dir)).toBeUndefined();
    expect(readStoredToken(join(dir, "missing"))).toBeUndefined();
  });

  it("the environment token wins over the file", () => {
    storeToken(dir, "from-file");
    expect(resolveToken({ configDir: dir })).toBe("from-file");
    expect(resolveToken({ configDir: dir, token: "from-env" })).toBe("from-env");
    expect(forgetToken(dir)).toBe(true);
    expect(forgetToken(dir)).toBe(false);
    expect(resolveToken({ configDir: dir })).toBeUndefined();
  });
});

const loginRoutes: Route[] = [
  ({ method, path, body }) => {
    if (method !== "POST") return undefined;
    if (path === "/user-service/user/sendemail/code") return json({});
    if (path === "/user-service/user/login") {
      const b = JSON.parse(body) as { account: string; code: string };
      if (b.code === "tfa") return json({ accessToken: "", loginType: "tfa", tfaKey: "k" });
      if (b.code !== "123456") return json({ code: 400, error: "Incorrect verification code." }, 400);
      return json({ accessToken: "fresh-token", refreshToken: "r", expiresIn: 7_776_000 });
    }
    return undefined;
  },
  ({ path, headers }) =>
    path === "/design-user-service/my/profile" && headers.get("authorization") === "Bearer fresh-token"
      ? json(myProfile)
      : undefined,
];

describe("e-mail code login", () => {
  it("asks for a code and exchanges it for a token", async () => {
    const api = fakeApi(loginRoutes);
    await requestLoginCode("a@example.com", { fetch: api.fetch });
    expect(JSON.parse(api.calls[0]!.body)).toEqual({ email: "a@example.com", type: "codeLogin" });
    const res = await loginWithCode("a@example.com", "123456", { fetch: api.fetch });
    expect(res).toEqual({ token: "fresh-token", expiresInSeconds: 7_776_000 });
    expect(JSON.parse(api.calls[1]!.body)).toEqual({ account: "a@example.com", code: "123456" });
  });

  it("accepts the empty answer the real service gives when it sends the code", async () => {
    const api = fakeApi([() => new Response("", { status: 200 })]);
    await expect(requestLoginCode("a@example.com", { fetch: api.fetch })).resolves.toBeUndefined();
    const noToken = await loginWithCode("a@example.com", "123456", { fetch: api.fetch }).catch((e) => e);
    expect(noToken).toBeInstanceOf(LoginError);
  });

  it("explains a wrong code, two-factor accounts and a blocked network", async () => {
    const api = fakeApi(loginRoutes);
    await expect(loginWithCode("a@example.com", "000000", { fetch: api.fetch })).rejects.toThrow(
      "Incorrect verification code",
    );
    await expect(loginWithCode("a@example.com", "tfa", { fetch: api.fetch })).rejects.toThrow(
      /two-factor.*MAKERWORLD_TOKEN/s,
    );
    const blocked = fakeApi([() => challenge(403)]);
    const err = await requestLoginCode("a@example.com", { fetch: blocked.fetch }).catch((e) => e);
    expect(err).toBeInstanceOf(LoginError);
    expect(err.message).toContain("MAKERWORLD_TOKEN");
    const down = (() => Promise.reject(new Error("ENOTFOUND"))) as unknown as typeof fetch;
    await expect(requestLoginCode("a@example.com", { fetch: down })).rejects.toThrow("Could not reach");
  });
});

describe("login, logout and status commands", () => {
  const io = (answers: string[], fetchImpl?: typeof fetch) => {
    const lines: string[] = [];
    return {
      lines,
      ask: async () => answers.shift() ?? "",
      print: (l: string) => void lines.push(l),
      fetch: fetchImpl,
    };
  };
  const config = (env: Record<string, string> = {}) => loadConfig({ MW_CONFIG_DIR: dir, ...env });

  it("login stores the token and says who signed in, without printing the token", async () => {
    const t = io([" a@example.com ", "123456"], fakeApi(loginRoutes).fetch);
    expect(await login(config(), t)).toBe(0);
    expect(readStoredToken(dir)?.token).toBe("fresh-token");
    const out = t.lines.join("\n");
    expect(out).toContain("Signed in as @testprinter");
    expect(out).toContain("about 90 days");
    expect(out).not.toContain("fresh-token");
    expect(readFileSync(tokenFile(dir), "utf8")).toContain("fresh-token");
  });

  it("login stores nothing on a bad address, a missing code or a wrong code", async () => {
    const api = fakeApi(loginRoutes);
    expect(await login(config(), io(["nope"], api.fetch))).toBe(1);
    expect(api.calls).toHaveLength(0);
    expect(await login(config(), io(["a@example.com", ""], api.fetch))).toBe(1);
    const wrong = io(["a@example.com", "999"], api.fetch);
    expect(await login(config(), wrong)).toBe(1);
    expect(wrong.lines.join("\n")).toContain("Incorrect verification code");
    expect(readStoredToken(dir)).toBeUndefined();
  });

  it("status and logout report the token source without showing it", async () => {
    const profiles = fakeApi([
      ({ path, headers }) =>
        path === "/design-user-service/my/profile"
          ? headers.get("authorization") === "Bearer stored-token"
            ? json(myProfile)
            : json({ error: "token expired" }, 401)
          : undefined,
    ]);
    const none = io([], profiles.fetch);
    expect(await status(config(), none)).toBe(0);
    expect(none.lines.join("\n")).toContain("makerworld-mcp login");
    expect(profiles.calls).toHaveLength(0);
    storeToken(dir, "stored-token", 86_400 * 90, Date.now());
    const stored = io([], profiles.fetch);
    expect(await status(config(), stored)).toBe(0);
    expect(stored.lines.join("\n")).toMatch(/token from .*token\.json, valid until \d{4}-\d\d-\d\d/);
    expect(stored.lines.join("\n")).toContain("signed in as @testprinter");
    const env = io([], profiles.fetch);
    expect(await status(config({ MAKERWORLD_TOKEN: "env-token" }), env)).toBe(1);
    expect(env.lines.join("\n")).toContain("MAKERWORLD_TOKEN");
    expect(env.lines.join("\n")).toContain("refuses the token");
    const out = io([]);
    expect(logout(config({ MAKERWORLD_TOKEN: "env-token" }), out)).toBe(0);
    expect(out.lines.join("\n")).toContain("Removed the stored token");
    expect(out.lines.join("\n")).toContain("MAKERWORLD_TOKEN is still set");
    expect(readStoredToken(dir)).toBeUndefined();
    for (const t of [none, stored, env, out])
      expect(t.lines.join("\n")).not.toMatch(/stored-token|env-token/);
  });
});
