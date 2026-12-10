# Bounty source access: audit and the decisions that are yours

The goal is automatic coverage of our established sources, with no manual data entry for platforms we already know. This audits each
adapter, states what is already running, and lists the few permission decisions that genuinely need you. Access facts were checked
live on 2026-11-27.

## First, the thing that is easy to miss

**The community board already aggregates all four platforms automatically** and is live in production, refreshed hourly:

| On the board now | Immunefi | Cantina | Sherlock | HackenProof |
|---|---|---|---|---|
| Programmes | 143 | 46 | 41 | 158 |

So you are **not** doing manual entry for these platforms — their programmes already appear (388 total), as **community reports**. What
the board cannot give is *official confirmation* and *verified scope* (the real in-scope repositories). That is what direct collection
from each platform adds, and that is where the permission decisions sit.

## Adapter audit

| Source | Adapter | Live access finding (2026-11-27) | State |
|---|---|---|---|
| Community board | built, **enabled** | published `programs.json`; robots.txt absent | running hourly |
| Sherlock | built, tested | `audits.sherlock.xyz/robots.txt` disallows nothing; no terms page exists (sherlock.xyz/terms and audits.sherlock.xyz/terms both 404) | **off — owner decision** |
| HackenProof | built, tested | `robots.txt: Allow: /`. Terms grant a personal-use licence and forbid reproducing/publishing Content without written permission | **off — owner decision** |
| Immunefi | **built this round, tested, disabled** | `robots.txt` is now `Allow: /` (no Disallow). `immunefi.com/public-api/bounties.json` returns 200, `cache-control: public`, 216 programmes, named "public-api". **But** the Terms of Use (section 4, read 2026-11-26) forbid robots/automated access to "the Website" | **off — owner decision** |
| Cantina | **built 10 Dec 2026** (owner's word: "pull cantina just like we did with immunefi") | the listing is rendered in the browser from `/api/`, which `robots.txt` disallows (`Disallow: /api/`) and which is never requested. The route robots.txt allows and advertises is used instead: `sitemap.xml` → `sitemap-0.xml` → each server-rendered `/bounties/<uuid>` page (44 on 10 Dec 2026), 2 s apart, at most 150 a run, every 6 hours | **on with migration 0059** (owner: "do both enable and slow down") |

The Immunefi public-api is rich: official URL, reward, currency, chains, asset types, invite-only/paused status, and the **in-scope
asset URLs including GitHub repositories** (Compound 1 repo, Rootstock 6, Optimism 5 in the sample). That is verified scope the engine
needs. The adapter is built and parse-tested against the real response, but the source stays disabled; it is never enabled by code.

## What is implemented now (already authorised or safe to prepare)

- The **community board** keeps running (no change).
- **Manual URL import** stays, for a genuinely missing opportunity only.
- An **eligibility classifier** now separates a collected lead from a programme AgentSmith can hunt: `eligible` (officially confirmed +
  smart-contract scope + reward), `needs_verification` (candidate), `out_of_engine_scope` (web/app only or no official URL),
  `ineligible` (recovery bounty / no reward). Surfaced on the dashboard and at `GET /v1/bounties/candidates`.
- A one-call **operator control** to act on your decisions: `POST /v1/bounties/sources/<key>/enable` (and `/disable`), bearer-protected.
  It **refuses to enable a source whose adapter is blocked**, so a decision can never be applied by mistake. (Cantina was such a source
  until 10 Dec 2026; its adapter now reads the sitemap and programme pages instead of `/api/`.)
- The **Immunefi adapter**, built and tested, shipped **disabled**.

None of this is deployed yet — it is on the branch, verified. Enabling any source in production ships in a follow-up deploy you approve
(the enable control and the Immunefi adapter are new code; Sherlock/HackenProof adapters are already in the deployed image but the
enable control is not).

## The decisions that need you

Each is a yes/no. On a yes, enabling is one authenticated call; nothing is enabled until you say so.

1. **Sherlock — enable direct collection?** robots.txt permits it and no terms forbid it. One request/hour reads the public listing.
   - *Recommendation: yes.* Low risk; confirms ~41 programmes officially, with real scope.
2. **HackenProof — enable direct collection?** Two parts, because their terms restrict republishing:
   - (a) **Collect for internal use** (feed the engine, operator views): their terms permit personal use. *Recommendation: yes.*
   - (b) **Display HackenProof programme details on the public page?** Their terms forbid reproducing/publishing Content without written
     permission. *Recommendation: no, unless you obtain their permission* — collect internally, keep it off the public page.
3. **Immunefi — read the `public-api/bounties.json` endpoint?** robots.txt now allows it and it is literally a "public-api" with public
   caching, which points to intended consumption; but the Terms of Use broadly forbid automated access to the Website, which conflicts.
   - *Recommendation: a one-line confirmation from Immunefi that the public-api endpoint may be polled, then enable.* It is the single
     highest-value source (143 programmes, official status, verified repos). I did not enable it on the strength of the endpoint name alone.
4. **Cantina — decided 10 Dec 2026 (owner: "Just pull cantina just like we did with immunefi").** The adapter reads only robots.txt, the
   sitemap files and the `/bounties/<uuid>` pages robots.txt allows; `/api/` stays untouched. Enabled, and slowed to every 6 hours, by migration
   0059 (owner, 10 Dec 2026: "do both enable and slow down"; see the section below). Coverage note: on 10 Dec 2026 the sitemap listed 44
   programmes (18 live, 21 judging or completed, 5 "migrated"); only 22 of them are among the 46 Cantina programmes of the board capture
   of 27 Nov 2026, so a Cantina programme the board lists but the sitemap does not stays "community report".

## What enabling each would change (automatic, no manual entry)

| Decision | On "yes" | Effect |
|---|---|---|
| Sherlock | one enable call + follow-up deploy | ~41 programmes move from "community report" to "official confirmed", with verified scope; refreshed hourly |
| HackenProof (collect) | one enable call + follow-up deploy | ~158 programmes confirmable internally; ~35 pages every 6 hours |
| Immunefi | confirm terms, then one enable call + deploy of the new adapter | ~143 programmes officially confirmed with in-scope GitHub repositories — the richest path to engine-eligible targets |

Enabling Sherlock + Immunefi would, by itself, turn a large share of the 388 from leads into officially-confirmed, engine-eligible
programmes — which is the real answer to "how many can AgentSmith legitimately hunt."

## 2026-12-04: Sherlock moved its listing; the adapter is unchanged until the new host is checked

- `audits.sherlock.xyz/bug-bounties` now answers 307 → `app.sherlock.xyz/bug-bounties`. The collector's 05:56 attempt failed with
  "page structure not recognised" (non-retryable); the last success was 2026-12-03 10:57, so Sherlock's ~41 programmes are only
  as fresh as that.
- Access to the new host was **not verified**: from the development environment `app.sherlock.xyz` does not resolve (DNS), so
  neither its `robots.txt` nor the page could be read. `audits.sherlock.xyz/robots.txt` still disallows nothing. Sherlock's current
  Terms of Service (`sherlock.xyz/terms-of-service`, updated 2026-09-17) cover security engagements and contain no clause on
  automated access or reproducing site content.
- Decision taken: the adapter (`SHERLOCK_URL`, `parseSherlock`) is left as it is. No workaround was tried. Next step: read
  `app.sherlock.xyz/robots.txt` and the page from an environment that can reach the host, then build and test a new parser on a
  captured copy before any change ships.
- Separately fixed: the source status now shows the last real attempt (fetched / empty / failed), so a failure is no longer hidden
  behind later "not due" skips (`health().last_attempt`, public feed `last_outcome` / `last_attempt_at` / `failing`).

## 2026-12-09: Decision 3 taken: Immunefi enabled (owner decision)

TSK decided on 9 Dec 2026 to read Immunefi's `public-api/bounties.json` feed hourly, "the same way we do with the other" sources
("Just do it" in the hunting session; "Yes" in the deploying session, after being told of the Terms of Use section 4 point).
Feed only: no page scraping. Applied at 2026-12-09 ~10:35 UTC with `setBountySourceEnabled` (the same function behind
`POST /v1/bounties/sources/immunefi/enable`), run on the release image 72329dc in a one-off `--rm` machine. The source went from
`enabled=false, access_status=blocked_terms` to `enabled=true, access_status=permitted`, with the decision recorded in `access_note`
and as a `source_enabled` row in `bounty_collection_runs`. The hourly `bounty-collector-3` reads it from its next run. To undo it, call
`POST /v1/bounties/sources/immunefi/disable`.

## 2026-12-10: Cantina enabled and slowed to every 6 hours (owner decision, migration 0059)

TSK decided on 10 Dec 2026: "pull cantina just like we did with immunefi", then "do both enable and slow down". Applied in the release
by migration `db/migrations/0059_cantina_source.sql` rather than by a call after the deploy. It writes what
`POST /v1/bounties/sources/cantina/enable` with `access_status: "permitted"` writes (`enabled=true`, `access_status=permitted`,
`access_note` with the decision, `updated_at`, and a `source_enabled` row in `bounty_collection_runs`, actor `migration 0059`), and
also what the route cannot: `min_interval_seconds` 21600 (every 6 hours, not hourly) and a `collection_method` describing the sitemap
and programme-page route. About 47 requests a run, 2 s apart; `/api/` is never requested; the run stops if robots.txt stops allowing
the sitemap or `/bounties/`, or if a bot check or login wall appears. It ships only when the owner approves the release. To turn
Cantina off on a live hub, call `POST /v1/bounties/sources/cantina/disable`. The rollback
(`db/rollbacks/0059_cantina_source.rollback.sql`) restores the 0011 row and refuses once Cantina observations exist.
