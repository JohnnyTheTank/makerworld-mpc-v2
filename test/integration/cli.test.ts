/**
 * The entry point as a real process: flags, unknown commands, and the stdio server answering an MCP
 * client with nothing but protocol messages on stdout. No request reaches MakerWorld.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, describe, expect, it } from "vitest";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../../", import.meta.url));
// Node itself with the tsx loader: works the same on every system (no .cmd shims on Windows).
const node = process.execPath;
const entry = join(root, "src", "index.ts");
const nodeArgs = ["--import", "tsx", entry];
const configDir = mkdtempSync(join(tmpdir(), "mw-cli-"));
// The developer's own token and settings stay out; everything else (PATH, SystemRoot on Windows) stays.
const env: Record<string, string> = Object.fromEntries(
  Object.entries(process.env).filter(
    (e): e is [string, string] =>
      e[1] !== undefined && e[0] !== "MAKERWORLD_TOKEN" && !e[0].startsWith("MW_"),
  ),
);
env.MW_CONFIG_DIR = configDir;
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

afterAll(() => rmSync(configDir, { recursive: true, force: true }));

async function cli(...args: string[]) {
  try {
    const { stdout, stderr } = await run(node, [...nodeArgs, ...args], { env, cwd: root, timeout: 30_000 });
    return { code: 0, stdout, stderr };
  } catch (e) {
    const err = e as { code?: number; stdout?: string; stderr?: string };
    return { code: err.code ?? 1, stdout: err.stdout ?? "", stderr: err.stderr ?? "" };
  }
}

describe("makerworld-mcp command", () => {
  it("prints its version and help", async () => {
    expect((await cli("--version")).stdout.trim()).toBe(version);
    const help = await cli("--help");
    expect(help.code).toBe(0);
    expect(help.stdout).toBe("");
    expect(help.stderr).toContain("makerworld-mcp login");
  });

  it("fails on an unknown command", async () => {
    const res = await cli("serve-http");
    expect(res.code).toBe(1);
    expect(res.stderr).toContain('Unknown command "serve-http"');
  });

  it("status says that no account is configured", async () => {
    const res = await cli("status");
    expect(res.code).toBe(0);
    expect(res.stderr).toContain("Account: none");
  });

  it("serves MCP over stdio with protocol messages only on stdout", async () => {
    const transport = new StdioClientTransport({
      command: node,
      args: nodeArgs,
      env,
      cwd: root,
      stderr: "pipe",
    });
    let stderr = "";
    transport.stderr?.on("data", (chunk) => {
      stderr += String(chunk);
    });
    const client = new Client({ name: "smoke", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
    try {
      await client.connect(transport);
      const tools = (await client.listTools()).tools.map((t) => t.name);
      expect(tools).toContain("search_models");
      expect(tools).toContain("whoami");
      const who = await client.callTool({ name: "whoami", arguments: {} });
      expect(who.isError).toBe(true);
      expect(JSON.stringify(who.content)).toContain("makerworld-mcp login");
    } finally {
      await client.close();
    }
    expect(stderr).toContain("ready on stdio (public data only)");
  }, 30_000);
});
