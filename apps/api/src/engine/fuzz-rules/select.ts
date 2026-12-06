import { KNOWN_CALLBACKS, PRIVILEGED_ROLE_VIEW, PRIVILEGED_VIEW, RULES, type ArgKind, type Mock, type RoleSpec, type Rule } from "./catalogue.js";
import type { SurfaceFn, SurfaceParam, TargetSurface } from "./surface.js";

/**
 * RULES-1 selection: which rules apply to a target, and how each rule's roles bind to the target's functions. Deterministic and
 * explainable: every rule gets `applicable` plus the reasons (bound roles, triggers, constructor binding, or what is missing).
 */
export type RoleBinding = { role: string; signature: string; args: ArgKind[]; fn: SurfaceFn };
export type EntryBinding = { fn: SurfaceFn; overrideIndex: number; bytesIndex: number | null };
export type CtorBinding = { exprs: string[]; mocks: Mock[]; notes: string[] } | { error: string };
export type RuleSelection = {
  rule: string; applicable: boolean; reasons: string[]; missing: string[];
  roles: Record<string, RoleBinding>; surface: SurfaceFn[]; entries: EntryBinding[]; callbacks: SurfaceFn[];
  privViews: Array<{ signature: string; arg: "none" | "stranger" | "attacker" }>;
};

const isView = (f: SurfaceFn) => f.mutability === "view" || f.mutability === "pure";
const kindOk = (k: RoleSpec["kind"], f: SurfaceFn) => k === "any" || (k === "view" ? isView(f) : k === "payable" ? f.mutability === "payable" : !isView(f));

export function bindRole(spec: RoleSpec, s: TargetSurface): RoleBinding | null {
  for (const alt of spec.alts) {
    for (const name of alt.names) {
      const fn = s.functions.find((f) => f.name === name && f.signature !== null && kindOk(spec.kind, f) && f.params.length === alt.params.length && f.params.every((p, i) => p.abi === alt.params[i]));
      if (fn) return { role: spec.role, signature: fn.signature!, args: alt.args, fn };
    }
  }
  return null;
}

// ------------------------------------------------------------------------------------------------ generic argument encoding
/** Solidity expression for a fuzzed argument of ABI type `abi` from fuzz variable `v`, or null when unsupported */
export function fuzzArg(abi: string | null, v: string): string | null {
  if (!abi) return null;
  if (abi === "uint256") return `_amt(${v})`;
  let m = /^uint(\d+)$/.exec(abi); if (m) return `uint${m[1]}(_amt(${v}))`;
  if (abi === "int256") return `_int(${v})`;
  m = /^int(\d+)$/.exec(abi); if (m) return `int${m[1]}(_int(${v}))`;
  if (abi === "address") return `_addr(${v})`;
  if (abi === "bool") return `${v} % 2 == 1`;
  if (abi === "bytes32") return `bytes32(${v})`;
  m = /^bytes(\d+)$/.exec(abi); if (m) return `bytes${m[1]}(bytes32(${v}))`;
  if (abi === "bytes") return `_bytes(${v})`;
  if (abi === "string") return `"r"`;
  if (abi === "uint256[]") return `_uarr(${v})`;
  if (abi === "address[]") return `_aarr(${v})`;
  return null;
}
export const fnSupported = (f: SurfaceFn) => f.signature !== null && f.params.every((p) => fuzzArg(p.abi, "x") !== null);

// ------------------------------------------------------------------------------------------------ constructor binding
const ORACLE = /oracle|feed|aggregator|chainlink|price/i;
const PAIR = /pair|pool|amm|dex|router|exchange|uniswap|swap|market|lp_?$|^_?lp/i;
const TOKEN = /asset|token|underlying|want|stak|collateral|reward|debt|borrow|loan|quote|base|usd|weth|eth$|stable|currency|coin|share|^_?in_?$|^_?out_?$/i;
const TOKEN_B = /debt|borrow|loan|quote|token1|want|out|stable|usd|second/i;

/** an argument the deployer (owner) would pass: mocks by name, the harness for owner-ish and other addresses */
export function ownerArg(p: SurfaceParam, used: { a: boolean; b: boolean }, mocks: Set<Mock>): string | null {
  const abi = p.abi; const n = p.name;
  if (!abi) return null;
  const typed = (addr: string) => {
    const raw = p.raw.replace(/\s+/g, "");
    if (/^address(payable)?$/.test(raw)) return raw === "addresspayable" ? `payable(${addr})` : addr;
    if (abi === "address") return `${raw}(${addr})`; // a contract or interface type, in scope through the target's import
    return addr;
  };
  if (abi === "address") {
    if (ORACLE.test(n)) { mocks.add("feed"); return typed("address(feed)"); }
    if (PAIR.test(n)) { mocks.add("pair"); return typed("address(pair)"); }
    if (TOKEN.test(n)) {
      const wantB = TOKEN_B.test(n);
      if ((wantB && !used.b) || (used.a && !used.b)) { used.b = true; mocks.add("tokenB"); return typed("address(tokenB)"); }
      if (!used.a) { used.a = true; mocks.add("tokenA"); return typed("address(tokenA)"); }
      return typed("address(hookToken)");
    }
    return typed("address(this)");
  }
  if (/^uint\d*$/.test(abi)) {
    const t = abi;
    if (/decimals/i.test(n)) return `${t}(18)`;
    if (/supply|initial|amount|mint|premint/i.test(n)) return `${t}(LIQ)`;
    if (/threshold|quorum|min|required|votes/i.test(n)) return `${t}(1)`;
    if (/cap|max|limit/i.test(n)) return `${t}(LIQ * 1000)`;
    return `${t}(0)`;
  }
  if (/^int\d*$/.test(abi)) return `${abi}(0)`;
  if (abi === "bool") return "false";
  if (abi === "string") return `"R"`;
  if (abi === "bytes") return `""`;
  if (/^bytes\d+$/.test(abi)) return `${abi}(0)`;
  if (abi.endsWith("[]")) return `new ${abi}(0)`.replace(/^new address\[\]\(0\)$/, "new address[](0)");
  return null;
}

export function bindCtor(s: TargetSurface, override?: string[]): CtorBinding {
  const ps = s.ctor ?? [];
  if (override) {
    if (override.length !== ps.length) return { error: `constructor takes ${ps.length} arguments; ${override.length} given` };
    const mocks = new Set<Mock>(); for (const e of override) for (const m of ["tokenA", "tokenB", "pair", "feed"] as Mock[]) if (e.includes(m)) mocks.add(m);
    return { exprs: override, mocks: [...mocks], notes: ["constructor arguments given by the caller"] };
  }
  const used = { a: false, b: false }; const mocks = new Set<Mock>(); const exprs: string[] = []; const notes: string[] = [];
  for (const p of ps) {
    const e = ownerArg(p, used, mocks);
    if (e === null) return { error: `constructor parameter ${p.name} (${p.raw}) has no automatic binding; pass --ctor-args` };
    exprs.push(e); notes.push(`${p.name} := ${e}`);
  }
  return { exprs, mocks: [...mocks], notes };
}

// ------------------------------------------------------------------------------------------------ selection
export function selectRules(s: TargetSurface, opts: { only?: string[] | undefined; ctorArgs?: string[] | undefined } = {}): { ctor: CtorBinding; selections: RuleSelection[] } {
  const ctor = bindCtor(s, opts.ctorArgs);
  const rules = RULES.filter((r) => !opts.only || opts.only.includes(r.id));
  return { ctor, selections: rules.map((r) => selectOne(r, s, ctor)) };
}

export function selectOne(r: Rule, s: TargetSurface, ctor: CtorBinding): RuleSelection {
  const sel: RuleSelection = { rule: r.id, applicable: false, reasons: [], missing: [], roles: {}, surface: [], entries: [], callbacks: [], privViews: [] };
  if (s.kind !== "contract") sel.missing.push(`target is ${s.kind}, not a deployable contract`);
  if ("error" in ctor) sel.missing.push(ctor.error);
  for (const spec of r.roles) {
    const b = bindRole(spec, s);
    if (b) { sel.roles[spec.role] = b; sel.reasons.push(`${spec.role} := ${b.signature}`); }
    else if (!spec.optional) sel.missing.push(`role ${spec.role}: none of ${spec.alts.map((a) => a.names.map((n) => `${n}(${a.params.join(",")})`).join(" | ")).join(" | ")}${spec.kind === "payable" ? " (payable)" : ""}`);
  }
  if (r.ctorNeeds && !("error" in ctor)) {
    for (const m of r.ctorNeeds) if (!ctor.mocks.includes(m)) sel.missing.push(`constructor binds no ${m} (needs a ${m === "pair" ? "pool/pair" : m === "feed" ? "oracle/feed" : "token"} constructor argument)`);
  }
  if (r.triggers) {
    const hit = r.triggers.find((t) => t.test(s.source));
    if (hit) sel.reasons.push(`trigger ${hit.source.slice(0, 60)}`); else sel.missing.push(`no code-shape trigger (${r.triggers.map((t) => t.source.slice(0, 40)).join("; ")})`);
  }
  if (r.callbacks) {
    sel.callbacks = s.functions.filter((f) => f.signature && KNOWN_CALLBACKS.includes(f.signature) && !isView(f)).slice(0, 4);
    if (sel.callbacks.length) sel.reasons.push(`callbacks ${sel.callbacks.map((f) => f.signature).join(", ")}`); else sel.missing.push("implements no known third-party callback");
  }
  if (r.entry) {
    const e = r.entry;
    for (const f of s.functions) {
      if (isView(f) || !fnSupported(f)) continue;
      const oi = f.params.findIndex((p) => p.abi === "address" && e.paramName.test(p.name));
      if (oi < 0) continue;
      const bi = f.params.findIndex((p) => p.abi === "bytes");
      if (e.needsBytes && bi < 0) continue;
      sel.entries.push({ fn: f, overrideIndex: oi, bytesIndex: bi >= 0 ? bi : null });
      if (sel.entries.length >= (e.max ?? 4)) break;
    }
    if (sel.entries.length) sel.reasons.push(`entry ${sel.entries.map((x) => `${x.fn.signature} [${x.fn.params[x.overrideIndex]!.name}]`).join(", ")}`);
    else sel.missing.push(`no state-changing function with an address parameter named like ${e.paramName.source}${e.needsBytes ? " and a bytes parameter" : ""}`);
  }
  if (r.surface) {
    const sp = r.surface;
    sel.surface = s.functions.filter((f) => !isView(f) && fnSupported(f) && (!sp.include || sp.include.test(f.name)) && !(sp.exclude && sp.exclude.test(f.name))).slice(0, sp.max ?? 16);
    if (sel.surface.length) sel.reasons.push(`surface ${sel.surface.length} function(s)`); else sel.missing.push(sp.include ? `no function named like ${sp.include.source}` : "no supported state-changing function");
  }
  if (r.id === "R18") {
    for (const f of s.functions) {
      if (!isView(f) || !f.signature) continue;
      if (f.params.length === 0 && PRIVILEGED_VIEW.test(f.name)) sel.privViews.push({ signature: f.signature, arg: "none" });
      else if (f.params.length === 1 && f.params[0]!.abi === "address" && PRIVILEGED_ROLE_VIEW.test(f.name)) { sel.privViews.push({ signature: f.signature, arg: "stranger" }); sel.privViews.push({ signature: f.signature, arg: "attacker" }); }
    }
    sel.reasons.push(`privileged getters ${sel.privViews.length ? [...new Set(sel.privViews.map((v) => v.signature))].join(", ") : "(none: holdings only)"}`);
  }
  if (r.needsEth) sel.reasons.push("ETH-funded actors");
  sel.applicable = sel.missing.length === 0;
  return sel;
}
