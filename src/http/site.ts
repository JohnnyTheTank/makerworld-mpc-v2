/**
 * Layout of the hosted HTML pages: one stylesheet, header, footer and the one small inline script
 * (copy buttons), allowed by its hash in the Content-Security-Policy.
 */
import { createHash } from "node:crypto";
import { REPO_URL } from "../config.js";

export const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!,
  );

/** Links to the operator's legal pages, shown in every page footer. */
export interface LegalLinks {
  /** Privacy policy URL; defaults to the server's own /privacy page. */
  privacyUrl?: string;
  /** Imprint / legal notice of the operator (required for public services in Germany). */
  imprintUrl?: string;
}

export const DOCS_URL = `${REPO_URL}#readme`;

/** Three stacked print layers. */
export const logo = (size = 32) =>
  `<svg class="logo" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true"><rect class="l-bg" x="2" y="2" width="60" height="60" rx="14"/><rect class="l-1" x="14" y="40" width="36" height="8" rx="4"/><rect class="l-2" x="18" y="28" width="28" height="8" rx="4"/><rect class="l-3" x="24" y="16" width="16" height="8" rx="4"/></svg>`;

export const SITE_CSS = `
:root{color-scheme:light dark;
--paper:#f6f4ef;--surface:#fff;--sunk:#ece8df;--ink:#1d1b17;--muted:#625d52;--line:#d9d3c6;
--accent:#b8431a;--accent-soft:#f6e3d8;--on-accent:#fff;
--font:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
--radius:12px;--page:1040px;--gutter:clamp(16px,4vw,40px)}
@media (prefers-color-scheme:dark){:root{
--paper:#171512;--surface:#211e1a;--sunk:#100f0d;--ink:#eeeae2;--muted:#a9a295;--line:#37322a;
--accent:#f08a5d;--accent-soft:#3a2317;--on-accent:#1d0e06}}
.l-bg{fill:var(--accent-soft)}.l-1{fill:var(--accent)}.l-2{fill:var(--accent);opacity:.7}.l-3{fill:var(--accent);opacity:.45}
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:80px;-webkit-text-size-adjust:100%}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
body{margin:0;background:var(--paper);color:var(--ink);font:400 17px/1.6 var(--font);-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-underline-offset:.18em;text-decoration-thickness:1px}a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:6px}
code,pre{font-family:var(--mono);font-size:.86em}
:not(pre)>code{background:var(--sunk);padding:.1em .4em;border-radius:5px}
h1,h2,h3{line-height:1.12;margin:0;font-weight:750;letter-spacing:-.02em;text-wrap:balance}
p{margin:0 0 1em}ul,ol{margin:0 0 1em;padding-left:1.2em}
.wrap{max-width:var(--page);margin:0 auto;padding:0 var(--gutter)}
.skip{position:absolute;left:-999px;top:8px;z-index:100;background:var(--surface);padding:8px 14px;border-radius:8px}.skip:focus{left:12px}

.top{border-bottom:1px solid var(--line)}
.top .wrap{display:flex;align-items:center;gap:20px;min-height:64px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:10px;color:var(--ink);text-decoration:none;font-weight:750;font-size:18px;white-space:nowrap}
.brand small{font-size:12px;font-weight:700;color:var(--accent);border:1.5px solid currentColor;border-radius:6px;padding:0 5px;line-height:1.5}
.nav{display:flex;gap:2px;margin-left:auto;flex-wrap:wrap}
.nav a{color:var(--ink);text-decoration:none;font-weight:550;font-size:15px;padding:8px 10px;border-radius:8px}
.nav a:hover{background:var(--sunk)}

.hero{padding:clamp(40px,7vw,80px) 0 clamp(36px,6vw,64px)}
.hero h1{font-size:clamp(34px,5vw,54px);letter-spacing:-.03em;max-width:17em;margin-bottom:18px}
.lede{font-size:clamp(18px,1.8vw,20px);color:var(--muted);max-width:38em;margin-bottom:28px}
.fine{font-size:14px;color:var(--muted)}
.urlbox{display:flex;align-items:center;gap:6px;background:var(--surface);border:1.5px solid var(--accent);border-radius:12px;padding:6px 6px 6px 16px;max-width:560px;margin-bottom:12px}
.urlbox code{flex:1;min-width:0;font-size:15px;overflow-x:auto;white-space:nowrap;background:none;padding:6px 0}
.copy{font:650 14px/1 var(--font);padding:10px 12px;border-radius:8px;border:0;background:var(--accent-soft);color:var(--accent);cursor:pointer;flex:none}
.copy[data-state=done]{background:var(--accent);color:var(--on-accent)}
.copy[hidden]{display:none}

.section{padding:clamp(40px,6vw,72px) 0;border-top:1px solid var(--line)}
.section h2{font-size:clamp(26px,3.4vw,36px);margin-bottom:12px}
.section>.wrap>p.intro{color:var(--muted);font-size:18px;max-width:40em;margin-bottom:28px}
.asks{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
.asks li{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:16px 18px;font-size:16px}
.asks li::before{content:"“";color:var(--accent);font-weight:800;margin-right:2px}.asks li::after{content:"”";color:var(--accent);font-weight:800}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:22px;min-width:0}
.card h3{font-size:19px;margin-bottom:8px}
.card p{color:var(--muted);font-size:16px}
.card pre{background:var(--sunk);border-radius:8px;padding:12px 14px;overflow-x:auto;margin:0 0 10px;line-height:1.5}
.card p:last-child,.card pre:last-child{margin-bottom:0}
.tools{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:28px 36px}
.tools h3{font-size:16px;margin-bottom:10px}
.tools dl{margin:0;display:grid;gap:10px}
.tools dt{font:600 14px/1.3 var(--mono)}
.tools dd{margin:2px 0 0;color:var(--muted);font-size:15px;line-height:1.45}
.facts{display:grid;gap:10px;padding:0;list-style:none;max-width:44em;margin:0}
.facts li{padding-left:22px;position:relative}
.facts li::before{content:"";position:absolute;left:0;top:.62em;width:10px;height:4px;border-radius:2px;background:var(--accent)}

.article{max-width:720px;margin:0 auto;padding:clamp(36px,6vw,64px) var(--gutter) 24px}
.article h1{font-size:clamp(30px,4.5vw,42px);margin-bottom:10px}
.article h2{font-size:21px;margin:36px 0 10px}
.article li{margin:6px 0}

.foot{border-top:1px solid var(--line);padding:28px 0 40px;font-size:14px;color:var(--muted)}
.foot .wrap{display:flex;flex-wrap:wrap;gap:8px 24px;justify-content:space-between}
.foot a{color:var(--muted)}.foot nav{display:flex;gap:16px;flex-wrap:wrap}
`;

/** Copy buttons. Everything works without it (the buttons stay hidden). */
export const SITE_SCRIPT = `(()=>{for(const b of document.querySelectorAll("[data-copy]")){b.hidden=false;b.addEventListener("click",async()=>{const s=document.getElementById(b.dataset.copy);try{await navigator.clipboard.writeText(s.textContent.trim());b.dataset.state="done";b.textContent="Copied";setTimeout(()=>{b.dataset.state="";b.textContent="Copy"},1800)}catch{const r=document.createRange();r.selectNodeContents(s);getSelection().removeAllRanges();getSelection().addRange(r)}})}})();`;

export const SITE_SCRIPT_HASH = `sha256-${createHash("sha256").update(SITE_SCRIPT).digest("base64")}`;

/** Content-Security-Policy of the HTML pages: own stylesheet and images; scripts only by hash. */
export function pageCsp(script = false): string {
  return [
    "default-src 'none'",
    "style-src 'self'",
    "img-src 'self'",
    ...(script ? [`script-src '${SITE_SCRIPT_HASH}'`] : []),
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

export interface PageOptions {
  title: string;
  description?: string;
  body: string;
  version: string;
  /** URL of the stylesheet (versioned by the app, so it can be cached forever). */
  stylesheet: string;
  legal?: LegalLinks;
  /** The landing page itself (navigation links are in-page anchors). */
  onHome?: boolean;
  /** Include the inline script (the page's CSP must allow SITE_SCRIPT_HASH). */
  script?: boolean;
}

export function layout(p: PageOptions): string {
  const legal = p.legal ?? {};
  const anchor = (id: string) => (p.onHome ? `#${id}` : `/#${id}`);
  const nav = `<nav class="nav" aria-label="Main"><a href="${anchor("ask")}">Examples</a><a href="${anchor("connect")}">Connect</a><a href="${anchor("tools")}">Tools</a><a href="${anchor("limits")}">Limits</a><a href="${REPO_URL}" rel="noopener">GitHub</a></nav>`;
  const legalLinks = [
    `<a href="${esc(legal.privacyUrl ?? "/privacy")}">Privacy</a>`,
    legal.imprintUrl ? `<a href="${esc(legal.imprintUrl)}">Imprint</a>` : "",
    `<a href="${DOCS_URL}" rel="noopener">Docs</a>`,
    `<a href="${REPO_URL}/blob/main/LICENSE" rel="noopener">MIT license</a>`,
  ]
    .filter(Boolean)
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)}</title>${p.description ? `\n<meta name="description" content="${esc(p.description)}">` : ""}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${esc(p.stylesheet)}">
</head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap"><a class="brand" href="/">${logo()}<span>MakerWorld MCP</span><small>V2</small></a>${nav}</div></header>
<main id="main">${p.body}</main>
<footer class="foot"><div class="wrap"><span>Version ${esc(p.version)} · A community project, not affiliated with Bambu Lab.</span><nav aria-label="Legal">${legalLinks}</nav></div></footer>
${p.script ? `<script>${SITE_SCRIPT}</script>` : ""}</body></html>`;
}
