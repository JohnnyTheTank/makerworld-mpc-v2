# Bugs

MakerWorld does something wrong: inconsistent data, errors, answers that contradict each other.
An entry with **Observed**, **Expected** and **Reproduce** is a ready report; re-check it live
before sending, and leave tokens and private ids out. Format: [README](README.md#entry-format).

### BUG-001 `defaultInstanceId` names a print profile the model no longer lists

- **Area:** profiles · **Status:** open · **Evidence:** live · **Last verified:** 2026-12-02 (v1.0.0)
- **Observed:** A model's `defaultInstanceId` can point to a print profile that is not in its `instances` list any more (model 40146).
- **Expected:** The default is one of the listed profiles, or empty.
- **Reproduce:** `GET /v1/design-service/design/40146` and compare `defaultInstanceId` with the ids in `instances`.
- **Server handling:** The default profile is the creator's default while it is listed, else the most downloaded one (`src/mw/mappers.ts`).
- **Reported:** no
- **Sources:** CHANGELOG 1.0.0 · `test/unit/mappers.test.ts`
