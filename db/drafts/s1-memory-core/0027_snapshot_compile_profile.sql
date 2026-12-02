-- DRAFT 0027 (USX slice M3, increment A): link a repo snapshot to the compile profile derived for it. One profile per snapshot
-- (the snapshot is immutable, so its foundry.toml + dependency manifest determine one profile). DEV-ONLY. Needs 0007 + 0025.
BEGIN;
CREATE TABLE research_snapshot_compile_profiles (
  snapshot_id uuid PRIMARY KEY REFERENCES repo_snapshots(id),
  profile_sha256 text NOT NULL REFERENCES research_compile_profiles(profile_sha256),
  derived_by text NOT NULL CHECK (length(derived_by) BETWEEN 1 AND 200),
  derived_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX research_snapshot_compile_profiles_profile ON research_snapshot_compile_profiles(profile_sha256);
CREATE TRIGGER research_snapshot_compile_profiles_immutable BEFORE UPDATE OR DELETE ON research_snapshot_compile_profiles
  FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();
COMMIT;
