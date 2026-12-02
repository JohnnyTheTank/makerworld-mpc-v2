import { describe, expect, it } from "vitest";
import { measureTools } from "../../scripts/tool-budget.js";

/**
 * Ceilings for what `tools/list` may cost (JSON characters). Clients without deferred tool loading
 * send the whole list with every conversation, so growth here is a cost for every user.
 * Raise a ceiling only on purpose; `npx tsx scripts/tool-budget.ts` shows where the size goes.
 */
const MAX_TOTAL = 60_000;
const MAX_OUTPUT_SCHEMAS = 16_000;
const MAX_INSTRUCTIONS = 2_600;
const MAX_TOOL = 6_000;

describe("tool list budget", () => {
  it("stays below the ceilings", async () => {
    const budget = await measureTools();
    expect(budget.total).toBeLessThanOrEqual(MAX_TOTAL);
    expect(budget.output).toBeLessThanOrEqual(MAX_OUTPUT_SCHEMAS);
    expect(budget.instructions).toBeLessThanOrEqual(MAX_INSTRUCTIONS);
    expect(budget.tools.filter((t) => t.total > MAX_TOOL).map((t) => t.name)).toEqual([]);
  });

  it("is smaller on a public server", async () => {
    const local = await measureTools();
    const hosted = await measureTools({ mode: "public" });
    expect(hosted.tools.length).toBeLessThanOrEqual(local.tools.length);
  });
});
