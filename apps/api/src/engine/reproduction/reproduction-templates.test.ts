import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import "../tools/tool-host/register.js";
import { verifiedTools } from "../tools/tools-image.js";
import { derive, observe } from "./derive.js";
import { CHEATCODE_ALLOW, ORACLES, REGISTRY_SHA256, TEMPLATES } from "./registry.js";
import { compileTarget, runTemplateReproduction } from "./run-template.js";
import { ALLOWED_INPUT_FIELDS, authorTest, cheatcodeViolations, FORBIDDEN_INPUT_FIELDS, type AbiEntry } from "./template-author.js";

const fn = (name: string, o: Partial<AbiEntry> = {}): AbiEntry => ({ type: "function", name, inputs: [], outputs: [], stateMutability: "nonpayable", ...o });
const art = (abi: AbiEntry[]) => ({ abi, bytecode: "6080", compiler: "solc 0.4.26" });

describe("C4 stage 4: preregistered templates (pure parts)", () => {
  it("the author's input admits only the allowed fields; nothing the generator wrote can be passed", () => {
    expect([...ALLOWED_INPUT_FIELDS]).toEqual(["anchor", "cls", "artefact"]);
    for (const f of FORBIDDEN_INPUT_FIELDS) expect(ALLOWED_INPUT_FIELDS as readonly string[]).not.toContain(f);
    const r = authorTest({ anchor: { file: "a.sol", contract: "A", function: "f" }, cls: "access-control", artefact: art([]), claim: "x", rationale: "y" } as never);
    expect(r).toMatchObject({ ok: false, code: "input_invalid", reason: expect.stringMatching(/claim, rationale/) });
  });
  it("abstains before writing anything when the template does not apply", () => {
    const a = (cls: string, abi: AbiEntry[], f = "f") => authorTest({ anchor: { file: "a.sol", contract: "A", function: f }, cls, artefact: art(abi) });
    expect(a("reentrancy", [fn("f")])).toMatchObject({ ok: false, code: "no_template" });
    expect(a("access-control", [fn("f", { inputs: [{ type: "uint256" }] }), fn("owner", { stateMutability: "view", outputs: [{ type: "address" }] })])).toMatchObject({ ok: false, code: "unsupported_by_model" });
    expect(a("access-control", [fn("f")])).toMatchObject({ ok: false, code: "unsupported_by_model", reason: expect.stringMatching(/role getter/) });
    expect(a("unchecked-call", [fn("f")])).toMatchObject({ ok: false, code: "unsupported_by_model", reason: expect.stringMatching(/credit/) });
    expect(a("access-control", [{ type: "constructor", inputs: [{ type: "address" }] }, fn("f"), fn("owner", { stateMutability: "view", outputs: [{ type: "address" }] })])).toMatchObject({ ok: false, code: "unsupported_by_model", reason: expect.stringMatching(/constructor/) });
    expect(a("access-control", [fn("g")])).toMatchObject({ ok: false, code: "unsupported_by_model", reason: expect.stringMatching(/no external function f/) });
  });
  it("generated tests use only allow-listed cheatcodes; a forbidden one is detected", () => {
    const r = authorTest({ anchor: { file: "a.sol", contract: "A", function: "Stake" }, cls: "access-control", artefact: art([fn("Stake", { stateMutability: "payable" }), fn("withdraw"), fn("owner", { stateMutability: "view", outputs: [{ type: "address" }] })]) });
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(cheatcodeViolations(r.files[0]!.content)).toEqual([]);
    expect(r.facts_used).toMatchObject({ role_getters: ["owner()"], probes: ["withdraw()"], anchor_payable: true, source: "compiler ABI of the sealed snapshot's file" });
    expect(cheatcodeViolations("vm.ffi(x); vm.readFile(p); vm.deal(a, 1);")).toEqual(["ffi", "readFile"]);
    expect([...CHEATCODE_ALLOW]).not.toContain("ffi");
  });
  it("the derivation: broken pairs are harness failures, controls gate, non-firing is at most weakens, unverified tools never support", () => {
    const T = TEMPLATES["T-AC-ROLE@1"]!; const names = ["deployed", "setupOk", "mech", "state", "priv", "noopPriv", "cprivAnchor", "cprivProbe", "profit"];
    const res = (o: Record<string, boolean | null>) => names.flatMap((n) => [{ test: `T::test_${n}_yes()`, passed: o[n] === true, reason: null }, { test: `T::test_${n}_no()`, passed: o[n] === false, reason: null }]);
    const base = { deployed: true, setupOk: true, mech: true, state: true, priv: false, noopPriv: false, cprivAnchor: true, cprivProbe: true, profit: false };
    const d = (o: Record<string, boolean | null>, verified = true) => derive(T, res(o), res(o), names, { toolsVerified: verified });
    expect(d(base)).toMatchObject({ outcome: "weakens", code: "consequence_not_demonstrated" });
    expect(d({ ...base, priv: true })).toMatchObject({ outcome: "supports", effectTier: "control" });
    expect(d({ ...base, priv: true }, false)).toMatchObject({ outcome: "inconclusive", code: "tool_unverified" });
    expect(d({ ...base, mech: false })).toMatchObject({ outcome: "weakens", code: "mechanism_rejected_by_contract" });
    expect(d({ ...base, mech: false, cprivAnchor: false })).toMatchObject({ outcome: "inconclusive", code: "attack_not_executed" });
    expect(d({ ...base, noopPriv: true })).toMatchObject({ outcome: "inconclusive", code: "oracle_fires_in_control" });
    expect(d({ ...base, deployed: false })).toMatchObject({ outcome: "inconclusive", code: "harness_failed" });
    expect(d({ ...base, state: null })).toMatchObject({ outcome: "inconclusive", code: "harness_failed" });
    expect(derive(T, res({ ...base, priv: true }), res(base), names, { toolsVerified: true })).toMatchObject({ outcome: "inconclusive", code: "non_deterministic" });
    expect(observe([{ test: "x::test_a_yes()", passed: true, reason: null }, { test: "x::test_a_no()", passed: true, reason: null }], ["a"])).toEqual({ a: null });
    for (const t of Object.values(TEMPLATES)) for (const outcome of t.outcomes) expect(outcome).not.toMatch(/-> contradicts/);
  });
  it("from a recorded lead key the author gets only file, contract, function name and class: no line, mechanism or pointer", async () => {
    const { authorAnchor } = await import("./steps.js");
    const got = authorAnchor({ facts: { file: "a/K.sol", line: 22, mechanism_lines: [22], written: ["owner"] } as never, anchor: { class: "access-control", contract: "CEOThrone", function: "Stake()", mechanism: ["write:owner@Stake()#0"] } as never });
    expect(got).toEqual({ anchor: { file: "a/K.sol", contract: "CEOThrone", function: "Stake" }, cls: "access-control" });
    expect(JSON.stringify(got)).not.toMatch(/22|owner|mechanism/);
  });
  it("measurement-only oracles are marked as never evidence; the registry is hashed", () => {
    expect(ORACLES["O-WRAP@1"]!.evidence).toBe(false); expect(ORACLES["O-PROFIT-NET@1"]!.evidence).toBe(false); expect(TEMPLATES["T-OVF-WRAP@1"]!.useAs).toBe("measurement");
    expect(REGISTRY_SHA256).toMatch(/^[0-9a-f]{64}$/);
  });
});

/**
 * C-TWIN QUALIFICATION on real Foundry (proposal section 8): each template must fire on its self-authored vulnerable fixture and not
 * on its fixed twin before it is used on a target. Runs only where a verified tools image and the sandbox are available.
 */
const tools = verifiedTools();
const Q = join(__dirname, "testing", "qualification");
const files = readdirSync(Q).filter((f) => f.endsWith(".sol")).map((f) => ({ path: f, content: readFileSync(join(Q, f)) }));
const q = (file: string, contract: string, fnName: string, cls: string) => runTemplateReproduction({ files, anchor: { file, contract, function: fnName }, cls, image: tools.ok ? tools : (undefined as never) });
describe.skipIf(!tools.ok || process.getuid?.() !== 0 || !tools.forgeStdSrc)("C4 stage 4: template qualification on fixtures (REAL forge, pinned 0.4.26 bytecode)", () => {
  it("T-AC-ROLE@1: vulnerable -> supports (control); guarded twin -> weakens (rejected by the contract); shadowed owner -> weakens (consequence not demonstrated)", async () => {
    const v = await q("AcVuln.sol", "AcVuln", "Stake", "access-control"); const s = await q("AcSafe.sol", "AcSafe", "Stake", "access-control"); const sh = await q("AcShadow.sol", "AcShadow", "Stake", "access-control");
    console.log("qualification T-AC-ROLE:", JSON.stringify([v.derived, s.derived, sh.derived]));
    expect(v.derived).toMatchObject({ outcome: "supports", effectTier: "control" });
    expect(s.derived).toMatchObject({ outcome: "weakens", code: "mechanism_rejected_by_contract" });
    expect(sh.derived).toMatchObject({ outcome: "weakens", code: "consequence_not_demonstrated", observations: { state: true, priv: false, profit: false } });
  }, 300_000);
  it("T-UC-SEND@1: vulnerable -> supports (loss); checked twin -> weakens (rejected by the contract)", async () => {
    const v = await q("UcVuln.sol", "UcVuln", "withdraw", "unchecked-call"); const s = await q("UcSafe.sol", "UcSafe", "withdraw", "unchecked-call");
    console.log("qualification T-UC-SEND:", JSON.stringify([v.derived, s.derived]));
    expect(v.derived).toMatchObject({ outcome: "supports", effectTier: "loss" });
    expect(s.derived).toMatchObject({ outcome: "weakens", code: "mechanism_rejected_by_contract" });
  }, 300_000);
  it("T-OVF-WRAP@1 (measurement only): vulnerable -> fired; checked twin -> not fired", async () => {
    const v = await q("OvfVuln.sol", "OvfVuln", "add", "integer-overflow"); const s = await q("OvfSafe.sol", "OvfSafe", "add", "integer-overflow");
    console.log("qualification T-OVF-WRAP:", JSON.stringify([v.derived, s.derived]));
    expect(v.derived).toMatchObject({ outcome: "measurement", fired: true });
    expect(s.derived?.fired).not.toBe(true);
  }, 300_000);
});

/**
 * usx-investigation-1 blocker (regression): the reproducer compiled the anchor's file with no dependency sources and no remappings, so a
 * target importing through a remapping (every USX contract: `@openzeppelin/...`) never compiled and every lead abstained before any
 * template was tried. With the run's compile context (dependency files + usable remappings) the same target compiles.
 */
describe.skipIf(!tools.ok || process.getuid?.() !== 0)("template reproducer: the run's dependency compile context (REAL pinned solc)", () => {
  it("a target importing through a remapping compiles only with the context", async () => {
    const own = [{ path: "src/T.sol", content: Buffer.from(`// SPDX-License-Identifier: MIT\npragma solidity 0.8.30;\nimport {L} from "@dep/L.sol";\ncontract T { function f() external pure returns (uint256) { return L.one(); } }\n`) }];
    const dependencyFiles = [{ path: "lib/dep/src/L.sol", content: Buffer.from(`// SPDX-License-Identifier: MIT\npragma solidity ^0.8.0;\nlibrary L { function one() internal pure returns (uint256) { return 1; } }\n`) }];
    const image = tools.ok ? tools : (undefined as never);
    const without = await compileTarget({ files: own, path: "src/T.sol", contract: "T", image });
    expect(without.ok).toBe(false);
    const withCtx = await compileTarget({ files: own, path: "src/T.sol", contract: "T", image, context: { dependencyFiles, remappings: ["@dep/=lib/dep/src/"] } });
    expect(withCtx.ok).toBe(true); if (withCtx.ok) { expect(withCtx.solc).toBe("0.8.30"); expect(withCtx.args.slice(0, 1)).toEqual(["@dep/=lib/dep/src/"]); expect(withCtx.bytecode.length).toBeGreaterThan(10); }
  }, 120_000);
});
