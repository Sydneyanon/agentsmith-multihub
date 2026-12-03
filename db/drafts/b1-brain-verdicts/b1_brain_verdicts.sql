-- DRAFT (not a migration; never applied by the runner). AgentSmith Brain: the owner's full verdict vocabulary and the experience
-- records written from it. Needs 0007 (hypotheses, hypothesis_reviews, research_reject_mutation). Rollback: b1_brain_verdicts.rollback.sql.
BEGIN;

CREATE TABLE lead_verdicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hypothesis_id uuid NOT NULL REFERENCES hypotheses(id),
  verdict text NOT NULL CHECK (verdict IN ('confirmed','false_positive','insufficient_evidence','unresolved','out_of_scope','valid_wrong_severity','duplicate')),
  review_id uuid REFERENCES hypothesis_reviews(id),
  severity_reported text CHECK (severity_reported IS NULL OR severity_reported IN ('critical','high','medium','low','informational')),
  severity_judged text CHECK (severity_judged IS NULL OR severity_judged IN ('critical','high','medium','low','informational')),
  duplicate_of_hypothesis uuid REFERENCES hypotheses(id),
  duplicate_of_reference text CHECK (duplicate_of_reference IS NULL OR length(duplicate_of_reference) BETWEEN 3 AND 500),
  scope_basis text CHECK (scope_basis IS NULL OR length(scope_basis) BETWEEN 3 AND 2000),
  reasoning text NOT NULL CHECK (length(reasoning) BETWEEN 10 AND 4000),
  adjudicator text NOT NULL CHECK (length(adjudicator) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (verdict <> 'valid_wrong_severity' OR severity_judged IS NOT NULL),
  CHECK (verdict = 'valid_wrong_severity' OR (severity_reported IS NULL AND severity_judged IS NULL)),
  CHECK (verdict <> 'duplicate' OR ((duplicate_of_hypothesis IS NULL) <> (duplicate_of_reference IS NULL))),
  CHECK (verdict = 'duplicate' OR (duplicate_of_hypothesis IS NULL AND duplicate_of_reference IS NULL)),
  CHECK (duplicate_of_hypothesis IS NULL OR duplicate_of_hypothesis <> hypothesis_id),
  CHECK (verdict <> 'out_of_scope' OR scope_basis IS NOT NULL),
  CHECK (verdict = 'out_of_scope' OR scope_basis IS NULL)
);
CREATE INDEX lead_verdicts_by_lead ON lead_verdicts (hypothesis_id, created_at);
CREATE TRIGGER lead_verdicts_append_only BEFORE UPDATE OR DELETE ON lead_verdicts FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();
COMMENT ON TABLE lead_verdicts IS 'Append-only: one row per verdict the owner gave on a lead, in the full vocabulary. A changed mind is a new row. Never written by an engine.';
COMMENT ON COLUMN lead_verdicts.verdict IS 'confirmed, false_positive, insufficient_evidence, unresolved, out_of_scope, valid_wrong_severity, duplicate.';
COMMENT ON COLUMN lead_verdicts.review_id IS 'The hypothesis_reviews row written with this verdict (confirmed, false_positive, insufficient_evidence, unresolved, valid_wrong_severity); null where the lead was withdrawn instead (out_of_scope, duplicate).';
COMMENT ON COLUMN lead_verdicts.severity_reported IS 'valid_wrong_severity only: the severity the lead or draft report claimed, if any.';
COMMENT ON COLUMN lead_verdicts.severity_judged IS 'valid_wrong_severity only: the severity the owner judged correct.';
COMMENT ON COLUMN lead_verdicts.duplicate_of_hypothesis IS 'duplicate only: the earlier lead this one repeats (exactly one of this and duplicate_of_reference).';
COMMENT ON COLUMN lead_verdicts.duplicate_of_reference IS 'duplicate only: an external reference (a published report or issue) this lead repeats.';
COMMENT ON COLUMN lead_verdicts.scope_basis IS 'out_of_scope only: the scope rule or page that excludes it.';
COMMENT ON COLUMN lead_verdicts.reasoning IS 'The owner''s written reasoning.';
COMMENT ON COLUMN lead_verdicts.adjudicator IS 'Who gave the verdict (the owner).';

CREATE TABLE experience_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_run_id uuid NOT NULL REFERENCES workflow_runs(id),
  hypothesis_id uuid NOT NULL REFERENCES hypotheses(id),
  verdict_id uuid NOT NULL REFERENCES lead_verdicts(id),
  label text NOT NULL CHECK (label IN ('true_positive','false_positive','unresolved','out_of_scope','duplicate','severity_disagreement')),
  reproduction text NOT NULL CHECK (reproduction IN ('reproduced','failed_reproduction','not_attempted')),
  lead_class text NOT NULL CHECK (length(lead_class) BETWEEN 1 AND 200),
  contributions jsonb NOT NULL CHECK (jsonb_typeof(contributions) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (verdict_id)
);
CREATE INDEX experience_records_by_run ON experience_records (workflow_run_id);
CREATE INDEX experience_records_by_lead ON experience_records (hypothesis_id, created_at);
CREATE TRIGGER experience_records_append_only BEFORE UPDATE OR DELETE ON experience_records FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();
COMMENT ON TABLE experience_records IS 'Append-only: what one adjudicated lead taught, written with the owner''s verdict and linked to its investigation. A stored record, not a learned model: nothing reads it to change behaviour until a policy says so.';
COMMENT ON COLUMN experience_records.workflow_run_id IS 'The investigation id: the run that produced the lead.';
COMMENT ON COLUMN experience_records.verdict_id IS 'The owner verdict this record was written from. Only adjudicated outcomes become experience.';
COMMENT ON COLUMN experience_records.label IS 'The outcome label from the owner verdict. Misses and abstentions are not here: they have no lead to attach to.';
COMMENT ON COLUMN experience_records.reproduction IS 'The latest Foundry reproduction outcome for the lead when the verdict was given: reproduced, failed_reproduction or not_attempted.';
COMMENT ON COLUMN experience_records.lead_class IS 'The lead''s vulnerability class (hypotheses.family) at the time.';
COMMENT ON COLUMN experience_records.contributions IS 'What each participant recorded on this lead before the verdict: [{stage, engine, version, outcome}], copied from the lead, evaluation and review rows.';

COMMIT;
