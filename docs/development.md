# Development

MCP server for makerworld.com on `@modelcontextprotocol/server` v2, Zod 4, Node ≥ 22, ESM.

## Setup and commands

```bash
npm install
npm run dev          # stdio server from source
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
| `src/index.ts` | Entry: stdio server, `login`, `logout`, `status`. |
| `src/server.ts` | `createServer`: one server per connection; registers all tool groups; server instructions, resources, prompts. |
| `src/mw/client.ts` | The only place that talks to MakerWorld: pacing (`Throttle`), cache, retries, errors with hints. |
| `src/mw/auth.ts`, `src/cli.ts` | Token file, e-mail code sign-in, terminal commands. |
| `src/mw/mappers.ts`, `src/mw/types.ts` | Raw answers → small summaries (HTML to text, URLs, licenses). |
| `src/tools/*.ts` | Tools by topic. `util.ts` has `safe()`, confirmations and shared inputs; `output.ts` the output schemas; `groups.ts` the grouping used by the README. |
| `test/helpers.ts` | `fakeApi()` and `connect()`: an in-process MCP client against the real server factory. |

The server is local only: it runs over stdio on the user's computer, and there is no HTTP transport
and no hosted instance. MakerWorld limits requests per IP address, so all users of a shared server
would live on one budget of about 30 requests per minute, and a shared server must not hold Bambu
Lab tokens. Account tools are always registered and answer with a sign-in hint when there is no
token.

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

## Claude Desktop extension (MCPB)

`npm run build && npm run build:mcpb` writes `build/makerworld-mcp.mcpb`: the npm package as
`npm pack` ships it, its production dependencies, and a manifest generated from `package.json` and
`server.json` (`scripts/mcpb-manifest.ts`). The build starts the staged server and lists its tools.
A new environment variable in `server.json` needs a field in `USER_CONFIG`, or the build fails.

## Releasing

Releases are on GitHub only so far: a release gets the `.mcpb` attached, and the `npm` and
`registry` jobs of `release.yml` are skipped until the repository variable `PUBLISH_PACKAGES` is
`true`. One-time setup before the first release to npm and the MCP Registry:

1. npmjs.com: create the package `makerworld-mcp` (first publish by hand with `npm publish --dry-run`
   to check, then set up **Trusted Publisher** → GitHub Actions, repository
   `JohnnyTheTank/makerworld-mpc-v2`, workflow `release.yml`, environment `release`).
2. GitHub: the environment `release` exists; set the repository variable `PUBLISH_PACKAGES` to
   `true` (`gh variable set PUBLISH_PACKAGES --body true`).
3. Remove the warning at the top of the README.

Each release:

1. Bump `version` in `package.json` and both versions in `server.json`; add `## X.Y.Z — date` to
   `CHANGELOG.md`.
2. Check without publishing: `npm pack --dry-run`, `npm run build:mcpb`, and the *Release* workflow
   with `dry_run` (its default when started by hand).
3. `gh release create vX.Y.Z` → `release.yml` attaches the `.mcpb` and, with `PUBLISH_PACKAGES`
   set, publishes to npm (with provenance) and registers the version in the MCP Registry.

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](../CONTRIBUTING.md) for the process, the Developer Certificate of Origin sign-off, tests and coding standards. Security issues go through [SECURITY.md](../SECURITY.md), not public issues.
