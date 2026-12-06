import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RULES, RULE_BY_ID, type TechniqueClass } from "./catalogue.js";
import { generateHarness } from "./harness.js";
import { counterexampleOf, echidnaConfig, medusaConfig, pickSolc, sandboxScript, verdictOf, DEFAULT_CAMPAIGN } from "./run.js";
import { bindCtor, fuzzArg, selectOne, selectRules } from "./select.js";
import { abiType, indexProject, loadSurface } from "./surface.js";

/**
 * RULES-1 unit tests: pure (no fuzzer, no compiler). The catalogue's provenance (MODERN-LIB ids, study window), rule selection on the
 * fixture pairs, constructor binding, harness generation and the output parsers. The tool runs are in fuzz-rules-e2e.test.ts.
 */
const FIX = join(__dirname, "fixtures");
const ROOT = join(__dirname, "..", "..", "..", "..", "..");
const ML = JSON.parse(readFileSync(join(ROOT, "eval", "brief", "RULES-1", "modern-lib-ids.json"), "utf8")) as { entries: Array<{ id: string; date: string; technique_class: string }> };
const PAIRS = JSON.parse(readFileSync(join(FIX, "fixtures.json"), "utf8")).pairs as Array<{ rule: string; vulnerable: { file: string; contract: string }; fixed: { file: string; contract: string } }>;
const IDX = indexProject(FIX);
const surface = (c: string) => loadSurface(FIX, c, undefined, IDX);

describe("RULES-1 catalogue", () => {
  it("has 23 rules with unique ids, unique slugs that are valid Solidity identifiers, and a statement and shape for each", () => {
    expect(RULES).toHaveLength(23);
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
    expect(new Set(RULES.map((r) => r.slug)).size).toBe(RULES.length);
    for (const r of RULES) {
      expect(r.id).toMatch(/^R\d\d$/); expect(r.slug).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(r.statement.length).toBeGreaterThan(40); expect(r.appliesWhen.length).toBeGreaterThan(20);
    }
  });
  it("cites only MODERN-LIB entries that exist and are dated 2023-01-01..2025-12-31 (TSK decision 29: nothing from 2026 builds a rule)", () => {
    const known = new Map(ML.entries.map((e) => [e.id, e]));
    for (const r of RULES) {
      expect(r.entries.length, r.id).toBeGreaterThan(0);
      for (const id of r.entries) {
        const e = known.get(id); expect(e, `${r.id} cites ${id}`).toBeDefined();
        expect(e!.date >= "2023-01-01" && e!.date <= "2025-12-31", `${id} ${e!.date}`).toBe(true);
      }
    }
    for (const e of ML.entries) expect(e.date <= "2025-12-31").toBe(true);
  });
  it("uses only technique classes MODERN-LIB defines, and covers the priority classes", () => {
    const classes = new Set(ML.entries.map((e) => e.technique_class));
    for (const r of RULES) expect(classes.has(r.class), `${r.id} ${r.class}`).toBe(true);
    const covered = new Set(RULES.map((r) => r.class));
    for (const c of ["vault-share-inflation", "precision-rounding", "oracle-manipulation", "callback-trust", "arbitrary-call", "solvency-liquidation", "reentrancy", "read-only-reentrancy", "access-control-initializer"] as TechniqueClass[]) expect(covered.has(c), c).toBe(true);
  });
  it("every rule has a vulnerable and a fixed fixture", () => {
    expect(PAIRS.map((p) => p.rule).sort()).toEqual(RULES.map((r) => r.id).sort());
  });
});

describe("RULES-1 surface and type normalisation", () => {
  it("normalises declared types to ABI types; unknown user types are unsupported, not guessed", () => {
    const names = new Set(["IERC20", "Vault"]);
    expect(abiType("uint", names)).toBe("uint256");
    expect(abiType("address payable", names)).toBe("address");
    expect(abiType("IERC20", names)).toBe("address");
    expect(abiType("uint256 [ ]", names)).toBe("uint256[]");
    expect(abiType("bytes32", names)).toBe("bytes32");
    expect(abiType("MyStruct", names)).toBeNull();
  });
  it("lists public state-variable getters, mapping getters included, with their key types", () => {
    const s = surface("RewardsBatch");
    expect(s.functions.find((f) => f.name === "entitlement")?.signature).toBe("entitlement(address,uint256)");
    expect(s.functions.find((f) => f.name === "claim")?.signature).toBe("claim(uint256[])");
    expect(s.functions.find((f) => f.name === "owner")?.origin).toBe("getter");
  });
});

describe("RULES-1 selection", () => {
  it("each rule applies to BOTH its vulnerable and its fixed fixture (the pair differs in the bug, not the shape)", () => {
    for (const p of PAIRS) {
      for (const side of ["vulnerable", "fixed"] as const) {
        const s = surface(p[side].contract); const sel = selectOne(RULE_BY_ID.get(p.rule)!, s, bindCtor(s));
        expect(sel.applicable, `${p.rule} on ${p[side].contract}: ${sel.missing.join("; ")}`).toBe(true);
      }
    }
  });
  it("does not apply rules whose shape is absent, and says why", () => {
    const vn = selectRules(surface("VaultNaive")).selections;
    expect(vn.find((x) => x.rule === "R03")!.applicable).toBe(false); // no withdraw(assets,...)
    expect(vn.find((x) => x.rule === "R03")!.missing.join(" ")).toMatch(/role withdraw/);
    expect(vn.find((x) => x.rule === "R14")!.applicable).toBe(false);
    const tr = selectRules(surface("TreasuryOpen")).selections;
    expect(tr.filter((x) => x.applicable).map((x) => x.rule)).toEqual(["R18"]);
    expect(tr.find((x) => x.rule === "R08")!.missing.join(" ")).toMatch(/pair/);
  });
  it("R08 needs a spot-style read in the code, not only a price() function", () => {
    const s = surface("EthPoolSafe");
    expect(selectOne(RULE_BY_ID.get("R08")!, s, bindCtor(s)).applicable).toBe(false);
  });
  it("binds constructor arguments to mocks by name: tokens, pair, oracle; owner-ish addresses to the harness", () => {
    const c = bindCtor(surface("LendingGuarded"));
    expect("error" in c).toBe(false);
    if (!("error" in c)) { expect(c.exprs).toEqual(["address(tokenA)", "address(tokenB)", "address(pair)", "address(feed)"]); expect(c.mocks.sort()).toEqual(["feed", "pair", "tokenA", "tokenB"]); }
    const h = bindCtor(surface("HarvesterNoSlippage")); if (!("error" in h)) expect(h.exprs).toEqual(["address(tokenA)", "address(tokenB)", "address(pair)"]);
    const t = bindCtor(surface("TokenSafe")); if (!("error" in t)) expect(t.exprs).toEqual(["uint256(LIQ)"]);
    expect(bindCtor(surface("VaultSafe"), ["address(tokenB)"])).toMatchObject({ exprs: ["address(tokenB)"], mocks: ["tokenB"] });
    expect("error" in bindCtor(surface("VaultSafe"), ["a", "b"])).toBe(true);
  });
  it("fuzz arguments cover the elementary types and refuse the rest", () => {
    expect(fuzzArg("uint256", "a0")).toBe("_amt(a0)");
    expect(fuzzArg("uint96", "a0")).toBe("uint96(_amt(a0))");
    expect(fuzzArg("address", "a1")).toBe("_addr(a1)");
    expect(fuzzArg("uint256[]", "a2")).toBe("_uarr(a2)");
    expect(fuzzArg("bytes", "a3")).toBe("_bytes(a3)");
    expect(fuzzArg("uint8[3]", "a4")).toBeNull();
    expect(fuzzArg(null, "a5")).toBeNull();
  });
});

describe("RULES-1 harness generation", () => {
  it("generates one harness per pair side, deterministic, with both properties, the target import and no leftover placeholder", () => {
    for (const p of PAIRS) {
      for (const side of ["vulnerable", "fixed"] as const) {
        const s = surface(p[side].contract); const ctor = bindCtor(s); const sel = selectOne(RULE_BY_ID.get(p.rule)!, s, ctor);
        const g = () => generateHarness({ surface: s, selection: sel, ctor, solc: "0.8.28", targetImport: `../${s.file}` });
        const h = g(); const r = RULE_BY_ID.get(p.rule)!;
        expect(h.sha256).toBe(g().sha256);
        expect(h.source).toContain(`contract RulesHarness_${p.rule} is RulesBase`);
        expect(h.source).toContain(`function property_${r.slug}() public view returns (bool)`);
        expect(h.source).toContain(`function echidna_${r.slug}() public view returns (bool)`);
        expect(h.source).toContain(`import "../${s.file}";`);
        expect(h.source).toContain(`new ${s.contract}(`);
        expect(h.source).not.toMatch(/\$x|undefined|\[object/);
        expect(h.source).toMatch(/function act_\w+\(/);
      }
    }
  });
  it("R18 hashes the privileged getters; R19 calls the initializer as the deployer first; R16 overrides the call target and data", () => {
    const gen = (rule: string, c: string) => { const s = surface(c); const ctor = bindCtor(s); return generateHarness({ surface: s, selection: selectOne(RULE_BY_ID.get(rule)!, s, ctor), ctor, solc: "0.6.12", targetImport: `../${s.file}` }).source; };
    expect(gen("R18", "TreasuryOpen")).toContain('_vh(abi.encodeWithSignature("oracle()"))');
    expect(gen("R19", "LogicReinit")).toMatch(/target\.call\(abi\.encodeWithSignature\("initialize\(address,uint256\)", address\(this\), uint256\(LIQ \* 1000\)\)\);/);
    const r16 = gen("R16", "ArbitraryCaller");
    expect(r16).toContain('abi.encodeWithSignature("zap(uint256,address,bytes)", _amt(a0), _callTarget(a1), _bytes(a2))');
  });
  it("refuses a rule that does not apply", () => {
    const s = surface("VaultNaive"); const ctor = bindCtor(s);
    expect(() => generateHarness({ surface: s, selection: selectOne(RULE_BY_ID.get("R03")!, s, ctor), ctor, solc: "0.8.28", targetImport: "../VaultNaive.sol" })).toThrow(/does not apply/);
  });
});

describe("RULES-1 runner (pure parts)", () => {
  it("picks the highest pinned solc the pragma allows, never below 0.6.12", () => {
    const pinned = ["0.8.28", "0.8.20", "0.7.6", "0.6.12", "0.5.17"];
    expect(pickSolc("pragma solidity 0.8.28;", pinned)).toBe("0.8.28");
    expect(pickSolc("pragma solidity ^0.8.0;", pinned)).toBe("0.8.28");
    expect(pickSolc("pragma solidity >=0.6.0 <0.8.0;", pinned)).toBe("0.7.6");
    expect(pickSolc("pragma solidity ^0.5.0;", pinned)).toBeNull();
  });
  it("Medusa config: property mode only, harness funded, coverage on (off crashes 1.5.1), no cheatcodes; Echidna config: property mode and a funded harness", () => {
    const h = { rule: "R01", contract: "RulesHarness_R01", file: "__rules__/Harness_R01.sol", source: "", sha256: "", properties: { medusa: "property_x", echidna: "echidna_x" } };
    const m = medusaConfig(h, "/img/solc", DEFAULT_CAMPAIGN, []);
    expect(m.fuzzing.targetContracts).toEqual(["RulesHarness_R01"]);
    expect(m.fuzzing.coverageEnabled).toBe(true);
    expect(m.fuzzing.testing.assertionTesting.enabled).toBe(false);
    expect(m.fuzzing.chainConfig.cheatCodes.enableFFI).toBe(false);
    expect(m.compilation.platformConfig.args).toEqual(["--solc", "/img/solc"]);
    expect(echidnaConfig(DEFAULT_CAMPAIGN)).toMatch(/^testMode: property$/m);
    const sh = sandboxScript({ tool: "echidna", bin: "/img/bin/echidna", solcPath: "/img/solc/0.8.28/solc", venvBin: "/img/venv/bin", h, c: DEFAULT_CAMPAIGN, remaps: [] });
    expect(sh).toContain("'--seed' '1'"); expect(sh).toContain("'--disable-onchain-sources'"); expect(sh.split("\n")[0]).toBe("set -eu");
  });
  it("reads verdicts only when the property line and the exit code agree", () => {
    expect(verdictOf("medusa", "[FAILED] Property Test: RulesHarness_R01.property_x()\n", 7, "property_x")).toBe("broken");
    expect(verdictOf("medusa", "[PASSED] Property Test: RulesHarness_R01.property_x()\n", 0, "property_x")).toBe("held");
    expect(verdictOf("medusa", "[PASSED] Property Test: RulesHarness_R01.property_x()\n", 7, "property_x")).toBe("error");
    expect(verdictOf("echidna", "echidna_x: failed!💥\n", 1, "echidna_x")).toBe("broken");
    expect(verdictOf("echidna", "echidna_x: passing\n", 0, "echidna_x")).toBe("held");
    expect(verdictOf("echidna", "compile error\n", 1, "echidna_x")).toBe("error");
  });
  it("extracts the counterexample: Medusa's numbered call sequence; Echidna's LAST (shrunk) call sequence", () => {
    const med = "[FAILED] Property Test: H.property_x()\n[Call Sequence]\n1) H.act_a(uint256)(5) (block=2, sender=0x10000)\n2) H.act_b(uint256)(0) (block=2)\n[Execution Trace]\n => [call] H.property_x()";
    expect(counterexampleOf("medusa", med)).toEqual(["H.act_a(uint256)(5) (block=2, sender=0x10000)", "H.act_b(uint256)(0) (block=2)"]);
    const ech = "[w] Test echidna_x falsified!\n  Call sequence:\nH.act_a(9) from: 0x1\nH.act_b(9) from: 0x1\n\nechidna_x: failed!💥\n  Reason: ReturnFalse\n  Call sequence:\n    H.act_a(1)\n    H.act_b(0)\n\nTraces:";
    expect(counterexampleOf("echidna", ech)).toEqual(["H.act_a(1)", "H.act_b(0)"]);
  });
});
