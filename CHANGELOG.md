# Changelog — MakerWorld MCP V2

## 0.1.0 — unreleased

First version. Not published to npm, the MCP Registry or a hosted server yet.

### Public tools (local and hosted, no account)

- Find models: `search_models` with MakerWorld's own filters (printer, print time, filament weight, license, category, time range, sort order), `browse_models` for homepage sections such as Trending, `list_categories`.
- Inspect a model: `get_model` (description, license, files, images, print profiles), `get_print_profile` (plates, filaments, slicer settings, rating distribution), `list_related_models` (similar models and remixes), `list_comments` (comments and ratings with reported print issues).
- People and collections: `get_user`, `list_user_models`, `search_users`, `get_collection`, `search_collections`.
- Contests and community: `list_contests`, `get_contest`, `search_posts`.
- Resource template `makerworld://models/{id}`; prompts `find_model` and `review_model`.

### Account tools (local server only)

- `makerworld-mcp login` signs in with the e-mail code of the Bambu Lab account and stores the token for the user only; `logout` and `status` manage it. `MAKERWORLD_TOKEN` takes a token from the browser session instead.
- Reading: `whoami`, `list_my_models` (published, drafts, print profiles), `list_my_library` (likes, collections, history, following feed, ratings).
- `download_model` saves a print profile's 3MF or one of the creator's model files below the download folder. Files come from Bambu Lab's file servers only and are limited in size.
- Library: `like_model`, `save_to_collection`, `manage_collection`, `follow_user`.
- Public writing, after the user's confirmation: `post_comment`, `rate_print_profile`, `delete_comment`.

### Known limits

- Likes, follows, collections and posting and deleting a comment were checked against a live account, like reading and downloading. Replies and ratings send the requests the website sends, read from its code, and were checked against a fake API only.
- The e-mail code sign-in follows the community documentation of the Bambu Lab account API and was not run against a live account. The token of the browser session works in any case.
- Publishing models (drafts, file and image upload) is not part of this version.
- MakerWorld limits requests per IP address. The server paces its requests (at most 30 per minute by default) and caches answers.

### HTTP server

- `makerworld-mcp --http`: the public tools over streamable HTTP, without sign-in and without tokens. Landing page, privacy page, server card, `/healthz`, Host and Origin checks, per-client rate limit, one request budget toward MakerWorld for all users.
- Dockerfile and `fly.toml` for a single-machine deployment.
