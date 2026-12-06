/**
 * B11 candidate resolution for the one-command loop (scripts/loop/run-candidate.ts). A candidate id resolves to: where its
 * preregistration lives, which files are its frozen code, how its DEVELOPMENT cells are computed from committed records, and the
 * sealed grader command (only ever printed, never run here).
 *
 * Two sources, nothing new invented:
 *  - ADAPTERS: candidates with a dev-cell computation over committed development records (first: N-30, the Slither class-map candidate
 *    n30-class-map/1, re-scored from eval/loop/calibration/matrix-0002.json and the committed P1 dev pairs with scripts/calibration/n30.ts).
 *  - the loop ledger (eval/loop/ledger.json improvements, LX-*): the experiment folder's dev-run.json is the dev record, its prereg.json
 *    `grader` is the sealed command. No dev number is recomputed for these; the recorded dev-run is hashed and summarised.
 *
 * Every read goes through `readRepoFile`, which refuses the sealed paths (SEALED_PREFIXES), by name and by real path after
 * resolving symlinks, before opening anything.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join, normalize, relative } from "node:path";
import { clopperPearson } from "../../apps/api/src/engine-evaluation/stats.js";
import type { Improvement, Ledger } from "../../apps/api/src/brain/loop/loop.js";
import { CANDIDATE, INCUMBENT, measure, type Cell } from "../calibration/n30.js";

export const sha256 = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");

/**
 * Paths this loop never opens (held-out, sealed, blind and custody material). Matched on the repo-relative path, AND (readRepoFile,
 * existsRepo, repoRealPath) on the real path after every symlink is resolved, so a link into a sealed directory, or out of the repo,
 * is refused like the sealed path itself.
 */
export const SEALED_PREFIXES = ["eval/heldout", "eval/benchmark-b", "eval/adjudications", "eval/blind", "eval/dev-pool", "eval/usx-vs"] as const;
export function isSealedPath(rel: string): boolean {
  const p = normalize(rel).replace(/\\/g, "/").replace(/^\.\/+/, "");
  if (p.startsWith("..") || isAbsolute(p) || p.startsWith("/")) return true; // outside the repo: never
  return SEALED_PREFIXES.some((x) => p === x || p.startsWith(x));
}
/**
 * The real (symlink-free) absolute path of a repo file, after checking BOTH the given relative path and the real path relative to
 * realpathSync(root) against the sealed prefixes and the repo boundary. Throws on a refusal; ENOENT propagates for an absent file.
 */
export function repoRealPath(root: string, rel: string): string {
  if (isSealedPath(rel)) throw new Error(`[loop] refused: ${rel} is a sealed path; this loop never opens it`);
  const realRoot = realpathSync(root);
  const real = realpathSync(join(root, rel)); // follows every link, in every component
  const r = relative(realRoot, real);
  if (r === "" || r.startsWith("..") || isAbsolute(r)) throw new Error(`[loop] refused: ${rel} resolves outside the repo`);
  if (isSealedPath(r)) throw new Error(`[loop] refused: ${rel} resolves (through a symlink) to the sealed path ${r}; this loop never opens it`);
  return real;
}
export function readRepoFile(root: string, rel: string): Buffer {
  return readFileSync(repoRealPath(root, rel));
}
/** false when absent or sealed by name; THROWS when present but resolving (through a symlink) into a sealed path or out of the repo */
export const existsRepo = (root: string, rel: string): boolean => {
  if (isSealedPath(rel) || !existsSync(join(root, rel))) return false;
  repoRealPath(root, rel); return true;
};

/** "k/n" with its exact two-sided 95% Clopper-Pearson interval; n = 0 gives no interval. */
export interface Rate { k: number; n: number; rate: number | null; cp95: { lower: number; upper: number } | null }
export const rate = (k: number, n: number): Rate => ({ k, n, rate: n ? k / n : null, cp95: n ? clopperPearson(k, n) : null });

export interface DevCells { inputs: Record<string, string>; cells: Record<string, unknown> }
export interface ClaimDraft {
  label: "DEV"; maturity: "tested_on_development_data"; validated: false;
  claims: string[]; checks: Array<{ rule: string; source: string; result: "met" | "not_met" | "not_measurable"; detail: string }>; limits: string[];
}
export interface ResolvedCandidate {
  id: string; name: string; source: "adapter" | "ledger";
  /** repo-relative paths */ prereg_md: string | null; prereg_json: string | null; decision: string | null;
  /** the candidate's code and grader: the sealed gate requires every one pinned by prereg.json */ frozen: string[];
  sealed_command: string | null; improvement: Improvement | null;
  /** what the candidate addresses, for the memory proposal (ledger candidates use the improvement's `problem`) */ blind_spot?: string;
  dev(root: string): DevCells; claim(dev: DevCells): ClaimDraft;
}

// ---------------------------------------------------------------- N-30 adapter
type MatrixRow = { entry: string; class: string; vulnerable: Record<string, { result: string }>; fixed: Record<string, { result: string }>; has_fixed: boolean; unmapped_signal: string[] };
const N30_MATRIX = "eval/loop/calibration/matrix-0002.json";
const N30_REAL_CELLS = "eval/brief/P1-dev-pairs/cells.json";
const N30_REAL_ENTRIES = "eval/brief/P1-dev-pairs/entries.json";
/** Class-precision bound for a class map (eval/loop/README.md, Preregistration rules; Grok 0bd36050 #4). */
export const CLASS_PRECISION_BOUND = 0.5;

/**
 * Library set from the matrix (built from the library cells f1375320..., the same cells N-30 used): Slither's `timestamp` is
 * unmapped in the incumbent, so it shows in `unmapped_signal`; the candidate counts it for time-manipulation.
 */
export function n30LibraryFromMatrix(rows: readonly MatrixRow[]) {
  const ran = (r: MatrixRow) => !["not_analysed", "not_applicable"].includes(r.vulnerable.slither?.result ?? "not_analysed");
  const tm = rows.filter((r) => r.class === "time-manipulation" && ran(r));
  const incumbentHit = (r: MatrixRow) => r.vulnerable.slither?.result === "detected";
  const marked = rows.filter((r) => ran(r) && r.unmapped_signal.includes("timestamp"));
  const byClass: Record<string, number> = {}; for (const r of marked) byClass[r.class] = (byClass[r.class] ?? 0) + 1;
  const tmFixed = rows.filter((r) => r.class === "time-manipulation" && r.has_fixed && !["not_analysed", "not_applicable", "no_fixed_version"].includes(r.fixed.slither?.result ?? "no_fixed_version"));
  return {
    recall_incumbent: rate(tm.filter(incumbentHit).length, tm.length),
    recall_candidate: rate(tm.filter((r) => incumbentHit(r) || r.unmapped_signal.includes("timestamp")).length, tm.length),
    class_precision: rate(marked.filter((r) => r.class === "time-manipulation").length, marked.length),
    timestamp_by_class: Object.fromEntries(Object.entries(byClass).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))),
    time_manipulation_fixed_analysed: tmFixed.length,
    entries: tm.map((r) => r.entry),
  };
}

const n30: ResolvedCandidate = {
  id: "N-30", name: "n30-class-map/1 (Slither timestamp -> time-manipulation)", source: "adapter",
  prereg_md: "eval/brief/N-30/prereg.md", prereg_json: "eval/brief/N-30/prereg.json", decision: "eval/brief/N-30/decision.md",
  frozen: ["eval/brief/N-30/prereg.md", "scripts/calibration/n30.ts"],
  sealed_command: null, improvement: null,
  blind_spot: "Slither's `timestamp` detector maps to no class, so time-manipulation recall is 0 on the library",
  dev(root) {
    const m = readRepoFile(root, N30_MATRIX), c = readRepoFile(root, N30_REAL_CELLS), e = readRepoFile(root, N30_REAL_ENTRIES);
    const matrix = JSON.parse(m.toString("utf8")) as { inputs: { cells_sha256: string }; rows: MatrixRow[] };
    const cj = JSON.parse(c.toString("utf8")) as Cell[] | { cells: Cell[] };
    const realCells = Array.isArray(cj) ? cj : cj.cells;
    const realEntries = (JSON.parse(e.toString("utf8")) as { entries: Array<{ id: string; class: string }> }).entries;
    const real = Object.fromEntries([INCUMBENT, CANDIDATE].map((map) => { const x = measure(realCells, realEntries, map, "time-manipulation");
      return [map.name, { recall: rate(x.recall.detected, x.recall.n), fixed_false_alarms: rate(x.fixed.flagged, x.fixed.analysed) }]; }));
    return {
      inputs: { [N30_MATRIX]: sha256(m), [N30_REAL_CELLS]: sha256(c), [N30_REAL_ENTRIES]: sha256(e), "matrix.inputs.cells_sha256 (library cells)": matrix.inputs.cells_sha256 },
      cells: { data_kind: "dev", heldout: false, library: n30LibraryFromMatrix(matrix.rows), real_pairs: real,
        not_available: ["mutation cells (sha256 380bc66c..., not committed): the mutation fixed false-alarm rate is not recomputed here"] },
    };
  },
  claim(dev) {
    const lib = dev.cells.library as ReturnType<typeof n30LibraryFromMatrix>;
    const real = dev.cells.real_pairs as Record<string, { recall: Rate; fixed_false_alarms: Rate }>;
    const f = (r: Rate) => `${r.k}/${r.n}${r.n === 0 ? " (no cases)" : ""}${r.cp95 ? ` (95% CP ${r.cp95.lower.toFixed(3)}-${r.cp95.upper.toFixed(3)})` : ""}`;
    const prec = lib.class_precision;
    return {
      label: "DEV", maturity: "tested_on_development_data", validated: false,
      claims: [
        `time-manipulation recall on the library (SmartBugs-curated, burned: development only): incumbent ${f(lib.recall_incumbent)}, candidate ${f(lib.recall_candidate)}`,
        `class precision of the mapping: ${f(prec)} of library vulnerable files that \`timestamp\` marks are time-manipulation`,
        `real dev pairs, candidate: recall ${f(real[CANDIDATE.name]!.recall)}, fixed false alarms ${f(real[CANDIDATE.name]!.fixed_false_alarms)}`,
      ],
      checks: [
        { rule: `class precision >= ${CLASS_PRECISION_BOUND}`, source: "eval/loop/README.md (Preregistration rules)",
          result: prec.n === 0 ? "not_measurable" : prec.rate! >= CLASS_PRECISION_BOUND ? "met" : "not_met", detail: f(prec) },
        { rule: "a fixed control of the mapped class exists to measure false alarms", source: "eval/brief/N-30/result.md limit 1",
          result: lib.time_manipulation_fixed_analysed > 0 ? "met" : "not_measurable", detail: `${lib.time_manipulation_fixed_analysed} time-manipulation fixed versions analysed` },
      ],
      limits: ["development data only; never VALIDATED", "the library files were seen before (the brief's own run)", ...(dev.cells.not_available as string[])],
    };
  },
};
export const ADAPTERS: Readonly<Record<string, ResolvedCandidate>> = { "N-30": n30 };

// ---------------------------------------------------------------- ledger (LX-*) candidates
function fromLedger(root: string, id: string, ledger: Ledger): ResolvedCandidate | null {
  const imp = ledger.improvements.find((i) => i.id === id); if (!imp) return null;
  const dir = imp.prereg ? imp.prereg.path.replace(/\/[^/]+$/, "") : null;
  const preregJson = dir && existsRepo(root, `${dir}/prereg.json`) ? `${dir}/prereg.json` : null;
  const pj = preregJson ? (JSON.parse(readRepoFile(root, preregJson).toString("utf8")) as { grader?: string }) : null;
  const devRun = dir && existsRepo(root, `${dir}/dev-run.json`) ? `${dir}/dev-run.json` : null;
  const grader = pj?.grader?.match(/\S+\.ts\b/g)?.find((x) => !x.startsWith("<")) ?? null;
  return {
    id, name: imp.candidate, source: "ledger", prereg_md: imp.prereg?.path ?? null, prereg_json: preregJson,
    decision: dir && existsRepo(root, `${dir}/result.md`) ? `${dir}/result.md` : null,
    frozen: [...(imp.prereg ? [imp.prereg.path] : []), ...(grader ? [grader] : [])],
    sealed_command: pj?.grader ?? null, improvement: imp,
    dev(r) {
      if (!devRun) return { inputs: {}, cells: { data_kind: "dev", note: "no recorded dev-run.json for this experiment" } };
      const b = readRepoFile(r, devRun); const j = JSON.parse(b.toString("utf8")) as Record<string, unknown>;
      return { inputs: { [devRun]: sha256(b) }, cells: { data_kind: "dev", heldout: false, recorded: devRun, half: j.half ?? null, controls: j.controls ?? null, result: j.result ?? null } };
    },
    claim(dev) {
      return { label: "DEV", maturity: "tested_on_development_data", validated: false,
        claims: [`recorded development run of ${imp.candidate}: ${String(dev.cells.recorded ?? "none")}`], checks: [],
        limits: ["development data only; never VALIDATED", `the ledger's graded verdict (${imp.verdict ?? "none"}) is not re-derived here`] };
    },
  };
}

export function loadLedger(root: string): Ledger { return JSON.parse(readRepoFile(root, "eval/loop/ledger.json").toString("utf8")) as Ledger; }

export function resolveCandidate(root: string, id: string, adapters: Readonly<Record<string, ResolvedCandidate>> = ADAPTERS): ResolvedCandidate {
  const a = Object.prototype.hasOwnProperty.call(adapters, id) ? adapters[id] : undefined; if (a) return a;
  const l = fromLedger(root, id, loadLedger(root)); if (l) return l;
  const known = [...Object.keys(adapters), ...loadLedger(root).improvements.map((i) => i.id)];
  throw new Error(`[loop] unknown candidate ${id}; known: ${known.join(", ")}`);
}
