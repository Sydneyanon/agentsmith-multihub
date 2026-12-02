-- 0035: OWNER SIGNATURES of research approvals (activation gate 1 of 0034; docs/approvals-0034-activation-gates.md). Requires 0034.
-- Rollback: db/rollbacks/0035_research_approval_signatures.rollback.sql (run it BEFORE 0034's rollback).
--
-- One append-only table. Each row is the owner's Ed25519 signature over the canonical approval statement of ONE exact-commit approval
-- (apps/api/src/approvals/signed.ts defines the statement; the owner signs offline with apps/api/src/approvals/sign-main.ts). The API
-- that inserts a row cannot forge one: it never holds the private key, and the credential-less remote worker verifies the signature
-- against the public key in its own configuration, rebuilding the statement from the run it claimed (worker-remote.ts). The guards
-- below are defence in depth for an honest API (a row must describe its decision; rows are never changed; only an approver writes),
-- not the security claim: the owner role can disable them.
CREATE TABLE research_approval_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id uuid NOT NULL REFERENCES research_target_decisions(id),
  -- the canonical statement text exactly as signed (UTF-8 bytes of this text), the signature and the raw public key, standard base64
  statement text NOT NULL CHECK (length(statement) BETWEEN 10 AND 2000),
  signature text NOT NULL CHECK (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  public_key text NOT NULL CHECK (public_key ~ '^[A-Za-z0-9+/]{43}=$'),
  submitted_by text NOT NULL CHECK (length(submitted_by) BETWEEN 1 AND 200),
  submitted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX research_approval_signatures_decision ON research_approval_signatures (decision_id, submitted_at DESC);

-- A signature row names an APPROVED, EXACT-COMMIT decision, and its statement describes that decision (id, repository, commit).
CREATE FUNCTION research_approval_signatures_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE d record; s jsonb;
BEGIN
  SELECT * INTO d FROM public.research_target_decisions WHERE id = NEW.decision_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'research approval refused (approval_not_found)' USING ERRCODE = 'check_violation'; END IF;
  IF d.decision <> 'approved' OR d.commit_binding <> 'exact_commit' THEN
    RAISE EXCEPTION 'research approval refused (signature_not_applicable): only an exact-commit approval can be signed' USING ERRCODE = 'check_violation';
  END IF;
  BEGIN s := NEW.statement::jsonb; EXCEPTION WHEN others THEN RAISE EXCEPTION 'research approval refused (statement_invalid): the statement is not JSON' USING ERRCODE = 'check_violation'; END;
  IF jsonb_typeof(s) <> 'object' OR s->>'purpose' IS DISTINCT FROM 'agentsmith-research-approval/v1' OR (s->>'decision_id') IS DISTINCT FROM d.id::text
     OR (s->>'repository') IS DISTINCT FROM lower(d.repository) OR (s->>'commit') IS DISTINCT FROM d.ref THEN
    RAISE EXCEPTION 'research approval refused (statement_mismatch): the signed statement does not describe decision %', d.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER research_approval_signatures_before_insert BEFORE INSERT ON research_approval_signatures FOR EACH ROW EXECUTE FUNCTION research_approval_signatures_guard();
CREATE TRIGGER research_approval_signatures_immutable BEFORE UPDATE OR DELETE ON research_approval_signatures FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();
CREATE TRIGGER research_approval_signatures_approver BEFORE INSERT ON research_approval_signatures FOR EACH ROW EXECUTE FUNCTION research_require_approver();
CREATE TRIGGER research_approval_signatures_no_truncate BEFORE TRUNCATE ON research_approval_signatures FOR EACH STATEMENT EXECUTE FUNCTION research_require_approver();
