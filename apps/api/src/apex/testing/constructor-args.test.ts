import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isProxyShaped, synthesize } from "../engine/constructor-args.js";
import { Engine, exploreStateInvariants } from "../engine/state-explorer-prototype.js";
import { ProgramIndex } from "../../analysis/solidity/index.js";
import { computeApexShadow, type ShadowResult } from "../shadow.js";
import { shadowResultSchema } from "../shadow-record.js";
import { DERIVED_TOKEN, ERC20_LIKE, HUGE_POWER, PLAIN_PARAMS, PROXY_ALONE, PROXY_WITH_IMPL, STRUCT_PARAM, type Src } from "./constructor-args-fixtures.js";

/**
 * The opt-in constructor-argument candidate (engine/constructor-args.ts, docs/apex-constructor-optin.md). CANDIDATE, NOT ACTIVE: nothing
 * outside these tests passes `constructorArgs: "synthesize"`.
 *
 * (a) Option off: the pinned digests below were computed with the engine as it was BEFORE the option existed (commit 9e7b87c), on the
 *     same fixtures; a change in any byte of the default result fails here.
 */
const LIMITS = { maxTransitions: 60_000, softWallMs: 1e9 };
const json = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? `${v}n` : v));
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const stable = (r: ShadowResult) => ({ ...r, cost: null, contracts: r.contracts.map((c) => ({ ...c, cost: { ...c.cost, wall_ms: 0 } })) });
const shadow = (src: Src, constructorArgs?: "refuse" | "synthesize") =>
  computeApexShadow({ sources: [src], inScopePaths: [src.path], limits: LIMITS, ...(constructorArgs ? { constructorArgs } : {}) });

/** sha256 of the cost-free shadow result per fixture, before the option existed */
const BEFORE: Record<string, [Src, string]> = {
  ERC20_LIKE: [ERC20_LIKE, "3ebd11d951065c155bb07a959ab3757e20f6fd56fd48479662eff251b07db7b6"],
  DERIVED_TOKEN: [DERIVED_TOKEN, "adaa07bdf37a009fd7deba2954fdf5dd05db566ce0868620f43b4f9eb6812760"],
  PROXY_WITH_IMPL: [PROXY_WITH_IMPL, "ba16b2f6993c4dea88e965f23c1b53a0a17f606749273ed1d89e651afacbae26"],
  PROXY_ALONE: [PROXY_ALONE, "c9013f838289b45f3ceecb80a35bb08eaa5a554b3656221e0cceac28d9441fd1"],
  STRUCT_PARAM: [STRUCT_PARAM, "f375596d945f27549146df1a20e5ec874121538ae58e7abcdae847cbf4dd7e3c"],
  PLAIN_PARAMS: [PLAIN_PARAMS, "edfc2289b637815211744ad05963856d2afa1fbb894d43b1f80b04b9792c8432"],
};

describe("APEX constructor arguments, option OFF (default): byte-identical to before", () => {
  it("pins the abstention reason for a constructor-parameter contract", () => {
    const r = shadow(ERC20_LIKE);
    expect(r.contracts).toHaveLength(1);
    expect(r.contracts[0]!.status).toBe("abstained_at_deployment");
    expect(r.contracts[0]!.reason).toBe("deployment not modelled: constructor parameters of Erc20Like (abstained(other@unknown))");
    expect(r.abstentions).toEqual([{ contract: "Erc20Like", function: "constructor", feature: "other", file: "contracts/Erc20Like.sol", line: 11, at: "contracts/Erc20Like.sol:11",
      why: "deployment not modelled: constructor parameters of Erc20Like (abstained(other@unknown))", phase: "deployment", located_by: "definition" }]);
    expect(r.contracts[0]).not.toHaveProperty("deployment");
    expect(r.engine.options).not.toHaveProperty("constructor_args");
    // a base whose arguments a derived contract supplies is still refused by default (the default never reads base arguments)
    expect(shadow(DERIVED_TOKEN).contracts.find((c) => c.contract === "MyToken")!.reason).toBe("deployment not modelled: constructor parameters of NamedBase (abstained(other@unknown))");
  }, 60_000);

  it.each(Object.entries(BEFORE))("%s: the whole default result is byte-identical to the pre-option engine, with the option absent or 'refuse'", (_k, [src, digest]) => {
    expect(sha(json(stable(shadow(src))))).toBe(digest);
    expect(sha(json(stable(shadow(src, "refuse"))))).toBe(digest);
  }, 120_000);

  it("the baseline strategy and the bare engine are unchanged too", () => {
    const base = exploreStateInvariants([ERC20_LIKE], "Erc20Like", { strategy: "baseline" });
    expect(sha(json(base))).toBe("adf38f0b231d7652137bf7875e698988f113971db614f5eb2958509de9c56b72");
    expect(sha(json(exploreStateInvariants([PLAIN_PARAMS], "Plain", {})))).toBe("278fdec729293eaf152eb36ecd36257ae01141233110f66b4f454c5f7aeeb030");
    const e = new Engine([ERC20_LIKE], "Erc20Like");
    expect(e.deployment).toBeNull(); expect(e.root).toBeNull();
  }, 120_000);
});

describe("APEX constructor arguments, option ON (`constructorArgs: \"synthesize\"`, candidate)", () => {
  it("deploys an ERC20-like contract (string name, string symbol, uint8 decimals) and reports every synthesized argument", () => {
    const r = shadow(ERC20_LIKE, "synthesize");
    const c = r.contracts[0]!;
    expect(c.status).toBe("explored");
    expect(r.engine.options.constructor_args).toBe("synthesize");
    expect(c.deployment).toEqual({ constructorArgs: "synthesize", path: "synthesized", arguments: [
      { contract: "Erc20Like", index: 0, parameter: "name_", type: "string", value: "<str>", source: "synthesized", by: "string: the string-literal placeholder", approximation: true },
      { contract: "Erc20Like", index: 1, parameter: "symbol_", type: "string", value: "<str>", source: "synthesized", by: "string: the string-literal placeholder", approximation: true },
      { contract: "Erc20Like", index: 2, parameter: "decimals_", type: "uint8", value: "18", source: "synthesized", by: "integer: uint8 cannot hold 1e18, so 18", approximation: false },
    ] });
    // the explorer ran: entry points completed, state reached
    expect(c.entry_points!.completed).toBe(3);
    expect(c.honest!.distinct_states).toBeGreaterThan(1);
    // placeholders at deployment taint the root: support is withheld by the gate (counted, named), and nothing is claimed
    expect(r.withheld.some((w) => w.kinds.includes("synthesized-argument"))).toBe(true);
    expect(r.would_be_hypotheses).toEqual([]);
  }, 120_000);

  it("uses the base arguments a derived contract supplies (base list and inheritance list), recorded as supplied", () => {
    const r = shadow(DERIVED_TOKEN, "synthesize");
    const t = r.contracts.find((c) => c.contract === "MyToken")!;
    expect(t.status).toBe("explored");
    expect(t.deployment!.arguments).toEqual([
      { contract: "CappedBase", index: 0, parameter: "c", type: "uint256", value: "1000", source: "supplied", by: "MyToken inheritance list", approximation: false },
      { contract: "NamedBase", index: 0, parameter: "n", type: "string", value: "<str>", source: "supplied", by: "MyToken constructor", approximation: true },
      { contract: "NamedBase", index: 1, parameter: "s", type: "string", value: "<str>", source: "supplied", by: "MyToken constructor", approximation: true },
    ]);
    expect(t.deployment!.arguments.some((a) => a.source === "synthesized")).toBe(false);
  }, 120_000);

  it("an ERC1967Proxy-shaped constructor deploys behind the unit's implementation contract, with empty data, and says so", () => {
    const r = shadow(PROXY_WITH_IMPL, "synthesize");
    const p = r.contracts.find((c) => c.contract === "ERC1967Proxy")!;
    expect(p.status).toBe("explored");
    expect(p.deployment!.proxy).toEqual({ implementation: "VaultImpl", candidates: ["VaultImpl"] });
    expect(p.deployment!.arguments.map((a) => [a.parameter, a.value, a.source])).toEqual([["_logic", "impl:VaultImpl", "proxy-implementation"], ["_data", "0x", "proxy-data"]]);
    // a contract the default deploys is deployed exactly as by default under the option
    expect(r.contracts.find((c) => c.contract === "VaultImpl")!.deployment).toEqual({ constructorArgs: "synthesize", path: "default", arguments: [] });
  }, 120_000);

  it("an ERC1967Proxy-shaped constructor with no implementation in the unit abstains with the documented reason", () => {
    const r = shadow(PROXY_ALONE, "synthesize");
    expect(r.contracts[0]!.status).toBe("abstained_at_deployment");
    expect(r.contracts[0]!.reason).toBe("deployment not modelled: constructor parameters of ERC1967Proxy (ERC1967Proxy-shaped constructor: no implementation contract in the compilation unit) (abstained(other@unknown))");
    expect(r.abstentions[0]).toMatchObject({ contract: "ERC1967Proxy", function: "constructor", feature: "other", located_by: "definition", file: "contracts/ProxyAlone.sol", line: 12 });
  }, 60_000);

  it("never synthesizes a struct (or other unlisted) parameter: abstains, naming the parameter and type", () => {
    const r = shadow(STRUCT_PARAM, "synthesize");
    expect(r.contracts[0]!.reason).toBe("deployment not modelled: constructor parameters of StructParam (cannot synthesize c (Config): type not synthesized (struct, enum, contract, function or mapping type)) (abstained(other@unknown))");
  }, 60_000);

  it("a synthesized value the interpreter cannot hold (10 ** 1e18) abstains with a stated reason instead of an engine error", () => {
    const r = shadow(HUGE_POWER, "synthesize");
    expect(r.contracts[0]!.status).toBe("abstained_at_deployment");
    expect(r.contracts[0]!.reason).toMatch(/^deployment not modelled: synthesized constructor arguments led to a value the interpreter cannot hold \(.*\) \(abstained\(other@unknown\)\)$/);
    expect(r.contracts[0]!.deployment!.arguments.map((a) => a.value)).toEqual(["<str>", "1e18"]);
    expect(shadow(HUGE_POWER).contracts[0]!.reason).toBe("deployment not modelled: constructor parameters of HugePower (abstained(other@unknown))");
  }, 60_000);

  it("leaves a contract the default already deploys untouched (same report, apart from the deployment record)", () => {
    const off = exploreStateInvariants([PLAIN_PARAMS], "Plain", {});
    const on = exploreStateInvariants([PLAIN_PARAMS], "Plain", { constructorArgs: "synthesize" });
    expect(on.deployment).toEqual({ constructorArgs: "synthesize", path: "default", arguments: [] });
    const { deployment: _d, ...rest } = on;
    expect(json(rest)).toBe(json(off));
  }, 120_000);

  it("a result produced under the option is not a recordable shadow result (the strict record schema refuses it)", () => {
    expect(shadowResultSchema.safeParse(shadow(ERC20_LIKE, "synthesize")).success).toBe(false);
  }, 60_000);

  it("synthesis rules: documented values, refusals for unlisted types, and the proxy shape", () => {
    expect(synthesize("string")).toMatchObject({ value: "<str>", approximation: true });
    expect(synthesize("bytes")).toMatchObject({ value: "0x", approximation: true });
    expect(synthesize("bytes32")).toMatchObject({ value: 0n, approximation: true });
    expect(synthesize("address[]")).toMatchObject({ value: [], approximation: true });
    expect(synthesize("uint256")).toMatchObject({ value: 10n ** 18n, approximation: false });
    expect(synthesize("int8")).toMatchObject({ value: 18n });
    expect(synthesize("uint64")).toMatchObject({ value: 10n ** 18n });
    expect(synthesize("address payable")).toMatchObject({ value: "owner0", approximation: false });
    expect(synthesize("bool")).toMatchObject({ value: true });
    for (const t of ["uint256[3]", "uint256[][]", "IERC20", "Config", "IERC20[]"]) expect(synthesize(t)).toHaveProperty("refuse");
    const ix = new ProgramIndex([PROXY_WITH_IMPL]);
    expect(isProxyShaped(ix, "ERC1967Proxy", [{ type: "address", name: "_logic" }, { type: "bytes", name: "_data" }])).toBe(true);
    expect(isProxyShaped(ix, "VaultImpl", [{ type: "address", name: "_logic" }, { type: "bytes", name: "_data" }])).toBe(false);
    expect(isProxyShaped(ix, "ERC1967Proxy", [{ type: "address", name: "_logic" }, { type: "string", name: "s" }])).toBe(false);
  });
});
