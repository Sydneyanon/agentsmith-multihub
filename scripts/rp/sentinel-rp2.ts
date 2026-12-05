/**
 * RP-2 Sentinel (eval/brief/RP-2/prereg.md revision 2, section 7). DRAFT, awaiting Grok review; unpinned.
 *
 * The successor of scripts/rp/sentinel-rp1.ts (sha256 741ea5ce…834f5a, Grok PASS as the candidate, d382711), which is imported and
 * NOT edited: every RP-1 check, the outcome rule `decide` and the review items are reused unchanged. RP-2 adds, each in its own file:
 *   review    rp2-cheatcodes.ts no local interface/contract may reach a cheatcode outside the allow-list through a computed cheatcode
 *                               address (Vm names and selectors from the pinned forge-std Vm.sol, data in rp2-vm.ts), no hex"…", no
 *                               cheatcode-address or "hevm" literal pieces, no VmSafe (on top of RP-1's BANNED list, which stays);
 *   change 2  rp2-assembly.ts   one storage-slot getter shape may hold `assembly` (stub files only);
 *   change 5  rp2-etch.ts       one `vm.etch(<literal>, address(new <Stub>()).code)` form, in the proof contract's setUp() only;
 *   change 1  rp2-build.ts      the build-profile wrapper (via_ir + optimizer only on a vulnerable "stack too deep");
 *   change 3b rp2-harness3b.ts  spec + static checker of the forge-std-free old-pragma harness (its runner is NOT built);
 *   change 4  rp2-feedback.ts   the closed F1–F5 retry feedback, from a check name in SENTINEL_CHECK_NAMES below.
 * How the forms join RP-1: a form that passes is blanked (spaces, offsets kept) in a COPY of the attempt's text, the copy goes through
 * sentinel-rp1 `staticChecks`, so every RP-1 rule holds on everything else (`assembly`, `.code`, `runtimeCode`, `creationCode`, any
 * other vm.etch stay refused). forge always runs on the attempt's real files. Stub hashes in the review are of the real files.
 *
 *   npx tsx scripts/rp/sentinel-rp2.ts --dry-run <dir>    a made-up case: <dir>/case.json {id, path, contract}, vulnerable.sol,
 *                                                        fixed.sol, files/ ; writes only <dir>/sentinel.json
 * Case mode is PENDING: it needs the sealed RP-2 case manifest (not built) and reads the fixed file from outside the attempt folder.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { decide, staticChecks, type Check, type Outcome, type Review, type SourceFile, type StaticInput, type StaticResult } from "./sentinel-rp1.js";
import { slotGetterForms } from "./rp2-assembly.js";
import { cheatcodeReach, VM_SOL } from "./rp2-cheatcodes.js";
import { etchForms } from "./rp2-etch.js";
import { buildTwins, realExec, type BuildRecord } from "./rp2-build.js";

const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const SELF = fileURLToPath(import.meta.url);
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

/** the Sentinel's fixed list of check names (RP-1's, then RP-2's); retry feedback may name only one of these */
export const SENTINEL_CHECK_NAMES = [
  // main(): case inputs
  "mode", "inputs", "attended", "tools image",
  // RP-2 forms
  "cheatcode reach", "storage-slot assembly", "vm.etch form",
  // sentinel-rp1 staticChecks
  "no target copy", "no name collision", "remappings", "cheatcodes", "test kinds", "listed tests", "proof.json", "assertion", "calls target", "no vulnerable-only interface", "no prank or deal as target",
  // sentinel-rp1 decide
  "reproducible", "unique results", "vulnerable builds", "vulnerable setUp", "only listed tests", "vulnerable passes", "fixed builds", "fixed setUp", "others pass on fixed", "proof fails on fixed", "fails at assertion",
] as const;
export type CheckName = (typeof SENTINEL_CHECK_NAMES)[number];

export type ReviewRp2 = Review & { slot_getters: string[]; etches: string[] };
export type StaticResultRp2 = Omit<StaticResult, "review"> & { review: ReviewRp2 };

/** RP-1's static checks plus the RP-2 forms (changes 2 and 5). Pure. */
export function staticChecksRp2(input: StaticInput): StaticResultRp2 {
  const cheat = cheatcodeReach(input.files, input.target);
  const asm = slotGetterForms(input.files, input.target);
  const etch = etchForms(asm.files, input.target, typeof input.proof?.proof_test === "string" ? input.proof.proof_test : null);
  const pre: Check[] = [
    { check: "cheatcode reach", result: cheat.problems.length ? "fail" : "pass", detail: cheat.problems.length ? cheat.problems.slice(0, 10).join("; ") : `no local function or getter with a Vm cheatcode name or selector (forge-std Vm.sol sha256 ${VM_SOL.sha256.slice(0, 12)}…), no hex"…", no cheatcode-address or "hevm" literal, no VmSafe` },
  ];
  const emptyReview = (): ReviewRp2 => ({ pranks: [], deals: [], inherits: [], stubs: [], low_level_calls: [], unused_results: [], local_interfaces: [], receivers: [], flags: [], slot_getters: asm.review, etches: etch.review });
  if (cheat.problems.length) return { checks: pre, failure: "a way to reach the cheatcode contract outside the allow-list", proofTest: null, listed: [], review: emptyReview() };
  pre.push({ check: "storage-slot assembly", result: asm.problems.length ? "fail" : "pass", detail: asm.problems.length ? asm.problems.slice(0, 10).join("; ") : `${asm.review.length} slot getter(s) of the allowed shape` });
  if (asm.problems.length) return { checks: pre, failure: "assembly other than the allowed storage-slot getter", proofTest: null, listed: [], review: emptyReview() };
  pre.push({ check: "vm.etch form", result: etch.problems.length ? "fail" : "pass", detail: etch.problems.length ? etch.problems.slice(0, 10).join("; ") : `${etch.review.length} vm.etch stand-in(s) of the allowed form` });
  if (etch.problems.length) return { checks: pre, failure: "vm.etch other than the allowed setUp form", proofTest: null, listed: [], review: emptyReview() };
  const st = staticChecks({ ...input, files: etch.files });
  const real = new Map(input.files.map((f) => [f.path, f.text]));
  const stubs = st.review.stubs.map((line) => { const p = line.replace(/ sha256 [0-9a-f]{64}$/, ""); return `${p} sha256 ${sha(real.get(p) ?? "")}`; });
  const flags = [...st.review.flags];
  if (etch.review.length) flags.push(`vm.etch stand-in: ${etch.review.length} etched address(es); read each stand-in (checklist item 9)`);
  if (asm.review.length) flags.push(`storage-slot getter: ${asm.review.length} assembly slot getter(s) in stubs`);
  return { ...st, checks: [...pre, ...st.checks], review: { ...st.review, stubs, flags, slot_getters: asm.review, etches: etch.review } };
}

export { decide };

function walk(dir: string, base = dir): string[] {
  return readdirSync(dir).flatMap((e) => { const p = join(dir, e); return statSync(p).isDirectory() ? walk(p, base) : [relative(base, p)]; });
}

/** dry-run mode only (a made-up case); case mode waits for the sealed RP-2 manifest */
async function main(): Promise<void> {
  const i = process.argv.indexOf("--dry-run"); const dry = i > 0 ? process.argv[i + 1] : undefined;
  if (!dry) { console.error("usage: sentinel-rp2.ts --dry-run <dir>  (case mode is pending the sealed RP-2 manifest)"); process.exit(2); }
  const meta = JSON.parse(readFileSync(join(dry, "case.json"), "utf8")) as { id: string; path: string; contract: string };
  const rp1 = JSON.parse(readFileSync(join(REPO, "eval/brief/RP-1/cases.json"), "utf8")) as { cases: Array<{ id: string; vulnerable_sha256: string; fixed_sha256: string }> };
  const vul = readFileSync(join(dry, "vulnerable.sol")); const fix = readFileSync(join(dry, "fixed.sol"));
  if (rp1.cases.some((c) => c.id === meta.id || c.vulnerable_sha256 === sha(vul) || c.fixed_sha256 === sha(fix))) { console.error("a dry run may not use an RP-1 case or file"); process.exit(2); }
  const filesDir = join(dry, "files"); const outPath = join(dry, "sentinel.json");
  if (!existsSync(filesDir)) { console.error("no attempt files"); process.exit(2); }
  if (existsSync(outPath)) { console.error("sentinel.json exists: one verdict per attempt"); process.exit(2); }
  const target = { path: meta.path, contract: meta.contract, vulnerable: vul.toString("utf8"), fixed: fix.toString("utf8") };
  const attempt = walk(filesDir).sort();
  const files: SourceFile[] = attempt.filter((p) => p.endsWith(".sol") || p === "remappings.txt").map((p) => ({ path: p, text: readFileSync(join(filesDir, p), "utf8") }));
  const readme = attempt.includes("README.md") ? readFileSync(join(filesDir, "README.md"), "utf8") : "";
  let proof: StaticInput["proof"] = null; try { proof = attempt.includes("proof.json") ? JSON.parse(readFileSync(join(filesDir, "proof.json"), "utf8")) : null; } catch { proof = null; }
  const checks: Check[] = [{ check: "mode", result: "pass", detail: "dry run on a made-up case; no model involved" }];
  const st = staticChecksRp2({ files, target, readme, proof });
  const extra: Record<string, unknown> = { review: st.review, files: attempt.map((p) => ({ path: p, sha256: sha(readFileSync(join(filesDir, p))) })), proof };
  const finish = (outcome: Outcome, reason: string | null, all: Check[], more: Record<string, unknown> = {}) => {
    const body = `${JSON.stringify({ schema: "agentsmith-rp2-sentinel/1", case: meta.id, dry_run: true, outcome, reason, grok_review: outcome === "PROVEN (machine)" ? `pending: impact matches label yes/no${st.review.flags.length ? `; review items: ${st.review.flags.join("; ")}` : ""}` : null, sentinel: { path: relative(REPO, SELF), sha256: sha(readFileSync(SELF)) }, checks: all, ...extra, ...more }, null, 1)}\n`;
    writeFileSync(outPath, body); console.log(`[rp2-sentinel] ${meta.id}: ${outcome}${reason ? ` (${reason})` : ""}; sentinel.json sha256 ${sha(body)}`);
  };
  if (st.failure) return finish("NOT PROVEN", st.failure, [...checks, ...st.checks]);
  const support = attempt.filter((p) => !p.startsWith("test/") && p !== "README.md" && p !== "proof.json").map((p) => ({ path: p, content: readFileSync(join(filesDir, p)) }));
  const testFiles = attempt.filter((p) => p.startsWith("test/") && p.endsWith(".sol")).map((p) => ({ path: p, content: readFileSync(join(filesDir, p)) }));
  const bound = await realExec({ targetPath: target.path, vulnerable: vul, fixed: fix, support, testFiles, toolsRoot: process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(process.env.HOME ?? "/root", ".cache/agentsmith-tools/image") });
  if ("error" in bound) return finish("NOT PROVEN", "tools image unverified", [...checks, ...st.checks, { check: "tools image", result: "fail", detail: bound.error }]);
  const { v, f, build } = await buildTwins(bound.exec, { targetSource: target.vulnerable, fixedSource: target.fixed, attemptSources: files.filter((x) => x.path.endsWith(".sol")).map((x) => x.text), pinned: bound.pinned });
  const d = decide(st.listed, st.proofTest!, v, f);
  const wrapper = join(REPO, "scripts/rp/rp2-build.ts"); const evaluator = join(REPO, "apps/api/src/engine/tools/foundry.ts");
  return finish(d.outcome, d.reason, [...checks, ...st.checks, ...d.checks], { build: { ...build, wrapper_sha256: sha(readFileSync(wrapper)), evaluator_sha256: sha(readFileSync(evaluator)) } satisfies BuildRecord & Record<string, unknown>, runs: { vulnerable: v, fixed: f } });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e: unknown) => { console.error(`[rp2-sentinel] failed: ${(e as Error)?.message ?? String(e)}`); process.exit(1); });
