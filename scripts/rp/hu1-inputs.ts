/**
 * HU-1 input builder (eval/brief/HU-1/prereg.md, DRAFT revision 3; Grok b06 #14 U3, U4; the revision 3 review). For each case of
 * cases.json and each of its runs (vulnerable; and fixed for a dev pair) it:
 *   1. reads the version's source from the development stores and checks its sha256 (dev-pairs.json; library entries.json);
 *   2. removes comments and drops comment-only lines, keeping a Target-to-original line map (revision 3), takes the pragma line, scans
 *      identifiers and string literals with scripts/rp/leak-tokens.json (a dev pair's hits count through the token-to-class map or a twin
 *      difference), and on a self-contained SmartBugs or synthetic file renames every identifier with a hit, checking that the renamed
 *      file compiles with the same pinned solc (never a dev pair);
 *   3. writes eval/brief/HU-1/inputs/<NNN>/<version>/{Target.sol, pragma.txt} (what the hunter is given) and build.json (never given;
 *      it holds the line map and the rename map);
 *   4. writes eval/brief/HU-1/labels.json, which only Sentinel reads: the label class; the labelled function(s) and their qualified
 *      "Contract.function" names; for a SmartBugs entry the lines its original file marks with `<yes> <report>` together with the N-11
 *      vulnerabilities.json lines; for a synthetic entry the lines that differ from its fixed twin; and the function and contract spans
 *      parsed from each ORIGINAL file (U3);
 *   5. writes inputs/manifest.json with the sha256 of every file.
 * No engine runs. The solc used for the rename check comes from the active tools image, verified against the active lock.
 *
 *   npx tsx scripts/rp/hu1-inputs.ts [--out eval/brief/HU-1] [--dry]
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { blindFile, caseDir, imageCompiler } from "./ch1-inputs.js";
import { pragmaRange } from "./rp1-guard.js";
import { changedLines, type ContractSpan, contractSpans, functionsAt, type LeakTokens, lineCount, markedLines, qualifiedAt, sha256, type Span, spansOf, splitNames } from "./trial-core.js";

const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const SELF = fileURLToPath(import.meta.url);
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const readJson = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

export interface HuCase { id: string; group: string; set: "real" | "library"; class: string; label_function?: string; runs: Array<"vulnerable" | "fixed">; order: number }
export interface HuLabel { id: string; order: number; group: string; kind: "dev-pair" | "smartbugs" | "synthetic"; class: string; functions: string[]; qualified: string[]; marked_lines: number[]; annotation_lines?: number[]; n11_lines: number[] | null; marked_agrees_n11: boolean | null; spans: Record<string, Span[]>; contract_spans: Record<string, ContractSpan[]>; lines: Record<string, number> }

/** the pragma line the hunter is given ("pragma solidity <range>;"), or "none" */
export const pragmaLine = (original: string): string => { const r = pragmaRange(original); return r ? `pragma solidity ${r};` : "none"; };

/** the label of one case (pure): dev pair = its functions; SmartBugs = the `<yes> <report>` lines and their functions; synthetic = the twin diff */
export function huLabel(c: HuCase, texts: Record<string, string>, ctx: { n11Lines?: number[] | null; syntheticFixed?: string | null; devContract?: string | undefined }): HuLabel {
  const spans = Object.fromEntries(Object.entries(texts).map(([v, t]) => [v, spansOf(t)])); const lines = Object.fromEntries(Object.entries(texts).map(([v, t]) => [v, lineCount(t)]));
  const contract_spans = Object.fromEntries(Object.entries(texts).map(([v, t]) => [v, contractSpans(t)]));
  const base = { id: c.id, order: c.order, group: c.group, class: c.class, spans, contract_spans, lines };
  if (c.set === "real") { const f = splitNames(c.label_function); return { ...base, kind: "dev-pair", functions: f, qualified: splitNames(ctx.devContract).flatMap((k) => f.map((x) => `${k}.${x}`)).sort(), marked_lines: [], n11_lines: null, marked_agrees_n11: null }; }
  const vul = texts.vulnerable!;
  if (ctx.syntheticFixed != null) { const d = changedLines(vul, ctx.syntheticFixed); return { ...base, kind: "synthetic", functions: functionsAt(spans.vulnerable!, d.a), qualified: qualifiedAt(vul, d.a), marked_lines: d.a, n11_lines: null, marked_agrees_n11: null }; }
  // the dataset's two forms of the same label: the `<yes> <report>` annotation (one line) and vulnerabilities.json (N-11; sometimes a
  // multi-line range starting at the annotated line). The label is their union; the agreement is recorded.
  const annotated = markedLines(vul); const n11 = ctx.n11Lines ?? null; const marked = [...new Set([...annotated, ...(n11 ?? [])])].sort((a, b) => a - b);
  return { ...base, kind: "smartbugs", functions: functionsAt(spans.vulnerable!, marked), qualified: qualifiedAt(vul, marked), marked_lines: marked, annotation_lines: annotated, n11_lines: n11, marked_agrees_n11: n11 ? JSON.stringify(n11) === JSON.stringify(annotated) : null };
}

async function main(): Promise<void> {
  const dry = process.argv.includes("--dry"); const outRoot = arg("--out") ?? join(REPO, "eval/brief/HU-1"); const out = join(outRoot, "inputs");
  const log = (s: string) => console.log(`[hu1-inputs] ${s}`);
  const cases = readJson<{ cases: HuCase[] }>(join(REPO, "eval/brief/HU-1/cases.json")).cases;
  const cfg = readJson<LeakTokens>(join(REPO, "scripts/rp/leak-tokens.json"));
  const libStore = process.env.AGENTSMITH_LIBRARY_DIR?.trim() || join(homedir(), ".cache/agentsmith-library"); const pairStore = join(homedir(), ".cache/agentsmith-pairs");
  type LibE = { id: string; source: string; class: string; parts: Record<string, { status: string; where: string | null; sha256?: string | null }> };
  const lib = new Map(readJson<{ entries: LibE[] }>(join(REPO, "library/records/entries.json")).entries.map((e) => [e.id, e]));
  const dev = new Map(readJson<{ pairs: Array<{ id: string; class: string; location: { contract: string; function: string }; vulnerable_sha256: string; fixed_sha256: string }> }>(join(REPO, "eval/brief/Q-017/dev-pairs.json")).pairs.map((p) => [p.id, p]));
  const devEntries = new Map(readJson<{ entries: Array<{ id: string; parts: Record<string, { where: string }> }> }>(join(REPO, "eval/brief/P1-dev-pairs/entries.json")).entries.map((e) => [e.id, e]));
  const n11 = readJson<{ labels: Record<string, { lines: number[] }> }>(join(REPO, "eval/brief/N-11/labels.json")).labels;
  const read = (p: string) => (existsSync(p) ? readFileSync(p, "utf8") : null);

  /** the original texts of a case's runs, or a refusal */
  const sources = (c: HuCase): { texts: Record<string, string>; synFixed: string | null } | { refused: string } => {
    const texts: Record<string, string> = {};
    if (c.set === "real") {
      const p = dev.get(c.id); const e = devEntries.get(c.id); if (!p || !e) return { refused: "dev pair not in dev-pairs.json / P1 entries" };
      if (splitNames(p.location.function).join(",") !== splitNames(c.label_function).join(",")) return { refused: "label function differs between cases.json and dev-pairs.json" };
      for (const v of c.runs) { const t = read(join(pairStore, e.parts[`${v}_code`]!.where)); if (t === null) return { refused: `${v} source missing` }; if (sha256(t) !== (v === "vulnerable" ? p.vulnerable_sha256 : p.fixed_sha256)) return { refused: `${v} sha256 differs from dev-pairs.json` }; texts[v] = t; }
      return { texts, synFixed: null };
    }
    const e = lib.get(c.id); if (!e) return { refused: "entry not in entries.json" };
    for (const v of c.runs) { const part = e.parts[`${v}_code`]; const t = part?.where ? read(join(libStore, part.where)) : null; if (t === null) return { refused: `${v} source missing` }; if (part?.sha256 && sha256(t) !== part.sha256) return { refused: `${v} sha256 differs from entries.json` }; texts[v] = t; }
    const fx = e.source === "synthetic" && e.parts.fixed_code?.where ? read(join(libStore, e.parts.fixed_code.where)) : null;
    return { texts, synFixed: fx };
  };

  if (dry) { for (const c of cases) { const s = sources(c); log(`${caseDir(c.order)} ${c.id}: ${"refused" in s ? `would refuse (${s.refused})` : `sources ok (${Object.keys(s.texts).join(", ")})`}`); } return; }

  const { verifyToolsImage } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const { canonicalClass } = await import("../../apps/api/src/library/classes.js");
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache/agentsmith-tools/image"));
  log(`tools image for the rename compile check: ${image.ok ? `verified, lock ${image.lockSha256.slice(0, 12)}…` : `not verified (${image.reason}); no rename is applied`}`);
  const compile = image.ok ? imageCompiler(image.solc) : null; const versions = image.ok ? [...image.solc.keys()] : [];

  const writes: Array<[string, string]> = []; const manifest: Array<Record<string, unknown>> = []; const labels: HuLabel[] = [];
  for (const c of cases) {
    const s = sources(c);
    if ("refused" in s) { manifest.push({ order: c.order, case: c.id, refused: s.refused, runs: {} }); log(`${caseDir(c.order)} REFUSED: ${s.refused}`); continue; }
    labels.push(huLabel(c, s.texts, { n11Lines: n11[c.id]?.lines ?? null, syntheticFixed: s.synFixed, devContract: dev.get(c.id)?.location.contract }));
    const runs: Record<string, unknown> = {};
    for (const v of c.runs) {
      const dir = join(out, caseDir(c.order), v); const original = s.texts[v]!;
      const twin = s.texts[v === "vulnerable" ? "fixed" : "vulnerable"];
      if (c.set === "real" && twin === undefined) throw new Error(`${caseDir(c.order)}: a dev pair without both twins`);
      const blind = await blindFile(original, cfg, compile, versions, c.set === "real" ? { scope: "none", dev: { labelClass: canonicalClass(c.class), twinOriginal: twin! } } : { scope: "full" });
      const files: Record<string, string> = { "Target.sol": blind.text, "pragma.txt": `${pragmaLine(original)}\n` };
      const build = { schema: "agentsmith-hu1-build/2", case: c.id, order: c.order, group: c.group, version: v, source_sha256: sha256(original), given: ["Target.sol", "pragma.txt"],
        leak: { flagged: blind.leak.flagged, rule: c.set === "real" ? "dev pair: label class or twin difference" : "every non-allowed hit", tokens: blind.leak.tokens_hit, hits: blind.leak.hits, before_rename: { flagged: blind.leak_before.flagged, tokens: blind.leak_before.tokens_hit } },
        rename: blind.rename, rename_scope: c.set === "real" ? "none" : "full", line_map: blind.line_map,
        tools_lock_sha256: image.ok ? image.lockSha256 : null, target_sha256: sha256(blind.text) };
      files["build.json"] = `${JSON.stringify(build, null, 1)}\n`;
      for (const [f, t] of Object.entries(files)) writes.push([join(dir, f), t]);
      runs[v] = { leak_flagged: blind.leak.flagged, leak_hit: blind.leak_before.hits.some((h) => !h.allowed), rename: blind.rename.status, files: Object.fromEntries(Object.entries(files).map(([f, t]) => [f, sha256(t)])) };
      log(`${caseDir(c.order)}/${v} ${c.class}${blind.leak.flagged ? ` leak (${blind.leak.tokens_hit.join(",")})` : ""}${blind.rename.status === "renamed" ? " renamed" : blind.rename.status !== "none" ? ` rename ${blind.rename.status}` : ""}`);
    }
    manifest.push({ order: c.order, case: c.id, refused: null, runs });
  }
  rmSync(out, { recursive: true, force: true });
  for (const [p, t] of writes) { mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, t); }
  const labelsText = `${JSON.stringify({ schema: "agentsmith-hu1-labels/2", note: "read by Sentinel only; never given to the hunter", labels }, null, 1)}\n`;
  writeFileSync(join(outRoot, "labels.json"), labelsText);
  const runRows = manifest.flatMap((m) => Object.values(m.runs as Record<string, { leak_flagged: boolean; leak_hit: boolean; rename: string }>));
  writeFileSync(join(out, "manifest.json"), `${JSON.stringify({ schema: "agentsmith-hu1-inputs/2", builder: { path: relative(REPO, SELF), sha256: sha256(readFileSync(SELF)) }, core_sha256: sha256(readFileSync(join(REPO, "scripts/rp/trial-core.ts"))),
    leak_tokens_sha256: sha256(readFileSync(join(REPO, "scripts/rp/leak-tokens.json"))), cases_sha256: sha256(readFileSync(join(REPO, "eval/brief/HU-1/cases.json"))), labels_sha256: sha256(labelsText),
    tools_lock_sha256: image.ok ? image.lockSha256 : null,
    counts: { cases: manifest.length, refused: manifest.filter((m) => m.refused).length, runs: runRows.length, leak_hit_runs: runRows.filter((r) => r.leak_hit).length,
      renamed_runs: runRows.filter((r) => r.rename === "renamed").length, unsafe_runs: runRows.filter((r) => r.rename === "unsafe").length, leak_flagged_runs: runRows.filter((r) => r.leak_flagged).length,
      marked_disagrees_n11: labels.filter((l) => l.marked_agrees_n11 === false).map((l) => l.id) },
    cases: manifest }, null, 1)}\n`);
  log(`done: ${manifest.length} cases, ${runRows.length} runs, ${manifest.filter((m) => m.refused).length} refused`);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) main().catch((e: unknown) => { console.error(`[hu1-inputs] failed: ${(e as Error)?.message ?? String(e)}`); process.exit(1); });
