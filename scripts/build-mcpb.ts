/**
 * Builds the Claude Desktop extension (MCPB bundle): the npm package exactly as `npm pack` ships it,
 * its production dependencies from package-lock.json, and a manifest generated from package.json and
 * server.json (scripts/mcpb-manifest.ts). Before packing, the staged server is started over stdio
 * the way Claude Desktop starts it, and its tool list goes into the manifest.
 *
 *   npm run build && npm run build:mcpb     → build/makerworld-mcp.mcpb
 *
 * The mcpb CLI runs through npx at a fixed version instead of being a devDependency: its own
 * dependencies (an old zod 3 and tmp, used by its interactive `init`) carry audit warnings.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { toolSummary } from "../src/tools/groups.js";
import { buildManifest, MCPB_FILE, SERVER_DIR } from "./mcpb-manifest.js";

const MCPB_CLI = "@anthropic-ai/mcpb@2.1.2";
const root = resolve(import.meta.dirname, "..");
const out = join(root, "build");
const stage = join(out, "mcpb");
const serverDir = join(stage, SERVER_DIR);
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const npx = process.platform === "win32" ? "npx.cmd" : "npx";

const run = (cmd: string, args: string[], cwd = root) =>
  execFileSync(cmd, args, { cwd, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const server = JSON.parse(readFileSync(join(root, "server.json"), "utf8"));
for (const f of ["dist/index.js"])
  if (!existsSync(join(root, f))) throw new Error(`${f} is missing — run \`npm run build\` first.`);

rmSync(stage, { recursive: true, force: true });
rmSync(join(out, MCPB_FILE), { force: true });
mkdirSync(serverDir, { recursive: true });

// 1. The npm package's files, exactly as published.
const [packed] = JSON.parse(run(npm, ["pack", "--json", "--ignore-scripts", "--pack-destination", out]));
const tarball = join(out, packed.filename);
run("tar", ["-xzf", tarball, "-C", serverDir, "--strip-components=1"]);
rmSync(tarball);

// 2. Production dependencies at the versions of package-lock.json.
copyFileSync(join(root, "package-lock.json"), join(serverDir, "package-lock.json"));
run(npm, ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], serverDir);

// 3. Start the staged server like Claude Desktop does (node, no shell, no token) and list its tools.
const entry = join(serverDir, Object.values(pkg.bin as Record<string, string>)[0] as string);
const client = new Client(
  { name: "build-mcpb", version: pkg.version },
  { versionNegotiation: { mode: "auto" } },
);
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [entry],
    cwd: stage,
    // Settings as Claude Desktop passes them when nothing is filled in: no account.
    env: { ...getDefaultEnvironment(), MAKERWORLD_TOKEN: "", MW_CONFIG_DIR: join(stage, "no-config") },
    stderr: "ignore",
  }),
);
let tools: { name: string; description: string }[];
try {
  const version = client.getServerVersion()?.version;
  if (version !== pkg.version) throw new Error(`staged server reports ${version}, expected ${pkg.version}`);
  tools = (await client.listTools()).tools.map((t) => ({
    name: t.name,
    description: toolSummary(t.description),
  }));
  for (const expected of ["search_models", "download_model"])
    if (!tools.some((t) => t.name === expected)) throw new Error(`staged server lists no ${expected}`);
} finally {
  await client.close();
}
console.error(`staged server ${pkg.version}: ${tools.length} tools`);

// 4. Manifest and icons.
writeFileSync(
  join(stage, "manifest.json"),
  `${JSON.stringify(buildManifest(pkg, server, tools), null, 2)}\n`,
);
copyFileSync(join(root, "docs/assets/icon-256-light.png"), join(stage, "icon.png"));
copyFileSync(join(root, "docs/assets/icon-256-dark.png"), join(stage, "icon-dark.png"));

// 5. Validate and pack.
run(npx, ["--yes", MCPB_CLI, "validate", join(stage, "manifest.json")]);
const file = join(out, MCPB_FILE);
run(npx, ["--yes", MCPB_CLI, "pack", stage, file]);

const bytes = readFileSync(file);
const sha = createHash("sha256").update(bytes).digest("hex");
console.error(`${file}  ${(statSync(file).size / 1e6).toFixed(1)} MB  sha256 ${sha}`);
