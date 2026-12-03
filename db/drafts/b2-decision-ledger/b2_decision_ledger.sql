-- DRAFT (not a migration; never applied by the runner). AgentSmith Brain decision ledger: what was observed, believed and predicted
-- BEFORE an action, every option considered, and what happened AFTER. Needs 0007 (workflow_runs, workflow_steps, hypotheses,
-- research_reject_mutation). Rollback: b2_decision_ledger.rollback.sql.
BEGIN;

CREATE TABLE brain_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage text NOT NULL CHECK (stage IN ('target_selection','engine_allocation','challenge','reproduction','adjudication_request','stop')),
  workflow_run_id uuid REFERENCES workflow_runs(id),
  repository text CHECK (repository IS NULL OR length(repository) BETWEEN 3 AND 201),
  commit_sha text CHECK (commit_sha IS NULL OR commit_sha ~ '^[0-9a-f]{40}$'),
  hypothesis_id uuid REFERENCES hypotheses(id),
  decided_by_kind text NOT NULL CHECK (decided_by_kind IN ('policy','human')),
  decided_by text NOT NULL CHECK (length(decided_by) BETWEEN 1 AND 200),
  policy_version text CHECK (policy_version IS NULL OR length(policy_version) BETWEEN 1 AND 200),
  observed jsonb NOT NULL CHECK (jsonb_typeof(observed) = 'object'),
  believed text NOT NULL CHECK (length(believed) BETWEEN 1 AND 2000),
  prediction jsonb CHECK (prediction IS NULL OR (jsonb_typeof(prediction) = 'object' AND prediction ? 'statement' AND prediction ? 'basis')),
  prediction_absent_reason text CHECK (prediction_absent_reason IS NULL OR length(prediction_absent_reason) BETWEEN 3 AND 500),
  expected_seconds numeric CHECK (expected_seconds IS NULL OR expected_seconds >= 0),
  expected_cost_usd numeric CHECK (expected_cost_usd IS NULL OR expected_cost_usd >= 0),
  expected_information text CHECK (expected_information IS NULL OR length(expected_information) BETWEEN 1 AND 1000),
  expectation_basis text NOT NULL CHECK (length(expectation_basis) BETWEEN 1 AND 500),
  rationale text NOT NULL CHECK (length(rationale) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((prediction IS NULL) <> (prediction_absent_reason IS NULL)),
  CHECK (decided_by_kind <> 'policy' OR policy_version IS NOT NULL),
  CHECK (workflow_run_id IS NOT NULL OR repository IS NOT NULL)
);
CREATE INDEX brain_decisions_by_run ON brain_decisions (workflow_run_id, created_at);
CREATE INDEX brain_decisions_by_lead ON brain_decisions (hypothesis_id, created_at);
CREATE INDEX brain_decisions_recent ON brain_decisions (created_at DESC);
CREATE TRIGGER brain_decisions_append_only BEFORE UPDATE OR DELETE ON brain_decisions FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();
COMMENT ON TABLE brain_decisions IS 'Append-only: one row per decision, written BEFORE the action it decides. What was observed, believed and predicted at that moment. Never back-filled: a decision made before this table existed has no row.';
COMMENT ON COLUMN brain_decisions.stage IS 'Which kind of decision: target_selection, engine_allocation, challenge, reproduction, adjudication_request or stop.';
COMMENT ON COLUMN brain_decisions.workflow_run_id IS 'The investigation id (the run), where one exists; a refused target has none.';
COMMENT ON COLUMN brain_decisions.repository IS 'The target repository (owner/name), for decisions about a target.';
COMMENT ON COLUMN brain_decisions.commit_sha IS 'The exact commit the decision was about, where pinned.';
COMMENT ON COLUMN brain_decisions.hypothesis_id IS 'The lead the decision is about, for decisions about a single lead.';
COMMENT ON COLUMN brain_decisions.decided_by_kind IS 'policy (a versioned rule set) or human.';
COMMENT ON COLUMN brain_decisions.decided_by IS 'The policy id or the person.';
COMMENT ON COLUMN brain_decisions.policy_version IS 'The version of the policy that decided; required for policy decisions.';
COMMENT ON COLUMN brain_decisions.observed IS 'The facts the decider read, as stored values (scores, counts, standings), not prose.';
COMMENT ON COLUMN brain_decisions.believed IS 'What the decider concluded from the observations, in one statement.';
COMMENT ON COLUMN brain_decisions.prediction IS 'The prediction made before acting: {statement, basis, probability|null}. Null when none was made (then prediction_absent_reason says why). Never written after the action.';
COMMENT ON COLUMN brain_decisions.prediction_absent_reason IS 'Why no prediction was made (exactly one of this and prediction is set).';
COMMENT ON COLUMN brain_decisions.expected_seconds IS 'Expected duration of the selected action, where there is a basis for one.';
COMMENT ON COLUMN brain_decisions.expected_cost_usd IS 'Expected paid cost of the selected action (0 for local deterministic engines).';
COMMENT ON COLUMN brain_decisions.expected_information IS 'What the action is expected to establish.';
COMMENT ON COLUMN brain_decisions.expectation_basis IS 'Where the expectations come from (a median of earlier runs, a fixed rule, or none).';
COMMENT ON COLUMN brain_decisions.rationale IS 'Why this was decided, written at decision time.';
COMMENT ON COLUMN brain_decisions.created_at IS 'Wall-clock time the decision was stored; an action that started before it cannot be attached to it.';

CREATE TABLE brain_decision_options (
  decision_id uuid NOT NULL REFERENCES brain_decisions(id),
  rank integer NOT NULL CHECK (rank >= 1),
  kind text NOT NULL CHECK (kind IN ('target','engine','specialist','hypothesis','action')),
  ref text NOT NULL CHECK (length(ref) BETWEEN 1 AND 500),
  selected boolean NOT NULL,
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 1000),
  PRIMARY KEY (decision_id, rank),
  UNIQUE (decision_id, kind, ref)
);
CREATE TRIGGER brain_decision_options_append_only BEFORE UPDATE OR DELETE ON brain_decision_options FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();
COMMENT ON TABLE brain_decision_options IS 'Append-only: every option a decision considered, selected or not, each with its reason. A skipped action is a row here.';
COMMENT ON COLUMN brain_decision_options.decision_id IS 'The decision that considered this option.';
COMMENT ON COLUMN brain_decision_options.rank IS 'Order in which the decider ranked the options (1 first).';
COMMENT ON COLUMN brain_decision_options.kind IS 'What the option is: a target, an engine, a specialist, a hypothesis (lead) or an action.';
COMMENT ON COLUMN brain_decision_options.ref IS 'The option''s stable identifier: repository, engine or step key, lead id, or action name.';
COMMENT ON COLUMN brain_decision_options.selected IS 'Whether the decider chose it.';
COMMENT ON COLUMN brain_decision_options.reason IS 'Why it was selected or skipped.';

CREATE TABLE brain_decision_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id uuid NOT NULL REFERENCES brain_decisions(id),
  kind text NOT NULL CHECK (kind IN ('action_result','adjudicated_outcome')),
  step_id uuid REFERENCES workflow_steps(id),
  what_happened text NOT NULL CHECK (length(what_happened) BETWEEN 1 AND 2000),
  actual_seconds numeric CHECK (actual_seconds IS NULL OR actual_seconds >= 0),
  actual_cost_usd numeric CHECK (actual_cost_usd IS NULL OR actual_cost_usd >= 0),
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(evidence) = 'array'),
  prediction_correct boolean,
  advanced_investigation boolean,
  adjudicated_label text CHECK (adjudicated_label IS NULL OR length(adjudicated_label) BETWEEN 1 AND 100),
  explanation text CHECK (explanation IS NULL OR length(explanation) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((kind = 'adjudicated_outcome') = (adjudicated_label IS NOT NULL))
);
CREATE UNIQUE INDEX brain_decision_outcomes_one_result ON brain_decision_outcomes (decision_id) WHERE kind = 'action_result';
CREATE INDEX brain_decision_outcomes_by_decision ON brain_decision_outcomes (decision_id, created_at);

-- A prediction belongs to its decision only if the decision was stored before the action began: an outcome whose step started before
-- the decision was recorded is refused, and so is a "prediction_correct" for a decision that made no prediction.
CREATE FUNCTION brain_decision_outcomes_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d record; started timestamptz;
BEGIN
  SELECT created_at, prediction, workflow_run_id INTO d FROM brain_decisions WHERE id = NEW.decision_id;
  IF NEW.prediction_correct IS NOT NULL AND d.prediction IS NULL THEN
    RAISE EXCEPTION 'decision % made no prediction: an outcome cannot grade one', NEW.decision_id USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.step_id IS NOT NULL THEN
    SELECT started_at INTO started FROM workflow_steps WHERE id = NEW.step_id AND (d.workflow_run_id IS NULL OR workflow_run_id = d.workflow_run_id);
    IF NOT FOUND THEN RAISE EXCEPTION 'step % is not a step of the decision''s investigation', NEW.step_id USING ERRCODE = 'check_violation'; END IF;
    IF started IS NOT NULL AND started < d.created_at THEN
      RAISE EXCEPTION 'step % started before decision % was recorded: a decision is recorded before its action', NEW.step_id, NEW.decision_id USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER brain_decision_outcomes_before_insert BEFORE INSERT ON brain_decision_outcomes FOR EACH ROW EXECUTE FUNCTION brain_decision_outcomes_guard();
CREATE TRIGGER brain_decision_outcomes_append_only BEFORE UPDATE OR DELETE ON brain_decision_outcomes FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();
COMMENT ON TABLE brain_decision_outcomes IS 'Append-only: what happened after a decision. One action_result per decision; adjudicated_outcome rows arrive later, when the owner gives a verdict. Explanations written afterwards live here, never in the decision.';
COMMENT ON COLUMN brain_decision_outcomes.decision_id IS 'The decision this is the outcome of.';
COMMENT ON COLUMN brain_decision_outcomes.kind IS 'action_result (what the action did) or adjudicated_outcome (the owner''s later verdict on the lead).';
COMMENT ON COLUMN brain_decision_outcomes.step_id IS 'The workflow step that carried out the action; it must not have started before the decision was recorded.';
COMMENT ON COLUMN brain_decision_outcomes.what_happened IS 'What actually happened, from stored records.';
COMMENT ON COLUMN brain_decision_outcomes.actual_seconds IS 'Measured duration of the action.';
COMMENT ON COLUMN brain_decision_outcomes.actual_cost_usd IS 'Measured paid cost of the action (0 for local deterministic engines).';
COMMENT ON COLUMN brain_decision_outcomes.evidence IS 'References to the evidence produced: [{kind, id}] (leads, evaluations, blobs).';
COMMENT ON COLUMN brain_decision_outcomes.prediction_correct IS 'Whether the decision''s prediction held; null when there was no prediction or it cannot be assessed yet.';
COMMENT ON COLUMN brain_decision_outcomes.advanced_investigation IS 'Whether the action moved the investigation forward, by the rule named in what_happened; null when not assessable.';
COMMENT ON COLUMN brain_decision_outcomes.adjudicated_label IS 'adjudicated_outcome only: the owner verdict (confirmed, false_positive, ...).';
COMMENT ON COLUMN brain_decision_outcomes.explanation IS 'An explanation written AFTER the action. Kept apart from the prediction so the two are never confused.';
COMMENT ON COLUMN brain_decision_outcomes.created_at IS 'When the outcome was stored.';

COMMIT;
