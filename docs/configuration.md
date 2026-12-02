# Configuration

Everything is set through environment variables. All of them are optional: without any, the server
runs over stdio with the public, read-only tools.

## Environment variables

| Variable | Default | What it does |
|---|---|---|
| `MAKERWORLD_TOKEN` | – | Bambu Lab account token for the account tools. Wins over the token file written by `makerworld-mcp login`. Ignored in HTTP mode. |
| `MW_DOWNLOAD_DIR` | `~/Downloads/makerworld` | Folder below which `download_model` saves files (one subfolder per model). A leading `~` is resolved. |
| `MW_MAX_DOWNLOAD_MB` | `1024` | Largest file `download_model` keeps. |
| `MW_MCP_INSTRUCTIONS` | – | Text appended to the server instructions, e.g. your printer and materials. |
| `MW_REQUIRE_ELICITATION` | `false` | `true`: comments, ratings and deletions run only after the client's confirmation dialog; `user_confirmed` is ignored. Clients without dialogs can then not perform them. |
| `MW_MAX_REQUESTS_PER_MINUTE` | `30` | Most requests the process sends to MakerWorld per minute; `0` removes the budget. |
| `MW_MIN_REQUEST_INTERVAL_MS` | `300` | Shortest gap between two requests to MakerWorld. |
| `MW_REQUEST_TIMEOUT_MS` | `30000` | Timeout per request to MakerWorld. |
| `MW_CONFIG_DIR` | `~/.config/makerworld-mcp` (or `$XDG_CONFIG_HOME/makerworld-mcp`) | Where `login` keeps `token.json`. |
| `MW_API_URL` | `https://api.bambulab.com/v1` | Base URL of the API. For tests. With a token set, the token is sent there. |

### Commands

| Command | What it does |
|---|---|
| `makerworld-mcp` | The server over stdio. |
| `makerworld-mcp --http` | The public, read-only server over streamable HTTP. |
| `makerworld-mcp login` | Signs in with an e-mail code and stores the token (file mode 0600). |
| `makerworld-mcp logout` | Deletes the stored token. |
| `makerworld-mcp status` | Says where the token comes from, without showing it. |

### Requests to MakerWorld

MakerWorld has no public API and limits requests per IP address. Measured in December 2026: about
30 searches within 30 to 40 seconds get the address answered with HTTP 429 and a Cloudflare page for
several minutes. The server therefore

- sends requests one after another with a gap (`MW_MIN_REQUEST_INTERVAL_MS`),
- keeps to a budget per minute (`MW_MAX_REQUESTS_PER_MINUTE`); a tool call that would have to wait
  longer than 20 seconds answers with the wait time instead of sending anything,
- caches public answers in memory: lists for a minute, model details for five minutes, categories
  and filter options for an hour. Answers of the account tools are not cached.

## Remote server

`makerworld-mcp --http` (or the Docker image) serves `/mcp` with the public tools only. It has no
sign-in and takes no token.

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Port. |
| `HOST` | `127.0.0.1` | Address to listen on (`0.0.0.0` in the Docker image). |
| `PUBLIC_URL` | `http://<HOST>:<PORT>` | The URL users reach the server at. Its host is the only one accepted in `Host` and `Origin` headers, unless `ALLOWED_HOSTS` adds more. |
| `ALLOWED_HOSTS` | – | Further host names, comma-separated. |
| `RATE_LIMIT_PER_MINUTE` | `60` | Requests to `/mcp` per minute and client IP address. |
| `TRUST_PROXY_HOPS` | `0` | Number of reverse proxies in front of the server whose `X-Forwarded-For` entry is trusted. |
| `TRUST_CLIENT_IP_HEADER` | – | A header the platform's proxy sets to the client address, e.g. `Fly-Client-IP`. Set it only when every request passes that proxy. |
| `IMPRINT_URL`, `PRIVACY_URL` | – | Links in every page footer. Without `PRIVACY_URL` the server's own `/privacy` page is linked. |
| `SHUTDOWN_TIMEOUT_SECONDS` | `25` | How long running requests may finish after SIGTERM. |

All users of a remote server share its IP address toward MakerWorld, and with it one budget of
`MW_MAX_REQUESTS_PER_MINUTE`. Run **one** instance: a second one doubles the load from the same
network and keeps its own cache and limits.

### Docker

```bash
docker build -t makerworld-mcp .
docker run -p 3000:3000 -e PUBLIC_URL=http://localhost:3000 makerworld-mcp
scripts/smoke-test.sh http://localhost:3000
```

### Fly.io

`fly.toml` describes one always-on machine. Before the first deployment, check that MakerWorld
answers from the platform's network at all ([development notes](development.md#hosting)). Then:

```bash
fly launch --no-deploy --copy-config
fly deploy --ha=false
```

or start the *Deploy* workflow by hand after adding `FLY_API_TOKEN` to the `production` environment
of the repository. Change `PUBLIC_URL` in `fly.toml` when the server gets its own domain.
