/**
 * EXPERIMENT ONLY: the shared "reach" of the measurement-only Brain experiments @2 (X-STATE-SEQUENCE@2-experiment, X-TWO-CALL@2-experiment).
 * Nothing here is a template, an oracle or evidence; it does not ship (tsconfig.build.json excludes this folder) and it touches none of the
 * preregistered files (registry.ts, template-author.ts, derive.ts), which it only imports from. The @1 experiments are unchanged.
 *
 * Why it exists: development measurement eval/dev/brain-h2-nssc-1 found the @1 state-sequence experiment abstaining on 59 of 60 real
 * targets, mostly because of library link placeholders, constructor arguments, fallback writers and `bytes` arguments. Every policy below
 * was written here, from the task statement, BEFORE any fixture was run; none was chosen by looking at a real target or a result.
 *
 * REACH_POLICY (fixed, recorded with every @2 run):
 *   libraries     every link placeholder of the creation bytecode is resolved to EXACTLY ONE contract of the same compilation, by its solc
 *                 0.5+ form (`__$` + first 34 hex of keccak256("path:Name") + `$__`) or its solc 0.4 form (`__path:Name` cut to 36
 *                 characters and padded with `_` to 40). Libraries that themselves link libraries are deployed first (dependency order).
 *                 Each library is deployed by a plain CREATE from the test contract and its address is written into the bytecode IN
 *                 MEMORY by the harness: no cheatcode. Unresolved, ambiguous, cyclic or code-less libraries abstain with their own code.
 *   constructor   address -> 0xC7A95 (a fresh address that is none of the actors); uintN,intN -> 1; bool -> true; bytesN -> 0x01 repeated;
 *                 string -> "x"; bytes -> empty; T[] of one of these elementary types -> empty; anything else (fixed arrays, nested
 *                 arrays, tuples) abstains. No value is sent with the deployment.
 *   calls         address -> the calling account; uintN,intN -> 1; bool -> true; bytesN -> 0x01 repeated; bytes -> empty; string -> "x";
 *                 anything else (arrays, tuples) abstains. Named functions are called with no value.
 *   writer        (the state-sequence writer, the two-call first call) a named ABI function, or, when the hypothesis names `fallback` or
 *                 `receive` and the ABI has no function of that name: the ABI fallback, called with EMPTY calldata when the ABI has no
 *                 receive entry, else with 0xffffffff (abstain if that equals a selector of the ABI), and 1 wei when the fallback is
 *                 payable, else 0; or the ABI receive, called with empty calldata and 1 wei. The guarded function must be a named function.
 */
import { keccak256, selectorOf } from "../enforcement/abi.js";
import { argumentFor } from "./candidate-ac-role-2.js";
import { abiEntryFor } from "./brain-two-call.js";
import { ACTORS, FUNDING_WEI } from "./registry.js";
import type { AbiEntry } from "./template-author.js";

export const CTOR_ADDRESS = "0xC7A95";
export const REACH_POLICY = {
  libraries: "placeholders resolved to exactly one contract of the same compilation (0.5+ keccak form or 0.4 name form); deployed by plain CREATE in dependency order; addresses written into the bytecode in memory; no cheatcode; else abstain",
  constructor: `address=${CTOR_ADDRESS} (fresh, not an actor); uintN,intN=1; bool=true; bytesN=0x01 repeated; string="x"; bytes=empty; T[] of elementary T=empty; else abstain; no value`,
  calls: 'address=caller; uintN,intN=1; bool=true; bytesN=0x01 repeated; bytes=empty; string="x"; else abstain; no value to named functions',
  writer: "named function; or fallback (empty calldata if no receive in the ABI, else 0xffffffff unless it is a selector; 1 wei if payable, else 0); or receive (empty calldata, 1 wei); guarded must be a named function",
} as const;
export const REACH_POLICY_STRING = Object.entries(REACH_POLICY).map(([k, v]) => `${k}: ${v}`).join(" | ");

export type Abstain = { ok: false; code: string; reason: string };

/** a function-call argument under the @2 policy (the @1 policy plus `bytes` empty and `string` "x"); null when outside it */
export function callArgument(type: string): string | null {
  if (type === "bytes") return 'bytes("")';
  if (type === "string") return 'string("x")';
  return argumentFor(type);
}
const ELEMENTARY = /^(address|bool|string|bytes|u?int\d{0,3}|bytes\d{1,2})$/;
/** a constructor argument under the @2 policy; null when outside it */
export function constructorArgument(type: string): string | null {
  if (type === "address") return `address(uint160(${CTOR_ADDRESS}))`;
  const arr = /^(.+)\[\]$/.exec(type);
  if (arr) return ELEMENTARY.test(arr[1]!) && callArgument(arr[1]!) !== null ? `new ${arr[1]}[](0)` : null;
  if (type.includes("[") || type.startsWith("tuple")) return null;
  return callArgument(type);
}

export function constructorArguments(abi: AbiEntry[]): { ok: true; args: string[]; types: string[] } | Abstain {
  const ctor = abi.find((e) => e.type === "constructor"); const types = (ctor?.inputs ?? []).map((i) => i.type);
  const args: string[] = [];
  for (const t of types) { const a = constructorArgument(t); if (a === null) return { ok: false, code: "constructor_argument_unsupported", reason: `constructor parameter type ${t} is outside the constructor argument policy` }; args.push(a); }
  return { ok: true, args, types };
}

export type CallPlan = { kind: "function" | "fallback" | "receive"; sig: string; expr: string; calldata: string | null; value_wei: 0 | 1 };
/** a named function under the @2 call policy */
export function encodeCall(e: AbiEntry): CallPlan | null {
  const types = (e.inputs ?? []).map((i) => i.type); const args = types.map(callArgument);
  if (args.some((a) => a === null)) return null;
  const sig = `${e.name}(${types.join(",")})`;
  return { kind: "function", sig, expr: `abi.encodeWithSelector(bytes4(keccak256("${sig}"))${args.map((a) => `, ${a}`).join("")})`, calldata: null, value_wei: 0 };
}
const payable = (e: AbiEntry) => e.stateMutability === "payable" || e.payable === true;
const FALLBACK_CALLDATA = "ffffffff";

/** resolves the hypothesis' function id to a call; `special` allows the fallback / receive rule (the writer only) */
export function resolveCall(abi: AbiEntry[], modelFunction: string, role: "writer" | "guarded", special: boolean): { ok: true; call: CallPlan } | Abstain {
  const e = abiEntryFor(abi, modelFunction);
  if (e) { const c = encodeCall(e); return c ? { ok: true, call: c } : { ok: false, code: "argument_unsupported", reason: `${role} ${modelFunction}: an argument type is outside the call argument policy (address, integers, bool, fixed bytes, bytes, string)` }; }
  const name = modelFunction.slice(modelFunction.indexOf(".") + 1).split("(")[0]!.trim();
  if (!special || (name !== "fallback" && name !== "receive")) return { ok: false, code: `${role}_not_single_function`, reason: `${modelFunction} is not a single function of the compiled ABI` };
  const entry = abi.find((x) => x.type === name);
  if (!entry) return { ok: false, code: `${name}_absent`, reason: `the compiled ABI has no ${name} entry` };
  if (name === "receive") return { ok: true, call: { kind: "receive", sig: "receive()", expr: 'hex""', calldata: "", value_wei: 1 } };
  const hasReceive = abi.some((x) => x.type === "receive");
  if (hasReceive) {
    const sels = abi.filter((x) => x.type === "function").map((x) => selectorOf(`${x.name}(${(x.inputs ?? []).map((i) => i.type).join(",")})`));
    if (sels.includes(FALLBACK_CALLDATA)) return { ok: false, code: "fallback_calldata_collides", reason: `0x${FALLBACK_CALLDATA} is a selector of the ABI; the fallback cannot be reached by the fixed rule` };
  }
  const calldata = hasReceive ? FALLBACK_CALLDATA : "";
  return { ok: true, call: { kind: "fallback", sig: "fallback()", expr: `hex"${calldata}"`, calldata, value_wei: payable(entry) ? 1 : 0 } };
}

// ---------------------------------------------------------------------------------------------------------------- library linking
export type Link = { offset: number; lib: number };
export type LinkPlan = { ok: true; code: string; links: Link[]; libraries: Array<{ key: string; code: string; links: Link[] }> };
const placeholderForms = (key: string): string[] => {
  const name = key.slice(key.lastIndexOf(":") + 1);
  return [`__$${keccak256(key).slice(0, 34)}$__`, ...[key, name].map((k) => `__${k.slice(0, 36)}`.padEnd(40, "_"))];
};
/** the link placeholders of a creation bytecode: [byte offset, text]; null when one is not at a byte boundary */
export function placeholders(bin: string): Array<{ offset: number; text: string }> | null {
  const out: Array<{ offset: number; text: string }> = [];
  for (let i = bin.indexOf("__"); i !== -1; i = bin.indexOf("__", i + 40)) {
    if (i % 2 !== 0) return null;
    out.push({ offset: i / 2, text: bin.slice(i, i + 40) });
  }
  return out;
}
/** resolves every placeholder of the target (and of its libraries, recursively) to the compilation's contracts; deploy order first */
export function planLinking(bin: string, contracts: Record<string, { bin: string }>): LinkPlan | Abstain {
  const forms = new Map<string, string[]>();
  for (const k of Object.keys(contracts)) for (const f of placeholderForms(k)) forms.set(f, [...new Set([...(forms.get(f) ?? []), k])]);
  const order: string[] = []; const visiting = new Set<string>();
  const libCode = new Map<string, { code: string; refs: Array<{ offset: number; key: string }> }>();
  const strip = (b: string, ph: Array<{ offset: number; text: string }>) => ph.reduce((s, p) => s.slice(0, p.offset * 2) + "0".repeat(40) + s.slice(p.offset * 2 + 40), b);
  const resolve = (b: string, who: string): { code: string; refs: Array<{ offset: number; key: string }> } | Abstain => {
    const ph = placeholders(b);
    if (!ph) return { ok: false, code: "link_placeholder_misaligned", reason: `${who}: a link placeholder is not at a byte boundary` };
    const refs: Array<{ offset: number; key: string }> = [];
    for (const p of ph) {
      const keys = forms.get(p.text) ?? [];
      if (keys.length === 0) return { ok: false, code: "library_unresolved", reason: `${who}: placeholder ${p.text} matches no contract of the compilation` };
      if (keys.length > 1) return { ok: false, code: "library_ambiguous", reason: `${who}: placeholder ${p.text} matches ${keys.join(", ")}` };
      const key = keys[0]!;
      if (visiting.has(key)) return { ok: false, code: "library_link_cycle", reason: `${key} links itself through ${who}` };
      if (!order.includes(key)) {
        const lb = contracts[key]!.bin;
        if (!lb) return { ok: false, code: "library_no_bytecode", reason: `library ${key} has no creation bytecode` };
        visiting.add(key); const r = resolve(lb, key); visiting.delete(key);
        if ("ok" in r) return r;
        order.push(key); libCode.set(key, r);
      }
      refs.push({ offset: p.offset, key });
    }
    const code = strip(b, ph);
    if (!/^[0-9a-fA-F]*$/.test(code)) return { ok: false, code: "bytecode_not_hex", reason: `${who}: the bytecode is not hex after removing its link placeholders` };
    return { code, refs };
  };
  const t = resolve(bin, "target"); if ("ok" in t) return t;
  const idx = (k: string) => order.indexOf(k);
  return { ok: true, code: t.code, links: t.refs.map((r) => ({ offset: r.offset, lib: idx(r.key) })),
    libraries: order.map((k) => ({ key: k, code: libCode.get(k)!.code, links: libCode.get(k)!.refs.map((r) => ({ offset: r.offset, lib: idx(r.key) })) })) };
}

/** the creation code of the target: link plan (with no libraries when the bytecode has none) or an abstention */
export function targetCode(bytecode: string, contracts: Record<string, { bin: string }> | undefined): LinkPlan | Abstain {
  if (!bytecode) return { ok: false, code: "no_creation_bytecode", reason: "the contract has no creation bytecode (abstract or an interface)" };
  if (!bytecode.includes("__")) return /^[0-9a-fA-F]+$/.test(bytecode) ? { ok: true, code: bytecode, links: [], libraries: [] } : { ok: false, code: "bytecode_not_hex", reason: "the creation bytecode is not hex" };
  if (!contracts) return { ok: false, code: "library_unresolved", reason: "the bytecode links libraries and the compilation's other contracts are not available" };
  return planLinking(bytecode, contracts);
}

/**
 * The Solidity of the deployment, shared by both @2 harnesses: constants, `_link`, `_create`, `_libraries` and
 * `_deploy() returns (address t, bool libs)`. `actors` are the `vm.deal` lines' addresses; the target is deployed by DEPLOYER (prank).
 */
export function deploymentSolidity(plan: LinkPlan, ctorArgs: string[], actors: string[]): string {
  const linkLines = (v: string, links: Link[]) => links.map((l) => `_link(${v}, ${l.offset}, L[${l.lib}]);`).join(" ");
  const libs = plan.libraries.map((l, i) => `        { bytes memory c = LIB_${i}; ${linkLines("c", l.links)} L[${i}] = _create(c); if (L[${i}].code.length == 0) return (L, false); }`).join("\n");
  const code = ctorArgs.length ? `bytes.concat(CODE, abi.encode(${ctorArgs.join(", ")}))` : "CODE";
  return `    bytes internal constant CODE = hex"${plan.code}";
${plan.libraries.map((l, i) => `    bytes internal constant LIB_${i} = hex"${l.code}"; // ${l.key}`).join("\n")}
    address internal constant DEPLOYER = address(uint160(${ACTORS.deployer}));
    function _link(bytes memory c, uint256 off, address lib) internal pure {
        require(off + 20 <= c.length, "link offset");
        assembly { let p := add(add(c, 0x20), off) mstore(p, or(shl(96, lib), and(mload(p), 0xffffffffffffffffffffffff))) }
    }
    function _create(bytes memory c) internal returns (address t) { assembly { t := create(0, add(c, 0x20), mload(c)) } }
    function _libraries() internal returns (address[] memory L, bool ok) {
        L = new address[](${plan.libraries.length});
${libs}
        ok = true;
    }
    function _deploy() internal returns (address t, bool libs) {
        ${["DEPLOYER", ...actors].map((a) => `vm.deal(${a}, ${FUNDING_WEI});`).join(" ")}
        address[] memory L; (L, libs) = _libraries(); if (!libs) return (address(0), false);
        bytes memory c = ${code};
        ${linkLines("c", plan.links)}
        vm.prank(DEPLOYER);
        t = _create(c);
        if (t.code.length == 0) t = address(0); else vm.deal(t, 10 ether);
    }`;
}

/** the common author steps of both @2 experiments: target code, constructor arguments, the writer and the guarded call */
export function prepareReach(input: { abi: AbiEntry[]; bytecode: string; contracts?: Record<string, { bin: string }>; writer: string; guarded: string }):
  { ok: true; plan: LinkPlan; ctor: string[]; ctorTypes: string[]; writer: CallPlan; guarded: CallPlan } | Abstain {
  const plan = targetCode(input.bytecode, input.contracts); if (!plan.ok) return plan;
  const c = constructorArguments(input.abi); if (!c.ok) return c;
  const w = resolveCall(input.abi, input.writer, "writer", true); if (!w.ok) return w;
  const g = resolveCall(input.abi, input.guarded, "guarded", false); if (!g.ok) return g;
  return { ok: true, plan, ctor: c.args, ctorTypes: c.types, writer: w.call, guarded: g.call };
}
