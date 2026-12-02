# MakerWorld notes

What this project learned about MakerWorld and its undocumented API while building the server:
surprising answers, things MakerWorld gets wrong, things the API cannot do, limits, and calls that
were read from the website's code but never run against a real account. Each point is one
numbered entry, written so it can be re-checked or reported to Bambu Lab as it stands.

This is a living list. Whoever finds, works around or re-checks a MakerWorld behaviour adds or
updates the entry in the same change (see [Adding an entry](#adding-an-entry)).
`test/unit/makerworld-notes.test.ts` checks the format. How to read endpoints and record fixtures
is in [docs/development.md → The MakerWorld API](../development.md#the-makerworld-api).

| File | Prefix | What goes in |
| --- | --- | --- |
| [quirks.md](quirks.md) | `QUIRK` | Behaviour that is probably intended but surprising: odd field names, empty answers, delays. |
| [bugs.md](bugs.md) | `BUG` | MakerWorld does something wrong: inconsistent data, errors, answers that contradict each other. |
| [api-gaps.md](api-gaps.md) | `API` | Things the API cannot read or change although the website or app suggests it should. |
| [limits.md](limits.md) | `LIMIT` | Rate limits, bot protection, sign-in restrictions, upload and size limits. |
| [unverified.md](unverified.md) | `UNCHECKED` | Calls and fields read from the website's code that were never run against a real account. |

When an entry fits several files, it goes where a fix would be made (a profile that no longer
exists but is still named as the default is a `BUG`, even if it is also surprising) and links the
others in **Sources**.

## Entry format

```markdown
### QUIRK-001 Reads right after a change show the old state

- **Area:** library · **Status:** open · **Evidence:** live · **Last verified:** 2026-12-02 (v1.0.0)
- **Observed:** …
- **Server handling:** … (`src/tools/library.ts`)
- **Reported:** n/a
- **Sources:** CHANGELOG 1.0.0
```

The first line carries four fields, separated by ` · `:

- **Area:** part of MakerWorld: `api`, `search`, `models`, `profiles`, `comments`, `ratings`,
  `collections`, `library`, `users`, `account`, `login`, `downloads`, `upload`, `drafts`.
- **Status:** `open` (still the case) · `unconfirmed` (from the website's code or inferred, not yet
  seen live; the next live check should cover it) · `fixed upstream` (MakerWorld changed it; keep
  the entry and say since when) · `cannot reproduce`.
- **Evidence:** one or more of `live` (seen against the real API) · `bundle` (read from the
  website's JavaScript) · `openbambuapi` ([Doridian/OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI))
  · `workaround` (the server works around it, the original observation was not recorded) ·
  `inferred` (concluded, not observed).
- **Last verified:** the date (and server version) when the behaviour was last seen, or `never`
  for entries that were never checked.

Then the fields of the category, each as `- **Name:** text`:

| Prefix | Fields |
| --- | --- |
| `QUIRK` | Observed · Server handling |
| `BUG` | Observed · Expected · Reproduce · Server handling |
| `API` | Wanted · Today · Server handling |
| `LIMIT` | Limit · Server handling |
| `UNCHECKED` | Call · How to check · Server handling |

Every entry ends with:

- **Reported:** `no`, `n/a` (nothing to report, e.g. an intended limit), or the date and where it
  was reported (`2026-12-05 support ticket`, a link).
- **Sources:** CHANGELOG versions, tests, code. Repository paths in backticks must exist; the test
  fails when a referenced file is moved or deleted, so the entry gets updated with the code.

IDs have three digits, grow within each file and are never reused. An entry that no longer holds
keeps its id and gets the status `fixed upstream` or `cannot reproduce`. An `UNCHECKED` entry
that was checked live moves its findings to the right file and keeps its id with the status
`fixed upstream` (the code was right) or `cannot reproduce` (it was not), linking the new entry.

## Adding an entry

1. Check the five files for an existing entry (search the endpoint or field name).
2. Append the entry with the next free id of its file. Write what was seen, not what was guessed:
   if nobody ran it, it belongs in `unverified.md` or has the status `unconfirmed`.
3. If the server works around it, name the place in **Server handling** with its path.
4. Run `npx vitest run test/unit/makerworld-notes.test.ts`.

## Checking entries live

MakerWorld blocks an IP address for minutes after about 30 requests in half a minute (LIMIT-001),
and changing calls act on a real account. Check entries only with the maintainer's go-ahead, in
small batches, slowly, and delete test entries (comments, ratings, collections, drafts) afterwards.
Never delete a real rating to test something: it cannot be given again (API-002). Update
**Last verified** (and **Status**) of every entry the batch covered.
