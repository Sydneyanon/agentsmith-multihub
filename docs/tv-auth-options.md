# TV pages and the bearer token: options for TSK (Grok b06039ef #22; Grok relays, TSK decides)

## The problem
- `registerBearerAuth` accepts only an `Authorization: Bearer` header.
- A browser or TV that just opens `/hub/live-tv` or `/hub/readiness` cannot send that header. Both pages therefore always answer 401 to a plain page load.
- The Brain page works because its JavaScript adds the header to each fetch.
- Nothing has been changed. Widening auth is TSK's call.

## Options

| | Option | What a viewer sees | Risk | Work |
|---|---|---|---|---|
| 1 | Leave as is: the TV pages are unreachable from a TV | Nothing (401) | None added | None. The pages stay as reviewed code until a decision. |
| 2 | A separate, revocable, read-only TV token, accepted ONLY for `GET /hub/live-tv` and `GET /hub/readiness`, carried in the URL (`?tv=<token>`) | Both pages as built: LIVE project names, steps, statuses, times; gate readings | The token sits in the TV's history and can reach proxy or access logs. Anyone holding it sees project names and run progress (no code, leads or findings). It cannot reach any other route. | A new secret (never printed), an exact-path check, a rotation note, and tests that it opens only those two routes and only GET. |
| 3 | Make both routes public | The same pages with no project names and no step detail: TEST/LIVE counts, idle or running, gate pass/fail | Public exposure of activity level and readiness gates | A redacted renderer, tests, and an entry in the public route list. |

**Claude's recommendation: option 2.**
- It keeps names and progress private.
- It adds one narrowly scoped secret that can be revoked without touching the main token.
- The URL-leak risk is limited to a TV in TSK's control.

Option 3 is simplest if the activity level is not sensitive.
