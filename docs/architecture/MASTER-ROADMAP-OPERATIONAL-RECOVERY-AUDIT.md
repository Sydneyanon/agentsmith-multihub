# AgentSmith MultiHub — Operational Recovery audit (DRAFT, pending owner approval)

> **Audit and planning only. Nothing started, deployed, changed, submitted, retired or committed.** Read-only inspection of the repository
> and the public dashboard, 2026‑12, on branch `dev/research-readiness` @ `4ff4480`. This sits **under the Phase 5.x parent programme** (see
> `MASTER-ROADMAP-CONSOLIDATED-DRAFT.md` §Operational Recovery); it is not a new programme. The objective being measured here is the real one:
> **a working, continuously-moving bug-bounty research operation — not the count of components built.**
>
> **Evidence currency (important):** production facts are from the recorded operational logs of **2026‑11‑27 / 11‑28** (`docs/activation-record-2026-11-27.md`,
> `docs/operational-recovery.md`, `docs/approval-request-final.md`). **Production was NOT re-probed in this audit** (no approved probe; no
> Fly access from here — only `api.linode.com` is connected). Anything dependent on *current* live state is marked **UNVERIFIED (not
> re-probed)**. Nothing here should be read as "confirmed running today" unless a live timestamp is cited.

## 0. The two-systems finding (read first)

There are **two different dashboards/systems**, and they must not be conflated:

| | **AgentSmith MultiHub** (this repo) | **`sydneyanon.github.io/hunt`** ("Bounty Hunt Control Room") |
|---|---|---|
| Where | `hub.agentsmithdesk.xyz` (Fly), served by this repo's API | A **GitHub Pages static site**, **not produced by this repo** (no gh‑pages/publish config anywhere in the tree) |
| What this audit can verify | Yes — code, fleet, migrations, and the recorded deploy logs are in-repo | **Limited** — it loads (HTTP 200, title "Bounty Hunt Control Room"), but its data is filled by JavaScript at runtime; its data source, values and freshness are **UNVERIFIABLE from here** (raw fetch = 403 via proxy; headless browser = `ERR_TUNNEL_CONNECTION_FAILED`; the text fetch shows only empty section labels) |
| Sections observed on the live page | — | "SCOUT SEARCH / SCANNING", "LAST SWEEP / NEXT SWEEP", "NEWEST FOUND / NEXT IN LINE", "RECENT EVENTS (AEDT)", "**HUNT PROGRESS · GATES G0–G6**", "CONTEST BOARD · LIVE COUNTDOWNS" — **no values visible in the static fetch**, no "last updated" text |

Two consequences:
1. The dashboard's section names (**Scout, sweeps, GATES G0–G6**) are this programme's vocabulary, but the page is **external** and its
   feed is not in this repo. "firstwin / critical tracks / slots" from the brief likewise **do not exist in this repo** (only a generic
   worker concurrency class `worker-api.ts:Slots` and `decisions.ts slots:1`). They appear to belong to the dashboard/Hunt layer, which is
   outside what this audit can reach. This is consistent with `ROADMAP.md §H`: the earlier **Hunt engine (`huntd`) is a separate system
   whose source is not available here.**
2. **Per your own rule ("do not trust a dashboard status label on its own"),** the label is settled by the backend: **AgentSmith's
   research/hunt pipeline has never run in production** (evidence below). So any "hunt in progress" or "GATES G0–G6 advancing" on that page
   is **not** backed by live production research activity in this repo. The **G0–G6 gates are the USX *experiment's* dev gates**
   (G0/G‑ISO/G1 passed in development; G‑SEAL paused) — not production hunt gates. This is exactly the "disconnected development vs
   operational activity" you flagged.

## 1. Component status table (Built · Running · Last successful run · Current result · Blocker · Evidence)

Running/last-run are **as recorded 2026‑11‑28** unless stated; **UNVERIFIED = not re-probed today.**

| Component | Built | Running (prod) | Last successful run | Current result | Blocker | Evidence |
|---|---|---|---|---|---|---|
| **Hub API** (dashboard backend) | ✔ | ✔ (11‑28) · UNVERIFIED today | 11‑28 deploy healthy 1/1 | Serves `/hub/`, `/bounties/`, `/public/bounties.json` 200; engine status `idle` | — | `activation-record` (machine `2870320f99dd68`, image `0d4ee1d`) |
| **Discovery collector** (Scout) | ✔ | ✔ hourly (11‑28) · UNVERIFIED today | 11‑28 (after the 06:44 timeout was fixed with `DATABASE_CONNECT_TIMEOUT_MS=30000`) | Collects programmes hourly into the DB/dashboard | — (collector only; healthy) | `activation-record` (machine `8747e47a1501d8`, `--schedule hourly`) |
| **Source: community board** | ✔ | ✔ | 11‑28 | 388 programmes (unverified leads) | — | `operational-recovery` §2/§5 |
| **Source: Sherlock** | ✔ | ✔ enabled+permitted | 11‑28 fetched **41** | 41 `official_confirmed` | — | `activation-record` A4 |
| **Source: HackenProof** | ✔ | ✔ enabled but **FAILING** | — (A4: `blocked_timeout`) | No listings ingested | adapter times out waiting for headers | `activation-record` A4 |
| **Source: Cantina** | ✔ | ✘ blocked by policy | — | community‑board only | robots.txt disallows | `operational-recovery` §2 |
| **Source: Immunefi** | ✔ | ✘ blocked by policy | — | community‑board only | Terms forbid automated access; owner-approved route needed | ROADMAP §H; `operational-recovery` §2 |
| **Eligibility + ranking** | ✔ | ✔ | 11‑28 | 391 programmes, **12 eligible** | — | `activation-record`; `bounties/rank.ts`, `eligibility.ts` |
| **Enrichment** (programme→repo) | ✔ | ✘ **declared, not scheduled** | one manual pass (A6, 11‑27: 10 attempted, 7 enriched) | No recurring repo discovery | `bounty-enrich` machine not created | `fleet.json` (declared `daily`); `operational-recovery` §2 |
| **Bridge** (opportunity→research run) | ✔ | ✘ **declared, not scheduled** | runtime test only | Opportunities never auto-enter research | `bounty-bridge` machine not created | `fleet.json` (declared `hourly`) |
| **Monitor** (rescans on new commits) | ✔ | ✘ **declared, not scheduled** | runtime test only | No rescans | `bounty-monitor` machine not created | `fleet.json` (declared `daily`) |
| **Research worker** (runs the hunt) | ✔ (in image) | ✘ **no machine exists** | **never run in production** | **0 research runs** | `research-worker` never created; **A7 R1 grants BLOCKED on Fly** ("MPG system roles cannot be modified"); A8 not approved | `operational-recovery` §1/§5; `activation-record` A7; `a7-worker-grants.md` |
| **Acquisition / snapshot sealing** | ✔ | ✘ | one real repo locally (dev); GitHub API path never live | 0 snapshots sealed in prod | needs worker + live GitHub check | `phase-5-2-status-audit.md` |
| **Research engines** (structural, Slither, validators, dossier, APEX, Weirdness) | ✔ (dev) | ✘ **none invoked in prod** | dev/sandbox only | No engine has run in a production hunt | no production run exists | `operational-recovery` §2; `roadmap-reconciliation` |
| **AI adjudication / budget gateway** | ✔ | ✘ | — | not needed for the deterministic first runs | no production model adapter | `operational-recovery` §2 |
| **Findings / outcomes / reports** | ✔ schema | ✘ | — | **0 findings, 0 dossiers, 0 outcomes in prod** | no run; no human-review/outcome API (B‑M3) | `operational-recovery` §5 |
| **Live dashboard `sydneyanon.github.io/hunt`** | external | loads (200) | — | data not visible to this audit | external system; JS-rendered; feed not in repo | §0 above |

## 1.5 System connection map — how the pieces actually connect (from code, read-only)

**Finding: the pipeline IS wired end-to-end in code. The breaks are deployment/activation, not missing connections.** Traced from source:

```
SCOUT            collector (bounties/collect-main → collect.ts → store.ts)
                   └─ writes ─► bounty_opportunities (Postgres)                 [RUNNING hourly, 11-28]
                                      │
RANK/ELIGIBILITY  eligibility.ts (tier) · rank.ts · decisions.ts (policy v1)
                   └─ reads bounty_opportunities ─► 12 "eligible"               [RUNNING]
                                      │
HUNT ORCH.        bridge = promote.ts / promote-main.ts  (machine "bounty-bridge")
(the link)         └─ eligible → resolve repos → createRepositoryResearchRunIn
                        ─► repository_research run (queued)         [WIRED in code; NOT scheduled ⇒ 0 runs]
                   (same run-creation path also reachable via: discovery approval
                    discovery/store.ts; URL intake intake.ts; operator CLI create-run-main.ts)
                                      │
[CONTROL]         human-approval gate = draft 0034 (r4-research-approvals) — NOT in production
                   (prod schema is at 0016). WORKER_ONLY_RUN_ID / onlyRunId limits a worker to
                   one run — a SCOPE restriction only, NOT an approval or safety system.
                                      │
RESEARCH ENGINES  worker.ts claimNext(onlyRunId)  (machine "research-worker")
                   └─ claims steps of approved repository_research runs → runs
                        structural / Slither / validators / dossier   [WIRED; NO worker machine ⇒ never runs]
                                      │
EVIDENCE/REVIEW   ResearchStore: snapshots, spans, hypotheses, evaluations, dossier
                   └─ outcome / human-review API = NOT built (B-M3)  ⇒ results cannot be recorded/shown
                                      │
DASHBOARD         Hub /public/bounties.json + TV page ◄─ bounty_opportunities (opportunities only) [RUNNING]
                  Hub Operations view (panel 6)        ◄─ research runs (none exist ⇒ empty)        [RUNNING, empty]
                  External sydneyanon.github.io/hunt   ◄─ data source UNVERIFIED (separate static site)
```

**What this tells us (matches your instruction to map connections first):**
- Scout → eligibility → **bridge → run** is a *real wired path* (`promote.ts` reuses `createRepositoryResearchRunIn`; "it does not create a
  second scanning pipeline"). It simply **isn't being run** (the `bounty-bridge` machine is declared-not-scheduled; and it promotes nothing
  until a source is enabled + a programme is officially confirmed — now satisfied: 12 eligible).
- **run → worker → engines** is wired, but **no worker machine exists**, so queued runs would sit unclaimed.
- The **hub's own dashboard** reads the same database the pipeline writes (opportunities now; runs when they exist). The **external
  `sydneyanon.github.io/hunt` page's link to this database is the key unknown** — it is a separate static site and may not be reading the
  hub at all. **"Establishing exactly how the systems connect" ultimately requires confirming what feeds that page** (owner knowledge or a
  live check).
- **Controls are incomplete (correction).** `WORKER_ONLY_RUN_ID` / `onlyRunId` restricts a worker to **one run** — a useful *scope*
  limit, but **not by itself an approval or safety system**: it does not record who approved the run, does not by itself restrict the
  worker's database privileges, network reach or side effects, and does not replace the per-run human-approval gate (draft **0034**, **not
  in production**). Before any production test, the worker's permissions, data access, network restrictions and side effects must be
  reviewed explicitly (recovery step 2, §3.4).
- **The operation must not be called "live" yet.** The external `sydneyanon.github.io/hunt` dashboard is **not proven connected** to the
  AgentSmith hub. Until that link is established (recovery step 1) and a real run is visible on it, the overall operation is **not live**,
  whatever any page displays.

## 2. Answers to your seven audit areas

1. **Live dashboard.** The **hub** dashboard (`/hub/`, `/public/bounties.json`) served 200 on 11‑28 (UNVERIFIED today). The **external**
   `sydneyanon.github.io/hunt` loads (200) but its data/freshness is **UNVERIFIABLE from here**; it shows section labels (Scout, sweeps,
   GATES G0–G6) with no values in the static fetch and **no "last updated" text**. Whether it reflects real state cannot be confirmed from
   here, and the backend shows no production hunts to reflect.
2. **Automatic discovery.** The **collector runs hourly** (recorded 11‑28). Sources: community board ✔, Sherlock ✔ (41), **HackenProof ✔
   enabled but failing (`blocked_timeout`)**, Cantina/Immunefi ✘ blocked by policy. "Last successful run" **today = UNVERIFIED** (needs a
   live probe / the dashboard's real timestamp).
3. **Queue and prioritisation.** Opportunities **do** enter (391 programmes, 12 eligible) and **are** ranked (`rank.ts`, `decisions.ts`
   policy v1). But **orchestration does not start investigations**: the **bridge is declared, not scheduled**, and there is **no worker**.
   Eligible opportunities therefore wait indefinitely — not by mis-ranking, but because nothing downstream consumes the queue.
4. **Active hunts — audited individually.** **There are none.** `operational-recovery.md §5` records **research runs started/completed =
   0/0, snapshots sealed = 0, hypotheses = 0** (11‑27), and `activation-record` confirms **"No research run exists in production"**
   (11‑28). No production worker has existed since, so this remains 0 (UNVERIFIED-live, but no mechanism exists to have changed it). Any
   "hunting" status on the external dashboard is therefore **not backed by a production hunt in this repo** (likely the USX experiment's
   dev gate state, or the separate Hunt layer).
5. **Hunt capacity.** No stalled hunts occupy slots **because no hunt has ever started**. The declared worker (`research-worker`, concurrency
   intended at **1** for the first run) was never created. "firstwin / critical tracks" are **not in this repo**. What prevents the next
   hunt starting: **the worker machine + the A7 R1 least-privilege-role blocker on Fly + the A8 first-run approval.**
6. **Research engines.** In production: **none are invoked** (no run). In dev/sandbox: structural (frozen `88031fc`), Slither, execution
   validators, dossier, Foundry templates, and — new — the M3 compile profile consumption (forge/Slither/`compileTarget`) and I3a recipe
   schema. **Engines exchange/challenge only in dev**, and `usx-investigation-1` measured **0 cross-engine corroboration**. No findings are
   reproduced/validated in production.
7. **Results and reporting.** The **schema** to record findings/evidence/outcomes exists (5.1), but **no outcome or human-review API** does
   (B‑M3 / T‑144). So **you cannot yet see what a hunt discovered or what happens next**, and no report is prepared — there is nothing to
   report, and no path to record it if there were.

## 3. The seven required outputs

### 3.1 Actual current operational state
**The discovery half of the operation flows; the research/hunt half has never run in production.** Opportunities are collected hourly,
verified (Sherlock), ranked, and shown on the hub dashboard. **But no opportunity has ever been investigated in production: 0 research
runs, 0 snapshots, 0 findings.** The external `sydneyanon.github.io/hunt` page loads but its live data can't be verified here and isn't
backed by production hunts. **Net: a working discovery feed, an idle research engine, and a control-room page whose "hunt" content is not
currently backed by real production activity.**

### 3.2 Every stalled or non-functioning part
- **Research worker** — never started (the core stall). Blocked by: no machine; A7 R1 grants refused by Fly Managed Postgres; A8 unapproved.
- **Bridge / enrichment / monitor** — declared in `fleet.json` but **not deployed as machines**, so the queue never flows into research.
- **HackenProof adapter** — failing (`blocked_timeout`).
- **Live GitHub API acquisition path** — never run live (only the clone path, once, in dev).
- **Outcome / human-review recording** — not implemented (B‑M3), so even a successful hunt couldn't be recorded or reported.
- **External dashboard feed** — unverifiable; appears decoupled from production hunt data.

### 3.3 Exact reasons the live operation is not flowing
1. **No production research worker** (machine never created; A7 least-privilege blocker on Fly; A8 first-run not approved) → the pipeline
   dead-ends at "eligible opportunity".
2. **Orchestration machines (bridge/enrich/monitor) declared but not scheduled** → nothing pulls eligible opportunities into runs.
3. **No outcome/human-review path** → no hunt result could be recorded, shown or reported even if a run completed.
4. **Historic pattern** (recorded in `operational-recovery.md`): effort went to UI/dashboards/benchmarks and to the USX experiment while
   the production first-run blockers stayed parked as "owner decisions" — i.e. **development outpaced operation.**

### 3.4 Shortest safe recovery sequence (revised per owner: map the connections first, machines later)

**Owner correction adopted:** do **not** start by scheduling more machines. First establish exactly how the existing systems connect and
run the chain **once, under control**, before automating it. The target is one clear flow — **Scout → rank/eligibility → hunt
orchestration → research engines → human review/evidence → live dashboard** — which §1.5 confirms is wired in code. The owner-refined
sequence below adds a **safety checkpoint** before any production test. **All steps AWAITING APPROVAL; nothing is done here.**

| # | Action | Output / gate |
|---|---|---|
| **1** | **Confirm current production state and the external Hunt dashboard's actual data source** (no changes): collector last successful run and freshness; whether `sydneyanon.github.io/hunt` reads the hub (`/public/bounties.json` or other) or a separate/stale source. | A verified end-to-end map with no UNVERIFIED hops. Until the dashboard link is proven, the operation is **not called live**. |
| **2** | **Safety checkpoint — review the single-run worker before it touches production:** its database privileges (the R1 least-privilege role is **blocked on Fly**: "MPG system roles cannot be modified", `a7-worker-grants.md`), what data it can read/write, its network reach (acquisition needs GitHub; analysis is offline in the sandbox), and every side effect (rows written, blobs stored, runs/steps created, anything external). Note: `WORKER_ONLY_RUN_ID` is a scope limit, not an approval system; draft 0034 (per-run approval gate) is not in production. | A written worker safety review with the residual risks stated, for owner decision. |
| **3** | **Present ONE proposed test target and its exact execution boundaries for approval:** the eligible opportunity + repository + commit, the run's steps (acquire → structural analysis → dossier), the worker scope/role/limits, `$0` deterministic path, nothing submitted, stop conditions and rollback. | Owner approves or rejects the specific target and boundaries. |
| **4** | **Run one controlled investigation — only after explicit approval.** One run, one scoped worker, exits when done. **Not** autonomous hunting; **not** submission; no extra spend. | One completed run. |
| **5** | **Verify the result end-to-end:** the sealed commit-pinned snapshot, the evidence-verified dossier, and the **dashboard record** (hub run view; and the external Hunt page if step 1 showed it is connected). | Evidence that the chain worked, or a precise failure report. |
| **6** | **Only after that succeeds, consider recurring scheduling** (bridge hourly, enrich/monitor daily) — each as its own approval. | — |

**Follow-on work (each separately approved, after the test):** fix the HackenProof adapter timeout; build the outcome/human-review API
(B‑M3 / T‑144) so results can be recorded, adjudicated and reported; connect the dashboard to real run-data (stage, last activity,
evidence, blockers, next action).

**Boundary on the first run (your requirement):** the first production investigation is a controlled, explicitly-approved single-repository
test — **not** permission for unrestricted autonomous hunting and **not** permission to submit anything.

### 3.5 What already works and should be reused (do not rebuild)
The **entire discovery/collection stack** (collector, adapters, canonicalisation, eligibility, ranking, lifecycle, enrichment, monitor,
dashboard/`tv-page`), the **acquisition module** (proven on one real repo), the **research engine stack** (structural/Slither/validators/
dossier, dev-tested), the **compile-profile + recipe work** (M3/I3a), the **fleet declaration + planner** (`fleet.json` /
`fleet-plan.ts`), and the **release/activation discipline**. The gap is **operation and wiring**, not missing capability.

### 3.6 What requires your approval
Start one production worker and the A7/A8 sequence; the R1 least-privilege-role decision; scheduling bridge/enrich/monitor machines; the
HackenProof fix deploy; any live production probe; choosing the first repository; (optional) a public‑read `GITHUB_TOKEN`. **None is done or
proposed to be done now** — this is audit only.

### 3.7 What the live dashboard should show once recovery is complete
Real **discovered** opportunities (already), then each hunt moving through **queued → started → acquiring → investigating → gated →
completed** with **real timestamps, evidence links and gate records**, driven by **actual production research runs** (not dev/experiment
data), honouring `ROADMAP §F`: **everything real and database-backed; idle shows as idle, stale as stale, unknown as unknown.** Findings and
their next step visible to you; reports prepared for review.

### 3.8 The measure of progress (owner-set)
**Progress is no longer counted in components built.** The first meaningful proof that AgentSmith is *operating* is:
> **one real, controlled investigation travels from discovery, through the engines, to an evidence-backed result visible on the dashboard.**
Until that has happened — and the dashboard it appears on is proven connected to the hub — the operation is reported as **not yet live**.

## 4. Boundaries honoured
Audit only. No engineering, no deploy, no production change, no hunt retired or modified, no bounty submitted, no account/spend, no gate
weakened, **no G‑D4, no I3b, no AP‑1/AP‑2**, no frozen-engine/E‑ALLOW change, **no commit or push.** The live external dashboard was only
read; production was not probed.
