import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Unit } from "./brain-cycle/brain.js";
import { appendRun, behaviourOf, candidatesFor, historyOf, latestOf, parseLedger, recordsFromUnits, retrieve, statusOf, wordsOf, type Case } from "./brain-cycle/stage4/memory.js";
import { proposalsFrom } from "./brain-cycle/stage4/learning.js";
import { planFor } from "./brain-cycle/stage4/plan.js";
import { review4 } from "./brain-cycle/stage4/sentinel4.js";
import { prereg4Check, PREREG4_FILE, PREREG4_SHA256, type Grade4 } from "./brain-cycle/stage4/experiments4.js";
import { copyFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const unit = (o: Partial<Unit> = {}): Unit => ({ key: "k", entry: "e1", version: "vulnerable", label_class: "unchecked-call", contract: "C", function: "f", raised: [], reproduction: [], analysis_families: [], reproduced: false, status: "lead", why: "w", ...o });
const raised = (engine: string) => ({ engine: engine as never, family: engine === "slither" ? "slither" : "parser", class: "unchecked-call", note: "n" });
const rep = (verdict: string) => ({ cls: "unchecked-call", verdict, code: "c", template: "T-UC-SEND@1", sources: [], origin: "o", evidence: verdict !== "abstained" });
const records = (units: Unit[], date = "2026-12-04") => recordsFromUnits({ units, entries: [], codeSha: () => "ab", runDate: date, cycleRecords: { "cells.json": "x" }, rules: ["r/1"] });

describe("4B memory statuses", () => {
  it("never sets confirmed; maps each unit status by the published rules", () => {
    expect(statusOf(unit({ status: "reproduced vulnerability", reproduction: [rep("supports")] })).status).toBe("reproduced");
    expect(statusOf(unit({ status: "false positive", raised: [raised("slither")] })).status).toBe("false_positive");
    expect(statusOf(unit({ status: "lead", raised: [raised("slither")], reproduction: [rep("weakens")] })).status).toBe("refuted");
    expect(statusOf(unit({ status: "unresolved result", reproduction: [rep("abstained")] })).status).toBe("abstained");
    expect(statusOf(unit({ status: "question", raised: [raised("weirdness")] })).status).toBe("inconclusive");
    expect(statusOf(unit({ status: "lead", raised: [raised("structural")] })).status).toBe("suspected");
    for (const s of ["lead", "question", "suspected vulnerability", "reproduced vulnerability", "false positive", "unresolved result"] as const)
      expect(statusOf(unit({ status: s })).status).not.toBe("confirmed");
  });
});

describe("4B ledger: append-only, versioned, tamper-evident", () => {
  it("adds a version only on change, keeps history, and never rewrites a line", () => {
    const a = appendRun("", records([unit({ status: "lead", raised: [raised("structural")] })]));
    expect(a).toMatchObject({ added: 1, changed: 0, unchanged: 0 });
    const t1 = `${a.lines.join("\n")}\n`;
    const same = appendRun(t1, records([unit({ status: "lead", raised: [raised("structural")] })], "2026-12-05"));
    expect(same).toMatchObject({ added: 0, unchanged: 1, lines: [] }); // only the provenance changed: not a new version
    const b = appendRun(t1, records([unit({ status: "reproduced vulnerability", reproduction: [rep("supports")] })]));
    expect(b).toMatchObject({ changed: 1 });
    const t2 = t1 + `${b.lines.join("\n")}\n`; expect(t2.startsWith(t1)).toBe(true);
    const p = parseLedger(t2); expect(p.problems).toEqual([]);
    const id = p.records[0]!.id; expect(historyOf(p.records, id).map((h) => [h.version, h.status])).toEqual([[1, "suspected"], [2, "reproduced"]]);
    expect(latestOf(p.records).get(id)!.version).toBe(2);
  });
  it("detects an edited line, a removed version, a forged confirmation and a forged id; appending onto a tampered ledger is refused", () => {
    const a = appendRun("", records([unit()])); const b = appendRun(`${a.lines.join("\n")}\n`, records([unit({ status: "question", raised: [raised("weirdness")] })]));
    const lines = [...a.lines, ...b.lines];
    const edited = lines.map((l, i) => (i === 0 ? l.replace('"status":"suspected"', '"status":"refuted"') : l)).join("\n");
    expect(parseLedger(edited).problems.map((x) => x.problem)).toContain("content hash does not match the content");
    expect(parseLedger(lines[1]!).problems.some((x) => /version 2 after 0/.test(x.problem))).toBe(true);
    const forged = JSON.parse(lines[0]!); forged.status = "confirmed";
    expect(parseLedger(JSON.stringify(forged)).problems.map((x) => x.problem)).toContain("confirmed without the owner's confirmation");
    const moved = JSON.parse(lines[0]!); moved.id = "mem:000000000000000000000000";
    expect(parseLedger(JSON.stringify(moved)).problems.map((x) => x.problem)).toContain("id does not match the location");
    expect(appendRun(edited, records([unit()])).problems.length).toBeGreaterThan(0);
  });
});

const SRC_A = `pragma solidity ^0.4.24;
contract Alpha { address owner; mapping(address=>uint) bal;
  function put() public payable { bal[msg.sender] += msg.value; }
  function take(uint amount) public { msg.sender.send(amount); bal[msg.sender] -= amount; } }`;
const SRC_B = SRC_A.replace(/Alpha/g, "Zeta").replace(/bal/g, "credits").replace(/put/g, "fund").replace(/take/g, "pull").replace(/owner/g, "admin").replace(/amount/g, "v");
describe("4B behaviour: code and behaviour, not names", () => {
  it("renaming every identifier leaves the behaviour description unchanged", () => {
    const a = behaviourOf("contracts/a.sol", SRC_A); const b = behaviourOf("contracts/b.sol", SRC_B);
    expect(a.status).toBe("computed"); expect(a.features.length).toBeGreaterThan(0);
    expect(b.features).toEqual(a.features);
    expect(a.features.join(" ")).not.toMatch(/Alpha|put|take|bal|owner/);
    expect(wordsOf(SRC_A)).not.toEqual(wordsOf(SRC_B));
  });
  it("retrieval excludes the query itself and near-duplicates", () => {
    const mk = (id: string, cls: string, beh: string[], words: string[], code = id): Case => ({ id, entry: id, class: cls, code_sha256: code, behaviour: beh, words });
    const q = mk("q", "x", ["a", "b"], ["w1", "w2", "w3"]);
    const pool = [q, mk("dup", "x", ["a", "b"], ["w1", "w2", "w3"]), mk("samecode", "x", ["a"], ["z"], "q"), mk("n1", "x", ["a", "b"], ["y"]), mk("n2", "y", ["c"], ["y2"])];
    expect(candidatesFor(q, pool, true).map((c) => c.entry)).toEqual(["n1", "n2"]);
    expect(retrieve(q, pool, 1, "behaviour")[0]).toMatchObject({ entry: "n1", class: "x" });
  });
  it("a plan never reads the target's own label", () => {
    const mk = (id: string, cls: string, beh: string[]): Case => ({ id, entry: id, class: cls, code_sha256: id, behaviour: beh, words: [id] });
    const pool = [mk("t", "SECRET-LABEL", ["a", "b"]), mk("n1", "reentrancy", ["a", "b"]), mk("n2", "reentrancy", ["a"])];
    const p = planFor(pool[0]!, pool, new Map(), [], null);
    expect(JSON.stringify(p)).not.toContain("SECRET-LABEL"); expect(p.hypotheses[0]!.class).toBe("reentrancy");
    expect(p.status).toMatch(/live investigation disabled/);
  });
});

describe("4D proposals and 4E Sentinel", () => {
  it("every proposal carries all eleven fields, non-empty", () => {
    const mem = parseLedger(appendRun("", records([unit({ raised: [raised("weirdness")], status: "question" })])).lines.join("\n")).records;
    const ps = proposalsFrom({ weaknesses: [{ id: "W1", kind: "foundry_abstains_class", engine: "foundry", class: "unchecked-call", summary: "s", numbers: { abstained: 5 }, evidence: ["c1"] }], memory: mem, grades: [], cases: [] });
    expect(ps.length).toBeGreaterThan(0);
    for (const p of ps) for (const f of ["observed_weakness", "demonstrated_by", "affected_component", "suspected_cause", "proposed_improvement", "expected_benefit", "possible_regressions", "tests_required", "evaluation_dataset", "acceptance_criteria", "sentinel_review"] as const) {
      const v = p[f]; expect(v, `${p.id}.${f}`).toBeTruthy(); if (Array.isArray(v) || typeof v === "string") expect(v.length, `${p.id}.${f}`).toBeGreaterThan(0);
    }
  });
  it("Sentinel never promotes; a pass without independent twins is at most 'insufficient evidence'", () => {
    const g: Grade4 = { experiment: "E-F1", candidate: "T-UC-SEND@2-candidate", result: "pass", why: "w", prereg_sha256: "s", dev: { pairs_discriminated: 1 }, eval: { eligible: 5, measured: 5, would_be_supports_fixed: 0, regressions: 0, pairs_discriminated: 0, twin_runs: 0 }, eval_units: ["a/vulnerable", "b/vulnerable", "c/vulnerable"].map((x, i) => `${["e8", "e9", "ea"][i]}${x.slice(1)}`), eval_sources: {}, judged_by: ["foundry"], detail: { runs: [] } } as never;
    const r = review4(g, { minSample: 1, exposure: [], regrade: g, synthetic: () => false, cases: [] });
    expect(r.promotable).toBe(false); expect(r.verdict).not.toBe("accepted for the owner's review");
    expect(r.checks.find((c) => c.check === "twin_discrimination")!.result).toBe("fail");
  });
});

describe("frozen files", () => {
  it("the Stage 4 graders refuse anything but the registered preregistration and frozen files", () => {
    expect(prereg4Check()).toMatchObject({ ok: true, sha256: PREREG4_SHA256 });
    const d = mkdtempSync(join(tmpdir(), "s4-prereg-")); const copy = join(d, "p.json"); copyFileSync(PREREG4_FILE, copy); writeFileSync(copy, `${readFileSync(copy, "utf8")} `);
    const r = prereg4Check(copy); expect(r.ok).toBe(false); if (!r.ok) expect(r.reason).toMatch(/new experiment; nothing was graded/);
  });
  it("the Stage 3 frozen files and the preregistered reproduction files are unchanged", () => {
    const frozen = JSON.parse(readFileSync(resolve(ROOT, "scripts/brain-cycle/prereg/stage3-experiments-1.frozen.json"), "utf8")) as { files: Record<string, string> } | Record<string, string>;
    const files = ("files" in frozen ? frozen.files : frozen) as Record<string, string>;
    for (const [p, h] of Object.entries(files)) if (/^[0-9a-f]{64}$/.test(h)) expect(createHash("sha256").update(readFileSync(resolve(ROOT, p))).digest("hex"), p).toBe(h);
    let diff: string | null = null;
    try { diff = execFileSync("git", ["diff", "--stat", "88031fc", "--", "apps/api/src/engine/reproduction/registry.ts", "apps/api/src/engine/reproduction/template-author.ts", "apps/api/src/engine/reproduction/derive.ts"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { /* commit not in this clone */ }
    if (diff !== null) expect(diff.trim()).toBe("");
  });
});
