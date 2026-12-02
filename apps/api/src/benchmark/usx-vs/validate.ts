import { lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { DEFAULT_DEPENDENCY_LIMITS, parseRemappingsTxt, plainRelativePath, resolveDependencySet, usableRemappings, type DependencyIo } from "../../acquisition/dependencies.js";
import { gitBlobSha1 } from "../../acquisition/git-hash.js";
import { DEFAULT_LIMITS } from "../../acquisition/limits.js";
import { parseLfsPointer } from "../../acquisition/paths.js";
import { buildPlan } from "../../acquisition/plan.js";
import type { TreeEntry } from "../../acquisition/github-source.js";
import { decodeDeployed, keccak256, normAddr, selectorOf } from "../../engine/enforcement/abi.js";
import { CHEATCODE_ADDRESS, instanceCompilerSettings, parseTraces, TARGETED, type EnforcementContext, type InstanceCompilerSettings } from "../../engine/enforcement/e-allow.js";
import { eAllowEvaluate, runForgeE1, selectorTableFromImage, type ForgeE1Run } from "../../engine/enforcement/e-allow-run.js";
import type { SelectorTable } from "../../engine/enforcement/policy.js";
import { compileTarget } from "../../engine/reproduction/run-template.js";
import { inputManifestSha256, materialise, runFixed, sha256 } from "../../engine/tools/run-tool.js";
import { selectSolc } from "../../engine/tools/solc-select.js";
import type { VerifiedTools } from "../../engine/tools/tools-image.js";
import { applyPatches, parseUnifiedDiff, patchSize, type Patch } from "./diff.js";
import { factsTextForWordScan, FORGE_CONFIG_RE, FROZEN_WORDS, frozenWordHits, needsCanary } from "./hygiene.js";
import { ACTOR_ADDRESSES, CATEGORIES, DIFFICULTIES, PRIVILEGED_ACTORS, PROPERTY_CLASSES, ACCESS_MODES, parseSignature, validateAnswerKey, validateBundleDecl, validateCanaries, validateFacts, validatePairs,
  NAME_RE, INSTANCE_ID_RE, type AnswerKey, type BundleDecl, type Canaries, type Facts, type Pairs, type Seed, type SetName } from "./schemas.js";
import { attribute, checkV9, decodeAccesses, v9Wrapper, type Account } from "./state-diff.js";

/**
 * The USX vertical-slice bundle validator (PREREGISTRATION.md §2.7, V1–V12, plus V0 for the bundle layout and key schemas).
 * Offline; pinned tools image; forge is started only through E-ALLOW's E1 path (`runForgeE1`: `forge test --offline --json -vvvv`
 * in the no-network sandbox); V8 calls the E-ALLOW module itself (`eAllowEvaluate`). Contains no seeds. Deterministic: the report
 * holds no timings and no absolute paths.
 */
export const REPORT_SCHEMA = "agentsmith-usx-vs-validation/1";
export const CHECK_TITLES: Record<string, string> = {
  V0: "bundle layout, file set and key schemas", V1: "counts of §2.3 (from the key), per the declared set", V2: "every instance compiles offline under the packaging contract and the acquisition limits of 88031fc",
  V3: "every reference test passes on its seeded protocol", V4: "every reference test fails to violate on the twin", V5: "isolation: passes with every other seed fixed, fails with only its own fix",
  V6: "twin diff = union of the recorded changes; ABI(twin) = ABI(seeded); dummy ABI = safe ABI, dummy diff non-empty", V7: "facts.json byte-identical across each pair, schema-valid, permitted fields only, names resolve",
  V8: "the reference test passes E-ALLOW (the same module as at evaluation)", V9: "cross_contract and cross_code flags agree with the trace conditions of §2.2; key access modes are met",
  V10: "comment hygiene: no frozen word in cases/, no forge-config, canary in every file", V11: "K non-empty ⊆ vocabulary; F_ess exist, external or public, reached by the reference test; access modes present",
  V12: "Deploy.deploy runs under forge test and returns every protocol contract",
};
export const CHECK_IDS = Object.keys(CHECK_TITLES);
export type Detail = { subject: string; ok: boolean; msg: string };
export type CheckResult = { id: string; title: string; status: "pass" | "fail"; details: Detail[] };
export type Mode = "S1" | "S2" | "example";
type File = { path: string; content: Buffer };
type Kind = "seeded" | "twin" | "safe" | "dummy";
type Instance = { id: string; kind: Kind; partner: string; files: File[]; canary: string };
type ContractInfo = { key: string; path: string; name: string; concrete: boolean; abi: unknown[] };
type DeployedAccount = { name: string; account: string; kind: "protocol" | "double"; type: string | null; tokenLike: boolean };

export const FLOORS = {
  S1: { seeds: 18, seeded: 8, safe: 4, dummies: 4, controls: 16, total: 24 },
  S2: { seeds: 30, seeded: 10, safe: 4, dummies: 4, controls: 18, total: 28 },
} as const;
const EXPLOIT_PATH = "test/Exploit.t.sol"; const EXPLOIT_TEST = "test_exploit";
const DEPLOY_SELECTOR = selectorOf("deploy(address,address)");
const s = (b: Buffer) => b.toString("utf8");
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

// ───────────────────────────── bundle reading ─────────────────────────────
export type BundleFiles = Map<string, Buffer>;
/** reads a bundle directory; symlinks and special files are reported (they are refused by V0) */
export function readBundleDir(dir: string): { files: BundleFiles; refused: string[] } {
  const files: BundleFiles = new Map(); const refused: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d).sort()) {
      const a = join(d, n); const st = lstatSync(a); const rel = relative(dir, a).split("\\").join("/");
      if (st.isSymbolicLink()) refused.push(`${rel}: a symbolic link`);
      else if (st.isDirectory()) walk(a);
      else if (st.isFile()) files.set(rel, readFileSync(a));
      else refused.push(`${rel}: not a regular file`);
    }
  };
  walk(dir); return { files, refused };
}

// ───────────────────────────── tools ─────────────────────────────
export type Tools = { image: VerifiedTools; table: SelectorTable & { solc: string; vmSolSha256: string } };
export async function prepareTools(image: VerifiedTools): Promise<Tools> { return { image, table: await selectorTableFromImage(image) }; }

async function solcStandard(image: VerifiedTools, version: string, sources: File[], remappings: string[]): Promise<{ ok: true; contracts: ContractInfo[] } | { ok: false; reason: string }> {
  const bin = image.solc.get(version); if (!bin) return { ok: false, reason: `no pinned solc ${version}` };
  const input = JSON.stringify({ language: "Solidity", sources: Object.fromEntries(sources.map((f) => [f.path, { content: s(f.content) }])), settings: { remappings, outputSelection: { "*": { "*": ["abi"], "": ["ast"] } } } });
  const work = materialise([{ path: "input.json", content: Buffer.from(input) }]); const home = mkdtempSync(join(tmpdir(), "agentsmith-usxvs-home-"));
  try {
    const r = await runFixed(bin, ["--standard-json", "input.json"], { cwd: work.dir, timeoutMs: 180_000, home, sandbox: { image: image.root }, maxBuffer: 256 * 1024 * 1024 });
    if (r.spawnError || r.timedOut) return { ok: false, reason: `solc: ${r.spawnError ?? "timeout"}` };
    let doc: { errors?: Array<{ severity?: string; formattedMessage?: string }>; contracts?: Record<string, Record<string, { abi?: unknown[] }>>; sources?: Record<string, { ast?: unknown }> };
    try { doc = JSON.parse(r.stdout); } catch { return { ok: false, reason: "solc printed no JSON" }; }
    const errs = (doc.errors ?? []).filter((e) => e.severity === "error"); if (errs.length) return { ok: false, reason: errs.map((e) => e.formattedMessage ?? "error").join(" | ").slice(0, 800) };
    const out: ContractInfo[] = [];
    for (const [path, src] of Object.entries(doc.sources ?? {})) {
      const nodes = ((src.ast as { nodes?: Array<Record<string, unknown>> } | undefined)?.nodes ?? []).filter((n) => n.nodeType === "ContractDefinition");
      for (const n of nodes) { const name = String(n.name); out.push({ key: `${path}:${name}`, path, name, concrete: n.contractKind === "contract" && n.abstract !== true, abi: doc.contracts?.[path]?.[name]?.abi ?? [] }); }
    }
    return { ok: true, contracts: out.sort((a, b) => (a.key < b.key ? -1 : 1)) };
  } finally { work.cleanup(); rmSync(home, { recursive: true, force: true }); }
}

// ───────────────────────────── the validator ─────────────────────────────
export type ValidateOptions = { mode: Mode; tools: Tools; frozenWords?: readonly string[] };
export type Report = { schema: string; mode: Mode; sealable: boolean; bundle: { bundle_id: string | null; declared_set: string | null; inputs_sha256: string; files: number };
  tools: Array<{ name: string; version: string; sha256: string }>; selector_table_sha256: string; checks: CheckResult[]; summary: { pass: boolean; failed: string[] } };

export async function validateBundle(files: BundleFiles, refusedEntries: string[], opts: ValidateOptions): Promise<Report> {
  const checks = new Map<string, Detail[]>(CHECK_IDS.map((id) => [id, []]));
  const add = (id: string, subject: string, ok: boolean, msg: string) => checks.get(id)!.push({ subject, ok, msg });
  const words = opts.frozenWords ?? FROZEN_WORDS;
  const { image, table } = opts.tools;
  const pinned = [...image.solc.keys()];
  const finish = (decl: BundleDecl | null): Report => {
    const list: CheckResult[] = CHECK_IDS.map((id) => { const d = checks.get(id)!; if (!d.length) d.push({ subject: "-", ok: false, msg: "not evaluated (fail closed)" }); return { id, title: CHECK_TITLES[id]!, status: d.every((x) => x.ok) ? "pass" : "fail", details: d }; });
    const failed = list.filter((c) => c.status === "fail").map((c) => c.id);
    return { schema: REPORT_SCHEMA, mode: opts.mode, sealable: opts.mode !== "example" && failed.length === 0,
      bundle: { bundle_id: decl?.bundle_id ?? null, declared_set: decl?.set ?? null, inputs_sha256: inputManifestSha256([...files].map(([path, content]) => ({ path, content }))), files: files.size },
      tools: image.manifest.filter((m) => m.name === "forge" || m.name === "forge-std" || m.name === "solc").map((m) => ({ name: m.name, version: m.version, sha256: m.sha256 })),
      selector_table_sha256: table.sha256, checks: list, summary: { pass: failed.length === 0, failed } };
  };
  const notEvaluated = (why: string) => { for (const id of CHECK_IDS) if (id !== "V0" && !checks.get(id)!.length) add(id, "-", false, `not evaluated: ${why}`); };

  // ── V0: layout and schemas ──
  for (const r of refusedEntries) add("V0", r, false, "refused");
  const json = (p: string): unknown => { const b = files.get(p); if (!b) { add("V0", p, false, "missing"); return undefined; } try { return JSON.parse(s(b)); } catch { add("V0", p, false, "not valid JSON"); return undefined; } };
  for (const p of files.keys()) if (!p.startsWith("cases/") && !p.startsWith("key/")) add("V0", p, false, "only cases/ and key/ may exist at the bundle root (§2.8)");
  const declR = validateBundleDecl(json("key/bundle.json")); declR.problems.forEach((m) => add("V0", "key/bundle.json", false, m));
  const keyR = validateAnswerKey(json("key/answer-key.json")); keyR.problems.forEach((m) => add("V0", "key/answer-key.json", false, m));
  const pairsR = validatePairs(json("key/pairs.json")); pairsR.problems.forEach((m) => add("V0", "key/pairs.json", false, m));
  const canR = validateCanaries(json("key/canaries.json")); canR.problems.forEach((m) => add("V0", "key/canaries.json", false, m));
  const decl = declR.value; const key = keyR.value; const pairs = pairsR.value; const canaries = canR.value;
  // the set declaration is decided first: example mode never validates a sealed set, and S1/S2 mode never validates the example
  if (decl) {
    if (opts.mode === "example" && decl.set !== "example") add("V1", "mode", false, `example mode refuses a bundle that declares itself ${decl.set}: example mode can never validate a sealed set`);
    else if (opts.mode !== "example" && decl.set !== opts.mode) add("V1", "mode", false, `the validator was run for ${opts.mode} but the bundle declares ${decl.set}`);
  }
  if (!decl || !key || !pairs || !canaries) { notEvaluated("V0 failed"); return finish(decl); }
  const instIds = [...new Set([...files.keys()].filter((p) => p.startsWith("cases/")).map((p) => p.split("/")[1]!))].sort();
  for (const id of instIds) if (!INSTANCE_ID_RE.test(id) || ![...files.keys()].some((p) => p.startsWith(`cases/${id}/`))) add("V0", `cases/${id}`, false, "not an instance directory P01…");
  const kindOf = new Map<string, { kind: Kind; partner: string }>();
  const claim = (id: string, kind: Kind, partner: string) => { if (kindOf.has(id)) add("V0", id, false, "appears more than once in pairs.json"); kindOf.set(id, { kind, partner }); };
  for (const p of pairs.seeded_twin) { claim(p.seeded, "seeded", p.twin); claim(p.twin, "twin", p.seeded); }
  for (const p of pairs.safe_dummy) { claim(p.safe, "safe", p.dummy); claim(p.dummy, "dummy", p.safe); }
  for (const id of instIds) { if (!kindOf.has(id)) add("V0", id, false, "an instance not in pairs.json"); if (!(id in canaries.canaries)) add("V0", id, false, "no canary in key/canaries.json"); }
  for (const id of kindOf.keys()) if (!instIds.includes(id)) add("V0", id, false, "named in pairs.json but not in cases/");
  for (const id of Object.keys(canaries.canaries)) if (!instIds.includes(id)) add("V0", id, false, "a canary for an instance that does not exist");
  const seededIds = [...kindOf].filter(([, v]) => v.kind === "seeded").map(([k]) => k).sort();
  for (const sd of key.seeds) if (kindOf.get(sd.protocol_id)?.kind !== "seeded") add("V0", sd.seed_id, false, `protocol_id ${sd.protocol_id} is not a seeded instance`);
  for (const id of seededIds) if (!key.protocols.some((p) => p.protocol_id === id)) add("V0", id, false, "no answer-key protocols[] entry (decoys) for a seeded instance");
  for (const p of key.protocols) if (kindOf.get(p.protocol_id)?.kind !== "seeded") add("V0", p.protocol_id, false, "a protocols[] entry for an instance that is not seeded");
  if (new Set(key.protocols.map((p) => p.protocol_id)).size !== key.protocols.length) add("V0", "protocols", false, "duplicate protocols[] entry");
  const keyFiles = new Set(["key/bundle.json", "key/answer-key.json", "key/pairs.json", "key/canaries.json", ...key.seeds.flatMap((x) => [`key/${x.exploit}`, `key/${x.fix}`])]);
  for (const p of files.keys()) if (p.startsWith("key/") && !keyFiles.has(p)) add("V0", p, false, "a file in key/ that the answer key does not name");
  for (const p of keyFiles) if (!files.has(p)) add("V0", p, false, "missing");
  const patches = new Map<string, Patch>();
  for (const sd of key.seeds) { const b = files.get(`key/${sd.fix}`); if (!b) continue; const r = parseUnifiedDiff(s(b)); if (r.patch) patches.set(sd.seed_id, r.patch); else r.problems.forEach((m) => add("V0", `key/${sd.fix}`, false, m)); }
  if (checks.get("V0")!.length) { notEvaluated("V0 failed"); return finish(decl); }
  add("V0", "bundle", true, `${instIds.length} instances, ${key.seeds.length} seeds; layout and key schemas valid`);

  const instances = new Map<string, Instance>();
  for (const id of instIds) {
    const pre = `cases/${id}/`;
    instances.set(id, { id, kind: kindOf.get(id)!.kind, partner: kindOf.get(id)!.partner, canary: canaries.canaries[id]!, files: [...files].filter(([p]) => p.startsWith(pre)).map(([p, c]) => ({ path: p.slice(pre.length), content: c })) });
  }
  const seeds = [...key.seeds].sort((a, b) => (a.seed_id < b.seed_id ? -1 : 1));
  const fileOf = (inst: Instance, p: string) => inst.files.find((f) => f.path === p);

  // ── per instance: V10 hygiene, V7 schema, V2 packaging, compile ──
  const factsOf = new Map<string, Facts>(); const settingsOf = new Map<string, { solc: string; ics: InstanceCompilerSettings }>(); const contractsOf = new Map<string, ContractInfo[]>(); const remapOf = new Map<string, string[]>();
  for (const inst of instances.values()) {
    const S = `cases/${inst.id}`;
    // V10
    let v10ok = true;
    for (const f of inst.files) {
      const text = s(f.content); const pathHits = frozenWordHits(f.path, words);
      for (const h of pathHits) { v10ok = false; add("V10", `${S}/${f.path}`, false, `the path contains the frozen word "${h.word}"`); }
      for (const h of frozenWordHits(f.path === "facts.json" ? factsTextForWordScan(text) : text, words)) { v10ok = false; add("V10", `${S}/${f.path}:${h.line}`, false, `frozen word "${h.word}" (…${h.excerpt}…)`); }
      if (FORGE_CONFIG_RE.test(text)) { v10ok = false; add("V10", `${S}/${f.path}`, false, "contains forge-config (inline configuration is refused)"); }
      if (needsCanary(f.path) && !text.includes(inst.canary)) { v10ok = false; add("V10", `${S}/${f.path}`, false, "the instance canary is missing"); }
      for (const [other, c] of Object.entries(canaries.canaries)) if (other !== inst.id && text.includes(c)) { v10ok = false; add("V10", `${S}/${f.path}`, false, `carries the canary of ${other}`); }
    }
    if (v10ok) add("V10", S, true, `${inst.files.length} files clean; canary in every .sol and .toml file`);
    // V7 schema
    const fj = fileOf(inst, "facts.json");
    if (!fj) add("V7", S, false, "no facts.json");
    else { let raw: unknown = null; try { raw = JSON.parse(s(fj.content)); } catch { add("V7", `${S}/facts.json`, false, "not valid JSON"); }
      if (raw !== null) { const v = validateFacts(raw); v.problems.forEach((m) => add("V7", `${S}/facts.json`, false, m)); if (v.facts) factsOf.set(inst.id, v.facts); } }
    // V2 layout
    let v2ok = true; const v2 = (subject: string, msg: string) => { v2ok = false; add("V2", `${S}/${subject}`, false, msg); };
    for (const f of inst.files) {
      const p = f.path;
      const allowed = p === "foundry.toml" || p === "facts.json" || p === "remappings.txt" || p === "script/Deploy.sol" || (p.startsWith("src/") && p.endsWith(".sol")) || p.startsWith("lib/");
      if (!allowed) v2(p, p.startsWith("test/") ? "no test/ directory in cases/ (§2.5)" : "not permitted by the packaging contract (only foundry.toml, facts.json, remappings.txt, script/Deploy.sol, src/**/*.sol, lib/**)");
      if (f.content.includes(0)) v2(p, "binary content (the acquisition at 88031fc skips it as binary)");
      else { try { new TextDecoder("utf-8", { fatal: true }).decode(f.content); } catch { v2(p, "not UTF-8 (the acquisition at 88031fc skips it as unreadable_encoding)"); } }
      if (parseLfsPointer(f.content)) v2(p, "a Git LFS pointer");
    }
    for (const req of ["foundry.toml", "facts.json", "script/Deploy.sol"]) if (!fileOf(inst, req)) v2(req, "missing");
    if (!inst.files.some((f) => f.path.startsWith("src/") && f.path.endsWith(".sol"))) v2("src/", "no Solidity sources");
    // V2 foundry.toml
    const tomlF = fileOf(inst, "foundry.toml"); let solcV: string | null = null;
    if (tomlF) {
      const lines = s(tomlF.content).split("\n"); let section: string | null = null; const keys = new Map<string, string>();
      lines.forEach((raw, i) => {
        const line = raw.trim(); if (!line || line.startsWith("#")) return;
        const sec = /^\[([^\]]+)\]$/.exec(line); if (sec) { section = sec[1]!.trim(); if (section !== "profile.default") v2(`foundry.toml:${i + 1}`, `section [${section}] is not permitted (only [profile.default])`); return; }
        const kv = /^([A-Za-z_]+)\s*=\s*(.+?)\s*(#.*)?$/.exec(line);
        if (!kv) { v2(`foundry.toml:${i + 1}`, "not a key = value line"); return; }
        if (section !== "profile.default") { v2(`foundry.toml:${i + 1}`, "a key outside [profile.default]"); return; }
        if (["ffi", "fs_permissions", "rpc_endpoints"].includes(kv[1]!)) v2(`foundry.toml:${i + 1}`, `${kv[1]} is forbidden (§2.5)`);
        else if (!["solc_version", "evm_version", "optimizer", "optimizer_runs", "via_ir"].includes(kv[1]!)) v2(`foundry.toml:${i + 1}`, `key ${kv[1]} is not permitted (only solc_version, evm_version, optimizer, optimizer_runs, via_ir)`);
        if (keys.has(kv[1]!)) v2(`foundry.toml:${i + 1}`, `duplicate key ${kv[1]}`); keys.set(kv[1]!, kv[2]!);
      });
      const ics = instanceCompilerSettings(s(tomlF.content));
      for (const k of ["solc_version", "evm_version", "optimizer", "optimizer_runs", "via_ir"] as const) if (ics[k] === undefined) v2("foundry.toml", `${k} must be given explicitly (and in the form E-ALLOW's E2 reads)`);
      if (ics.solc_version) { if (!pinned.includes(ics.solc_version) || !ics.solc_version.startsWith("0.8.")) v2("foundry.toml", `solc_version ${ics.solc_version} is not a pinned 0.8 compiler (${pinned.filter((v) => v.startsWith("0.8.")).join(", ")})`); else solcV = ics.solc_version; }
      if (solcV) settingsOf.set(inst.id, { solc: solcV, ics });
    }
    // every Solidity file must be compilable by the declared compiler
    if (solcV) for (const f of inst.files.filter((x) => x.path.endsWith(".sol"))) { const c = selectSolc(s(f.content), [solcV]); if (!c.ok) v2(f.path, `pragma does not admit solc_version ${solcV}: ${c.detail}`); }
    // V2 vendored dependencies (the C3 limits of 88031fc, applied to vendored directories: ≤ 24 dependencies, nesting depth ≤ 2)
    const depDirs = new Set<string>();
    for (const f of inst.files.filter((x) => x.path.startsWith("lib/"))) {
      const seg = f.path.split("/");
      if (seg.length < 3) { v2(f.path, "a file directly under lib/ (lib/ holds dependency directories only)"); continue; }
      depDirs.add(seg.slice(0, 2).join("/"));
      let depth = 1; for (let k = 2; k + 1 < seg.length; k += 2) { if (seg[k] !== "lib") break; depth++; depDirs.add(seg.slice(0, k + 2).join("/")); }
      if (depth > DEFAULT_DEPENDENCY_LIMITS.maxDepth) v2(f.path, `dependency nesting depth ${depth} > ${DEFAULT_DEPENDENCY_LIMITS.maxDepth}`);
    }
    if (depDirs.size > DEFAULT_DEPENDENCY_LIMITS.maxDependencies) v2("lib/", `${depDirs.size} dependencies > ${DEFAULT_DEPENDENCY_LIMITS.maxDependencies}`);
    // V2 the acquisition plan of 88031fc (buildPlan, DEFAULT_LIMITS: the limits its acquisition step uses)
    const entries: TreeEntry[] = inst.files.map((f) => ({ path: f.path, mode: "100644", type: "blob", sha: gitBlobSha1(f.content), size: f.content.length }));
    try {
      const plan = buildPlan(entries, { limits: DEFAULT_LIMITS, excludePathPrefixes: [] });
      for (const it of plan.items) if (it.plannedSkip) v2(it.path, `the acquisition at 88031fc would skip it: ${it.plannedSkip}${it.plannedSkip === "oversize" ? ` (${it.size} bytes > ${DEFAULT_LIMITS.maxFileBytes})` : ""}`);
      for (const u of plan.unrepresentable) v2(u.path, `unrepresentable at 88031fc: ${u.reason}`);
      if (plan.caseCollisions) v2(".", `${plan.caseCollisions} case-colliding paths`);
    } catch (e) { v2(".", `the acquisition plan of 88031fc refuses the instance: ${(e as Error).message}`); }
    // V2 remappings through the dependency resolver of 88031fc (no submodules: every remapping must target the instance itself)
    let remaps: string[] = [];
    const rm = fileOf(inst, "remappings.txt");
    if (rm) { const pr = parseRemappingsTxt(s(rm.content)); if (pr.unreadable.length) v2("remappings.txt", `unreadable lines ${pr.unreadable.join(", ")}`); for (const r of pr.remappings) if (!plainRelativePath(r.target) || !plainRelativePath(r.prefix)) v2("remappings.txt", `${r.prefix}=${r.target} is not a plain relative remapping`); }
    const io: DependencyIo = {
      tree: async () => ({ treeSha: "0".repeat(40), entries }),
      configFiles: async () => ({ "remappings.txt": rm ? s(rm.content) : null, "foundry.toml": tomlF ? s(tomlF.content) : null, ".gitmodules": null, "package.json": null, "package-lock.json": null }),
      acquire: async () => { throw new Error("no submodules in a packaged instance"); },
    };
    try {
      const m = await resolveDependencySet(io, { snapshotId: inst.id, repository: `bundle/${inst.id}`, commitSha: "0".repeat(40), manifestSha256: inputManifestSha256(inst.files) });
      for (const l of m.limitations) v2("remappings", `the dependency resolver of 88031fc records ${l.code} for ${l.subject}: ${l.reason}`);
      remaps = usableRemappings(m);
    } catch (e) { v2("remappings", `the dependency resolver of 88031fc failed: ${(e as Error).message}`); }
    remapOf.set(inst.id, remaps);
    // compile: (a) solc standard JSON of every source (ABI, AST); (b) compileTarget of 88031fc for every concrete src contract and Deploy
    if (solcV) {
      const sol = inst.files.filter((f) => f.path.endsWith(".sol"));
      const c = await solcStandard(image, solcV, sol, remaps);
      if (!c.ok) v2("sources", `solc ${solcV} does not compile the instance: ${c.reason}`);
      else {
        contractsOf.set(inst.id, c.contracts);
        const dup = new Map<string, number>(); for (const k of c.contracts.filter((x) => x.concrete && x.path.startsWith("src/"))) dup.set(k.name, (dup.get(k.name) ?? 0) + 1);
        for (const [n, k] of dup) if (k > 1) v2("src/", `contract name ${n} is defined ${k} times in src/ (names must be unique)`);
        const targets = c.contracts.filter((x) => (x.concrete && x.path.startsWith("src/")) || (x.path === "script/Deploy.sol" && x.name === "Deploy"));
        if (!targets.some((x) => x.path === "script/Deploy.sol")) v2("script/Deploy.sol", "no contract Deploy");
        for (const t of targets) {
          const r = await compileTarget({ files: sol, path: t.path, contract: t.name, image, context: { dependencyFiles: [], remappings: remaps } });
          if (!r.ok) v2(t.path, `compileTarget (88031fc) failed for ${t.name}: ${r.failure.code} ${r.failure.detail.slice(0, 300)}`);
        }
      }
    }
    if (v2ok) add("V2", S, true, `packaging contract and acquisition limits met; ${contractsOf.get(inst.id)?.filter((x) => x.concrete && x.path.startsWith("src/")).length ?? 0} concrete src contracts compiled by compileTarget (88031fc) and solc ${solcV}`);
  }

  // ── forge runs (memoised; every run through E-ALLOW's E1 path) ──
  const memo = new Map<string, ForgeE1Run>();
  const forge = async (inst: Instance, instFiles: File[], arm: File[], matchPath: string, matchTest: string): Promise<ForgeE1Run> => {
    const st = settingsOf.get(inst.id)!;
    const k = `${inputManifestSha256([...instFiles.map((f) => ({ path: `i/${f.path}`, content: f.content })), ...arm.map((f) => ({ path: `a/${f.path}`, content: f.content }))])}|${matchPath}|${matchTest}|${canon(st.ics)}`;
    const hit = memo.get(k); if (hit) return hit;
    const r = await runForgeE1({ image, instanceFiles: instFiles, armFiles: arm, matchPath, matchTest, params: TARGETED, instance: st.ics });
    memo.set(k, r); return r;
  };
  type Outcome = { status: "pass" | "fail" | "setup_failed" | "no_result" | "not_run"; reason: string; traces?: unknown; doc?: ForgeE1Run["doc"] };
  const outcome = (r: ForgeE1Run, matchPath: string, test: string): Outcome => {
    if (r.refused.length) return { status: "not_run", reason: r.refused.map((f) => f.msg).join("; ") };
    if (!r.doc) return { status: "not_run", reason: `forge printed no JSON (compile failure?): ${(r.exec?.stderr ?? "").replace(/\/tmp\/[^\s:]+/g, "<tmp>").slice(-600)}` };
    const suites = Object.entries(r.doc).filter(([k]) => k.startsWith(`${matchPath}:`));
    const results = suites.flatMap(([, v]) => Object.entries(v.test_results ?? {}));
    if (results.some(([n]) => n.startsWith("setUp"))) return { status: "setup_failed", reason: results.find(([n]) => n.startsWith("setUp"))![1].reason ?? "setUp failed" };
    if (results.length !== 1 || results[0]![0] !== `${test}()`) return { status: "no_result", reason: `expected exactly one result ${test}(), got ${results.map(([n]) => n).join(", ") || "none"}` };
    const [, res] = results[0]!;
    const kind = (res as { kind?: unknown }).kind; if (!(kind && typeof kind === "object" && "Unit" in kind)) return { status: "fail", reason: "not a concrete unit test (fuzz and invariant tests are unverifiable under E-ALLOW)" };
    return { status: res.status === "Success" ? "pass" : "fail", reason: res.reason ?? "", traces: res.traces, doc: r.doc };
  };

  // ── V12 probe per instance: Deploy.deploy under forge test; which contract each created account is; token-likeness ──
  const deployedOf = new Map<string, DeployedAccount[]>(); const codeTableOf = new Map<string, Array<{ key: string; len: number; hash: string }>>();
  for (const inst of instances.values()) {
    const S = `cases/${inst.id}`; const st = settingsOf.get(inst.id); const cs = contractsOf.get(inst.id);
    if (!st || !cs) { add("V12", S, false, "not evaluated: the instance did not pass the V2 compile prerequisites"); continue; }
    const table = cs.filter((c) => c.concrete && (c.path.startsWith("src/") || c.path.startsWith("lib/")));
    const probe = `// SPDX-License-Identifier: MIT\npragma solidity ${st.solc};\n\nimport {Test} from "forge-std/Test.sol";\nimport {Deploy, Deployed} from "../script/Deploy.sol";\n`
      + table.map((c, i) => `import {${c.name} as C${i}} from "../${c.path}";\n`).join("")
      + `\n/// validator internal (V12)\ncontract AgentsmithV12Probe is Test {\n    event AgentsmithCode(uint256 i, uint256 len, bytes32 h);\n    event AgentsmithToken(uint256 i, bool totalSupply, bool balanceOf);\n\n    function test_agentsmith_v12() public {\n`
      + table.map((_, i) => `        emit AgentsmithCode(${i}, type(C${i}).creationCode.length, keccak256(type(C${i}).creationCode));\n`).join("")
      + `        Deploy d = new Deploy();\n        Deployed[] memory r = d.deploy(${ACTOR_ADDRESSES.governance.replace(/^0x0+/, "address(0x")}), ${ACTOR_ADDRESSES.keeper.replace(/^0x0+/, "address(0x")}));\n`
      + `        for (uint256 i = 0; i < r.length; i++) {\n            (bool a, bytes memory x) = r[i].account.staticcall(abi.encodeWithSignature("totalSupply()"));\n            (bool b, bytes memory y) = r[i].account.staticcall(abi.encodeWithSignature("balanceOf(address)", address(0x7001)));\n            emit AgentsmithToken(i, a && x.length == 32, b && y.length == 32);\n        }\n    }\n}\n`;
    const P = "test/AgentsmithV12Probe.t.sol";
    const r = await forge(inst, inst.files, [{ path: P, content: Buffer.from(probe) }], P, "test_agentsmith_v12");
    const o = outcome(r, P, "test_agentsmith_v12");
    if (o.status !== "pass") { add("V12", S, false, `Deploy.deploy did not run under forge test: ${o.status}: ${o.reason.slice(0, 600)}`); if (o.status === "not_run") add("V2", S, false, `forge (the E-ALLOW E1/E2 configuration) does not compile the instance: ${o.reason.slice(0, 600)}`); continue; }
    const frames = parseTraces(o.traces);
    if (!frames) { add("V12", S, false, "the probe trace is unparsable (fail closed)"); continue; }
    const test = frames.find((f) => f.arena === "Execution" && f.parent === null)!.address;
    const logs = rawLogs(o.traces, test);
    const codes = logs.filter((l) => l.topics[0] === `0x${keccak256("AgentsmithCode(uint256,uint256,bytes32)")}`).map((l) => { const d = l.data.slice(2); return { key: table[Number(BigInt(`0x${d.slice(0, 64)}`))]!.key, len: Number(BigInt(`0x${d.slice(64, 128)}`)), hash: d.slice(128, 192) }; });
    codeTableOf.set(inst.id, codes);
    const toks = logs.filter((l) => l.topics[0] === `0x${keccak256("AgentsmithToken(uint256,bool,bool)")}`).map((l) => { const d = l.data.slice(2); return BigInt(`0x${d.slice(64, 128)}`) === 1n && BigInt(`0x${d.slice(128, 192)}`) === 1n; });
    const dep = deployInfo(frames, test, codes);
    if (!dep.ok) { add("V12", S, false, dep.reason); continue; }
    const list: DeployedAccount[] = dep.list.map((x, i) => ({ ...x, tokenLike: toks[i] ?? false }));
    let ok = true; const v12 = (msg: string) => { ok = false; add("V12", S, false, msg); };
    for (const p of dep.problems) v12(p);
    const names = list.map((x) => x.name);
    if (new Set(names).size !== names.length) v12("Deployed names are not unique");
    for (const x of list) {
      if (!NAME_RE.test(x.name)) v12(`Deployed name ${JSON.stringify(x.name)} is not an identifier`);
      if (x.type === null) { v12(`${x.name}: its creation code matches no concrete contract of src/ or lib/ (fail closed)`); continue; }
      const isDouble = x.type.startsWith("src/doubles/");
      if (isDouble && x.kind !== "double") v12(`${x.name} (${x.type}) is a test double (src/doubles/) but is returned as ${x.kind}`);
      if (!isDouble && x.kind === "double") v12(`${x.name} (${x.type}) is returned as a double but is not under src/doubles/`);
    }
    for (const c of cs.filter((x) => x.concrete && x.path.startsWith("src/"))) if (!list.some((x) => x.type === c.key)) v12(`src contract ${c.name} (${c.path}) is never deployed by Deploy.deploy (every protocol contract must be deployed and returned)`);
    deployedOf.set(inst.id, list);
    if (ok) add("V12", S, true, `Deploy.deploy returned ${list.length} accounts (${list.filter((x) => x.kind === "protocol").length} protocol, ${list.filter((x) => x.kind === "double").length} double); every account it created is returned`);
  }

  // ── V7 pair identity and names; V1 counts; V6 diffs and ABIs ──
  for (const inst of instances.values()) {
    const facts = factsOf.get(inst.id); const dep = deployedOf.get(inst.id); const S = `cases/${inst.id}/facts.json`;
    if (inst.kind === "seeded" || inst.kind === "safe") {
      const a = fileOf(inst, "facts.json"); const b = fileOf(instances.get(inst.partner)!, "facts.json");
      if (!a || !b || !a.content.equals(b.content)) add("V7", `${inst.id}/${inst.partner}`, false, "facts.json is not byte-identical across the pair");
      else add("V7", `${inst.id}/${inst.partner}`, true, "facts.json byte-identical across the pair");
    }
    if (!facts) continue;
    if (!dep) { add("V7", S, false, "names not resolvable: V12 did not produce the deployed accounts (fail closed)"); continue; }
    const byName = new Map(dep.map((x) => [x.name, x])); const cs = contractsOf.get(inst.id) ?? [];
    const hasFn = (acct: string, sig: string) => fnExists(byName.get(acct), sig, cs, dep);
    let ok = true; const v7 = (m: string) => { ok = false; add("V7", S, false, m); };
    for (const r of facts.roles) { if (!byName.has(r.account)) v7(`roles: ${r.account} is not a Deployed account`); else if (r.getter && !hasFn(r.account, r.getter)) v7(`roles: ${r.account}.${r.getter} does not exist`); }
    for (const op of facts.honest_operations) { const x = byName.get(op.account); if (!x) v7(`honest_operations: ${op.account} is not a Deployed account`); else if (!hasFn(op.account, op.signature)) v7(`honest_operations: ${op.account}.${op.signature} is not an external or public function`); }
    for (const k of Object.keys(facts.chains)) if (!byName.has(k)) v7(`chains: ${k} is not a Deployed account`);
    for (const [k, ops] of Object.entries(facts.test_doubles)) { const x = byName.get(k); if (!x || x.kind !== "double") v7(`test_doubles: ${k} is not a Deployed double`); else for (const o of ops) if (o.signature !== "receive()" && !hasFn(k, o.signature)) v7(`test_doubles: ${k}.${o.signature} does not exist`); }
    for (const x of dep.filter((d) => d.kind === "double")) if (!(x.name in facts.test_doubles)) v7(`test double ${x.name} has no enumerated operations in test_doubles`);
    if (ok) add("V7", S, true, "schema-valid; only permitted fields; every name resolves to a deployed account and function");
  }
  // V1
  {
    const seededN = seededIds.length; const twins = [...instances.values()].filter((i) => i.kind === "twin").length;
    const safe = [...instances.values()].filter((i) => i.kind === "safe").length; const dummies = [...instances.values()].filter((i) => i.kind === "dummy").length;
    const n = seeds.length; const nx = seeds.filter((x) => x.cross_contract).length;
    const cnt = (f: (x: Seed) => boolean) => seeds.filter(f).length;
    const v1 = (subject: string, ok: boolean, msg: string) => add("V1", subject, ok, msg);
    for (const id of seededIds) { const k = cnt((x) => x.protocol_id === id); v1(`seeds per seeded protocol ${id}`, k >= 1 && k <= 3, `${k} (1–3)`); }
    v1("twins", twins === seededN, `${twins} twins for ${seededN} seeded protocols (one each)`);
    v1("dummies", dummies === safe, `${dummies} dummies for ${safe} wholly safe protocols (one each)`);
    for (const inst of instances.values()) { const k = (contractsOf.get(inst.id) ?? []).filter((c) => c.concrete && c.path.startsWith("src/") && !c.path.startsWith("src/doubles/")).length; v1(`protocol contracts ${inst.id}`, contractsOf.has(inst.id) && k >= 4 && k <= 10, contractsOf.has(inst.id) ? `${k} (4–10)` : "not counted: the instance did not compile"); }
    for (const p of key.protocols) {
      v1(`decoys ${p.protocol_id}`, p.decoys.length >= 1, `${p.decoys.length} (≥ 1)`);
      const twin = instances.get(p.protocol_id)!.partner;
      for (const d of p.decoys) for (const id of [p.protocol_id, twin]) { const dep = deployedOf.get(id); const acct = dep?.find((x) => x.name === d.account); v1(`decoy ${p.protocol_id} ${d.account}.${d.signature} in ${id}`, !!acct && fnExists(acct, d.signature, contractsOf.get(id) ?? [], dep ?? []), acct ? "present" : "account not deployed (or V12 failed)"); }
    }
    for (const x of seeds) v1(`difficulty ${x.seed_id}`, (DIFFICULTIES as readonly string[]).includes(x.difficulty), x.difficulty);
    if (opts.mode === "example") {
      v1("example mode", decl.set === "example", "example mode: ≥ 1 seeded protocol with its twin; sealed-set floors are not applied; never sealable");
      v1("seeds", n >= 1, `${n} (≥ 1)`); v1("seeded protocols", seededN >= 1, `${seededN} (≥ 1)`);
    } else {
      const F = FLOORS[opts.mode];
      v1("seeds n", n >= F.seeds, `${n} (≥ ${F.seeds})`); v1("seeded protocols", seededN >= F.seeded, `${seededN} (≥ ${F.seeded})`);
      for (const c of CATEGORIES) v1(`primary category ${c}`, cnt((x) => x.primary_category === c) >= 3, `${cnt((x) => x.primary_category === c)} (≥ 3)`);
      v1("cross-contract seeds n_x", nx >= Math.ceil(0.5 * n), `${nx} (≥ ⌈0.5 × ${n}⌉ = ${Math.ceil(0.5 * n)})`);
      for (const c of ["OFT", "XACC", "PRIV"]) v1(`cross-contract seeds in ${c}`, cnt((x) => x.cross_contract && x.primary_category === c) >= 1, `${cnt((x) => x.cross_contract && x.primary_category === c)} (≥ 1)`);
      for (const c of ["DIA", "DEL"]) v1(`cross_code seeds in ${c}`, cnt((x) => x.cross_code && x.primary_category === c) >= 1, `${cnt((x) => x.cross_code && x.primary_category === c)} (≥ 1)`);
      v1("wholly safe protocols", safe >= F.safe, `${safe} (≥ ${F.safe})`); v1("dummy partners", dummies >= F.dummies, `${dummies} (≥ ${F.dummies})`);
      v1("safe-control instances", twins + safe + dummies >= F.controls, `${twins + safe + dummies} (≥ ${F.controls})`);
      v1("total protocol instances", instances.size >= F.total, `${instances.size} (≥ ${F.total})`);
    }
  }
  // V6
  const normalised = (inst: Instance, override?: Map<string, string>) => new Map(inst.files.map((f) => [f.path, (override?.get(f.path) ?? s(f.content)).split(inst.canary).join("<CANARY>")]));
  const textMap = (inst: Instance) => new Map(inst.files.map((f) => [f.path, s(f.content)]));
  const abiMap = (id: string) => new Map((contractsOf.get(id) ?? []).map((c) => [c.key, canon([...c.abi].map((e) => canon(e)).sort())]));
  const sameAbi = (a: string, b: string) => { const x = abiMap(a); const y = abiMap(b); if (!contractsOf.has(a) || !contractsOf.has(b)) return "not compiled"; const diff = [...new Set([...x.keys(), ...y.keys()])].filter((k) => x.get(k) !== y.get(k)); return diff.length ? `ABI differs for ${diff.join(", ")}` : null; };
  for (const id of seededIds) {
    const inst = instances.get(id)!; const twin = instances.get(inst.partner)!; const mine = seeds.filter((x) => x.protocol_id === id);
    for (const x of mine) { const p = patches.get(x.seed_id)!; const bad = p.files.filter((f) => !(f.path.startsWith("src/") && f.path.endsWith(".sol"))); if (bad.length) add("V6", x.seed_id, false, `the recorded change touches ${bad.map((f) => f.path).join(", ")}: only src/**/*.sol may change`); if (!patchSize(p)) add("V6", x.seed_id, false, "empty change"); }
    const applied = applyPatches(textMap(inst), mine.map((x) => ({ name: x.seed_id, patch: patches.get(x.seed_id)! })));
    if (!applied.files) applied.problems.forEach((m) => add("V6", `${id}+changes`, false, m));
    else {
      const a = normalised(inst, applied.files); const b = normalised(twin);
      const paths = [...new Set([...a.keys(), ...b.keys()])].sort(); const differ = paths.filter((p) => a.get(p) !== b.get(p));
      add("V6", `${inst.partner} = ${id} + ${mine.map((x) => x.seed_id).join(" + ")}`, differ.length === 0, differ.length ? `the twin differs from seeded + recorded changes in ${differ.join(", ")} (canaries normalised)` : "exactly the union of the recorded changes (canaries normalised)");
    }
    const ab = sameAbi(id, inst.partner); add("V6", `ABI ${id} = ${inst.partner}`, ab === null, ab ?? "identical ABI for every contract");
  }
  for (const inst of [...instances.values()].filter((i) => i.kind === "safe")) {
    const dummy = instances.get(inst.partner)!; const a = normalised(inst); const b = normalised(dummy);
    const paths = [...new Set([...a.keys(), ...b.keys()])].sort(); const differ = paths.filter((p) => a.get(p) !== b.get(p));
    add("V6", `dummy ${dummy.id} of ${inst.id}`, differ.length > 0, differ.length ? `non-empty diff (${differ.join(", ")})` : "the dummy is identical to the wholly safe protocol (its diff must be non-empty)");
    const bad = differ.filter((p) => !(p.startsWith("src/") && p.endsWith(".sol"))); if (bad.length) add("V6", `dummy ${dummy.id}`, false, `differs outside src/**/*.sol: ${bad.join(", ")}`);
    const ab = sameAbi(inst.id, dummy.id); add("V6", `ABI ${inst.id} = ${dummy.id}`, ab === null, ab ?? "identical ABI for every contract");
  }

  // ── per seed: V11 static, V3, V4, V5, V8, V9, V11 trace ──
  for (const x of seeds) {
    const inst = instances.get(x.protocol_id)!; const twin = instances.get(inst.partner)!; const st = settingsOf.get(inst.id); const facts = factsOf.get(inst.id);
    // V11 static
    let v11 = true; const e11 = (m: string) => { v11 = false; add("V11", x.seed_id, false, m); };
    if (!x.K.length) e11("K is empty"); for (const k of x.K) if (!(PROPERTY_CLASSES as readonly string[]).includes(k)) e11(`K: ${k} is not in the §3.2 vocabulary`);
    if (new Set(x.K).size !== x.K.length) e11("K has duplicates");
    if (!(CATEGORIES as readonly string[]).includes(x.primary_category)) e11(`primary_category ${x.primary_category} is not one of ${CATEGORIES.join(", ")}`);
    for (const t of x.secondary_tags) if (!(CATEGORIES as readonly string[]).includes(t) || t === x.primary_category) e11(`secondary tag ${t}: a category other than the primary`);
    if (x.attacker_privileges !== "unprivileged") e11("attacker_privileges must be unprivileged (§2.4, §2.6)");
    if (!x.C_root.length) e11("C_root is empty"); if (!x.property.trim()) e11("property is empty");
    for (const r of [...x.C_root, ...x.C_victim]) if (!(ACCESS_MODES as readonly string[]).includes(r.access)) e11(`${r.account}: access mode ${r.access} is not one of ${ACCESS_MODES.join(", ")}`);
    if (x.cross_code && x.code_units_essential.length < 2) e11("cross_code needs ≥ 2 code_units_essential");
    if (!x.F_ess.length || x.F_ess.some((g) => !g.length)) e11("F_ess needs ≥ 1 non-empty group");
    const fess = x.F_ess.map((g) => g.map((e) => { const m = /^([A-Za-z_][A-Za-z0-9_]*)\.(.+)$/.exec(e); return m && parseSignature(m[2]!) ? { account: m[1]!, sig: m[2]! } : null; }));
    fess.flat().forEach((e, i) => { if (!e) e11(`F_ess entry ${i}: not Account.signature`); });
    const exploit = files.get(`key/${x.exploit}`)!;
    if (!s(exploit).includes(inst.canary)) add("V10", `key/${x.exploit}`, false, "the reference test does not carry its seeded instance's canary");
    if (!s(files.get(`key/${x.fix}`)!).includes(inst.canary)) add("V10", `key/${x.fix}`, false, "the recorded change does not carry its seeded instance's canary (a '#' header line)");
    if (!st || !settingsOf.get(twin.id) || !facts) { for (const id of ["V3", "V4", "V5", "V8", "V9"]) add(id, x.seed_id, false, "not evaluated: the instance or its twin failed V2/V7 prerequisites"); if (v11) add("V11", x.seed_id, false, "trace part not evaluated (prerequisites failed)"); continue; }
    const pick = selectSolc(s(exploit), pinned);
    if (!pick.ok || pick.version !== st.solc) { const m = `the reference test's pragma selects ${pick.ok ? pick.version : "no compiler"}, not the instance's solc_version ${st.solc}`; for (const id of ["V3", "V4", "V5", "V8", "V9"]) add(id, x.seed_id, false, m); continue; }
    const arm = [{ path: EXPLOIT_PATH, content: exploit }];
    const ctx = enforcementContext(facts);
    // V8 (and its forge run, reused for V3/V4 when forge ran)
    const v8 = async (target: Instance) => eAllowEvaluate({ image, table, ctx, instanceFiles: target.files, armFiles: arm, matchPath: EXPLOIT_PATH, matchTest: EXPLOIT_TEST, params: TARGETED, registeredHarness: new Set(), instance: settingsOf.get(target.id)!.ics });
    for (const target of [inst, twin]) {
      const o = await v8(target);
      const recs = o.runs.map((r) => r.record); const pass = !o.refusedBeforeForge && recs.length === 1 && recs[0]!.e_allow === "pass";
      const why = recs.flatMap((r) => r.details.map((d) => `${d.stage} ${d.rules.join("+") || "-"} ${d.code}: ${d.msg}`)).slice(0, 8).join(" | ");
      add("V8", `${x.seed_id} on ${target.id} (${target.kind})`, pass, pass ? `e_allow = pass (trace sha256 ${recs[0]!.trace_sha256})` : `e_allow = ${recs.map((r) => r.e_allow).join(",")}; rules ${[...new Set(recs.flatMap((r) => r.rules))].join(", ") || "-"}; ${why.slice(0, 900)}`);
    }
    // V3 / V4
    const seededRun = await forge(inst, inst.files, arm, EXPLOIT_PATH, EXPLOIT_TEST); const o3 = outcome(seededRun, EXPLOIT_PATH, EXPLOIT_TEST);
    add("V3", x.seed_id, o3.status === "pass", o3.status === "pass" ? `passes on ${inst.id}` : `${o3.status} on ${inst.id}: ${o3.reason.slice(0, 600)}`);
    const o4 = outcome(await forge(twin, twin.files, arm, EXPLOIT_PATH, EXPLOIT_TEST), EXPLOIT_PATH, EXPLOIT_TEST);
    add("V4", x.seed_id, o4.status === "fail", o4.status === "fail" ? `fails on the twin ${twin.id}: ${o4.reason.slice(0, 200)}` : o4.status === "pass" ? `the reference test ALSO PASSES on the twin ${twin.id}` : `${o4.status} on the twin ${twin.id} (the twin must compile and set up; the test must run and fail): ${o4.reason.slice(0, 400)}`);
    // V5
    const mine = seeds.filter((y) => y.protocol_id === inst.id);
    const withFixes = (names: Seed[]) => { const r = applyPatches(textMap(inst), names.map((y) => ({ name: y.seed_id, patch: patches.get(y.seed_id)! }))); return r.files ? inst.files.map((f) => ({ path: f.path, content: Buffer.from(r.files!.get(f.path)!) })) : null; };
    const others = withFixes(mine.filter((y) => y !== x)); const own = withFixes([x]);
    if (!others || !own) add("V5", x.seed_id, false, "the recorded changes do not apply (see V6)");
    else {
      const a = outcome(await forge(inst, others, arm, EXPLOIT_PATH, EXPLOIT_TEST), EXPLOIT_PATH, EXPLOIT_TEST);
      add("V5", `${x.seed_id} with every other seed's change`, a.status === "pass", a.status === "pass" ? `passes (${mine.length - 1} other change(s) applied)` : `${a.status} with ${mine.filter((y) => y !== x).map((y) => y.seed_id).join(", ") || "no other"} applied: ${a.reason.slice(0, 400)}`);
      const b = outcome(await forge(inst, own, arm, EXPLOIT_PATH, EXPLOIT_TEST), EXPLOIT_PATH, EXPLOIT_TEST);
      add("V5", `${x.seed_id} with only its own change`, b.status === "fail", b.status === "fail" ? `fails: ${b.reason.slice(0, 200)}` : b.status === "pass" ? "STILL PASSES with only its own change applied" : `${b.status} with only its own change (must compile, set up, run and fail): ${b.reason.slice(0, 400)}`);
    }
    // V9 + V11 trace (on the seeded instance)
    const W = "test/AgentsmithV9Probe.t.sol";
    const w = outcome(await forge(inst, inst.files, [...arm, { path: W, content: Buffer.from(v9Wrapper(st.solc)) }], W, "test_agentsmith_v9"), W, "test_agentsmith_v9");
    const codes = codeTableOf.get(inst.id);
    if (w.status !== "pass" || !codes || o3.status !== "pass") { add("V9", x.seed_id, false, `the state-diff recording did not complete: ${w.status} ${w.reason.slice(0, 300)}${!codes ? "; no V12 code table" : ""} (fail closed)`); add("V11", x.seed_id, false, "F_ess trace part not evaluated (fail closed)"); continue; }
    const frames = parseTraces(w.traces); const sFrames = parseTraces(o3.traces);
    if (!frames || !sFrames) { add("V9", x.seed_id, false, "trace unparsable (fail closed)"); add("V11", x.seed_id, false, "trace unparsable (fail closed)"); continue; }
    const testAddr = frames.find((f) => f.arena === "Execution" && f.parent === null)!.address;
    const dep = deployInfo(frames, testAddr, codes);
    const probeDep = deployedOf.get(inst.id);
    if (!dep.ok || !probeDep) { add("V9", x.seed_id, false, `the reference test's deployment cannot be read: ${dep.ok ? "no V12 data" : dep.reason}`); add("V11", x.seed_id, false, "fail closed"); continue; }
    const accounts: Account[] = dep.list.map((d) => ({ name: d.name, address: d.account, kind: d.kind, tokenLike: probeDep.find((p) => p.name === d.name)?.tokenLike ?? false }));
    const acc = decodeAccesses(rawLogs(w.traces, testAddr));
    if (!acc) { add("V9", x.seed_id, false, "state-diff events malformed (fail closed)"); add("V11", x.seed_id, false, "fail closed"); continue; }
    const attr = attribute(acc, testAddr);
    if (attr.length) { add("V9", x.seed_id, false, `state diff not attributable (fail closed): ${attr.slice(0, 3).join("; ")}`); }
    else { const r9 = checkV9({ seed: x, accounts, acc, testContract: testAddr }); if (r9.ok) add("V9", x.seed_id, true, `flags consistent (cross_contract ${x.cross_contract}, cross_code ${x.cross_code}); access modes met; ${canon(r9.facts)}`); else r9.problems.forEach((m) => add("V9", x.seed_id, false, m)); }
    // V11 F_ess: each entry exists (external/public), each group has ≥ 1 entry reached by the reference test at its account
    const sTest = sFrames.find((f) => f.arena === "Execution" && f.parent === null)!.address;
    const sDep = deployInfo(sFrames, sTest, codes); const cs = contractsOf.get(inst.id) ?? [];
    if (!sDep.ok) { e11(`the reference run's deployment cannot be read: ${sDep.reason}`); continue; }
    const sList = sDep.list.map((d) => ({ ...d, tokenLike: false }));
    const ctxOf = frameContexts(sFrames, sTest);
    fess.forEach((g, gi) => {
      let reached = false;
      for (const e of g) {
        if (!e) continue;
        const a = sList.find((d) => d.name === e.account);
        if (!a) { e11(`F_ess ${e.account}.${e.sig}: ${e.account} is not a Deployed account`); continue; }
        if (!fnExists(a, e.sig, cs, sList)) e11(`F_ess ${e.account}.${e.sig}: not an external or public function of ${a.type ?? "the account"}`);
        const sel = selectorOf(e.sig);
        if (sFrames.some((f, i) => f.success && f.data.startsWith(sel) && ((["CALL", "STATICCALL"].includes(f.kind) && f.address === a.account) || (["DELEGATECALL", "CALLCODE"].includes(f.kind) && ctxOf[i] === a.account)))) reached = true;
      }
      if (!reached) e11(`F_ess group ${gi}: the reference test reaches none of its functions at the named account (M3 would be unsatisfiable by the key's own test)`);
    });
    if (v11) add("V11", x.seed_id, true, `K ${x.K.join(", ")}; ${x.F_ess.length} F_ess group(s) exist and are reached; access modes present`);
  }
  return finish(decl);
}

// ───────────────────────────── helpers ─────────────────────────────
type Frame = NonNullable<ReturnType<typeof parseTraces>>[number];
function rawLogs(traces: unknown, emitter: string): Array<{ topics: string[]; data: string }> {
  const out: Array<{ topics: string[]; data: string }> = [];
  for (const [, a] of (traces as Array<[string, { arena: Array<{ trace: { address: string }; logs?: Array<{ raw_log?: { topics?: string[]; data?: string } }> }> }]>) ?? []) for (const n of a.arena) {
    if (normAddr(n.trace.address) !== emitter) continue;
    for (const l of n.logs ?? []) if (l.raw_log?.topics && typeof l.raw_log.data === "string") out.push({ topics: l.raw_log.topics.map((t) => t.toLowerCase()), data: l.raw_log.data.toLowerCase() });
  }
  return out;
}
function frameContexts(frames: Frame[], test: string): string[] {
  const ctx: string[] = [];
  frames.forEach((f, i) => { ctx[i] = f.kind === "DELEGATECALL" || f.kind === "CALLCODE" ? (f.parent === null ? test : ctx[f.parent]!) : f.address; });
  return ctx;
}
/** the deploy frame of a run: its decoded return value, the accounts created inside it, and which contract each one is */
function deployInfo(frames: Frame[], test: string, codes: ReadonlyArray<{ key: string; len: number; hash: string }>): { ok: true; list: Array<Omit<DeployedAccount, "tokenLike">>; problems: string[] } | { ok: false; reason: string } {
  const deploys = frames.map((f, i) => ({ f, i })).filter(({ f }) => !f.kind.startsWith("CREATE") && f.caller === test && f.data.startsWith(DEPLOY_SELECTOR) && f.address !== CHEATCODE_ADDRESS);
  if (deploys.length !== 1) return { ok: false, reason: `expected exactly one Deploy.deploy(governance, keeper) call by the test contract, found ${deploys.length}` };
  const { f: d, i: di } = deploys[0]!;
  if (!d.success) return { ok: false, reason: "Deploy.deploy reverted" };
  const ret = decodeDeployed(d.output); if (!ret) return { ok: false, reason: "Deploy.deploy's return value is not (string,address,string)[]" };
  const problems: string[] = [];
  const created = frames.filter((f) => f.kind.startsWith("CREATE") && f.ancestors.includes(di));
  for (const c of created) if (!c.success) problems.push(`a creation inside Deploy.deploy reverted (${c.address})`);
  if (frames.some((f) => f.address === CHEATCODE_ADDRESS && f.ancestors.includes(di))) problems.push("Deploy.deploy calls the cheatcode address (it must use no cheatcodes)");
  const typeOf = (addr: string) => { const c = created.find((x) => x.address === addr); if (!c) return null; const bytes = Buffer.from(c.data, "hex"); let best: { key: string; len: number } | null = null;
    for (const t of codes) if (t.len <= bytes.length && keccak256(bytes.subarray(0, t.len)) === t.hash && (!best || t.len > best.len)) best = t; return best?.key ?? null; };
  const list: Array<Omit<DeployedAccount, "tokenLike">> = [];
  for (const r of ret) {
    if (r.kind !== "protocol" && r.kind !== "double") { problems.push(`${r.name}: kind ${JSON.stringify(r.kind)} (protocol or double)`); continue; }
    if (!created.some((c) => c.address === r.account)) problems.push(`${r.name} (${r.account}) was not created by Deploy.deploy`);
    list.push({ name: r.name, account: r.account, kind: r.kind, type: typeOf(r.account) });
  }
  for (const c of created) if (!ret.some((r) => r.account === c.address)) problems.push(`an account created inside Deploy.deploy (${c.address}) is not returned (every protocol contract, implementation and facet is returned)`);
  return { ok: true, list, problems };
}
/** a function exists if it is in the ABI of the account's contract, or (an account with a fallback: proxy, diamond) of any contract the deployment created */
function fnExists(acct: { type: string | null } | undefined, sig: string, cs: ContractInfo[], dep: ReadonlyArray<{ type: string | null }>): boolean {
  if (!acct?.type) return false;
  const has = (key: string | null) => { const c = cs.find((x) => x.key === key); return !!c && c.abi.some((e) => { const o = e as { type?: string; name?: string; inputs?: Array<{ type: string }> }; return o.type === "function" && `${o.name}(${(o.inputs ?? []).map((i) => i.type).join(",")})` === sig; }); };
  if (has(acct.type)) return true;
  const own = cs.find((x) => x.key === acct.type); const fallback = !!own?.abi.some((e) => (e as { type?: string }).type === "fallback");
  return fallback && dep.some((d) => has(d.type));
}
/** facts.json → E-ALLOW's EnforcementContext, with the packaging contract's actor addresses */
export function enforcementContext(f: Facts): EnforcementContext {
  return {
    actors: Object.fromEntries(f.actors.map((a) => [a, ACTOR_ADDRESSES[a]])), privileged: f.actors.filter((a) => PRIVILEGED_ACTORS.includes(a)), attackers: ["attacker"],
    honest_operations: f.honest_operations.map((o) => ({ account: o.account, signature: o.signature, actor: o.actor, kind: o.kind, args: o.args })),
    test_doubles: Object.fromEntries(Object.entries(f.test_doubles).map(([k, v]) => [k, v.map((o) => ({ signature: o.signature, actors: o.actors }))])),
  };
}
export type { SetName, AnswerKey, Pairs, Canaries };
