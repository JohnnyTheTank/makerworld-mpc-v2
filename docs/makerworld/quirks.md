# Quirks

Behaviour that is probably intended but surprising. **Reported** is `n/a` for behaviour that is
clearly intended and `no` where Bambu Lab might want to change it. Format:
[README](README.md#entry-format).

### QUIRK-001 Reads right after a change show the old state

- **Area:** library · **Status:** open · **Evidence:** live · **Last verified:** 2026-12-02 (v1.0.0)
- **Observed:** After a like, follow or collection change, the read endpoints keep showing the old state (`hasLike`, `isFollowed`, counts) for a few seconds. A check right after a write is not a reliable test.
- **Server handling:** Tools report the change from the request they sent, not from a new read, and say that MakerWorld shows it with a delay. Answers cached before the change are dropped (`src/tools/library.ts`, `src/mw/client.ts`).
- **Reported:** n/a
- **Sources:** CHANGELOG 1.0.0

### QUIRK-002 Comments name their author in `user`, ratings in `creator`

- **Area:** comments · **Status:** open · **Evidence:** live · **Last verified:** 2026-12-02 (v1.0.0)
- **Observed:** The comment and rating list (`/comment-service/commentandrating`) mixes both kinds; a comment carries its author in `user`, a rating in `creator`.
- **Server handling:** The mappers read `creator` and fall back to `user` (`src/mw/mappers.ts`).
- **Reported:** n/a
- **Sources:** `test/fixtures/data.ts`

### QUIRK-003 Pending ratings carry the date 1970-01-01

- **Area:** ratings · **Status:** open · **Evidence:** live · **Last verified:** 2026-12-02 (v1.0.0)
- **Observed:** Print profiles that wait for the account's rating (`/comment-service/rating/my`) have the timestamp 1970-01-01 instead of no date.
- **Server handling:** Dates on 1970-01-01 are treated as missing (`src/mw/mappers.ts`).
- **Reported:** no
- **Sources:** `test/unit/mappers.test.ts`

### QUIRK-004 The personal homepage sections answer with no models

- **Area:** search · **Status:** open · **Evidence:** live · **Last verified:** 2026-12-02 (v1.0.0)
- **Observed:** The homepage navigation lists "Following" and "For You", but asking the section endpoint for them answers with no models, also with a token.
- **Server handling:** `browse_models` opens "Following" as the account's following feed and leaves "For You" out (API-001) (`src/tools/discovery.ts`).
- **Reported:** n/a
- **Sources:** CHANGELOG 1.0.0

### QUIRK-005 Most changing calls answer 200 with an empty body

- **Area:** api · **Status:** open · **Evidence:** live · **Last verified:** 2026-12-02 (v1.0.0)
- **Observed:** Like, unlike, unfollow, collection changes, deleting a comment and sending the sign-in code answer 200 with an empty body. Exceptions: follow (`{needSubscriptionToast}`), a model's collection membership (`{total}`), creating a collection (`{id, favorites}`) and posting a comment (the whole comment).
- **Server handling:** The client accepts an empty body as success (`src/mw/client.ts`); the payload snapshots pin the requests (`test/integration/payload-snapshots.test.ts`).
- **Reported:** n/a
- **Sources:** CHANGELOG 1.0.0

### QUIRK-006 Collection status 1 is private, 2 is public

- **Area:** collections · **Status:** open · **Evidence:** live · **Last verified:** 2026-12-02 (v1.0.0)
- **Observed:** Collections have a numeric `status`; an anonymous visitor sees only those with 2.
- **Server handling:** `manage_collection` maps `private: true` to 1 and creates public collections (2) by default (`src/tools/library.ts`).
- **Reported:** n/a
- **Sources:** CHANGELOG 1.0.0

### QUIRK-007 A draft without photos has no `realPictures` field

- **Area:** drafts · **Status:** open · **Evidence:** live · **Last verified:** 2026-12-02 (v1.0.0)
- **Observed:** Reading a draft that has no real photos returns no `realPictures` field at all, not an empty list.
- **Server handling:** Missing picture lists count as empty, and saving sends the whole form with all lists (`src/tools/publish.ts`).
- **Reported:** n/a
- **Sources:** CHANGELOG 1.0.0
