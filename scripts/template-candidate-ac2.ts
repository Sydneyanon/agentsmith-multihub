/**
 * Development measurement of the candidate template T-AC-ROLE@2 against the frozen T-AC-ROLE@1 on stored attempts
 * (eval/dev/template-candidate-ac-role-2/RULES.md, committed before this is run). Local tools only; no network; writes one file.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import "../apps/api/src/engine/tools/tool-host/register.js";
import { CANDIDATE_AC_ROLE_2, runCandidate } from "../apps/api/src/engine/reproduction/candidate-ac-role-2.js";
import { preregistrationDigest } from "../apps/api/src/engine/reproduction/registry.js";
import { verifiedTools } from "../apps/api/src/engine/tools/tools-image.js";

const ROOT = resolve(import.meta.dirname, "..");
const OUT = join(ROOT, "eval/dev/template-candidate-ac-role-2/result.json");
const RUN = join(ROOT, "docs/research-runs/local-real-run-3");
const COMMIT = "020dbdbde3e0c2e8de5f3944e7455e438b0995d5";
const clone = process.argv[2];
if (!clone) { console.error("usage: template-candidate-ac2.ts <clone of crytic/not-so-smart-contracts>"); process.exit(2); }
if (existsSync(OUT)) { console.error("result.json exists: this comparison is scored once."); process.exit(2); }
const head = execFileSync("git", ["-C", clone, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (head !== COMMIT) { console.error(`the clone is at ${head}, not ${COMMIT}`); process.exit(2); }
const image = verifiedTools({ AGENTSMITH_TOOLS_ROOT: process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image") });
if (!image.ok) { console.error(`no verified tools image: ${image.reason}`); process.exit(2); }

const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { if (n === ".git") return []; const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".sol") ? [p] : []; });
const files = walk(clone).map((p) => ({ path: relative(clone, p), content: readFileSync(p) }));
const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
type J = Record<string, any>;
const inv = JSON.parse(readFileSync(join(RUN, "investigations.json"), "utf8")) as J; const rep = JSON.parse(readFileSync(join(RUN, "reproduction.json"), "utf8")) as J;
const anchorOf = new Map<string, J>(); for (const i of inv.items as J[]) for (const h of i.hypotheses as J[]) anchorOf.set(h.hypothesis_id, i.anchor);
const reasonOf = new Map<string, string>(); for (const t of rep.author_step.tests as J[]) if (t.hypothesis_id) reasonOf.set(t.hypothesis_id, String(t.reason ?? ""));
const byAnchor = new Map<string, { anchor: J; frozen: Array<{ hypothesis_id: string; outcome: string; code: string | null; reason: string }> }>();
for (const r of rep.validate_step.results as J[]) {
  const a = anchorOf.get(r.hypothesis_id); if (!a || a.class !== "access-control") continue;
  const k = [a.file, a.contract, a.function].join("\u0000");
  (byAnchor.get(k) ?? byAnchor.set(k, { anchor: a, frozen: [] }).get(k)!).frozen.push({ hypothesis_id: r.hypothesis_id, outcome: r.outcome, code: r.code ?? null, reason: reasonOf.get(r.hypothesis_id) ?? "" });
}
const rows: J[] = [];
for (const { anchor, frozen } of [...byAnchor.values()].sort((x, y) => `${x.anchor.file}${x.anchor.function}`.localeCompare(`${y.anchor.file}${y.anchor.function}`))) {
  const c = await runCandidate({ files, anchor: { file: anchor.file, contract: anchor.contract, function: String(anchor.function).replace(/\(.*$/, "") }, cls: "access-control", image });
  rows.push({ anchor: { file: anchor.file, contract: anchor.contract, function: anchor.function }, frozen, candidate: { status: c.status, abstention: c.abstention ?? null, would_be: c.would_be, anchor_signature: c.anchor_signature, arguments: c.arguments, test_sha256: c.test_sha256, tools_verified: c.tools_verified, raw_output_sha256: c.raw_output_sha256 } });
  console.log(`${anchor.contract}.${anchor.function}: frozen ${frozen.map((f) => f.code ?? f.outcome).join("/")} -> candidate ${c.status}${c.would_be ? ` (${c.would_be.outcome}, ${c.would_be.code})` : c.abstention ? ` (${c.abstention.code})` : ""}`);
}
const tookParams = rows.filter((r) => (r.frozen as J[]).some((f) => /takes parameters/.test(f.reason)));
writeFileSync(OUT, `${JSON.stringify({
  label: "DEVELOPMENT MEASUREMENT of a candidate template; never evidence; nothing adjudicated", candidate: CANDIDATE_AC_ROLE_2, repository: "crytic/not-so-smart-contracts", commit: COMMIT,
  frozen_preregistration_digest: preregistrationDigest(), rules: { path: "eval/dev/template-candidate-ac-role-2/RULES.md", sha256: sha(join(ROOT, "eval/dev/template-candidate-ac-role-2/RULES.md")) },
  inputs: ["investigations.json", "reproduction.json"].map((f) => ({ path: `docs/research-runs/local-real-run-3/${f}`, sha256: sha(join(RUN, f)) })),
  summary: { anchors: rows.length, frozen_attempts: rows.reduce((n, r) => n + (r.frozen as J[]).length, 0), anchors_frozen_abstained_for_parameters: tookParams.length,
    of_those_now_measured: tookParams.filter((r) => r.candidate.status === "measured").length, candidate_measured: rows.filter((r) => r.candidate.status === "measured").length,
    candidate_would_be: Object.fromEntries(["supports", "weakens", "inconclusive"].map((o) => [o, rows.filter((r) => r.candidate.would_be?.outcome === o).length])),
    candidate_abstentions: Object.entries(rows.filter((r) => r.candidate.status !== "measured").reduce((m: Record<string, number>, r) => { const k = String(r.candidate.abstention?.code); m[k] = (m[k] ?? 0) + 1; return m; }, {})).map(([code, n]) => ({ code, n })) },
  rows }, null, 1)}\n`);
console.log(`written: ${relative(ROOT, OUT)}`);
