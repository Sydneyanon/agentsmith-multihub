import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../integration/harness.js";
import { APEX_LOCAL_DEV_TARGET_ENV, APEX_SHADOW_LOCAL_DEV_TARGET as L, APEX_SHADOW_TARGET as USX, ApexShadowRefused, apexShadowEligibility, apexShadowTargetFor, assertApexShadowRequestAllowed, localDevApexScope, localDevApexTargetEnabled } from "./shadow-target.js";

const ON = { NODE_ENV: "test", [APEX_LOCAL_DEV_TARGET_ENV]: L.id };
const PROD_FLAG = { NODE_ENV: "production", [APEX_LOCAL_DEV_TARGET_ENV]: L.id };
const approval = { approved_by: "owner", approved_commit: L.commit, approved_at: "2026-11-28T00:00:00Z", basis: "test" };
const run = (over: Record<string, unknown> = {}) => ({ repository: L.repository, ref: L.commit, approval, scope: localDevApexScope(), ...over });
const code = (e: ReturnType<typeof apexShadowEligibility>) => (e.ok ? "ok" : e.code);

describe("APEX shadow: the owner-approved LOCAL DEVELOPMENT target crytic/not-so-smart-contracts@020dbdb", () => {
  it("the scope is the defined set (the 25 own .sol files) and its hash is the hash of that list", () => {
    expect(L.inScopePaths).toHaveLength(25);
    expect([...L.inScopePaths].sort()).toEqual([...L.inScopePaths]);
    expect(createHash("sha256").update(L.inScopePaths.join("\n") + "\n").digest("hex")).toBe(L.evidenceSha256);
    expect(L.inScopePaths.every((p) => p.endsWith(".sol"))).toBe(true);
  });

  it("is honoured ONLY under the local-development condition (NODE_ENV=test AND the exact flag)", () => {
    expect(localDevApexTargetEnabled(ON)).toBe(true);
    expect(localDevApexTargetEnabled(PROD_FLAG)).toBe(false);
    expect(localDevApexTargetEnabled({ NODE_ENV: "test" })).toBe(false);
    expect(localDevApexTargetEnabled({ NODE_ENV: "test", [APEX_LOCAL_DEV_TARGET_ENV]: "1" })).toBe(false);
    expect(localDevApexTargetEnabled({ [APEX_LOCAL_DEV_TARGET_ENV]: L.id })).toBe(false);
    expect(code(apexShadowEligibility(run(), { commitSha: L.commit, sealed: true }, ON))).toBe("ok");
    expect(code(apexShadowEligibility(run(), null, PROD_FLAG))).toBe("not_the_approved_repository");
    expect(code(apexShadowEligibility(run(), null, {}))).toBe("not_the_approved_repository");
    const req = () => ({ structuralAnalysis: true, bountyScope: localDevApexScope(), approvedBy: "owner" });
    expect(() => assertApexShadowRequestAllowed({ repository: L.repository, ref: L.commit }, req(), PROD_FLAG)).toThrow(ApexShadowRefused);
    expect(() => assertApexShadowRequestAllowed({ repository: L.repository, ref: L.commit }, req(), {})).toThrow(ApexShadowRefused);
    expect(() => assertApexShadowRequestAllowed({ repository: L.repository, ref: L.commit }, req(), ON)).not.toThrow();
  });

  it("any other commit, repository, scope or snapshot is still refused, even with the flag; USX is unchanged", () => {
    expect(code(apexShadowEligibility(run({ ref: "1".repeat(40) }), null, ON))).toBe("not_the_approved_commit");
    expect(code(apexShadowEligibility(run({ repository: "crytic/building-secure-contracts" }), null, ON))).toBe("not_the_approved_repository");
    expect(code(apexShadowEligibility(run({ approval: { ...approval, approved_commit: USX.commit } }), null, ON))).toBe("approval_commit_mismatch");
    expect(code(apexShadowEligibility(run({ scope: { ...localDevApexScope(), in_scope_paths: ["README.md"] } }), null, ON))).toBe("scope_paths_differ");
    expect(code(apexShadowEligibility(run({ scope: { ...localDevApexScope(), programme: "sherlock:273" } }), null, ON))).toBe("not_the_approved_programme");
    expect(code(apexShadowEligibility(run(), { commitSha: "2".repeat(40), sealed: true }, ON))).toBe("snapshot_commit_differs");
    expect(apexShadowTargetFor(USX.repository, {})).toBe(USX);
    expect(apexShadowTargetFor(L.repository, {})).toBeNull();
    expect(code(apexShadowEligibility({ repository: USX.repository, ref: USX.commit, approval: { ...approval, approved_commit: USX.commit }, scope: localDevApexScope() }, null, ON))).toBe("not_the_approved_programme");
  });

  it("no fly*.toml, Dockerfile or deploy/ file sets the local-development flag", () => {
    const top = readdirSync(REPO_ROOT).filter((f) => /^fly.*\.toml$|^Dockerfile/.test(f)).map((f) => join(REPO_ROOT, f));
    const deploy = readdirSync(join(REPO_ROOT, "deploy"), { recursive: true }).map((f) => join(REPO_ROOT, "deploy", String(f))).filter((f) => statSync(f).isFile());
    expect(top.length).toBeGreaterThanOrEqual(4);
    for (const f of [...top, ...deploy]) expect(readFileSync(f, "utf8"), f).not.toContain(APEX_LOCAL_DEV_TARGET_ENV);
  });
});
