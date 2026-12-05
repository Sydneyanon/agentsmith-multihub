/**
 * SK-*-1 run 1: the one F / P / A / R run of a frozen candidate (eval/brief/SK-reentrancy-1, eval/brief/SK-signature-1).
 * PROPOSAL for Grok's review (thread 0bd36050 #34): NOT RUN until Grok passes this script.
 *
 * One run only. The script refuses to start when:
 *   - the output folder eval/brief/<SK>/run-1/ already exists (no rerun after a number is seen);
 *   - the working tree has any change (the run is tied to one commit);
 *   - any frozen file's sha256 differs from <SK>/FROZEN.json;
 *   - any input's sha256 differs from the committed record that names it (fixtures.json, N-13 controls.json, Q-017 dev-pairs.json).
 * Steps, in order:
 *   1. Writes run-1/inputs.json BEFORE any detector runs: the sha256 of every input file (fixtures, the 132 N-13 fixed controls, the
 *      N-13 control list, rates.json, the SmartBugs-curated vulnerable files of P(a), the P(b) files, the design-input files), the
 *      tools lock sha256 and image id, and the sha256 of every pinned solc binary. The candidate runs no solc; they are recorded
 *      because Grok asked for them. Then run-1/record.json: commit, this script's sha256, the detector files' sha256, start time.
 *   2. Runs the candidate on every input, in memory, offline. No engine other than the incumbent Structural (reentrancy only).
 *   3. Writes run-1/results.json (every per-file outcome), run-1/grade.json (each frozen pass-rule item with its numbers and
 *      verdict) and run-1/summary.txt. record.json gets the finish time and the sha256 of each output.
 * The metrics are the frozen ones (prereg.md, "Metrics" and "Pass rule"); the interpretation points the text leaves open are fixed
 * here, before the run, in INTERPRETATION below, and go into record.json.
 *
 *   npx tsx scripts/sk/run-1.ts SK-signature-1|SK-reentrancy-1 --controls <N-13 store> --library <library store> --pairs <pairs store>
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const SCRIPT = fileURLToPath(import.meta.url);
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const fileSha = (p: string) => sha(readFileSync(p));
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const fail = (m: string): never => { console.error(`[sk-run] refused: ${m}`); process.exit(2); };

export const INTERPRETATION = {
  F: "fires: at least one finding of the class whose contract and function equal the fixture's; silent: no finding of the class anywhere in the file",
  "P(a)": "SmartBugs-curated library entries, vulnerable version (the only version they have). Marked: the candidate raises the class anywhere in the file. Share: marked files whose Library class (canonicalClass) is the class. Reported only",
  "P(b)": "DeFiHackLabs library entries with a fixed version present (0 have source in this environment; the count is reported) and the 31 Q-017 development pairs. Unit: the VULNERABLE file of each entry or pair (the label belongs to it). Marked and share as P(a). Fixed files marked are reported beside it as a separate count, never pooled. Fewer than 5 marked: NOT MEASURABLE. The 4-5 design inputs are dev pairs: they stay in P(b) as frozen, and the share without them is reported beside it",
  A: "the 132 included N-13 fixed controls. Analysed: the candidate returned without throwing. Flagged: it raises the class anywhere in the file. Rate = flagged / analysed. Cap: 6/128 (APEX, any-flag) as a rate; at least 120 of 132 analysed",
  "A-structural (reentrancy only)": "claimed-class rate of the extended structural (incumbent findings + hook findings) on the same controls with the Library rule outcomeOf('structural', control class, 'fixed', raised classes) == 'false-alarm', beside the incumbent's own rate recomputed in this run; cap 3/132",
  R: "each design input's vulnerable version: fires at any of its labelled functions. Reported, never graded",
  H: "NOT MEASURABLE (frozen). Not computed in this run",
  "no-regression": "reentrancy: every incumbent finding is kept by the candidate (checked per file); signature: a new engine, nothing to lose",
};

type Src = { path: string; text: string };
type F = { class: string; contract: string | null; function: string | null };

async function main(): Promise<void> {
  const sk = process.argv[2]; if (sk !== "SK-signature-1" && sk !== "SK-reentrancy-1") fail("first argument is SK-signature-1 or SK-reentrancy-1");
  const cls = sk === "SK-signature-1" ? "signature-replay" : "reentrancy";
  const dir = join(REPO, "eval/brief", sk!); const out = join(dir, "run-1");
  const controls = arg("--controls"), library = arg("--library"), pairs = arg("--pairs");
  if (!controls || !library || !pairs) fail("--controls, --library and --pairs are required");
  if (existsSync(out)) fail(`${relative(REPO, out)} exists: one run only`);
  if (execFileSync("git", ["status", "--porcelain"], { cwd: REPO, encoding: "utf8" }).trim()) fail("working tree has changes");
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO, encoding: "utf8" }).trim();

  // ---- 1. inputs, checked and recorded before any detector runs
  const frozen = JSON.parse(readFileSync(join(dir, "FROZEN.json"), "utf8")) as { files: Record<string, string> };
  for (const [p, h] of Object.entries(frozen.files)) if (fileSha(join(REPO, p)) !== h) fail(`frozen file changed: ${p}`);
  const inputs: Record<string, string> = {};
  const read = (abs: string, key: string, expect?: string): string => { const b = readFileSync(abs); const h = sha(b); if (expect && h !== expect) fail(`sha256 mismatch: ${key}`); inputs[key] = h; return b.toString("utf8"); };

  const fx = JSON.parse(readFileSync(join(dir, "fixtures.json"), "utf8")) as { fixtures: Array<{ file: string; mechanism: string; role: string; contract: string; function: string; expect: "fires" | "silent"; sha256: string }> };
  const fixtures = fx.fixtures.map((f) => ({ ...f, text: read(join(dir, "fixtures", f.file), `fixture:${f.file}`, f.sha256) }));

  const ctl = JSON.parse(read(join(REPO, "eval/brief/N-13/controls.json"), "eval/brief/N-13/controls.json")) as { controls: Array<{ id: string; class: string; fixed_sha256: string; included: boolean }> };
  read(join(REPO, "eval/brief/N-13/rates.json"), "eval/brief/N-13/rates.json", frozen.files["eval/brief/N-13/rates.json"]);
  const included = ctl.controls.filter((c) => c.included);
  if (included.length !== 132) fail(`expected 132 included controls, found ${included.length}`);
  const ctlFiles = included.map((c) => { const where = `entries/${c.id}/fixed.sol`; return { id: c.id, class: c.class, path: `contracts/${c.id}_fixed.sol`, text: read(join(controls!, where), `control:${c.id}`, c.fixed_sha256) }; });

  const lib = JSON.parse(read(join(REPO, "library/records/entries.json"), "library/records/entries.json")) as { entries: Array<{ id: string; source: string; class: string; parts: { vulnerable_code: { status: string; where: string | null }; fixed_code: { status: string; where: string | null } } }> };
  const sbFiles = lib.entries.filter((e) => e.source === "smartbugs-curated" && e.parts.vulnerable_code.status === "present" && e.parts.vulnerable_code.where?.endsWith(".sol"))
    .map((e) => ({ id: e.id, class: e.class, path: `contracts/${e.parts.vulnerable_code.where!.split("/").slice(-2).join("_")}`, text: read(join(library!, e.parts.vulnerable_code.where!), `smartbugs:${e.id}`) }));
  const dhlWithFixed = lib.entries.filter((e) => e.source === "defihacklabs" && e.parts.fixed_code.status === "present" && e.parts.fixed_code.where?.endsWith(".sol") && e.parts.vulnerable_code.status === "present");
  const dhlFiles = dhlWithFixed.flatMap((e) => (["vulnerable", "fixed"] as const).map((v) => { const w = (v === "vulnerable" ? e.parts.vulnerable_code : e.parts.fixed_code).where!; return { id: e.id, version: v, class: e.class, path: `contracts/${w.split("/").slice(-2).join("_")}`, text: read(join(library!, w), `defihacklabs:${e.id}:${v}`) }; }));

  const dev = JSON.parse(read(join(REPO, "eval/brief/Q-017/dev-pairs.json"), "eval/brief/Q-017/dev-pairs.json")) as { pairs: Array<{ id: string; class: string; location: { contract: string; function: string }; provenance: { path: string }; vulnerable_sha256: string; fixed_sha256: string }> };
  const devFiles = dev.pairs.flatMap((p) => (["vulnerable", "fixed"] as const).map((v) => ({ id: p.id, version: v, class: p.class, location: p.location, path: p.provenance.path, text: read(join(pairs!, "pairs", p.id, `${v}.sol`), `devpair:${p.id}:${v}`, v === "vulnerable" ? p.vulnerable_sha256 : p.fixed_sha256) })));
  const skel = JSON.parse(readFileSync(join(dir, "skeleton.json"), "utf8")) as { design_inputs: Array<{ id: string; function: string }> };
  const designIds = new Set(skel.design_inputs.map((d) => d.id));

  const imageRoot = process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(process.env.HOME ?? "/root", ".cache/agentsmith-tools/image");
  const man = JSON.parse(readFileSync(join(imageRoot, "manifest.json"), "utf8")) as { image_id?: string; lock_sha256?: string };
  const tools = { image_id: man.image_id ?? null, lock_sha256: man.lock_sha256 ?? null, solc: Object.fromEntries(readdirSync(join(imageRoot, "solc")).sort().map((v) => [v, fileSha(join(imageRoot, "solc", v, "solc"))])) };

  const detectorFiles = sk === "SK-signature-1" ? ["apps/api/src/analysis/solidity/sk/signature.ts"] : ["apps/api/src/analysis/solidity/sk/reentrancy-hook.ts", "eval/brief/SK-reentrancy-1/run-decisions.md"];
  mkdirSync(out);
  const inputsBody = `${JSON.stringify({ schema: "agentsmith-sk-run-inputs/1", skeleton: sk, files: inputs, tools }, null, 1)}\n`;
  writeFileSync(join(out, "inputs.json"), inputsBody);
  const record: Record<string, unknown> = {
    schema: "agentsmith-sk-run-record/1", skeleton: sk, run: 1, commit, started_at: new Date().toISOString(),
    script: { path: relative(REPO, SCRIPT), sha256: fileSha(SCRIPT) },
    detector_files: Object.fromEntries(detectorFiles.map((p) => [p, fileSha(join(REPO, p))])),
    inputs_sha256: sha(inputsBody), interpretation: INTERPRETATION,
    notes: sk === "SK-reentrancy-1" ? ["ERC1155 _mint is not in HOOK_OP (run-decisions.md 2)", "HOOK_OP does not see unresolved internal calls (run-decisions.md 3)", "reader rule: state-changing, no V-dependent write required (run-decisions.md 1)"] : [],
  };
  writeFileSync(join(out, "record.json"), `${JSON.stringify(record, null, 1)}\n`);

  // ---- 2. the candidate (and, for reentrancy, the incumbent)
  const { canonicalClass, outcomeOf } = await import("../../apps/api/src/library/classes.js");
  let candidate: (s: Src[]) => F[]; let incumbent: ((s: Src[]) => F[]) | null = null;
  if (sk === "SK-signature-1") { const m = await import("../../apps/api/src/analysis/solidity/sk/signature.js"); candidate = (s) => m.signatureFindings(s).findings; }
  else {
    const m = await import("../../apps/api/src/analysis/solidity/sk/reentrancy-hook.js"); const C = await import("../brain-cycle/cells.js");
    candidate = (s) => m.analyzeCandidate(s).findings;
    incumbent = (s) => { const r = C.structuralRaw(s[0]!.path, s[0]!.text); if (!r.ok) throw new Error("incumbent crashed"); return (JSON.parse(r.raw) as { findings: F[] }).findings; };
  }
  const runOne = (fn: (s: Src[]) => F[], path: string, text: string): { ok: true; f: F[] } | { ok: false } => { try { return { ok: true, f: fn([{ path, text }]) }; } catch { return { ok: false }; } };
  const has = (f: F[]) => f.some((x) => x.class === cls);
  const at = (f: F[], contract: string | null, fns: string[]) => f.some((x) => x.class === cls && (contract === null || x.contract === contract) && fns.includes(x.function ?? ""));

  const F_ = fixtures.map((f) => { const r = runOne(candidate, f.file, f.text); const got = !r.ok ? "crashed" : f.expect === "fires" ? (at(r.f, f.contract, [f.function]) ? "fires" : "silent") : has(r.f) ? "fires" : "silent"; return { file: f.file, mechanism: f.mechanism, role: f.role, expect: f.expect, got, ok: got === f.expect }; });

  const mark = (xs: Array<{ id: string; class: string; path: string; text: string; version?: string }>) => xs.map((x) => { const r = runOne(candidate, x.path, x.text); return { id: x.id, version: x.version ?? "vulnerable", label: canonicalClass(x.class), state: r.ok ? "ran" : "crashed", marked: r.ok && has(r.f) }; });
  const share = (rows: Array<{ marked: boolean; label: string }>) => { const m = rows.filter((r) => r.marked); return { marked: m.length, labelled: m.filter((r) => r.label === cls).length, share: m.length ? m.filter((r) => r.label === cls).length / m.length : null }; };
  const Pa = mark(sbFiles);
  const Pb = mark([...dhlFiles, ...devFiles]);
  const PbV = Pb.filter((r) => r.version === "vulnerable"); const PbF = Pb.filter((r) => r.version === "fixed");

  const A = ctlFiles.map((c) => {
    const r = runOne(candidate, c.path, c.text); const row: Record<string, unknown> = { id: c.id, class: c.class, state: r.ok ? "ran" : "crashed", flagged: r.ok && has(r.f) };
    if (incumbent && r.ok) {
      const inc = runOne(incumbent, c.path, c.text);
      const ext = [...new Set(r.f.map((x) => x.class))].sort();
      row.extended_claimed = outcomeOf("structural", c.class, "fixed", ext) === "false-alarm";
      row.incumbent_claimed = inc.ok ? outcomeOf("structural", c.class, "fixed", [...new Set(inc.f.map((x) => x.class))]) === "false-alarm" : null;
      row.incumbent_kept = inc.ok ? inc.f.every((i) => r.f.some((x) => x.class === i.class && x.function === i.function && x.contract === i.contract)) : null;
    }
    return row;
  });

  const R = devFiles.filter((d) => d.version === "vulnerable" && designIds.has(d.id)).map((d) => { const fns = skel.design_inputs.find((x) => x.id === d.id)!.function.split(/\s*,\s*/); const r = runOne(candidate, d.path, d.text); return { id: d.id, state: r.ok ? "ran" : "crashed", fires_at_label: r.ok && at(r.f, null, fns) }; });

  // ---- 3. grade: each frozen pass-rule item
  const pb = share(PbV); const pbNoDesign = share(PbV.filter((r) => !designIds.has(r.id)));
  const analysed = A.filter((r) => r.state === "ran"); const flagged = analysed.filter((r) => r.flagged).length;
  const grade: Record<string, { verdict: "pass" | "fail" | "not measurable" | "reported"; detail: string }> = {
    F: { verdict: F_.every((x) => x.ok) ? "pass" : "fail", detail: `${F_.filter((x) => x.ok).length}/${F_.length} fixtures as expected` },
    H: { verdict: "not measurable", detail: "frozen: the sealed set holds fewer than 3 pairs of the class; not computed" },
    "P(a)": { verdict: "reported", detail: JSON.stringify(share(Pa)) },
    "P(b)": { verdict: pb.marked < 5 ? "not measurable" : pb.share! >= 0.5 ? "pass" : "fail", detail: `${pb.labelled}/${pb.marked} marked vulnerable files labelled ${cls}; without design inputs ${pbNoDesign.labelled}/${pbNoDesign.marked}; fixed files marked ${PbF.filter((r) => r.marked).length}/${PbF.length}; DeFiHackLabs entries with a fixed version: ${dhlWithFixed.length}` },
    A: { verdict: analysed.length < 120 ? "fail" : flagged / analysed.length <= 6 / 128 ? "pass" : "fail", detail: `${flagged}/${analysed.length} flagged; ${132 - analysed.length} not analysed; cap 6/128 = 4.69%` },
    R: { verdict: "reported", detail: `${R.filter((r) => r.fires_at_label).length}/${R.length} design inputs fire at their label` },
  };
  if (incumbent) {
    const ext = analysed.filter((r) => r.extended_claimed).length; const inc = analysed.filter((r) => r.incumbent_claimed).length;
    grade["A-structural"] = { verdict: analysed.length && ext / analysed.length <= 3 / 132 ? "pass" : "fail", detail: `extended ${ext}/${analysed.length}; incumbent recomputed ${inc}/${analysed.length} (rates.json: 3/132); cap 3/132` };
    const lost = A.filter((r) => r.incumbent_kept === false).length;
    grade["no-regression"] = { verdict: lost ? "fail" : "pass", detail: `${lost} controls where an incumbent finding is not kept` };
  }
  const overall = Object.values(grade).some((g) => g.verdict === "fail") ? "FAIL" : grade["P(b)"]!.verdict === "not measurable" ? "NOT PASSABLE (P(b) not measurable; H not measurable)" : "NOT PASSABLE (H not measurable)";

  const write = (name: string, body: string) => { writeFileSync(join(out, name), body); return sha(body); };
  const outputs = {
    "results.json": write("results.json", `${JSON.stringify({ F: F_, "P(a)": Pa, "P(b)": Pb, A, R }, null, 1)}\n`),
    "grade.json": write("grade.json", `${JSON.stringify({ skeleton: sk, overall, grade }, null, 1)}\n`),
    "summary.txt": write("summary.txt", `${sk} run 1 at ${commit}\n${Object.entries(grade).map(([k, g]) => `${k.padEnd(14)} ${g.verdict.padEnd(15)} ${g.detail}`).join("\n")}\noverall: ${overall}\n`),
  };
  writeFileSync(join(out, "record.json"), `${JSON.stringify({ ...record, finished_at: new Date().toISOString(), outputs }, null, 1)}\n`);
  console.log(readFileSync(join(out, "summary.txt"), "utf8"));
}

main().catch(() => { console.error("[sk-run] failed"); process.exit(1); });
