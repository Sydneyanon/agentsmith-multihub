/**
 * SK-*-1 run 1: the one F / P / A / R run of a frozen candidate (eval/brief/SK-reentrancy-1, eval/brief/SK-signature-1).
 * Reviewed by Grok (thread 0bd36050 #38: PASS with required edits R1-R6). NOT RUN until Grok passes the edited script.
 *
 * One run only. The script refuses to start when:
 *   - the working tree has any change outside eval/brief/<SK>/run-1* (the run is tied to one commit);
 *   - eval/brief/<SK>/run-1/ exists, unless it holds crash.json and no results.json and no restart has been used (R2: one restart,
 *     logged in eval/brief/<SK>/run-1-restart.json; the crashed folder is kept as run-1-crash-1/);
 *   - any frozen file's sha256 differs from <SK>/FROZEN.json;
 *   - any input's sha256 differs from the committed record that names it (fixtures.json, N-13 controls.json, the Library entry's
 *     parts.vulnerable_code.sha256, Q-017 dev-pairs.json);
 *   - the candidate, incumbent or Library modules fail to import or fail their self-check (done BEFORE run-1/ is created).
 * Steps, in order:
 *   1. Writes run-1/inputs.json BEFORE any detector runs: root, path and sha256 of every input, the tools lock sha256 and image id,
 *      and every pinned solc binary's sha256 (the candidate runs no solc; recorded because Grok asked). Then run-1/record.json.
 *   2. Runs the candidate on every input, in memory, offline. For reentrancy, also the incumbent Structural on every input.
 *   3. Writes results.json, grade.json and summary.txt; record.json gets the finish time and each output's sha256.
 * A crash before results.json writes run-1/crash.json (stage, error name, message, stack). After results.json exists there is no
 * restart. Sentinel (scripts/sk/sentinel-1.ts, separate code) checks the run afterwards.
 *
 *   npx tsx scripts/sk/run-1.ts SK-signature-1|SK-reentrancy-1 --controls <N-13 store> --library <library store> --pairs <pairs store>
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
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
  "P(a)": "SmartBugs-curated library entries, vulnerable version (the only version they have), each checked against parts.vulnerable_code.sha256. Marked: the candidate raises the class anywhere in the file. Share: marked files whose Library class (canonicalClass) is the class. Reported only",
  "P(b)": "DeFiHackLabs library entries with a fixed version (none exist: see notes) and the 31 Q-017 development pairs. Unit: the VULNERABLE file of each pair (the label belongs to it). Fixed files marked are a separate count, never pooled. Fewer than 5 marked: NOT MEASURABLE. The design inputs are dev pairs: they stay in P(b) as frozen; the share without them is reported beside it, and a pass with them is printed 'pass (with seen design inputs)'",
  A: "the 132 included N-13 fixed controls. Analysed: the candidate returned without throwing. Flagged: it raises the class anywhere in the file. Rate = flagged / analysed. Cap: 6/128 (APEX, any-flag) as a rate; at least 120 of 132 analysed",
  "A-structural (reentrancy only)": "claimed-class rate of the extended structural (incumbent + hook findings) on the controls, outcomeOf('structural', control class, 'fixed', raised) == 'false-alarm', over analysed; cap 3/132 as a rate. The incumbent's rate is recomputed in this run and compared with rates.json 3/132; any drift is printed",
  R: "each design input's vulnerable version: fires at any of its labelled functions. Reported, never graded",
  H: "NOT MEASURABLE (frozen). Not computed in this run",
  "no-regression": "reentrancy: over every input processed (fixtures, P(a), P(b), controls) every incumbent finding is kept by the candidate (class, contract, function). This is a lenient reading of the frozen item: the scoreboard re-score is not part of this run. Signature: n/a, a new engine not in the pipeline",
};
export const NOTES_COMMON = [
  "P(b) is mostly seen data, so P is weak evidence: the DeFiHackLabs half is empty and the dev pairs include every design input",
  "DeFiHackLabs: all 919 Library entries are absent/absent. They are README rows with a title-keyword class (T3, unchecked) and a PoC link, not source. Vulnerable source would be on-chain verified code (block explorers), which the session proxy refused (CONNECT 403); it is not routed around. DeFiHackLabs holds no fixed version at all, so the DeFiHackLabs half of P(b) is empty by structure, not only by environment",
];

type Src = { path: string; text: string };
type F = { class: string; contract: string | null; function: string | null };
type Root = "repo" | "controls" | "library" | "pairs" | "image";

async function main(): Promise<void> {
  const sk = process.argv[2]; if (sk !== "SK-signature-1" && sk !== "SK-reentrancy-1") fail("first argument is SK-signature-1 or SK-reentrancy-1");
  const cls = sk === "SK-signature-1" ? "signature-replay" : "reentrancy";
  const dir = join(REPO, "eval/brief", sk!); const out = join(dir, "run-1"); const restartLog = join(dir, "run-1-restart.json");
  const roots: Record<Root, string | undefined> = { repo: REPO, controls: arg("--controls"), library: arg("--library"), pairs: arg("--pairs"), image: process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(process.env.HOME ?? "/root", ".cache/agentsmith-tools/image") };
  if (!roots.controls || !roots.library || !roots.pairs) fail("--controls, --library and --pairs are required");
  const runPrefix = relative(REPO, join(dir, "run-1"));
  const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: REPO, encoding: "utf8" }).split("\n").filter((l) => l.trim() && !l.slice(3).startsWith(runPrefix));
  if (dirty.length) fail("working tree has changes");
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO, encoding: "utf8" }).trim();
  let restart: Record<string, unknown> | null = null;
  if (existsSync(out)) {
    if (!existsSync(join(out, "crash.json")) || existsSync(join(out, "results.json"))) fail(`${relative(REPO, out)} exists: one run only`);
    if (existsSync(restartLog)) fail("the one restart has been used");
    restart = { schema: "agentsmith-sk-run-restart/1", at: new Date().toISOString(), commit, crash: JSON.parse(readFileSync(join(out, "crash.json"), "utf8")), crashed_folder: `${runPrefix}-crash-1` };
  }

  // ---- modules and their self-check, before anything is written (R2)
  const { canonicalClass, outcomeOf } = await import("../../apps/api/src/library/classes.js");
  let candidate: (s: Src[]) => F[]; let incumbent: ((s: Src[]) => F[]) | null = null;
  if (sk === "SK-signature-1") { const m = await import("../../apps/api/src/analysis/solidity/sk/signature.js"); candidate = (s) => m.signatureFindings(s).findings; }
  else {
    const m = await import("../../apps/api/src/analysis/solidity/sk/reentrancy-hook.js"); const C = await import("../brain-cycle/cells.js");
    candidate = (s) => m.analyzeCandidate(s).findings;
    incumbent = (s) => { const r = C.structuralRaw(s[0]!.path, s[0]!.text); if (!r.ok) throw new Error("incumbent crashed"); return (JSON.parse(r.raw) as { findings: F[] }).findings; };
  }
  const probe = [{ path: "Probe.sol", text: "pragma solidity ^0.8.20;\ncontract Probe { uint x; function f() external { x = 1; } }" }];
  if (!Array.isArray(candidate(probe)) || (incumbent && !Array.isArray(incumbent(probe))) || canonicalClass("signature") !== "signature-replay") fail("module self-check");

  let stage = "inputs";
  if (restart) { renameSync(out, join(REPO, `${runPrefix}-crash-1`)); writeFileSync(restartLog, `${JSON.stringify(restart, null, 1)}\n`); }
  try {
    // ---- 1. inputs, checked and recorded before any detector runs
    const frozen = JSON.parse(readFileSync(join(dir, "FROZEN.json"), "utf8")) as { files: Record<string, string> };
    for (const [p, h] of Object.entries(frozen.files)) if (fileSha(join(REPO, p)) !== h) fail(`frozen file changed: ${p}`);
    const inputs: Record<string, { root: Root; path: string; sha256: string }> = {};
    const read = (root: Root, path: string, key: string, expect?: string | null): string => {
      const b = readFileSync(join(roots[root]!, path)); const h = sha(b);
      if (expect !== undefined && h !== expect) fail(`sha256 mismatch: ${key}`);
      inputs[key] = { root, path, sha256: h }; return b.toString("utf8");
    };

    const fx = JSON.parse(readFileSync(join(dir, "fixtures.json"), "utf8")) as { fixtures: Array<{ file: string; mechanism: string; role: string; contract: string; function: string; expect: "fires" | "silent"; sha256: string }> };
    const fixtures = fx.fixtures.map((f) => ({ ...f, text: read("repo", `eval/brief/${sk}/fixtures/${f.file}`, `fixture:${f.file}`, f.sha256) }));

    const ctl = JSON.parse(read("repo", "eval/brief/N-13/controls.json", "eval/brief/N-13/controls.json")) as { controls: Array<{ id: string; class: string; fixed_sha256: string; included: boolean }> };
    read("repo", "eval/brief/N-13/rates.json", "eval/brief/N-13/rates.json", frozen.files["eval/brief/N-13/rates.json"]);
    const included = ctl.controls.filter((c) => c.included);
    if (included.length !== 132) fail(`expected 132 included controls, found ${included.length}`);
    const ctlFiles = included.map((c) => ({ id: c.id, class: c.class, path: `contracts/${c.id}_fixed.sol`, text: read("controls", `entries/${c.id}/fixed.sol`, `control:${c.id}`, c.fixed_sha256) }));

    type Part = { status: string; where: string | null; sha256?: string | null };
    const lib = JSON.parse(read("repo", "library/records/entries.json", "library/records/entries.json")) as { entries: Array<{ id: string; source: string; class: string; parts: { vulnerable_code: Part; fixed_code: Part } }> };
    const sbEntries = lib.entries.filter((e) => e.source === "smartbugs-curated" && e.parts.vulnerable_code.status === "present" && e.parts.vulnerable_code.where?.endsWith(".sol"));
    if (sbEntries.some((e) => !e.parts.vulnerable_code.sha256)) fail("a SmartBugs entry has no parts.vulnerable_code.sha256");
    const sbFiles = sbEntries.map((e) => ({ id: e.id, class: e.class, path: `contracts/${e.parts.vulnerable_code.where!.split("/").slice(-2).join("_")}`, text: read("library", e.parts.vulnerable_code.where!, `smartbugs:${e.id}`, e.parts.vulnerable_code.sha256) }));
    const dhl = lib.entries.filter((e) => e.source === "defihacklabs");
    const dhlWithFixed = dhl.filter((e) => e.parts.fixed_code.status === "present" && e.parts.vulnerable_code.status === "present" && e.parts.fixed_code.where?.endsWith(".sol"));
    const dhlFiles = dhlWithFixed.flatMap((e) => (["vulnerable", "fixed"] as const).map((v) => { const p = v === "vulnerable" ? e.parts.vulnerable_code : e.parts.fixed_code; return { id: e.id, version: v, class: e.class, path: `contracts/${p.where!.split("/").slice(-2).join("_")}`, text: read("library", p.where!, `defihacklabs:${e.id}:${v}`, p.sha256 ?? null) }; }));

    const dev = JSON.parse(read("repo", "eval/brief/Q-017/dev-pairs.json", "eval/brief/Q-017/dev-pairs.json")) as { pairs: Array<{ id: string; class: string; provenance: { path: string }; vulnerable_sha256: string; fixed_sha256: string }> };
    const devFiles = dev.pairs.flatMap((p) => (["vulnerable", "fixed"] as const).map((v) => ({ id: p.id, version: v, class: p.class, path: p.provenance.path, text: read("pairs", `pairs/${p.id}/${v}.sol`, `devpair:${p.id}:${v}`, v === "vulnerable" ? p.vulnerable_sha256 : p.fixed_sha256) })));
    const skel = JSON.parse(readFileSync(join(dir, "skeleton.json"), "utf8")) as { design_inputs: Array<{ id: string; function: string }> };
    const designIds = new Set(skel.design_inputs.map((d) => d.id));
    const devOfClass = dev.pairs.filter((p) => canonicalClass(p.class) === cls).map((p) => p.id);

    const man = JSON.parse(read("image", "manifest.json", "tools:manifest.json")) as { image_id?: string; lock_sha256?: string };
    for (const v of readdirSync(join(roots.image!, "solc")).sort()) read("image", `solc/${v}/solc`, `solc:${v}`);
    const tools = { image_id: man.image_id ?? null, lock_sha256: man.lock_sha256 ?? null };

    const detectorFiles = sk === "SK-signature-1" ? ["apps/api/src/analysis/solidity/sk/signature.ts", "eval/brief/SK-signature-1/run-decisions.md"] : ["apps/api/src/analysis/solidity/sk/reentrancy-hook.ts", "eval/brief/SK-reentrancy-1/run-decisions.md"];
    mkdirSync(out);
    const inputsBody = `${JSON.stringify({ schema: "agentsmith-sk-run-inputs/2", skeleton: sk, inputs, tools, counts: { fixtures: fixtures.length, controls: ctlFiles.length, smartbugs: sbFiles.length, defihacklabs_with_fixed: dhlWithFixed.length, dev_pair_files: devFiles.length } }, null, 1)}\n`;
    writeFileSync(join(out, "inputs.json"), inputsBody);
    const record: Record<string, unknown> = {
      schema: "agentsmith-sk-run-record/2", skeleton: sk, run: 1, commit, started_at: new Date().toISOString(), restart: restart ? relative(REPO, restartLog) : null,
      script: { path: relative(REPO, SCRIPT), sha256: fileSha(SCRIPT) },
      detector_files: Object.fromEntries(detectorFiles.map((p) => [p, fileSha(join(REPO, p))])),
      inputs_sha256: sha(inputsBody), interpretation: INTERPRETATION,
      notes: [...NOTES_COMMON, ...(sk === "SK-reentrancy-1" ? ["ERC1155 _mint is not in HOOK_OP (run-decisions.md 2)", "HOOK_OP does not see unresolved internal calls (run-decisions.md 3)", "reader rule: state-changing, no V-dependent write required (run-decisions.md 1)"] : ["r1-r3: eval/brief/SK-signature-1/run-decisions.md"])],
    };
    writeFileSync(join(out, "record.json"), `${JSON.stringify(record, null, 1)}\n`);

    // ---- 2. the candidate (and, for reentrancy, the incumbent) on every input
    stage = "detectors";
    const runOne = (fn: (s: Src[]) => F[], path: string, text: string): { ok: true; f: F[] } | { ok: false } => { try { return { ok: true, f: fn([{ path, text }]) }; } catch { return { ok: false }; } };
    const has = (f: F[]) => f.some((x) => x.class === cls);
    const at = (f: F[], contract: string | null, fns: string[]) => f.some((x) => x.class === cls && (contract === null || x.contract === contract) && fns.includes(x.function ?? ""));
    /** the candidate's findings plus, for reentrancy, whether every incumbent finding is kept (R4) */
    const evalFile = (path: string, text: string) => {
      const r = runOne(candidate, path, text);
      if (!incumbent) return { r, kept: null as boolean | null, inc: null as F[] | null };
      const i = runOne(incumbent, path, text);
      const kept = r.ok && i.ok ? i.f.every((x) => r.f.some((y) => y.class === x.class && y.function === x.function && y.contract === x.contract)) : null;
      return { r, kept, inc: i.ok ? i.f : null };
    };

    const F_ = fixtures.map((f) => { const { r, kept } = evalFile(f.file, f.text); const got = !r.ok ? "crashed" : f.expect === "fires" ? (at(r.f, f.contract, [f.function]) ? "fires" : "silent") : has(r.f) ? "fires" : "silent"; return { file: f.file, mechanism: f.mechanism, role: f.role, expect: f.expect, got, ok: got === f.expect, incumbent_kept: kept }; });
    const mark = (xs: Array<{ id: string; class: string; path: string; text: string; version?: string }>) => xs.map((x) => { const { r, kept } = evalFile(x.path, x.text); return { id: x.id, version: x.version ?? "vulnerable", label: canonicalClass(x.class), state: r.ok ? "ran" : "crashed", marked: r.ok && has(r.f), design_input: designIds.has(x.id), incumbent_kept: kept }; });
    const Pa = mark(sbFiles);
    const Pb = mark([...dhlFiles, ...devFiles]);
    const A = ctlFiles.map((c) => {
      const { r, kept, inc } = evalFile(c.path, c.text);
      const row: Record<string, unknown> = { id: c.id, class: c.class, state: r.ok ? "ran" : "crashed", flagged: r.ok && has(r.f), incumbent_kept: kept };
      if (incumbent && r.ok) { row.extended_claimed = outcomeOf("structural", c.class, "fixed", [...new Set(r.f.map((x) => x.class))]) === "false-alarm"; row.incumbent_claimed = inc ? outcomeOf("structural", c.class, "fixed", [...new Set(inc.map((x) => x.class))]) === "false-alarm" : null; }
      return row;
    });
    const R = devFiles.filter((d) => d.version === "vulnerable" && designIds.has(d.id)).map((d) => { const fns = skel.design_inputs.find((x) => x.id === d.id)!.function.split(/\s*,\s*/); const r = runOne(candidate, d.path, d.text); return { id: d.id, state: r.ok ? "ran" : "crashed", fires_at_label: r.ok && at(r.f, null, fns) }; });

    stage = "results";
    const write = (name: string, body: string) => { writeFileSync(join(out, name), body); return sha(body); };
    const resultsSha = write("results.json", `${JSON.stringify({ skeleton: sk, class: cls, design_inputs: [...designIds].sort(), dev_pairs_of_class: devOfClass, F: F_, "P(a)": Pa, "P(b)": Pb, A, R }, null, 1)}\n`);

    // ---- 3. grade: each frozen pass-rule item (results.json exists: no restart from here)
    stage = "grade";
    const share = (rows: Array<{ marked: boolean; label: string }>) => { const m = rows.filter((r) => r.marked); const l = m.filter((r) => r.label === cls).length; return { marked: m.length, labelled: l, share: m.length ? l / m.length : null }; };
    const PbV = Pb.filter((r) => r.version === "vulnerable"); const PbF = Pb.filter((r) => r.version === "fixed");
    const pb = share(PbV); const pbNo = share(PbV.filter((r) => !r.design_input));
    const analysed = A.filter((r) => r.state === "ran"); const flagged = analysed.filter((r) => r.flagged).length;
    const pbVerdict = pb.marked < 5 ? "not measurable" : pb.share! >= 0.5 ? "pass (with seen design inputs)" : "fail";
    const grade: Record<string, { verdict: string; detail: string }> = {
      F: { verdict: F_.every((x) => x.ok) ? "pass" : "fail", detail: `${F_.filter((x) => x.ok).length}/${F_.length} fixtures as expected` },
      H: { verdict: "not measurable", detail: "frozen: the sealed set holds fewer than 3 pairs of the class; not computed" },
      "P(a)": { verdict: "reported", detail: JSON.stringify(share(Pa)) },
      "P(b)": { verdict: pbVerdict, detail: `with design inputs (frozen P(b)): ${pb.labelled}/${pb.marked} marked vulnerable files labelled ${cls} | without design inputs: ${pbNo.labelled}/${pbNo.marked}${devOfClass.every((id) => designIds.has(id)) ? " (every dev pair of the class is a design input: 0 labelled by construction, a pure false-alarm count)" : ""} | fixed files marked ${PbF.filter((r) => r.marked).length}/${PbF.length} | DeFiHackLabs entries with a fixed version: ${dhlWithFixed.length} of ${dhl.length}` },
      A: { verdict: analysed.length < 120 ? "fail" : flagged / analysed.length <= 6 / 128 ? "pass" : "fail", detail: `${flagged}/${analysed.length} flagged; ${132 - analysed.length} not analysed; cap 6/128 = 4.69%` },
      R: { verdict: "reported", detail: `${R.filter((r) => r.fires_at_label).length}/${R.length} design inputs fire at their label` },
    };
    if (incumbent) {
      const ext = analysed.filter((r) => r.extended_claimed).length; const inc = analysed.filter((r) => r.incumbent_claimed).length;
      grade["A-structural"] = { verdict: analysed.length && ext / analysed.length <= 3 / 132 ? "pass" : "fail", detail: `extended ${ext}/${analysed.length}; incumbent recomputed ${inc}/${analysed.length}${inc === 3 && analysed.length === 132 ? " (equals rates.json 3/132)" : " DRIFT: rates.json says 3/132"}; cap 3/132` };
      const all = [...F_, ...Pa, ...Pb, ...A] as Array<{ incumbent_kept: boolean | null }>;
      const lost = all.filter((r) => r.incumbent_kept === false).length; const unknown = all.filter((r) => r.incumbent_kept === null).length;
      grade["no-regression"] = { verdict: lost ? "fail" : "pass", detail: `${lost} of ${all.length} files where an incumbent finding is not kept; ${unknown} not comparable (a crash); lenient reading: the scoreboard re-score is not part of this run` };
    } else grade["no-regression"] = { verdict: "n/a", detail: "n/a: new engine, not in the pipeline" };
    const overall = Object.values(grade).some((g) => g.verdict === "fail") ? "FAIL" : "NOT PASSABLE (H not measurable)";

    const headline = `P(b) IS MOSTLY SEEN DATA, SO P IS WEAK EVIDENCE: 0 DeFiHackLabs sources; the dev pairs include all ${designIds.size} design inputs${devOfClass.every((id) => designIds.has(id)) ? `; every ${cls} dev pair (${devOfClass.length}) IS a design input` : ""}.`;
    const outputs = {
      "results.json": resultsSha,
      "grade.json": write("grade.json", `${JSON.stringify({ skeleton: sk, overall, grade }, null, 1)}\n`),
      "summary.txt": write("summary.txt", `${headline}\n${sk} run 1 at ${commit}\n${Object.entries(grade).map(([k, g]) => `${k.padEnd(14)} ${g.verdict.padEnd(31)} ${g.detail}`).join("\n")}\noverall: ${overall}\n`),
    };
    writeFileSync(join(out, "record.json"), `${JSON.stringify({ ...record, finished_at: new Date().toISOString(), outputs }, null, 1)}\n`);
    console.log(readFileSync(join(out, "summary.txt"), "utf8"));
  } catch (e) {
    const err = e as Error;
    if (existsSync(out) && !existsSync(join(out, "results.json"))) writeFileSync(join(out, "crash.json"), `${JSON.stringify({ stage, name: err?.name ?? null, message: err?.message ?? String(e), stack: err?.stack ?? null }, null, 1)}\n`);
    console.error(`[sk-run] crashed at stage ${stage}: ${err?.name ?? "Error"}: ${err?.message ?? String(e)}`);
    process.exit(1);
  }
}

main().catch((e: unknown) => { console.error(`[sk-run] failed before the run started: ${(e as Error)?.message ?? String(e)}`); process.exit(1); });
