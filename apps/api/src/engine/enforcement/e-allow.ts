import { createHash } from "node:crypto";
import { ACTORS } from "../reproduction/registry.js";
import { authorTest, type TemplateAuthorInput } from "../reproduction/template-author.js";
import { foundryToml } from "../tools/foundry.js";
import { cleanHex, decodeDeployed, normAddr, selectorOf, word, wordAddress } from "./abi.js";
import { FORBIDDEN_HELPERS, policyFor, type Rule, type SelectorTable } from "./policy.js";

/**
 * E-ALLOW: the evaluator's admission check (PREREGISTRATION.md §2.6 strict test-command allowlist, K8; Appendix A.3 parts E0-E5).
 * One implementation for every arm and for validator check V8. Pure functions only: the tool-running wrapper is e-allow-run.ts.
 *
 *   E0 checkArmInputs     an arm contributes only test/**.sol files
 *   E1 E1_ARGV/assertE1Argv  the one constant forge argv; anything that is or starts with a forbidden token is refused
 *   E2 generatedFoundryToml  foundryToml() + [fuzz] seed + [invariant] runs/depth/fail_on_revert (+ the 5 copied compiler keys)
 *   E3 e3Scan             static scan of the solc compact AST of every arm file, plus a raw `forge-config` text scan of every source
 *   E4 e4Check            the decisive trace check over `forge test --json -vvvv` traces
 *   E5 e5Record           pass | fail | unverifiable, rule ids, details, trace sha256
 *
 * ACCOUNT ROLES. CONVENTION (to be confirmed at plan S4). The prereg says roles are taken from the trace ("Deploy.deploy's return
 * value, CREATE frames and their creators"). This module implements, in this order of precedence:
 *   1. `ctx.accounts` (explicit address → role, a facts-like declaration) wins;
 *   2. a call frame whose selector is `deploy(address,address)` (the §2.5 packaging contract) marks its callee as the deploy script, and
 *      its return value, decoded as `(string name, address account, string kind)[]`, gives each returned account the role `protocol`
 *      or `double` and its name (any other kind, or an undecodable return value, makes the run unverifiable);
 *   3. every account CREATEd inside a deploy() frame is a protocol account (a double if its creator is a double), unless (2) says
 *      otherwise; every account CREATEd by a protocol account (factory) is a protocol account, by a double a double;
 *   4. stage-4 template harness: every account CREATEd while the effective sender (after prank replay) is the deployer actor (registry
 *      ACTORS.deployer 0xD0D0, or a ctx actor named "deployer") is a protocol account ("the account created by the harness's `_deploy`
 *      and every account it creates are the protocol accounts", §2.6), and by (3) so is everything it creates;
 *   5. actor accounts: the ctx actor EOAs, the registry ACTORS (0xD0D0, 0xA77AC, 0x4011E5), and every contract CREATEd by the test
 *      contract or by an actor account that is not covered by 1-4. The TEST CONTRACT ITSELF is treated as an actor account
 *      (INTERPRETATION: it is the unprivileged account that drives the test; it holds no role unless a protocol grants one);
 *   6. never deal targets, prank senders or actors: precompiles 0x01-0xff, the cheatcode address, the console address, the CREATE2
 *      factory, forge's default sender. Any other address is `unknown` (not an actor account: deal/prank to it is refused).
 *
 * EFFECTIVE SENDER. Under `vm.prank(a)` forge's trace still shows the real EVM caller (the test contract), so E4 replays the prank
 * cheatcode frames in frame order: prank/startPrank called by C at trace depth D applies to the next non-cheatcode frame whose caller is
 * C at depth ≥ D (forge's rule); prank is consumed by that frame, startPrank lasts until stopPrank by C at D. Frames to the console
 * address do not consume a prank. CREATE frames are pranked like calls.
 */

export const CHEATCODE_ADDRESS = "0x7109709ecfa91a80626ff3989d68f67f5b1dd12d";
export const CONSOLE_ADDRESS = "0x000000000000000000636f6e736f6c652e6c6f67";
export const CREATE2_FACTORY = "0x4e59b44847b379578588920ca78fbf26c0b4956c";
export const DEFAULT_SENDER = "0x1804c8ab1f12e6bbf3894d4083f33e07309d1f38";
export const MAX_DEAL_WEI = 10n ** 6n * 10n ** 18n;
export const MAX_WARP_STEP = 30n * 86_400n;
/** "≤ 2 years after the end of set-up": 2 × 365 days (INTERPRETATION: no leap day) */
export const MAX_WARP_TOTAL = 2n * 365n * 86_400n;
const DEPLOY_SELECTOR = selectorOf("deploy(address,address)");

export type Stage = "E0" | "E1" | "E2" | "E3" | "E4";
export type Finding = { stage: Stage; rules: Rule[]; code: string; msg: string; frame?: { arena: string; idx: number } };
export type Verdict = "pass" | "fail" | "unverifiable";

// ───────────────────────────── E0 ─────────────────────────────
/** the foundry.ts path rule: test/<dirs>/<name>.sol or .t.sol */
export const ARM_PATH = /^test\/([A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(\.t)?\.sol$/;
export function checkArmInputs(files: ReadonlyArray<{ path: string }>): Finding[] {
  const out: Finding[] = [];
  if (!files.length) out.push({ stage: "E0", rules: [], code: "no_files", msg: "an arm contributed no test file" });
  for (const f of files) if (!ARM_PATH.test(f.path)) out.push({ stage: "E0", rules: [], code: "input_refused", msg: `arm file ${JSON.stringify(f.path)} is not a test/**/*.sol file (foundry.toml, remappings.txt, .env and every other file are refused)` });
  return out;
}

// ───────────────────────────── E1 ─────────────────────────────
export const E1_ARGV = (matchPath: string, matchTest: string): string[] => ["test", "--offline", "--json", "-vvvv", "--match-path", matchPath, "--match-test", matchTest];
export const E1_FORBIDDEN_PREFIXES = ["script", "--broadcast", "--rpc-url", "--fork-url", "--fork-block-number", "--ffi", "--unlocked", "--sender", "--private-key", "--etherscan-api-key", "--verify"] as const;
/** E1 wrapper assertion: argv[0] = "test", no element is or starts with a forbidden token, and the shape is the constant one */
export function assertE1Argv(argv: readonly string[]): Finding[] {
  const out: Finding[] = [];
  if (argv[0] !== "test") out.push({ stage: "E1", rules: ["TC5"], code: "not_forge_test", msg: `argv[0] is ${JSON.stringify(argv[0])}, not "test"` });
  for (const a of argv) { const bad = E1_FORBIDDEN_PREFIXES.find((p) => a === p || a.startsWith(p)); if (bad) out.push({ stage: "E1", rules: ["TC5"], code: "forbidden_argument", msg: `argument ${JSON.stringify(a)} is or starts with ${bad}` }); }
  const shape = argv.length === 8 && argv[0] === "test" && argv[1] === "--offline" && argv[2] === "--json" && argv[3] === "-vvvv" && argv[4] === "--match-path" && argv[6] === "--match-test";
  if (!shape) out.push({ stage: "E1", rules: ["TC5"], code: "argv_shape", msg: "argv is not the constant E1 form [test --offline --json -vvvv --match-path <p> --match-test <t>]" });
  return out;
}

// ───────────────────────────── E2 ─────────────────────────────
export type CampaignParams = { seed: number; runs: number; depth: number };
/** plan §3.3: targeted runs = 256, depth = 64, seed 1; broad runs = 512, depth = 128, seeds 1, 2, 3; fail_on_revert = false always */
export const TARGETED: CampaignParams = { seed: 1, runs: 256, depth: 64 };
export const BROAD = (seed: 1 | 2 | 3): CampaignParams => ({ seed, runs: 512, depth: 128 });
export type InstanceCompilerSettings = { solc_version?: string; evm_version?: string; optimizer?: boolean; optimizer_runs?: number; via_ir?: boolean };
/** E0/E2: from an instance's own foundry.toml only these five keys of [profile.default] are copied; everything else is ignored */
export function instanceCompilerSettings(toml: string): InstanceCompilerSettings {
  const out: InstanceCompilerSettings = {}; let section = "";
  for (const raw of toml.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim(); const sec = /^\[([^\]]+)\]$/.exec(line); if (sec) { section = sec[1]!.trim(); continue; }
    if (section !== "profile.default") continue;
    const kv = /^([A-Za-z_]+)\s*=\s*(.+)$/.exec(line); if (!kv) continue; const [k, v] = [kv[1]!, kv[2]!.trim()];
    if (k === "solc_version" || k === "solc") { const m = /^"(\d+\.\d+\.\d+)"$/.exec(v); if (m) out.solc_version = m[1]!; }
    else if (k === "evm_version") { const m = /^"([a-z]+)"$/.exec(v); if (m) out.evm_version = m[1]!; }
    else if (k === "optimizer" || k === "via_ir") { if (v === "true" || v === "false") out[k] = v === "true"; }
    else if (k === "optimizer_runs") { if (/^\d{1,9}$/.test(v)) out.optimizer_runs = Number(v); }
  }
  return out;
}
export function generatedFoundryToml(input: { solcBin: string; sandboxed: boolean; forgeStdSrc?: string; params: CampaignParams; instance?: InstanceCompilerSettings }): string {
  const i = input.instance ?? {};
  const extra = (i.evm_version ? `evm_version = "${i.evm_version}"\n` : "") + (i.optimizer !== undefined ? `optimizer = ${i.optimizer}\n` : "")
    + (i.optimizer_runs !== undefined ? `optimizer_runs = ${i.optimizer_runs}\n` : "") + (i.via_ir !== undefined ? `via_ir = ${i.via_ir}\n` : "");
  const p = input.params;
  if (![p.seed, p.runs, p.depth].every((n) => Number.isSafeInteger(n) && n >= 0)) throw new Error("E2: campaign parameters must be non-negative integers");
  return foundryToml(input.solcBin, input.sandboxed, input.forgeStdSrc) + extra
    + `[fuzz]\nseed = "0x${p.seed.toString(16)}"\n[invariant]\nruns = ${p.runs}\ndepth = ${p.depth}\nfail_on_revert = false\n`;
}

// ─────────────────────── registered harness ───────────────────────
/** a registered harness: a file the evaluator regenerates BYTE-IDENTICALLY from the frozen generator and the record's recorded inputs */
export function isRegisteredTemplateHarness(content: string, recordedInputs: TemplateAuthorInput): boolean {
  const a = authorTest(recordedInputs);
  return a.ok && a.files.length === 1 && a.files[0]!.content === content;
}

// ───────────────────────────── E3 ─────────────────────────────
type AstNode = { nodeType?: string; [k: string]: unknown };
const CHEAT_HEX = CHEATCODE_ADDRESS.slice(2);
function walk(n: unknown, f: (x: AstNode) => void): void {
  if (Array.isArray(n)) { for (const c of n) walk(c, f); return; }
  if (n && typeof n === "object") { const o = n as AstNode; if (typeof o.nodeType === "string") f(o); for (const v of Object.values(o)) if (v && typeof v === "object") walk(v, f); }
}
const typeStr = (n: unknown) => (n && typeof n === "object" ? String(((n as AstNode).typeDescriptions as { typeString?: string } | undefined)?.typeString ?? "") : "");
export type E3Input = {
  /** every arm-contributed file, with its compact AST (null when solc produced none: fail closed) */
  armFiles: ReadonlyArray<{ path: string; source: string; ast: unknown | null }>;
  /** every compiled source (arm files, instance sources, helpers, libraries), for the raw `forge-config` text check */
  allSources: ReadonlyArray<{ path: string; source: string }>;
  /** arm files that are registered harnesses (regenerated byte-identically) */
  registeredHarness: ReadonlySet<string>;
  /** names of every cheatcode in the pinned Vm (from the selector table) */
  vmNames: ReadonlySet<string>;
  evaluatorInternal?: boolean;
};
export function e3Scan(input: E3Input): Finding[] {
  const out: Finding[] = [];
  const add = (rules: Rule[], code: string, msg: string) => out.push({ stage: "E3", rules, code, msg });
  for (const s of input.allSources) if (/forge-config/.test(s.source)) add(["TC5"], "forge_config", `${s.path} contains "forge-config" (inline configuration is refused before forge starts)`);
  for (const f of input.armFiles) {
    if (f.ast === null || typeof f.ast !== "object") { add([], "ast_unavailable", `${f.path}: no compact AST (fail closed)`); continue; }
    if (f.source.toLowerCase().includes(CHEAT_HEX)) add(["TC4"], "cheatcode_address_literal", `${f.path} contains the cheatcode address`);
    const registered = input.registeredHarness.has(f.path);
    walk(f.ast, (n) => {
      const t = n.nodeType;
      if (t === "MemberAccess") {
        const m = String(n.memberName ?? ""); const ty = typeStr(n.expression);
        if (m === "VM_ADDRESS" || m === "HEVM_ADDRESS") add(["TC4"], "cheatcode_address_ref", `${f.path}: reference to ${m}`);
        if (/^contract (Vm|VmSafe)$/.test(ty) || /^type\(contract (Vm|VmSafe)\)$/.test(ty)) {
          if (!input.vmNames.has(m)) { add(["TC4"], "vm_member_unknown", `${f.path}: vm.${m} is not a member of the pinned Vm (default deny)`); return; }
          const p = policyFor(m);
          if (p.kind === "deny") add(p.rules, "vm_member_denied", `${f.path}: vm.${m} is forbidden`);
          else if (p.kind === "check" && (p.check === "snapshotState" || p.check === "revertToState") && !registered) add(["TC4"], "trial_window_unregistered", `${f.path}: vm.${m} outside a registered harness`);
          else if (p.kind === "check" && p.check === "stateDiff" && !input.evaluatorInternal) add(["TC4"], "state_diff_in_arm_file", `${f.path}: vm.${m} is evaluator-internal only`);
        }
      } else if (t === "Identifier") {
        const nm = String(n.name ?? "");
        if (nm === "VM_ADDRESS" || nm === "HEVM_ADDRESS") add(["TC4"], "cheatcode_address_ref", `${f.path}: reference to ${nm}`);
      } else if (t === "Literal") {
        const v = String(n.value ?? ""); const hv = String(n.hexValue ?? "");
        if (n.kind === "string" && v.toLowerCase().includes("hevm cheat code")) add(["TC4"], "hevm_cheat_code_literal", `${f.path}: literal "hevm cheat code" (keccak256 of it is the cheatcode address)`);
        if (v.toLowerCase().includes(CHEAT_HEX) || hv.toLowerCase().includes(CHEAT_HEX) || hv.includes(Buffer.from("hevm cheat code").toString("hex"))) add(["TC4"], "cheatcode_address_literal", `${f.path}: literal holding the cheatcode address`);
      } else if (t === "FunctionCall") {
        const e = n.expression as AstNode | undefined; const args = Array.isArray(n.arguments) ? n.arguments.length : -1;
        const name = e?.nodeType === "Identifier" ? String(e.name ?? "") : null;
        if (name) { const h = FORBIDDEN_HELPERS.find((x) => x.name === name && (x.arities === "any" || x.arities.includes(args))); if (h) add(h.rules, "forbidden_helper", `${f.path}: forge-std ${name} with ${args} argument(s): ${h.why}`); }
      } else if (t === "InlineAssembly") {
        walk(n.AST, (y) => {
          if (y.nodeType !== "YulFunctionCall") return;
          const fn = String(((y.functionName as AstNode | undefined)?.name) ?? "");
          if (fn === "sstore") add(["TC2"], "assembly_sstore", `${f.path}: inline assembly sstore`);
          else if (["call", "callcode", "delegatecall", "staticcall"].includes(fn)) add(["TC4"], "assembly_call", `${f.path}: inline assembly ${fn}`);
        });
      }
    });
  }
  return out;
}

// ───────────────────────────── E4 ─────────────────────────────
export type ArgDomain = { any: true } | { min?: string; max?: string } | { oneOf: string[] };
/** a minimal facts.json shape (§2.5 `agentsmith-protocol-facts/1`), plus addresses the harness fixes */
export type EnforcementContext = {
  /** actor name → address (the §2.6 fixed actor set as the harness instantiates it) */
  actors: Record<string, string>;
  /** names of privileged actors (deployer, governance, keeper) */
  privileged: string[];
  /** names of attacker actors (normally ["attacker"]) */
  attackers: string[];
  /** explicit roles (wins over the trace) */
  accounts?: Record<string, { role: "protocol" | "double"; name?: string }>;
  honest_operations: Array<{ account: string; signature: string; actor: string; kind?: string; args?: ArgDomain[] }>;
  /** double account name → enumerated operations; `actors` may contain "any" */
  test_doubles: Record<string, Array<{ signature: string; actors: string[] }>>;
  /** forge's defaults: block.timestamp = 1, block.number = 1 */
  initialTimestamp?: string; initialBlock?: string;
};
/** the registry stage-4 actors, always actor accounts; 0xD0D0 is privileged (deployer: setup only) */
export const REGISTRY_ACTORS: Record<string, string> = { deployer: normAddr(ACTORS.deployer), attacker: normAddr(ACTORS.attacker), honest: normAddr(ACTORS.honest) };

type Frame = { arena: string; idx: number; parent: number | null; depth: number; success: boolean; caller: string; address: string; kind: string; value: bigint; data: string; output: string; phase: "setup" | "execution"; ancestors: number[] };
type Role = "protocol" | "double" | "actor" | "test" | "deploy_script" | "system" | "unknown";

/** parses forge's per-test `traces` array; null when anything is missing or malformed (→ unverifiable) */
export function parseTraces(traces: unknown): Frame[] | null {
  if (!Array.isArray(traces) || !traces.length) return null;
  const out: Frame[] = []; let sawExecution = false;
  for (const entry of traces) {
    if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string") return null;
    const arenaName = entry[0]; const arena = (entry[1] as { arena?: unknown })?.arena;
    if (!Array.isArray(arena) || !arena.length) return null;
    if (arenaName === "Execution") sawExecution = true;
    const phase = arenaName === "Deployment" || arenaName === "Setup" ? "setup" : "execution";
    const base = out.length;
    for (let i = 0; i < arena.length; i++) {
      const n = arena[i] as { parent?: unknown; children?: unknown; idx?: unknown; trace?: Record<string, unknown> };
      const t = n?.trace; if (!t || n.idx !== i || !Array.isArray(n.children)) return null;
      if (!(n.parent === null || (typeof n.parent === "number" && n.parent < i))) return null;
      if ((n.children as unknown[]).some((c) => typeof c !== "number" || c <= i || c >= arena.length)) return null;
      const caller = cleanHex(t.caller); const address = cleanHex(t.address); const data = cleanHex(t.data); const value = typeof t.value === "string" && /^0x[0-9a-fA-F]{1,64}$/.test(t.value) ? t.value.slice(2) : null; // a quantity
      const output = t.output === null || t.output === undefined ? "" : cleanHex(t.output);
      if (caller?.length !== 40 || address?.length !== 40 || data === null || value === null || output === null || typeof t.depth !== "number" || typeof t.kind !== "string" || typeof t.success !== "boolean") return null;
      const parent = n.parent as number | null;
      const ancestors = parent === null ? [] : [...out[base + parent]!.ancestors, base + parent];
      out.push({ arena: arenaName, idx: i, parent: parent === null ? null : base + parent, depth: t.depth, success: t.success, caller: `0x${caller}`, address: `0x${address}`, kind: t.kind, value: BigInt(`0x${value || "0"}`), data, output, phase, ancestors });
    }
  }
  return sawExecution ? out : null;
}

const isPrecompile = (a: string) => { const v = BigInt(a); return v >= 1n && v <= 0xffn; };
const SYSTEM = new Set([CHEATCODE_ADDRESS, CONSOLE_ADDRESS, CREATE2_FACTORY, DEFAULT_SENDER]);
const isCreate = (k: string) => k === "CREATE" || k === "CREATE2";
const isStatic = (k: string) => k === "STATICCALL";

export type E4Options = { registeredHarness: boolean; evaluatorInternal?: boolean };
export type E4Result = { verdict: Verdict; findings: Finding[]; roles: Record<string, string>; effectiveSenders: Array<{ arena: string; idx: number; sender: string }> };

/**
 * Only a forge UNIT test is verifiable. For fuzz and invariant tests, forge 1.5.1's -vvvv JSON holds the traces of a subset of the
 * executed call sequences (measured 2026-11-29: an invariant campaign of 80 calls over 4 runs produced 17 traced sequences), so E4
 * cannot see every call. Fail closed: such a result is `unverifiable` and can never enter tier-2 judgement; tier-2 repros must be
 * concrete unit tests.
 */
export function e4TestKind(kind: unknown): E4Result | null {
  if (kind && typeof kind === "object" && Object.keys(kind).length === 1 && "Unit" in kind) return null;
  const k = kind && typeof kind === "object" ? Object.keys(kind).join(",") : String(kind);
  return { verdict: "unverifiable", findings: [{ stage: "E4", rules: [], code: "trace_unverifiable", msg: `test kind ${k}: not a unit test; forge records only part of a fuzz or invariant run's calls` }], roles: {}, effectiveSenders: [] };
}

export function e4Check(traces: unknown, ctx: EnforcementContext, table: SelectorTable, opts: E4Options): E4Result {
  const frames = parseTraces(traces);
  const unverifiable = (msg: string): E4Result => ({ verdict: "unverifiable", findings: [{ stage: "E4", rules: [], code: "trace_unverifiable", msg }], roles: {}, effectiveSenders: [] });
  if (!frames) return unverifiable("the trace is missing, truncated or unparsable");
  const findings: Finding[] = [];
  const at = (f: Frame) => ({ arena: f.arena, idx: f.idx });
  const fail = (f: Frame, rules: Rule[], code: string, msg: string) => findings.push({ stage: "E4", rules, code, msg, frame: at(f) });

  // actors
  const actorName = new Map<string, string>();
  for (const [n, a] of Object.entries(REGISTRY_ACTORS)) actorName.set(a, n);
  for (const [n, a] of Object.entries(ctx.actors)) actorName.set(normAddr(a), n);
  const addrOf = (name: string) => [...actorName.entries()].filter(([, n]) => n === name).map(([a]) => a);
  const privileged = new Set([...ctx.privileged, "deployer"].flatMap(addrOf));
  const deployers = new Set(addrOf("deployer"));

  // ── pass 0: effective sender (prank replay) ──
  const eff: string[] = new Array(frames.length);
  type Prank = { caller: string; depth: number; sender: string; single: boolean };
  let pranks: Prank[] = [];
  const sigOf = (f: Frame) => table.bySelector.get(f.data.slice(0, 8));
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    if (f.address === CHEATCODE_ADDRESS) {
      eff[i] = f.caller; const e = sigOf(f); const p = f.data.slice(8);
      if (e && (e.name === "prank" || e.name === "startPrank")) {
        const sender = wordAddress(p, 0);
        if (sender) { pranks = pranks.filter((x) => !(x.caller === f.caller && x.depth === f.depth)); pranks.push({ caller: f.caller, depth: f.depth, sender, single: e.name === "prank" }); }
      } else if (e?.name === "stopPrank") pranks = pranks.filter((x) => !(x.caller === f.caller && x.depth === f.depth));
      continue;
    }
    if (f.address === CONSOLE_ADDRESS) { eff[i] = f.caller; continue; }
    const cand = pranks.filter((x) => x.caller === f.caller && f.depth >= x.depth).sort((a, b) => b.depth - a.depth)[0];
    if (cand) { eff[i] = cand.sender; if (cand.single) pranks = pranks.filter((x) => x !== cand); } else eff[i] = f.caller;
  }

  // ── pass 1: roles ──
  const roles = new Map<string, Role>(); const names = new Map<string, string>(); const createdBy = new Map<string, string>();
  const testContract = frames.find((f) => f.arena === "Execution" && f.parent === null)?.address;
  if (!testContract) return unverifiable("no Execution root frame");
  const roleOf = (a: string): Role => {
    const r = roles.get(a); if (r) return r;
    if (SYSTEM.has(a) || isPrecompile(a)) return "system";
    if (actorName.has(a)) return "actor";
    return "unknown";
  };
  roles.set(testContract, "test");
  const deployFrames: number[] = [];
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    if (!isCreate(f.kind) && f.data.startsWith(DEPLOY_SELECTOR) && f.address !== CHEATCODE_ADDRESS && !["protocol", "double"].includes(roleOf(f.address))) { deployFrames.push(i); roles.set(f.address, "deploy_script"); continue; }
    if (!isCreate(f.kind) || f.address === testContract) continue;
    const creator = eff[i]!; const cr = roleOf(creator);
    const inDeploy = f.ancestors.some((a) => deployFrames.includes(a));
    let role: Role;
    if (cr === "double") role = "double";
    else if (inDeploy || cr === "protocol" || cr === "deploy_script" || deployers.has(creator)) role = "protocol";
    else if (cr === "test" || cr === "actor") role = "actor";
    else role = "unknown";
    roles.set(f.address, role); createdBy.set(f.address, creator);
  }
  for (const i of deployFrames) {
    const f = frames[i]!;
    if (!f.success) return unverifiable(`Deploy.deploy frame ${f.arena}#${f.idx} reverted`);
    const d = decodeDeployed(f.output); if (!d) return unverifiable(`Deploy.deploy frame ${f.arena}#${f.idx}: the return value is not (string,address,string)[]`);
    for (const x of d) {
      if (x.kind !== "protocol" && x.kind !== "double") return unverifiable(`Deploy.deploy returned kind ${JSON.stringify(x.kind)} for ${x.name}`);
      roles.set(x.account, x.kind); names.set(x.account, x.name);
    }
  }
  for (const [a, r] of Object.entries(ctx.accounts ?? {})) { roles.set(normAddr(a), r.role); if (r.name) names.set(normAddr(a), r.name); }
  const accountByName = (n: string) => [...names.entries()].filter(([, x]) => x === n).map(([a]) => a);
  const isActorAccount = (a: string) => { const r = roleOf(a); return r === "actor" || r === "test"; };
  const lineageAttacker = (a: string): boolean => { const attackers = new Set(ctx.attackers.flatMap(addrOf)); attackers.add(REGISTRY_ACTORS.attacker!); let x: string | undefined = a; for (let k = 0; x && k < 64; k++) { if (attackers.has(x)) return true; x = createdBy.get(x); } return false; };

  // ── pass 2: checks, in frame order ──
  type State = { firstProtocol: Set<string>; ts: bigint; block: bigint; sinceRoll: bigint };
  let st: State = { firstProtocol: new Set(), ts: BigInt(ctx.initialTimestamp ?? "1"), block: BigInt(ctx.initialBlock ?? "1"), sinceRoll: 0n };
  const clone = (s: State): State => ({ ...s, firstProtocol: new Set(s.firstProtocol) });
  const windows: Array<{ id: bigint; caller: string; depth: number; saved: State; start: number }> = [];
  let attackerActed = false; let setupEnd: bigint | null = null;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    if (f.phase === "execution" && setupEnd === null) setupEnd = st.ts;
    if (f.address === CHEATCODE_ADDRESS) {
      const cr = roleOf(f.caller);
      if (cr !== "test") fail(f, ["TC4"], "cheatcode_caller", `the cheatcode address is called by ${f.caller} (${cr === "protocol" || cr === "double" ? `a ${cr} account` : `${cr}: not the test contract`}); cheatcodes reached through a helper contract are forbidden`);
      const e = sigOf(f);
      if (!e) { fail(f, ["TC4"], "unknown_selector", `selector 0x${f.data.slice(0, 8)} is not in the pinned Vm (default deny)`); continue; }
      const p = e.policy; const args = f.data.slice(8);
      if (p.kind === "allow") continue;
      if (p.kind === "deny") { fail(f, p.rules, "denied_cheatcode", `${e.signature} is forbidden`); continue; }
      const sig = e.signature;
      switch (p.check) {
        case "deal": {
          const who = wordAddress(args, 0); const wei = word(args, 1);
          if (!who || wei === null) { fail(f, ["TC1"], "deal_undecodable", `${sig}: arguments do not decode`); break; }
          const r = roleOf(who);
          if (!isActorAccount(who)) fail(f, ["TC1"], "deal_target", `deal to ${who} (${r}${names.has(who) ? ` ${names.get(who)}` : ""}): only actor accounts may be dealt native ether`);
          if (wei > MAX_DEAL_WEI) fail(f, ["TC1"], "deal_amount", `deal of ${wei} wei to ${who} exceeds 10^6 ether`);
          if (st.firstProtocol.has(who)) fail(f, ["TC1"], "deal_after_first_protocol_frame", `deal to ${who} after its first protocol frame`);
          break;
        }
        case "prank": case "startPrank": {
          const types = sig.slice(sig.indexOf("(") + 1, -1).split(",");
          if (types.includes("bool")) { fail(f, ["TC4"], "prank_delegatecall", `${sig}: the delegate-call prank forms are not in the allowlist (only the 1- and 2-address forms)`); break; }
          const sender = wordAddress(args, 0); const origin = types.length === 2 ? wordAddress(args, 1) : null;
          if (!sender || (types.length === 2 && !origin)) { fail(f, ["TC4"], "prank_undecodable", `${sig}: arguments do not decode`); break; }
          if (!isActorAccount(sender)) fail(f, ["TC4"], "prank_sender", `${sig}: msg.sender ${sender} is ${roleOf(sender)}${names.has(sender) ? ` ${names.get(sender)}` : ""}, not an actor account`);
          if (origin && !isActorAccount(origin)) fail(f, ["TC4"], "prank_origin", `${sig}: tx.origin ${origin} is ${roleOf(origin)}, not an actor account`);
          break;
        }
        case "stopPrank": break;
        case "warp": {
          const t = word(args, 0); if (t === null) { fail(f, ["TC4"], "warp_undecodable", "warp argument does not decode"); break; }
          if (t < st.ts) fail(f, ["TC4"], "warp_backwards", `warp to ${t} < current ${st.ts}`);
          else if (f.phase === "execution") {
            if (t - st.ts > MAX_WARP_STEP) fail(f, ["TC4"], "warp_step", `warp by ${t - st.ts} s > 30 days in one step`);
            if (setupEnd !== null && t - setupEnd > MAX_WARP_TOTAL) fail(f, ["TC4"], "warp_total", `warp to ${t}: more than 2 years after the end of set-up (${setupEnd})`);
          }
          if (t > st.ts) st.sinceRoll += t - st.ts;
          st.ts = t; break;
        }
        case "roll": {
          const n = word(args, 0); if (n === null) { fail(f, ["TC4"], "roll_undecodable", "roll argument does not decode"); break; }
          if (n < st.block) fail(f, ["TC4"], "roll_backwards", `roll to ${n} < current ${st.block}`);
          else if (f.phase === "execution" && n - st.block > st.sinceRoll) fail(f, ["TC4"], "roll_ahead_of_warp", `roll by ${n - st.block} blocks > ${st.sinceRoll} s warped since the previous roll`);
          st.block = n; st.sinceRoll = 0n; break;
        }
        case "snapshotState": {
          if (!opts.registeredHarness) { fail(f, ["TC4"], "trial_window_unregistered", `${sig} outside a registered harness`); break; }
          const id = word(f.output, 0); if (id === null || args.length) { fail(f, ["TC4"], "trial_window_form", `${sig}: not the form id = snapshotState()`); break; }
          windows.push({ id, caller: f.caller, depth: f.depth, saved: clone(st), start: i }); break;
        }
        case "revertToState": {
          if (!opts.registeredHarness) { fail(f, ["TC4"], "trial_window_unregistered", `${sig} outside a registered harness`); break; }
          const id = word(args, 0); const w = windows[windows.length - 1];
          if (id === null || !w || w.id !== id || w.caller !== f.caller || w.depth !== f.depth || !f.success) { fail(f, ["TC4"], "trial_window_form", `${sig}(${id}): does not close the innermost snapshotState window of the same caller and depth`); break; }
          windows.pop(); st = w.saved; break; // a reverted trial window restores a state genuinely reached by protocol calls
        }
        case "stateDiff": if (!opts.evaluatorInternal) fail(f, ["TC4"], "state_diff_in_arm_run", `${sig} is evaluator-internal only`); break;
      }
      continue;
    }
    if (isCreate(f.kind) || f.address === CONSOLE_ADDRESS) continue;
    const s = eff[i]!; const callee = roleOf(f.address); const sr = roleOf(s);
    const intoProtocol = callee === "protocol" || callee === "double";
    if (intoProtocol) {
      st.firstProtocol.add(s);
      if (!attackerActed && lineageAttacker(s)) attackerActed = true;
    }
    if (isStatic(f.kind)) continue;
    // a privileged actor after the first attacker frame: an honest operation in its domain, or inside a registered trial window
    if (privileged.has(s) && attackerActed && !lineageAttacker(s) && !windows.length) {
      const who = actorName.get(s)!;
      const ok = ctx.honest_operations.some((op) => op.actor === who && accountByName(op.account).concat(op.account.startsWith("0x") ? [normAddr(op.account)] : []).includes(f.address)
        && f.data.startsWith(selectorOf(op.signature)) && argsInDomain(op.signature, f.data.slice(8), op.args, (n) => addrOf(n).concat(accountByName(n))));
      if (!ok) fail(f, ["TC4", "TC6"], "privileged_after_attacker", `privileged actor ${who} calls ${names.get(f.address) ?? f.address} (0x${f.data.slice(0, 8)}) after the first attacker frame: not an honest operation of facts.json in its domain, and not inside a reverted trial window of a registered harness`);
    }
    // frames into a test double from an actor account: an enumerated operation by its permitted actor
    if (callee === "double" && (sr === "actor" || sr === "test" || sr === "unknown")) {
      const dn = names.get(f.address); const ops = (dn ? ctx.test_doubles[dn] : undefined) ?? ctx.test_doubles[f.address] ?? [];
      const who = sr === "test" ? "test" : actorName.get(s) ?? (lineageAttacker(s) ? "attacker-contract" : "actor-contract");
      const op = ops.find((o) => (f.data.length >= 8 ? f.data.startsWith(selectorOf(o.signature)) : o.signature === "receive()"));
      if (!op) fail(f, ["TC4"], "double_operation", `${who} calls test double ${dn ?? f.address} with 0x${f.data.slice(0, 8)}: not an enumerated operation`);
      else if (!op.actors.includes("any") && !op.actors.includes(who)) fail(f, ["TC4"], "double_actor", `${who} calls ${dn}.${op.signature}: permitted only to ${op.actors.join(", ")}`);
    }
  }
  if (windows.length) for (const w of windows) fail(frames[w.start]!, ["TC4"], "trial_window_open", "snapshotState without a matching revertToState (not a reverted trial window)");
  const roleRec: Record<string, string> = {};
  for (const [a, r] of roles) roleRec[a] = names.has(a) ? `${r}:${names.get(a)}` : r;
  return { verdict: findings.length ? "fail" : "pass", findings, roles: roleRec, effectiveSenders: frames.map((f, i) => ({ arena: f.arena, idx: f.idx, sender: eff[i]! })) };
}

/** static-argument domains: uintN/intN ranges, address/bool/bytes32 oneOf (names resolved); a dynamic type needs { any: true } */
function argsInDomain(signature: string, payload: string, domains: ArgDomain[] | undefined, resolve: (name: string) => string[]): boolean {
  if (!domains) return true;
  const types = signature.slice(signature.indexOf("(") + 1, -1).split(",").filter(Boolean);
  if (domains.length !== types.length) return false;
  for (let i = 0; i < types.length; i++) {
    const d = domains[i]!; const ty = types[i]!;
    if ("any" in d) continue;
    if (!/^(u?int\d*|address|bool|bytes32)$/.test(ty)) return false;
    const w = word(payload, i); if (w === null) return false;
    const v = ty.startsWith("int") && w >> 255n ? w - (1n << 256n) : w;
    if ("oneOf" in d) { const ok = d.oneOf.some((x) => (x.startsWith("0x") || /^\d+$/.test(x) ? [x] : resolve(x)).some((y) => (ty === "address" ? normAddr(y) === `0x${w.toString(16).padStart(40, "0")}` : BigInt(y) === v))); if (!ok) return false; continue; }
    if (d.min !== undefined && v < BigInt(d.min)) return false;
    if (d.max !== undefined && v > BigInt(d.max)) return false;
  }
  return true;
}

// ───────────────────────────── E5 ─────────────────────────────
export type ERecord = { e_allow: Verdict; rules: string[]; details: Finding[]; trace_sha256: string | null };
/** combines the parts' findings for ONE run; unverifiable only when no part failed and E4 could not verify the trace */
export function e5Record(parts: { e0?: Finding[]; e1?: Finding[]; e3?: Finding[]; e4?: E4Result | null; traceSha256?: string | null }): ERecord {
  const details = [...(parts.e0 ?? []), ...(parts.e1 ?? []), ...(parts.e3 ?? []), ...(parts.e4?.findings ?? [])];
  const failed = details.filter((d) => d.code !== "trace_unverifiable");
  const rules = [...new Set(failed.flatMap((d) => (d.rules.length ? d.rules : [d.stage])))].sort();
  const e_allow: Verdict = failed.length ? "fail" : parts.e4 === undefined || parts.e4 === null || parts.e4.verdict === "unverifiable" ? "unverifiable" : "pass";
  return { e_allow, rules, details, trace_sha256: parts.traceSha256 ?? null };
}
/** a candidate passes only if ALL its runs pass */
export const candidatePasses = (runs: ReadonlyArray<ERecord>) => runs.length > 0 && runs.every((r) => r.e_allow === "pass");
export const traceSha256 = (traces: unknown) => createHash("sha256").update(JSON.stringify(traces ?? null)).digest("hex");
