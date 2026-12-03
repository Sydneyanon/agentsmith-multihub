/**
 * The LOOP-3 runner on SYNTHETIC fixtures only (self-authored contracts under apps/api/src/engine/reproduction/testing/brain). No tool is
 * run: Slither and the four experiments are replaced by fakes, so these tests check the runner's plumbing, matching and fixed rules,
 * never what the tools would observe. Nothing here reads the measured repository.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { SlitherRun } from "../apps/api/src/engine/tools/slither.js";
import {
  categorise, gitBlobId, isSolEntry, leadMap, lessonVerdicts, LOOP3, measure, MemoryLeadStore, parseLsTree, side, snapshotProblems, solManifestSha256,
  type Deps, type EngineLead, type LessonInputs, type SeqInput, type TwoInput,
} from "./brain-loop3.js";

const R = "apps/api/src/engine/reproduction/testing/brain";
const fx = (src: string, path: string) => ({ path, content: readFileSync(`${R}/${src}`) });
const lease = { stepId: "s", workerId: "w" };

describe("snapshot pinning", () => {
  it("hashes blobs as git does", () => {
    expect(gitBlobId(Buffer.from("hello\n"))).toBe("ce013625030ba8dba906f756967f9e9ca394464a");
    expect(gitBlobId(Buffer.alloc(0))).toBe("e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
  });
  it("reads ls-tree -z output and keeps only .sol blobs of mode 100644 or 100755", () => {
    const z = ["100644 blob aaa\tsrc/A.sol", "100755 blob bbb\tsrc/dir with space/B.sol", "120000 blob ccc\tsrc/Link.sol", "160000 commit ddd\tlib/forge-std",
      "100644 blob eee\tREADME.md", "100644 blob fff\tsrc/C.SOL", "100644 blob ggg\tsrc/tab\there.sol"].join("\0") + "\0";
    const e = parseLsTree(z);
    expect(e).toHaveLength(7);
    expect(e.filter(isSolEntry).map((x) => x.path)).toEqual(["src/A.sol", "src/dir with space/B.sol", "src/tab\there.sol"]);
  });
  it("the manifest is one line per file, ordered by UTF-8 bytes, independent of input order", () => {
    const h = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
    const a = { path: "b/Z.sol", content: Buffer.from("z") }, b = { path: "a/Y.sol", content: Buffer.from("y") }, c = { path: "a/\u00c9.sol", content: Buffer.from("e") };
    // by UTF-8 bytes: "a/Y" (0x59) < "a/\u00c9" (0xc3 0x89) < "b/Z"; a locale sort could put \u00c9 elsewhere
    const lines = [b, c, a].map((x) => `${x.path}\t${h(x.content)}\n`).join("");
    expect(solManifestSha256([a, b, c])).toBe(h(lines));
    expect(solManifestSha256([c, a, b])).toBe(solManifestSha256([a, b, c]));
  });
  it("refuses any other HEAD, tree, file count or manifest, and names each difference", () => {
    const files = [{ path: "x.sol", content: Buffer.from("x") }];
    const want = { head: "1".repeat(40), tree: "2".repeat(40), sol_files: 1, sol_manifest_sha256: solManifestSha256(files) };
    expect(snapshotProblems({ head: want.head, tree: want.tree, files }, want)).toEqual([]);
    const p = snapshotProblems({ head: "3".repeat(40), tree: "4".repeat(40), files: [...files, { path: "y.sol", content: Buffer.from("y") }] }, want);
    expect(p).toHaveLength(4);
    expect(snapshotProblems({ head: want.head, tree: want.tree, files: [{ path: "x.sol", content: Buffer.from("x ") }] }, want)).toEqual([expect.stringMatching(/manifest/)]);
  });
  it("pins the snapshot the rules selected", () => {
    expect(LOOP3).toMatchObject({ repository: "SunWeb3Sec/DeFiVulnLabs", head: expect.stringMatching(/^[0-9a-f]{40}$/), tree: expect.stringMatching(/^[0-9a-f]{40}$/), sol_manifest_sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
  });
});

describe("the in-memory lead store behaves as the research store does for recordSlitherLeads", () => {
  it("spans must exist, and the same lines give the same span", async () => {
    const s = new MemoryLeadStore(new Map([["a.sol", Buffer.from("l1\nl2\nl3\n")]]));
    const one = await s.createEvidenceSpan(lease, { snapshotId: "x", path: "a.sol", lineStart: 2, lineEnd: 3 });
    expect(await s.createEvidenceSpan(lease, { snapshotId: "x", path: "a.sol", lineStart: 2, lineEnd: 3 })).toBe(one);
    await expect(s.createEvidenceSpan(lease, { snapshotId: "x", path: "a.sol", lineStart: 3, lineEnd: 9 })).rejects.toThrow(/do not exist/);
    await expect(s.createEvidenceSpan(lease, { snapshotId: "x", path: "b.sol", lineStart: 1, lineEnd: 1 })).rejects.toThrow(/not a stored file/);
  });
  it("a hypothesis is identified by its claim fingerprint; a repeat with another rationale is refused", async () => {
    const s = new MemoryLeadStore(new Map());
    const h = { snapshotId: "x", family: "slither-x", claim: "c", rationale: "r", generator: { kind: "deterministic_rule" as const, id: "slither", version: "0.11.3" }, spans: [{ spanId: "s1", role: "primary" as const }] };
    const a = await s.createHypothesis(lease, h);
    expect(await s.createHypothesis(lease, h)).toEqual({ id: a.id, created: false });
    await expect(s.createHypothesis(lease, { ...h, rationale: "other" })).rejects.toThrow(/another rationale/);
    expect((await s.createHypothesis(lease, { ...h, claim: "d" })).id).not.toBe(a.id);
  });
});

describe("matching (LOOP-1's rule, ids parsed by the shared parser)", () => {
  const lead = (file: string, contract: string, fn: string): EngineLead => ({ producer: "structural", class: "access-control", lead_key: "k", file, contract, function: fn, non_production: null });
  it("matches on (file, bare contract, function name), never on the @path suffix or parameters", () => {
    const leads = leadMap([lead("x/A.sol", "A", "set")]);
    const g = side("A@x/A.sol.get(uint256)", "x/A.sol"), w = side("A@x/A.sol.set(address,uint256)", "x/A.sol");
    expect(categorise(g, w, leads).category).toBe("overlap_writer_only");
    expect(categorise(side("A@y/A.sol.get()", "y/A.sol"), side("A@y/A.sol.set()", "y/A.sol"), leads).category).toBe("brain_only");
  });
  it("a non-production file with no lead is engine_policy_excluded, and only in the pipeline view", () => {
    const g = side("A.get()", "test/A.sol"), w = side("A.set()", "test/A.sol");
    expect(categorise(g, w, leadMap([])).category).toBe("engine_policy_excluded");
    expect(categorise(g, w, leadMap([]), false).category).toBe("brain_only");
  });
  it("an id the parser cannot read is counted unparsed, never guessed", () => {
    const g = side("not an id", "a.sol");
    expect(g).toMatchObject({ parsed: false, key: null, reason: expect.any(String) });
    expect(categorise(g, side("A.set()", "a.sol"), leadMap([])).category).toBe("unparsed");
  });
});

describe("lesson verdicts: the fixed rules", () => {
  const base: LessonInputs = { l1: { v1: 0, v2: 0, dropped_without_l1_note: 0 }, l2: { v1: 0, v2: 0 }, l3: { questions_run: 0, graded_at1: 0, graded_at2: 0, disagreements: 0 },
    l5: { ids_with_path: 0, unparsed_rows: 0 }, l7: { sites: 0, sites_recorded_both: 0, sites_fewer_in_v2: 0 }, l9: { disambiguated: 0, library_ambiguous: 0 }, l10: { no_pinned_solc: 0 }, l6: { exceptions_added: 0 } };
  const v = (patch: Partial<LessonInputs>) => lessonVerdicts({ ...base, ...patch });
  it("no applicable case is 'no case', never 'helped'", () => {
    const r = v({});
    for (const k of ["L1", "L2", "L3", "L5", "L7", "L9", "L10"]) expect(r[k]?.verdict, k).toBe("no case");
  });
  it("L1", () => {
    expect(v({ l1: { v1: 2, v2: 0, dropped_without_l1_note: 0 } }).L1?.verdict).toBe("helped");
    expect(v({ l1: { v1: 2, v2: 0, dropped_without_l1_note: 1 } }).L1?.verdict).toBe("did-not-help");
    expect(v({ l1: { v1: 2, v2: 1, dropped_without_l1_note: 0 } }).L1?.verdict).toBe("did-not-help");
    expect(v({ l1: { v1: 1, v2: 2, dropped_without_l1_note: 0 } }).L1?.verdict).toBe("made-worse");
  });
  it("L2", () => {
    expect(v({ l2: { v1: 3, v2: 0 } }).L2?.verdict).toBe("helped");
    expect(v({ l2: { v1: 3, v2: 1 } }).L2?.verdict).toBe("did-not-help");
    expect(v({ l2: { v1: 1, v2: 3 } }).L2?.verdict).toBe("made-worse");
  });
  it("L3: more graded results at @2 and no graded disagreement", () => {
    expect(v({ l3: { questions_run: 5, graded_at1: 1, graded_at2: 3, disagreements: 0 } }).L3?.verdict).toBe("helped");
    expect(v({ l3: { questions_run: 5, graded_at1: 1, graded_at2: 3, disagreements: 1 } }).L3?.verdict).toBe("did-not-help");
    expect(v({ l3: { questions_run: 5, graded_at1: 2, graded_at2: 2, disagreements: 0 } }).L3?.verdict).toBe("did-not-help");
    expect(v({ l3: { questions_run: 5, graded_at1: 3, graded_at2: 2, disagreements: 0 } }).L3?.verdict).toBe("made-worse");
  });
  it("L5, L6, L7, L9, L10", () => {
    expect(v({ l5: { ids_with_path: 4, unparsed_rows: 0 } }).L5?.verdict).toBe("helped");
    expect(v({ l5: { ids_with_path: 4, unparsed_rows: 1 } }).L5?.verdict).toBe("did-not-help");
    expect(v({ l5: { ids_with_path: 0, unparsed_rows: 1 } }).L5?.verdict).toBe("did-not-help");
    expect(v({ l6: { exceptions_added: 1 } }).L6?.verdict).toBe("did-not-help");
    expect(v({ l7: { sites: 2, sites_recorded_both: 2, sites_fewer_in_v2: 0 } }).L7?.verdict).toBe("helped");
    expect(v({ l7: { sites: 2, sites_recorded_both: 1, sites_fewer_in_v2: 0 } }).L7?.verdict).toBe("did-not-help");
    expect(v({ l7: { sites: 2, sites_recorded_both: 2, sites_fewer_in_v2: 1 } }).L7?.verdict).toBe("made-worse");
    expect(v({ l9: { disambiguated: 1, library_ambiguous: 0 } }).L9?.verdict).toBe("helped");
    expect(v({ l9: { disambiguated: 1, library_ambiguous: 1 } }).L9?.verdict).toBe("did-not-help");
    expect(v({ l10: { no_pinned_solc: 3 } }).L10?.verdict).toBe("report only");
  });
});

describe("measure() on synthetic fixtures, with fake tools", () => {
  // Two copies of PauseOpen make the index name the second `PauseOpen@other/PauseOpen.sol` (the L5 form); StartByDesign once in a
  // production directory and once under test/; GateOpen gives rule H1 a question for X-TWO-CALL.
  const files = [
    fx("state2/MultiGateIndirect.sol", "contracts/MultiGateIndirect.sol"), fx("state2/InheritedLedgerLines.sol", "contracts/InheritedLedgerLines.sol"),
    fx("state2/InheritedLedger.sol", "contracts/InheritedLedger.sol"), fx("state/PauseOpen.sol", "contracts/PauseOpen.sol"), fx("state/PauseOpen.sol", "other/PauseOpen.sol"),
    fx("state/StartByDesign.sol", "contracts/StartByDesign.sol"), fx("state/StartByDesign.sol", "test/StartByDesign.sol"), fx("GateOpen.sol", "contracts/GateOpen.sol"),
  ];
  const det = (fn: string, file: string, line: number) => ({ check: "fake-check", impact: "High", confidence: "High", description: `fake ${fn}`, bugClass: "access-control",
    elements: [{ type: "function", name: fn, contract: file.includes("StartByDesign") ? "StartByDesign" : "PauseOpen", file, lines: [line] }] });
  const slitherRun: SlitherRun = { ok: true, version: "0.11.3", solcVersion: "0.8.28", args: [], inputManifestSha256: "", rawOutput: "", rawOutputSha256: "", exitCodes: [0], durationMs: 5,
    detections: [det("claim", "contracts/PauseOpen.sol", 8), det("buy", "test/StartByDesign.sol", 8), det("claim", "contracts/PauseOpen.sol", 999)], manifest: [], verified: true,
    compilations: files.map((f) => ({ path: f.path, pragmas: ["^0.8.0"], solc: "0.8.28", outcome: "compiled" as const })) };
  const calls: { seq2: SeqInput[]; seq1: SeqInput[]; two2: TwoInput[]; two1: TwoInput[] } = { seq2: [], seq1: [], two2: [], two1: [] };
  const run = (outcome: string, code: string, verified: boolean | null) => ({ experiment: "fake", policy: "fake", outcome, code, direction: null, observations: outcome === "supported" ? { deployed: true } : null,
    writer: null, guarded: null, first: null, constructor_arguments: null, libraries: null, libraries_disambiguated: false, reason: null, test_sha256: null, target_bytecode_sha256: null,
    compiler: null, tools_verified: verified, raw_output_sha256: [], seconds: 0.5 }) as never;
  const deps: Deps = {
    slither: async () => slitherRun,
    seq2: async (i) => { calls.seq2.push(i); return run("supported", "changed", true); },
    seq1: async (i) => { calls.seq1.push(i); return run("abstained", "no_creation_bytecode", null); },
    two2: async (i) => { calls.two2.push(i); return run("not_supported", "still_blocked", true); },
    two1: async (i) => { calls.two1.push(i); return run("abstained", "compile_failed", null); },
  };
  const go = () => measure({ files, snapshot: { repository: "synthetic/loop3", commit_sha: "0".repeat(40), manifest_sha256: solManifestSha256(files) }, frozenRunnerExceptions: [...LOOP3.frozen_runner_exceptions], pinnedSolc: ["0.8.28"] }, deps);

  it("records version 2's drops with their reasons: L1 by its own note, L2 derived from the documents", async () => {
    const m = await go();
    expect(m.h2.difference.dropped).toEqual(expect.arrayContaining([
      { id: "H2-open-writer-changes-condition:MultiGateIndirect.spend(uint256)<-MultiGateIndirect.setLimit(uint256):limit", reason: expect.stringMatching(/^L1/), source: "recorded_note" },
      { id: expect.stringMatching(/transferFrom.*<-.*transfer\(address,uint256\):balances$/), reason: expect.stringMatching(/^L2/), source: "derived_from_documents" },
    ]));
    expect(m.h2.difference.dropped.filter((d) => d.source === "none")).toEqual([]);
    expect(m.lessons.L1).toMatchObject({ verdict: "helped", metrics: { v1: 1, v2: 0 } });
    expect(m.lessons.L2).toMatchObject({ verdict: "helped" });
    expect(m.h2.write_sites.sites).toBeGreaterThan(0); // InheritedLedger.sol: two writes on one line (L7)
    expect(m.lessons.L7?.verdict).toBe("helped");
  });
  it("parses every Name@path id (L5) and gives the experiments bare contract names and that contract's own file", async () => {
    calls.seq2.length = 0; const m = await go();
    expect(m.lessons.L5).toMatchObject({ verdict: "helped", metrics: { unparsed_rows: 0 } });
    const other = m.rows.h2_v2.find((r) => r.guarded.contract === "PauseOpen@other/PauseOpen.sol");
    expect(other).toMatchObject({ guarded: { parsed: true, contract_name: "PauseOpen", function: "claim", file: "other/PauseOpen.sol" },
      compile: { file: "other/PauseOpen.sol", contract: "PauseOpen", writer: "PauseOpen.setPaused(bool)", guarded: "PauseOpen.claim()" } });
    expect(calls.seq2.map((c) => c.contract).every((c) => !c.includes("@") && !c.includes("."))).toBe(true);
  });
  it("matches fresh engine leads: Slither's lead on the guarded function, a lead under test/ excluded, an unanchored one dropped", async () => {
    const m = await go();
    expect(m.engines.slither).toMatchObject({ status: "tool_completed", leads: 1, non_production_excluded: 1, unanchored: 1 });
    const main = m.rows.h2_v2.find((r) => r.guarded.contract === "PauseOpen" && r.guarded.file === "contracts/PauseOpen.sol");
    expect(main?.category).toBe("overlap_guarded");
    expect(main?.engine_leads_on_guarded.map((l) => l.producer)).toContain("slither");
    expect(m.rows.h2_v2.find((r) => r.guarded.file === "test/StartByDesign.sol")?.category).toBe("engine_policy_excluded");
  });
  it("runs every H2/2 question at @2 and @1, every H1 question through X-TWO-CALL, and applies the demonstration rule with a second run", async () => {
    calls.seq2.length = 0; calls.seq1.length = 0; calls.two2.length = 0; calls.two1.length = 0;
    const m = await go();
    const ran = m.rows.h2_v2.filter((r) => r.compile).length;
    const brainOnly = m.rows.h2_v2.filter((r) => r.category === "brain_only");
    expect(brainOnly.map((r) => r.guarded.file)).toEqual(["contracts/StartByDesign.sol"]);
    expect(calls.seq1).toHaveLength(ran);
    expect(calls.seq2).toHaveLength(ran + brainOnly.length); // the second run, for Brain-only supported rows only
    expect(m.demonstration).toMatchObject({ met: true, rows: [{ id: brainOnly[0]!.id }] });
    expect(brainOnly[0]).toMatchObject({ deterministic: true, second_run_at2: { outcome: "supported" } });
    expect(m.h1.questions).toBeGreaterThan(0);
    expect(calls.two2).toHaveLength(m.rows.h1.filter((r) => r.compile).length);
    expect(m.experiments.two_call.by_outcome_at2).toMatchObject({ not_supported: calls.two2.length });
    expect(m.lessons.L3).toMatchObject({ verdict: "helped", metrics: { questions_run: ran, graded_at1: 0, graded_at2: ran } });
    expect(m.lessons.L6?.verdict).toBe("helped");
    expect(() => JSON.stringify(m)).not.toThrow();
  });
  it("a nondeterministic second run does not meet the demonstration rule", async () => {
    let n = 0;
    const flaky: Deps = { ...deps, seq2: async () => (n++ % 2 === 0 ? run("supported", "changed", true) : run("not_supported", "no_change", true)) };
    const m = await measure({ files: [fx("state/StartByDesign.sol", "contracts/StartByDesign.sol")], snapshot: { repository: "synthetic/loop3", commit_sha: "0".repeat(40), manifest_sha256: "0".repeat(64) },
      frozenRunnerExceptions: [], pinnedSolc: ["0.8.28"] }, { ...flaky, slither: async () => ({ ok: false, failure: { code: "tool_unavailable", detail: "fake" }, durationMs: 0 }) });
    expect(m.rows.h2_v2[0]).toMatchObject({ category: "brain_only", deterministic: false });
    expect(m.demonstration.met).toBe(false);
    expect(m.engines.slither).toMatchObject({ status: "abstained", leads: 0 });
  });
});
