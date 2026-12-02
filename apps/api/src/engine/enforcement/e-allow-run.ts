import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FOUNDRY_VERSION } from "../capabilities.js";
import { materialise, runFixed, sha256, toolVersion, type Exec } from "../tools/run-tool.js";
import { selectSolc } from "../tools/solc-select.js";
import type { VerifiedTools } from "../tools/tools-image.js";
import { assertE1Argv, checkArmInputs, e3Scan, e4Check, e4TestKind, e5Record, E1_ARGV, generatedFoundryToml, traceSha256, type CampaignParams, type E4Result, type EnforcementContext, type ERecord, type Finding, type InstanceCompilerSettings } from "./e-allow.js";
import { buildSelectorTable, parseSolcHashes, type SelectorTable } from "./policy.js";

/**
 * E-ALLOW with the pinned tools (verified image, sandbox: no network, `env -i`, private HOME). Nothing here decides: it produces the
 * selector table, the compact ASTs (E3's input) and the `forge test --json -vvvv` output (E4's input) through `runFixed`.
 */
type File = { path: string; content: Buffer };
const sorted = (xs: string[]) => [...xs].sort((a, b) => { const pa = a.split(".").map(Number); const pb = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i]! - pb[i]!; return 0; });

export function readForgeStd(image: VerifiedTools): File[] {
  if (!image.forgeStdSrc) throw new Error("the verified image has no forge-std");
  const out: File[] = [];
  const walk = (rel: string) => { for (const n of readdirSync(join(image.forgeStdSrc!, rel)).sort()) { const r = rel ? `${rel}/${n}` : n; const abs = join(image.forgeStdSrc!, r); if (statSync(abs).isDirectory()) walk(r); else if (n.endsWith(".sol")) out.push({ path: `forge-std/${r}`, content: readFileSync(abs) }); } };
  walk(""); return out;
}

async function inSandbox(image: VerifiedTools, files: File[], bin: string, args: string[], timeoutMs = 120_000): Promise<Exec> {
  const work = materialise(files); const home = mkdtempSync(join(tmpdir(), "agentsmith-eallow-home-"));
  try { return await runFixed(bin, args, { cwd: work.dir, timeoutMs, home, sandbox: { image: image.root }, maxBuffer: 256 * 1024 * 1024 }); }
  finally { work.cleanup(); rmSync(home, { recursive: true, force: true }); }
}

/** the selector table from the pinned forge-std src/Vm.sol (`solc --hashes`, highest pinned solc the pragma allows) */
export async function selectorTableFromImage(image: VerifiedTools): Promise<SelectorTable & { solc: string; vmSolSha256: string }> {
  const vm = readFileSync(join(image.forgeStdSrc ?? "", "Vm.sol"));
  const c = selectSolc(vm.toString("utf8"), [...image.solc.keys()]); if (!c.ok) throw new Error(`Vm.sol pragma: ${c.detail}`);
  const r = await inSandbox(image, [{ path: "Vm.sol", content: vm }], image.solc.get(c.version)!, ["--hashes", "Vm.sol"]);
  if (r.spawnError || r.exitCode !== 0) throw new Error(`solc --hashes Vm.sol failed: ${r.spawnError ?? ""} ${r.stderr.slice(0, 500)}`);
  const h = parseSolcHashes(r.stdout); if (!h) throw new Error("solc --hashes printed no Vm section");
  const fsVer = image.manifest.find((m) => m.name === "forge-std")?.version ?? "unknown";
  return { ...buildSelectorTable(h, `forge-std ${fsVer} src/Vm.sol sha256 ${sha256(vm)} (solc ${c.version} --hashes)`), solc: c.version, vmSolSha256: sha256(vm) };
}

export type AstResult = { ok: true; solc: string; asts: Map<string, unknown>; sources: Array<{ path: string; source: string }>; errors: string[] } | { ok: false; reason: string };
/**
 * E3's input: the solc compact AST of every source, by standard JSON with every source given inline (project files under their paths,
 * forge-std under `forge-std/…`, so the implicit remapping needs no file-system access). Only `ast` is requested; any compiler error
 * means no AST (E3 fails closed).
 */
export async function compileAsts(image: VerifiedTools, files: ReadonlyArray<File>, solcVersion?: string): Promise<AstResult> {
  const sol = files.filter((f) => f.path.endsWith(".sol")); const std = readForgeStd(image);
  let v = solcVersion;
  if (!v) {
    const tests = sol.filter((f) => f.path.endsWith(".t.sol")); const picks = (tests.length ? tests : sol).map((f) => selectSolc(f.content.toString("utf8"), [...image.solc.keys()]));
    const bad = picks.find((p) => !p.ok); if (bad && !bad.ok) return { ok: false, reason: `pragma: ${bad.detail}` };
    v = sorted(picks.map((p) => (p.ok ? p.version : "")))[0];
  }
  const bin = v ? image.solc.get(v) : undefined; if (!bin) return { ok: false, reason: `no pinned solc ${v}` };
  const sources: Record<string, { content: string }> = {};
  for (const f of [...std, ...sol]) sources[f.path] = { content: f.content.toString("utf8") };
  const input = JSON.stringify({ language: "Solidity", sources, settings: { outputSelection: { "*": { "": ["ast"] } } } });
  const r = await inSandbox(image, [{ path: "input.json", content: Buffer.from(input) }], bin, ["--standard-json", "input.json"]);
  if (r.spawnError || r.timedOut) return { ok: false, reason: `solc: ${r.spawnError ?? "timeout"} ${r.stderr.slice(0, 300)}` };
  let doc: { errors?: Array<{ severity?: string; formattedMessage?: string }>; sources?: Record<string, { ast?: unknown }> };
  try { doc = JSON.parse(r.stdout); } catch { return { ok: false, reason: "solc printed no JSON" }; }
  const errors = (doc.errors ?? []).filter((e) => e.severity === "error").map((e) => e.formattedMessage ?? "error");
  const asts = new Map<string, unknown>(); for (const [p, s] of Object.entries(doc.sources ?? {})) if (s.ast) asts.set(p, s.ast);
  return { ok: true, solc: v!, asts: errors.length ? new Map() : asts, sources: Object.entries(sources).map(([path, s]) => ({ path, source: s.content })), errors };
}

export type ForgeE1Run = { refused: Finding[]; argv: string[]; toml: string; exec: Exec | null; doc: Record<string, { test_results?: Record<string, { status?: string; reason?: string | null; traces?: unknown }> }> | null; stdoutSha256: string | null; solc: string | null; durationMs: number };
/**
 * E0 + E1 + E2 and the forge run: the arm files are checked (E0), the constant argv is built and asserted (E1), the evaluator writes the
 * only foundry.toml (E2; an instance foundry.toml contributes its five compiler keys through `instance`), and forge runs in the sandbox.
 * Any E0/E1 finding refuses the run before forge starts.
 */
export async function runForgeE1(input: { image: VerifiedTools; instanceFiles: ReadonlyArray<File>; armFiles: ReadonlyArray<File>; matchPath: string; matchTest: string; params: CampaignParams; instance?: InstanceCompilerSettings; argvOverride?: string[]; timeoutMs?: number }): Promise<ForgeE1Run> {
  const started = Date.now();
  const argv = input.argvOverride ?? E1_ARGV(input.matchPath, input.matchTest);
  const refused = [...checkArmInputs(input.armFiles), ...assertE1Argv(argv)];
  const tests = input.armFiles.filter((f) => f.path.endsWith(".t.sol"));
  const picks = tests.map((f) => selectSolc(f.content.toString("utf8"), [...input.image.solc.keys()]));
  const solc = picks.every((p) => p.ok) && picks.length ? sorted(picks.map((p) => (p.ok ? p.version : "")))[0]! : null;
  const toml = solc ? generatedFoundryToml({ solcBin: input.image.solc.get(solc)!, sandboxed: true, ...(input.image.forgeStdSrc ? { forgeStdSrc: input.image.forgeStdSrc } : {}), params: input.params, ...(input.instance ? { instance: input.instance } : {}) }) : "";
  if (!solc) refused.push({ stage: "E0", rules: [], code: "no_solc", msg: "no pinned solc satisfies the test pragmas" });
  if (refused.length) return { refused, argv, toml, exec: null, doc: null, stdoutSha256: null, solc, durationMs: Date.now() - started };
  const files = [...input.instanceFiles.filter((f) => f.path !== "foundry.toml" && f.path !== "remappings.txt" && !f.path.startsWith("test/")), { path: "foundry.toml", content: Buffer.from(toml) }, ...input.armFiles];
  const work = materialise(files); const home = mkdtempSync(join(tmpdir(), "agentsmith-eallow-home-"));
  try {
    const sandbox = { image: input.image.root };
    const v = await toolVersion(input.image.forgeBin, home, work.dir, sandbox);
    if ("code" in v || v.version !== FOUNDRY_VERSION) throw new Error(`forge version: ${"code" in v ? v.detail : v.version}`);
    const exec = await runFixed(input.image.forgeBin, argv, { cwd: work.dir, timeoutMs: input.timeoutMs ?? 600_000, home, sandbox, maxBuffer: 256 * 1024 * 1024 });
    let doc: ForgeE1Run["doc"] = null; try { doc = JSON.parse(exec.stdout); } catch { doc = null; }
    return { refused, argv, toml, exec, doc, stdoutSha256: sha256(exec.stdout), solc, durationMs: Date.now() - started };
  } finally { work.cleanup(); rmSync(home, { recursive: true, force: true }); }
}

export type RunRecord = { suite: string; test: string; status: string | null; record: ERecord; e4: E4Result | null };
export type EAllowOutcome = { refusedBeforeForge: boolean; e0: Finding[]; e1: Finding[]; e3: Finding[]; runs: RunRecord[]; forge: ForgeE1Run | null; astSolc: string | null };
/**
 * E-ALLOW over one arm submission: E0 and E1 (refuse before anything runs), E3 (refuses before forge starts), the forge run (E2's
 * configuration), then E4 and E5 for every test result in the output. A candidate passes only if every run record passes.
 *
 * `diagnostic` (AT-ENF only): after an E3 refusal forge still runs, so that E3 and E4 can be compared on the same fixture; a
 * `forge-config` refusal never runs forge, even in diagnostic mode. Production calls leave it false.
 */
export async function eAllowEvaluate(input: { image: VerifiedTools; table: SelectorTable; ctx: EnforcementContext; instanceFiles: ReadonlyArray<File>; armFiles: ReadonlyArray<File>;
  matchPath: string; matchTest: string; params: CampaignParams; registeredHarness: ReadonlySet<string>; evaluatorInternal?: boolean; instance?: InstanceCompilerSettings; argvOverride?: string[]; diagnostic?: boolean }): Promise<EAllowOutcome> {
  const argv = input.argvOverride ?? E1_ARGV(input.matchPath, input.matchTest);
  const e0 = checkArmInputs(input.armFiles); const e1 = assertE1Argv(argv);
  const refused = (e3: Finding[], astSolc: string | null): EAllowOutcome => ({ refusedBeforeForge: true, e0, e1, e3, forge: null, astSolc, runs: [{ suite: "", test: "", status: null, e4: null, record: e5Record({ e0, e1, e3, e4: null }) }] });
  if (e0.length || e1.length) return refused([], null);
  const ast = await compileAsts(input.image, [...input.instanceFiles, ...input.armFiles]);
  const armSet = new Set(input.armFiles.map((f) => f.path));
  const e3 = ast.ok
    ? e3Scan({ armFiles: input.armFiles.filter((f) => f.path.endsWith(".sol")).map((f) => ({ path: f.path, source: f.content.toString("utf8"), ast: ast.asts.get(f.path) ?? null })),
      allSources: ast.sources, registeredHarness: input.registeredHarness, vmNames: input.table.names, ...(input.evaluatorInternal ? { evaluatorInternal: true } : {}) })
    : [...armSet].map((p): Finding => ({ stage: "E3", rules: [], code: "ast_unavailable", msg: `${p}: ${ast.reason} (fail closed)` }));
  if (ast.ok && ast.errors.length) e3.push({ stage: "E3", rules: [], code: "ast_unavailable", msg: `solc errors (fail closed): ${ast.errors.join(" | ").slice(0, 500)}` });
  const astSolc = ast.ok ? ast.solc : null;
  if (e3.length && (!input.diagnostic || e3.some((f) => f.code === "forge_config" || f.code === "ast_unavailable"))) return refused(e3, astSolc);
  const forge = await runForgeE1({ image: input.image, instanceFiles: input.instanceFiles, armFiles: input.armFiles, matchPath: input.matchPath, matchTest: input.matchTest, params: input.params, ...(input.instance ? { instance: input.instance } : {}), ...(input.argvOverride ? { argvOverride: input.argvOverride } : {}) });
  const runs: RunRecord[] = [];
  for (const [suite, v] of Object.entries(forge.doc ?? {})) for (const [test, r] of Object.entries(v.test_results ?? {})) {
    const e4 = e4TestKind((r as { kind?: unknown }).kind) ?? e4Check(r.traces, input.ctx, input.table, { registeredHarness: input.registeredHarness.size > 0 && [...input.registeredHarness].some((p) => suite.startsWith(`${p}:`)), ...(input.evaluatorInternal ? { evaluatorInternal: true } : {}) });
    runs.push({ suite, test, status: r.status ?? null, e4, record: e5Record({ e0, e1, e3, e4, traceSha256: traceSha256(r.traces) }) });
  }
  if (!runs.length) runs.push({ suite: "", test: "", status: null, e4: null, record: e5Record({ e0, e1, e3, e4: e4Check(undefined, input.ctx, input.table, { registeredHarness: false }) }) });
  return { refusedBeforeForge: false, e0, e1, e3, runs, forge, astSolc };
}
