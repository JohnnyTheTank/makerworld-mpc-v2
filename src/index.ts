/**
 * makerworld-mcp — entry point.
 *
 *   makerworld-mcp            stdio (local; optional Bambu Lab token for account features)
 *   makerworld-mcp --http     Streamable HTTP, public and read-only (no accounts)
 *   makerworld-mcp login      sign in with an e-mail code and store the token for the stdio server
 *   makerworld-mcp logout     delete the stored token
 *   makerworld-mcp status     say whether a token is configured
 */
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { loadConfig, REPO_URL } from "./config.js";
import { resolveToken } from "./mw/auth.js";
import { Throttle } from "./mw/client.js";
import { createServer } from "./server.js";

async function main() {
  const args = process.argv.slice(2);
  const config = loadConfig();
  if (args.includes("--help") || args.includes("-h")) {
    console.error(`makerworld-mcp ${config.version}

Usage:
  makerworld-mcp            Run over stdio. Public data needs no account.
  makerworld-mcp login      Sign in to your Bambu Lab account (e-mail code) for downloads, likes,
                            collections, comments and ratings. Or set MAKERWORLD_TOKEN.
  makerworld-mcp logout     Delete the stored token
  makerworld-mcp status     Say whether an account is configured
  makerworld-mcp --http     Run the public read-only HTTP server (PORT, HOST, PUBLIC_URL)

See ${REPO_URL}`);
    return;
  }
  if (args.includes("--version") || args.includes("-v")) {
    console.log(config.version);
    return;
  }
  const command = args.find((a) => !a.startsWith("-"));
  if (command === "login" || command === "logout" || command === "status") {
    const { runCommand } = await import("./cli.js");
    process.exitCode = await runCommand(command, config);
    return;
  }
  if (command) {
    console.error(`Unknown command "${command}". Run makerworld-mcp --help.`);
    process.exitCode = 1;
    return;
  }
  if (args.includes("--http")) {
    const { startHttpServer } = await import("./http/app.js");
    await startHttpServer(config);
    return;
  }
  // One pace for the whole process: MakerWorld limits requests per IP address.
  const throttle = new Throttle({
    minIntervalMs: config.minRequestIntervalMs,
    maxPerMinute: config.maxRequestsPerMinute,
  });
  const handle = serveStdio((ctx) =>
    // Read per connection, so a `makerworld-mcp login` is picked up by the next one.
    createServer({ config, mode: "local", tokenFor: () => resolveToken(config), throttle }, ctx),
  );
  const shutdown = () => void handle.close().then(() => process.exit(0));
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  console.error(
    `[makerworld-mcp] ${config.version} ready on stdio (${resolveToken(config) ? "with account" : "public data only"})`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
