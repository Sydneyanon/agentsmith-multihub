/**
 * B10 development qualification of T-RE-CALLBACK@2 (registry 3: T-RE-CALLBACK@1 plus constructor arguments) over the SAME 86 N-13
 * reentrancy cases as the registry-2 qualification (qualify.ts, plan qualification-plan.md). Plan: eval/brief/B10/qualification-3-plan.md.
 *
 * Runs ONLY the candidate runner `runTemplateReproduction3` (candidate-3.ts), which is `runTemplateReproduction2` with registry 3's author
 * and derivation: the verified tools image of AGENTSMITH_TOOLS_ROOT and the in-process tool host (tool-host/register.js), compile with the
 * pinned solc, author from anchor + class + ABI only, forge TWICE offline, derive (two runs that differ are `non_deterministic`). The case
 * builder below is qualify.ts's, copied byte for byte (importing qualify.ts would run its command line); the case list is also checked
 * against the registry-2 result (same case ids, order and source sha256) before anything runs. Development data only; descriptive; not a rate.
 *
 *   npx tsx eval/brief/B10/qualify-3.ts cases      # print the case list (no tools)
 *   AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image npx tsx eval/brief/B10/qualify-3.ts run
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { reGuard, reTransfer } from "../../../scripts/calibration/mutate.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const LIB = "/root/.cache/agentsmith-library/entries";
const OUT_RAW = join(ROOT, "eval/brief/B10/qualification-3-raw");
const OUT = join(ROOT, "eval/brief/B10/qualification-3-result.json");
const PRIOR = join(ROOT, "eval/brief/B10/qualification-result.json");
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

type Control = { id: string; class: string; kind: string; from_entry: string; vulnerable_sha256: string; fixed_sha256: string; included: boolean; compile: unknown };
type Case = { case_id: string; side: "vulnerable" | "fixed"; entry: string; kind: string | null; control_ids: string[]; n13_included: boolean; anchor: { file: string; contract: string; function: string }; text: string; sha256: string };

/** the contract (or library) declared last at or before the labelled line: the one enclosing it */
function contractAt(text: string, line: number): string {
  let cur: string | null = null;
  for (const l of text.split("\n").slice(0, line)) { const m = /^\s*(?:contract|library)\s+(\w+)/.exec(l); if (m) cur = m[1]!; }
  if (!cur) throw new Error("no contract before the labelled line");
  return cur;
}

export function cases(): Case[] {
  const labels = (JSON.parse(readFileSync(join(ROOT, "eval/brief/N-11/labels.json"), "utf8")) as { labels: Record<string, { lines: number[]; functions: string[] }> }).labels;
  const controls = (JSON.parse(readFileSync(join(ROOT, "eval/brief/N-13/controls.json"), "utf8")) as { controls: Control[] }).controls.filter((c) => c.class === "reentrancy");
  const entries = [...new Set(controls.map((c) => c.from_entry))].sort();
  const out: Case[] = [];
  for (const e of entries) {
    const v = readFileSync(join(LIB, e, "vulnerable.sol"), "utf8"); const label = labels[e]!;
    const cs = controls.filter((c) => c.from_entry === e);
    for (const c of cs) if (sha(v) !== c.vulnerable_sha256) throw new Error(`${e}: vulnerable sha256 differs from controls.json`);
    const anchor = { file: "R.sol", contract: contractAt(v, label.lines[0]!), function: label.functions[0]! };
    out.push({ case_id: `vuln:${e}`, side: "vulnerable", entry: e, kind: null, control_ids: cs.map((c) => c.id), n13_included: cs.some((c) => c.included), anchor, text: v, sha256: sha(v) });
    for (const c of cs) {
      const f = c.kind === "RE-GUARD" ? reGuard(v, label) : c.kind === "RE-TRANSFER" ? reTransfer(v) : null;
      if (!f) throw new Error(`${c.id}: mutation did not regenerate`);
      if (sha(f.text) !== c.fixed_sha256) throw new Error(`${c.id}: regenerated twin sha256 differs from controls.json`);
      out.push({ case_id: c.id, side: "fixed", entry: e, kind: c.kind, control_ids: [c.id], n13_included: c.included, anchor, text: f.text, sha256: sha(f.text) });
    }
  }
  return out;
}

type Prior = { case_id: string; side: string; source_sha256: string; status: string; outcome: string | null; code: string | null; effect_tier: string | null; observations: Record<string, boolean | null> | null };
const priorResults = (): Prior[] => (JSON.parse(readFileSync(PRIOR, "utf8")) as { results: Prior[] }).results;

/** the case list must equal the registry-2 qualification's: same ids, same order, same source sha256 */
function checkSameCases(cs: Case[]): void {
  const p = priorResults();
  const a = cs.map((c) => `${c.case_id}\t${c.sha256}`); const b = p.map((r) => `${r.case_id}\t${r.source_sha256}`);
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error("the case list differs from the registry-2 qualification's");
}

async function run(): Promise<void> {
  await import("../../../apps/api/src/engine/tools/tool-host/register.js");
  const { verifiedTools } = await import("../../../apps/api/src/engine/tools/tools-image.js");
  const { runTemplateReproduction3 } = await import("../../../apps/api/src/engine/reproduction/candidate-3.js");
  const { REGISTRY_3_SHA256, preregistrationDigest3 } = await import("../../../apps/api/src/engine/reproduction/registry-3.js");
  const tools = verifiedTools();
  if (!tools.ok || process.getuid?.() !== 0 || !tools.forgeStdSrc) { console.error("[AgentSmith] tools image or sandbox unavailable:", JSON.stringify({ ok: tools.ok, uid: process.getuid?.(), forgeStd: tools.ok ? !!tools.forgeStdSrc : null })); process.exit(2); }
  const cs = cases(); checkSameCases(cs); mkdirSync(OUT_RAW, { recursive: true });
  const prior = new Map(priorResults().map((r) => [r.case_id, r]));
  const t0 = Date.now(); const results: Array<Record<string, unknown>> = [];
  for (const c of cs) {
    const s = Date.now();
    const r = await runTemplateReproduction3({ files: [{ path: c.anchor.file, content: Buffer.from(c.text) }], anchor: c.anchor, cls: "reentrancy", image: tools });
    const dir = join(OUT_RAW, c.case_id.replace(/[^A-Za-z0-9._-]/g, "_")); mkdirSync(dir, { recursive: true });
    const raw = r.rawOutputs.map((o, i) => { const p = join(dir, `forge-run-${i + 1}.txt`); writeFileSync(p, o); return p.slice(ROOT.length + 1); });
    if (r.test) writeFileSync(join(dir, "harness.t.sol"), r.test.content);
    const rec = { case_id: c.case_id, side: c.side, entry: c.entry, kind: c.kind, control_ids: c.control_ids, n13_included: c.n13_included, source_sha256: c.sha256, anchor: c.anchor,
      status: r.status, outcome: r.derived?.outcome ?? null, code: r.derived?.code ?? r.abstention?.code ?? (r.failure ? r.failure.code : null), effect_tier: r.derived?.effectTier ?? null,
      observations: r.derived?.observations ?? null, abstention: r.abstention ?? null, failure: r.failure ?? null, forge_runs: r.forge?.runs.length ?? 0, tools_verified: r.forge?.verified ?? null,
      solc: r.compile && "solc" in r.compile ? r.compile.solc : null, test_sha256: r.author.test_sha256, template: r.author.template,
      constructor_args: (r.author.facts_used?.["constructor_args"] as unknown) ?? null,
      raw_output_sha256: r.forge?.runs.map((x) => x.raw_output_sha256) ?? [], raw_outputs: raw, wall_ms: Date.now() - s };
    writeFileSync(join(dir, "record.json"), `${JSON.stringify(rec, null, 1)}\n`);
    results.push(rec);
    console.log(`[AgentSmith] ${c.case_id} ${r.status} ${rec.outcome ?? "-"} ${rec.code ?? "-"} ${rec.wall_ms}ms`);
  }
  const key = (x: { status: string; outcome: string | null; code: string | null; effect_tier: string | null }) => `${x.status}/${x.outcome ?? "-"}/${x.code ?? "-"}/${x.effect_tier ?? "-"}`;
  const diff = results.map((r) => { const p = prior.get(r["case_id"] as string)!; const now = key(r as never); const was = key(p);
    return { case_id: r["case_id"], side: r["side"], registry_2: was, registry_3: now, changed: was !== now, observations_changed: JSON.stringify(p.observations) !== JSON.stringify(r["observations"]) }; });
  writeFileSync(OUT, `${JSON.stringify({ schema: "agentsmith-b10-qualification-3/1", label: "development data only; descriptive qualification; not a recall or false-alarm rate; not evidence; not sealed",
    registry_3_sha256: REGISTRY_3_SHA256, preregistration_digest_3: preregistrationDigest3(), tools_lock_sha256: tools.lockSha256, started_utc: new Date(t0).toISOString(), wall_ms: Date.now() - t0,
    results, diff_vs_registry_2: diff }, null, 1)}\n`);
}

const cmd = process.argv[2];
if (cmd === "cases") { const cs = cases(); checkSameCases(cs); for (const c of cs) console.log([c.case_id, c.side, c.kind ?? "-", `${c.anchor.contract}.${c.anchor.function}`, c.n13_included ? "included" : "NOT-included", c.sha256].join("\t")); }
else if (cmd === "run") void run().catch((e) => { console.error(e); process.exit(1); });
else { console.error("usage: qualify-3.ts cases | run"); process.exit(64); }
