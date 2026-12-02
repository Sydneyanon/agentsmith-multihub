-- DRAFT 0026 (USX slice S1 / full-plan M5 storage): deployment-recipe storage, connected to a compile profile. A recipe records how the
-- protocol is deployed (actors, roles, deploy steps, ...); it is stored content-addressed and immutable and is bound to the compile
-- profile it builds under (FK). DERIVATION of recipes is a later milestone (S2); this is storage only. DEV-ONLY. Needs 0007 + 0025.
BEGIN;
CREATE TABLE research_deployment_recipes (
  recipe_sha256 text PRIMARY KEY CHECK (recipe_sha256 ~ '^[a-f0-9]{64}$'),
  canonical text NOT NULL,
  profile_sha256 text NOT NULL REFERENCES research_compile_profiles(profile_sha256),  -- the connection to the compile profile
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (encode(sha256(convert_to(canonical, 'UTF8')), 'hex') = recipe_sha256),        -- self-verifying
  CHECK ((canonical::jsonb ->> 'profile_sha256') = profile_sha256)                     -- the column agrees with the hashed body
);
CREATE INDEX research_deployment_recipes_profile ON research_deployment_recipes(profile_sha256);
CREATE TRIGGER research_deployment_recipes_immutable BEFORE UPDATE OR DELETE ON research_deployment_recipes
  FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();

CREATE FUNCTION research_read_deployment_recipe(p_recipe_sha256 text) RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE c text;
BEGIN
  SELECT canonical INTO c FROM research_deployment_recipes WHERE recipe_sha256 = p_recipe_sha256;
  IF NOT FOUND THEN RAISE EXCEPTION 'deployment recipe % not found', p_recipe_sha256 USING ERRCODE = 'no_data_found'; END IF;
  IF encode(sha256(convert_to(c, 'UTF8')), 'hex') <> p_recipe_sha256 THEN
    RAISE EXCEPTION 'deployment recipe %: canonical hash mismatch (tampered)', p_recipe_sha256 USING ERRCODE = 'check_violation'; END IF;
  RETURN c;
END; $$;
COMMIT;
