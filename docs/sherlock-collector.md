# Sherlock collector: app.sherlock.xyz (2026-12-04)

## What changed at Sherlock

- `https://audits.sherlock.xyz/bug-bounties` now answers **307** to `https://app.sherlock.xyz/bug-bounties`.
- Sherlock also **renumbered** its programmes. An old programme URL answers 307 to `/legacy/bug-bounty/<old id>`. That page renders in the browser and carries no old-to-new mapping. Examples: Cap 114 → 9, Usual Labs 56 → 45.
- The new listing is server-rendered. Its RSC flight data embeds a `"programs":[…]` array with 40 programmes. Each programme carries:
  - `number`, `title`;
  - `max_payout_cents`, `display_currency`;
  - `severities[].deposit_amount_cents`;
  - `categories`, `live_since`, `last_updated`, `ready`.
- A programme page (`/bug-bounties/<n>`) carries the description markdown (reward amounts, GitHub link) and `scope.repos`.

## Access check (done before any fetch was built on)

| Host | robots.txt | Used |
|---|---|---|
| app.sherlock.xyz | 404, so nothing is disallowed | Yes: one GET of `/bug-bounties` per run. Programme pages are fetched only by the enricher, under its existing robots check. |
| audits.sherlock.xyz | `User-Agent: *`, no rules | No longer fetched; it only redirects. |
| sherlock.xyz | Allow all | No |
| api-audit-engine.sherlock.xyz (the app's data server) | Unreachable from this environment (no answer) | **No.** Its access rules and terms could not be checked, so it is not used. |

Terms: Sherlock's Terms of Service (`sherlock.xyz/terms-of-service`, "Last Updated: September 17, 2026"; re-read on 2026-12-04 for this change: no mention of scraping, crawling, robots or reproducing content; also recorded in
`docs/source-access-decisions.md` on the hub branch) cover security engagements and contain no clause on automated access or on
reproducing site content. (`sherlock.xyz/terms` and `audits.sherlock.xyz/terms` answer 404.) The collector reads only the public
page a browser receives, once per run: the same access the owner approved for the Sherlock source.

## Behaviour

- **Key namespace.** A new programme gets the key `sherlock:app-<n>` from its URL `https://app.sherlock.xyz/bug-bounties/<n>`, in `canonical.ts`. Legacy keys `sherlock:<id>` keep their meaning. The two number spaces never collide.
- **Pasted links.** A pasted app link is recognised and keyed the same way, in `extract.ts`.
- **Renumbered pairs.** A legacy record and an app record with the same project name become a **duplicate candidate for review**, with the reason "Sherlock renumbered its programmes…". They are never merged automatically. Merging is an operator decision and, in production, a data change that needs approval.
- **Fetch failure.** A failed fetch (HTTP error, robots, or a changed layout with no `programs` array, or a duplicated one) is recorded as `failed` and backs off. It changes nothing: observations, programmes and listed flags are exactly as the last successful run left them. Integration test: "a changed Sherlock page layout…".
- **Empty listing.** An empty listing delists nothing. A listing that shrinks by more than half is not trusted for delisting. Both rules are unchanged.
- **Not-ready programmes.** A programme Sherlock marks `ready: false` is kept, with a problem noted.

## Transition effects when this ships (needs owner approval to deploy)

1. The first complete run adds the 40 app programmes as new records (`sherlock:app-<n>`, official_confirmed).
2. The legacy `sherlock:<id>` observations from the Sherlock source are no longer seen. Under the existing completeness rule they are marked no longer listed by Sherlock. Records that the community board still lists keep their board observation, with status reported_active.
3. Same-name legacy/app pairs appear in duplicate review. Until an operator merges them, repository mappings and research history stay on the legacy record. The enricher maps the new record from its app page; the Cap page yields `cap-labs-dev/cap-contracts`.
4. The legacy fixture and parser (`parseSherlock`) are kept for old captures and for the migration rehearsals, which load older code.

## Tests

- **Unit** (`sherlock-app.test.ts`, `bounties.test.ts`):
  - the real 2026-12-04 captures give 40 programmes, with Cap and Usual values checked;
  - a changed layout is refused;
  - there is no key collision, and pasted app links are recognised;
  - the Cap detail page yields its repository;
  - redirects, 404 and 429 are handled.
- **Integration** (`bounties.integration.test.ts`, disposable Postgres):
  - first run: 40 added, 0 matched, with the reason stated;
  - cross-source dedup is shown on HackenProof, the coherent same-date pair; Sherlock's capture is a week newer than the board, so it can't show this;
  - renumbered pair to review (Cap 114 ↔ app-9), nothing merged;
  - idempotence;
  - 503 and changed layout preserve the last collection;
  - conflict flagging.
