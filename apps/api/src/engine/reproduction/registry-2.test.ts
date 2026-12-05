import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import "../tools/tool-host/register.js";
import { verifiedTools } from "../tools/tools-image.js";
import { anchorsOf, type Lead } from "../../../../../scripts/brain-cycle/foundry.js";
import { anchorsOf2, templateClass2 } from "../../../../../scripts/brain-cycle/foundry-2.js";
import { reGuard, reTransfer } from "../../../../../scripts/calibration/mutate.js";
import { routeClass2, runTemplateReproduction2 } from "./candidate-2.js";
import { derive2 } from "./derive-2.js";
import { preregistrationDigest, REGISTRY_SHA256, TEMPLATES } from "./registry.js";
import { CHEATCODE_ALLOW_2, FROZEN_FILES_SHA256, preregistrationDigest2, REGISTRY_2_SHA256, TEMPLATES_2 } from "./registry-2.js";
import { authorTest2, cheatcodeViolations2, RE_OBSERVATIONS, RE_TEMPLATE_ID, templateFor2 } from "./template-author-2.js";
import { authorTest, type AbiEntry } from "./template-author.js";

const ROOT = join(__dirname, "..", "..", "..", "..", "..");
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const fn = (name: string, inputs: string[] = [], mut = "nonpayable", outputs: string[] = []): AbiEntry => ({ type: "function", name, inputs: inputs.map((type) => ({ type })), outputs: outputs.map((type) => ({ type })), stateMutability: mut });
const input = (abi: AbiEntry[], anchor = "withdraw", cls = "reentrancy") => ({ anchor: { file: "R.sol", contract: "R", function: anchor }, cls, artefact: { abi, bytecode: "6080", compiler: "solc 0.4.26" } });

describe("B10 registry 2: frozen files and hashes", () => {
  it("every frozen file is byte-identical to its recorded sha256", () => {
    for (const [f, want] of Object.entries(FROZEN_FILES_SHA256)) expect({ f, got: sha(readFileSync(join(ROOT, f))) }).toEqual({ f, got: want });
  });
  it("re-exports the frozen templates unchanged and adds only T-RE-CALLBACK@1", () => {
    for (const [k, t] of Object.entries(TEMPLATES)) expect(TEMPLATES_2[k]).toBe(t);
    expect(Object.keys(TEMPLATES_2).filter((k) => !(k in TEMPLATES))).toEqual([RE_TEMPLATE_ID]);
    expect(TEMPLATES).not.toHaveProperty(RE_TEMPLATE_ID);
    for (const o of TEMPLATES_2[RE_TEMPLATE_ID]!.outcomes) expect(o).not.toMatch(/-> contradicts/);
  });
  it("has its own registry sha256 and preregistration digest, distinct from the frozen ones", () => {
    expect(REGISTRY_2_SHA256).toMatch(/^[0-9a-f]{64}$/); expect(REGISTRY_2_SHA256).not.toBe(REGISTRY_SHA256);
    expect(preregistrationDigest2()).toMatch(/^[0-9a-f]{64}$/); expect(preregistrationDigest2()).not.toBe(preregistrationDigest());
    expect(preregistrationDigest2()).toBe(preregistrationDigest2());
  });
  it("is imported only by the candidate path (no production, workflow or frozen brain-cycle importer)", () => {
    const allowed = new Set(["apps/api/src/engine/reproduction/registry-2.ts", "apps/api/src/engine/reproduction/template-author-2.ts", "apps/api/src/engine/reproduction/derive-2.ts",
      "apps/api/src/engine/reproduction/candidate-2.ts", "apps/api/src/engine/reproduction/registry-2.test.ts", "scripts/brain-cycle/foundry-2.ts",
      // registry 3 (B10, constructor arguments) builds on registry 2; it is candidate-only itself (registry-3.test.ts checks its importers)
      "apps/api/src/engine/reproduction/registry-3.ts", "apps/api/src/engine/reproduction/template-author-3.ts", "apps/api/src/engine/reproduction/derive-3.ts",
      "apps/api/src/engine/reproduction/candidate-3.ts", "apps/api/src/engine/reproduction/registry-3.test.ts"]);
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); if (n === "node_modules" || n.startsWith(".")) return []; return statSync(p).isDirectory() ? walk(p) : /\.(ts|mts|js|mjs)$/.test(n) ? [p] : []; });
    const importers = [...walk(join(ROOT, "apps")), ...walk(join(ROOT, "scripts"))].map((p) => relative(ROOT, p))
      .filter((p) => /(registry-2|template-author-2|derive-2|candidate-2|foundry-2)\.js["']/.test(readFileSync(join(ROOT, p), "utf8")));
    expect(importers.filter((p) => !allowed.has(p))).toEqual([]);
  });
});

describe("B10 T-RE-CALLBACK@1: authoring (pure)", () => {
  it("refuses the lead's claim, rationale or lines (the frozen input contract)", () => {
    expect(authorTest2({ ...input([fn("deposit", [], "payable"), fn("withdraw")]), claim: "x", lines: [3] } as never)).toMatchObject({ ok: false, code: "input_invalid", reason: expect.stringMatching(/claim, lines/) });
  });
  it("no-input anchor with a payable no-input credit function", () => {
    const r = authorTest2(input([fn("getBalance", ["address"], "view", ["uint256"]), fn("addToBalance", [], "payable"), fn("withdrawBalance")], "withdrawBalance")); if (!r.ok) throw new Error(r.reason);
    expect(r.template.id).toBe(RE_TEMPLATE_ID); expect(r.observations).toEqual([...RE_OBSERVATIONS]);
    expect(r.facts_used).toMatchObject({ anchor: "withdrawBalance()", credit_functions: ["addToBalance()"], reentry_depth: 2, anchor_payable: false });
    const c = r.files[0]!.content;
    expect(c).toMatch(/contract ReentrantReceiver/); expect(c).toMatch(/bytes4\(keccak256\("withdrawBalance\(\)"\)\)\); \}/);
    expect(c).toMatch(/IActor\(who\)\.act\(t, _creditFor0\(who, CREDIT\), CREDIT\); _call\(HONEST, t, _creditFor0\(HONEST, 2 ether\), 2 ether\);/);
    expect(c).toMatch(/hex"6080"/); expect(c).toMatch(/vm\.warp\(1700000000\)/);
    for (const o of RE_OBSERVATIONS) { expect(c).toContain(`function test_${o}_yes()`); expect(c).toContain(`function test_${o}_no()`); }
    expect(cheatcodeViolations2(c)).toEqual([]); expect(r.facts_used["cheatcodes"]).toEqual(["deal", "etch", "prank", "revertToState", "snapshotState", "warp"].filter((x) => c.includes(`vm.${x}(`)));
  });
  it("uint256 anchor (the credit amount) and an address-taking credit function (the caller)", () => {
    const r = authorTest2(input([fn("donate", ["address"], "payable"), fn("balanceOf", ["address"], "view", ["uint256"]), fn("withdraw", ["uint256"])])); if (!r.ok) throw new Error(r.reason);
    const c = r.files[0]!.content;
    expect(c).toMatch(/_anchorFor\(address who, uint256 amt\) internal pure returns \(bytes memory\) \{ who; amt; return abi\.encodeWithSelector\(bytes4\(keccak256\("withdraw\(uint256\)"\)\), amt\); \}/);
    expect(c).toMatch(/_creditFor0\(address who, uint256 amt\) .*keccak256\("donate\(address\)"\)\), who\); \}/);
    expect(r.facts_used).toMatchObject({ credit_functions: ["donate(address)"] });
  });
  it("payable anchor (called with value 0), several credit functions, small ints, bool and bytesN covered", () => {
    const r = authorTest2(input([fn("a", [], "payable"), fn("b", ["uint8", "bool", "bytes4"], "payable"), fn("withdraw", ["address", "uint256"], "payable"), fn("x", ["string"], "payable")])); if (!r.ok) throw new Error(r.reason);
    expect(r.facts_used).toMatchObject({ anchor_payable: true, credit_functions: ["a()", "b(uint8,bool,bytes4)"] });
    const c = r.files[0]!.content;
    expect(c).toMatch(/uint256 internal constant CREDITS = 2;/); expect(c).toMatch(/uint8\(1\), true, bytes4\(hex"01010101"\)/);
    expect(c).toMatch(/r\.act\(t, _anchorFor\(address\(r\), CREDIT\), 0\)/);
  });
  it("abstains: constructor parameters, missing / overloaded / view anchor, uncovered parameter, no credit function, no bytecode", () => {
    const pay = fn("deposit", [], "payable");
    expect(authorTest2(input([{ type: "constructor", inputs: [{ type: "address" }] }, pay, fn("withdraw")]))).toMatchObject({ ok: false, code: "unsupported_by_model", reason: expect.stringMatching(/constructor/) });
    expect(authorTest2(input([pay, fn("other")]))).toMatchObject({ ok: false, code: "unsupported_by_model", reason: expect.stringMatching(/no external function withdraw/) });
    expect(authorTest2(input([pay, fn("withdraw"), fn("withdraw", ["uint256"])]))).toMatchObject({ ok: false, code: "unsupported_by_model", reason: expect.stringMatching(/overloaded/) });
    expect(authorTest2(input([pay, fn("withdraw", [], "view")]))).toMatchObject({ ok: false, code: "unsupported_by_model", reason: expect.stringMatching(/view/) });
    expect(authorTest2(input([pay, fn("withdraw", ["uint256[]"])]))).toMatchObject({ ok: false, code: "unsupported_by_model", reason: expect.stringMatching(/uint256\[\]/) });
    expect(authorTest2(input([fn("deposit", ["bytes"], "payable"), fn("withdraw")]))).toMatchObject({ ok: false, code: "unsupported_by_model", reason: expect.stringMatching(/credit/) });
    expect(authorTest2(input([fn("withdraw", [], "payable")]))).toMatchObject({ ok: false, code: "unsupported_by_model", reason: expect.stringMatching(/credit/) });
    expect(authorTest2({ ...input([pay, fn("withdraw")]), artefact: { abi: [pay, fn("withdraw")], bytecode: "", compiler: "solc 0.4.26" } })).toMatchObject({ ok: false, code: "input_invalid" });
  });
  it("the candidate allow-list is the frozen one plus warp only", () => {
    expect([...CHEATCODE_ALLOW_2]).toEqual(["deal", "prank", "etch", "snapshotState", "revertToState", "load", "warp"]);
    expect(cheatcodeViolations2("vm.ffi(x); vm.warp(1);")).toEqual(["ffi"]);
  });
});

describe("B10 routing: reentrancy to registry 2, every other class to the frozen templates", () => {
  it("routeClass2 / templateFor2", () => {
    expect(routeClass2("reentrancy")).toEqual({ cls: "reentrancy", template: RE_TEMPLATE_ID, registry: "registry-2" });
    expect(routeClass2("access-control")).toEqual({ cls: "access-control", template: "T-AC-ROLE@1", registry: "frozen" });
    expect(routeClass2("unchecked-call")).toEqual({ cls: "unchecked-call", template: "T-UC-SEND@1", registry: "frozen" });
    expect(routeClass2("arithmetic")).toEqual({ cls: "integer-overflow", template: "T-OVF-WRAP@1", registry: "frozen" });
    expect(routeClass2("weak-randomness")).toBeNull(); expect(templateFor2("tx-origin")).toBeNull();
  });
  it("a frozen class gets the frozen author's output, byte for byte", () => {
    const owner = fn("owner", [], "view", ["address"]);
    for (const [cls, abi, f] of [["access-control", [fn("Stake", [], "payable"), fn("withdraw"), owner], "Stake"], ["unchecked-call", [fn("deposit", [], "payable"), fn("withdraw")], "withdraw"], ["integer-overflow", [fn("add", ["uint256"])], "add"]] as const) {
      expect(authorTest2(input([...abi], f, cls))).toEqual(authorTest(input([...abi], f, cls)));
    }
    expect(authorTest(input([fn("deposit", [], "payable"), fn("withdraw")]))).toMatchObject({ ok: false, code: "no_template" }); // the frozen author still has no reentrancy template
  });
  it("leads: the frozen cycle leaves reentrancy unrunnable; the candidate path anchors it", () => {
    const leads: Lead[] = [
      { source: "slither", contract: "R", function: "withdrawBalance", engine_class: "reentrancy", note: "detector reentrancy-eth" },
      { source: "structural", contract: "R", function: "withdrawBalance", engine_class: "reentrancy", note: "finding at line 24" },
      { source: "slither", contract: "R", function: "send", engine_class: "unchecked-call", note: "detector unchecked-send" },
      { source: "slither", contract: "R", function: "f", engine_class: "weak-randomness", note: "detector weak-prng" },
      { source: "apex", contract: "R", function: "g", engine_class: "apex-value", note: "invariant x (unvalidated)" },
    ];
    const frozen = anchorsOf(leads); const cand = anchorsOf2(leads);
    expect(frozen.unrunnable.map((u) => u.engine_class).sort()).toEqual(["reentrancy", "reentrancy", "weak-randomness"]);
    expect(cand.unrunnable.map((u) => u.engine_class)).toEqual(["weak-randomness"]);
    expect(cand.anchors.map((a) => `${a.function}:${a.cls}:${a.leads.length}`)).toEqual(["g:access-control:1", "send:unchecked-call:1", "withdrawBalance:reentrancy:2"]);
    const same = (x: typeof frozen.anchors) => x.filter((a) => a.cls !== "reentrancy");
    expect(same(cand.anchors)).toEqual(same(frozen.anchors));
    expect(templateClass2("reentrancy")).toBe("reentrancy");
  });
});

describe("B10 derivation (derive2)", () => {
  const T = TEMPLATES_2[RE_TEMPLATE_ID]!; const names = [...RE_OBSERVATIONS];
  const res = (o: Record<string, boolean | null>) => names.flatMap((n) => [{ test: `T::test_${n}_yes()`, passed: o[n] === true, reason: null }, { test: `T::test_${n}_no()`, passed: o[n] === false, reason: null }]);
  const vuln = { deployed: true, honestPaid: true, mech: true, reentered: true, innerReverted: false, extra: true, profit: true };
  const d = (o: Record<string, boolean | null>, verified = true) => derive2(T, res(o), res(o), names, { toolsVerified: verified });
  it("supports only when re-entry completes and extra value moves; every other path is weakens or inconclusive", () => {
    expect(d(vuln)).toMatchObject({ outcome: "supports", code: "oracle_fired", effectTier: "loss" });
    expect(d({ ...vuln, profit: false })).toMatchObject({ outcome: "supports", effectTier: "state_change" });
    expect(d(vuln, false)).toMatchObject({ outcome: "inconclusive", code: "tool_unverified" });
    expect(d({ ...vuln, reentered: false, innerReverted: true, extra: false, profit: false })).toMatchObject({ outcome: "weakens", code: "mechanism_rejected_by_contract" });
    expect(d({ ...vuln, mech: false, reentered: false, extra: false, profit: false })).toMatchObject({ outcome: "weakens", code: "mechanism_rejected_by_contract" });
    expect(d({ ...vuln, reentered: false, extra: false, profit: false })).toMatchObject({ outcome: "weakens", code: "consequence_not_demonstrated" });
    expect(d({ ...vuln, extra: false, profit: false })).toMatchObject({ outcome: "weakens", code: "consequence_not_demonstrated" });
    expect(d({ ...vuln, honestPaid: false })).toMatchObject({ outcome: "inconclusive", code: "attack_not_executed" });
    expect(d({ ...vuln, deployed: false })).toMatchObject({ outcome: "inconclusive", code: "harness_failed" });
    expect(d({ ...vuln, extra: null })).toMatchObject({ outcome: "inconclusive", code: "harness_failed" });
    expect(derive2(T, res(vuln), res({ ...vuln, extra: false }), names, { toolsVerified: true })).toMatchObject({ outcome: "inconclusive", code: "non_deterministic" });
  });
  it("frozen templates derive through the frozen derive", () => {
    const A = TEMPLATES["T-AC-ROLE@1"]!; const n = ["deployed", "setupOk", "mech", "state", "priv", "noopPriv", "cprivAnchor", "cprivProbe", "profit"];
    const o = { deployed: true, setupOk: true, mech: true, state: true, priv: true, noopPriv: false, cprivAnchor: true, cprivProbe: true, profit: false };
    const r = n.flatMap((x) => [{ test: `T::test_${x}_yes()`, passed: (o as Record<string, boolean>)[x] === true, reason: null }, { test: `T::test_${x}_no()`, passed: (o as Record<string, boolean>)[x] === false, reason: null }]);
    expect(derive2(A, r, r, n, { toolsVerified: true })).toMatchObject({ outcome: "supports", effectTier: "control" });
  });
});

/**
 * One REAL development run (pinned forge and solc 0.4.26, in the sandbox): SmartBugs-curated `reentrancy-simple` from the library store
 * and its two N-13 mutation-fixed twins (RE-GUARD, RE-TRANSFER), regenerated by the N-13 generator and checked against the sha256 in
 * eval/brief/N-13/controls.json. The anchor is the labelled function (N-11 labels); the author sees only the anchor, class and ABI.
 */
const tools = verifiedTools();
const LIB = "/root/.cache/agentsmith-library/entries/sb-reentrancy-reentrancy-simple/vulnerable.sol";
describe.skipIf(!tools.ok || process.getuid?.() !== 0 || !tools.forgeStdSrc || !existsSync(LIB))("B10 T-RE-CALLBACK@1 on a dev library pair (REAL forge)", () => {
  it("reentrancy-simple: vulnerable -> supports (loss); RE-GUARD twin and RE-TRANSFER twin -> weakens (mechanism rejected)", async () => {
    const v = readFileSync(LIB, "utf8");
    const label = (JSON.parse(readFileSync(join(ROOT, "eval/brief/N-11/labels.json"), "utf8")) as { labels: Record<string, { lines: number[]; functions: string[] }> }).labels["sb-reentrancy-reentrancy-simple"]!;
    const controls = (JSON.parse(readFileSync(join(ROOT, "eval/brief/N-13/controls.json"), "utf8")) as { controls: Array<{ from_entry: string; kind: string; vulnerable_sha256: string; fixed_sha256: string }> }).controls.filter((c) => c.from_entry === "sb-reentrancy-reentrancy-simple");
    const guard = reGuard(v, label)!.text; const transfer = reTransfer(v)!.text;
    expect(sha(v)).toBe(controls[0]!.vulnerable_sha256);
    expect(sha(guard)).toBe(controls.find((c) => c.kind === "RE-GUARD")!.fixed_sha256); expect(sha(transfer)).toBe(controls.find((c) => c.kind === "RE-TRANSFER")!.fixed_sha256);
    const run = (text: string) => runTemplateReproduction2({ files: [{ path: "R.sol", content: Buffer.from(text) }], anchor: { file: "R.sol", contract: "Reentrance", function: label.functions[0]! }, cls: "reentrancy", image: tools.ok ? tools : (undefined as never) });
    const [rv, rg, rt] = [await run(v), await run(guard), await run(transfer)];
    console.log("B10 dev run:", JSON.stringify([rv, rg, rt].map((r) => ({ status: r.status, derived: r.derived, verified: r.forge?.verified, solc: r.compile && "solc" in r.compile ? r.compile.solc : null, test_sha256: r.author.test_sha256 }))));
    expect(rv.author).toMatchObject({ template: RE_TEMPLATE_ID, registry_sha256: REGISTRY_2_SHA256 });
    expect(rv.derived).toMatchObject({ outcome: "supports", effectTier: "loss", observations: { reentered: true, extra: true } });
    expect(rg.derived).toMatchObject({ outcome: "weakens", code: "mechanism_rejected_by_contract", observations: { mech: true, reentered: false, innerReverted: true } });
    expect(rt.derived).toMatchObject({ outcome: "weakens", code: "mechanism_rejected_by_contract", observations: { mech: false, honestPaid: true } });
  }, 300_000);
});
