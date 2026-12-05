/**
 * Sentinel for SK-*-1 run 1 (Grok 0bd36050 #38 R1). Separate code: it does not import scripts/sk/run-1.ts or any of its grade code.
 * Pushed before the run. It is run after run-1.ts and only reads run-1/ and the inputs; it writes only run-1/sentinel.json.
 *
 * Checks, each written out with its result:
 *   inputs      every input in run-1/inputs.json re-hashes to the recorded sha256 (same roots as the run), and record.json's
 *               inputs_sha256 is the sha256 of inputs.json
 *   counts      fixtures = fixtures.json, controls = 132, SmartBugs = 143, dev-pair files = 2 x dev pairs, in inputs.json and in results.json
 *   outputs     each output's sha256 in record.json equals the file
 *   F, P(b), A, A-structural, no-regression
 *               recomputed from results.json rows with this file's own code and the frozen numbers (>= 5 marked, >= 50%, 6/128,
 *               >= 120 analysed, 3/132), and compared with grade.json. Any mismatch is a FAIL to investigate.
 *
 *   npx tsx scripts/sk/sentinel-1.ts SK-signature-1|SK-reentrancy-1 --controls <N-13 store> --library <library store> --pairs <pairs store>
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const SELF = fileURLToPath(import.meta.url);
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const FROZEN_NUMBERS = { min_marked: 5, min_share: 0.5, a_cap: 6 / 128, min_analysed: 120, controls: 132, smartbugs: 143, structural_cap: 3 / 132 } as const;

type Check = { check: string; result: "pass" | "fail"; detail: string };

function main(): void {
  const sk = process.argv[2]; if (sk !== "SK-signature-1" && sk !== "SK-reentrancy-1") { console.error("first argument is SK-signature-1 or SK-reentrancy-1"); process.exit(2); }
  const roots: Record<string, string | undefined> = { repo: REPO, controls: arg("--controls"), library: arg("--library"), pairs: arg("--pairs"), image: process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(process.env.HOME ?? "/root", ".cache/agentsmith-tools/image") };
  const out = join(REPO, "eval/brief", sk, "run-1");
  for (const f of ["inputs.json", "record.json", "results.json", "grade.json", "summary.txt"]) if (!existsSync(join(out, f))) { console.error(`missing run-1/${f}`); process.exit(2); }
  if (existsSync(join(out, "sentinel.json"))) { console.error("run-1/sentinel.json exists"); process.exit(2); }
  const raw = (f: string) => readFileSync(join(out, f), "utf8");
  const inputsTxt = raw("inputs.json"); const inputs = JSON.parse(inputsTxt) as { inputs: Record<string, { root: string; path: string; sha256: string }>; counts: Record<string, number> };
  const record = JSON.parse(raw("record.json")) as { inputs_sha256: string; outputs?: Record<string, string> };
  const results = JSON.parse(raw("results.json")) as { class: string; design_inputs: string[]; dev_pairs_of_class: string[]; F: Array<{ ok: boolean; expect: string; got: string; incumbent_kept: boolean | null }>; "P(a)": Array<{ marked: boolean; label: string; incumbent_kept: boolean | null }>; "P(b)": Array<{ id: string; version: string; marked: boolean; label: string; design_input: boolean; incumbent_kept: boolean | null }>; A: Array<{ state: string; flagged: boolean; extended_claimed?: boolean; incumbent_kept: boolean | null }> };
  const grade = JSON.parse(raw("grade.json")) as { overall: string; grade: Record<string, { verdict: string }> };
  const checks: Check[] = []; const add = (check: string, ok: boolean, detail: string) => checks.push({ check, result: ok ? "pass" : "fail", detail });

  // inputs
  let bad = 0; let n = 0;
  for (const [k, v] of Object.entries(inputs.inputs)) { n++; const root = roots[v.root]; let h = ""; try { h = root ? sha(readFileSync(join(root, v.path))) : ""; } catch { h = ""; } if (h !== v.sha256) { bad++; if (bad <= 5) checks.push({ check: "inputs", result: "fail", detail: `re-hash differs: ${k}` }); } }
  add("inputs", bad === 0 && sha(inputsTxt) === record.inputs_sha256, `${n - bad}/${n} inputs re-hash; inputs.json sha ${sha(inputsTxt) === record.inputs_sha256 ? "matches" : "differs from"} record.json`);

  // counts
  const fixtures = (JSON.parse(readFileSync(join(REPO, "eval/brief", sk, "fixtures.json"), "utf8")) as { fixtures: unknown[] }).fixtures.length;
  const devPairs = (JSON.parse(readFileSync(join(REPO, "eval/brief/Q-017/dev-pairs.json"), "utf8")) as { pairs: unknown[] }).pairs.length;
  const c = inputs.counts; const pbRows = results["P(b)"].length; const pbExpect = (c.dev_pair_files ?? -1) + 2 * (c.defihacklabs_with_fixed ?? 0);
  add("counts", c.fixtures === fixtures && results.F.length === fixtures && c.controls === FROZEN_NUMBERS.controls && results.A.length === FROZEN_NUMBERS.controls && c.smartbugs === FROZEN_NUMBERS.smartbugs && results["P(a)"].length === FROZEN_NUMBERS.smartbugs && c.dev_pair_files === 2 * devPairs && pbRows === pbExpect,
    `fixtures ${c.fixtures}/${results.F.length} (expect ${fixtures}); controls ${c.controls}/${results.A.length} (132); SmartBugs ${c.smartbugs}/${results["P(a)"].length} (143); dev-pair files ${c.dev_pair_files} (expect ${2 * devPairs}); P(b) rows ${pbRows} (expect ${pbExpect})`);

  // outputs
  const outs = record.outputs ?? {};
  const outOk = ["results.json", "grade.json", "summary.txt"].every((f) => outs[f] === sha(raw(f)));
  add("outputs", outOk, outOk ? "record.json output sha256 match the files" : "an output sha256 in record.json differs from its file");

  // recomputation
  const norm = (v: string | undefined) => (v ?? "").startsWith("pass") ? "pass" : v ?? "";
  const cmp = (item: string, mine: string, detail: string) => add(`recompute ${item}`, norm(grade.grade[item]?.verdict) === mine, `sentinel ${mine}; grade.json ${grade.grade[item]?.verdict ?? "missing"}; ${detail}`);
  const fOk = results.F.every((r) => r.got === r.expect);
  cmp("F", fOk ? "pass" : "fail", `${results.F.filter((r) => r.got === r.expect).length}/${results.F.length}`);
  const v = results["P(b)"].filter((r) => r.version === "vulnerable" && r.marked); const lab = v.filter((r) => r.label === results.class).length;
  cmp("P(b)", v.length < FROZEN_NUMBERS.min_marked ? "not measurable" : lab / v.length >= FROZEN_NUMBERS.min_share ? "pass" : "fail", `${lab}/${v.length} marked labelled`);
  const an = results.A.filter((r) => r.state === "ran"); const fl = an.filter((r) => r.flagged).length;
  cmp("A", an.length >= FROZEN_NUMBERS.min_analysed && fl / an.length <= FROZEN_NUMBERS.a_cap ? "pass" : "fail", `${fl}/${an.length}`);
  if (sk === "SK-reentrancy-1") {
    const ext = an.filter((r) => r.extended_claimed).length;
    cmp("A-structural", an.length > 0 && ext / an.length <= FROZEN_NUMBERS.structural_cap ? "pass" : "fail", `${ext}/${an.length}`);
    const lost = [...results.F, ...results["P(a)"], ...results["P(b)"], ...results.A].filter((r) => r.incumbent_kept === false).length;
    cmp("no-regression", lost ? "fail" : "pass", `${lost} files lose an incumbent finding`);
  } else cmp("no-regression", "n/a", "new engine");
  const mineOverall = ["F", "P(b)", "A", "A-structural", "no-regression"].some((k) => grade.grade[k]?.verdict === "fail") ? "FAIL" : "NOT PASSABLE (H not measurable)";
  add("overall", grade.overall === mineOverall, `sentinel ${mineOverall}; grade.json ${grade.overall}`);

  const body = { schema: "agentsmith-sk-sentinel/1", skeleton: sk, sentinel: { path: "scripts/sk/sentinel-1.ts", sha256: sha(readFileSync(SELF)) }, verdict: checks.some((x) => x.result === "fail") ? "FAIL (investigate)" : "PASS", checks };
  const txt = `${JSON.stringify(body, null, 1)}\n`;
  writeFileSync(join(out, "sentinel.json"), txt);
  console.log(`[sentinel] ${sk}: ${body.verdict}; ${checks.filter((x) => x.result === "pass").length}/${checks.length} checks pass; sentinel.json sha256 ${sha(txt)}`);
}

try { main(); } catch (e) { console.error(`[sentinel] failed: ${(e as Error)?.message ?? String(e)}`); process.exit(1); }
