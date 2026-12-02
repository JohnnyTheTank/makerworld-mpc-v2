<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/JohnnyTheTank/makerworld-mpc-v2/main/docs/assets/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/JohnnyTheTank/makerworld-mpc-v2/main/docs/assets/logo-light.svg" alt="MakerWorld MCP V2" width="96">
  </picture>
  <h1>MakerWorld MCP V2</h1>
  <p>
    <b>Let your AI assistant search, compare and download 3D models on MakerWorld.</b><br>
    Models · print profiles · ratings &amp; comments · creators · collections · contests · your own library
  </p>
  <p>
    <a href="#quickstart">Quickstart</a> ·
    <a href="#tools">Tools</a> ·
    <a href="#your-account">Your account</a> ·
    <a href="#faq">FAQ</a> ·
    <a href="docs/configuration.md">Configuration</a> ·
    <a href="docs/development.md">Development</a>
  </p>
  <p>
    <a href="https://github.com/JohnnyTheTank/makerworld-mpc-v2/actions/workflows/ci.yml"><img src="https://github.com/JohnnyTheTank/makerworld-mpc-v2/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="https://modelcontextprotocol.io/specification/2026-07-28"><img src="https://img.shields.io/badge/MCP_spec-2026--07--28-6e40c9?logo=modelcontextprotocol" alt="MCP spec 2026-07-28"></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/JohnnyTheTank/makerworld-mpc-v2" alt="MIT license"></a>
  </p>
</div>

> [!NOTE]
> Community project, not affiliated with Bambu Lab. MakerWorld has no public API: this server uses the API of the website and the Bambu Handy app, which can change or stop working without notice.

> [!WARNING]
> Version 0.2.0 is on GitHub only and not on npm yet, so the `npx makerworld-mcp` commands below do not work yet. Until then, install the Claude Desktop extension from the [latest release](https://github.com/JohnnyTheTank/makerworld-mpc-v2/releases/latest) or run the server from a checkout ([Run locally](#run-locally)). Replies, ratings and submitting a model for publication follow the website's own requests but have not been tried against a live account yet; see the [changelog](CHANGELOG.md).

## What you can do

- **Find models** with the site's own filters: printer, print time, filament weight, license, category, time range.
- **Judge a model before printing**: print profiles with print time, filament and rating, the newest ratings and the comments about print problems.
- **Look at people and collections**: what a creator published, which collections they keep, running contests.
- **With your Bambu Lab account**: download 3MF print profiles and model files, like and collect models, follow creators, comment and rate, and upload your own models as drafts and publish them (with at least three real photos of your print, as MakerWorld requires). Public actions wait for your confirmation.

## Quickstart

The server runs on your computer over stdio and needs [Node.js](https://nodejs.org) 22 or newer (`node --version`), except as a Claude Desktop extension. Searching and reading need no account and no API key; the account tools tell you how to sign in until you did ([Your account](#your-account)). There is no hosted version: see the [FAQ](#faq).

> [!IMPORTANT]
> **Before the npm release** (now): `npx -y makerworld-mcp` does not work yet. Build the server from a checkout instead:
>
> ```bash
> git clone https://github.com/JohnnyTheTank/makerworld-mpc-v2.git
> cd makerworld-mpc-v2
> npm ci && npm run build
> pwd   # the absolute path to use below
> ```
>
> In every client snippet below, replace `npx -y makerworld-mcp` with `node /absolute/path/to/makerworld-mpc-v2/dist/index.js` (on Windows e.g. `C:/Users/you/makerworld-mpc-v2/dist/index.js`; forward slashes work and need no escaping in JSON). Use an absolute path: clients start the server from a folder of their own, and most do not expand `~`. For example:
>
> ```bash
> claude mcp add makerworld -- node /absolute/path/to/makerworld-mpc-v2/dist/index.js
> ```
>
> ```json
> {
>   "mcpServers": {
>     "makerworld": {
>       "command": "node",
>       "args": ["/absolute/path/to/makerworld-mpc-v2/dist/index.js"]
>     }
>   }
> }
> ```
>
> The terminal commands work the same way: `node dist/index.js login` instead of `npx -y makerworld-mcp login`. After `git pull`, run `npm ci && npm run build` again and restart your client. Or skip all this and install the Claude Desktop extension below.

**Claude Code**

```bash
claude mcp add makerworld -- npx -y makerworld-mcp
```

**Claude Desktop** — `claude_desktop_config.json` (Settings → Developer → Edit Config):

```json
{
  "mcpServers": {
    "makerworld": {
      "command": "npx",
      "args": ["-y", "makerworld-mcp"]
    }
  }
}
```

**Cursor** — `~/.cursor/mcp.json` for all projects, or `.cursor/mcp.json` in one project:

```json
{
  "mcpServers": {
    "makerworld": {
      "command": "npx",
      "args": ["-y", "makerworld-mcp"]
    }
  }
}
```

**VS Code** — `.vscode/mcp.json` in the workspace (or *MCP: Open User Configuration* for all workspaces). VS Code uses `servers`, not `mcpServers`:

```json
{
  "servers": {
    "makerworld": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "makerworld-mcp"]
    }
  }
}
```

**Other clients** — add a stdio server with the command `npx` and the arguments `-y makerworld-mcp`.

**Claude Desktop extension** — every [release](https://github.com/JohnnyTheTank/makerworld-mpc-v2/releases/latest) attaches `makerworld-mcp.mcpb`. Opening it installs the server without Node.js or a config file. Its settings dialog has five fields, all optional: the account token, the download folder, your setup (text appended to the server instructions, e.g. your printer), *Confirm only through dialogs* and the request timeout. They map to the variables in [docs/configuration.md](docs/configuration.md). Without a token in the dialog, the extension uses the token stored by `makerworld-mcp login`.

> [!TIP]
> **Windows:** `npx` is a batch file (`npx.cmd`) there, and clients that start commands without a shell can fail with `spawn npx ENOENT`. Use `"command": "cmd"` with `"args": ["/c", "npx", "-y", "makerworld-mcp"]`, or the `node …\dist\index.js` form above.

### Passing the account token

The simplest way: run `makerworld-mcp login` once in a terminal ([Your account](#your-account)). It stores the token in a file only you can read, and the server picks it up from there, so the token never sits in a client's config file, which is easy to share or commit by accident.

If you use a token from the browser instead, give it to the server as the environment variable `MAKERWORLD_TOKEN`:

```bash
claude mcp add --env MAKERWORLD_TOKEN=your-token makerworld -- npx -y makerworld-mcp
```

In JSON configs, add `"env": { "MAKERWORLD_TOKEN": "your-token" }` next to `"args"`. VS Code can ask for it instead of storing it:

```json
{
  "inputs": [
    { "type": "promptString", "id": "makerworld-token", "description": "Bambu Lab token", "password": true }
  ],
  "servers": {
    "makerworld": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "makerworld-mcp"],
      "env": { "MAKERWORLD_TOKEN": "${input:makerworld-token}" }
    }
  }
}
```

Never commit a config that contains the token.

## Example prompts

- "Find a well-rated cable clip for a 20 mm desk edge that prints in under an hour on an A1 mini."
- "What do people say about print problems with this model? https://makerworld.com/en/models/…"
- "Which Gridfinity bins are trending this week, and which of them allow commercial use?"
- "Compare the three most downloaded print profiles of this model by print time and filament."
- "Download the best-rated profile for my P1S." (needs your account)
- "Save this to my Workshop collection and follow the creator." (needs your account)

## Tools

<!-- START AUTOMATED TOOLS -->
<!-- Generated by scripts/gen-readme-tools.ts — do not edit by hand. -->

**27 tools** · 📖 read-only · ✏️ changes data · ⚠️ needs confirmation · 🔑 needs your Bambu Lab account

<details>
<summary><b>🔎 Find models</b> (3)</summary>

| | Tool | What it does |
|:-:|---|---|
| 📖 | `search_models` | Search 3D models by keyword, or list the models of a category without one. |
| 📖 | `browse_models` | List the models of a homepage section such as Trending, a top-level category or a current campaign. |
| 📖 | `list_categories` | The category tree (ids and names) for the category filter of search_models. |

</details>

<details>
<summary><b>🧩 Inspect a model</b> (4)</summary>

| | Tool | What it does |
|:-:|---|---|
| 📖 | `get_model` | One model with description, license, creator, counts, categories, tags, file list, image URLs and its print profiles (printer, print time, filament, rating). |
| 📖 | `get_print_profile` | One print profile of a model (a sliced 3MF for a printer): printer and other printers it is sliced for, plates, print time, filaments, slicer settings, rating distribution and the uploader's notes. |
| 📖 | `list_related_models` | Models similar to a model, or the remixes made from it. |
| 📖 | `list_comments` | Comments and print-profile ratings of a model, with stars, text, reported print issues, like and reply counts and the first replies. |

</details>

<details>
<summary><b>👥 People & collections</b> (5)</summary>

| | Tool | What it does |
|:-:|---|---|
| 📖 | `get_user` | A user's public profile with bio, links, follower and model counts, received downloads, prints, likes and boosts, and pinned models. |
| 📖 | `list_user_models` | The models a user has published, newest first. |
| 📖 | `search_users` | Find creators and other users by name or handle. |
| 📖 | `get_collection` | The models in a public collection (pass collection), or the public collections of a user (pass user). |
| 📖 | `search_collections` | Find public collections (user-curated lists of models) by keyword. |

</details>

<details>
<summary><b>🏆 Contests & community</b> (3)</summary>

| | Tool | What it does |
|:-:|---|---|
| 📖 | `list_contests` | Design contests, newest first, with status, dates, number of entries and prizes. |
| 📖 | `get_contest` | One contest with its theme, rules, judging criteria, prizes and the awarded models once results are out. |
| 📖 | `search_posts` | Search community posts (makes, questions, showcases) by keyword. |

</details>

<details>
<summary><b>👤 Your account</b> (4)</summary>

| | Tool | What it does |
|:-:|---|---|
| 📖 | `whoami` 🔑 | The signed-in account with name, handle, uid, points, boosts, follower and model counts, and the number of unread notifications. |
| 📖 | `list_my_models` 🔑 | The signed-in account's own uploads as a list: published models (kind: published, the default), drafts that are not yet public (drafts), or print profiles added to own or other people's models (print_profiles). |
| 📖 | `list_my_library` 🔑 | The signed-in account's library as a list: liked models (kind: liked, the default), own collections with their ids for save_to_collection (collections), recently viewed models (history), new models of followed creators (following), or given ratings and print profiles that wait for one, with ids for rate_print_profile (ratings). |
| ✏️ | `download_model` 🔑 | Download a file of a model to this computer and return its path. |

</details>

<details>
<summary><b>⭐ Your library</b> (4)</summary>

| | Tool | What it does |
|:-:|---|---|
| ✏️ | `like_model` 🔑 | Like a model with the signed-in account, or take the like back (liked: false). |
| ✏️ | `save_to_collection` 🔑 | Put a model into one of the signed-in account's collections, or take it out (remove: true). |
| ⚠️ | `manage_collection` 🔑 | Create, change or delete a collection of the signed-in account. |
| ✏️ | `follow_user` 🔑 | Follow a creator with the signed-in account, or stop following (follow: false). |

</details>

<details>
<summary><b>💬 Comments & ratings</b> (3)</summary>

| | Tool | What it does |
|:-:|---|---|
| ⚠️ | `post_comment` 🔑 | Post a public comment on a model with the signed-in account, or reply to a comment (reply_to: comment id from list_comments). |
| ⚠️ | `rate_print_profile` 🔑 | Rate a print profile with 1–5 stars and an optional text, or change the account's rating. |
| ⚠️ | `delete_comment` 🔑 | Delete one of the signed-in account's own comments or replies (comment_id) or take back one of its ratings (rating_id). |

</details>

<details>
<summary><b>📤 Publish models</b> (1)</summary>

| | Tool | What it does |
|:-:|---|---|
| ⚠️ | `publish_model` 🔑 | Upload a model of the signed-in account. |

</details>
<!-- END AUTOMATED TOOLS -->

The server also offers the resource templates `makerworld://models/{id}` and `makerworld://users/{uid}` and two prompts (`find_model`, `review_model`).

## Your account

Account tools (🔑 above) need a sign-in. Sign in once:

```bash
npx -y makerworld-mcp login
```

(From a checkout before the npm release: `node dist/index.js login`.) The command asks for the e-mail address of your Bambu Lab account, has Bambu Lab send a code to it and stores the token that the code buys in a file readable by you only. It never asks for your password. Restart your MCP client afterwards. `npx -y makerworld-mcp status` shows where the token comes from (without showing it) and checks it with MakerWorld, `npx -y makerworld-mcp logout` removes the file.

Where the token file is:

| | Path |
|---|---|
| macOS, Linux | `~/.config/makerworld-mcp/token.json`, or `$XDG_CONFIG_HOME/makerworld-mcp/token.json` when `XDG_CONFIG_HOME` is set |
| Windows | `%USERPROFILE%\.config\makerworld-mcp\token.json` (the file mode 0600 has no effect there; your user profile's permissions protect it) |
| Any system | `$MW_CONFIG_DIR/token.json` when `MW_CONFIG_DIR` is set; it wins over both |

The server looks for the file with *its own* environment. If you set `MW_CONFIG_DIR` or `XDG_CONFIG_HOME` in your shell for `login`, set the same variable in the client's config too, or the server looks in the default place. A `MAKERWORLD_TOKEN` in the environment always wins over the file.

> [!NOTE]
> The e-mail code sign-in follows the community documentation of the Bambu Lab account API and has not been run against a live account yet (see the [changelog](CHANGELOG.md)). If it fails, the token of the browser session below works in any case.

Accounts with two-factor authentication, and networks from which Bambu Lab blocks scripted sign-ins, use the token of the browser session instead: sign in on makerworld.com, open the developer tools → Application → Cookies → `makerworld.com`, copy the value of the cookie named `token` and set it as `MAKERWORLD_TOKEN` ([Passing the account token](#passing-the-account-token)).

> [!IMPORTANT]
> The token is valid for about three months and also opens your printers and cloud files at Bambu Lab. The server sends it to Bambu Lab only and never puts it into tool results, errors or logs. Treat it like a password.

What the server does with the account:

- **Reading** (`whoami`, `list_my_models`, `list_my_library`) and **downloads** run without asking. A download counts as a download on MakerWorld; files are saved below `~/Downloads/makerworld` (`MW_DOWNLOAD_DIR`).
- **Library changes** (likes, collections, follows) run without asking, because each has its opposite. Deleting a collection asks first.
- **Comments and ratings** are public under your name. The assistant shows you the exact text, and the server acts only after you agreed: through your client's confirmation dialog or, in clients without one, after you said yes in the chat. `MW_REQUIRE_ELICITATION=true` accepts the dialog only.

Not offered on purpose: redeeming points, boosts, purchases, direct messages, reports and anything that controls a printer.

## Run locally

```bash
git clone https://github.com/JohnnyTheTank/makerworld-mpc-v2.git
cd makerworld-mpc-v2
npm ci
npm run build
node dist/index.js            # stdio; waits for a client, logs to stderr
node dist/index.js status     # or login, logout, --help
```

Point your client at `node /absolute/path/to/makerworld-mpc-v2/dist/index.js` as shown in the [Quickstart](#quickstart). All settings are environment variables: [docs/configuration.md](docs/configuration.md). To try settings from a file, copy `.env.example` to `.env` and start the server with `node --env-file=.env dist/index.js`; nothing reads `.env` on its own.

## Troubleshooting

**Where are the logs?** The server writes to stderr only (stdout carries the protocol). On start it prints one line such as `[makerworld-mcp] 0.2.0 ready on stdio (public data only)`, or `(with account)` when it found a token. Where clients show stderr:

- **Claude Code**: `/mcp` shows the server's state; start `claude --debug` for its output.
- **Claude Desktop**: `~/Library/Logs/Claude/mcp-server-makerworld.log` on macOS, `%APPDATA%\Claude\logs\mcp-server-makerworld.log` on Windows (Settings → Developer also opens the folder; the extension's log is there too).
- **Cursor**: View → Output → *MCP Logs*.
- **VS Code**: Command Palette → *MCP: List Servers* → makerworld → *Show Output*.

**Is my account set up?** Run `npx -y makerworld-mcp status` (or `node dist/index.js status`). It says whether the token comes from `MAKERWORLD_TOKEN`, from the token file (with the date it expires) or from nowhere, and checks a configured token with one request to MakerWorld: it names the signed-in account, or says that MakerWorld refuses the token (exit code 1). An expired token file counts as none. Run `status` with the same environment as your client: a variable set only in the client's config is not visible in your terminal, and the other way round.

**The server does not start, or exits at once.** Check `node --version`: Node.js 22 or newer is required; older versions are not supported and may fail at start (npm only warns `EBADENGINE`, it does not stop). Clients started from the Dock or Start menu may find a different `node` than your terminal, e.g. one from a version manager; put the full path of the right `node` into `"command"`. On Windows see the `npx` tip in the [Quickstart](#quickstart).

**"rate limited" or "budget used up".** MakerWorld blocks an IP address for minutes after about 30 requests in half a minute. So the server sends at most 30 requests per minute, 300 ms apart. A tool call that would have to wait more than 20 seconds for its turn is not sent and answers with the wait time instead. After an HTTP 429 from MakerWorld the server sends nothing for the time MakerWorld asks for (5 seconds to 15 minutes), or for 60 seconds, and every call in that time answers with the remaining wait. Wait, then ask for fewer things at once. Several servers on one network (two clients, a colleague) share the same limit. Settings: [docs/configuration.md → Requests to MakerWorld](docs/configuration.md#requests-to-makerworld).

**"bot protection blocked this request".** MakerWorld answered with a Cloudflare page. Wait a few minutes; if it keeps happening, MakerWorld does not accept requests from this network (some VPNs and data centers).

**`login` fails.** "two-factor authentication" or "answered HTTP … without JSON" (Bambu Lab blocks scripted sign-ins from this network) both mean: use the token of the browser session ([Your account](#your-account)). A wrong or expired code says so; run `login` again. A token that stopped working (HTTP 401) needs a new `login` or a fresh `MAKERWORLD_TOKEN`; tokens last about three months.

**Behind a proxy.** Node's built-in `fetch`, which the server uses, ignores `HTTP_PROXY` and `HTTPS_PROXY` by default. On Node 24, also set `NODE_USE_ENV_PROXY=1` in the server's environment and it uses them. Otherwise the server needs direct access to `api.bambulab.com` (and Bambu Lab's file servers for downloads).

## Security

Titles, descriptions, comments and profiles are written by MakerWorld users and reach the model as marked, untrusted content. Public actions need your confirmation, downloads stay inside the download folder and are fetched from Bambu Lab's file servers only, and the account token never leaves your computer except toward Bambu Lab. The full model and how to report a vulnerability: [SECURITY.md](SECURITY.md).

## FAQ

**Is this allowed?** The server makes the same requests as the website, at a slow pace, and identifies itself with its own User-Agent. Bambu Lab does not document or support this API. Use it for yourself, respect the license of every model, and do not build a scraper on it.

**Is there a hosted version or a remote connector?** No, on purpose. MakerWorld limits requests per IP address, so all users of one server would share a budget of about 30 requests per minute. And the account features need your Bambu Lab token, which also opens your printers and cloud files and should not sit on a shared server. The server therefore runs on your computer only, over stdio.

**Why does a tool answer "rate limited"?** MakerWorld blocks an IP address for a few minutes after a burst of requests. The server paces its requests and caches answers; when the budget is used up, a tool says how long to wait. More in [Troubleshooting](#troubleshooting).

**Can it print a model?** No. It downloads the 3MF to your computer; opening it in Bambu Studio or OrcaSlicer and printing is up to you.

**Does it work with makerworld.com.cn?** Model URLs of the Chinese site are understood, but the server talks to the global API only.

**Why are model files sometimes not downloadable?** Some models cost points or are exclusive to members. The server then says so and links the model.

## More

- [Configuration](docs/configuration.md) · [Development and releases](docs/development.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)
- API notes this server builds on: [Doridian/OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI)

## License

[MIT](LICENSE). Models on MakerWorld belong to their creators and come with their own licenses.
