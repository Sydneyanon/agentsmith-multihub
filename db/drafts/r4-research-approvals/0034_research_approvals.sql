-- DRAFT 0034 (step 4, workstream A): bounty -> research only with an explicit, recorded HUMAN approval.
-- Requires 0007 (workflow_runs, research_reject_mutation), 0011 (bounty_programs) and 0012 (bounty_research_links). Never in
-- db/migrations: the runner cannot apply it, the release image does not ship it, and it is applied to THROWAWAY databases only
-- (apps/api/src/integration/drafts.ts applyApprovalsDraft). Rollback: 0034_research_approvals.rollback.sql (same directory).
--
-- Three append-only tables and one deferred check:
--   research_target_proposals  what AgentSmith PROPOSES: one repository (+ commit when known) of one bounty programme, with the reasons
--                              and the programme's credibility/eligibility as they were when proposed. A proposal never starts a run.
--   research_target_decisions  the HUMAN act: approve or reject, with who, when and exactly what (repository, ref, how the commit is
--                              bound, scope, stages). A bounty proposal is decided at most once; an approval names an exact commit.
--   research_run_approvals     the binding of ONE repository_research run to ONE approval (an approval is used at most once). The
--                              guard re-checks: approved, not expired, same repository, same ref.
--   + a DEFERRED constraint trigger on workflow_runs: from the moment this draft is applied, a repository_research run cannot COMMIT
--     without its approval binding, whoever inserts it (intake, the bounty bridge, the monitor, discovery, a script).
-- One existing CHECK is WIDENED (expand-only): repository_monitors.last_outcome also allows 'proposed' (the monitor proposes a new
-- commit instead of queueing a run). Nothing else existing is altered; existing runs (created before this draft) are not touched and
-- are reported as "created before approval records existed".

CREATE TABLE research_target_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bounty_program_id uuid NOT NULL REFERENCES bounty_programs(id),
  repository text NOT NULL CHECK (repository ~ '^[a-z0-9_.-]{1,100}/[a-z0-9_.-]{1,100}$'),
  -- the commit the proposal is about, when one is known (e.g. the HEAD the repository monitor observed); NULL: the approver pins one
  commit_sha text CHECK (commit_sha IS NULL OR commit_sha ~ '^[0-9a-f]{40}$'),
  -- where the repository came from (the programme's own link, or a verified enrichment mapping), and the scope as recorded
  repository_source jsonb NOT NULL CHECK (jsonb_typeof(repository_source) = 'object'),
  scope jsonb NOT NULL CHECK (jsonb_typeof(scope) = 'object'),
  reasons jsonb NOT NULL CHECK (jsonb_typeof(reasons) = 'array' AND jsonb_array_length(reasons) >= 1),
  credibility jsonb NOT NULL CHECK (jsonb_typeof(credibility) = 'object' AND credibility ? 'eligibility_tier' AND credibility ? 'verification'),
  proposed_by text NOT NULL CHECK (length(proposed_by) BETWEEN 1 AND 200),
  proposed_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  proposal_sha256 text NOT NULL CHECK (proposal_sha256 ~ '^[0-9a-f]{64}$'),
  CHECK (expires_at > proposed_at)
);
-- idempotency: one proposal per (programme, repository, commit); "no commit known yet" is one value too
CREATE UNIQUE INDEX research_target_proposals_once ON research_target_proposals (bounty_program_id, repository, COALESCE(commit_sha, ''));
CREATE INDEX research_target_proposals_program ON research_target_proposals (bounty_program_id);
CREATE TRIGGER research_target_proposals_immutable BEFORE UPDATE OR DELETE ON research_target_proposals FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();

CREATE TABLE research_target_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('bounty_proposal', 'manual_intake', 'discovery_opportunity', 'operator_targeted')),
  proposal_id uuid REFERENCES research_target_proposals(id),
  bounty_program_id uuid REFERENCES bounty_programs(id),
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  decided_by_kind text NOT NULL DEFAULT 'human' CHECK (decided_by_kind = 'human'),
  decided_by text NOT NULL CHECK (length(decided_by) BETWEEN 1 AND 200),
  decided_at timestamptz NOT NULL DEFAULT now(),
  -- exactly what was approved: the repository, the ref the run will carry, and how the analysed commit is bound to it
  repository text NOT NULL CHECK (repository ~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$'),
  ref text CHECK (ref IS NULL OR length(ref) BETWEEN 1 AND 250),
  commit_binding text NOT NULL CHECK (commit_binding IN ('exact_commit', 'ref_resolved_at_acquisition', 'default_branch_resolved_at_acquisition')),
  scope jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(scope) = 'object'),
  stages jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(stages) = 'object'),
  note text CHECK (note IS NULL OR length(note) <= 2000),
  expires_at timestamptz NOT NULL,
  decision_sha256 text NOT NULL CHECK (decision_sha256 ~ '^[0-9a-f]{64}$'),
  CHECK (expires_at > decided_at),
  CHECK ((kind = 'bounty_proposal') = (proposal_id IS NOT NULL)),
  CHECK (kind <> 'bounty_proposal' OR bounty_program_id IS NOT NULL),
  -- an approval of a bounty proposal always names an exact commit (a later, different commit needs a new proposal and approval)
  CHECK (kind <> 'bounty_proposal' OR decision <> 'approved' OR commit_binding = 'exact_commit'),
  CHECK ((commit_binding = 'exact_commit') = (ref IS NOT NULL AND ref ~ '^[0-9a-f]{40}$')),
  CHECK ((commit_binding = 'default_branch_resolved_at_acquisition') = (ref IS NULL))
);
-- a proposal is decided once: a second approve/reject is refused by the store (idempotent when identical), and by this index
CREATE UNIQUE INDEX research_target_decisions_once ON research_target_decisions (proposal_id) WHERE proposal_id IS NOT NULL;
CREATE INDEX research_target_decisions_program ON research_target_decisions (bounty_program_id);

CREATE FUNCTION research_target_decisions_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE p record;
BEGIN
  IF NEW.proposal_id IS NOT NULL THEN
    SELECT * INTO p FROM research_target_proposals WHERE id = NEW.proposal_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'research approval refused (proposal_not_found)' USING ERRCODE = 'check_violation'; END IF;
    IF NEW.decision = 'approved' AND p.expires_at <= now() THEN
      RAISE EXCEPTION 'research approval refused (proposal_expired): the proposal expired at %', p.expires_at USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.bounty_program_id IS DISTINCT FROM p.bounty_program_id OR lower(NEW.repository) <> p.repository THEN
      RAISE EXCEPTION 'research approval refused (proposal_mismatch): the decision names another programme or repository than its proposal' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.decision = 'approved' AND p.commit_sha IS NOT NULL AND NEW.ref IS DISTINCT FROM p.commit_sha THEN
      RAISE EXCEPTION 'research approval refused (approval_commit_mismatch): the proposal is for commit %', p.commit_sha USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER research_target_decisions_before_insert BEFORE INSERT ON research_target_decisions FOR EACH ROW EXECUTE FUNCTION research_target_decisions_guard();
CREATE TRIGGER research_target_decisions_immutable BEFORE UPDATE OR DELETE ON research_target_decisions FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();

CREATE TABLE research_run_approvals (
  workflow_run_id uuid PRIMARY KEY REFERENCES workflow_runs(id),
  decision_id uuid NOT NULL UNIQUE REFERENCES research_target_decisions(id),  -- one run per approval: no duplicate runs from one approval
  bound_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION research_run_approvals_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE d record; r record;
BEGIN
  SELECT * INTO d FROM research_target_decisions WHERE id = NEW.decision_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'research approval refused (approval_not_found)' USING ERRCODE = 'check_violation'; END IF;
  IF d.decision <> 'approved' THEN RAISE EXCEPTION 'research approval refused (approval_rejected): decision % is a rejection', d.id USING ERRCODE = 'check_violation'; END IF;
  IF d.expires_at <= now() THEN RAISE EXCEPTION 'research approval refused (approval_expired): the approval expired at %', d.expires_at USING ERRCODE = 'check_violation'; END IF;
  SELECT workflow_type, input INTO r FROM workflow_runs WHERE id = NEW.workflow_run_id;
  IF r.workflow_type IS DISTINCT FROM 'repository_research' THEN RAISE EXCEPTION 'research approval refused (not_a_repository_run)' USING ERRCODE = 'check_violation'; END IF;
  IF lower(r.input->>'value') <> lower(d.repository) THEN
    RAISE EXCEPTION 'research approval refused (approval_repository_mismatch): approved %, run is for %', d.repository, r.input->>'value' USING ERRCODE = 'check_violation';
  END IF;
  IF (r.input->>'ref') IS DISTINCT FROM d.ref THEN
    RAISE EXCEPTION 'research approval refused (approval_commit_mismatch): approved ref %, run is for ref %', COALESCE(d.ref, '(default branch)'), COALESCE(r.input->>'ref', '(default branch)') USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER research_run_approvals_before_insert BEFORE INSERT ON research_run_approvals FOR EACH ROW EXECUTE FUNCTION research_run_approvals_guard();
CREATE TRIGGER research_run_approvals_immutable BEFORE UPDATE OR DELETE ON research_run_approvals FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();

-- At commit, every repository_research run created from now on carries its approval binding (whoever inserted the run).
CREATE FUNCTION workflow_runs_require_research_approval() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM research_run_approvals WHERE workflow_run_id = NEW.id) THEN
    RAISE EXCEPTION 'research approval refused (approval_required): repository_research run % has no recorded human approval', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER workflow_runs_research_approval AFTER INSERT ON workflow_runs DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.workflow_type = 'repository_research') EXECUTE FUNCTION workflow_runs_require_research_approval();

-- An approval binds a run's TYPE and TARGET for its whole life: an UPDATE can neither turn another workflow into a repository_research
-- run (it would have no approval), nor turn an approved run into something else, nor point it at another repository or commit.
-- Lifecycle updates (status, timestamps) are unaffected. (Added 2026-11-30 after a bypass test showed the INSERT-only check missed this.)
CREATE FUNCTION workflow_runs_guard_research_binding() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.workflow_type = 'repository_research' AND OLD.workflow_type IS DISTINCT FROM 'repository_research' THEN
    RAISE EXCEPTION 'research approval refused (approval_required): run % cannot become a repository_research run by an update', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.workflow_type = 'repository_research' AND NEW.workflow_type IS DISTINCT FROM 'repository_research' THEN
    RAISE EXCEPTION 'research approval refused (research_type_changed): repository_research run % cannot change its workflow type', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.workflow_type = 'repository_research' AND ((NEW.input->>'value') IS DISTINCT FROM (OLD.input->>'value') OR (NEW.input->>'ref') IS DISTINCT FROM (OLD.input->>'ref')) THEN
    RAISE EXCEPTION 'research approval refused (approval_target_changed): the repository or commit of an approved run % cannot change', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER workflow_runs_research_binding BEFORE UPDATE OF workflow_type, input ON workflow_runs FOR EACH ROW EXECUTE FUNCTION workflow_runs_guard_research_binding();

-- The repository monitor records that it PROPOSED a new commit (it no longer queues runs where this draft is applied).
ALTER TABLE repository_monitors DROP CONSTRAINT repository_monitors_last_outcome_check;
ALTER TABLE repository_monitors ADD CONSTRAINT repository_monitors_last_outcome_check CHECK (last_outcome IS NULL OR last_outcome IN
  ('up_to_date', 'first_scan_queued', 'rescan_queued', 'already_queued', 'unavailable', 'error', 'proposed'));
