# Unverified calls

Calls and fields the server uses that were read from the website's code but never run against a
real account. They are the first candidates for the next live check (with the maintainer's
go-ahead; see [Checking entries live](README.md#checking-entries-live)). Format:
[README](README.md#entry-format).

### UNCHECKED-001 Submitting a draft for review

- **Area:** drafts · **Status:** unconfirmed · **Evidence:** bundle · **Last verified:** never
- **Call:** `POST /design-service/my/draft/{id}/submit` with `{}` hands a saved draft to MakerWorld's review and makes it public afterwards.
- **How to check:** Needs a draft with at least three real photos of a print the account owner made. Submit it with `publish_model` (`action: "submit"`), then check that it appears under `list_my_models` and on the website.
- **Server handling:** `publish_model` submits only after confirmation and only when the draft has everything the website asks for (`src/tools/publish.ts`).
- **Reported:** n/a
- **Sources:** CHANGELOG 1.0.0

### UNCHECKED-002 Reading `realPictures` back from a draft

- **Area:** drafts · **Status:** unconfirmed · **Evidence:** bundle · **Last verified:** never
- **Call:** `GET /design-service/my/draft/{id}` returns the real photos as `realPictures` with `isRealLifePhoto: 1`.
- **How to check:** Add real photos to a test draft with `publish_model` (`update_draft`), read it back and compare; delete the draft afterwards.
- **Server handling:** Photos are read from `realPictures` and from pictures marked `isRealLifePhoto` in the other list (`src/tools/publish.ts`).
- **Reported:** n/a
- **Sources:** CHANGELOG 1.0.0
