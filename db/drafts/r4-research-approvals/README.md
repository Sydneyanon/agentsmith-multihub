# DRAFT migration 0034: research approvals (bounty -> research with a human approval)

- **Status:** draft only (step 4, workstream A). Numbered 0034 so that it does not collide with the numbers 0018-0033 that
  `docs/architecture/system-understanding-plan.md` §3.4 already proposes for other drafts; it is renumbered at promotion like every draft. Not in `db/migrations/`, not in `deploy/next-release.json`, never applied to production.
  Applied by tests and the local demo to THROWAWAY databases only (`apps/api/src/integration/drafts.ts` `applyApprovalsDraft`).
- **What it adds:** `research_target_proposals` (what AgentSmith proposes), `research_target_decisions` (the human approve/reject, with who,
  when and exactly what), `research_run_approvals` (one run per approval, re-checked by a guard), and a DEFERRED constraint trigger on
  `workflow_runs`: once applied, no `repository_research` run can commit without an approval binding; and (added 2026-11-30, after a
  bypass test) a BEFORE UPDATE trigger `workflow_runs_research_binding`, so no UPDATE can turn another workflow into a research run, change
  an approved run's type, or point it at another repository or commit.
- **Code behaviour:** `apps/api/src/approvals/store.ts` detects the tables. Where they exist, every run creator (intake, the bounty
  bridge, the repository monitor, discovery approval, the demo) must name an approval, and the untargeted bridge and the monitor only
  PROPOSE. **The automatic creators are fail-closed (owner requirement 2026-11-30):** where the gate is not fully installed (tables and
  both triggers, enabled), the bounty bridge (untargeted) and the repository monitor REFUSE (`approvals_not_installed`) and create
  nothing, and their scheduled entry points `promote-main` / `monitor-main` exit 1 (`apps/api/src/approvals/require-gate.ts`;
  `--dry-run` still reports). Human-started paths (manual intake, the operator CLI) keep the earlier behaviour where 0034 is absent.
  The approval routes answer 503 `approvals_not_installed`. Promoting this draft is what lets the bridge and monitor run at all.
- **Rollback:** `0034_research_approvals.rollback.sql` drops the three tables, their guards and the trigger (approval history is lost:
  export first on a non-throwaway database).
- **Tests:** `apps/api/src/integration/research-approvals.integration.test.ts` and `approval-gate-mandatory.integration.test.ts`
  (every run-creation route and the bypass attempts; as owner and as the restricted role).
- **To promote it (owner decision):** move `0034_research_approvals.sql` into `db/migrations/`, the rollback into `db/rollbacks/`,
  merge `runtime-grants.draft.json` into `db/runtime-grants.json`, add 0034 to a release plan, delete this directory.
