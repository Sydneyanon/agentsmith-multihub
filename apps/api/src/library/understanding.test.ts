import { describe, expect, it } from "vitest";
import { dfhlClass, outcomeOf, repositoryHalf } from "./classes.js";
import { libraryProposals, libraryWeaknesses, qualifyOnLibrary, READY_MIN_PAIRS, readyToBuild } from "./proposals.js";
import { ENTRY_SCHEMA, type Entry, type StudyRecord, type Tier } from "./types.js";
import { levelOf, libraryLessons, MIN_REAL_PAIRS, NEEDS_RESEARCH_BELOW, UNDERSTANDING_RULES_VERSION, UNDERSTOOD_AT_LEAST, understandingMap, type ClassEvidence } from "./understanding.js";

/** The thresholds are fixed and tested BEFORE the first map is generated (brain-continuous-learning.md §3). Changing a number here is a new rules version. */
describe("understanding map: thresholds fixed in code", () => {
  it("the rules version and its numbers", () => {
    expect({ UNDERSTANDING_RULES_VERSION, MIN_REAL_PAIRS, NEEDS_RESEARCH_BELOW, UNDERSTOOD_AT_LEAST, READY_MIN_PAIRS }).toEqual({ UNDERSTANDING_RULES_VERSION: "understanding-rules/2026-12-03", MIN_REAL_PAIRS: 3, NEEDS_RESEARCH_BELOW: 0.5, UNDERSTOOD_AT_LEAST: 0.8, READY_MIN_PAIRS: 3 });
  });
  const ev = (o: Partial<ClassEvidence>): ClassEvidence => ({ real_pairs: 0, synthetic_pairs: 0, caught: 0, false_alarms: 0, dev_pool_support: [], ...o });
  it("insufficient evidence is the default, and synthetic pairs never lift a class out of it", () => {
    expect(levelOf(ev({}))).toBe("insufficient evidence");
    expect(levelOf(ev({ real_pairs: 2, synthetic_pairs: 50, caught: 52 }))).toBe("insufficient evidence");
    expect(levelOf(ev({ real_pairs: 2, caught: 2, dev_pool_support: ["LOOP-X"] }))).toBe("insufficient evidence");
  });
  it("needs research below half caught; the boundary itself is weak", () => {
    expect(levelOf(ev({ real_pairs: 3, caught: 1 }))).toBe("needs research");
    expect(levelOf(ev({ real_pairs: 4, caught: 1, synthetic_pairs: 0 }))).toBe("needs research");
    expect(levelOf(ev({ real_pairs: 4, caught: 2 }))).toBe("weak");
  });
  it("weak: some caught, or any false alarm on a fixed version even when every vulnerable version is caught", () => {
    expect(levelOf(ev({ real_pairs: 5, caught: 3 }))).toBe("weak");
    expect(levelOf(ev({ real_pairs: 5, caught: 5, false_alarms: 1 }))).toBe("weak");
  });
  it("understood (synthetic and library) at 80% caught and no false alarm; understood on real code only with development-pool support", () => {
    expect(levelOf(ev({ real_pairs: 4, synthetic_pairs: 1, caught: 4 }))).toBe("understood (synthetic and library)");
    expect(levelOf(ev({ real_pairs: 5, caught: 3, synthetic_pairs: 0 }))).toBe("weak");
    expect(levelOf(ev({ real_pairs: 3, caught: 3, dev_pool_support: ["LOOP-9"] }))).toBe("understood on real code");
  });
});

const entry = (id: string, cls: string, o: { tiers?: Tier[]; pair?: boolean; partition?: Entry["partition"]; code?: boolean } = {}): Entry => {
  const tiers = o.tiers ?? ["T3"]; const part = (present: boolean) => ({ status: present ? "present" as const : "absent" as const, tier: present ? tiers[0]! : null, where: null, sha256: null, note: null });
  return { schema: ENTRY_SCHEMA, id, source: o.partition === "synthetic" ? "synthetic" : "smartbugs-curated", title: id, class: cls, class_rule: "test",
    labels: tiers.map((t, i) => ({ label: i === 0 ? "vulnerable" as const : "fixed" as const, tier: t })),
    provenance: { repository: "x/y", url: "u", licence: "MIT", commit: "c", path: "p", retrieved: "2026-12-03" }, exposure: "e", partition: o.partition ?? "library", referenced_repositories: [],
    parts: { vulnerable_code: part(o.code ?? true), explanation: part(true), reproduction: part(false), fixed_code: part(!!o.pair), why_fix_works: part(!!o.pair), engines: [], lesson: `LL-${cls}` },
    pair: { status: o.pair ? "pair" : "no-pair", note: "" }, canary: `C-${id}` };
};
const rec = (e: string, version: "vulnerable" | "fixed", hit: boolean, engine: "structural" | "slither" = "structural"): StudyRecord => {
  const raised = hit ? ["reentrancy"] : [];
  return { id: `${e}/${version}/${engine}`, entry: e, version, engine, engine_version: "t", status: "ran", raised, outcome: outcomeOf(engine, "reentrancy", version, raised) };
};

describe("understanding map: derived from records", () => {
  it("counts T1/T2 pairs, synthetic pairs and vulnerable-only entries separately; T3 pairs and withheld entries never count", () => {
    const es = [entry("a", "reentrancy", { tiers: ["T2", "T2"], pair: true }), entry("b", "reentrancy", { tiers: ["T1", "T2"], pair: true }), entry("c", "reentrancy", { tiers: ["T2", "T2"], pair: true }),
      entry("s", "reentrancy", { tiers: ["S", "S"], pair: true, partition: "synthetic" }), entry("t3", "reentrancy", { tiers: ["T3", "T3"], pair: true }),
      entry("v", "reentrancy"), entry("w", "reentrancy", { tiers: ["T2", "T2"], pair: true, partition: "withheld" }), entry("r", "reentrancy", { code: false })];
    const st = [rec("a", "vulnerable", true), rec("a", "fixed", false), rec("b", "vulnerable", true), rec("b", "fixed", true), rec("c", "vulnerable", false), rec("c", "fixed", false),
      rec("s", "vulnerable", true), rec("s", "fixed", false), rec("t3", "vulnerable", true), rec("t3", "fixed", false), rec("v", "vulnerable", false), rec("w", "vulnerable", true), rec("w", "fixed", false)];
    const [row] = understandingMap(es, st);
    expect(row!.evidence).toEqual({ real_pairs: 3, synthetic_pairs: 1, caught: 3, false_alarms: 1, dev_pool_support: [] });
    expect(row!.level).toBe("weak");
    expect(row!.supplementary).toEqual({ entries: 2, studied: 2, by_tier: { T3: 2 } });
    expect(row!.entries).not.toContain("w");
    expect(row!.not_studied).toBe(1); // the T3 "pair" is supplementary, not a counted pair; the reference has no code
  });
  it("a pair with an engine NOT RUN on one side is not studied", () => {
    const es = [entry("a", "reentrancy", { tiers: ["T2", "T2"], pair: true })];
    const st: StudyRecord[] = [rec("a", "vulnerable", true), { ...rec("a", "fixed", false), status: "NOT RUN: no verified tools image", outcome: null, raised: [] }];
    expect(understandingMap(es, st)[0]!.evidence.real_pairs).toBe(0);
    expect(understandingMap(es, st)[0]!.engines.structural.not_run).toBe(1);
  });
  it("only a development-pool loop with a valid selection supports a class", () => {
    const es = ["a", "b", "c"].map((id) => entry(id, "reentrancy", { tiers: ["T2", "T2"], pair: true }));
    const st = es.flatMap((e) => [rec(e.id, "vulnerable", true), rec(e.id, "fixed", false)]);
    expect(understandingMap(es, st, [{ class: "reentrancy", loop: "LOOP-G", selection_valid: false }])[0]!.level).toBe("understood (synthetic and library)");
    expect(understandingMap(es, st, [{ class: "reentrancy", loop: "LOOP-G", selection_valid: true }])[0]!.level).toBe("understood on real code");
  });
  it("every row links a lesson with a check, and the lesson says what to do next", () => {
    const rows = understandingMap([entry("v", "arithmetic")], [{ ...rec("v", "vulnerable", false), raised: [], outcome: outcomeOf("structural", "arithmetic", "vulnerable", []) }]);
    const [l] = libraryLessons(rows);
    expect(l).toMatchObject({ id: "LL-arithmetic", class: "arithmetic" });
    expect(l!.action).toMatch(/Seek T1\/T2/); expect(l!.check).toMatch(/next understanding map/);
    expect(l!.observed).toMatch(/structural: claims no engine class for it/);
  });
});

describe("Forge link: weaknesses, ranked proposals, ready, qualification on library pairs", () => {
  const es = [...["a", "b", "c", "d"].map((id) => entry(id, "reentrancy", { tiers: ["T2", "T2"], pair: true })), ...["e", "f", "g"].map((id) => entry(id, "unchecked-call", { tiers: ["T2", "T2"], pair: true })),
    entry("h", "arithmetic"), entry("i", "arithmetic"), entry("j", "access-control"), entry("k", "reentrancy-like-but-other")];
  const st = [rec("a", "vulnerable", true), rec("a", "fixed", false), rec("b", "vulnerable", false), rec("b", "fixed", false), rec("c", "vulnerable", false), rec("c", "fixed", false), rec("d", "vulnerable", false), rec("d", "fixed", false),
    ...["e", "f", "g"].flatMap((x) => [rec(x, "vulnerable", false), rec(x, "fixed", false)]), rec("h", "vulnerable", false), rec("i", "vulnerable", false), rec("j", "vulnerable", false)];
  it("ranks weakest classes with enough evidence first, then intake by missed versions; ready only for build proposals with enough pairs", () => {
    const map = understandingMap(es, st);
    expect(map.map((r) => [r.class, r.level])).toEqual([["reentrancy", "needs research"], ["access-control", "insufficient evidence"], ["unchecked-call", "needs research"], ["arithmetic", "insufficient evidence"]]);
    const ps = libraryProposals(map);
    expect(ps.map((p) => [p.class, p.kind, p.ready])).toEqual([["reentrancy", "rule-change", true], ["unchecked-call", "rule-change", true], ["arithmetic", "intake", false], ["access-control", "intake", false]]);
    for (const p of ps) { expect(p.entries.length).toBeGreaterThan(0); expect(p.lessons).toEqual([`LL-${p.class}`]); }
    expect(libraryWeaknesses(map).map((w) => w.id)).toEqual(["W-LIB-reentrancy", "W-LIB-access-control", "W-LIB-unchecked-call", "W-LIB-arithmetic"]);
  });
  it("ready needs a build proposal AND the minimum pairs; an understood class is never a build proposal", () => {
    const row = understandingMap(es, st)[0]!;
    expect(readyToBuild("intake", row)).toBe(false);
    expect(readyToBuild("rule-change", { ...row, evidence: { ...row.evidence, real_pairs: READY_MIN_PAIRS - 1 } })).toBe(false);
    expect(readyToBuild("specialist", { ...row, level: "understood (synthetic and library)" })).toBe(false);
  });
  it("a candidate that loses a case the incumbent answers correctly is REJECTED; one that fixes cases without loss qualifies", () => {
    const cases = [{ entry: "p1", class: "reentrancy", vulnerable: [{ path: "v.sol", text: "VULN" }], fixed: [{ path: "f.sol", text: "SAFE" }] },
      { entry: "p2", class: "reentrancy", vulnerable: [{ path: "v.sol", text: "VULN2" }], fixed: [{ path: "f.sol", text: "SAFE" }] }];
    const incumbent = (s: Array<{ text: string }>) => (s[0]!.text === "VULN" ? ["reentrancy"] : []);
    const better = (s: Array<{ text: string }>) => (s[0]!.text.startsWith("VULN") ? ["reentrancy"] : []);
    const worse = (s: Array<{ text: string }>) => (s[0]!.text === "VULN2" ? ["reentrancy"] : []);
    expect(qualifyOnLibrary("S-LIB-T", { candidate: "c", incumbent: "i" }, cases, incumbent, better)).toMatchObject({ verdict: "qualified-for-real-code-measurement", summary: { regressions: [], fixed: ["p2#vulnerable"] } });
    expect(qualifyOnLibrary("S-LIB-T", { candidate: "c", incumbent: "i" }, cases, incumbent, worse)).toMatchObject({ verdict: "rejected", summary: { regressions: ["p1#vulnerable"] } });
    const noisy = (s: Array<{ text: string }>) => (s.length ? ["reentrancy"] : []);
    expect(qualifyOnLibrary("S-LIB-T", { candidate: "c", incumbent: "i" }, cases, incumbent, noisy).summary.regressions).toEqual(["p1#fixed", "p2#fixed"]);
  });
});

describe("class and partition rules", () => {
  it("DeFiHackLabs titles map by the first matching keyword; an unmatched title is unclassified", () => {
    expect(dfhlClass("Read-Only-Reentrancy && MisConfiguration")).toBe("reentrancy");
    expect(dfhlClass("Flashloan & Price Oracle Manipulation")).toBe("price-manipulation");
    expect(dfhlClass("Lack of access control")).toBe("access-control");
    expect(dfhlClass("Arbitrary External Call")).toBe("arbitrary-call");
    expect(dfhlClass("Business Logic Flaw")).toBe("business-logic");
    expect(dfhlClass("rug")).toBe("unclassified");
  });
  it("the development/blind split is the first hex digit of the name's sha256 (POOL.md §1)", () => {
    expect(repositoryHalf("7abc")).toBe("development"); expect(repositoryHalf("8abc")).toBe("blind-reserved"); expect(repositoryHalf("0")).toBe("development");
  });
  it("outcomes: detected/missed on vulnerable, quiet/false-alarm on fixed; a class no engine claims is always missed", () => {
    expect(outcomeOf("structural", "reentrancy", "vulnerable", ["reentrancy"])).toBe("detected");
    expect(outcomeOf("structural", "reentrancy", "fixed", ["reentrancy"])).toBe("false-alarm");
    expect(outcomeOf("structural", "reentrancy", "fixed", ["tx-origin"])).toBe("quiet");
    expect(outcomeOf("slither", "arithmetic", "vulnerable", ["reentrancy", "weak-randomness"])).toBe("missed");
  });
});
