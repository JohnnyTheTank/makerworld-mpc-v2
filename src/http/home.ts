/** Landing page at `/` and the privacy page. */
import { REPO_URL } from "../config.js";
import { esc, type LegalLinks, layout } from "./site.js";
import type { ToolCatalog } from "./tool-catalog.js";

export interface PageContext {
  version: string;
  stylesheet: string;
  legal?: LegalLinks;
}

export interface HomeOptions extends PageContext {
  mcpUrl: string;
  tools?: ToolCatalog;
  /** Requests per minute this server sends to MakerWorld at most (0 = no budget). */
  upstreamPerMinute: number;
}

const ASKS = [
  "Find a well-rated cable clip for a 20 mm desk edge that prints in under an hour on an A1 mini.",
  "What do people say about print profile problems with this model? makerworld.com/en/models/…",
  "Which Gridfinity bins are trending this week, and which of them allow commercial use?",
  "Compare the three most downloaded print profiles of this model by print time and filament.",
  "Show me what this creator published recently and which collections they keep.",
  "Which contests are running right now, and what are the rules?",
];

function toolList(tools: ToolCatalog | undefined): string {
  if (!tools) return `<p class="intro">The tool list is in the <a href="${REPO_URL}#tools">README</a>.</p>`;
  const groups = tools.groups
    .map(
      (g) =>
        `<div><h3>${esc(g.title)}</h3><dl>${g.tools
          .map((t) => `<div><dt>${esc(t.name)}</dt><dd>${esc(t.summary)}</dd></div>`)
          .join("")}</dl></div>`,
    )
    .join("");
  return `<p class="intro">${tools.count} read-only tools. The local server adds account tools on top.</p><div class="tools">${groups}</div>`;
}

export function homePage(o: HomeOptions): string {
  const budget =
    o.upstreamPerMinute > 0
      ? `This server sends MakerWorld at most ${o.upstreamPerMinute} requests per minute for all of its users together, because MakerWorld blocks addresses that send more. When the budget is used up, tools answer with a short wait time.`
      : "MakerWorld limits requests per IP address, and every user of this server shares its address. When MakerWorld limits it, tools answer with a wait time.";
  const body = `
<section class="hero"><div class="wrap">
<h1>Search and inspect MakerWorld models from your AI assistant</h1>
<p class="lede">An open-source MCP server for <a href="https://makerworld.com" rel="noopener">makerworld.com</a>: models, print profiles, ratings, creators, collections and contests. This hosted server is public and read-only. It needs no account and stores nothing about you.</p>
<div class="urlbox"><code id="mcp-url">${esc(o.mcpUrl)}</code><button class="copy" type="button" data-copy="mcp-url" hidden>Copy</button></div>
<p class="fine">Add this URL as a remote MCP server (custom connector) in your client. No sign-in.</p>
</div></section>

<section class="section" id="ask"><div class="wrap">
<h2>What you can ask</h2>
<p class="intro">The assistant searches with the site's own filters (printer, print time, filament weight, license), reads print profiles and looks at how prints went for other people.</p>
<ul class="asks">${ASKS.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
</div></section>

<section class="section" id="connect"><div class="wrap">
<h2>Connect</h2>
<p class="intro">Use the hosted server for looking things up, or run the same server on your computer to add your own account.</p>
<div class="cards">
<div class="card"><h3>Claude (web, desktop, mobile)</h3><p>Settings → Connectors → Add custom connector, then paste the URL:</p><pre><code>${esc(o.mcpUrl)}</code></pre></div>
<div class="card"><h3>Claude Code</h3><pre><code id="cc-cmd">claude mcp add --transport http makerworld ${esc(o.mcpUrl)}</code></pre><p>Other clients: add a “streamable HTTP” server with the same URL.</p></div>
<div class="card"><h3>Local, with your account</h3><pre><code>npx -y makerworld-mcp</code></pre><p>Runs over stdio on your computer. After <code>npx makerworld-mcp login</code> it can also download model files, like, collect, follow, comment and rate. Your Bambu Lab token stays on your computer. <a href="${REPO_URL}#readme" rel="noopener">Setup guide</a></p></div>
</div>
</div></section>

<section class="section" id="tools"><div class="wrap">
<h2>Tools</h2>
${toolList(o.tools)}
</div></section>

<section class="section" id="limits"><div class="wrap">
<h2>Limits of this hosted server</h2>
<ul class="facts">
<li><strong>Read-only and anonymous.</strong> No downloads, likes, collections or comments here: those need a Bambu Lab account, and this server never takes account tokens. Run the server locally for them.</li>
<li><strong>A shared request budget.</strong> ${esc(budget)}</li>
<li><strong>Unofficial.</strong> MakerWorld has no public API. This server uses the same API as the website and the Bambu Handy app; it can change or stop working without notice.</li>
<li><strong>Content belongs to its creators.</strong> Models are published under the license shown with each model. The server shows licenses; following them is up to you.</li>
</ul>
</div></section>`;
  return layout({
    title: "MakerWorld MCP V2 — MakerWorld models for AI assistants",
    description:
      "Open-source MCP server for makerworld.com: search 3D models, compare print profiles and read ratings from Claude and other AI assistants. Public, read-only, no account.",
    body,
    version: o.version,
    stylesheet: o.stylesheet,
    legal: o.legal,
    onHome: true,
    script: true,
  });
}

export function privacyPage(o: PageContext & { host: string }): string {
  const body = `<article class="article">
<h1>Privacy</h1>
<p>This page describes what the MakerWorld MCP server at <strong>${esc(o.host)}</strong> does with data. The server is open source; the code is the reference: <a href="${REPO_URL}" rel="noopener">${esc(REPO_URL.replace("https://", ""))}</a>.</p>
<h2>What the server processes</h2>
<ul>
<li><strong>Tool calls.</strong> Your AI client sends tool calls (for example a search term or a model id). The server turns them into requests to the MakerWorld API of Bambu Lab and returns the answer. Nothing of this is stored; answers from MakerWorld are kept in memory for up to an hour to save requests and are not linked to you.</li>
<li><strong>IP addresses.</strong> The address of the calling client is held in memory for a few minutes to limit the number of requests per address. It is not written to disk by the server. The hosting provider may keep its own access logs.</li>
<li><strong>No accounts, cookies or tracking.</strong> The server has no sign-in, sets no cookies, loads nothing from third parties and takes no Bambu Lab tokens.</li>
</ul>
<h2>What MakerWorld sees</h2>
<p>Requests to MakerWorld come from this server's address, not from yours. Bambu Lab receives the search terms and ids of the requests and processes them under its own privacy policy.</p>
<h2>Your AI client</h2>
<p>What you type and what the tools return is processed by the AI client you use and its provider, under their terms.</p>
<h2>Running it yourself</h2>
<p>The same server runs locally (<code>npx -y makerworld-mcp</code>). Then requests go from your computer straight to MakerWorld.</p>
</article>`;
  return layout({
    title: "Privacy — MakerWorld MCP V2",
    body,
    version: o.version,
    stylesheet: o.stylesheet,
    legal: o.legal,
  });
}
