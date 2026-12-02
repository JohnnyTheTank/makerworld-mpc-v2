/** The server's real tool list, grouped for the landing page (listed once over an in-process client). */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { TOOL_GROUPS, type ToolKind, toolKind, toolSummary } from "../tools/groups.js";

export interface CatalogTool {
  name: string;
  summary: string;
  kind: ToolKind;
}

export interface CatalogGroup {
  title: string;
  tools: CatalogTool[];
}

export interface ToolCatalog {
  count: number;
  groups: CatalogGroup[];
}

/** Lists tools through `mcpFetch` (the MCP handler's own fetch, no network) and groups them. */
export async function loadToolCatalog(mcpFetch: (req: Request) => Promise<Response>): Promise<ToolCatalog> {
  const transport = new StreamableHTTPClientTransport(new URL("http://catalog.local/mcp"), {
    fetch: (url, init) => mcpFetch(new Request(url, init)),
  });
  const client = new Client(
    { name: "landing-page", version: "1.0.0" },
    { versionNegotiation: { mode: "auto" } },
  );
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    const byName = new Map(tools.map((t) => [t.name, t]));
    const groups = TOOL_GROUPS.map((g) => ({
      title: g.title,
      tools: g.tools.flatMap((name) => {
        const t = byName.get(name);
        return t ? [{ name, summary: toolSummary(t.description), kind: toolKind(name, t.annotations) }] : [];
      }),
    })).filter((g) => g.tools.length > 0);
    return { count: tools.length, groups };
  } finally {
    await client.close();
  }
}
