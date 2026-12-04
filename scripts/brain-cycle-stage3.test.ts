import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { sha256 } from "../apps/api/src/library/isolation.js";
import type { Entry, Part, StudyRecord } from "../apps/api/src/library/types.js";
import { outcomeOf } from "../apps/api/src/library/classes.js";
import { buildCells } from "./brain-cycle/cells.js";
import { compareUnits, detectWeaknesses, engineScores, evidenceOf, FAMILY, selectionOf } from "./brain-cycle/brain.js";
import { deriveSlitherMapC1, giftFilterC1 } from "./brain-cycle/candidates.js";
import { half, PREREG_FILE, PREREG_SHA256, preregCheck, type Grade } from "./brain-cycle/experiments.js";
import { generateHypotheses } from "./brain-cycle/hypotheses.js";
import { brainText, investigate } from "./brain-cycle/investigate.js";
import { sentinelReview } from "./brain-cycle/sentinel.js";
import { buildRunReport, renderReport, brainFacts, nothingNewEngines } from "./brain-cycle/report.js";
import { STRUCTURAL_LABEL, structuralRaised } from "./library/build.js";

const dir = mkdtempSync(join(tmpdir(), "brain-cycle-stage3-")); afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("3F candidates (pure)", () => {
  it("apex-gift-filter/c1 reclassifies a path where another actor names the attacker, and nothing else", () => {
    const gift = { candidate: "actor-value:attacker-net<=0", path: [{ actor: "owner0", call: "add(attacker)", value: "1" }, { actor: "attacker", call: "take()", value: "0" }] };
    const direct = { candidate: "actor-value:attacker-net<=0", path: [{ actor: "attacker", call: "setOwner(attacker)", value: "0" }, { actor: "attacker", call: "sweep(attacker)", value: "0" }] };
    const other = { candidate: "state:owner-fixed", path: gift.path };
    expect(giftFilterC1(gift)).toBe(true); expect(giftFilterC1(direct)).toBe(false); expect(giftFilterC1(other)).toBe(false);
    expect(giftFilterC1({ ...gift, path: [{ actor: "owner0", call: "transfer(attacker, 1)", value: "0" }] })).toBe(true);
    expect(giftFilterC1({ ...gift, path: [{ actor: "owner0", call: "attackerCount()", value: "0" }] })).toBe(false);
  });
  it("slither-class-map/c1 maps a detector to the one class it is specific to, and never re-maps a mapped detector", () => {
    const v = (cls: string, ...d: string[]) => ({ class: cls, detectors: new Set(d) });
    const rows = deriveSlitherMapC1([v("time", "timestamp", "solc-version"), v("time", "timestamp"), v("time"), v("re", "solc-version", "reentrancy-eth"), v("re", "solc-version"), v("time", "solc-version"), v("re")]);
    // timestamp: 2 of 4 time versions, 0 of 3 others -> mapped; solc-version: 2 of 3 re versions but also 2 of 4 others -> not specific; reentrancy-eth is already mapped
    expect(rows.map((r) => `${r.detector}->${r.class}`)).toEqual(["timestamp->time"]);
  });
});

describe("3F preregistration", () => {
  it("the graders refuse anything but the registered bytes", () => {
    expect(preregCheck().ok).toBe(true);
    const copy = join(dir, "prereg.json"); copyFileSync(PREREG_FILE, copy); writeFileSync(copy, `${readFileSync(copy, "utf8")} `);
    const r = preregCheck(copy); expect(r.ok).toBe(false); if (!r.ok) expect(r.reason).toMatch(/new experiment; nothing was graded/);
    expect(sha256(readFileSync(PREREG_FILE))).toBe(PREREG_SHA256);
  });
  it("the split is fixed by the entry id alone", () => {
    expect(half("syn-unchecked-send")).toBe(half("syn-unchecked-send"));
    const ids = Array.from({ length: 200 }, (_, i) => `e${i}`); const dev = ids.filter((i) => half(i) === "dev").length;
    expect(dev).toBeGreaterThan(60); expect(dev).toBeLessThan(140);
  });
});

describe("3E Sentinel", () => {
  const h = { id: "H-X", weakness: "w", weakness_ids: ["W"], evidence: { summary: "s", cells: ["a/vulnerable/apex"] }, engines_affected: ["apex"], suspected_reason: "r", proposed_improvement: "p", experiment: "E-X", baseline: "b",
    examples: { vulnerable: [], fixed: [] }, expected_outcome: "o", criteria: { registered_in: "f", success: "s", failure: "f", insufficient: null }, status: "graded: pass" as const, result: { grade: "pass" as const, why: "w" } };
  const cells = [{ id: "a/vulnerable/apex", state: "ran" }] as never;
  const grade = (over: Partial<Grade> = {}): Grade => ({ experiment: "E-X", hypothesis: "H-X", candidate: "c", prereg_sha256: "p", result: "pass", why: "w", eval: { fixed_raised_baseline: 3, fixed_raised_candidate: 1 }, dev: {}, eval_units: ["e1/fixed", "e2/fixed", "e3/fixed"], eval_sources: { "e1/fixed": "1", "e2/fixed": "2", "e3/fixed": "3" }, judged_by: ["library labels"], detail: null, ...over });
  const ctx = (g: Grade, exposures: Array<{ experiment: string; entries: string[]; what: string }> = []) => ({ cells, exposures, minSample: 3, regrade: g, half: () => "eval" as const });
  it("accepts a clean pass for the owner's review only", () => { const g = grade(); expect(sentinelReview(h, g, ctx(g)).verdict).toBe("accepted for the owner's review"); });
  it("rejects contamination, duplicates, a shared parser, a non-reproducible grade, and keeps the reasons", () => {
    const g = grade();
    expect(sentinelReview(h, g, ctx(g, [{ experiment: "E-X", entries: ["e1"], what: "seen" }])).reasons.join()).toMatch(/contamination/);
    const dup = grade({ eval_sources: { "e1/fixed": "1", "e2/fixed": "1", "e3/fixed": "1" } }); expect(sentinelReview(h, dup, ctx(dup)).reasons.join()).toMatch(/duplicates/);
    const own = grade({ judged_by: ["apex"] }); expect(sentinelReview(h, own, ctx(own)).reasons.join()).toMatch(/shared_parser/);
    expect(sentinelReview(h, g, { ...ctx(g), regrade: grade({ why: "other" }) }).reasons.join()).toMatch(/reproducibility/);
    expect(sentinelReview(h, g, ctx(g, [{ experiment: "E-X", entries: ["e1"], what: "seen" }])).verdict).toBe("rejected");
  });
  it("an insufficient sample is reported as insufficient evidence, never as a pass", () => {
    const g = grade({ result: "insufficient", eval_units: ["e1/fixed"] }); const hh = { ...h, status: "graded: insufficient" as const };
    expect(sentinelReview(hh, g, ctx(g)).verdict).toBe("insufficient evidence");
  });
  it("Sentinel cannot change anything: its module imports no writer and exports only pure functions and constants", () => {
    const src = readFileSync("scripts/brain-cycle/sentinel.ts", "utf8");
    expect(src).not.toMatch(/node:fs|writeFile|child_process|ENGINE_REGISTRY|SLITHER_DETECTOR_CLASS\s*\[.*\]\s*=|promot\w*\(/);
  });
});

describe("3C to 3G: investigation over real cells (fixture Library; no Library grading)", async () => {
  const store = join(dir, "store");
  const present = (where: string, text: string): Part => { const p = join(store, where); mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, text); return { status: "present", tier: "S", where, sha256: sha256(text), note: null }; };
  const absent: Part = { status: "absent", tier: null, where: null, sha256: null, note: "none" };
  const syn = (d: string, f: string) => readFileSync(join("library/synthetic", d, f), "utf8");
  const entry = (id: string, cls: string, v: Part, f: Part): Entry => ({ schema: "agentsmith-library-entry/1", id, source: "synthetic", title: id, class: cls, class_rule: "test", labels: [], provenance: { repository: "r", url: "u", licence: "MIT", commit: "c", path: "p", retrieved: "2026-12-04" },
    exposure: "test", partition: "synthetic", referenced_repositories: [], parts: { vulnerable_code: v, explanation: absent, reproduction: absent, fixed_code: f, why_fix_works: absent, engines: [], lesson: "l" }, pair: { status: "pair", note: "" }, canary: "x" }) as Entry;
  const ENTRIES = [entry("fx-u", "unchecked-call", present("e/fx-u/vulnerable.sol", syn("unchecked-send", "vulnerable.sol")), present("e/fx-u/fixed.sol", syn("unchecked-send", "fixed.sol"))),
    entry("fx-r", "reentrancy", present("e/fx-r/vulnerable.sol", syn("reentrancy-withdraw", "vulnerable.sol")), present("e/fx-r/fixed.sol", syn("reentrancy-withdraw", "fixed.sol"))), entry("fx-none", "other", absent, absent)];
  const records: StudyRecord[] = ENTRIES.flatMap((e) => (["vulnerable", "fixed"] as const).flatMap((version) => {
    const part = version === "vulnerable" ? e.parts.vulnerable_code : e.parts.fixed_code; if (!part.where) return [];
    const s = structuralRaised(`contracts/${part.where.split("/").slice(-2).join("_")}`, readFileSync(join(store, part.where), "utf8"));
    return [{ id: `${e.id}/${version}/structural`, entry: e.id, version, engine: "structural", engine_version: STRUCTURAL_LABEL, status: s.status, raised: s.raised, outcome: s.status === "ran" ? outcomeOf("structural", e.class, version, s.raised) : null },
      { id: `${e.id}/${version}/slither`, entry: e.id, version, engine: "slither", engine_version: "x", status: "NOT RUN: test", raised: [], outcome: null }] as StudyRecord[];
  }));
  const { cells, raw } = await buildCells({ entries: ENTRIES, records, store, slither: null, foundry: null, log: () => {} });
  const a = await investigate({ entries: ENTRIES, cells, raw, store, candidateRun: null, lockSha256: null, log: () => {} });
  const b = await investigate({ entries: ENTRIES, cells, raw, store, candidateRun: null, lockSha256: null, log: () => {} });

  it("selection: every cell has a decision and a reason; an entry without code is skipped by every engine", () => {
    const s = selectionOf(cells); expect(s.length).toBe(cells.length);
    expect(s.filter((x) => x.entry === "fx-none").every((x) => x.decision === "skipped")).toBe(true);
    expect(s.filter((x) => x.engine === "foundry" && x.entry !== "fx-none").every((x) => x.decision === "unable" && /tools image/.test(x.reason))).toBe(true);
    expect(a.selection.some((x) => x.engine === "apex" && x.decision === "selected")).toBe(true);
  });
  it("comparison: APEX on a fixed version is a false positive; Structural on the vulnerable one is a lead; no family is counted twice", () => {
    const units = compareUnits(ENTRIES, cells, raw);
    const fp = units.find((u) => u.key === "fx-u/fixed/Refunds.take"); expect(fp?.status).toBe("false positive");
    const v = units.find((u) => u.key === "fx-u/vulnerable/Refunds.take")!; expect(v.raised.map((r) => r.engine)).toEqual(expect.arrayContaining(["structural", "apex"]));
    expect(v.analysis_families).toEqual(["parser"]); expect(v.status).toBe("lead"); // Structural and APEX share a parser: one family, not two
    expect(FAMILY.apex).toBe(FAMILY.structural);
  });
  it("a Foundry support counts as evidence only from an evidence template and never as an APEX-only profit measurement", () => {
    expect(evidenceOf({ verdict: "supports", template: "T-AC-ROLE@1", sources: ["structural"] })).toBe(true);
    expect(evidenceOf({ verdict: "supports", template: "T-AC-ROLE@1", sources: ["apex"] })).toBe(false);
    expect(evidenceOf({ verdict: "supports", template: "T-OVF-WRAP@1", sources: ["slither"] })).toBe(false);
  });
  it("weaknesses and hypotheses: every hypothesis has all ten fields; one without an experiment is only proposed", () => {
    const w = detectWeaknesses(ENTRIES, cells, raw, engineScores(ENTRIES, cells));
    expect(w.some((x) => x.id === "W-FIXED-FIRES/apex")).toBe(true);
    for (const h of a.hypotheses) {
      for (const f of ["weakness", "suspected_reason", "proposed_improvement", "baseline", "expected_outcome"] as const) expect(h[f], `${h.id}.${f}`).toBeTruthy();
      expect(h.evidence.cells.length).toBeGreaterThan(0); expect(h.engines_affected.length).toBeGreaterThan(0); expect(h.criteria.success).toBeTruthy(); expect(h).toHaveProperty("examples.vulnerable"); expect(h).toHaveProperty("experiment");
      if (!h.experiment) { expect(h.status).toBe("proposed"); expect(h.criteria.registered_in).toBeNull(); }
    }
    expect(generateHypotheses(w, [], null, []).every((h) => h.status === "proposed" || h.criteria.registered_in === null)).toBe(true);
  });
  it("lessons come only from graded results; Sentinel reviews every hypothesis; E-C3 does not run without the tools image", () => {
    expect(a.sentinel.map((s) => s.hypothesis)).toEqual(a.hypotheses.map((h) => h.id));
    expect(a.grades.find((g) => g.experiment === "E-C3")!.result).toBe("not_run");
    expect(a.lessons.every((l) => a.grades.some((g) => `L-${g.experiment}` === l.id && g.result !== "not_run"))).toBe(true);
    expect(a.lessons.filter((l) => l.status === "measured").every((l) => a.sentinel.some((s) => l.from.startsWith(a.grades.find((g) => `L-${g.experiment}` === l.id)!.experiment) && s.verdict === "accepted for the owner's review"))).toBe(true);
    expect(a.units.confirmed_findings).toBe(0);
  });
  it("deterministic: two investigations of the same cells give the same bytes; the report renders it in plain words", () => {
    expect(brainText(b)).toBe(brainText(a));
    const r = renderReport(buildRunReport({ run: 1, date: "2026-12-04", main_sha: "a".repeat(40), previous_main_sha: null, nothing_new: false, changes: null, library: null, engines: nothingNewEngines(), provenance: null, slither_unmapped: [], classes: [], candidates: [], proposals: [], min_real_pairs: 3, brain: brainFacts(a) }));
    expect(r).toMatch(/## 2\. Investigation/); expect(r).toMatch(/confirmed finding \| 0/); expect(r).toMatch(/auditable restriction, not isolated/); expect(r).toMatch(/### Lessons/);
    expect(r).not.toMatch(/Not built yet \(stage 3\)/);
  });
});
