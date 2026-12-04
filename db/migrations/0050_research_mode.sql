-- 0050: the owner's research mode, enforced by the database at every execution boundary (collection-only by default).
--
-- Owner rule (2026-12-04): "bounty collection only; no target scanning". Before this migration that rule held only because the autopilot
-- switch was off, the worker machines were not created and the 0034 approval gate was installed: an authenticated
-- POST /v1/autopilot/control could turn the autopilot on, and the autopilot executed analysis steps without the worker's
-- STRUCTURAL_ANALYSIS_ENABLED switch.
--
-- This migration makes the rule a property of the database:
-- - research_mode: one row; 'collection_only' (the default and the inserted value) or 'research_enabled'. Every change is appended to
--   research_mode_changes. The runtime role may only READ it (db/runtime-grants.json); only the owner (migration role) can change it,
--   and a trigger refuses any other role even where table grants cannot be restricted (a Fly `writer` user may write every table).
-- - research_execution_allowed(): true only when the row says 'research_enabled'; no row means false (fails closed).
-- - triggers refuse, while research is not allowed:
--     creating a repository_research run (every run that reads a target repository: research, engine loop, attended, reproduction);
--     starting or re-starting (claim, retry, lease re-claim) any step of a repository_research run;
--     turning the autopilot on.
--   Collection work (source_monitoring, link_or_idea_intake runs, bounty collection outside the queue) is not affected.
-- Application code checks the same row first (apps/api/src/approvals/research-mode.ts) for clear errors, and treats a missing table or an
-- unreadable row as collection-only.
BEGIN;

CREATE TABLE research_mode (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  mode text NOT NULL CHECK (mode IN ('collection_only', 'research_enabled')),
  changed_by text NOT NULL CHECK (length(changed_by) BETWEEN 1 AND 200),
  changed_at timestamptz NOT NULL DEFAULT now(),
  note text NOT NULL CHECK (length(note) BETWEEN 1 AND 500)
);
COMMENT ON TABLE research_mode IS 'The owner''s research mode (one row). collection_only (default): no repository_research run may be created or started and the autopilot cannot be enabled. Changed only by the owner role; every change is in research_mode_changes.';
COMMENT ON COLUMN research_mode.mode IS 'collection_only | research_enabled';
COMMENT ON COLUMN research_mode.changed_by IS 'who changed the mode (the owner), free text';
COMMENT ON COLUMN research_mode.note IS 'why the mode was changed';

CREATE TABLE research_mode_changes (
  id bigserial PRIMARY KEY,
  mode text NOT NULL, changed_by text NOT NULL, changed_at timestamptz NOT NULL, note text NOT NULL,
  db_user text NOT NULL DEFAULT current_user
);
COMMENT ON TABLE research_mode_changes IS 'Append-only history of research_mode (written by trigger; never updated or deleted).';

CREATE FUNCTION research_mode_log() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  INSERT INTO public.research_mode_changes (mode, changed_by, changed_at, note) VALUES (NEW.mode, NEW.changed_by, NEW.changed_at, NEW.note);
  RETURN NEW;
END $$;
CREATE FUNCTION research_mode_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'research mode refused (immutable): % on % is not allowed', TG_OP, TG_TABLE_NAME USING ERRCODE = 'check_violation';
END $$;
-- Only the owner (the role owning research_mode, and its members) may set the mode or append to its history. A Fly `writer` worker can
-- write every table (pg_write_all_data) but is not the owner: it can neither enable research nor forge a history row. Runs as the invoker
-- (current_user is the role that wrote), like 0034's research_require_owner.
CREATE FUNCTION research_mode_require_owner() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT pg_has_role(current_user, (SELECT c.relowner FROM pg_class c WHERE c.oid = 'public.research_mode'::regclass), 'MEMBER') THEN
    RAISE EXCEPTION 'research mode refused (not_the_owner): role % may not % %', current_user, lower(TG_OP), TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER research_mode_owner_only BEFORE INSERT OR UPDATE ON research_mode FOR EACH ROW EXECUTE FUNCTION research_mode_require_owner();
CREATE TRIGGER research_mode_changes_owner_only BEFORE INSERT ON research_mode_changes FOR EACH ROW EXECUTE FUNCTION research_mode_require_owner();
CREATE TRIGGER research_mode_logged AFTER INSERT OR UPDATE ON research_mode FOR EACH ROW EXECUTE FUNCTION research_mode_log();
CREATE TRIGGER research_mode_no_delete BEFORE DELETE ON research_mode FOR EACH ROW EXECUTE FUNCTION research_mode_immutable();
CREATE TRIGGER research_mode_no_truncate BEFORE TRUNCATE ON research_mode FOR EACH STATEMENT EXECUTE FUNCTION research_mode_immutable();
CREATE TRIGGER research_mode_changes_immutable BEFORE UPDATE OR DELETE ON research_mode_changes FOR EACH ROW EXECUTE FUNCTION research_mode_immutable();
CREATE TRIGGER research_mode_changes_no_truncate BEFORE TRUNCATE ON research_mode_changes FOR EACH STATEMENT EXECUTE FUNCTION research_mode_immutable();

-- fails closed: no row (or any other value) is "not allowed"
CREATE FUNCTION research_execution_allowed() RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT COALESCE((SELECT mode = 'research_enabled' FROM public.research_mode WHERE singleton), false)
$$;
COMMENT ON FUNCTION research_execution_allowed() IS 'true only when research_mode says research_enabled; false with no row';

-- The three guards are SECURITY DEFINER (owned by the migration role, search_path pinned with pg_temp last): they must work whatever role
-- fires them (the runtime role, a Fly `writer` worker, a role whose EXECUTE on research_execution_allowed() was revoked), and they only
-- read the mode and refuse; they write nothing and return the row unchanged, so running as the owner grants nothing.
-- a repository_research run cannot be created
CREATE FUNCTION research_mode_guard_run() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.workflow_type = 'repository_research' AND NOT public.research_execution_allowed() THEN
    RAISE EXCEPTION 'research mode refused (research_collection_only): a repository_research run cannot be created while the research mode is collection_only' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER workflow_runs_research_mode BEFORE INSERT OR UPDATE OF workflow_type ON workflow_runs FOR EACH ROW EXECUTE FUNCTION research_mode_guard_run();

-- no step of a repository_research run can start: a claim, a retry and a lease re-claim all set status 'running' with a new attempt
CREATE FUNCTION research_mode_guard_step() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  -- nested so that the run and the mode are read only for a step that is starting
  IF NEW.status = 'running' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'running' OR NEW.attempt IS DISTINCT FROM OLD.attempt OR NEW.lease_owner IS DISTINCT FROM OLD.lease_owner) THEN
    IF EXISTS (SELECT 1 FROM public.workflow_runs r WHERE r.id = NEW.workflow_run_id AND r.workflow_type = 'repository_research') AND NOT public.research_execution_allowed() THEN
      RAISE EXCEPTION 'research mode refused (research_collection_only): a step of a repository_research run cannot start while the research mode is collection_only' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER workflow_steps_research_mode BEFORE INSERT OR UPDATE ON workflow_steps FOR EACH ROW EXECUTE FUNCTION research_mode_guard_step();

-- the autopilot cannot be turned on
CREATE FUNCTION research_mode_guard_autopilot() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.enabled AND NOT public.research_execution_allowed() THEN
    RAISE EXCEPTION 'research mode refused (research_collection_only): the autopilot cannot be enabled while the research mode is collection_only' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DO $$ BEGIN
  IF to_regclass('public.autopilot_control') IS NOT NULL THEN
    EXECUTE 'CREATE TRIGGER autopilot_control_research_mode BEFORE INSERT OR UPDATE ON autopilot_control FOR EACH ROW EXECUTE FUNCTION research_mode_guard_autopilot()';
    -- an autopilot already on is switched off: collection-only now holds
    EXECUTE $q$UPDATE autopilot_control SET enabled = false, changed_by = 'migration 0050', changed_at = now(), note = 'research mode collection_only: autopilot switched off' WHERE enabled$q$;
  END IF;
END $$;

INSERT INTO research_mode (mode, changed_by, note) VALUES ('collection_only', 'migration 0050', 'owner rule 2026-12-04: bounty collection only, no target scanning');

COMMIT;
