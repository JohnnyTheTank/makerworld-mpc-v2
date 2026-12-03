# Development

MCP server for makerworld.com on `@modelcontextprotocol/server` v2, Zod 4, Node ≥ 22, ESM.

## Setup and commands

```bash
npm install
npm run dev          # stdio server from source
npm test             # unit and in-process integration tests against a fake MakerWorld API
npm run e2e          # a few slow, read-only checks against the real API
npm run lint && npm run typecheck && npm run build
npm run inspect      # MCP Inspector on the built stdio server
```

`npm run e2e` runs the account checks too when `MAKERWORLD_TOKEN` is set (`whoami` and reading the
library; with `MW_E2E_DOWNLOAD=1` also one download into a temporary folder). It never changes the
account.

The public checks of `npm run e2e` are the early warning for changes of the undocumented API. They
run once a week on the maintainer's computer (a scheduled task: a fresh worktree of `origin/main`,
no token, one run, no retry), not in GitHub Actions: MakerWorld often answers data-center addresses
with a Cloudflare challenge (LIMIT-002 in `docs/makerworld/limits.md`).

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
| `src/lib/` | Small helpers without MakerWorld knowledge: `abort.ts` (cancellable waits, timeouts), `cache.ts` (`TtlCache`, TTL + LRU with in-flight de-duplication), `text.ts` (fuzzy matching, normalising, "Did you mean" hints). |
| `src/tools/*.ts` | Tools by topic. `util.ts` has `safe()`, confirmations and shared inputs; `output.ts` the output schemas (`OUTPUT_SHAPES`); `format.ts` the text views of results and the `UNTRUSTED` marker for user content; `groups.ts` the grouping used by the README and `CONFIRMED_TOOLS`; `downloads.ts` the only place that sees signed download URLs. |
| `scripts/` | `gen-readme-tools.ts` (README tool list), `tool-budget.ts` (size of `tools/list`), `build-mcpb.ts` and `mcpb-manifest.ts` (Claude Desktop extension and its settings, `USER_CONFIG`). |
| `test/helpers.ts` | `fakeApi()` and `connect()`: an in-process MCP client against the real server factory. |
| `test/unit/`, `test/integration/`, `test/e2e/`, `test/fixtures/` | Unit tests, tool tests against the fake API, the few live checks of `npm run e2e`, and shortened API answers with invented people. |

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
- Write down what surprised you, what MakerWorld gets wrong and what you could not check live as an
  entry in [docs/makerworld/](makerworld/README.md) (quirks, bugs, API gaps, limits, unverified
  calls), in the same change as the code that deals with it.

State of verification (2 December 2026, all against a live account):

- Checked live: public reads, account reads, both download calls, the e-mail code sign-in, like and
  unlike, follow and unfollow, the collection calls (create, add and remove a model, rename,
  delete), posting a comment and a reply and deleting both, and creating, changing and deleting a
  rating. Collection status 1 is private and 2 is public. Most changing calls answer 200 with an
  empty body, also sending the sign-in code; posting a comment answers with the whole comment, and
  the site's `message` field is not needed.
- What these checks found (delayed reads, empty answers, odd field names, the rating that cannot
  be given again) is in [docs/makerworld/](makerworld/README.md).
- The request each changing tool sends is pinned in `test/integration/payload-snapshots.test.ts`.
  A change that should leave the requests alone must leave its snapshot file untouched.

Publishing models (`publish_model`, `src/tools/publish.ts`), read from the website's code on
2 December 2026 (draft form, upload helpers; the site ships no source maps):

- `POST /design-user-service/my/upload` `{useType: "makerworld/model", fileNames}` (up to 20 names,
  the site sends `yyyy-MM-dd_<random>.<ext>`) answers `{urls, cdnPrefix}`: presigned PUT URLs. The file
  is PUT there with `Content-Type` and `Content-Disposition: attachment; filename="…"`, without the
  token; it is then served at the same path on the `cdnPrefix` host, without the query.
- Pictures only: `POST /design-user-service/my/process-files`
  `{source: "makerworld", files: [{s3Url: {url}}], options: [1]}` → `{taskId}`, polled with
  `GET /design-user-service/my/process-files?taskId=`.
- `POST /design-service/my/draft` (the form) → `{id}`; `PUT /design-service/my/draft/{id}` takes the
  whole form (the site sends it with `clickWhich` save or publish); `POST …/my/draft/{id}/submit` `{}`
  hands it to the review; `GET` reads a draft, `DELETE` deletes it.
- Fields: `title` (≤ 50), `summary` (HTML), `categoryId`, `tags`, `license`, `cover` (URL),
  `modelSource` (`original`), `modelFiles` (`modelName`, `modelSize`, `modelUrl`, `modelType`,
  `unikey`, …), `designPictures` (`{name, url}`) and `realPictures` (`{name, url, isRealLifePhoto: 1}`).
  Before publishing the website asks for at least 3 real photos (`realPictures`), at most 16 pictures
  of each kind, a cover, title, description, category, license and one model file (≤ 1.5 GB in all).
- Checked live on 2 December 2026 with the user's go-ahead (test draft created, read back and
  deleted): `/my/upload` (URLs on `or-cloud-makerworld-prod.s3.us-west-2.amazonaws.com`, served from
  `makerworld.bblmw.com`), the PUT, `process-files`, creating and saving a draft (title, HTML
  description, cover and model file were stored) and deleting it (`DELETE` with `{}`; the draft answers
  404 afterwards). A draft without photos has no `realPictures` field (QUIRK-007).
- Not checked live: submitting, and reading back `realPictures` (it needs real photos of a print):
  UNCHECKED-001 and UNCHECKED-002 in [docs/makerworld/unverified.md](makerworld/unverified.md).

## Claude Desktop extension (MCPB)

`npm run build && npm run build:mcpb` writes `build/makerworld-mcp.mcpb`: the npm package as
`npm pack` ships it, its production dependencies, and a manifest generated from `package.json` and
`server.json` (`scripts/mcpb-manifest.ts`). The build starts the staged server and lists its tools.
A new environment variable in `server.json` needs a field in `USER_CONFIG`, or the build fails.

## Releasing

Up to 0.2.0, releases were on GitHub only. 1.0.0 is the first release to npm and the MCP
Registry. A release always gets the `.mcpb` attached; the `npm` and `registry` jobs of
`release.yml` are skipped until the repository variable `PUBLISH_PACKAGES` is `true`. One-time
setup for the first release to npm and the MCP Registry, done by the maintainer (not by a coding
agent) right after creating its GitHub release:

1. npmjs.com: npm lets you set up a Trusted Publisher only for a package that already exists, so
   `makerworld-mcp` needs one first version published from the maintainer's own npm account. This
   is the only manual `npm publish`; every later version goes through `release.yml`.
   - Check first: `npm ci && npm run build && npm pack --dry-run` (`npm publish --dry-run` shows the
     same and publishes nothing).
   - Publish the version that `package.json` carries, from a clean checkout of its release tag:
     `npm login`, then `npm publish`. The `prepack` script builds `dist/` again. This version has no
     provenance statement; later ones get it from the workflow.
   - Package settings → **Trusted Publisher** → GitHub Actions: repository
     `JohnnyTheTank/makerworld-mpc-v2`, workflow `release.yml`, environment `release`.
   - The MCP Registry entry of that version: once step 2 is done, re-run the *Release* workflow run
     of that GitHub release (Actions → the run → *Re-run all jobs*; a re-run keeps the release event
     and tag, while a run started by hand is always a dry run). Its npm job skips a version that is
     already on npm, and the registry job registers it. Or wait for the next release.
2. GitHub: the environment `release` exists; set the repository variable `PUBLISH_PACKAGES` to
   `true` (`gh variable set PUBLISH_PACKAGES --body true`).

Each release:

1. Bump `version` in `package.json` and both versions in `server.json`; add `## X.Y.Z — date` to
   `CHANGELOG.md`.
2. Check without publishing: `npm pack --dry-run`, `npm run build:mcpb`, and the *Release* workflow
   started by hand (*Run workflow*), which is always a dry run. The CHANGELOG heading must carry the
   date, not "unreleased", or the release run stops.
3. `gh release create vX.Y.Z` → `release.yml` attaches the `.mcpb` and, with `PUBLISH_PACKAGES`
   set, publishes to npm (with provenance) and registers the version in the MCP Registry.

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](../CONTRIBUTING.md) for the process, the Developer Certificate of Origin sign-off, tests and coding standards. Security issues go through [SECURITY.md](../SECURITY.md), not public issues.
