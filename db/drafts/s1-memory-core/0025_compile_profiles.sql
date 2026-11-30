-- DRAFT 0025 (USX slice S1 / full-plan M3): compile-profile store. Records how a snapshot is compiled (solc, via-IR, optimizer, EVM
-- version, remappings incl. implicit ones like forge-std), content-addressed and immutable, so Slither, templates and forge compile
-- consistently. DEV-ONLY (disposable DBs). Needs 0007.
BEGIN;
CREATE TABLE research_compile_profiles (
  profile_sha256 text PRIMARY KEY CHECK (profile_sha256 ~ '^[a-f0-9]{64}$'),
  canonical text NOT NULL CHECK (encode(sha256(convert_to(canonical, 'UTF8')), 'hex') = profile_sha256),  -- self-verifying
  solc_version text NOT NULL CHECK (length(solc_version) BETWEEN 1 AND 50),
  via_ir boolean NOT NULL,
  optimizer_enabled boolean NOT NULL,
  optimizer_runs integer NOT NULL CHECK (optimizer_runs >= 0),
  evm_version text CHECK (evm_version IS NULL OR length(evm_version) BETWEEN 1 AND 50),
  remappings jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(remappings) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER research_compile_profiles_immutable BEFORE UPDATE OR DELETE ON research_compile_profiles
  FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();

-- Re-hashes on read (belt-and-braces; the CHECK already guarantees integrity).
CREATE FUNCTION research_read_compile_profile(p_profile_sha256 text) RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE c text;
BEGIN
  SELECT canonical INTO c FROM research_compile_profiles WHERE profile_sha256 = p_profile_sha256;
  IF NOT FOUND THEN RAISE EXCEPTION 'compile profile % not found', p_profile_sha256 USING ERRCODE = 'no_data_found'; END IF;
  IF encode(sha256(convert_to(c, 'UTF8')), 'hex') <> p_profile_sha256 THEN
    RAISE EXCEPTION 'compile profile %: canonical hash mismatch (tampered)', p_profile_sha256 USING ERRCODE = 'check_violation'; END IF;
  RETURN c;
END; $$;
COMMIT;
