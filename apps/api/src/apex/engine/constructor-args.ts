/**
 * CANDIDATE, OPT-IN, DEFAULT OFF (docs/apex-constructor-optin.md). Deployment arguments for constructors whose parameters the default
 * deployment refuses (`state-explorer-prototype.ts: Engine.deploy`, `argsFor`: only `u?int*`, `address*` and `bool*` parameters).
 *
 * Nothing here runs unless a caller passes `constructorArgs: "synthesize"` (ExploreOptions / Engine options / computeApexShadow input).
 * With the option off the engine never imports a value from this file into a deployment, so every report is byte-identical.
 * With the option on it applies ONLY to contracts the default deployment refuses: if every constructor in the linearisation has
 * parameters `argsFor` accepts, the default deployment runs unchanged and nothing is recorded.
 *
 * For a refused deployment, every constructor argument is resolved in linearisation order (most derived first), and EVERY argument is
 * recorded with where it came from:
 *  - `supplied`: a more-derived contract passes it, in its constructor's base list (`constructor() ERC20("A", "B")`) or in its inheritance
 *    list (`contract T is ERC20("A", "B")`); the expression is evaluated by the interpreter in that constructor's frame (its own resolved
 *    parameters bound), so string literals stay the interpreter's opaque placeholder and are recorded as its `string-literal` approximation;
 *  - `synthesized`: a deployment input nobody in the source supplies, given the documented value below;
 *  - `proxy-implementation` / `proxy-data`: an ERC1967Proxy-shaped constructor (see `isProxyShaped`).
 *
 * Synthesized values (deterministic, documented; the same for every contract):
 *    uintN / intN  -> 1e18 (the explorer's honest amount, as `argsFor` gives it); a type that cannot hold 1e18 gets 18
 *                     (uint8 -> 18; the default gives 1e18 to every integer type)        not an approximation (a narrow integer
 *                                                                                          parameter is one already, by the gate)
 *    address       -> "owner0" (the deployer, as `argsFor` gives it)                      not an approximation (the default does the same)
 *    bool          -> true (as `argsFor` gives it)                                        not an approximation (the default does the same)
 *    string        -> "<str>" (the interpreter's value for every string literal)          approximation `synthesized-argument`
 *    bytes         -> "0x" (empty)                                                         approximation `synthesized-argument`
 *    bytesN        -> 0 (all zero bytes)                                                   approximation `synthesized-argument`
 *    T[] (T elementary, one dimension, dynamic) -> [] (empty)                              approximation `synthesized-argument`
 *  anything else (structs, enums, contract or interface types, fixed-size or nested arrays, function types, mappings) is NOT synthesized:
 *  the deployment abstains with `constructor parameters of <C> (cannot synthesize <name> (<type>): ...)`.
 * Every `synthesized-argument` approximation sits on the deployed root, so (as for any approximation at deployment) no counterexample from
 * such a deployment can become a violation: it is suppressed and counted by the gate. The option buys exploration and coverage, not claims.
 *
 * ERC1967Proxy-shaped constructor: the constructor's contract has, in its linearisation, a contract whose name ends in `Proxy`, and its
 * parameters are address(es) and exactly one `bytes`. Its FIRST address parameter is the implementation: a deployable contract of the same
 * compilation unit (the same sources) that is not itself a proxy and that looks like an implementation (it inherits a contract named
 * `Initializable` or `*Upgradeable`, or defines `initialize`); among several, the one with the longest linearisation, then by name. It is
 * passed as the symbolic address `impl:<Name>` (the interpreter models no code behind it: any call into it is unsupported). Other address
 * parameters (an admin) are the deployer; the `bytes` data is empty ("0x"), so no initialiser call is attempted. With no such contract the
 * deployment abstains with the reason `ERC1967Proxy-shaped constructor: no implementation contract in the compilation unit`.
 */
import type { ProgramIndex } from "../../analysis/solidity/index.js";
import { parseSolidity, type ContractDef, type Expr, type FunctionDef, type ModifierUse, type Param } from "../../analysis/solidity/parser.js";
import { Unsupported, type Frame, type Value } from "../../analysis/solidity/simulate.js";
import type { FidelityInterp } from "./fidelity.js";

export type ConstructorArgsMode = "refuse" | "synthesize";
export type ConstructorArgSource = "supplied" | "synthesized" | "proxy-implementation" | "proxy-data";
export type ConstructorArgRecord = {
  /** the contract whose constructor takes the argument */
  contract: string; index: number; parameter: string; type: string;
  /** the value as the explorer prints values (`fmt`), or the placeholder */
  value: string; source: ConstructorArgSource;
  /** `supplied`: who passes it, e.g. `Token constructor` or `Token inheritance list`; otherwise the rule applied */
  by: string;
  /** true when the value is a placeholder recorded as a `synthesized-argument` approximation */
  approximation: boolean;
};
export type DeploymentRecord = {
  constructorArgs: "synthesize";
  /** `default` when the default deployment accepted every constructor (nothing synthesized, the run is the default run) */
  path: "default" | "synthesized";
  arguments: ConstructorArgRecord[];
  /** the implementation chosen for an ERC1967Proxy-shaped constructor, and the candidates it was chosen from */
  proxy?: { implementation: string; candidates: string[] };
};

const ETHER = 10n ** 18n;
export const SYNTH = { uint: ETHER, narrow: 18n, address: "owner0", bool: true, string: "<str>", bytes: "0x", bytesN: 0n, array: [] as Value[] } as const;
const ELEMENT = /^(u?int\d*|bool|address(\s+payable)?|bytes\d*|string|bytes)$/;
const plain = (name: string): string => name.split("@")[0]!;
const isProxyName = (name: string): boolean => /Proxy$/.test(plain(name));

/** does the default deployment (`argsFor` with the explorer's honest domain) accept this parameter? Mirrors `argsFor` exactly. */
export const defaultAccepts = (p: Param): boolean => /^u?int/.test(p.type) || /^address/.test(p.type) || /^bool/.test(p.type);

type Synth = { value: Value; approximation: boolean; rule: string } | { refuse: string };
export function synthesize(type: string): Synth {
  const t = type.replace(/\s+/g, " ").trim();
  const arr = /^(.*?)\s*\[(\d*)\]$/.exec(t);
  if (arr) {
    if (arr[2] !== "") return { refuse: "fixed-size array" };
    if (/\[/.test(arr[1]!) || !ELEMENT.test(arr[1]!)) return { refuse: "array of a non-elementary or nested type" };
    return { value: [...SYNTH.array], approximation: true, rule: "dynamic array: empty" };
  }
  const int = /^(u?)int(\d*)$/.exec(t);
  if (int) {
    // 1e18 (the default amount) when the type can hold it, else 18 (fits every integer type; the usual token `decimals`): never a value
    // the type cannot represent (the type's largest value was tried first and made `10 ** decimals` overflow at deployment)
    const bits = BigInt(int[2] === "" ? 256 : Number(int[2])); const max = int[1] === "u" ? 2n ** bits - 1n : 2n ** (bits - 1n) - 1n;
    return max >= SYNTH.uint ? { value: SYNTH.uint, approximation: false, rule: "integer: 1e18 (the default amount)" } : { value: SYNTH.narrow, approximation: false, rule: `integer: ${t} cannot hold 1e18, so 18` };
  }
  if (/^address( payable)?$/.test(t)) return { value: SYNTH.address, approximation: false, rule: "address: the deployer (as the default)" };
  if (t === "bool") return { value: SYNTH.bool, approximation: false, rule: "bool: true (as the default)" };
  if (t === "string") return { value: SYNTH.string, approximation: true, rule: "string: the string-literal placeholder" };
  if (t === "bytes") return { value: SYNTH.bytes, approximation: true, rule: "bytes: empty" };
  if (/^bytes\d+$/.test(t)) return { value: SYNTH.bytesN, approximation: true, rule: `${t}: zero` };
  return { refuse: "type not synthesized (struct, enum, contract, function or mapping type)" };
}

/** the ERC1967Proxy shape: a `*Proxy` contract in the constructor owner's linearisation; address parameter(s) and exactly one `bytes` */
export function isProxyShaped(ix: ProgramIndex, owner: string, params: Param[]): boolean {
  if (!ix.linearize(owner).some((c) => isProxyName(c.name))) return false;
  const types = params.map((p) => p.type.replace(/\s+/g, " ").trim());
  return types.filter((t) => t === "bytes").length === 1 && types.some((t) => /^address( payable)?$/.test(t)) && types.every((t) => t === "bytes" || /^address( payable)?$/.test(t));
}

/** implementation candidates for a proxy deployed as `proxy`: deployable, not a proxy, implementation-looking; best first */
export function implementationCandidates(ix: ProgramIndex, proxy: string): string[] {
  const own = new Set(ix.linearize(proxy).map((c) => c.name));
  const looks = (c: ContractDef): boolean => ix.linearize(c.name).some((b) => /^Initializable$|Upgradeable$/.test(plain(b.name)) || b.functions.some((f) => f.name === "initialize"));
  return [...ix.contracts.values()]
    .filter((c) => c.kind === "contract" && !own.has(c.name) && !ix.linearize(c.name).some((b) => isProxyName(b.name)) && looks(c))
    .sort((a, b) => ix.linearize(b.name).length - ix.linearize(a.name).length || a.name.localeCompare(b.name))
    .map((c) => c.name);
}

/** base arguments in a contract's inheritance list (`contract T is ERC20("A", "B")`), parsed by the same parser, at the header's line */
export function inheritanceArgs(def: ContractDef, text: string | undefined): { uses: ModifierUse[]; fn: FunctionDef } | null {
  if (!text) return null;
  const lines = text.split("\n"); const from = lines.slice(0, def.startLine - 1).join("\n").length + (def.startLine > 1 ? 1 : 0);
  const rest = text.slice(from);
  const head = new RegExp(`\\b(contract|abstract\\s+contract)\\s+${plain(def.name).replace(/\$/g, "\\$")}\\b([^{]*)\\{`).exec(rest);
  if (!head) return null;
  const clause = /\bis\b([\s\S]*)$/.exec(head[2]!.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, " "));
  if (!clause) return null;
  // split the list on top-level commas; keep the `Base(args)` items, qualified names reduced to their last part
  const items: string[] = []; let depth = 0; let cur = "";
  for (const ch of clause[1]!) { if (ch === "(") depth++; if (ch === ")") depth--; if (ch === "," && depth === 0) { items.push(cur); cur = ""; } else cur += ch; }
  items.push(cur);
  const calls = items.map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => /^[A-Za-z_$][\w$.]*\s*\(/.test(s)).map((s) => s.replace(/^([\w$]+\.)+/, ""));
  if (!calls.length) return null;
  const synthetic = `${"\n".repeat(def.startLine - 1)}contract __ApexInheritanceArgs { constructor() ${calls.join(" ")} {} }`;
  const f = parseSolidity(def.file, synthetic).contracts[0]?.functions.find((x) => x.kind === "constructor");
  return f ? { uses: f.modifiers, fn: f } : null;
}

const fmtValue = (v: Value): string => (typeof v === "bigint" ? (v !== 0n && v % ETHER === 0n ? `${v / ETHER}e18` : String(v)) : Array.isArray(v) ? `[${v.map(fmtValue).join(",")}]` : String(v));

/**
 * Resolves the arguments of every constructor of `contract`'s linearisation, evaluating supplied base arguments with `it` (inside the
 * deployment transaction, so their approximations land on the deployed root). Throws `Unsupported` (the deployment abstains) when an
 * argument cannot be synthesized. Returns the arguments per constructor and the record.
 */
export function resolveConstructorArgs(ix: ProgramIndex, sources: ReadonlyArray<{ path: string; text: string }>, contract: string, it: FidelityInterp, deployer: string,
  /** filled as arguments are resolved, so that a deployment that abstains part-way still records what was resolved before it */
  record: DeploymentRecord = { constructorArgs: "synthesize", path: "synthesized", arguments: [] }): { args: Map<FunctionDef, Value[]>; record: DeploymentRecord } {
  const lin = ix.linearize(contract);
  const args = new Map<FunctionDef, Value[]>();
  const ctorOf = (c: ContractDef) => c.functions.find((f) => f.kind === "constructor");
  /** for each base (plain name), who supplies its arguments: the most-derived supplier wins */
  const suppliers = new Map<string, { exprs: Expr[]; frameFn: FunctionDef; derived: ContractDef; via: "constructor" | "inheritance list" }>();
  const textOf = (file: string) => sources.find((s) => s.path === file)?.text;
  for (const d of lin) {
    const ctor = ctorOf(d);
    for (const m of ctor?.modifiers ?? []) if (m.args.length && !suppliers.has(m.name)) suppliers.set(m.name, { exprs: m.args, frameFn: ctor!, derived: d, via: "constructor" });
    const inh = inheritanceArgs(d, textOf(d.file));
    for (const m of inh?.uses ?? []) if (!suppliers.has(m.name)) suppliers.set(m.name, { exprs: m.args, frameFn: inh!.fn, derived: d, via: "inheritance list" });
  }
  const locals = new Map<ContractDef, Map<string, Value>>();
  for (const c of lin) {
    const ctor = ctorOf(c); if (!ctor?.body) continue;
    const vals: Value[] = [];
    const sup = suppliers.get(plain(c.name));
    if (sup && sup.exprs.length === ctor.params.length && sup.derived !== c) {
      const frame: Frame = { fn: sup.frameFn, contract, sender: deployer, value: 0n, locals: new Map(sup.via === "constructor" ? locals.get(sup.derived) ?? [] : []), unchecked: ix.wrapsArithmetic.get(sup.frameFn.file) ?? false };
      sup.exprs.forEach((e, i) => {
        const before = it.approximations.length;
        const v = it.eval(e, frame); vals.push(v); const p = ctor.params[i]!;
        // `approximation`: the interpreter recorded one while evaluating it (a string literal is its opaque placeholder)
        record.arguments.push({ contract: plain(c.name), index: i, parameter: p.name ?? `#${i}`, type: p.type, value: fmtValue(v), source: "supplied", by: `${plain(sup.derived.name)} ${sup.via}`, approximation: it.approximations.length > before });
      });
    } else {
      const proxy = isProxyShaped(ix, c.name, ctor.params);
      let impl: string | null = null;
      if (proxy) {
        const cands = implementationCandidates(ix, contract);
        if (!cands.length) throw new Unsupported(`constructor parameters of ${plain(c.name)} (ERC1967Proxy-shaped constructor: no implementation contract in the compilation unit)`);
        impl = cands[0]!; record.proxy = { implementation: plain(impl), candidates: cands.map(plain) };
      }
      let firstAddress = true;
      ctor.params.forEach((p, i) => {
        const t = p.type.replace(/\s+/g, " ").trim(); const name = p.name ?? `#${i}`;
        const push = (v: Value, source: ConstructorArgSource, by: string, approximation: boolean) => {
          vals.push(v); record.arguments.push({ contract: plain(c.name), index: i, parameter: name, type: p.type, value: fmtValue(v), source, by, approximation });
          if (approximation) it.approximations.push({ kind: "synthesized-argument", at: `${ctor.file}:${ctor.startLine}`, what: `constructor of ${plain(c.name)}: ${name} (${p.type}) = ${fmtValue(v)} (${source}: ${by})` });
        };
        if (proxy && /^address( payable)?$/.test(t) && firstAddress) { firstAddress = false; push(`impl:${plain(impl!)}`, "proxy-implementation", "ERC1967Proxy-shaped: an implementation contract of the compilation unit", true); return; }
        if (proxy && t === "bytes") { push(SYNTH.bytes, "proxy-data", "ERC1967Proxy-shaped: empty initialisation data", true); return; }
        const s = synthesize(t);
        if ("refuse" in s) throw new Unsupported(`constructor parameters of ${plain(c.name)} (cannot synthesize ${name} (${p.type}): ${s.refuse})`);
        push(s.value, "synthesized", s.rule, s.approximation);
      });
    }
    const l = new Map<string, Value>(); ctor.params.forEach((p, i) => { if (p.name) l.set(p.name, vals[i] ?? null); }); locals.set(c, l);
    args.set(ctor, vals);
  }
  return { args, record };
}
