# Development

MCP server for makerworld.com on `@modelcontextprotocol/server` v2, Zod 4, Node ≥ 22, ESM.

## Setup and commands

```bash
npm install
npm run dev          # stdio server from source
npm run dev:http     # HTTP server from source on http://127.0.0.1:3000
npm test             # unit and in-process integration tests against a fake MakerWorld API
npm run e2e          # eight slow, read-only checks against the real API
npm run lint && npm run typecheck && npm run build
npm run inspect      # MCP Inspector on the built stdio server
```

`npm run e2e` runs the account checks too when `MAKERWORLD_TOKEN` is set (`whoami` and reading the
library; with `MW_E2E_DOWNLOAD=1` also one download into a temporary folder). It never changes the
account.

After changing a tool's name, description or annotations: `npx tsx scripts/gen-readme-tools.ts`
(CI fails when the README list is stale). `npx tsx scripts/tool-budget.ts` shows what `tools/list`
costs; `test/unit/tool-budget.test.ts` caps it.

## Architecture

| Path | What lives there |
|---|---|
| `src/index.ts` | Entry: stdio, `--http`, `login`, `logout`, `status`. |
| `src/server.ts` | `createServer`: one server per connection or request; registers tool groups by mode; server instructions, resources, prompts. |
| `src/mw/client.ts` | The only place that talks to MakerWorld: pacing (`Throttle`), cache, retries, errors with hints. |
| `src/mw/auth.ts`, `src/cli.ts` | Token file, e-mail code sign-in, terminal commands. |
| `src/mw/mappers.ts`, `src/mw/types.ts` | Raw answers → small summaries (HTML to text, URLs, licenses). |
| `src/tools/*.ts` | Tools by topic. `util.ts` has `safe()`, confirmations and shared inputs; `output.ts` the output schemas; `groups.ts` the grouping used by the README and the landing page. |
| `src/http/*.ts` | The public HTTP server: app, rate limit, client IP, landing pages, graceful shutdown. |
| `test/helpers.ts` | `fakeApi()` and `connect()`: an in-process MCP client against the real server factory. |

Modes: `local` (stdio; account tools are registered and answer with a sign-in hint when there is no
token) and `public` (HTTP; account tools are not registered, the client never gets a token).

### The MakerWorld API

Undocumented. Base `https://api.bambulab.com/v1`; the same paths exist under
`https://makerworld.com/api/v1` with the site's cookie. Sources: the community notes in
[Doridian/OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI), the filter list from
`GET /search-service/cfg2`, and the website's own requests. When an endpoint changes:

- Read endpoints: open the page on makerworld.com with the browser's network tab, or call the path
  with `curl`. Most pages are rendered on the server, so their data requests do not show up; the
  paths are in the site's JavaScript bundles (search for the service prefix, e.g. `design-service`).
- Account endpoints need the `token` cookie as `Authorization: Bearer`.
- Record a shortened answer as a fixture in `test/fixtures/` with invented people, and test against
  it.

State of verification (2 December 2026):

- Checked live: public reads, account reads, both download calls, like and unlike, follow and
  unfollow, the collection calls (create, add and remove a model, rename, delete), and posting and
  deleting a comment. Collection status 1 is private and 2 is public. Most changing calls answer
  200 with an empty body; posting a comment answers with the whole comment, and the site's
  `message` field is not needed.
- After a change, MakerWorld's read endpoints show the old state for a few seconds (`hasLike`,
  `isFollowed`, counts). A check right after a write is not a reliable test.
- Not run against a live account: replying to a comment and rating update/delete. They carry the
  method, path and body the website sends.

Not built yet: publishing models. The website's calls are `POST /design-user-service/my/upload`
(presigned upload URLs), `POST /design-service/my/draft`, `PUT /my/draft/{id}`,
`POST /my/draft/{id}/submit`; the draft body has to be recorded from a real draft first.

## Hosting

A remote server shares one IP address among all users, and MakerWorld limits requests per address
(see [configuration](configuration.md#requests-to-makerworld)). Two things decide whether hosting
works at all:

1. **Does MakerWorld answer from the platform's network?** The API sits behind Cloudflare, which
   may challenge datacenter addresses. The *Hosting probe* workflow
   (`.github/workflows/hosting-probe.yml`, started by hand) sends four requests from a GitHub runner
   and reports the status codes. A runner is not the hosting platform: repeat the check from there,
   e.g. `fly machine run --rm curlimages/curl -- -sS -o /dev/null -w '%{http_code}\n' 'https://api.bambulab.com/v1/design-service/design/category'`.
2. **Is 30 requests per minute for everyone enough?** One model lookup with comments is three
   requests. The cache helps with popular models, not with searches.

Until both are answered, the HTTP mode is for self-hosting in your own network.

## Claude Desktop extension (MCPB)

`npm run build && npm run build:mcpb` writes `build/makerworld-mcp.mcpb`: the npm package as
`npm pack` ships it, its production dependencies, and a manifest generated from `package.json` and
`server.json` (`scripts/mcpb-manifest.ts`). The build starts the staged server and lists its tools.
A new environment variable in `server.json` needs a field in `USER_CONFIG`, or the build fails.

## Releasing

Nothing has been published yet. One-time setup before the first release:

1. npmjs.com: create the package `makerworld-mcp` (first publish by hand with `npm publish --dry-run`
   to check, then set up **Trusted Publisher** → GitHub Actions, repository
   `JohnnyTheTank/makerworld-mpc-v2`, workflow `release.yml`, environment `release`).
2. GitHub: create the environments `release` (and `production` with `FLY_API_TOKEN` if the server
   is hosted).
3. Remove the pre-release warning at the top of the README and set the date in `CHANGELOG.md`.

Each release:

1. Bump `version` in `package.json` and both versions in `server.json`; add `## X.Y.Z — date` to
   `CHANGELOG.md`.
2. Check without publishing: `npm pack --dry-run`, `npm run build:mcpb`, and the *Release* workflow
   with `dry_run` (its default when started by hand).
3. `gh release create vX.Y.Z` → `release.yml` publishes to npm (with provenance), attaches the
   `.mcpb` and registers the version in the MCP Registry. `deploy.yml` runs only when started by
   hand.

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](../CONTRIBUTING.md) for the process, the Developer Certificate of Origin sign-off, tests and coding standards. Security issues go through [SECURITY.md](../SECURITY.md), not public issues.
