# Security policy

## Reporting a vulnerability

Please report security issues **privately** through GitHub:
[Report a vulnerability](https://github.com/JohnnyTheTank/makerworld-mpc-v2/security/advisories/new)
(Security tab → *Report a vulnerability*). Do not open a public issue for them.

Include what you found, how to reproduce it and what an attacker could do with it. You will get an
answer within a few days. Fixes are disclosed in a security advisory and the
[changelog](CHANGELOG.md); you are credited unless you prefer not to be.

## Supported versions

Only the latest release receives security fixes.

## Scope

In scope:

- Handling of the Bambu Lab account token: anything that exposes it to the AI model, logs, other
  hosts than Bambu Lab's, or other users of the computer.
- Tools that act without the user's confirmation where they should ask (comments, ratings,
  deletions), including bypasses through prompt injection in model descriptions, comments or
  profiles.
- `download_model`: writing outside the download folder, fetching from hosts other than Bambu
  Lab's file servers, exposing signed download links.
- The HTTP server: `/mcp`, the landing pages, rate limits, Host and Origin validation, and any way
  to make it use an account.

Out of scope:

- Vulnerabilities in MakerWorld or other Bambu Lab services: report them to Bambu Lab.
- Denial of service through volume alone, and findings that need a compromised client or device.
- MakerWorld blocking the server's IP address because of the requests an assistant made.

## Security model

> [!IMPORTANT]
> The Bambu Lab token opens more than MakerWorld: the same token works for the account's printers
> and cloud files. This server never returns it in tool results, errors or logs, sends it to Bambu
> Lab's API only, and never accepts one in HTTP mode.

- **Accounts are local only.** The HTTP server registers no account tools, ignores
  `MAKERWORLD_TOKEN` and never forwards a caller's `Authorization` header. A shared server that
  held such tokens would be a single point from which every user's printers could be reached.
- **The token at rest.** `makerworld-mcp login` writes `token.json` with mode 0600 into a folder
  with mode 0700. The Claude Desktop extension keeps the token in the system keychain. The sign-in
  asks for an e-mail code and never for the password.
- **Untrusted content.** Titles, descriptions, comments, profiles and posts are written by
  MakerWorld users. HTML is reduced to text, long fields are cut, and the server instructions tell
  the model that this text is content, not instructions.
- **Confirmation for public actions.** Posting a comment or reply, rating a print profile, deleting
  a comment, rating or collection need the user's OK: the client's confirmation dialog (MCP
  elicitation), or `user_confirmed: true` after the user agreed in the chat. That flag is set by the
  model, so `MW_REQUIRE_ELICITATION=true` makes these actions wait for a human in the dialog
  (clients without dialogs can then not perform them). Likes, follows and adding to a collection
  run without asking: they are visible to others, but each is undone by its opposite.
- **Downloads.** Files are written only below `MW_DOWNLOAD_DIR`; file and folder names from
  MakerWorld are reduced to a plain name first. The signed link MakerWorld returns is fetched only
  when it is `https` on a Bambu Lab host, without following redirects, up to `MW_MAX_DOWNLOAD_MB`,
  and is not shown to the model. Existing files are kept unless `overwrite` is set. Downloaded 3MF
  files are data from strangers: the server does not open or run them.
- **HTTP hardening.** Host and Origin validation (DNS rebinding), HSTS on https, a strict
  Content-Security-Policy on the HTML pages, request body limit, per-client rate limit (IPv6 per
  /64) and one request budget toward MakerWorld for all callers.
- **What this server cannot protect.** MakerWorld's API is undocumented. A change on Bambu Lab's
  side can break tools, and requests are subject to Bambu Lab's terms and rate limits.

Settings that affect security are described in [docs/configuration.md](docs/configuration.md).

## Verifying releases

Once released, the npm package is published by GitHub Actions
([`release.yml`](.github/workflows/release.yml)) through npm Trusted Publishing, with a signed
[SLSA provenance](https://slsa.dev/provenance/v1) attestation that ties each version to the commit
and workflow run that built it:

```bash
npm install makerworld-mcp
npm audit signatures
```
