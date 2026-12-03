import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inventoryRepository } from "../analysis/target-eligibility.js";
import { describe, expect, it } from "vitest";
import { evaluatePolicy, researchScore, type Candidate, type Control, type Pin } from "./policy.js";

const cand = (over: Partial<Candidate> = {}): Candidate => ({ programmeId: "p", project: "Vault", priority: 80, reward: 1_000_000, verification: "official_confirmed", status: "active",
  eligibility: { tier: "eligible", engineSuitable: true }, repository: "acme/vault", mapping: { verification_status: "official_documentation", confidence: "high", repository_github_id: 42 },
  history: { analysedCommits: [], openLeads: 0, activeRun: false }, ...over });
const tree = (name: string): string[] => JSON.parse(readFileSync(join(__dirname, "..", "analysis", "fixtures", `tree-${name}.json`), "utf8")).paths;
const pin: Pin = { ok: true, commit: "a".repeat(40), repositoryId: 42, archived: false, fork: false, notes: [], inventory: inventoryRepository(["contracts/Vault.sol", "test/Vault.t.sol", "audits/2024.pdf"]) };
const on: Control = { enabled: true, dailyCap: 5, startedLast24h: 0 };

describe("research score (bug likelihood heuristic)", () => {
  it("weighs priority, reward, novelty and open leads, and explains each part", () => {
    const s = researchScore(cand(), pin.commit);
    expect(s.components).toEqual({ priority: 32, reward: 13.3, novelty: 25, open_leads: 0 });
    expect(s.score).toBe(70.3); expect(s.explanation).toHaveLength(4);
  });
  it("new code since the last analysis scores below never-analysed, and the same commit scores no novelty", () => {
    expect(researchScore(cand({ history: { analysedCommits: ["b".repeat(40)], openLeads: 0, activeRun: false } }), pin.commit).components.novelty).toBe(15);
    expect(researchScore(cand({ history: { analysedCommits: [pin.commit], openLeads: 0, activeRun: false } }), pin.commit).components.novelty).toBe(0);
  });
  it("open leads raise it (capped), a missing reward or priority adds nothing, and it is bounded", () => {
    expect(researchScore(cand({ history: { analysedCommits: [], openLeads: 9, activeRun: false } }), null).components.open_leads).toBe(15);
    expect(researchScore(cand({ priority: null, reward: null }), null).components).toMatchObject({ priority: 0, reward: 0 });
    expect(researchScore(cand({ priority: 500, reward: 1e12 }), null).score).toBeLessThanOrEqual(100);
  });
});

describe("autopilot policy (the automated sanity check)", () => {
  it("passes an official, eligible, verified, pinned, new target with passive stages", () => {
    const v = evaluatePolicy(cand(), pin, on);
    expect(v.pass).toBe(true); expect(v.rules.map((r) => r.rule)).toEqual(["autopilot_enabled", "daily_cap", "official_programme", "eligible_smart_contract_scope",
      "repository_from_official_source", "not_reserved", "exact_commit_pinned", "deployable_contract_source", "not_already_analysed", "passive_stages_only"]);
  });
  const failed = (c: Candidate, p: Parameters<typeof evaluatePolicy>[1] = pin, ctl: Control = on) => evaluatePolicy(c, p, ctl).rules.filter((r) => !r.passed).map((r) => r.rule);
  it("fails, naming the rule, on each unsafe condition", () => {
    expect(failed(cand(), pin, { ...on, enabled: false })).toEqual(["autopilot_enabled"]);
    expect(failed(cand(), pin, { ...on, startedLast24h: 5 })).toEqual(["daily_cap"]);
    expect(failed(cand({ verification: "community_reported" }))).toEqual(["official_programme"]);
    expect(failed(cand({ status: "paused" }))).toEqual(["official_programme"]);
    expect(failed(cand({ eligibility: { tier: "needs_verification", engineSuitable: true } }))).toEqual(["eligible_smart_contract_scope"]);
    expect(failed(cand({ mapping: null }))).toEqual(["repository_from_official_source"]);
    expect(failed(cand({ mapping: { verification_status: "rejected", confidence: "low", repository_github_id: 42 } }))).toEqual(["repository_from_official_source"]);
    expect(failed(cand({ repository: "scroll-tech/usx-contracts" }))).toEqual(["not_reserved"]);
    expect(failed(cand(), { ok: false, code: "repository_id_mismatch", message: "x" })).toEqual(["exact_commit_pinned", "deployable_contract_source"]);
    expect(failed(cand(), { ...pin, archived: true })).toEqual(["exact_commit_pinned"]);
    expect(failed(cand(), null)).toEqual(["exact_commit_pinned", "deployable_contract_source"]);
    expect(failed(cand({ history: { analysedCommits: [pin.commit], openLeads: 0, activeRun: false } }))).toEqual(["not_already_analysed"]);
    expect(failed(cand({ history: { analysedCommits: [], openLeads: 0, activeRun: true } }))).toEqual(["not_already_analysed"]);
  });
  it("refuses the two audit-report mappings of 2026-12-03 by their file lists, before any approval or run slot", () => {
    for (const [name, kind] of [["1inch_1inch-audits", "audit-report repository"], ["flyingtulipdotcom_security", "no supported contract source"]] as const) {
      const v = evaluatePolicy(cand(), { ...pin, inventory: inventoryRepository(tree(name)) }, on);
      expect(v.pass).toBe(false);
      expect(v.rules.filter((r) => !r.passed).map((r) => r.rule)).toEqual(["deployable_contract_source"]);
      expect(v.rules.find((r) => r.rule === "deployable_contract_source")!.detail).toContain(kind);
    }
    expect(evaluatePolicy(cand(), { ...pin, inventory: inventoryRepository(tree("cap-labs-dev_cap-contracts")) }, on).pass).toBe(true);
    expect(failed(cand(), { ...pin, inventory: null })).toEqual(["deployable_contract_source"]);
    expect(failed(cand(), { ...pin, inventory: inventoryRepository(["test/A.t.sol", "script/D.s.sol"]) })).toEqual(["deployable_contract_source"]);
    expect(failed(cand(), { ...pin, inventory: { ...inventoryRepository([]), truncated: true } })).toEqual([]);
  });
  it("records every rule even when several fail", () => {
    const v = evaluatePolicy(cand({ verification: "unverified", mapping: null }), null, { ...on, enabled: false });
    expect(v.pass).toBe(false); expect(v.rules).toHaveLength(10);
    expect(v.rules.filter((r) => !r.passed).map((r) => r.rule)).toEqual(["autopilot_enabled", "official_programme", "repository_from_official_source", "exact_commit_pinned", "deployable_contract_source"]);
  });
});
