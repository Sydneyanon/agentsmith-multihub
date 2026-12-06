/**
 * CH-1 input builder (eval/brief/CH-1/prereg.md, DRAFT revision 3; Grok b06 #14 C1, C3, C4; the revision 3 review). For each case of cases.json it:
 *   1. reads the version's source from the development stores and checks its sha256 against the committed record (dev-pairs.json,
 *      library entries.json, N-13 controls.json; a mutation control is regenerated with scripts/calibration/mutate.ts's own functions);
 *   2. re-runs the case's engine on the file with the frozen raw runners (scripts/brain-cycle/cells.ts, apex.ts) and, for Slither, the
 *      tools of the Q-004 lock (8a110933…, not the active f567d6…): the active image, verified against its own lock, restricted to the
 *      Q-004 lock's artifacts after checking each is byte-identical in both locks; the outcome is recomputed with the Library rule;
 *   3. REFUSES the case when the re-run outcome differs from its Q-004 cell (or the source or the run fails): the refusal is recorded
 *      and the case is never replaced (C3);
 *   4. picks the one finding it shows (rule below), records its location and whether it overlaps the labelled function (in the labelled
 *      contract) or lines: truth "clean" when it does, "uncertain" when not or when the case has no location label (C1);
 *   5. removes comments and drops comment-only lines, keeping a Target-to-original line map (revision 3), scans identifiers and string
 *      literals with scripts/rp/leak-tokens.json (a dev pair's hits count through the token-to-class map or a twin difference), and on a
 *      self-contained SmartBugs, synthetic or mutation file renames every identifier with a hit, checking that the renamed file compiles
 *      with the same pinned solc (C4; never a dev pair);
 *   6. writes eval/brief/CH-1/inputs/<NNN>/{Target.sol, finding.json} (what the challenger is given; the finding's lines and the line
 *      references in its message are Target lines) and build.json (the builder's record, never given: the line map, the original file's
 *      function and contract spans, the finding as the engine stated it), and inputs/manifest.json with the sha256 of every file.
 *
 * Finding rule: the candidates are the engine's findings of the case's label class (Structural, Slither: through ENGINE_CLASSES) or
 * every APEX violation (APEX "fired" is class-free). A candidate overlapping the label comes first; then by first line, contract,
 * function and message. The first is shown.
 *
 *   npx tsx scripts/rp/ch1-inputs.ts [--out eval/brief/CH-1/inputs] [--only 1,2] [--dry]
 *
 * --dry builds nothing: it resolves and hash-checks every source and prints the plan. Offline; no model.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { applyRename, changedLines, contractSpans, type DevPairLeakContext, functionsAt, type LabelLoc, type LeakTokens, leakScan, lineCount, overlapsLabel, qualifiedAt, rangeToTarget, removeComments, renamed, type RenameScope, renamePlan, sameJson, sha256, spansOf, splitNames, toTarget, tokenHits } from "./trial-core.js";
import type { Ch1Finding } from "./prompt.js";

const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const SELF = fileURLToPath(import.meta.url);
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const readJson = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

export const Q004_LOCK_SHA256 = "8a11093329f64b4bf87bdc56557a75f8427428d307735f91c86e5727eec99c3a";
export const Q004_LOCK_COMMIT = "291b5ba";
export const ENGINE_NAMES = { structural: "Structural", slither: "Slither", apex: "APEX" } as const;
export type Engine = keyof typeof ENGINE_NAMES;
export interface Case { id: string; engine: Engine; set: "real" | "library" | "mutation"; entry: string; version: "vulnerable" | "fixed"; class: string | null; outcome: string; truth: "false-alarm" | "real"; order: number }
/** a candidate finding as the engine states it, on the original file and the engine's path */
export interface Candidate { class: string | null; contract: string | null; function: string | null; lines: number[]; message: string; check?: string }

// ------------------------------------------------------------------------------------------------ pure parts
/** Structural findings of the label class (raw = structuralRaw's JSON) */
export function structuralCandidates(raw: string, wanted: readonly string[]): Candidate[] {
  const doc = JSON.parse(raw) as { findings?: Array<{ class: string; contract?: string; function?: string; line?: number; claim?: string }> };
  return (doc.findings ?? []).filter((f) => wanted.includes(f.class)).map((f) => ({ class: f.class, contract: f.contract ?? null, function: f.function ?? null, lines: typeof f.line === "number" ? [f.line] : [], message: f.claim ?? "" }));
}
type SlitherDet = { check: string; bugClass: string | null; description: string; elements: Array<{ type: string; name: string; contract: string | null; lines: number[] }> };
/** Slither detections of the label class; lines from non-contract elements only (a contract element spans the whole contract) */
export function slitherCandidates(dets: readonly SlitherDet[], wanted: readonly string[]): Candidate[] {
  return dets.filter((d) => d.bugClass !== null && wanted.includes(d.bugClass)).map((d) => {
    const fn = d.elements.find((e) => e.type === "function");
    const lines = [...new Set(d.elements.filter((e) => e.type !== "contract").flatMap((e) => e.lines ?? []))].sort((a, b) => a - b);
    return { class: d.bugClass, check: d.check, contract: fn?.contract ?? d.elements[0]?.contract ?? null, function: fn ? fn.name : null, lines, message: d.description.trim() };
  });
}
type ApexV = { contract: string; function: string; candidate: string; family: string; invariant: string; path: Array<{ actor: string; call: string; value: string }> };
/** every APEX violation; APEX states no lines */
export function apexCandidates(viol: readonly ApexV[]): Candidate[] {
  return viol.map((v) => ({ class: v.family, contract: v.contract, function: v.function, lines: [], message: `${v.family}: ${v.invariant} (candidate ${v.candidate}); counterexample: ${v.path.map((p) => `${p.actor} calls ${p.call}${p.value && p.value !== "0" ? ` with value ${p.value}` : ""}`).join(", then ") || "none recorded"}` }));
}
/** the finding rule: overlapping the label first, then first line, contract, function, message */
export function chooseFinding(cands: readonly Candidate[], label: LabelLoc | null): { chosen: Candidate | null; overlap: boolean } {
  const key = (c: Candidate) => [overlapsLabel(c, label) ? 0 : 1, c.lines[0] ?? 0, c.contract ?? "", c.function ?? "", c.message] as const;
  const sorted = [...cands].sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) { if (x[i]! < y[i]!) return -1; if (x[i]! > y[i]!) return 1; } return 0; });
  const chosen = sorted[0] ?? null; return { chosen, overlap: !!chosen && overlapsLabel(chosen, label) };
}
/**
 * The label location (C1). Dev pair: the labelled function(s) in the labelled contract, both versions (the pair's line range spans several
 * functions, so it is not used). SmartBugs: the vulnerabilities.json lines and their functions (N-11 labels). Synthetic twin: the lines
 * that differ between the versions and the functions enclosing them. Mutation control: vulnerable = the source entry's N-11 label; fixed =
 * the same labelled functions and the changed lines inside them (a guard mutation also touches unlabelled functions; those do not count).
 * Revision 3: every label also carries the qualified "Contract.function" names (the contract enclosing each labelled function in the
 * vulnerable file), so overlap by function needs the contract too. null when there is none (then truth is uncertain).
 */
export function labelFor(c: Pick<Case, "set" | "version">, ctx: { devFunction?: string; devContract?: string; n11?: { lines: number[]; functions: string[] } | null; vulText?: string | null; synthetic?: { vulnerable: string; fixed: string } | null; mutation?: { changed: number[]; fixedText: string; vulText: string; n11: { lines: number[]; functions: string[] } | null } }): LabelLoc | null {
  if (c.set === "real") { const f = splitNames(ctx.devFunction); const k = splitNames(ctx.devContract); return f.length ? { functions: f, lines: [], qualified: k.flatMap((x) => f.map((y) => `${x}.${y}`)).sort() } : null; }
  if (c.set === "mutation") {
    const m = ctx.mutation; if (!m?.n11) return null; const qualified = qualifiedAt(m.vulText, m.n11.lines);
    if (c.version === "vulnerable") return { functions: [...m.n11.functions], lines: [...m.n11.lines], qualified };
    // a guard mutation touches every state-changing function: only the labelled functions, and the changed lines inside them, count
    const spans = spansOf(m.fixedText).filter((s) => m.n11!.functions.includes(s.name));
    return { functions: [...m.n11.functions], lines: m.changed.filter((l) => spans.some((s) => s.start <= l && l <= s.end)), qualified };
  }
  if (ctx.n11) return { functions: [...ctx.n11.functions], lines: [...ctx.n11.lines], qualified: ctx.vulText ? qualifiedAt(ctx.vulText, ctx.n11.lines) : [] };
  if (ctx.synthetic) {
    const d = changedLines(ctx.synthetic.vulnerable, ctx.synthetic.fixed);
    const fns = [...new Set([...functionsAt(spansOf(ctx.synthetic.vulnerable), d.a), ...functionsAt(spansOf(ctx.synthetic.fixed), d.b)])].sort();
    const qualified = [...new Set([...qualifiedAt(ctx.synthetic.vulnerable, d.a), ...qualifiedAt(ctx.synthetic.fixed, d.b)])].sort();
    return { functions: fns, lines: c.version === "vulnerable" ? d.a : d.b, qualified };
  }
  return null;
}
/**
 * The finding as shown: names through the rename map, the engine's file path replaced by Target.sol, and (revision 3) every line a
 * Target line: `lines` through the line map (a dropped comment line has none and is left out), and the message's line references
 * (Target.sol#A-B, Target.sol#A, Target.sol:A) mapped the same way; a reference with no kept line is counted in `unmapped`.
 */
export function shownFinding(engine: Engine, c: Candidate, enginePath: string, map: Readonly<Record<string, string>>, lineMap?: readonly number[]): Ch1Finding & { unmapped?: number } {
  const ren = (s: string) => Object.entries(map).reduce((acc, [from, to]) => acc.replace(new RegExp(`(?<![\\w$])${from.replace(/\$/g, "\\$")}(?![\\w$])`, "g"), to), s);
  let unmapped = 0;
  const relines = (msg: string) => (!lineMap ? msg : msg.replace(/Target\.sol(#|:)(\d+)(?:-(\d+))?/g, (all, sep: string, a: string, b?: string) => {
    const r = rangeToTarget(lineMap, Number(a), Number(b ?? a)); if (!r || (!b && r[0] !== toTarget(lineMap, Number(a)))) { unmapped++; return all; }
    return b ? `Target.sol${sep}${r[0]}-${r[1]}` : `Target.sol${sep}${r[0]}`;
  }));
  const msg = relines(ren(c.message.split(enginePath).join("Target.sol"))).slice(0, 2000);
  const lines = lineMap ? c.lines.flatMap((l) => { const t = toTarget(lineMap, l); return t === null ? [] : [t]; }) : [...c.lines];
  const out: Ch1Finding & { unmapped?: number } = { engine: ENGINE_NAMES[engine], class: c.class, contract: c.contract ? renamed(map, c.contract) : null, function: c.function ? renamed(map, c.function) : null, lines, message: msg };
  if (unmapped) out.unmapped = unmapped;
  return out;
}
export const caseDir = (order: number) => String(order).padStart(3, "0");

// ------------------------------------------------------------------------------------------------ compile check (C4 rename)
export type Compiler = (version: string, source: string) => { ok: boolean; error: string };
/** a compiler over the verified image's solc binaries; errors only */
export function imageCompiler(solc: ReadonlyMap<string, string>): Compiler {
  return (version, source) => {
    const bin = solc.get(version); if (!bin) return { ok: false, error: `no pinned solc ${version}` };
    const tmp = mkdtempSync(join(tmpdir(), "ch1c-")); const f = join(tmp, "Target.sol"); writeFileSync(f, source);
    try { const r = spawnSync(bin, ["--bin", f], { encoding: "utf8", timeout: 120_000 }); return { ok: r.status === 0, error: (r.stderr ?? "").split("\n").filter((l) => /Error/.test(l)).slice(0, 3).join(" | ").replaceAll(tmp, "") }; }
    finally { rmSync(tmp, { recursive: true, force: true }); }
  };
}
export type RenameRecord = { status: "none" | "unsafe" | "compile-failed" | "renamed"; reason: string | null; map: Record<string, string>; solc: string | null };
export interface Blind { text: string; line_map: number[]; leak_before: ReturnType<typeof leakScan>; leak: ReturnType<typeof leakScan>; rename: RenameRecord }
/**
 * C4/U4: comments removed with the line map (revision 3), the leak scan (a dev pair with its twin and label class), then, with scope
 * "full", a rename where safe, kept only when the renamed file compiles with the solc that compiles the comment-free original. Throws if a
 * Target line is blank where the original line was not (a comment removal must never leave an empty line).
 */
export async function blindFile(original: string, cfg: LeakTokens, compile: Compiler | null, versions: readonly string[], opts: { scope: RenameScope; dev?: { labelClass: string; twinOriginal: string } } = { scope: "full" }): Promise<Blind> {
  const rc = removeComments(original); const base = rc.text; const line_map = rc.line_map;
  const ol = original.split("\n"); base.split("\n").forEach((l, i) => { if (i < line_map.length && l.trim() === "" && ol[line_map[i]! - 1]!.trim() !== "") throw new Error(`comment removal left line ${i + 1} blank`); });
  const dev: DevPairLeakContext | undefined = opts.dev ? { labelClass: opts.dev.labelClass, twin: removeComments(opts.dev.twinOriginal).text } : undefined;
  const before = leakScan(base, cfg, dev); const plan = renamePlan(base, cfg, opts.scope);
  const keep = (rename: RenameRecord): Blind => ({ text: base, line_map, leak_before: before, leak: before, rename });
  if (plan.status === "none") return keep({ status: "none", reason: plan.reason, map: {}, solc: null });
  if (plan.status === "unsafe") return keep({ status: "unsafe", reason: plan.reason, map: {}, solc: null });
  const out = applyRename(base, plan.map);
  if (!compile) return keep({ status: "compile-failed", reason: "no compiler available: rename not applied", map: {}, solc: null });
  const { compileCheck } = await import("../calibration/mutate.js");
  const r = compileCheck(base, out, versions, compile);
  if (r.status !== "ok") return keep({ status: "compile-failed", reason: `rename not applied: ${r.status}${"error" in r ? ` (${r.error})` : ""}`, map: {}, solc: "solc" in r ? r.solc : null });
  return { text: out, line_map, leak_before: before, leak: leakScan(out, cfg, dev), rename: { status: "renamed", reason: null, map: plan.map, solc: r.solc } };
}
/** the builder's record of the original file's shape, which the Sentinels check the Target against through the line map (revision 3) */
export const originalShape = (original: string) => ({ lines: lineCount(original), function_spans: spansOf(original), contract_spans: contractSpans(original) });

// ------------------------------------------------------------------------------------------------ main
async function main(): Promise<void> {
  const dry = process.argv.includes("--dry"); const only = arg("--only") ? new Set(arg("--only")!.split(",").map(Number)) : null;
  const out = arg("--out") ?? join(REPO, "eval/brief/CH-1/inputs");
  const log = (s: string) => console.log(`[ch1-inputs] ${s}`);
  const cases = readJson<{ cases: Case[] }>(join(REPO, "eval/brief/CH-1/cases.json")).cases.filter((c) => !only || only.has(c.order));
  const cfg = readJson<LeakTokens>(join(REPO, "scripts/rp/leak-tokens.json"));
  const libStore = process.env.AGENTSMITH_LIBRARY_DIR?.trim() || join(homedir(), ".cache/agentsmith-library");
  const pairStore = join(homedir(), ".cache/agentsmith-pairs");
  type LibE = { id: string; source: string; class: string; parts: Record<string, { status: string; where: string | null; sha256?: string | null }> };
  const lib = new Map(readJson<{ entries: LibE[] }>(join(REPO, "library/records/entries.json")).entries.map((e) => [e.id, e]));
  const dev = new Map(readJson<{ pairs: Array<{ id: string; class: string; location: { contract: string; function: string }; vulnerable_sha256: string; fixed_sha256: string }> }>(join(REPO, "eval/brief/Q-017/dev-pairs.json")).pairs.map((p) => [p.id, p]));
  const devEntries = new Map(readJson<{ entries: Array<{ id: string; class: string; parts: Record<string, { where: string }> }> }>(join(REPO, "eval/brief/P1-dev-pairs/entries.json")).entries.map((e) => [e.id, e]));
  type Ctl = { id: string; class: string; kind: string; from_entry: string; changed_lines: number[]; vulnerable_sha256: string; fixed_sha256: string };
  const controls = new Map(readJson<{ controls: Ctl[] }>(join(REPO, "eval/brief/N-13/controls.json")).controls.map((c) => [c.id, c]));
  const n11 = readJson<{ labels: Record<string, { lines: number[]; functions: string[] }> }>(join(REPO, "eval/brief/N-11/labels.json")).labels;
  const M = await import("../calibration/mutate.js");
  const { canonicalClass } = await import("../../apps/api/src/library/classes.js");

  /** the version's text, its engine path and the label context; or a refusal reason */
  const sourceOf = (c: Case): { text: string; path: string; label: LabelLoc | null; labelClass: string; twin?: string } | { refused: string } => {
    const read = (p: string) => (existsSync(p) ? readFileSync(p, "utf8") : null);
    if (c.set === "real") {
      const p = dev.get(c.entry); const e = devEntries.get(c.entry); if (!p || !e) return { refused: "dev pair not in dev-pairs.json / P1 entries" };
      const where = e.parts[`${c.version}_code`]!.where; const text = read(join(pairStore, where)); if (text === null) return { refused: "source missing in the pair store" };
      if (sha256(text) !== (c.version === "vulnerable" ? p.vulnerable_sha256 : p.fixed_sha256)) return { refused: "source sha256 differs from dev-pairs.json" };
      // revision 3 (open call 1): the other twin, for the dev-pair leak rule
      const other = c.version === "vulnerable" ? "fixed" : "vulnerable"; const twin = read(join(pairStore, e.parts[`${other}_code`]!.where));
      if (twin === null || sha256(twin) !== (other === "vulnerable" ? p.vulnerable_sha256 : p.fixed_sha256)) return { refused: "the other twin is missing or its sha256 differs from dev-pairs.json" };
      return { text, twin, path: `contracts/${where.split("/").slice(-2).join("_")}`, label: labelFor(c, { devFunction: p.location.function, devContract: p.location.contract }), labelClass: e.class };
    }
    if (c.set === "library") {
      const e = lib.get(c.entry); if (!e) return { refused: "entry not in entries.json" }; const part = e.parts[`${c.version}_code`];
      if (!part?.where) return { refused: "no such version" }; const text = read(join(libStore, part.where)); if (text === null) return { refused: "source missing in the Library store" };
      if (part.sha256 && sha256(text) !== part.sha256) return { refused: "source sha256 differs from entries.json" };
      const vul = read(join(libStore, e.parts.vulnerable_code!.where ?? "")); const fixWhere = e.parts.fixed_code?.where; const fix = fixWhere ? read(join(libStore, fixWhere)) : null;
      const label = labelFor(c, { n11: n11[c.entry] ?? null, vulText: vul, synthetic: e.source === "synthetic" && vul !== null && fix !== null ? { vulnerable: vul, fixed: fix } : null });
      return { text, path: `contracts/${part.where.split("/").slice(-2).join("_")}`, label, labelClass: e.class };
    }
    const ctl = controls.get(c.entry); if (!ctl) return { refused: "control not in N-13 controls.json" };
    const src = lib.get(ctl.from_entry); const original = src?.parts.vulnerable_code?.where ? read(join(libStore, src.parts.vulnerable_code.where)) : null;
    const lab = n11[ctl.from_entry] ?? null; if (original === null || !lab) return { refused: "mutation source or its label missing" };
    const kind = ctl.kind; const r = kind === "UC-REQUIRE" ? M.ucRequire(original) : kind === "RE-GUARD" ? M.reGuard(original, lab) : kind === "RE-TRANSFER" ? M.reTransfer(original) : kind === "AC-GUARD" ? M.acGuard(original, lab) : M.arCheck(original, lab);
    if (!r) return { refused: "the mutation no longer applies" };
    const text = c.version === "vulnerable" ? original : r.text;
    if (sha256(text) !== (c.version === "vulnerable" ? ctl.vulnerable_sha256 : ctl.fixed_sha256)) return { refused: "regenerated mutation sha256 differs from controls.json" };
    return { text, path: `contracts/${ctl.id}_${c.version}.sol`, label: labelFor(c, { mutation: { changed: ctl.changed_lines, fixedText: r.text, vulText: original, n11: lab } }), labelClass: ctl.class };
  };

  // C3: the tools of the Q-004 lock. Its image cannot be relocated (the lock fixes image_root; the kept 8a11 copy's virtualenv runs the
  // active image's python), so the active image is verified against the active lock and restricted to the Q-004 lock's artifacts, after
  // checking that every one of them is byte-identical in the active lock.
  const { verifyToolsImage, toolsImageId, readToolsLock } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const g = spawnSync("git", ["-C", REPO, "show", `${Q004_LOCK_COMMIT}:deploy/tools/tools.lock.json`]);
  const q004Lock = g.status === 0 ? (JSON.parse(g.stdout.toString("utf8")) as LockDoc) : null; const q004Sha = g.status === 0 ? sha256(g.stdout) : null;
  const active = readToolsLock(); const sub = q004Lock && q004Sha === Q004_LOCK_SHA256 ? lockSubset(q004Lock, active.lock as unknown as LockDoc) : { ok: false as const, reason: `the Q-004 lock is not readable from git ${Q004_LOCK_COMMIT} or its sha256 differs` };
  const verified = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache/agentsmith-tools/image"));
  log(`active tools image: ${verified.ok ? `verified, lock ${verified.lockSha256.slice(0, 12)}…` : `not verified (${verified.reason})`}; Q-004 lock ${Q004_LOCK_SHA256.slice(0, 12)}… ${sub.ok ? `is a byte-identical subset (the active lock adds ${sub.extra.join(", ") || "nothing"})` : `NOT usable: ${sub.reason}`}`);

  if (dry) {
    for (const c of cases) { const s = sourceOf(c); log(`${caseDir(c.order)} ${c.id}: ${"refused" in s ? `would refuse (${s.refused})` : `source ok (${s.path}), label ${s.label ? `${s.label.functions.join("/") || "-"} lines ${s.label.lines.join(",") || "-"}` : "none"}`}`); }
    return;
  }
  if (!verified.ok || !sub.ok || !q004Lock) { console.error("[ch1-inputs] refused: the Q-004 lock's tools cannot be reproduced here; nothing is written"); process.exit(2); }
  const image = restrictImage(verified, q004Lock);
  const lockRecord = { q004_lock_sha256: Q004_LOCK_SHA256, q004_lock_commit: Q004_LOCK_COMMIT, active_lock_sha256: verified.lockSha256, active_image_id: toolsImageId(verified),
    method: "the active image verified against its lock, restricted to the Q-004 lock's artifacts (each byte-identical in both locks)", solc: [...image.solc.keys()].sort(), removed: sub.extra };

  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const C = await import("../brain-cycle/cells.js"); const A = await import("../brain-cycle/apex.js");
  const { outcomeOf, ENGINE_CLASSES } = await import("../../apps/api/src/library/classes.js");
  const { parseSlitherJson } = await import("../../apps/api/src/engine/tools/slither.js");
  const { engineFingerprint, ENGINE_ROOTS } = await import("../calibration/cache.js");
  const slither = C.slitherRawRunner(image); const compile = imageCompiler(image.solc); const versions = [...image.solc.keys()];
  const fp = Object.fromEntries((["structural", "slither", "apex"] as const).map((e) => [e, engineFingerprint(REPO, e, ENGINE_ROOTS[e]).code_sha256]));
  const q004Code = Object.fromEntries((["structural", "slither", "apex"] as const).map((e) => [e, readJson<{ code_sha256: string }>(join(REPO, `eval/brief/Q-004/baseline-${e}.json`)).code_sha256]));
  /** an engine that cannot start here is the environment's failure, not a re-run mismatch: abort with nothing written */
  const ENV_FAIL = new Set(["tool_unavailable", "tool_unverified", "version_mismatch"]);

  const writes: Array<[string, string]> = []; const removes: string[] = []; const manifest: Array<Record<string, unknown>> = [];
  for (const c of cases) {
    const dir = join(out, caseDir(c.order));
    const base = { schema: "agentsmith-ch1-build/2", case: c.id, order: c.order, engine: c.engine, set: c.set, version: c.version, class: c.class, truth: c.truth, q004_outcome: c.outcome,
      lock: lockRecord, engine_code: { now: fp[c.engine], q004: q004Code[c.engine] } };
    const refuse = (reason: string, extra: Record<string, unknown> = {}) => {
      const b = `${JSON.stringify({ ...base, refused: reason, ...extra }, null, 1)}\n`; writes.push([join(dir, "build.json"), b]); removes.push(join(dir, "Target.sol"), join(dir, "finding.json"));
      manifest.push({ order: c.order, case: c.id, refused: reason, files: { "build.json": sha256(b) } }); log(`${caseDir(c.order)} REFUSED: ${reason}`);
    };
    const s = sourceOf(c); if ("refused" in s) { refuse(s.refused); continue; }
    if (s.labelClass !== c.class) { refuse(`label class ${s.labelClass} differs from cases.json ${String(c.class)}`); continue; }
    let rerun: string | null = null; let cands: Candidate[] = []; let detail = "";
    if (c.engine === "structural") {
      const r = C.structuralRaw(s.path, s.text); if (!r.ok) { refuse("Structural crashed on re-run"); continue; }
      rerun = outcomeOf("structural", s.labelClass, c.version, r.classes); cands = structuralCandidates(r.raw, ENGINE_CLASSES.structural[s.labelClass as keyof typeof ENGINE_CLASSES.structural] ?? []); detail = `raised ${r.classes.join(", ") || "nothing"}`;
    } else if (c.engine === "slither") {
      const r = await slither([{ path: s.path, content: Buffer.from(s.text, "utf8") }]);
      if (!r.ok && ENV_FAIL.has(r.code)) { console.error(`[ch1-inputs] aborted: Slither cannot start here (${r.code}); nothing is written`); process.exit(3); }
      if (!r.ok) { refuse(`Slither did not run: ${r.code}`); continue; }
      const bad = r.compilations.filter((x) => x.outcome !== "compiled"); if (bad.length) { refuse(`Slither abstained: ${bad.map((x) => x.outcome).join(", ")}`); continue; }
      const p = parseSlitherJson(r.rawOutput); if (!("detections" in p)) { refuse("Slither output did not parse"); continue; }
      const mapped = [...new Set(r.detections.map((d) => d.bugClass).filter((x): x is string => !!x))].sort();
      rerun = outcomeOf("slither", s.labelClass, c.version, mapped); cands = slitherCandidates(p.detections as SlitherDet[], ENGINE_CLASSES.slither[s.labelClass as keyof typeof ENGINE_CLASSES.slither] ?? []); detail = `${r.detections.length} detections; solc ${r.compilations.map((x) => x.solc).join(",")}`;
    } else {
      const r = A.apexRaw(s.path, s.text); if (r.state === "failed") { refuse(`APEX failed on re-run: ${r.code}`); continue; }
      rerun = r.state === "ran" ? (r.summary.violations.length ? "fired" : "quiet") : null; cands = apexCandidates(r.summary.violations); detail = A.apexDetail(r.summary);
    }
    if (rerun !== c.outcome) { refuse(`re-run outcome ${String(rerun)} differs from the Q-004 cell ${c.outcome}`, { rerun_outcome: rerun, rerun_detail: detail }); continue; }
    const { chosen, overlap } = chooseFinding(cands, s.label); if (!chosen) { refuse("re-run matched but no candidate finding", { rerun_outcome: rerun }); continue; }
    const blind = await blindFile(s.text, cfg, compile, versions, c.set === "real" ? { scope: "none", dev: { labelClass: canonicalClass(s.labelClass), twinOriginal: s.twin! } } : { scope: "full" });
    const { unmapped, ...finding } = shownFinding(c.engine, chosen, s.path, blind.rename.map, blind.line_map);
    const files: Record<string, string> = { "Target.sol": blind.text, "finding.json": `${JSON.stringify(finding, null, 1)}\n` };
    const build = { ...base, refused: null, rerun_outcome: rerun, rerun_detail: detail, source_sha256: sha256(s.text), engine_path: s.path, candidates: cands.length,
      finding_original: chosen, label: s.label, overlap, truth_stratum: overlap ? "clean" : "uncertain", truth_stratum_reason: s.label ? (overlap ? "the finding overlaps the labelled function or lines" : "the finding does not overlap the labelled function or lines") : "no location label",
      leak: { flagged: blind.leak.flagged, rule: c.set === "real" ? "dev pair: label class or twin difference" : "every non-allowed hit", tokens: blind.leak.tokens_hit, hits: blind.leak.hits, before_rename: { flagged: blind.leak_before.flagged, tokens: blind.leak_before.tokens_hit } },
      finding_message_tokens: tokenHits(finding.message, cfg.tokens), rename: blind.rename, rename_scope: c.set === "real" ? "none" : "full",
      line_map: blind.line_map, original: originalShape(s.text), finding_line_refs_unmapped: unmapped ?? 0,
      given: ["Target.sol", "finding.json"], target_sha256: sha256(files["Target.sol"]!), finding_sha256: sha256(files["finding.json"]!) };
    files["build.json"] = `${JSON.stringify(build, null, 1)}\n`;
    for (const [f, t] of Object.entries(files)) writes.push([join(dir, f), t]);
    manifest.push({ order: c.order, case: c.id, refused: null, truth_stratum: build.truth_stratum, leak_flagged: blind.leak.flagged, leak_hit: blind.leak_before.hits.some((h) => !h.allowed), renamed: blind.rename.status === "renamed", files: Object.fromEntries(Object.entries(files).map(([f, t]) => [f, sha256(t)])) });
    log(`${caseDir(c.order)} ${c.engine} ${c.truth} ${build.truth_stratum}${blind.leak.flagged ? " leak" : ""}${blind.rename.status === "renamed" ? " renamed" : ""}: ${chosen.contract ?? "-"}.${chosen.function ?? "-"} lines ${chosen.lines.join(",") || "-"}`);
  }
  for (const p of removes) if (existsSync(p)) rmSync(p);
  for (const [p, t] of writes) { mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, t); }
  const prior = existsSync(join(out, "manifest.json")) && only ? readJson<{ cases: Array<{ order: number }> }>(join(out, "manifest.json")).cases.filter((m) => !only.has(m.order)) : [];
  const all = [...prior, ...manifest].sort((a, b) => (a.order as number) - (b.order as number)) as Array<Record<string, unknown>>;
  writeFileSync(join(out, "manifest.json"), `${JSON.stringify({ schema: "agentsmith-ch1-inputs/2", builder: { path: relative(REPO, SELF), sha256: sha256(readFileSync(SELF)) }, core_sha256: sha256(readFileSync(join(REPO, "scripts/rp/trial-core.ts"))),
    leak_tokens_sha256: sha256(readFileSync(join(REPO, "scripts/rp/leak-tokens.json"))), cases_sha256: sha256(readFileSync(join(REPO, "eval/brief/CH-1/cases.json"))),
    lock: lockRecord, engine_code: { now: fp, q004: q004Code },
    counts: { cases: all.length, refused: all.filter((m) => m.refused).length, clean: all.filter((m) => m.truth_stratum === "clean").length, uncertain: all.filter((m) => m.truth_stratum === "uncertain").length,
      leak_hit: all.filter((m) => m.leak_hit).length, renamed: all.filter((m) => m.renamed).length, leak_flagged: all.filter((m) => m.leak_flagged).length },
    cases: all }, null, 1)}\n`);
  log(`done: ${manifest.length} cases, ${manifest.filter((m) => m.refused).length} refused`);
}

// ------------------------------------------------------------------------------------------------ the Q-004 lock as a subset (C3)
type LockArtifact = { name: string; version: string; [k: string]: unknown };
export type LockDoc = { artifacts: LockArtifact[]; python_packages: unknown; image_root?: unknown; [k: string]: unknown };
/** every artifact and the Python packages of `q004` are byte-identical in `active`; the active lock may only add solc versions */
export function lockSubset(q004: LockDoc, active: LockDoc): { ok: true; extra: string[] } | { ok: false; reason: string } {
  const key = (a: LockArtifact) => `${a.name}@${a.version}`; const act = new Map(active.artifacts.map((a) => [key(a), a]));
  for (const a of q004.artifacts) { const b = act.get(key(a)); if (!b) return { ok: false, reason: `${key(a)} is not in the active lock` }; if (!sameJson(a, b)) return { ok: false, reason: `${key(a)} differs between the locks` }; }
  if (!sameJson(q004.python_packages, active.python_packages)) return { ok: false, reason: "the Python packages differ" };
  if (!sameJson(q004.image_root, active.image_root)) return { ok: false, reason: "the image root differs" };
  const old = new Set(q004.artifacts.map(key)); const extra = active.artifacts.filter((a) => !old.has(key(a)));
  const notSolc = extra.filter((a) => a.name !== "solc"); if (notSolc.length) return { ok: false, reason: `the active lock adds non-solc artifacts: ${notSolc.map(key).join(", ")}` };
  return { ok: true, extra: extra.map(key).sort() };
}
/** the verified image with only the Q-004 lock's solc versions (Slither's per-file selection then picks as it did in Q-004) */
export function restrictImage<T extends { solc: Map<string, string>; manifest: Array<{ name: string; version: string }> }>(image: T, q004: LockDoc): T {
  const keep = new Set(q004.artifacts.map((a) => `${a.name}@${a.version}`));
  return { ...image, solc: new Map([...image.solc].filter(([v]) => keep.has(`solc@${v}`))), manifest: image.manifest.filter((m) => m.name !== "solc" || keep.has(`solc@${m.version}`)) };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) main().catch((e: unknown) => { console.error(`[ch1-inputs] failed: ${(e as Error)?.message ?? String(e)}`); process.exit(1); });
