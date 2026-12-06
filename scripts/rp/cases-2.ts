/**
 * Case lists for CH-1 (claude-challenger) and HU-1 (claude-hunter), TSK-DECISIONS #18. Reads committed development files only:
 * eval/brief/Q-004/baseline-*.json (the Phase 1 cells), eval/brief/P2-misses/misses.json (the 27 real-pair misses),
 * library/records/entries.json, eval/brief/Q-017/dev-pairs.json and eval/brief/N-13/controls.json (mutation classes). No sealed path, no code file, no engine run. Deterministic:
 * every choice is a sha256 rank.
 *
 *   npx tsx scripts/rp/cases-2.ts            writes eval/brief/CH-1/cases.json and eval/brief/HU-1/cases.json
 *   npx tsx scripts/rp/cases-2.ts --check    exits 1 if either committed file differs from a fresh build
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const read = <T>(p: string) => JSON.parse(readFileSync(join(REPO, p), "utf8")) as T;
const byRank = (salt: string) => <T extends { id: string }>(a: T, b: T) => (sha(salt + a.id) < sha(salt + b.id) ? -1 : 1);
type Cell = { set: string; entry: string; version: string; state: string; outcome: string | null };

export const CH_SALT = "agentsmith-ch1:"; export const HU_SALT = "agentsmith-hu1:";
/** CH-1: engines whose cells are findings (a class claim). Weirdness flags are anomaly signals, Foundry verdicts are runs: not findings. */
export const FINDING_ENGINES = { structural: "detected", slither: "detected", apex: "fired" } as const;
export const FA_OUTCOME = { structural: "false-alarm", slither: "false-alarm", apex: "fired" } as const;
export const SLITHER_FA_SAMPLE = 20;
export const BLIND_SPOTS = ["arithmetic", "time-manipulation", "denial-of-service", "front-running"];

export function build(): { ch: unknown; hu: unknown } {
  const inputs: Record<string, string> = {};
  const src = (p: string) => { inputs[p] = sha(readFileSync(join(REPO, p), "utf8")); return read<unknown>(p); };
  const entries = new Map((src("library/records/entries.json") as { entries: Array<{ id: string; source: string; class: string }> }).entries.map((e) => [e.id, e]));
  const dev = new Map((src("eval/brief/Q-017/dev-pairs.json") as { pairs: Array<{ id: string; class: string; location: { contract: string; function: string } }> }).pairs.map((p) => [p.id, p]));
  // revision 2: a mutation control's class comes from N-13 controls.json (revision 1 left it null; the C1 truth stratum needs the label class)
  const controls = new Map((src("eval/brief/N-13/controls.json") as { controls: Array<{ id: string; class: string }> }).controls.map((c) => [c.id, c]));
  const classOf = (set: string, entry: string) => (set === "real" ? dev.get(entry)?.class : set === "library" ? entries.get(entry)?.class : set === "mutation" ? controls.get(entry)?.class : null) ?? null;

  // ---- CH-1: false alarms (a finding on a version with no bug) and real findings (a finding on the labelled vulnerable version)
  const fa: Array<Record<string, unknown> & { id: string; engine: string }> = []; const real: typeof fa = [];
  for (const engine of Object.keys(FINDING_ENGINES) as Array<keyof typeof FINDING_ENGINES>) {
    const cells = (src(`eval/brief/Q-004/baseline-${engine}.json`) as { cells: Cell[] }).cells;
    for (const c of cells) {
      const row = { id: `${engine}|${c.set}|${c.entry}|${c.version}`, engine, set: c.set, entry: c.entry, version: c.version, class: classOf(c.set, c.entry), outcome: c.outcome };
      if (c.version === "fixed" && c.outcome === FA_OUTCOME[engine]) fa.push({ ...row, truth: "false-alarm" });
      if (c.version === "vulnerable" && c.outcome === FINDING_ENGINES[engine]) real.push({ ...row, truth: "real" });
    }
  }
  const faPool = { all: fa.length, by_engine: Object.fromEntries(Object.keys(FINDING_ENGINES).map((e) => [e, fa.filter((x) => x.engine === e).length])) };
  const realPool = { all: real.length, by_engine: Object.fromEntries(Object.keys(FINDING_ENGINES).map((e) => [e, real.filter((x) => x.engine === e).length])) };
  const rank = byRank(CH_SALT);
  const faChosen = Object.keys(FINDING_ENGINES).flatMap((e) => { const xs = fa.filter((x) => x.engine === e).sort(rank); return e === "slither" ? xs.slice(0, SLITHER_FA_SAMPLE) : xs; });
  // matched real findings: the same number per engine; the real-set (dev pair) detections first, then by rank
  const realChosen = Object.keys(FINDING_ENGINES).flatMap((e) => {
    const n = faChosen.filter((x) => x.engine === e).length; const xs = real.filter((x) => x.engine === e);
    return [...xs.filter((x) => x.set === "real").sort(rank), ...xs.filter((x) => x.set !== "real").sort(rank)].slice(0, n);
  });
  const ch = [...faChosen, ...realChosen].sort(rank).map((x, i) => ({ ...x, order: i + 1 }));

  // ---- HU-1: the 27 misses (17 no-capability first), then the Library blind spots no engine detected
  const misses = (src("eval/brief/P2-misses/misses.json") as { misses: Array<{ id: string; class: string; reason: string; function: string }> }).misses;
  const libCells = new Map<string, Record<string, string | null>>();
  for (const engine of ["structural", "slither", "apex", "foundry"]) for (const c of (src(`eval/brief/Q-004/baseline-${engine}.json`) as { cells: Cell[] }).cells)
    if (c.set === "library" && c.version === "vulnerable") libCells.set(c.entry, { ...(libCells.get(c.entry) ?? {}), [engine]: c.outcome });
  const hit = (o: Record<string, string | null> | undefined) => !!o && (o.structural === "detected" || o.slither === "detected" || o.apex === "fired" || o.foundry === "supports");
  const hr = byRank(HU_SALT);
  const g1 = misses.filter((m) => m.reason === "no_capability").map((m) => ({ id: m.id, group: "1 no-capability miss", set: "real", class: m.class, label_function: m.function, runs: ["vulnerable", "fixed"] })).sort(hr);
  const g2 = misses.filter((m) => m.reason !== "no_capability").map((m) => ({ id: m.id, group: "2 other miss", set: "real", class: m.class, miss_reason: m.reason, label_function: m.function, runs: ["vulnerable", "fixed"] })).sort(hr);
  const g3 = [...entries.values()].filter((e) => (e.source === "smartbugs-curated" || e.source === "synthetic") && BLIND_SPOTS.includes(e.class) && !hit(libCells.get(e.id)))
    .map((e) => ({ id: e.id, group: "3 library blind spot", set: "library", class: e.class, label_lines: "the file's <yes> <report> annotations (read by Sentinel only)", runs: ["vulnerable"] })).sort(hr);
  const hu = [...g1, ...g2, ...g3].map((x, i) => ({ ...x, order: i + 1 }));

  const common = { inputs: Object.fromEntries(Object.entries(inputs).sort()), data_kind: "development and practice only; no sealed path" };
  return {
    ch: { schema: "agentsmith-ch1-cases/1", ...common, rule: `false alarms: every fixed-version finding of Structural, Slither and APEX in Q-004 (Slither: the first ${SLITHER_FA_SAMPLE} by sha256("${CH_SALT}" + id)); real findings: the same number per engine from the labelled vulnerable-version findings, dev-pair detections first, then by the same rank. Weirdness flags and Foundry runs are not findings.`,
      pools: { false_alarm: faPool, real: realPool }, count: ch.length, by_truth: { "false-alarm": faChosen.length, real: realChosen.length }, cases: ch },
    hu: { schema: "agentsmith-hu1-cases/1", ...common, rule: `group 1: the 17 no-capability misses; group 2: the other 10 misses; group 3: SmartBugs/synthetic entries of ${BLIND_SPOTS.join(", ")} that no engine detected in Q-004. Within a group, ascending sha256("${HU_SALT}" + id).`,
      count: hu.length, by_group: { "1 no-capability miss": g1.length, "2 other miss": g2.length, "3 library blind spot": g3.length }, runs: hu.reduce((n, x) => n + x.runs.length, 0), cases: hu },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { ch, hu } = build(); const out: Array<[string, string]> = [["eval/brief/CH-1/cases.json", `${JSON.stringify(ch, null, 1)}\n`], ["eval/brief/HU-1/cases.json", `${JSON.stringify(hu, null, 1)}\n`]];
  if (process.argv.includes("--check")) { let bad = 0; for (const [p, t] of out) { let cur = ""; try { cur = readFileSync(join(REPO, p), "utf8"); } catch { /* missing */ } if (cur !== t) { bad++; console.error(`${p} differs from a fresh build`); } } process.exit(bad ? 1 : 0); }
  for (const [p, t] of out) { mkdirSync(join(REPO, p, ".."), { recursive: true }); writeFileSync(join(REPO, p), t); console.log(`${p} sha256 ${sha(t)}`); }
}
