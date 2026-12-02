-- DRAFT (not a migration; never applied by the migration runner). See README.md in this directory.
-- C2: a database index of the shared lead identity, for KEY SCHEME 2. The lead key is ALREADY derived in code and stored, with its
-- anchor and facts, in the producing steps' outputs (workflow_steps.output->'lead_keys'); the identity decisions are stored in the
-- dossier step's output. Nothing in the application needs this table to work or to be correct. It adds what the JSON cannot give:
-- an indexed cross-run lookup, one key per hypothesis enforced by the database, and append-only protection of the link.
-- Requires 0007 (hypotheses, research_reject_mutation). Slot shared with the proposed R4 `hypothesis_contributions`: adopt ONE of them.
--
-- Scheme-1 keys (file-based) are NOT accepted here: old records stay where they are (the step outputs) and stay labelled legacy.

CREATE TABLE hypothesis_leads (
  hypothesis_id uuid PRIMARY KEY,
  workflow_run_id uuid NOT NULL,
  -- sha256 of ["agentsmith-lead-key/2", repository, class, contract_scope, contract, function, mechanism_status, [mechanism tokens, sorted]]
  -- (apps/api/src/analysis/solidity/lead-identity.ts: leadKey)
  lead_key text NOT NULL CHECK (lead_key ~ '^[a-f0-9]{64}$'),
  key_schema text NOT NULL CHECK (key_schema = 'agentsmith-lead-key/2'),
  repository text NOT NULL CHECK (repository = lower(repository) AND repository ~ '^[a-z0-9_.-]{1,100}/[a-z0-9_.-]{1,100}$'),
  vulnerability_class text NOT NULL CHECK (length(vulnerability_class) BETWEEN 1 AND 100),
  contract text NOT NULL CHECK (length(contract) <= 200),
  -- '' unless the contract name is declared in more than one file of the snapshot; then the declaring file (part of the identity)
  contract_scope text NOT NULL CHECK (length(contract_scope) <= 1024),
  function_name text NOT NULL CHECK (length(function_name) <= 200),
  mechanism_status text NOT NULL CHECK (mechanism_status IN ('resolved', 'unresolved')),
  -- the mechanism tokens, sorted; empty exactly when the mechanism is unresolved
  mechanism text[] NOT NULL CHECK (cardinality(mechanism) <= 400 AND (mechanism_status = 'unresolved') = (cardinality(mechanism) = 0)),
  -- RECORDED beside the key, never part of it: where the producer pointed, what it named, what the anchor was resolved against
  pointer_file text NOT NULL CHECK (length(pointer_file) BETWEEN 1 AND 1024),
  pointer_line integer NOT NULL CHECK (pointer_line >= 0),
  written text[] NOT NULL DEFAULT '{}' CHECK (cardinality(written) <= 50),
  unresolved_reason text CHECK (unresolved_reason IS NULL OR length(unresolved_reason) <= 2000),
  resolved_against_model_sha256 text CHECK (resolved_against_model_sha256 IS NULL OR resolved_against_model_sha256 ~ '^[a-f0-9]{64}$'),
  recorded_by_step_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((mechanism_status = 'unresolved') = (unresolved_reason IS NOT NULL)),
  FOREIGN KEY (hypothesis_id, workflow_run_id) REFERENCES hypotheses (id, workflow_run_id),
  FOREIGN KEY (recorded_by_step_id, workflow_run_id) REFERENCES workflow_steps (id, workflow_run_id)
);
CREATE INDEX hypothesis_leads_key_idx ON hypothesis_leads (lead_key, created_at);
CREATE INDEX hypothesis_leads_repository_idx ON hypothesis_leads (repository, lead_key);
-- "what else is in this function": the lookup the relationship rules (related, uncertain) need across runs
CREATE INDEX hypothesis_leads_locus_idx ON hypothesis_leads (repository, contract, function_name, vulnerability_class);

-- append-only, like every other research record
CREATE TRIGGER hypothesis_leads_immutable BEFORE UPDATE OR DELETE ON hypothesis_leads
  FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();

-- the key must be the key of the recorded anchor (the same derivation as the application's canonical JSON array)
CREATE FUNCTION hypothesis_leads_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  tokens text;
  expected text;
BEGIN
  -- the application's canonical JSON has no space after a comma (jsonb's own text output has one), so the arrays are assembled here
  -- element by element, the tokens in byte order. If the two derivations ever differ (e.g. a token outside the Basic Multilingual
  -- Plane, which JavaScript orders by UTF-16 code unit), the insert is REFUSED rather than guessed.
  SELECT coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t COLLATE "C"), '') INTO tokens FROM unnest(NEW.mechanism) AS t;
  expected := encode(sha256(convert_to(
    '[' || to_jsonb(NEW.key_schema)::text || ',' || to_jsonb(NEW.repository)::text || ',' || to_jsonb(NEW.vulnerability_class)::text || ','
        || to_jsonb(NEW.contract_scope)::text || ',' || to_jsonb(NEW.contract)::text || ',' || to_jsonb(NEW.function_name)::text || ','
        || to_jsonb(NEW.mechanism_status)::text || ',[' || tokens || ']]', 'UTF8')), 'hex');
  IF expected <> NEW.lead_key THEN RAISE EXCEPTION 'lead key % is not the key of its anchor', NEW.lead_key USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER hypothesis_leads_before_insert BEFORE INSERT ON hypothesis_leads FOR EACH ROW EXECUTE FUNCTION hypothesis_leads_guard();

-- Leads that share a key in one snapshot, with the generators that reported them. This is the CANDIDATE grouping only: the application
-- still decides (resolveIdentities) whether they are one investigation: a lead with an unresolved mechanism is never merged, and leads
-- that name disjoint affected state are split. The view must not be read as "these are the same issue".
CREATE VIEW lead_key_groups AS
SELECT l.lead_key, h.snapshot_id, l.repository, l.vulnerability_class, l.contract, l.contract_scope, l.function_name, l.mechanism_status, l.mechanism,
       count(*) AS hypotheses,
       count(DISTINCT h.generator_id) AS generators,
       array_agg(DISTINCT h.generator_id ORDER BY h.generator_id) AS generator_ids,
       min(l.created_at) AS first_recorded_at
  FROM hypothesis_leads l JOIN hypotheses h ON h.id = l.hypothesis_id
 GROUP BY l.lead_key, h.snapshot_id, l.repository, l.vulnerability_class, l.contract, l.contract_scope, l.function_name, l.mechanism_status, l.mechanism;
