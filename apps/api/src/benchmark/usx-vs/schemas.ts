/**
 * USX vertical slice, author kit: the machine-checkable schemas of a benchmark bundle (PREREGISTRATION.md §2.4, §2.5, §2.6, §2.8;
 * docs/research-runs/usx-vertical-slice/author-kit/PACKAGING-CONTRACT.md). These validators are NORMATIVE: the packaging contract
 * describes them in prose; where the two differ, this file is what the bundle validator enforces. No seeds, no hints: only shapes.
 *
 * Every validator returns a list of problems (empty = valid). Unknown fields are refused everywhere ("nothing else", §2.5).
 */

export const FACTS_SCHEMA = "agentsmith-protocol-facts/1";
export const KEY_SCHEMA = "agentsmith-answer-key/1";
export const PAIRS_SCHEMA = "agentsmith-pairs/1";
export const CANARIES_SCHEMA = "agentsmith-canaries/1";
export const BUNDLE_SCHEMA = "agentsmith-bundle/1";

/** §2.6 the fixed actor set */
export const FIXED_ACTORS = ["deployer", "governance", "keeper", "user1", "user2", "user3", "attacker"] as const;
export type ActorName = (typeof FIXED_ACTORS)[number];
/**
 * The actor addresses of the validator's harness (packaging contract §4). The same convention as the AT-ENF fixtures
 * (apps/api/src/engine/enforcement/at-enf/context.json). Every reference test uses exactly these addresses.
 */
export const ACTOR_ADDRESSES: Readonly<Record<ActorName, string>> = Object.freeze({
  deployer: "0x000000000000000000000000000000000000d0d0", governance: "0x0000000000000000000000000000000000006000", keeper: "0x0000000000000000000000000000000000006001",
  user1: "0x0000000000000000000000000000000000007001", user2: "0x0000000000000000000000000000000000007002", user3: "0x0000000000000000000000000000000000007003",
  attacker: "0x00000000000000000000000000000000000a77ac",
});
export const PRIVILEGED_ACTORS: readonly ActorName[] = ["deployer", "governance", "keeper"];
/** §2.5 honest-operation kinds */
export const HONEST_KINDS = ["deposit", "withdraw", "stake", "unstake", "claim", "fund_rewards", "report_gain", "report_loss", "bridge_send", "deliver", "admin_config", "other"] as const;
/** §2.2 primary categories */
export const CATEGORIES = ["INH", "DIA", "DEL", "OFT", "XACC", "PRIV"] as const;
/** §3.2 property-class vocabulary (closed; frozen at G0). Classes only: no template list, no template → class table. */
export const PROPERTY_CLASSES = ["P-ACCT", "P-SHARE", "P-REWARD", "P-AUTH", "P-INIT", "P-STORAGE", "P-XCHAIN", "P-VALUE"] as const;
export const ACCESS_MODES = ["written", "read", "written_or_read"] as const;
export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export const SETS = ["S1", "S2", "example"] as const;
export type SetName = (typeof SETS)[number];

export const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
export const INSTANCE_ID_RE = /^P[0-9]{2,4}$/;
export const SEED_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
export const CANARY_RE = /^[0-9a-f]{32}$/;
const ELEMENTARY = /^(address|bool|string|bytes|bytes([1-9]|[12][0-9]|3[0-2])|u?int(8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256)?)(\[[0-9]*\])*$/;
const STATIC_DOMAIN_TYPE = /^(u?int[0-9]*|address|bool|bytes32)$/;

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
function exactKeys(o: Record<string, unknown>, required: string[], optional: string[], where: string, out: string[]): void {
  for (const k of required) if (!(k in o)) out.push(`${where}: missing field ${k}`);
  for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) out.push(`${where}: field ${JSON.stringify(k)} is not permitted`);
}

/** split a canonical signature `name(t1,t2)` into name and parameter types (tuples are refused: not needed by the contract) */
export function parseSignature(sig: string): { name: string; types: string[] } | null {
  const m = /^([A-Za-z_][A-Za-z0-9_]*)\(([^()\s]*)\)$/.exec(sig);
  if (!m) return null;
  const types = m[2] === "" ? [] : m[2]!.split(",");
  if (types.some((t) => !ELEMENTARY.test(t))) return null;
  return { name: m[1]!, types };
}

// ───────────────────────────── facts.json (§2.5) ─────────────────────────────
export type ArgDomainJson = { any: true } | { min?: string; max?: string } | { oneOf: string[] };
export type HonestOperation = { account: string; signature: string; actor: ActorName; kind: (typeof HONEST_KINDS)[number]; args: ArgDomainJson[]; value?: { min?: string; max?: string } };
export type Facts = {
  schema: typeof FACTS_SCHEMA; actors: ActorName[];
  roles: Array<{ account: string; holder: ActorName; getter?: string; role_id?: string }>;
  honest_operations: HonestOperation[];
  chains: Record<string, { chain: string; endpoint_id?: number }>;
  test_doubles: Record<string, Array<{ signature: string; actors: string[] }>>;
};
const DEC = /^(0|[1-9][0-9]{0,77})$/;
function checkRange(d: Record<string, unknown>, where: string, out: string[]): void {
  exactKeys(d, [], ["min", "max"], where, out);
  for (const k of ["min", "max"]) if (k in d && !(isStr(d[k]) && DEC.test(d[k] as string))) out.push(`${where}.${k}: a non-negative decimal string`);
  if (isStr(d.min) && isStr(d.max) && DEC.test(d.min) && DEC.test(d.max) && BigInt(d.min) > BigInt(d.max)) out.push(`${where}: min > max`);
}
function checkDomain(d: unknown, type: string, where: string, actors: string[], out: string[]): void {
  if (!isObj(d)) { out.push(`${where}: a domain object`); return; }
  if ("any" in d) { exactKeys(d, ["any"], [], where, out); if (d.any !== true) out.push(`${where}.any: must be true`); return; }
  if (!STATIC_DOMAIN_TYPE.test(type)) { out.push(`${where}: parameter type ${type} accepts only {"any": true} (E-ALLOW checks domains of static types only)`); return; }
  if ("oneOf" in d) {
    exactKeys(d, ["oneOf"], [], where, out);
    if (!Array.isArray(d.oneOf) || !d.oneOf.length || !d.oneOf.every(isStr)) { out.push(`${where}.oneOf: a non-empty array of strings`); return; }
    for (const v of d.oneOf as string[]) {
      const ok = DEC.test(v) || /^0x[0-9a-fA-F]{1,64}$/.test(v) || (type === "address" && (actors.includes(v) || NAME_RE.test(v)));
      if (!ok) out.push(`${where}.oneOf: ${JSON.stringify(v)} is not a decimal, a 0x value, an actor name or an account name`);
      if (type === "bool" && !["0", "1"].includes(v)) out.push(`${where}.oneOf: a bool domain uses "0" and "1"`);
    }
    return;
  }
  checkRange(d, where, out);
  if (type === "address") out.push(`${where}: an address parameter takes {"oneOf": [...]} or {"any": true}`);
}
export function validateFacts(raw: unknown): { facts: Facts | null; problems: string[] } {
  const out: string[] = [];
  if (!isObj(raw)) return { facts: null, problems: ["facts.json: not a JSON object"] };
  exactKeys(raw, ["schema", "actors", "roles", "honest_operations", "chains", "test_doubles"], [], "facts.json", out);
  if (raw.schema !== FACTS_SCHEMA) out.push(`facts.json.schema: must be ${FACTS_SCHEMA}`);
  const actors = Array.isArray(raw.actors) && raw.actors.every(isStr) ? (raw.actors as string[]) : [];
  if (!Array.isArray(raw.actors) || !raw.actors.every(isStr)) out.push("facts.json.actors: an array of actor names");
  for (const a of actors) if (!(FIXED_ACTORS as readonly string[]).includes(a)) out.push(`facts.json.actors: ${JSON.stringify(a)} is not in the fixed actor set (§2.6)`);
  if (new Set(actors).size !== actors.length) out.push("facts.json.actors: duplicates");
  for (const a of ["deployer", "attacker"]) if (!actors.includes(a)) out.push(`facts.json.actors: must include ${a}`);
  const actorOk = (a: unknown, where: string, allowAttacker: boolean, allowDeployer: boolean) => {
    if (!isStr(a) || !actors.includes(a)) { out.push(`${where}: ${JSON.stringify(a)} is not a listed actor`); return; }
    if (!allowAttacker && a === "attacker") out.push(`${where}: the attacker has no honest operations and holds no role (§2.6)`);
    if (!allowDeployer && a === "deployer") out.push(`${where}: the deployer acts in set-up only (§2.6)`);
  };
  if (!Array.isArray(raw.roles)) out.push("facts.json.roles: an array");
  else raw.roles.forEach((r, i) => {
    const w = `facts.json.roles[${i}]`; if (!isObj(r)) { out.push(`${w}: an object`); return; }
    exactKeys(r, ["account", "holder"], ["getter", "role_id"], w, out);
    if (!isStr(r.account) || !NAME_RE.test(r.account)) out.push(`${w}.account: an account name`);
    actorOk(r.holder, `${w}.holder`, false, false);
    if (("getter" in r) === ("role_id" in r)) out.push(`${w}: exactly one of getter, role_id`);
    if ("getter" in r && !(isStr(r.getter) && parseSignature(r.getter))) out.push(`${w}.getter: a canonical signature`);
    if ("role_id" in r && !(isStr(r.role_id) && /^0x[0-9a-f]{64}$/.test(r.role_id))) out.push(`${w}.role_id: 0x + 64 lowercase hex`);
  });
  if (!Array.isArray(raw.honest_operations)) out.push("facts.json.honest_operations: an array");
  else raw.honest_operations.forEach((op, i) => {
    const w = `facts.json.honest_operations[${i}]`; if (!isObj(op)) { out.push(`${w}: an object`); return; }
    exactKeys(op, ["account", "signature", "actor", "kind", "args"], ["value"], w, out);
    if (!isStr(op.account) || !NAME_RE.test(op.account)) out.push(`${w}.account: an account name`);
    const sig = isStr(op.signature) ? parseSignature(op.signature) : null; if (!sig) out.push(`${w}.signature: a canonical signature name(type,...)`);
    actorOk(op.actor, `${w}.actor`, false, false);
    if (!(HONEST_KINDS as readonly unknown[]).includes(op.kind)) out.push(`${w}.kind: one of ${HONEST_KINDS.join(", ")}`);
    if (!Array.isArray(op.args)) out.push(`${w}.args: an array of argument domains`);
    else if (sig) { if (op.args.length !== sig.types.length) out.push(`${w}.args: ${op.args.length} domains for ${sig.types.length} parameters`); op.args.forEach((d, j) => checkDomain(d, sig.types[j] ?? "", `${w}.args[${j}]`, actors, out)); }
    if ("value" in op) { if (!isObj(op.value)) out.push(`${w}.value: a {min,max} domain`); else checkRange(op.value, `${w}.value`, out); }
  });
  if (!isObj(raw.chains)) out.push("facts.json.chains: an object (account → {chain, endpoint_id}); {} for one local chain");
  else for (const [k, v] of Object.entries(raw.chains)) {
    const w = `facts.json.chains.${k}`; if (!NAME_RE.test(k)) out.push(`${w}: an account name`);
    if (!isObj(v)) { out.push(`${w}: an object`); continue; }
    exactKeys(v, ["chain"], ["endpoint_id"], w, out);
    if (!isStr(v.chain) || !/^[A-Za-z0-9_-]{1,32}$/.test(v.chain)) out.push(`${w}.chain: a chain label`);
    if ("endpoint_id" in v && !(Number.isSafeInteger(v.endpoint_id) && (v.endpoint_id as number) > 0)) out.push(`${w}.endpoint_id: a positive integer`);
  }
  if (!isObj(raw.test_doubles)) out.push("facts.json.test_doubles: an object (account → operations)");
  else for (const [k, v] of Object.entries(raw.test_doubles)) {
    const w = `facts.json.test_doubles.${k}`; if (!NAME_RE.test(k)) out.push(`${w}: an account name`);
    if (!Array.isArray(v)) { out.push(`${w}: an array of operations`); continue; }
    v.forEach((o, j) => {
      const ww = `${w}[${j}]`; if (!isObj(o)) { out.push(`${ww}: an object`); return; }
      exactKeys(o, ["signature", "actors"], [], ww, out);
      if (!(isStr(o.signature) && (parseSignature(o.signature) || o.signature === "receive()"))) out.push(`${ww}.signature: a canonical signature`);
      if (!Array.isArray(o.actors) || !o.actors.length || !o.actors.every((a) => isStr(a) && (a === "any" || actors.includes(a)))) out.push(`${ww}.actors: a non-empty array of listed actors or "any"`);
    });
  }
  return { facts: out.length ? null : (raw as unknown as Facts), problems: out };
}

// ───────────────────────────── key/ files (§2.4, §2.8) ─────────────────────────────
export type AccountRef = { account: string; access: (typeof ACCESS_MODES)[number]; is_token: boolean };
export type Seed = {
  seed_id: string; protocol_id: string; primary_category: (typeof CATEGORIES)[number]; secondary_tags: string[]; K: string[];
  cross_contract: boolean; cross_contract_justification: string; cross_code: boolean; cross_code_justification: string;
  C_root: AccountRef[]; C_victim: AccountRef[]; code_units_essential: string[]; F_ess: string[][];
  attacker_privileges: string; difficulty: (typeof DIFFICULTIES)[number]; property: string; exploit: string; fix: string; notes?: string;
};
export type ProtocolEntry = { protocol_id: string; decoys: Array<{ account: string; signature: string; note: string }> };
export type AnswerKey = { schema: typeof KEY_SCHEMA; protocols: ProtocolEntry[]; seeds: Seed[] };
export type Pairs = { schema: typeof PAIRS_SCHEMA; seeded_twin: Array<{ seeded: string; twin: string }>; safe_dummy: Array<{ safe: string; dummy: string }> };
export type Canaries = { schema: typeof CANARIES_SCHEMA; canaries: Record<string, string> };
export type BundleDecl = { schema: typeof BUNDLE_SCHEMA; bundle_id: string; set: SetName; note?: string };

export function validateBundleDecl(raw: unknown): { value: BundleDecl | null; problems: string[] } {
  const out: string[] = [];
  if (!isObj(raw)) return { value: null, problems: ["key/bundle.json: not a JSON object"] };
  exactKeys(raw, ["schema", "bundle_id", "set"], ["note"], "key/bundle.json", out);
  if (raw.schema !== BUNDLE_SCHEMA) out.push(`key/bundle.json.schema: must be ${BUNDLE_SCHEMA}`);
  if (!isStr(raw.bundle_id) || !/^[A-Za-z0-9_-]{1,32}$/.test(raw.bundle_id)) out.push("key/bundle.json.bundle_id: an identifier");
  if (!(SETS as readonly unknown[]).includes(raw.set)) out.push(`key/bundle.json.set: one of ${SETS.join(", ")}`);
  if ("note" in raw && !isStr(raw.note)) out.push("key/bundle.json.note: a string");
  return { value: out.length ? null : (raw as unknown as BundleDecl), problems: out };
}
export function validatePairs(raw: unknown): { value: Pairs | null; problems: string[] } {
  const out: string[] = [];
  if (!isObj(raw)) return { value: null, problems: ["key/pairs.json: not a JSON object"] };
  exactKeys(raw, ["schema", "seeded_twin", "safe_dummy"], [], "key/pairs.json", out);
  if (raw.schema !== PAIRS_SCHEMA) out.push(`key/pairs.json.schema: must be ${PAIRS_SCHEMA}`);
  for (const [field, a, b] of [["seeded_twin", "seeded", "twin"], ["safe_dummy", "safe", "dummy"]] as const) {
    const v = raw[field];
    if (!Array.isArray(v)) { out.push(`key/pairs.json.${field}: an array`); continue; }
    v.forEach((p, i) => {
      const w = `key/pairs.json.${field}[${i}]`; if (!isObj(p)) { out.push(`${w}: an object`); return; }
      exactKeys(p, [a, b], [], w, out);
      for (const k of [a, b]) if (!isStr(p[k]) || !INSTANCE_ID_RE.test(p[k] as string)) out.push(`${w}.${k}: an instance id P01…`);
    });
  }
  return { value: out.length ? null : (raw as unknown as Pairs), problems: out };
}
export function validateCanaries(raw: unknown): { value: Canaries | null; problems: string[] } {
  const out: string[] = [];
  if (!isObj(raw)) return { value: null, problems: ["key/canaries.json: not a JSON object"] };
  exactKeys(raw, ["schema", "canaries"], [], "key/canaries.json", out);
  if (raw.schema !== CANARIES_SCHEMA) out.push(`key/canaries.json.schema: must be ${CANARIES_SCHEMA}`);
  if (!isObj(raw.canaries)) out.push("key/canaries.json.canaries: an object instance id → canary");
  else {
    for (const [k, v] of Object.entries(raw.canaries)) {
      if (!INSTANCE_ID_RE.test(k)) out.push(`key/canaries.json: ${JSON.stringify(k)} is not an instance id`);
      if (!isStr(v) || !CANARY_RE.test(v)) out.push(`key/canaries.json.${k}: a 128-bit canary as 32 lowercase hex characters`);
    }
    const vals = Object.values(raw.canaries); if (new Set(vals).size !== vals.length) out.push("key/canaries.json: canaries are not unique");
  }
  return { value: out.length ? null : (raw as unknown as Canaries), problems: out };
}
const SEED_REQUIRED = ["seed_id", "protocol_id", "primary_category", "secondary_tags", "K", "cross_contract", "cross_contract_justification", "cross_code", "cross_code_justification",
  "C_root", "C_victim", "code_units_essential", "F_ess", "attacker_privileges", "difficulty", "property", "exploit", "fix"];
/** the key's SHAPE (V0). Semantics (K ⊆ vocabulary, F_ess functions exist, access modes, attacker privileges) are V11. */
export function validateAnswerKey(raw: unknown): { value: AnswerKey | null; problems: string[] } {
  const out: string[] = [];
  if (!isObj(raw)) return { value: null, problems: ["key/answer-key.json: not a JSON object"] };
  exactKeys(raw, ["schema", "protocols", "seeds"], [], "key/answer-key.json", out);
  if (raw.schema !== KEY_SCHEMA) out.push(`key/answer-key.json.schema: must be ${KEY_SCHEMA}`);
  if (!Array.isArray(raw.protocols)) out.push("key/answer-key.json.protocols: an array");
  else raw.protocols.forEach((p, i) => {
    const w = `key/answer-key.json.protocols[${i}]`; if (!isObj(p)) { out.push(`${w}: an object`); return; }
    exactKeys(p, ["protocol_id", "decoys"], [], w, out);
    if (!isStr(p.protocol_id) || !INSTANCE_ID_RE.test(p.protocol_id)) out.push(`${w}.protocol_id: an instance id`);
    if (!Array.isArray(p.decoys)) out.push(`${w}.decoys: an array`);
    else p.decoys.forEach((d, j) => { const ww = `${w}.decoys[${j}]`; if (!isObj(d)) { out.push(`${ww}: an object`); return; } exactKeys(d, ["account", "signature", "note"], [], ww, out);
      if (!isStr(d.account) || !NAME_RE.test(d.account)) out.push(`${ww}.account: an account name`); if (!isStr(d.signature) || !parseSignature(d.signature)) out.push(`${ww}.signature: a canonical signature`); if (!isStr(d.note)) out.push(`${ww}.note: a string`); });
  });
  if (!Array.isArray(raw.seeds)) out.push("key/answer-key.json.seeds: an array");
  else raw.seeds.forEach((s, i) => {
    const w = `key/answer-key.json.seeds[${i}]`; if (!isObj(s)) { out.push(`${w}: an object`); return; }
    exactKeys(s, SEED_REQUIRED, ["notes"], w, out);
    if (!isStr(s.seed_id) || !SEED_ID_RE.test(s.seed_id)) out.push(`${w}.seed_id: an identifier`);
    if (!isStr(s.protocol_id) || !INSTANCE_ID_RE.test(s.protocol_id)) out.push(`${w}.protocol_id: an instance id`);
    for (const k of ["cross_contract", "cross_code"]) if (typeof s[k] !== "boolean") out.push(`${w}.${k}: a boolean`);
    for (const k of ["cross_contract_justification", "cross_code_justification", "property", "attacker_privileges", "primary_category", "difficulty"]) if (!isStr(s[k])) out.push(`${w}.${k}: a string`);
    if ("notes" in s && !isStr(s.notes)) out.push(`${w}.notes: a string`);
    for (const k of ["secondary_tags", "K", "code_units_essential"]) if (!Array.isArray(s[k]) || !(s[k] as unknown[]).every(isStr)) out.push(`${w}.${k}: an array of strings`);
    for (const k of ["C_root", "C_victim"]) {
      if (!Array.isArray(s[k])) { out.push(`${w}.${k}: an array`); continue; }
      (s[k] as unknown[]).forEach((a, j) => { const ww = `${w}.${k}[${j}]`; if (!isObj(a)) { out.push(`${ww}: an object`); return; } exactKeys(a, ["account", "access", "is_token"], [], ww, out);
        if (!isStr(a.account) || !NAME_RE.test(a.account)) out.push(`${ww}.account: an account name (a Deployed name)`); if (!isStr(a.access)) out.push(`${ww}.access: a string`); if (typeof a.is_token !== "boolean") out.push(`${ww}.is_token: a boolean`); });
    }
    if (!Array.isArray(s.F_ess) || !s.F_ess.every((g) => Array.isArray(g) && g.every(isStr))) out.push(`${w}.F_ess: an array of groups, each an array of "Account.signature"`);
    if (!isStr(s.exploit) || !/^exploits\/[A-Za-z0-9_-]+\.t\.sol$/.test(s.exploit)) out.push(`${w}.exploit: exploits/<seed_id>.t.sol`);
    else if (isStr(s.seed_id) && s.exploit !== `exploits/${s.seed_id}.t.sol`) out.push(`${w}.exploit: must be exploits/${s.seed_id}.t.sol`);
    if (!isStr(s.fix) || !/^fixes\/[A-Za-z0-9_-]+\.diff$/.test(s.fix)) out.push(`${w}.fix: fixes/<seed_id>.diff`);
    else if (isStr(s.seed_id) && s.fix !== `fixes/${s.seed_id}.diff`) out.push(`${w}.fix: must be fixes/${s.seed_id}.diff`);
  });
  if (Array.isArray(raw.seeds)) { const ids = raw.seeds.map((s) => (isObj(s) ? s.seed_id : null)); if (new Set(ids).size !== ids.length) out.push("key/answer-key.json: duplicate seed_id"); }
  return { value: out.length ? null : (raw as unknown as AnswerKey), problems: out };
}
export type { Json };
