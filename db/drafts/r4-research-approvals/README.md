# DRAFT migration 0034: research approvals (bounty -> research with a human approval)

- **Status:** draft only (step 4, workstream A). Numbered 0034 so that it does not collide with the numbers 0018-0033 that
  `docs/architecture/system-understanding-plan.md` §3.4 already proposes for other drafts; it is renumbered at promotion like every draft. Not in `db/migrations/`, not in `deploy/next-release.json`, never applied to production.
  Applied by tests and the local demo to THROWAWAY databases only (`apps/api/src/integration/drafts.ts` `applyApprovalsDraft`).
- **What it adds:** `research_target_proposals` (what AgentSmith proposes), `research_target_decisions` (the human approve/reject, with who,
  when and exactly what), `research_run_approvals` (one run per approval, re-checked by a guard), and a DEFERRED constraint trigger on
  `workflow_runs`: once applied, no `repository_research` run can commit without an approval binding.
- **Code behaviour:** `apps/api/src/approvals/store.ts` detects the tables. Where they exist, every run creator (intake, the bounty
  bridge, the repository monitor, discovery approval, the demo) must name an approval, and the untargeted bridge and the monitor only
  PROPOSE. Where they do not exist (production today), the code behaves exactly as before; the new approval routes answer 503
  `approvals_not_installed`. Promoting this draft is therefore what turns the gate on in a deployed environment.
- **Rollback:** `0034_research_approvals.rollback.sql` drops the three tables, their guards and the trigger (approval history is lost:
  export first on a non-throwaway database).
- **Tests:** `apps/api/src/integration/research-approvals.integration.test.ts` (as owner and as the restricted role).
- **To promote it (owner decision):** move `0034_research_approvals.sql` into `db/migrations/`, the rollback into `db/rollbacks/`,
  merge `runtime-grants.draft.json` into `db/runtime-grants.json`, add 0034 to a release plan, delete this directory.
