import { nonProductionReason } from "../../analysis/target-eligibility.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_SPAN_LINES, type ResearchStore, type StepLease } from "../../research-state.js";
import { SLITHER_DETECTOR_CLASS, SLITHER_VERSION } from "../capabilities.js";
import { DEFAULT_SANDBOX_LIMITS, inputManifestSha256, materialise, runFixed, sha256, toolVersion, type SandboxLimits, type ToolFailure } from "./run-tool.js";
import { selectSolc } from "./solc-select.js";
import { profileRemappingStrings } from "../../research-compile-context.js";
import type { CompileProfile } from "../../research-compile-profiles.js";
import { fileSha256, type ToolManifestEntry, type VerifiedTools } from "./tools-image.js";

/**
 * Slither as an external DETECTION producer (plane 1). Pinned: the binary must report exactly SLITHER_VERSION, and solc is passed
 * explicitly, so nothing is downloaded (no solc-select). Fixed arguments per source directory: `<dir> --solc <solc> --json - --disable-color`
 * (Slither's solc mode compiles the files directly in the directory it is given, so it runs once per directory holding .sol files and the
 * results are merged; a project that needs framework remappings fails as `compile_failed`, explicitly). The result keeps
 * the reproducibility record (versions, arguments, input manifest hash, raw output hash, exit code, duration) and the structured
 * detector results; every failure is an explicit code, never an empty "no findings".
 */
export const SLITHER_ARGS = (dir: string, solc: string, remappings: readonly string[] = [], solcArgs: readonly string[] = []) => [dir, "--solc", solc, "--json", "-", "--disable-color", ...(remappings.length ? ["--solc-remaps", remappings.join(" ")] : []), ...(solcArgs.length ? ["--solc-args", solcArgs.join(" ")] : [])];
/**
 * The project's compiler settings (foundry.toml `[profile.default]`: via_ir, optimizer, optimizer_runs, evm_version), passed to solc
 * so a file compiles the way its project builds it (a via-IR project fails "Stack too deep" without it). Only fixed flags are produced;
 * an evm_version outside the known list, or optimizer_runs outside 0..2^32-1, is refused (never passed). The settings apply only to
 * solc >= 0.8.13 (the first with `--via-ir`); for an older solc nothing is passed and the compilation records that.
 */
export type SolcSettings = { via_ir: boolean; optimizer_enabled: boolean; optimizer_runs: number; evm_version: string | null };
const EVM_VERSIONS = ["homestead", "tangerineWhistle", "spuriousDragon", "byzantium", "constantinople", "petersburg", "istanbul", "berlin", "london", "paris", "shanghai", "cancun", "prague", "osaka"];
const atLeast = (v: string, min: [number, number, number]) => { const p = v.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((p[i] ?? 0) !== min[i]) return (p[i] ?? 0) > min[i]!; } return true; };
export function solcSettingArgs(s: SolcSettings, solcVersion: string): { ok: true; args: string[] } | { ok: false; detail: string } {
  if (!atLeast(solcVersion, [0, 8, 13])) return { ok: true, args: [] };
  if (s.evm_version !== null && !EVM_VERSIONS.includes(s.evm_version)) return { ok: false, detail: `evm_version ${JSON.stringify(String(s.evm_version).slice(0, 40))} is not a known EVM version` };
  if (!Number.isInteger(s.optimizer_runs) || s.optimizer_runs < 0 || s.optimizer_runs > 4294967295) return { ok: false, detail: `optimizer_runs ${s.optimizer_runs} is out of range` };
  return { ok: true, args: [...(s.via_ir ? ["--via-ir"] : []), ...(s.optimizer_enabled ? ["--optimize", "--optimize-runs", String(s.optimizer_runs)] : []), ...(s.evm_version ? ["--evm-version", s.evm_version] : [])] };
}

/**
 * M3-D: resolve which solc compiles each file, as a pure function so "what Slither receives" is testable without the pinned image. With a
 * VERIFIED compile `profile`, the recorded solc compiles EVERY file (one candidate, no lower-version fallback) and the pragma is NOT
 * consulted; a file that cannot compile under it becomes that file's abstention (compile_failed), never a silent switch to another solc. A
 * solc the image lacks is a clear failure naming the field. Without a profile, the pre-existing per-file pragma selection is kept (the
 * documented temporary compat path). `solcFor` maps a file to the ordered solc binaries to try; `compilations` is the per-file record.
 */
export type SolcPlan = { ok: true; solcFor: Map<string, string[]>; compilations: SlitherCompilation[] } | { ok: false; failure: ToolFailure };
export function slitherSolcPlan(sol: ReadonlyArray<{ path: string; content: Buffer }>, image: VerifiedTools, profile?: CompileProfile): SolcPlan {
  const solcFor = new Map<string, string[]>(); const compilations: SlitherCompilation[] = [];
  const sorted = [...sol].sort((a, b) => (a.path < b.path ? -1 : 1));
  if (profile) {
    const bin = image.solc.get(profile.solc_version);
    if (!bin) return { ok: false, failure: { code: "input_invalid", detail: `unsupported_setting: solc ${profile.solc_version} is not installed in the pinned tools image (field: solc_version)` } };
    for (const f of sorted) { solcFor.set(f.path, [bin]); compilations.push({ path: f.path, pragmas: [], solc: profile.solc_version, outcome: "pending" }); }
  } else {
    const pinned = [...image.solc.keys()];
    for (const f of sorted) {
      const c = selectSolc(f.content.toString("utf8"), pinned);
      if (c.ok) { solcFor.set(f.path, c.candidates.map((v) => image.solc.get(v)!)); compilations.push({ path: f.path, pragmas: c.pragmas, solc: c.version, outcome: "pending" }); }
      else compilations.push({ path: f.path, pragmas: c.pragmas, solc: null, outcome: c.code, detail: c.detail });
    }
  }
  return { ok: true, solcFor, compilations };
}
/** a remapping is passed to the compiler only in this shape (no whitespace, no option-looking text); anything else is refused */
const SAFE_REMAPPING = /^(?:[A-Za-z0-9@._\/-]+:)?[A-Za-z0-9@._\/-]+=[A-Za-z0-9@._\/-]+$/;
/**
 * The shape alone admitted `x/=lib/dep/../../../../etc/`. Every path of a remapping (context, prefix, target) must also be a plain
 * relative path: no `.`, `..` or empty segment and no leading slash. Checked here whatever the caller already checked.
 */
export function isSafeRemapping(r: string): boolean {
  if (!SAFE_REMAPPING.test(r)) return false;
  const eq = r.indexOf("="); const left = r.slice(0, eq); const target = r.slice(eq + 1); const colon = left.indexOf(":");
  const parts = colon < 0 ? [left, target] : [left.slice(0, colon), left.slice(colon + 1), target];
  return parts.every((p) => { const q = p.replace(/\/$/, ""); return q.length > 0 && !q.startsWith("/") && q.split("/").every((s) => s !== "" && s !== "." && s !== ".."); });
}

export type SlitherElement = { type: string; name: string; contract: string | null; file: string; lines: number[];
  /** Slither's own label of a statement element in a detection (`additional_fields.underlying_type`: external_calls, variables_written, ...) */ role?: string;
  /** the state variable a `variables_written` element names (`additional_fields.variable_name`) */ variable?: string };
export type SlitherDetection = { check: string; impact: string; confidence: string; description: string; bugClass: string | null; elements: SlitherElement[] };
export type SlitherRun = {
  ok: true; version: string; solcVersion: string; args: string[][]; inputManifestSha256: string; rawOutput: string; rawOutputSha256: string;
  exitCodes: Array<number | null>; durationMs: number; detections: SlitherDetection[];
  /** C4 provenance: every tool binary used (name, version, sha256); `verified` only when it came from the lock-verified image */
  manifest: ToolManifestEntry[]; verified: boolean;
  /** C4 per-file mode only: which solc each file was compiled with, or why it was not (an abstention, never a silent omission) */
  compilations?: SlitherCompilation[]; sandbox?: { network: "none"; limits: SandboxLimits };
};
export type SlitherCompilation = { path: string; pragmas: string[]; solc: string | null; /** earlier compilers the pragma allowed that failed */ failed_attempts?: Array<{ solc: string; detail: string }>; outcome: "pending" | "compiled" | "compile_failed" | "tool_failed" | "no_pragma" | "pragma_unparsed" | "no_pinned_solc"; detail?: string };

type RawElement = { type?: string; name?: string; additional_fields?: { underlying_type?: unknown; variable_name?: unknown }; source_mapping?: { filename_relative?: string; lines?: number[] }; type_specific_fields?: { parent?: { name?: string; type?: string; type_specific_fields?: { parent?: { name?: string } } } } };
function contractOf(e: RawElement): string | null {
  if (e.type === "contract") return e.name ?? null;
  const p = e.type_specific_fields?.parent;
  if (p?.type === "contract") return p.name ?? null;
  if (p?.type === "function") return p.type_specific_fields?.parent?.name ?? null;
  return null;
}

export function parseSlitherJson(raw: string): { detections: SlitherDetection[] } | ToolFailure {
  let doc: { success?: boolean; error?: string | null; results?: { detectors?: Array<{ check?: string; impact?: string; confidence?: string; description?: string; elements?: RawElement[] }> } };
  try { doc = JSON.parse(raw); } catch { return { code: "output_invalid", detail: "slither did not print JSON" }; }
  if (doc.success !== true) return { code: "compile_failed", detail: String(doc.error ?? "slither reported success=false").slice(0, 2000) };
  const ds = doc.results?.detectors;
  if (ds !== undefined && !Array.isArray(ds)) return { code: "output_invalid", detail: "results.detectors is not a list" };
  const detections: SlitherDetection[] = [];
  for (const d of ds ?? []) {
    if (typeof d.check !== "string" || !Array.isArray(d.elements)) return { code: "output_invalid", detail: "a detector result lacks check or elements" };
    detections.push({ check: d.check, impact: String(d.impact ?? ""), confidence: String(d.confidence ?? ""), description: String(d.description ?? "").slice(0, 4000), bugClass: SLITHER_DETECTOR_CLASS[d.check] ?? null,
      elements: d.elements.map((e) => ({ type: String(e.type ?? ""), name: String(e.name ?? ""), contract: contractOf(e), file: String(e.source_mapping?.filename_relative ?? ""), lines: (e.source_mapping?.lines ?? []).filter((n) => Number.isInteger(n) && n > 0),
        ...(typeof e.additional_fields?.underlying_type === "string" ? { role: e.additional_fields.underlying_type.slice(0, 60) } : {}), ...(typeof e.additional_fields?.variable_name === "string" ? { variable: e.additional_fields.variable_name.slice(0, 200) } : {}) })) });
  }
  return { detections };
}

/**
 * `timeoutMs` bounds each Slither invocation (default 300 s). Optional, for callers that need a hard overall bound: `totalTimeoutMs`
 * bounds the sum of all invocations (each one gets at most the time remaining), and `maxOutputBytes` bounds what one invocation may
 * print (output beyond it is an explicit `output_invalid`, never a truncated parse). Without them the behaviour is the original one.
 *
 * C4: with `image` (a tools image VERIFIED against deploy/tools/tools.lock.json, every installed byte re-hashed), Slither and solc come
 * from the image, every invocation runs in the sandbox (no network, non-root, read-only snapshot, fresh workspace, limits), each
 * Solidity file is compiled on its own with the highest pinned solc its pragma allows (`solc-select.ts`), and a file that cannot be
 * compiled is an explicit per-file abstention in `compilations`, never a silent omission. Without `image` (stand-in tools in tests, or
 * binaries named by env vars), the binaries are NOT verified, and the result says so (`verified: false`).
 */
export async function runSlither(input: { files: ReadonlyArray<{ path: string; content: Buffer }>; slitherBin: string; solcBin: string; timeoutMs?: number; totalTimeoutMs?: number; maxOutputBytes?: number;
  /** C3: dependency sources, written beside the snapshot so imports resolve; never scanned as targets and never anchored (only `files` are) */
  dependencyFiles?: ReadonlyArray<{ path: string; content: Buffer }>;
  /** C3: import remappings from the run's dependency manifest (only those whose target is available) */
  remappings?: readonly string[];
  /** C4: the verified tools image; when given, slitherBin/solcBin are ignored */
  image?: VerifiedTools; sandboxLimits?: Partial<SandboxLimits>;
  /** M3-D: compile from a VERIFIED compile profile — one recorded solc for every file (no per-file pragma selection, no fallback) and the
   * profile's recorded remappings (overriding `remappings`). Requires `image`. A solc the image lacks is a clear failure naming the field. */
  compile?: { profile: CompileProfile };
  /** the project's compiler settings (via_ir, optimizer, evm_version), applied to solc >= 0.8.13; absent = solc defaults (as before) */
  settings?: SolcSettings }): Promise<SlitherRun | { ok: false; failure: ToolFailure; durationMs: number; manifest?: ToolManifestEntry[] }> {
  const started = Date.now();
  const fail = (failure: ToolFailure) => ({ ok: false as const, failure, durationMs: Date.now() - started, ...(input.image ? { manifest: input.image.manifest } : {}) });
  if (!input.files.length) return fail({ code: "input_invalid", detail: "no Solidity files in the snapshot" });
  // gate 1 round 3 NEW-4: only *.sol files ever reach the working directory (a configuration file such as slither.config.json,
  // hardhat.config.js or foundry.toml would steer the tool); every honest caller already selects *.sol only
  const notSolidity = [...input.files, ...(input.dependencyFiles ?? [])].find((f) => !f.path.endsWith(".sol"));
  if (notSolidity) return fail({ code: "input_invalid", detail: `a file that is not Solidity was given to the tool and nothing was run: ${notSolidity.path.slice(0, 120)}` });
  const profile = input.compile?.profile;
  const remappings = profile ? profileRemappingStrings(profile) : [...(input.remappings ?? [])];
  const unsafe = remappings.find((r) => !isSafeRemapping(r));
  if (unsafe !== undefined) return fail({ code: "input_invalid", detail: `a remapping is not in the accepted shape and was not passed to the compiler: ${unsafe.slice(0, 120)}` });
  const own = new Set(input.files.map((f) => f.path));
  const extra = (input.dependencyFiles ?? []).filter((f) => !own.has(f.path)); // a dependency never overwrites a file of the analysed snapshot
  const image = input.image; const slitherBin = image ? image.slitherBin : input.slitherBin;
  const sandbox = image ? { image: image.root, ...(input.sandboxLimits ? { limits: input.sandboxLimits } : {}) } : undefined;
  const work = materialise([...input.files, ...extra]); const home = mkdtempSync(join(tmpdir(), "agentsmith-tool-home-"));
  try {
    const v = await toolVersion(slitherBin, home, work.dir, sandbox); if ("code" in v) return fail(v);
    if (v.version !== SLITHER_VERSION) return fail({ code: "version_mismatch", detail: `slither ${v.version}; pinned ${SLITHER_VERSION}` });
    let manifest: ToolManifestEntry[]; const solcFor = new Map<string, string[]>(); // target -> solc binaries to try, in order
    const compilations: SlitherCompilation[] = [];
    const sol = input.files.filter((f) => f.path.endsWith(".sol"));
    let targets: string[];
    if (image) {
      const plan = slitherSolcPlan(sol, image, profile);
      if (!plan.ok) return fail(plan.failure);
      manifest = image.manifest;
      for (const [k, v] of plan.solcFor) solcFor.set(k, v);
      compilations.push(...plan.compilations);
      targets = [...solcFor.keys()];
    } else {
      const sv = await toolVersion(input.solcBin, home, work.dir); if ("code" in sv) return fail(sv);
      const fileSha = (p: string) => { try { return fileSha256(p); } catch { return "0".repeat(64); } };
      manifest = [{ name: "slither", version: v.version, sha256: fileSha(slitherBin), kind: "file", checksum_source: "UNVERIFIED (a binary path from the environment; no lock check)" },
        { name: "solc", version: sv.version, sha256: fileSha(input.solcBin), kind: "file", checksum_source: "UNVERIFIED (a binary path from the environment; no lock check)" }];
      targets = [...new Set(sol.map((f) => (f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : ".")))].sort();
      for (const d of targets) solcFor.set(d, [input.solcBin]);
    }
    if (!sol.length) return fail({ code: "input_invalid", detail: "no Solidity files in the snapshot" });
    if (!targets.length) return fail({ code: "compile_failed", detail: `no file could be compiled with the pinned solc set: ${compilations.map((c) => `${c.path}: ${c.outcome}`).slice(0, 10).join("; ")}` });
    const all: SlitherDetection[] = []; const outputs: string[] = []; const argsUsed: string[][] = []; const exitCodes: Array<number | null> = []; const seen = new Set<string>();
    const queue = targets.map((target) => ({ target, attempt: 0 }));
    const versionOf = (bin: string) => (image ? [...image.solc].find(([, p]) => p === bin)![0] : null);
    for (let qi = 0; qi < queue.length; qi++) {
      const { target, attempt } = queue[qi]!; const solcBin = solcFor.get(target)![attempt]!;
      let solcArgs: string[] = [];
      if (input.settings) {
        const sa = solcSettingArgs(input.settings, image ? versionOf(solcBin)! : "0.0.0");
        if (!sa.ok) return fail({ code: "input_invalid", detail: `compiler settings not passed: ${sa.detail}` });
        solcArgs = sa.args;
      }
      const args = SLITHER_ARGS(target, solcBin, remappings, solcArgs); argsUsed.push(args.map((x) => (x === solcBin ? (image ? `<solc ${versionOf(solcBin)}>` : "<solc>") : x)));
      const perRun = input.timeoutMs ?? 300_000;
      const remaining = input.totalTimeoutMs === undefined ? perRun : input.totalTimeoutMs - (Date.now() - started);
      if (remaining <= 0) return fail({ code: "timeout", detail: `overall limit of ${input.totalTimeoutMs} ms reached before ${target}` });
      const timeoutMs = Math.min(perRun, remaining);
      const r = await runFixed(slitherBin, args, { cwd: work.dir, timeoutMs, home, ...(input.maxOutputBytes !== undefined ? { maxBuffer: input.maxOutputBytes } : {}), ...(sandbox ? { sandbox } : {}) });
      if (r.spawnError === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return fail({ code: "output_invalid", detail: `output exceeded ${input.maxOutputBytes ?? "the output limit"} bytes in ${target}` });
      if (r.spawnError) return fail({ code: "tool_unavailable", detail: `${r.spawnError}: ${r.stderr.slice(0, 300)}` });
      if (r.timedOut) return fail({ code: "timeout", detail: `killed after ${timeoutMs} ms in ${target}` });
      // reproducibility: the private working directory differs per run, so its absolute path is replaced before hashing or storing
      const stdout = r.stdout.split(work.dir).join("<snapshot>");
      const parsed = parseSlitherJson(stdout);
      const comp = compilations.find((c) => c.path === target);
      if ("code" in parsed) {
        const f: ToolFailure = parsed.code === "output_invalid" && r.exitCode !== 0 && r.exitCode !== 255 ? { code: "crashed", detail: `exit ${r.exitCode}${r.sandbox?.oomKilled ? " (memory limit)" : ""} in ${target}: ${r.stderr.split(work.dir).join("<snapshot>").slice(-1000)}` } : { ...parsed, detail: `${target}: ${parsed.detail}` };
        // per-file mode: one file that does not compile is that file's abstention; the others still run
        if (comp) {
          // Slither 0.11.3 with `--json -` prints NOTHING (no JSON, no stderr) when crytic-compile raises InvalidCompilation
          // (local-real-run-2, list_dos.sol). Re-run once without --json to learn why, so the abstention says what failed.
          let why = f.detail;
          if (!r.stdout.trim() && !r.stderr.trim() && !r.sandbox?.oomKilled) {
            const d = await runFixed(slitherBin, args.filter((x) => x !== "--json" && x !== "-"), { cwd: work.dir, timeoutMs, home, maxBuffer: 1024 * 1024, ...(sandbox ? { sandbox } : {}) });
            const m = /InvalidCompilation: (?:Invalid solc compilation )?([\s\S]*)$/.exec(d.stderr);
            // the compiler's first ERROR, not its warnings
            const text = m ? m[1]!.trim() : ""; const e = text.search(/^.*\bError:/m);
            why = m ? (e >= 0 ? text.slice(e) : text) : `exit ${r.exitCode}; diagnostic re-run: ${d.stderr.slice(-400)}`;
            if (m) f.code = "compile_failed";
          }
          if (f.code === "compile_failed" && attempt + 1 < solcFor.get(target)!.length) { // the next lower pinned solc the pragma allows
            (comp.failed_attempts ??= []).push({ solc: versionOf(solcBin)!, detail: why.split(work.dir).join("<snapshot>").slice(0, 300) });
            queue.push({ target, attempt: attempt + 1 }); continue;
          }
          comp.outcome = f.code === "compile_failed" ? "compile_failed" : "tool_failed"; if (image) comp.solc = versionOf(solcBin); comp.detail = why.split(work.dir).join("<snapshot>").slice(0, 600); continue;
        }
        return fail(f);
      }
      if (comp) { comp.outcome = "compiled"; comp.solc = versionOf(solcBin); }
      outputs.push(stdout); exitCodes.push(r.exitCode);
      for (const d of parsed.detections) { // a file compiled from two directories (or imported by two targets) is reported twice: keep one
        const key = `${d.check}|${d.elements.map((e) => `${e.file}:${e.lines[0] ?? 0}:${e.name}`).join(",")}`;
        if (!seen.has(key)) { seen.add(key); all.push(d); }
      }
    }
    if (!outputs.length) return fail({ code: "compile_failed", detail: `no file compiled: ${compilations.filter((c) => c.outcome !== "compiled").map((c) => `${c.path}: ${c.outcome}`).slice(0, 10).join("; ")}` });
    const rawOutput = outputs.length === 1 ? outputs[0]! : JSON.stringify(outputs.map((o) => JSON.parse(o)));
    const solcVersion = image ? [...new Set(compilations.filter((c) => c.outcome === "compiled").map((c) => c.solc!))].sort().join(",") : manifest[1]!.version;
    return { ok: true, version: v.version, solcVersion, args: argsUsed, inputManifestSha256: inputManifestSha256(extra.length ? [...input.files, ...extra] : input.files),
      rawOutput, rawOutputSha256: sha256(rawOutput), exitCodes, durationMs: Date.now() - started, detections: all, manifest, verified: !!image,
      ...(image ? { compilations, sandbox: { network: "none" as const, limits: { ...DEFAULT_SANDBOX_LIMITS, ...(input.sandboxLimits ?? {}) } } } : {}) };
  } finally { work.cleanup(); rmSync(home, { recursive: true, force: true }); }
}

/** Structured lead summary every producer returns, so a challenge step treats all producers alike. */
export type LeadRef = { hypothesisId: string; class: string; contract: string; function: string; file: string; line: number;
  /** C2: POINTERS to the statements the producer names as the root cause (first line of each, in `file`); absent or empty when it named only a function */
  mechanism_lines?: number[];
  /** C2: state variables the producer names as affected */
  written?: string[] };

/**
 * The statements a Slither detection names: its `node` elements in the lead's file. Where Slither labels them, the external calls are
 * the root cause and the `variables_written` elements name the affected state; unlabelled statements are all taken as the root cause.
 * A detection with no statement element (a function-level detector) yields no pointer: its mechanism is then recorded as unresolved.
 */
export function slitherMechanism(d: Pick<SlitherDetection, "elements">, file: string): { mechanism_lines: number[]; written: string[] } {
  const nodes = d.elements.filter((e) => e.type === "node" && e.file === file && e.lines.length);
  const calls = nodes.filter((e) => e.role !== undefined && /^external_calls/.test(e.role));
  const primary = calls.length ? calls : nodes.filter((e) => e.role === undefined);
  return { mechanism_lines: [...new Set(primary.map((e) => Math.min(...e.lines)))].sort((a, b) => a - b).slice(0, 50),
    written: [...new Set(nodes.filter((e) => e.role === "variables_written" && e.variable).map((e) => e.variable!))].sort().slice(0, 50) };
}
/**
 * One Slither detector often reports SEVERAL instances in one function (a strict equality per `require`, a reentrancy per call path).
 * They anchor to the same function, so as separate hypotheses they would share an identity (snapshot, family, claim, spans) with
 * different rationales, which the research store rightly refuses (local-real-run-2, SpankChain `consensusCloseChannel`: 3 instances of
 * incorrect-equality). They are ONE lead: one hypothesis per (detector, anchor), its rationale listing every instance, its mechanism the
 * union of their statements. Detections with distinct anchors are unchanged.
 */
export function groupInstances(detections: readonly SlitherDetection[], include: (contract: string) => boolean): Array<SlitherDetection & { instances: number }> {
  const out: Array<SlitherDetection & { instances: number }> = []; const byKey = new Map<string, SlitherDetection & { instances: number }>();
  for (const d of detections) {
    const el = d.elements.find((e) => e.type === "function" && e.contract && include(e.contract)) ?? d.elements.find((e) => e.contract && include(e.contract));
    const key = el ? `${d.check}|${el.type}|${el.file}|${el.lines.length ? Math.min(...el.lines) : 0}|${el.contract}|${el.name}` : null;
    const prev = key ? byKey.get(key) : undefined;
    if (!prev) { const g = { ...d, elements: [...d.elements], instances: 1 }; out.push(g); if (key) byKey.set(key, g); continue; }
    prev.instances++;
    prev.description = `${prev.instances === 2 ? `${prev.description.trimEnd()}\n\n[instance 1 of several, all in this function]\n` : prev.description.trimEnd() + "\n"}[instance ${prev.instances}]\n${d.description}`;
    for (const e of d.elements) if (e.type === "node" && !prev.elements.some((x) => x.type === e.type && x.file === e.file && x.lines[0] === e.lines[0] && x.role === e.role)) prev.elements.push(e);
  }
  return out;
}
export type SlitherLeadRecord = { leads: LeadRef[]; unmapped: Record<string, number>; outside: number; unanchored: number; notRecorded: number; /** anchored in a test, mock, script or archived file: never a lead (target-eligibility.ts) */ nonProduction: number };

/**
 * The ONE mapping from Slither detections to plane-1 hypotheses, shared by every step that runs Slither (the engine loop's assignment
 * step and the repository_research `slither_scan` step). A detection whose check has no AgentSmith class is informational: counted in
 * `unmapped`, never stored. A mapped detection is anchored to its first element on an included contract (a function element preferred);
 * the span is created through the research store, which hash-verifies it against the sealed snapshot, and a detection that cannot be
 * anchored is counted (`unanchored`), never stored without evidence. The generator is `slither@<version>`: tool output is a claim.
 * `maxLeads` (optional) bounds how many hypotheses one run may write; detections beyond it are counted in `notRecorded`.
 */
export async function recordSlitherLeads(store: Pick<ResearchStore, "createEvidenceSpan" | "createHypothesis">, lease: StepLease, input: {
  snapshotId: string; run: Pick<SlitherRun, "version" | "detections">; paths: ReadonlySet<string>; includeContract: (contract: string) => boolean; maxLeads?: number;
}): Promise<SlitherLeadRecord> {
  const { run, snapshotId } = input; const include = input.includeContract;
  const leads: LeadRef[] = []; const unmapped: Record<string, number> = {}; let outside = 0; let unanchored = 0; let notRecorded = 0; let nonProduction = 0;
  for (const d of groupInstances(run.detections, include)) {
    if (!d.bugClass) { unmapped[d.check] = (unmapped[d.check] ?? 0) + d.instances; continue; }
    const el = d.elements.find((e) => e.type === "function" && e.contract && include(e.contract)) ?? d.elements.find((e) => e.contract && include(e.contract));
    if (!el) { outside++; continue; }
    if (!input.paths.has(el.file) || !el.lines.length) { unanchored++; continue; }
    if (nonProductionReason(el.file)) { nonProduction++; continue; }
    if (input.maxLeads !== undefined && leads.length >= input.maxLeads) { notRecorded++; continue; }
    const start = Math.min(...el.lines); const end = Math.max(...el.lines); const span = end - start + 1 <= MAX_SPAN_LINES ? [start, end] : [start, start];
    let spanId: string;
    try { spanId = await store.createEvidenceSpan(lease, { snapshotId, path: el.file, lineStart: span[0]!, lineEnd: span[1]! }); } catch { unanchored++; continue; }
    const fn = el.type === "function" ? el.name : "";
    const h = await store.createHypothesis(lease, {
      snapshotId, family: `slither-${d.check}`,
      claim: `Slither ${d.check} (${d.impact} impact, ${d.confidence} confidence) in ${el.contract}${fn ? `.${fn}` : ""}${d.instances > 1 ? ` (${d.instances} instances)` : ""}: ${d.description.split("\n")[0]!.slice(0, 600)}`,
      rationale: `Slither ${run.version} detector ${d.check}, mapped to AgentSmith class ${d.bugClass}. Tool output is a claim, not evidence. Full description: ${d.description.slice(0, 3000)}`,
      requiredChecks: ["independent validation by an evaluator other than Slither"], alternativeExplanations: ["detector false positive", "behaviour intended and guarded elsewhere"],
      generator: { kind: "deterministic_rule", id: "slither", version: run.version }, spans: [{ spanId, role: "primary" }],
    });
    if (!leads.some((l) => l.hypothesisId === h.id)) leads.push({ hypothesisId: h.id, class: d.bugClass, contract: el.contract!, function: fn, file: el.file, line: start, ...slitherMechanism(d, el.file) });
  }
  return { leads, unmapped, outside, unanchored, notRecorded, nonProduction };
}
