/**
 * Streamable HTTP server: public and read-only. It has no sign-in and never holds a Bambu Lab
 * token; account tools exist only on the local stdio server.
 *
 *   /mcp                                         MCP endpoint (no authorization)
 *   /server-card, /.well-known/mcp/server-card   pre-connection discovery
 *   /, /privacy                                  landing page and privacy page
 *   /assets/*, /favicon.svg, /robots.txt         static files of the pages (public/)
 *   /healthz                                     liveness (answers for any Host)
 *
 * Every caller shares this server's IP address toward MakerWorld, which limits requests per
 * address. So there are two limits: MCP requests per client address here, and one budget of
 * requests to MakerWorld for the whole process (the Throttle).
 */
import { createHash } from "node:crypto";
import { serve } from "@hono/node-server";
import { createMcpHandler, originValidationResponse } from "@modelcontextprotocol/server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type Config, REPO_URL } from "../config.js";
import { ResponseCache, Throttle } from "../mw/client.js";
import { createServer, SERVER_NAME } from "../server.js";
import { type Asset, loadAssets } from "./assets.js";
import { homePage, privacyPage } from "./home.js";
import { clientIp, isAnthropicEgress } from "./ip.js";
import { ipRateKey, RateLimiter } from "./rate-limit.js";
import { type DrainableServer, gracefulShutdown } from "./shutdown.js";
import { type LegalLinks, pageCsp, SITE_CSS } from "./site.js";
import { loadToolCatalog, type ToolCatalog } from "./tool-catalog.js";

export interface HttpOptions {
  publicUrl: URL;
  /** Extra allowed Host header values (reverse proxies). */
  allowedHosts?: string[];
  /** MCP requests per minute and client address. */
  rateLimitPerMinute?: number;
  /** Number of trusted reverse proxies appending to X-Forwarded-For (0 = use the socket address). */
  trustProxyHops?: number;
  /** A header the platform in front sets to the client's address on every request (Fly: Fly-Client-IP). */
  trustClientIpHeader?: string;
  /** Operator's legal pages (privacy policy, imprint), linked from every HTML page. */
  legal?: LegalLinks;
  /** Static files of the pages; defaults to the package's public/ folder. */
  assets?: Map<string, Asset>;
  fetch?: typeof fetch;
  /** Pace and budget of the requests to MakerWorld, shared by all callers. */
  throttle?: Throttle;
  cache?: ResponseCache;
  /** Largest accepted `/mcp` request body in bytes. */
  mcpBodyLimit?: number;
}

/** Tool calls of this server are a few hundred bytes; nothing needs more. */
export const MCP_BODY_LIMIT = 256 * 1024;

export function createHttpApp(config: Config, opts: HttpOptions) {
  const base = new URL(opts.publicUrl.href.replace(/\/$/, ""));
  const origin = base.href.replace(/\/$/, "");
  const mcpUrl = `${origin}/mcp`;
  const trustProxyHops = opts.trustProxyHops ?? 0;
  const perMinute = opts.rateLimitPerMinute ?? 60;
  const limiter = new RateLimiter(perMinute);
  // claude.ai reaches remote servers through Anthropic's addresses: all of its users share a few.
  const anthropicLimiter = new RateLimiter(perMinute * 10);
  const throttle =
    opts.throttle ??
    new Throttle({ minIntervalMs: config.minRequestIntervalMs, maxPerMinute: config.maxRequestsPerMinute });
  const cache = opts.cache ?? new ResponseCache();

  // Loopback names are served only by a local server: a public one answers for its own names.
  const bare = (h: string) => h.replace(/^\[|\]$/g, "").toLowerCase();
  const loopbackNames = ["localhost", "127.0.0.1", "::1"];
  const localNames = loopbackNames.includes(bare(base.hostname)) ? loopbackNames : [];
  const allowedHosts = [bare(base.hostname), ...localNames, ...(opts.allowedHosts ?? []).map(bare)];
  // Origin headers write IPv6 hosts in brackets.
  const allowedOrigins = [...new Set(allowedHosts.flatMap((h) => (h.includes(":") ? [h, `[${h}]`] : [h])))];

  const mcpBodyLimit = opts.mcpBodyLimit ?? MCP_BODY_LIMIT;
  // The operator's own token must never serve public callers: the config handed on has none.
  const publicConfig: Config = { ...config, token: undefined };
  const handler = createMcpHandler(
    (ctx) =>
      createServer(
        {
          config: publicConfig,
          mode: "public",
          tokenFor: () => undefined,
          fetch: opts.fetch,
          throttle,
          cache,
        },
        ctx,
      ),
    { onerror: (e) => console.error(`[mcp] ${e.message}`), maxRequestBodySize: mcpBodyLimit },
  );

  const app = new Hono();
  // Browsers remember to use https only when the public URL is https (not on plain-http local servers).
  const hsts = base.protocol === "https:" ? "max-age=31536000; includeSubDomains" : undefined;

  // Liveness for platform health checks, which do not send our public Host header.
  app.get("/healthz", (c) => c.json({ ok: true, version: config.version }));

  app.use("*", async (c, next) => {
    // DNS-rebinding protection: only answer for our own host names.
    const hostHeader = c.req.header("host") ?? new URL(c.req.url).host;
    const hostname = hostHeader
      .replace(/:\d+$/, "")
      .replace(/^\[|\]$/g, "")
      .toLowerCase();
    if (!allowedHosts.includes(hostname))
      return c.json({ error: "invalid_host", error_description: `Host ${hostname} not allowed` }, 403);
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    if (hsts) c.header("Strict-Transport-Security", hsts);
  });

  const serverCard = {
    $schema: "https://static.modelcontextprotocol.io/schemas/server-card/v1.json",
    name: "io.github.JohnnyTheTank/makerworld-mpc-v2",
    title: "MakerWorld MCP V2",
    description:
      "Search and inspect MakerWorld 3D models, print profiles, ratings and creators (public, read-only).",
    version: config.version,
    websiteUrl: REPO_URL,
    supportedProtocolVersions: ["2026-07-28", "2025-11-25", "2025-06-18"],
    remotes: [{ type: "streamable-http", url: mcpUrl }],
  };
  app.get("/server-card", (c) => c.json(serverCard));
  app.get("/.well-known/mcp/server-card", (c) => c.json(serverCard));
  app.get("/mcp/server-card", (c) => c.json(serverCard));

  // Origin and rate limit need only the headers: they are checked before the body limit, which
  // reads a body sent without Content-Length into memory to measure it.
  app.use("/mcp", async (c, next) => {
    const badOrigin = originValidationResponse(c.req.raw, allowedOrigins);
    if (badOrigin) return badOrigin;
    const ip = clientIp(c, trustProxyHops, opts.trustClientIpHeader);
    const allowed = isAnthropicEgress(ip) ? anthropicLimiter.take("anthropic") : limiter.take(ipRateKey(ip));
    if (!allowed)
      return c.json({ error: "rate_limited", error_description: "Too many requests; slow down." }, 429, {
        "Retry-After": "10",
      });
    await next();
  });
  app.use(
    "/mcp",
    bodyLimit({
      maxSize: mcpBodyLimit,
      onError: (c) =>
        c.json(
          {
            jsonrpc: "2.0",
            id: null,
            error: {
              code: -32600,
              message: `Request body larger than ${Math.round(mcpBodyLimit / 1024)} KB.`,
            },
          },
          413,
        ),
    }),
  );
  // An Authorization header is neither needed nor read: the handler gets no auth info.
  app.all("/mcp", (c) => handler.fetch(c.req.raw));

  const pageHeaders = (script = false) => ({
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": pageCsp(script),
    "Referrer-Policy": "no-referrer",
  });

  // Static files: everything is in memory; the stylesheet URL carries a hash of its content.
  const assets = opts.assets ?? loadAssets(config.publicDir);
  const stylesheet = `/assets/site.css?v=${createHash("sha256").update(SITE_CSS).digest("base64url").slice(0, 12)}`;
  const forever = "public, max-age=31536000, immutable";
  const oneDay = "public, max-age=86400";
  app.get("/assets/site.css", (c) =>
    c.body(SITE_CSS, 200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": forever }),
  );
  app.get("/assets/*", (c) => {
    const file = assets.get(c.req.path.slice("/assets/".length));
    if (!file) return c.notFound();
    return c.body(file.body, 200, { "Content-Type": file.type, "Cache-Control": oneDay });
  });
  app.get("/favicon.svg", (c) => {
    const file = assets.get("favicon.svg");
    if (!file) return c.notFound();
    return c.body(file.body, 200, { "Content-Type": file.type, "Cache-Control": oneDay });
  });
  app.get("/robots.txt", (c) =>
    c.text(`User-agent: *\nAllow: /\nDisallow: /mcp\n`, 200, { "Cache-Control": oneDay }),
  );

  // The landing page lists the server's real tools, fetched once through the handler (no network).
  let toolCatalog: Promise<ToolCatalog | undefined> | undefined;
  const tools = () => {
    toolCatalog ??= loadToolCatalog((req) => handler.fetch(req)).catch((e) => {
      console.error(`[pages] could not list tools: ${(e as Error).message}`);
      toolCatalog = undefined;
      return undefined;
    });
    return toolCatalog;
  };

  const page = { version: config.version, stylesheet, legal: opts.legal };
  app.get("/", async (c) =>
    c.req.header("accept")?.includes("text/html")
      ? c.html(
          homePage({ ...page, mcpUrl, tools: await tools(), upstreamPerMinute: throttle.maxPerMinute }),
          200,
          pageHeaders(true),
        )
      : c.text(`${SERVER_NAME} MCP server ${config.version}\nMCP endpoint: ${mcpUrl}\nDocs: ${REPO_URL}\n`),
  );
  app.get("/privacy", (c) => {
    const external = opts.legal?.privacyUrl;
    if (external && !external.startsWith("/")) return c.redirect(external, 302);
    return c.html(privacyPage({ ...page, host: base.host }), 200, pageHeaders());
  });

  return { app, handler, mcpUrl, throttle };
}

/** Reads a whole-number env setting; an invalid value warns and falls back instead of becoming NaN. */
export function intEnv(
  name: string,
  fallback: number,
  min = 0,
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (Number.isInteger(n) && n >= min) return n;
  console.error(
    `[makerworld-mcp] ${name}=${JSON.stringify(raw)} is not a whole number >= ${min}; using ${fallback}.`,
  );
  return fallback;
}

const list = (raw: string | undefined) =>
  (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** Everything `startHttpServer` reads from the environment, without side effects (testable). */
export interface HttpSettings {
  port: number;
  host: string;
  publicUrl: URL;
  shutdownTimeoutMs: number;
  options: Pick<
    HttpOptions,
    "publicUrl" | "allowedHosts" | "rateLimitPerMinute" | "trustProxyHops" | "trustClientIpHeader" | "legal"
  >;
}

export function httpSettings(env: NodeJS.ProcessEnv = process.env): HttpSettings {
  const port = intEnv("PORT", 3000, 1, env);
  const host = env.HOST ?? "127.0.0.1";
  // A wildcard address is not a URL anyone can open; an IPv6 literal needs brackets.
  const urlHost = host === "0.0.0.0" || host === "::" ? "localhost" : host.includes(":") ? `[${host}]` : host;
  const publicUrl = new URL(env.PUBLIC_URL ?? `http://${urlHost}:${port}`);
  return {
    port,
    host,
    publicUrl,
    shutdownTimeoutMs: intEnv("SHUTDOWN_TIMEOUT_SECONDS", 25, 0, env) * 1000,
    options: {
      publicUrl,
      trustProxyHops: intEnv("TRUST_PROXY_HOPS", 0, 0, env),
      trustClientIpHeader: env.TRUST_CLIENT_IP_HEADER?.trim() || undefined,
      allowedHosts: env.ALLOWED_HOSTS === undefined ? undefined : list(env.ALLOWED_HOSTS),
      rateLimitPerMinute: intEnv("RATE_LIMIT_PER_MINUTE", 60, 1, env),
      legal: {
        privacyUrl: env.PRIVACY_URL || undefined,
        imprintUrl: env.IMPRINT_URL || undefined,
      },
    },
  };
}

export async function startHttpServer(config: Config): Promise<void> {
  const settings = httpSettings();
  const { port, host, publicUrl, options } = settings;
  if (config.token)
    console.error(
      "[makerworld-mcp] MAKERWORLD_TOKEN is ignored in HTTP mode: the HTTP server is public and read-only. Account tools need the stdio server.",
    );
  const { app, throttle } = createHttpApp(config, options);
  const server = serve({ fetch: app.fetch, port, hostname: host }, () => {
    console.error(
      `[makerworld-mcp] ${config.version} listening on http://${host}:${port} — public URL ${publicUrl.href}mcp (read-only; at most ${throttle.maxPerMinute || "unlimited"} requests per minute to MakerWorld)`,
    );
  });
  // Fly sends SIGTERM and kills after kill_timeout (30 s in fly.toml): drain for a little less.
  const shutdown = gracefulShutdown(server as DrainableServer, { timeoutMs: settings.shutdownTimeoutMs });
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => shutdown(signal));
}
