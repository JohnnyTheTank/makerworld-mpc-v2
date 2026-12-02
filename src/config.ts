/** Runtime configuration from environment variables. */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_URL = "https://github.com/JohnnyTheTank/makerworld-mpc-v2";

export interface Config {
  /** Bambu Lab account token (local use only). Never set on a public HTTP server. */
  token?: string;
  baseUrl?: string;
  instructions?: string;
  /** Where download_model writes files (stdio only). */
  downloadDir: string;
  /** Largest file download_model keeps, in bytes (`MW_MAX_DOWNLOAD_MB`, default 1024 MB). */
  maxDownloadBytes: number;
  /** Where `makerworld-mcp login` keeps the token file. */
  configDir: string;
  /** Disallow the `user_confirmed` fallback: consequential actions need a client confirmation dialog. */
  requireElicitation: boolean;
  version: string;
  /** Static files of the hosted HTML pages. */
  publicDir: string;
  /** Timeout per MakerWorld API request in ms (`MW_REQUEST_TIMEOUT_MS`, default 30,000). */
  requestTimeoutMs?: number;
  /** Shortest gap between two requests to MakerWorld in ms (`MW_MIN_REQUEST_INTERVAL_MS`, default 300). */
  minRequestIntervalMs?: number;
  /** Most requests to MakerWorld per minute (`MW_MAX_REQUESTS_PER_MINUTE`, default 30; 0 = no budget). */
  maxRequestsPerMinute?: number;
}

/** A whole number ≥ `min` from the environment; anything else is ignored with a warning. */
function intEnv(name: string, raw: string | undefined, min: number): number | undefined {
  if (!raw?.trim()) return undefined;
  const n = Number(raw);
  if (Number.isInteger(n) && n >= min) return n;
  console.error(
    `[makerworld-mcp] ${name}=${JSON.stringify(raw)} is not a whole number ≥ ${min}; ignoring it.`,
  );
  return undefined;
}

/**
 * A path with a leading `~` resolved to the home directory. Hosts that start the server without a
 * shell (Claude Desktop, the MCPB bundle's default folder) pass `~/…` through unexpanded.
 */
export function expandHome(path: string | undefined): string | undefined {
  const value = path?.trim();
  if (!value) return undefined;
  if (value === "~") return homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) return join(homedir(), value.slice(2));
  return value;
}

function packageRoot(): string {
  // Works from src/ (tsx) and dist/ (bundled).
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i++) {
    try {
      readFileSync(resolve(dir, "package.json"));
      return dir;
    } catch {
      dir = resolve(dir, "..");
    }
  }
  return process.cwd();
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const root = packageRoot();
  let version = "0.0.0";
  try {
    version = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).version;
  } catch {
    /* ignore */
  }
  const xdg = expandHome(env.XDG_CONFIG_HOME) ?? join(homedir(), ".config");
  return {
    // `${user_config.…}`: a host that left an unset setting unreplaced. That is no token.
    token: env.MAKERWORLD_TOKEN?.trim().replace(/^\$\{.*\}$/, "") || undefined,
    baseUrl: env.MW_API_URL || undefined,
    instructions: env.MW_MCP_INSTRUCTIONS || undefined,
    downloadDir: resolve(expandHome(env.MW_DOWNLOAD_DIR) ?? join(homedir(), "Downloads", "makerworld")),
    maxDownloadBytes: (intEnv("MW_MAX_DOWNLOAD_MB", env.MW_MAX_DOWNLOAD_MB, 1) ?? 1024) * 1024 * 1024,
    configDir: resolve(expandHome(env.MW_CONFIG_DIR) ?? join(xdg, "makerworld-mcp")),
    requireElicitation: env.MW_REQUIRE_ELICITATION === "true",
    version,
    publicDir: resolve(root, "public"),
    requestTimeoutMs: intEnv("MW_REQUEST_TIMEOUT_MS", env.MW_REQUEST_TIMEOUT_MS, 1),
    minRequestIntervalMs: intEnv("MW_MIN_REQUEST_INTERVAL_MS", env.MW_MIN_REQUEST_INTERVAL_MS, 0),
    maxRequestsPerMinute: intEnv("MW_MAX_REQUESTS_PER_MINUTE", env.MW_MAX_REQUESTS_PER_MINUTE, 0),
  };
}
