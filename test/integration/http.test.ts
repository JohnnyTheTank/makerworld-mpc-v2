import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";
import { createHttpApp, type HttpOptions, httpSettings } from "../../src/http/app.js";
import { gracefulShutdown } from "../../src/http/shutdown.js";
import { SITE_SCRIPT_HASH } from "../../src/http/site.js";
import { Throttle } from "../../src/mw/client.js";
import { type FakeApi, fakeApi, publicRoutes } from "../helpers.js";

const PUBLIC = "https://mw.example";
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

function build(api: FakeApi = fakeApi(publicRoutes), extra: Partial<HttpOptions> = {}, env = {}) {
  const config = { ...loadConfig({ MAKERWORLD_TOKEN: "operator-token-123", ...env }) };
  const built = createHttpApp(config, {
    publicUrl: new URL(PUBLIC),
    fetch: api.fetch,
    throttle: new Throttle({ minIntervalMs: 0 }),
    assets: new Map([["favicon.svg", { body: new Uint8Array([60]), type: "image/svg+xml" }]]),
    ...extra,
  });
  closers.push(() => built.handler.close());
  const get = (path: string, headers: Record<string, string> = {}) =>
    built.app.request(`${PUBLIC}${path}`, { headers: { host: "mw.example", ...headers } });
  return { ...built, api, get };
}

async function mcp(app: ReturnType<typeof build>["app"], headers: Record<string, string> = {}) {
  const transport = new StreamableHTTPClientTransport(new URL(`${PUBLIC}/mcp`), {
    fetch: async (url, init) => {
      const h = new Headers(init?.headers);
      for (const [k, v] of Object.entries(headers)) h.set(k, v);
      return app.request(new Request(url, { ...init, headers: h }));
    },
  });
  const client = new Client(
    { name: "http-test", version: "1.0.0" },
    { versionNegotiation: { mode: "auto" } },
  );
  await client.connect(transport);
  closers.push(() => client.close());
  return client;
}

describe("public MCP endpoint", () => {
  it("serves the read tools without any authorization", async () => {
    const { app, api } = build();
    const client = await mcp(app);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain("search_models");
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
    const res = await client.callTool({ name: "search_models", arguments: { query: "benchy", limit: 1 } });
    expect(res.isError).toBeFalsy();
    expect(api.calls.at(-1)?.query.get("keyword")).toBe("benchy");
    expect(client.getInstructions()).toContain("public and read-only");
  });

  it("never sends a token to MakerWorld: not the operator's, not a caller's", async () => {
    const { app, api } = build();
    const client = await mcp(app, { authorization: "Bearer caller-token-456" });
    await client.callTool({ name: "list_categories", arguments: {} });
    await client.callTool({ name: "get_model", arguments: { model: 40146 } });
    expect(api.calls.length).toBeGreaterThan(0);
    for (const call of api.calls) expect(call.auth).toBeNull();
  });

  it("limits requests per client address", async () => {
    const { app } = build(undefined, { rateLimitPerMinute: 2, trustClientIpHeader: "fly-client-ip" });
    const post = (ip: string) =>
      app.request(`${PUBLIC}/mcp`, {
        method: "POST",
        headers: { host: "mw.example", "content-type": "application/json", "fly-client-ip": ip },
        body: "{}",
      });
    expect((await post("203.0.113.5")).status).not.toBe(429);
    expect((await post("203.0.113.5")).status).not.toBe(429);
    const limited = await post("203.0.113.5");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("10");
    expect((await post("203.0.113.6")).status).not.toBe(429);
  });

  it("shares one budget toward MakerWorld between all callers", async () => {
    const { app, api } = build(undefined, {
      throttle: new Throttle({ minIntervalMs: 0, maxPerMinute: 1, maxWaitMs: 0 }),
    });
    const a = await mcp(app);
    const b = await mcp(app);
    const first = await a.callTool({ name: "search_models", arguments: { query: "a" } });
    expect(first.isError).toBeFalsy();
    const second = await b.callTool({ name: "search_models", arguments: { query: "b" } });
    expect(second.isError).toBe(true);
    expect(JSON.stringify(second.content)).toContain("at most 1 requests per minute");
    expect(api.calls).toHaveLength(1);
    // The same search again is answered from the cache.
    const again = await b.callTool({ name: "search_models", arguments: { query: "a" } });
    expect(again.isError).toBeFalsy();
  });

  it("rejects foreign hosts and origins, and oversized bodies", async () => {
    const { app } = build(undefined, { mcpBodyLimit: 1024 });
    const wrongHost = await app.request("https://evil.example/mcp", {
      method: "POST",
      headers: { host: "evil.example" },
    });
    expect(wrongHost.status).toBe(403);
    const wrongOrigin = await app.request(`${PUBLIC}/mcp`, {
      method: "POST",
      headers: { host: "mw.example", origin: "https://evil.example", "content-type": "application/json" },
      body: "{}",
    });
    expect(wrongOrigin.status).toBe(403);
    const big = await app.request(`${PUBLIC}/mcp`, {
      method: "POST",
      headers: { host: "mw.example", "content-type": "application/json" },
      body: JSON.stringify({ x: "y".repeat(5000) }),
    });
    expect(big.status).toBe(413);
  });
});

describe("pages and discovery", () => {
  it("answers health checks for any host", async () => {
    const { app } = build();
    const res = await app.request("http://10.0.0.7:8080/healthz", { headers: { host: "10.0.0.7:8080" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
  });

  it("publishes a server card without authorization", async () => {
    const { get } = build();
    const card = (await (await get("/.well-known/mcp/server-card")).json()) as {
      remotes: Record<string, unknown>[];
    };
    expect(card.remotes).toEqual([{ type: "streamable-http", url: `${PUBLIC}/mcp` }]);
    expect((await get("/.well-known/oauth-protected-resource/mcp")).status).toBe(404);
  });

  it("renders the landing page with the real tools and a strict CSP", async () => {
    const { get } = build();
    const res = await get("/", { accept: "text/html" });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(`${PUBLIC}/mcp`);
    expect(html).toContain("search_models");
    expect(html).toContain("not affiliated with Bambu Lab");
    expect(html).toContain("at most 30 requests per minute");
    expect(html).not.toContain("operator-token");
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain(SITE_SCRIPT_HASH);
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("strict-transport-security")).toContain("max-age");
    const plain = await get("/");
    expect(await plain.text()).toContain("MCP endpoint: https://mw.example/mcp");
  });

  it("serves the stylesheet, favicon, robots and privacy page", async () => {
    const { get } = build();
    const css = await get("/assets/site.css");
    expect(css.headers.get("content-type")).toContain("text/css");
    expect(css.headers.get("cache-control")).toContain("immutable");
    expect((await get("/favicon.svg")).headers.get("content-type")).toBe("image/svg+xml");
    expect((await get("/assets/nope.png")).status).toBe(404);
    expect(await (await get("/robots.txt")).text()).toContain("Disallow: /mcp");
    const privacy = await get("/privacy");
    expect(await privacy.text()).toContain("mw.example");
    expect(privacy.headers.get("content-security-policy")).not.toContain("script-src");
  });

  it("links the operator's legal pages", async () => {
    const { get } = build(undefined, {
      legal: { privacyUrl: "https://op.example/privacy", imprintUrl: "https://op.example/imprint" },
    });
    const html = await (await get("/", { accept: "text/html" })).text();
    expect(html).toContain("https://op.example/imprint");
    const redirect = await get("/privacy");
    expect(redirect.status).toBe(302);
    expect(redirect.headers.get("location")).toBe("https://op.example/privacy");
  });
});

describe("httpSettings", () => {
  it("has local defaults", () => {
    const s = httpSettings({});
    expect(s).toMatchObject({ port: 3000, host: "127.0.0.1", shutdownTimeoutMs: 25_000 });
    expect(s.publicUrl.href).toBe("http://127.0.0.1:3000/");
    expect(s.options.rateLimitPerMinute).toBe(60);
  });

  it("reads the hosting variables", () => {
    const s = httpSettings({
      PORT: "8080",
      HOST: "0.0.0.0",
      PUBLIC_URL: "https://mw.example",
      TRUST_CLIENT_IP_HEADER: "Fly-Client-IP",
      ALLOWED_HOSTS: "a.example, b.example",
      RATE_LIMIT_PER_MINUTE: "nope",
      IMPRINT_URL: "https://op.example/imprint",
    });
    expect(s.port).toBe(8080);
    expect(s.options).toMatchObject({
      trustClientIpHeader: "Fly-Client-IP",
      allowedHosts: ["a.example", "b.example"],
      rateLimitPerMinute: 60,
      legal: { imprintUrl: "https://op.example/imprint" },
    });
    expect(httpSettings({ HOST: "::" }).publicUrl.hostname).toBe("localhost");
  });
});

describe("gracefulShutdown", () => {
  it("stops accepting, waits for open requests and exits", () => {
    const listeners: ((req: never, res: never) => void)[] = [];
    let closed: (() => void) | undefined;
    const exits: number[] = [];
    const server = {
      on: (_e: "request", l: (req: never, res: never) => void) => listeners.push(l),
      close: (cb?: () => void) => {
        closed = cb;
      },
      closeIdleConnections: () => undefined,
      closeAllConnections: () => undefined,
    };
    const shutdown = gracefulShutdown(server, {
      timeoutMs: 1000,
      exit: (c) => exits.push(c),
      log: () => undefined,
    });
    shutdown("SIGTERM");
    expect(exits).toEqual([]);
    closed?.();
    expect(exits).toEqual([0]);
    shutdown("SIGTERM");
    expect(exits).toEqual([0]);
  });
});
