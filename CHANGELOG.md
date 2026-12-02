# Changelog — MakerWorld MCP V2

## 0.2.0 — 2026-12-02

First release, on GitHub only: the Claude Desktop extension (`makerworld-mcp.mcpb`) is attached to the release. Not on npm or in the MCP Registry yet, so `npx makerworld-mcp` does not work yet. Version 0.1.0 was never released. The server runs on the user's computer over stdio.

### Public tools (no account)

- Find models: `search_models` with MakerWorld's own filters (printer, print time, filament weight, license, category, time range, sort order), `browse_models` for homepage sections such as Trending, `list_categories`.
- Inspect a model: `get_model` (description, license, files, images, print profiles), `get_print_profile` (plates, filaments, slicer settings, rating distribution), `list_related_models` (similar models and remixes), `list_comments` (comments and ratings with reported print issues).
- People and collections: `get_user`, `list_user_models`, `search_users`, `get_collection`, `search_collections`.
- Contests and community: `list_contests`, `get_contest`, `search_posts`.
- Resource template `makerworld://models/{id}`; prompts `find_model` and `review_model`.

### Account tools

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
- Local only on purpose: no HTTP transport and no hosted server. All users of a shared server would share that request limit, and it could not offer the account tools.
