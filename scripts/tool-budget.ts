/**
 * Measures what the tool list costs a client: the size of every tool definition as the server
 * sends it in `tools/list` (JSON characters), split into description, input schema and output
 * schema. Clients without deferred tool loading put all of it into every conversation.
 *
 * Usage: npx tsx scripts/tool-budget.ts [--json]
 *
 * test/unit/tool-budget.test.ts keeps the total below a ceiling.
 */
import { fileURLToPath } from "node:url";
import { type ConnectOptions, connect } from "../test/helpers.js";

export interface ToolSize {
  name: string;
  /** The whole definition as sent in tools/list. */
  total: number;
  description: number;
  input: number;
  output: number;
}

export interface ToolBudget {
  tools: ToolSize[];
  total: number;
  input: number;
  output: number;
  instructions: number;
}

const size = (v: unknown) => (v === undefined ? 0 : JSON.stringify(v).length);

/** Default: the local server with an account, which lists every tool. */
export async function measureTools(opts: ConnectOptions = { token: "budget-token" }): Promise<ToolBudget> {
  const session = await connect(null, opts);
  try {
    const { tools } = await session.client.listTools();
    const rows = tools
      .map((t) => ({
        name: t.name,
        total: size(t),
        description: t.description?.length ?? 0,
        input: size(t.inputSchema),
        output: size(t.outputSchema),
      }))
      .sort((a, b) => b.total - a.total);
    const sum = (key: "total" | "input" | "output") => rows.reduce((s, r) => s + r[key], 0);
    return {
      tools: rows,
      total: sum("total"),
      input: sum("input"),
      output: sum("output"),
      instructions: session.client.getInstructions()?.length ?? 0,
    };
  } finally {
    await session.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const budget = await measureTools();
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(budget, null, 1));
  } else {
    const n = (v: number) => v.toLocaleString("en-US").padStart(9);
    console.log(`${"tool".padEnd(24)}${"total".padStart(9)}${"input".padStart(9)}${"output".padStart(9)}`);
    for (const t of budget.tools) console.log(`${t.name.padEnd(24)}${n(t.total)}${n(t.input)}${n(t.output)}`);
    console.log(`${"all tools".padEnd(24)}${n(budget.total)}${n(budget.input)}${n(budget.output)}`);
    console.log(`server instructions: ${budget.instructions.toLocaleString("en-US")} characters`);
  }
}
