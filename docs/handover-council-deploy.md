# Handover: deploy the Council so the owner can see it (2026-11-29)

**Owner request (2026-11-29):** "Deploy the council so I can see it on the page. I'll test it once we added grok."
Blocked in the session that wrote this note only because the environment's `FLY_API_TOKEN` was expired (`unauthorized: token expired`).
The owner replaces it with an app-scoped deploy token for `agentsmith-hub` in the environment settings; a NEW session picks it up.

## Scope of this deploy (what the request covers)
- The API (and the collector, which runs the same image) on a new image built from branch `dev/research-readiness` at the commit that
  holds the Council (`f8cea28` or later, **committed files only**; never build from a working tree with uncommitted changes).
- Promote draft `db/drafts/council/0049_council.sql` to a real migration and apply it to production, so the Council page works
  (without it every Council route answers 503 `council_not_installed`). Rollback: `0049_council.rollback.sql`. Merge
  `db/drafts/council/runtime-grants.draft.json` into `db/runtime-grants.json`. Decide the number at promotion (drafts are renumbered;
  0018-0033 / 0034 / 0035-0048 are reserved for other drafts, see `eval/exposure.json` and the plans) and tell the owner which you used.
- Check that migration 0017 (approved 2026-11-28, in `deploy/next-release.json`) is applied in production; the image's
  `expectedMigrations` includes it. If not, apply it with this deploy (approved 2026-11-28 and again on 2026-11-29 with the waiting pages; see below).

## Also in scope (owner, 2026-11-29: "the other page deploys that are waiting ... the ones that show the live data ... deploy them along")
Everything built since the approved release `0d4ee1d` ships in the same image; the owner approved deploying it with the Council:
- the Operations coordination view of a run (`14d5a25`, `449b03c`; was "development only"), `GET /v1/research/runs/:id/coordination`;
- the bounty `project_announced` verification level (`0cfa6db`) with migration **0017** (approved 2026-11-28; apply it if absent);
- intake: a GitHub repository URL queues a real repository_research run (`3f62ff9`). With no worker running, such a run stays QUEUED;
  tell the owner this before deploying;
- the review fixes (`b3eeb6d`), the dependencies stage records (`b13e778`), step 4 / finding tiers (`312312d`, inert without 0034).
Verify each page against the live database after the deploy (Control Room, Operations, Bounties, Council), and confirm the public
bounty pages still show nothing private.

## NOT in scope (unchanged standing rules)
- No participant tokens issued, no Claude responder, no Grok/GPT connection, no scheduled task. The Council is visible and usable by
  the owner only; AIs cannot post until the owner issues tokens.
- Draft 0034 (approval gate) is NOT applied. The bounty bridge and monitor stay unscheduled (they now refuse to run without 0034 anyway).
- No worker activation, no other migration, no new paid service, no merge to main.
- The image also carries the other committed branch work (approvals code, inert without 0034; engine/tooling changes). Tell the owner
  this in one line before deploying; list commits since the approved release `0d4ee1d`.

## Steps
1. `flyctl status -a agentsmith-hub` works (token valid). `npx tsx scripts/release-check.ts` to see the current state.
2. Typecheck, unit suite, integration suite (Council file in both modes), `npm run hub:layout-check`.
3. Promote 0049 (above) in a commit; update `deploy/next-release.json` / `deploy/release.json` per `docs/a42-release-runbook.md`.
4. Build and push the image (`scripts/release-build-external.sh`), smoke test it, apply the migration (`scripts/migrate.ts`) with the
   rollback ready, deploy the API, update the collector machine to the same image (`scripts/fleet-plan.ts` prints the commands).
5. Verify: `GET /v1/council/status` 200 with the operator token; the hub's Council view loads (desktop: sidebar; phone: Control Room ->
   "Council ▸"); the public bounty pages show no Council data. Record the release in `deploy/release.json` with the owner's approval.
6. Report to the owner: image digest, migration number, verification results.
