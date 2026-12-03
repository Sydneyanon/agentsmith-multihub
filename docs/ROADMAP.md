# AgentSmith MultiHub: canonical roadmap

**This is the permanent source of truth for what AgentSmith is meant to become, what is permanently decided, and what is actually true today.**
Individual task prompts, PR descriptions and summaries must not contradict it. If a task needs a change to the architecture or a phase, change this document
first (through review), not the task. History and the original audit stay in `research-intelligence-plan.md`; the task list is `docs/backlog.md`.

**Reconciled 2026-11-26 against branch `claude/structural-validation-and-workflow` @ `89ad63d` (contains `main` and every stacked branch): see section 3 "Reconciled status" and `docs/roadmap-reconciliation-2026-11-26.md`.** Previous verification, kept as history: Last verified against the repository: 2026-11-26, branch `claude/phase-5-2-audit-and-5-0-discovery` (stack PRs #11-#20 draft and unmerged; `main` at `b50ff6f`).
Everything in section 3 was re-checked against code, migrations and docs on that date, not copied from earlier summaries. Nothing here approves implementation,
deployment, spending or testing; approvals are recorded only in the decision log (`research-intelligence-plan.md` section 10).

## 0. Destination
AgentSmith must discover opportunities independently, monitor changing bounty information, prioritise research, acquire verified repositories, map architecture,
run security tools, generate unusual hypotheses, challenge findings, produce evidence-backed dossiers, and learn from outcomes. A single GitHub organisation
monitor is a foundation, **not** completion of autonomous discovery.

Operating loop: find opportunities (many sources, plus URLs the operator pastes) -> monitor them for change -> rank by research value -> acquire the verified repository at an exact commit
-> map architecture and attack surface -> run tools and specialist investigations -> surface unusual structure (Weirdness Engine) -> challenge findings independently -> dossier
-> learn from successes, failures and misses.

## 1. Numbering (reconciliation, so nothing is lost)
The 2026-11-25 plan numbered Discover as 5.3 and the Control Room as 5.9. On 2026-11-26 the owner fixed the list below. The mapping:

| Canonical (this document) | Name | Earlier numbering / note |
|---|---|---|
| 5.0 | Bounty discovery (multi-source) and URL intake | New; absorbs the old "5.3 Discover" requirements (candidate discovery, X-link intake) |
| 5.1 | Research-state foundation | unchanged |
| 5.2 | Repository acquisition and sealed snapshots | unchanged |
| 5.3 | Intelligence mapping and attack-surface analysis | Was "5.5 attack-surface map v2" plus the mapping half of "5.4"; the old label "5.3 Discover" no longer exists |
| 5.4 | Structural smart-contract analysis | Was "5.4 Understand (Solidity first)" |
| 5.4B | Automated security toolchain | unchanged |
| 5.5 | Specialist research intelligence | Was "5.5 Specialists" |
| 5.5A | Weirdness Engine | unchanged |
| 5.6 | Independent challenge and review | Was "5.6 Challenge v2 + review model" |
| 5.7 | Research dossiers and reporting | Was "5.7 Dossier" |
| 5.8 | Frozen benchmarks and measurable learning | Was "5.8 Frozen baseline + eval"; now also holds the blind rediscovery benchmark |
| cross-phase | Adaptive Research Priority Engine | unchanged |
| operational interface | Live Engine Control Room | Was "5.9" |

**Workstreams that are not phases (added 2026-11-26; nothing renumbered, nothing weakened):**

| Identifier | Name | Placement |
|---|---|---|
| `5.5-APEX` | AgentSmith APEX (Autonomous Path Exploration & Exploitation Research Engine) | A dedicated workstream under 5.5 Specialist Research Intelligence, alongside 5.5A Weirdness Engine; tasks T-150 to T-162; `docs/apex.md` |
| cross-phase | Adaptive Research Priority Engine | Core capability, built early; tasks T-050 to T-058; `docs/adaptive-priority-engine-design.md` |
| `MD` | Multi-domain security research | Strategic workstream; smart contracts remain the immediate focus; tasks T-170 to T-179; `docs/multi-domain-research.md` |

**Numbering adjustment: none.** APEX is identified by a workstream label rather than a phase number precisely so that 5.0 to 5.8, 5.4B and 5.5A keep their numbers. If a later design shows that a phase should be renumbered or split, the proposal and reasons will be written here and approved before any change.

No phase is removed. "Task 5.3 is not authorised" in the decision log referred to the old Discover scope; the canonical 5.3 (intelligence mapping) is also not authorised and not started.

## 2. Permanent decisions
Recorded 2026-11-26 at the owner's direction. Each is a requirement on future work; none authorises implementation, spending, deployment or testing.

### A. Multi-source bounty discovery
Initial permanent sources, in priority order: **(1) Immunefi (highest priority), (2) Code4rena, (3) Sherlock, (4) official GitHub organisations and repositories.**
To investigate for later integration: Cantina, HackenProof, official project bounty pages, other legitimate bounty and security-contest platforms.
**Community bounty directories and aggregators** (for example `bug-bounty-board.vercel.app`, `bugbounty.fyi`) are **untrusted discovery indexes only** (2026-11-26). Rules:
- A listing is a lead to an official program, never a source of scope, rewards or repository identity.
- Every opportunity found through one is verified against the official program before it can enter research.
- No scraping, polling or adapter without a recorded terms review and owner approval.
- Such a directory is never adopted as hosting or infrastructure.

Assessment task: T-137.
Every source gets its **own adapter** with: source verification, provenance, rate limits, health status, failure handling and deduplication.
Official access methods and terms are verified **before** implementation (the 2026-11-26 findings are in `discovery-sources-official-research.md`: Immunefi's terms forbid automated access to the site and its JSON list is undocumented, so permission is needed first).

### B. General URL intake
The operator can paste any relevant public URL: X posts, GitHub links, Immunefi pages, Code4rena and Sherlock contests, project announcements, security disclosures, others.
AgentSmith extracts, verifies, normalises, deduplicates and prioritises. **X is a manually supplied channel**, not a paid crawler and not a mandatory API integration.
If content cannot be accessed, the system asks for pasted text or alternative official links. **It never fabricates retrieved content.** Today only classification exists (`source-resolver.ts`, `POST /v1/intake`); nothing is fetched or extracted.

### C. One unified opportunity model
All sources and pasted URLs feed one opportunity and research system. It preserves: source provenance, official program links, repository identity, exact commit SHA, scope, reward, deadlines, eligibility,
testing restrictions, source snapshots, change history and links to research records. The same project appearing through several sources must resolve to **one** project/research identity, not parallel pipelines.
Today `bounty_opportunities` is keyed by `github:owner/repo` and is GitHub-specific; it is a first slice, not this model (backlog T-040).

### D. Adaptive Research Priority Engine (cross-phase)
Ranks opportunities, projects, repositories, components and hypotheses from evidence: bounty economics and deadlines; scope and eligibility; source and repository reliability; code changes and upgrades; complexity and exposure; trust boundaries;
coverage gaps; historical outcomes; novelty; estimated research value, time and cost. **Scores are transparent (each point has a stored reason). No invented calibrated probabilities.** The simple explained scorer in 5.0 is a placeholder, not this engine.

### E. Blind Grok rediscovery benchmark (Phase 5.8)
AgentSmith independently attempts to rediscover the vulnerability Grok previously found through an Immunefi opportunity. The exact finding, repository and commit must first be **confirmed** by the owner. The earlier Alchemix V3 rounding/index investigation is only a **candidate, not a confirmed match** (and no record of it exists in this repository).
The reference finding stays hidden from the research pipeline until AgentSmith's hypotheses and evidence are **sealed**. Evaluate root-cause accuracy, impact, reproducibility, evidence quality, time and cost.
It is a **known-positive capability benchmark, not proof of novel discovery.**

### F. Live Engine Control Room
Integrates: discovery source health; new and changed opportunities; repository acquisition; research priorities; active and queued runs; specialist and tool activity; hypotheses and evidence; independent reviews; findings and outcomes; costs and performance.
**Everything shown is real and database-backed. No invented activity, no sample performance;** idle shows as idle, stale as stale, unknown as unknown.

### H. Discovery precedes scanning; the Immunefi scout (permanent)
AgentSmith must know which opportunities exist **before** deciding what code to research: discover, maintain a persistent opportunity list, detect new/updated/**paused**/closed programs, verify project and bounty information, identify official repositories, deduplicate across sources, prioritise, select, then acquire at an exact commit (5.2) and enter the normal pipeline. Immunefi is a source feeding the unified model, never a separate research system.
Investigation (2026-11-26, `docs/immunefi-scout.md`): the earlier scout was part of the separate **Hunt engine (`huntd`)**; its source is not available to me, but its saved session history verifies that it **read `immunefi.com/public-api/bounties.json` (JSON, no authentication) hourly, honoured robots.txt, and stored programs persistently** in a sqlite database, filtering paused/invite-only/ended programs and taking repository links from `githubUrl` and assets as unverified claims. Whether its authors read Immunefi's Terms is not recorded. Access position: the endpoint is **not officially documented** and Immunefi's Terms prohibit robots/automated access to the site, so permanent polling by AgentSmith is **not authorised**; a prior scout having read it is not authorisation. The owner chooses written permission, manual import or official-repository/URL routes; any approved access identifies itself honestly and honours robots.txt and agreed rates. Immunefi stays a permanent top-priority source regardless. Open issue S4: the Hunt engine may still be polling Immunefi hourly (safe check: `docs/hunt-engine-inspection-plan.md`). The recovered design and Immunefi field mappings are preserved in `docs/recovered-scout-design.md` as reference, not as an approved adapter.

### I. AgentSmith APEX (permanent workstream under 5.5)
APEX is the Autonomous Path Exploration & Exploitation Research Engine: a proprietary discovery capability meant to find previously unrecognised vulnerabilities through execution-path exploration, hidden-assumption analysis, protocol-wide and cross-contract reasoning, unusual transaction sequences and combinations of individually legitimate operations. Eight capabilities are preserved: Execution Path Explorer; Assumption Breaker; Protocol Interaction Explorer; Temporal Sequence Hunter; Novel Hypothesis Generator; Adaptive Search Engine; Counterexample and Validation Engine; Durable Discovery Memory. It must use the shared protocol representation, structural analysis, research state, evidence records, hypothesis system, independent review and durable memory, record which component originated each hypothesis, cooperate with the Weirdness Engine and specialists, and treat existing tools as supporting instruments. **Prior-art research (T-150) precedes any implementation, and originality is not claimed without evidence.** The principal benchmark is **independently confirmed APEX-only discoveries**, measured against existing tools, the current analyzer, combined conventional tooling, and AgentSmith with APEX off and on; APEX never creates or grades its own benchmark. **Recorded as a commitment only: not authorised for implementation, not started, and it does not interrupt current work.** See `docs/apex.md`.

### J. Adaptive Research Priority Engine (expanded; cross-phase, built early)
Prioritises at six levels (programs, projects and repositories, commits and changed components, contracts and functions, attack surfaces and unexplored paths, hypotheses and follow-ups) to maximise the expected value of independently confirmed discoveries per unit cost. Freshness is a signal, not a guarantee. Coverage records are durable and **version-aware**: unchanged, repeatedly investigated components lose priority, new or changed code is never treated as audited, and a whole project is never penalised because some contracts were heavily audited. Priority is recovered by events (commits, upgrades, integrations, new components, new intelligence, changed evidence, trust-boundary changes). Capacity is reserved for exploration. Scores are transparent and deterministic first; **no calibrated probabilities until independent evidence supports them**; learning uses only independently confirmed outcomes, never unverified or self-generated findings. Design started (T-050, `docs/adaptive-priority-engine-design.md`); T-051 is built early on fixtures alongside the unified opportunity model; tasks T-052 to T-058.

### K. Multi-domain security research (strategic workstream)
The long-term architecture extends beyond smart contracts to Web application, API, cloud and infrastructure, software supply-chain and identity security, on one shared kernel (discovery, priority, acquisition, provenance and evidence, hypotheses, independent challenge, memory, learning, reporting, orchestration, Control Room) with a **domain pack** per domain holding its own threat model, analyzers, tools and validation methods. A Solidity analyzer is not assumed reusable for Web2. Smart-contract security stays the immediate focus; expansion follows a credible, independently evaluated smart-contract engine, generalised kernel interfaces, Web2 architecture research, a limited Web2 proof of capability, its independent evaluation, then other domains by measured value. Active testing of any live system needs verified scope and authorisation in every domain. See `docs/multi-domain-research.md`; tasks T-170 to T-179.

### L. How the capabilities work together (unified sequencing)
The Priority Engine decides where to research; the shared research architecture manages the work and preserves evidence; the structural analyzer and specialists understand the code; APEX explores unusual execution paths and generates novel hypotheses; the Weirdness Engine seeks contradictions and rare conditions; independent challenge tries to refute findings; the learning system improves future research and prioritisation; reporting produces professional evidence-backed results; the Control Room makes the operation observable. They are one system, not disconnected projects.

### M. Differentiated vulnerability discovery (strategic principle; its premise is a HYPOTHESIS, recorded 2026-11-26)
**Principle.** AgentSmith optimises for **differentiated, independently confirmed vulnerability discoveries**, not for the number of programs
scanned, hypotheses generated or alerts produced.

**Strategic hypothesis (to investigate, not an established fact).** Generic bug-bounty hunting is becoming more competitive, through
duplicates, AI-assisted research and changing payout economics. Specialist depth, reputation and access to less-explored opportunities may
therefore be a stronger advantage. It is tested with AgentSmith's own measured outcomes (duplicate rate, confirmed findings per unit of
cost, per class) and with sourced evidence, never assumed.

**What it means for priorities**, carried by the existing designs rather than a new system:

| Priority | Carried by |
|---|---|
| Deep capability in difficult classes | 5.5 specialists, APEX |
| Cross-contract and multi-transaction behaviour | 5.3 P6, 5.6, APEX |
| Unexplored components and meaningful code changes | T-052, T-053 |
| Known findings and duplicate risk | T-144 duplicates and external references, T-054 |
| Saturation per component and per vulnerability class | T-052 |
| Where specialist capability is differentiated | per-class performance from sealed corpora and confirmed outcomes, T-054 |
| The north-star measure (confirmed discoveries per unit of time and cost) and precision, recall and duplicate rate per class | 5.8, T-057 |
| Credibility through reproducible evidence and high-quality reports | 5.6, 5.7 |

The integration points are recorded in `unified-research-workflow.md` section 7.1 and `adaptive-priority-engine-design.md` section 13.

### N. AgentSmith Brain (central architecture; owner decision 2026-12-03)
One central brain over the existing engines, records and Sentinel: `architecture/agentsmith-brain.md`, decided in
`agentsmith-brain-decision-record.md`. **Principle:** build the ability to know whether it is right before the ability to decide what
to do next. It adds no phase: the truth loop is 5.6 (reproduction) plus human adjudication and experience records (T-144, A28/A29
drafts); evaluation is 5.8; supervision is Sentinel (I7, I8). Build order: truth loop on known-answer cases, decision ledger,
adjudication interface, reproduction in production (owner approvals), rule baselines and calibration, Knowledge Library (after the
source audit and G-KISO), held-out evaluation, then learned components one at a time. No learned policy before a calibration
baseline. Hub: the Brain tab (`#/brain`) shows the loop from stored records.

### G. Safety and approval boundaries (permanent)
- Passive discovery does not authorise active testing; current program scope and rules are verified before any active research; no unauthorised testing.
- No automatic bounty submissions. No bypassing access restrictions or rate limits.
- No unapproved paid services or model spending (model calls only through the budget gateway).
- No production migration, deployment or worker activation, and no PR merge, without explicit owner approval.
- **Hunt is out of scope (owner decision 2026-12-02):** the separate Hunt pipeline is not revived, integrated or investigated, and is not part of the future architecture. Its repository is not deleted without the owner's explicit confirmation. **No Vercel.**
- Credentials are never requested, printed or stored by the agent; the bearer token stays in the owner's custody.

## 3★. Current status (2026-12-02): operational recovery
**What this section is.** The phase programme above is unchanged. This records where each phase stands **operationally**, using six
levels that are not interchangeable: **built** (code exists) → **tested** (passes local unit/integration tests on disposable databases)
→ **integrated** (works end to end with the stages it feeds, in development) → **deployed** (running in production) → **operational**
(doing its job on real data, on schedule) → **independently proven** (its results confirmed by someone or something other than itself).
The older table below (2026-11-26) is kept as history.

**The next major milestone is the first controlled investigation:** one real opportunity travels from discovery, through acquisition
and the engines, to an evidence-backed dossier visible on the hub. Progress is measured by that, not by components built.

| Phase / capability | Highest level reached | Evidence | What blocks the next level |
|---|---|---|---|
| **Bounty collection (5.0)**: collector, opportunities, eligibility, ranking; the GitHub-organisation adapter is separate and still unverified (row below) | **operational** (partly) | Hourly collector; 568 programmes, 375 officially confirmed, 169 eligible (2026-12-02); public feed fresh | Collector machine still on the previous image (Fly host capacity refusals); Cantina/Immunefi blocked by policy; enrichment, bridge and monitor not scheduled |
| **Research state (5.1)** | **deployed** (schema), unused | Migrations 0007, 0015, 0016 applied | 0034 (run approval gate): **built and tested on `feat/promote-0034`, not applied**; approval integrity (signed approvals) in progress; **M3 human-review and outcome API not built** |
| **Acquisition and sealed snapshots (5.2)** | **integrated** (development) | Real-repository acquisition in development; 65/65 acquisition mutants killed (2026-12-02) | No production run; P1 (target) waits on the owner running the read-only query; P4 (pinned commit approval) defined, not executed |
| **5.3–5.7 Engines and dossiers** | **integrated** (development) | Structural analysis, specialists, validators, dossier builder tested end to end on disposable databases | No production run; no worker deployed |
| **5.8 Benchmarks** | **tested** | Frozen corpora unchanged | Not part of the first investigation |
| **Live Engine Control Room / hub** | **deployed**; discovery **operational** | `/hub/`, `/bounties/`, `/public/bounties.json` serving | No research run exists to show; outcomes need M3 |

**Releases (kept separate):**
- **API: deployed 2026-12-02.** Commit `f578e93`, image `registry.fly.io/agentsmith-hub@sha256:49a030c1205e9943abdd24d8838391763a151720be195df75a4553c263f44918`
  (Docker-less plan-filtered build; config digest `558e7880…` identical to the tested candidate; smoke 41/41). Machine `2870320f99dd68`
  healthy; `/health/*`, `/hub/`, `/bounties/`, `/public/bounties.json` 200; `/v1/*` 401 without a token; other hosts 421. No migration,
  configuration or secret change. Rollback image: `sha256:7fca9726…` (commit `5c12ebe`).
- **Collector: restored on a replacement machine (2026-12-02).** Incident: from 07:44 to 09:44 UTC the original machine
  `8747e47a1501d8` could not start (Fly host memory: "governor policy blocked start: hard gate failed: mem_overcommit_exceeded"); no
  collection ran after 06:46. Same-machine fixes were refused (approved image 5 times; 256 MB once). Owner-approved recovery: clone
  `8ed972ea15d178` (`bounty-collector-2`, region syd, same command, `hourly` schedule, `DATABASE_CONNECT_TIMEOUT_MS=30000`, 512 MB) landed
  on a host with memory. Evidence: real collection at 10:21 (Sherlock 41 and community board 388 fetched; last-success times advanced
  from 06:45 to 10:21); updated to the release image `sha256:49a030c1…` and ran cleanly (10:24, manual; 11:20, **scheduled**, exit 0,
  all sources not yet due). The original machine is kept, untouched, as rollback until a scheduled run on the new image has fetched;
  then it is retired. HackenProof's last success is still 06:45 (its cadence has not come due yet). Resilience proposal:
  `docs/collector-resilience-proposal.md` (not approved).
- The release is **not complete** until both are verified.

**Night of 2026-12-02 (verified results; evaluation programme starts from here):**
- **Offline dress rehearsal of the first investigation: PASS** (PR #39; `docs/research-runs/rehearsal-1/`): 31/31 steps, 15/15 safety
  assertions, real compiled entry points under `NODE_ENV=production` in a no-network namespace; discovery → mapping → P4 pin → owner-signed
  approval → targeted run → credential-less remote worker → sealed snapshot → dossier (18 entries) → Operations view. **Engines that
  actually ran: structural analysis and the same-family execution validators only.** Not run in the production-configured plan: Slither,
  Foundry, APEX, Weirdness (exact blockers in the rehearsal README). `multi_engine` = 0; cross-family corroboration = 0.
- **Audits merged:** engine capability (PR #33), Security Knowledge Library (PR #34: design only, 0 records; none of the named
  sources acquired, validated or integrated), AI agents (PR #36: AgentSmith never calls a model; no Grok research agent exists in this repository),
  Sentinel I8 prerequisites and the Phase 5.8 benchmark plan (PR #35, proposed).
- **Defects fixed with failing-first tests:** attended specialists were credited with coverage they never stated (PR #38); finished runs
  showed a phantom "current step" (PR #39). **Test gaps closed:** Weirdness noise controls 3/11 → 11/11 mutants killed; Slither wrapper 9/9
  (PR #37).
- **Real-code capability: unmeasured.** No engine has a real-code baseline (0 human-adjudicated real-code outcomes). The next major
  programme is individual and combined evaluation on heldout5 (`docs/architecture/phase-5-8-benchmark-plan.md`), which needs owner
  approvals A22/A23.

**API release e39cf6c deployed (2026-12-02 14:48, owner-approved, API only):** image `sha256:36f55c523b148609c3b8c625e79abf97bf6e20d2087e3c36e5dec48cb1d5be1c`
(config `6ba03771…` = the smoke-tested candidate, 41/41), with `BOUNTY_COLLECTION_WATCHDOG=true` (PR #31). Shipped migrations unchanged
(0034/0035 not shipped, none run). Health passing; boot log `collection_watchdog_enabled` (900 s, 90 min); worker endpoint not
registered (`/internal/worker/v1/*` answers like an unknown path). The collector stays on f578e93 (`49a030c1…`) by scope. Watchdog
recovery after a real missed collection: not yet observed in production (tested in development: 7 tests, 9/9 mutants).
Prepared for owner decisions (not run): `docs/activation-runbook-0034-worker.md`, `docs/approval-signing-options.md`.

**Merged into main since (2026-12-02):** PR #24 mutation tooling (74/74 release mutants); PR #26 release record; **PR #27** migrations
0034/0035 and owner-signed approvals, verified by the credential-less remote worker (built, tested, merged; **not applied to production,
worker endpoint off, no worker**). Independent review in 4 rounds by a separate reviewer: rounds 1-3 found HIGH bypasses, all fixed;
round 4: the property holds under the stated threat with operator-controlled conditions (`docs/approvals-0034-activation-gates.md`).
Verification on the merge candidate dffc82a: unit 1640/22 skipped/0 failed, integration 598/6/0 in both modes, mutations 132/132.
**PR #28** collection watchdog in the API (built, tested, merged, **off by default**; 9/9 mutants). **Collector incident 2:** the
replacement machine's 13:20 start was refused the same way on another host; a manual start at 13:56 fetched all three active sources
(HackenProof 334, Sherlock 41, community board 388). **Release candidate prepared (not pushed, not deployed):** main `e39cf6c`, shipping
exactly production's migrations (0034/0035 excluded), layer `05dd9151…`, config `6ba03771…`, smoke 41/41.

**Work in flight:** docs PR #22 (Hunt out of scope, first-investigation plan, verification record); `tooling/mutation-spec-refresh`
(four stale mutation patterns, runner counts every loaded test); `feat/promote-0034` (0034 promoted, harness, upgrade-path test,
worker-endpoint auth-failure and quota tests; not merged, not applied); `feat/signed-approvals` (owner-signed approvals verified by the
credential-less worker). **Independent review, round 1:** two HIGH bypasses in the dependency stage (unverified second snapshot read;
API-served `.gitmodules`), fixed and confirmed. **Round 2:** one HIGH (the direct-database worker's production refusal keyed on a
run label the owner role controls) and one LOW (dependency files for Slither unchecked); fixes in progress. Gate 1 is **not met**.

**Next, in order (Stage 1 → 3 of the recovery):**
1. Finish the collector deployment; keep discovery operating.
2. Complete research-run governance: 0034 + signed approvals tested and reviewed; gates 1–4 of `docs/approvals-0034-activation-gates.md`;
   then separate owner approvals to apply 0034 and enable the private worker endpoint.
3. P1 (owner runs the read-only query) → P4 (pinned commit, owner-signed approval) → one attended run → snapshot, dossier, hub.
4. Then M3 (`docs/execution-plan.md`): human review and outcome recording. **0034 is not M3**: 0034 decides whether a run may execute;
   M3 records what a human concluded afterwards. Both are needed.
5. Only then: scheduled enrichment, bridge and monitor; more than one concurrent investigation.

## 3. Phase-by-phase status (verified 2026-11-26)
Status vocabulary: **Implemented and verified** / **Implemented but unverified** / **Designed but not implemented** / **Blocked** / **Awaiting approval** / **Future work**.
"Verified" here means exercised against the real thing it depends on; passing local tests alone does not make a phase complete.

| Phase | Primary status | Evidence (what is true) | What is NOT true / open |
|---|---|---|---|
| **5.0 Bounty discovery** | **Implemented but unverified** (GitHub-organisation adapter only) | `apps/api/src/discovery/`, migration `0008`, 61 discovery/db-role unit+integration tests, mutation spec 36/36, two review passes (author and a separate agent, `pr20-review-and-next-steps.md`). Off by default, human-gated. | Never run against real GitHub (approved live check blocked in the dev sandbox). Migration `0008` not applied anywhere but disposable local databases; not deployed; not merged (PR #20 draft). No human review. **Immunefi: Blocked** (no documented interface; Terms prohibit automated access; permission or an approved manual route needed; the earlier scout's method is recovered from history but its code is not, see `immunefi-scout.md`). **Code4rena and Sherlock platform adapters: Future work** (only their GitHub orgs are reachable by the existing adapter). Cantina, HackenProof, project pages: Future work (terms unread/unreachable). Known limitation: a compromised runtime role could forge a "human" event. |
| **5.0 General URL intake** | **Designed but not implemented** (classification only) | `resolveSourceReference` classifies GitHub, X and web URLs without fetching; `POST /v1/intake` creates a passive run; designs in `research-intake-and-discovery.md`, `x-bounty-link-intake.md`. | No fetch, extraction, verification of "official", pasted-text fallback, or platform-specific URL kinds (Immunefi/Code4rena/Sherlock). Not authorised to start fetching content. |
| **Unified opportunity model** | **Designed but not implemented** (requirements only) | Requirements in section 2C. | Current table is GitHub-only; no project-identity dedupe across sources; no commit-SHA/scope/reward/deadline fields. Needs a design and a new migration (approval). |
| **5.1 Research state** | **Implemented and verified** (locally; schema live, unused) | Migration `0007` (applied in production; ledger of 7 rows confirmed read-only on 2026-11-26), real-Postgres suites for blobs, snapshots, spans, events, reviews; mutation checks. | No production research run has ever used it (engine idle, no worker). Not merged to `main`. |
| **5.2 Repository acquisition** | **Implemented but unverified** | `apps/api/src/acquisition/`, 262 unit (with `net/`) + 23 integration tests also as the restricted role, mutation 65/65; code ships idle in the Release 1 image. | **No real GitHub validation has been done**: no live call ever made; `GitHubSource` is checked only against imitated servers and strict response schemas. No production path creates runs except human approval in 5.0 (unmerged); no production worker (Fly trial stops machines after 5 min; database owner role R1). Partial-snapshot policy, `GITHUB_TOKEN` and first live target are open owner decisions. Not merged. |
| **5.3 Intelligence mapping and attack-surface analysis** | **Implemented but unverified** (function-level prototype; not approved as a phase, not merged) | Branch `claude/phase-5-4-structural-analysis`: `apps/api/src/analysis/solidity/` builds contracts, inheritance, functions, modifiers and an effect trace (guards, calls, state reads and writes) with internal helpers and modifiers inlined; replaces the regex line counting for Solidity in the prototype pipeline. Legacy `repository-mapper.ts` is untouched. | Solidity only; never run on a real repository; no architecture-level map beyond functions and calls; not wired into the production workflow. |
| **5.4 Structural smart-contract analysis** | **Implemented but unverified** (dependency-free parser and analyzer prototype) | Own lexer and structural parser (no new dependency); 50 unit tests, 13/13 mutants killed; scored on an independently authored held-out corpus: run 1 18/18 vulnerable labels found with 1 false positive, baseline prototype 8/18 with 10 (`eval/results/README.md`). | Unverified labels; small corpus; no compiler cross-check; pragma-level semantics only; free functions, inline assembly and unresolved imports are not analysed. |
| **5.4B Automated security toolchain** | **Designed but not implemented** (assessment only) | `docs/security-tooling-assessment.md`: requirements, isolation, resource limits and how output becomes evidence-linked leads. Nothing installed. | Needs approval to install Foundry/Slither/Aderyn, a sandbox design and a pinned-compiler supply route. |
| **5.5 Specialist research intelligence** | **Implemented but unverified** (seven deterministic specialists, prototype) | Reentrancy (with helper chains and locks), access control (modifiers, in-body checks, helper guards, role mappings), initializers, delegatecall provenance, unchecked low-level calls, selfdestruct, tx.origin. Findings carry the call chain and the assumptions made. | No business-logic, economic, cryptographic, integration or upgrade specialists; no cross-contract data-flow beyond in-repository typed calls. |
| **5.5A Weirdness Engine** | **Future work** (agreed; **definition not written**) | Name and intent recorded. | Needs a definition with the owner before design. |
| **5.6 Independent challenge and review** | **Implemented but unverified** (one validator: reentrancy by bounded execution) | An interpreter executes a modelled contract against a re-entering attacker and compares with the best honest sequence of the same calls: validated with a concrete trace, refuted with the reason, or abstains. Other classes are recorded `inconclusive` (no validator), never as supported. | Author-independent review does not exist; only reentrancy; the attacker model is a bounded abstraction. |
| **5.7 Research dossiers and reporting** | **Implemented but unverified** (dossier builder, no report template) | `buildDossier` assembles leads, re-verified evidence spans, evaluations and database-derived status from stored records only, fails closed, and is reproducible (same content hash on a second run). Run end to end through the real acquisition path on the held-out corpus. | Not a submission-ready report; no human review recorded; nothing run on a real target. |
| **5.8 Frozen benchmarks and learning** | **Implemented but unverified** (frozen held-out corpus, harness and baseline; no learning) | `eval/`: baseline prototype preserved, held-out corpus frozen with a manifest, scoring harness, first-run result recorded before tuning. The blind Grok rediscovery benchmark is still recorded in 2E and not started. | Labels unverified; the corpus is already burned by one fix and needs a successor; no learning loop. |
| **Adaptive Research Priority Engine** | **Designed but not implemented** (T-050 design draft awaiting review; 5.0 has only a simple placeholder scorer) | `docs/adaptive-priority-engine-design.md`: six levels, version-aware coverage, event-driven recovery, exploration quota, transparent scoring v1, learning rules, evaluation against simple baselines. | Needs owner decisions (exploration share, learning ground-truth levels, calibration threshold, audit-data ingestion); T-051 to be built early on fixtures; no calibrated probabilities. |
| **Live Engine Control Room** | **Designed but not implemented** (alpha dashboard exists) | `apps/web` alpha screens show real counts and say "not built" for missing sections; the 5.0 API exposes sources/opportunities. | No discovery-health, priority, tool/agent-activity, cost-attribution or review panels; no heartbeat/event sources for tools and agents. One stale UI string still says acquisition "is built in Task 5.2" (backlog T-110). |
| **5.5-APEX** (workstream under 5.5) | **Future work** (committed; not designed in detail, **not authorised**) | `docs/apex.md`: eight capabilities, relationships to 5.3-5.8, prior-art requirement, independent benchmark (APEX-only confirmed discoveries); tasks T-150 to T-162. Builds on the existing traces, interpreter and compiler-backed ground-truth harness. | Prior-art research (T-150) and architecture (T-151) must precede any implementation; depends on the structural stack maturing and on the shared protocol representation (T-152). |
| **MD Multi-domain research** (workstream) | **Future work** (committed; planning only) | `docs/multi-domain-research.md`: shared kernel plus domain packs for Web application, API, cloud, supply chain and identity; smart contracts remain the immediate focus; tasks T-170 to T-179. | Waits for an independently evaluated smart-contract engine and generalised kernel interfaces; active testing needs verified authorisation. |

Platform and release state: Release 1 (security foundation, engine idle) is **live** at `hub.agentsmithdesk.xyz` (image digest `sha256:c0eaf87d...`, Docker-less build, R1 owner role accepted temporarily). Not merged: PRs #11-#20. No worker, no CI (GitHub Actions unavailable), no genuine Dockerfile build pipeline.

### Reconciled status (2026-11-26, branch `claude/structural-validation-and-workflow` @ `89ad63d`)
**Why this was added.** The table above was verified on an earlier branch. It is kept unchanged as history. This subsection re-rates
each item against the code, tests and records on the current branch, using a six-level scale:

| Level | Meaning |
|---|---|
| 1 | not started |
| 2 | designed, not implemented |
| 3 | implemented, not adequately tested |
| 4 | tested in development only |
| 5 | independently evaluated |
| 6 | operational in production |

Evidence for every row is in `docs/roadmap-reconciliation-2026-11-26.md` section 2. Production facts are as recorded on 2026-11-25/26,
**not re-probed**.

| Item | Level (2026-11-26) | Change against the table above, and why |
|---|---|---|
| 5.0 GitHub-organisation adapter | 4 | Unchanged in substance ("implemented but unverified"). Stated plainly: **a single adapter, never run live, is not multi-source discovery.** |
| 5.0 Multi-source discovery | 1 | Previously folded into the 5.0 row; split out so it cannot be mistaken for done. |
| 5.0 URL intake | 3 (classification) / 2 (content) | Unchanged. |
| 5.0 Unified opportunity model | 2 | Was "requirements only"; T-040 design, T-041 review and the D1–D9 brief now exist. Awaiting owner. |
| 5.1 Research-state store | 4 | **Corrected** from "Implemented and verified". Its tests are development tests, and no production run has used it. Outcome, coverage and adjudication records and the human-review API are missing (T-144 design only). |
| 5.1 Human review path | 3 | **New row.** Store method only; no API. "Confirmed" is therefore unreachable. |
| 5.2 Repository acquisition | 4 | Clarified: verified on **one real public repository** through the clone path in a disposable database (`eval/real-runs/`). The GitHub API path is still never live. |
| 5.3 Function-level structure | 4 | Unchanged in substance. |
| 5.3 Architecture and attack-surface intelligence | 1 (legacy regex mapper: 3) | **Corrected.** The previous row implied mapping existed; only function-level structure does. |
| 5.4 Structural analysis | 5 (synthetic held-out corpora) | **Raised** on evidence: three sealed, independently authored corpora scored once each (`eval/results/README.md`, `eval/candidates.json`). Not real-world, not tool-compared. |
| 5.4B Toolchain | 2 | Unchanged. |
| 5.5 Seven deterministic specialists | 5 (with 5.4) | As 5.4. Other specialist kinds: 1. |
| 5.5A Weirdness Engine | 1 | Unchanged (no definition). |
| 5.6 Execution validators | 4 | Six classes now (was one); reentrancy cross-checked against EVM ground truth; two wrong refutations found by adjudication and fixed in development. |
| 5.6 Independent review | 2 | No operational review loop. |
| 5.7 Dossiers | 4 | Ran on the real repository (development). |
| 5.8 Frozen benchmarks | 4 (instrument in use) | Four sealed corpora, candidate registry, adjudication records. Blind rediscovery benchmark: 1. Learning: 1 (gated). |
| Priority Engine | 4 (fixtures and synthetic) | Was "designed"; T-051/T-052/T-057 built offline. The diagnosis found v1 design gaps. No real data. |
| Control Room | 3 (alpha, read-only) | Unchanged. |
| 5.5-APEX | 1 (prior-art research T-150 complete) | Unchanged for implementation. |
| MD | 1 | Unchanged. |

**Status changes recorded 2026-11-26 (later), with evidence; the rows above are kept as written:**

| Item | Change | Evidence |
|---|---|---|
| 5.4 / 5.5 | Fourth independent measurement (corpus 4, scored once under A2). Candidate 3 clear labels: precision 1.00, recall 0.69 (candidate 2: 0.95 / 0.69; baseline 0.67 / 0.34). Level stays **5 (synthetic corpora)**; no significant improvement claimed, since the change is one label on each side | `eval/results/README.md`; registry `eval/candidates.json` |
| 5.3 function-level structure | **Protocol model P1 built (revision 2)** and stored per analysis; consumed by the research dossier (architecture section), the step's structural map and the Priority Engine's coverage **and scoring** inputs; identical across two independent real-repository builds; old-versus-new comparison on every corpus shows no lost facts. Level **4**. Architecture intelligence (roles, boundaries, assets, flows) is still **1**: P2+ not approved | `docs/protocol-model-p1-evidence.md` |
| 5.3 state-variable roles (P2) | **P2 built** (`protocol-model/2`): ledgers, aggregates, authorities, implementation pointers and locks, each with basis, strength, rule and lines; one shared derivation now used by the specialists, the execution validator and the dossier, after exact equivalence on every corpus; one validator error class fixed (helper-maintained totals; EVM-confirmed, development fixture). Level **4**. Trust boundaries (P3) not approved | `docs/protocol-model-p2-evidence.md` |
| 5.3 privileged roles and trust boundaries (P3) | **P3 built** (`protocol-model/3`): authority holders, writers and transfer controls, checks by side (caller-side / callee-side / assumed), deployments and factory-held authority, cross-contract paths, proxy boundaries, initialisation controls, assumptions and unresolved paths, each with lines. The specialists now use the shared guard-side rule: failure class C fixed (EVM-confirmed fixture; two corpus-3 misses found, development evidence; no new false positive; corpora 1, 2 and 4 unchanged). Level **4**. **Closeout review done** (D1, D2, D5 fixed with no finding change; D3, D4 open as T-185; builder `solidity-p3/2`). On the only sealed measurement since P1 (corpus 4), P1–P3 change nothing; the held-out test on real repositories is designed (corpus 5, T-180–T-184) and not approved. P4 not approved | `docs/protocol-model-p3-evidence.md` |
| Live Engine Control Room | **CR1 and CR2 implemented on the branch (A24, `abf76a5`)**: database-backed `GET /v1/engine/status` and a Control Room with live refresh, worker presence, lanes, stages, discovery, build/schema and the P1–P3 view; screenshots in `docs/control-room-screenshots/`. **Not deployed** (A25); production will show an idle engine with no worker until A26. | `docs/control-room-plan.md` |
| Autonomous intelligence (decisions, memory, learning, ML, Claude) | **Designed only**: `docs/autonomous-architecture.md`, `docs/ml-readiness.md`, `docs/claude-runtime-options.md`; T-191–T-197. Autonomy level 0 today. | design docs |
| 5.1 research memory | T-144 design approved; migration **draft** tested on throwaway databases. Level **2** (draft, not applied) | `db/drafts/t144-research-memory/` |

The dependency-ordered milestones are in `docs/execution-plan.md`.

**New structural finding: two research pipelines coexist.**
- The intake chain (regex mapper, template hypotheses, its own `source_snapshots`) does not feed the 5.1 research store.
- `repository_research` (acquisition → structural analysis → challenge → dossier) does.
- Discovery approval feeds `repository_research`; URL intake feeds the legacy chain.

Unifying them is proposed as **T-149** and is the recommended next task. Pending owner decisions are listed in
`docs/approval-register.md`.

**Update 2026-11-26 (later):** the T-149 design is written (`docs/unified-research-workflow.md`) and proposed as the architectural authority (awaiting A16). It also records a **third, dormant model** in migration 0001 (`programs`, scope, assets, approvals, `findings`, `knowledge_*`); the program and scope tables back the active-testing gate and become the canonical program identity (D10). 5.2 was re-verified locally: two independent acquisitions of the approved real repository gave identical manifests and dossier content hashes (`docs/acquisition-verification-2026-11-26.md`). No level in the table above changes from design work.

## 4. Dependencies and blockers
| Item | Needs | Blocked by |
|---|---|---|
| Live GitHub shape check (5.0, 5.2) | an environment that can reach `api.github.com` (and `codeload.github.com` for acquisition) | dev sandbox allowlist; **owner action** |
| First live acquisition (5.2) | live shape check, a chosen small public repository, owner approval | same; owner decision on target and optional `GITHUB_TOKEN` |
| Immunefi adapter | an owner-approved access method: written permission (T-022), or the manual-import route (T-032/T-132) | Immunefi's Terms forbid automated access; endpoint undocumented; **owner/Immunefi** |
| Earlier scout's source code | read access to the Hunt engine source (T-130) | not in any repository I can see; **owner** |
| Single owner of discovery | **decided 2026-12-02: MultiHub 5.0** (T-138 closed; Hunt out of scope) | — |
| Code4rena / Sherlock / Cantina / HackenProof platform adapters | official terms and interfaces read and recorded | docs hosts unreachable from sandbox; HackenProof terms are an unreadable PDF |
| Unified opportunity model | design, then a migration | owner approval for any migration; design not written |
| URL intake extraction | opportunity model, fetch policy, pasted-text fallback | not authorised; model design |
| Production worker | billing resolved; least-privilege runtime role; no public ports | Fly trial (machines stop after 5 min); R1 role question on Fly Managed Postgres; **owner** |
| Migration `0008` in production | independent human review, live verification, matching code release | **owner approval**; PR #20 draft |
| Human-decision integrity | separate role/function for human events | role design (R1) |
| 5.3 and later | verified 5.2 on real repositories | live verification, approval |
| 5.8 benchmark | owner-confirmed reference finding, repository, commit | **owner** |
| Priority engine | 5.8 outcomes, objective definition | 5.8 |
| Genuine Docker build | a builder reachable from the dev environment | TLS interception; Actions unavailable |
| PR merges | explicit approval | policy |
| APEX implementation | T-150 prior art, T-151 design, T-152 shared representation; mature structural and challenge stack; coverage model (T-052) | recorded as a commitment only; owner approval to start |
| Priority Engine real-data steering | T-051 to T-057 and operational discovery and acquisition | discovery sources unapproved; no real outcomes yet |
| Web2 and other domains | independently evaluated smart-contract engine; kernel generalisation (T-170, T-171); authorisation policy | owner decision per domain

## 5. Outstanding security issues (kept visible; not resolved)
| ID | Issue | Status |
|---|---|---|
| S1 | A compromised runtime database role can forge a "human" event and enable discovery sources. **The approval mechanism is not tamper-proof**; "human" means the holder of the single bearer token. | Open; needs a separate role/function (T-061), depends on S2. |
| S2 | R1: production runs as the schema-owner role; least-privilege role on Fly Managed Postgres unverified. | Open (T-060). |
| S4 | The Hunt engine (outside this repository) may already poll Immunefi's JSON hourly; no second poller is to be added, and the owner decides whether to pause it and which system owns discovery. | **Closed 2026-12-02:** MultiHub owns discovery; Hunt is out of scope and not investigated further. |
| S3 | No production source, worker or polling is activated until S1, S2, the Fly billing restriction and the Immunefi access decision are resolved by the owner. | Standing rule. |

## 6. Sequencing: what can start now and what must wait (2026-11-26)
**Can start now (documentation, design and fixtures; no approval needed beyond the owner's review):**
- T-050 Priority Engine design (draft written); T-051 scoring v1 on fixtures, alongside T-040/T-041 and the unified opportunity model.
- T-052 coverage model design; T-057 baseline replay harness design.
- T-170 and T-171 kernel generalisation audit and domain-pack interface design (paper work).
- Continuing current priorities: independent corpora, the structural analyzer and challenge methods, compiler-backed validation, research-workflow integration, T-140 successor corpus, T-142 and T-143 follow-ups.

**Start when their dependencies mature (do not begin early):**
- T-150 and T-151 (APEX prior art and design) once the structural and challenge stack is stable on another independent corpus and the research workflow has run on an approved real repository.
- T-052 to T-055 build; T-053 needs real acquisition (T-011).
- T-056 needs independently confirmed outcomes; T-058 needs discovery and acquisition operating.
- T-152 to T-162 follow T-150 and T-151 in order; T-161 prototype needs explicit owner approval.
- T-172 to T-179 wait for an independently evaluated smart-contract engine.

**Never started without explicit approval:** implementation of APEX or any new domain; any model spend; any live polling or testing; migrations; deployments; merges.
