/**
 * B10 development qualification of T-RE-CALLBACK@1 (registry 2) over the N-13 reentrancy controls. Plan: eval/brief/B10/qualification-plan.md.
 *
 * Runs ONLY the existing candidate runner, exactly as registry-2.test.ts's real-forge test does: `runTemplateReproduction2` (candidate-2.ts)
 * with the verified tools image of AGENTSMITH_TOOLS_ROOT and the in-process tool host (tool-host/register.js). The runner compiles with the
 * pinned solc, authors the harness from anchor + class + ABI only, runs forge TWICE offline and derives (the two runs must agree, else
 * `non_deterministic`). Development data only; descriptive; not a rate.
 *
 *   npx tsx eval/brief/B10/qualify.ts cases        # print the frozen case list (no tools)
 *   AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image npx tsx eval/brief/B10/qualify.ts run
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { reGuard, reTransfer } from "../../../scripts/calibration/mutate.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const LIB = "/root/.cache/agentsmith-library/entries";
const OUT_RAW = join(ROOT, "eval/brief/B10/qualification-raw");
const OUT = join(ROOT, "eval/brief/B10/qualification-result.json");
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

async function run(): Promise<void> {
  await import("../../../apps/api/src/engine/tools/tool-host/register.js");
  const { verifiedTools } = await import("../../../apps/api/src/engine/tools/tools-image.js");
  const { runTemplateReproduction2 } = await import("../../../apps/api/src/engine/reproduction/candidate-2.js");
  const { REGISTRY_2_SHA256, preregistrationDigest2 } = await import("../../../apps/api/src/engine/reproduction/registry-2.js");
  const tools = verifiedTools();
  if (!tools.ok || process.getuid?.() !== 0 || !tools.forgeStdSrc) { console.error("[AgentSmith] tools image or sandbox unavailable:", JSON.stringify({ ok: tools.ok, uid: process.getuid?.(), forgeStd: tools.ok ? !!tools.forgeStdSrc : null })); process.exit(2); }
  const cs = cases(); mkdirSync(OUT_RAW, { recursive: true });
  const t0 = Date.now(); const results: unknown[] = [];
  for (const c of cs) {
    const s = Date.now();
    const r = await runTemplateReproduction2({ files: [{ path: c.anchor.file, content: Buffer.from(c.text) }], anchor: c.anchor, cls: "reentrancy", image: tools });
    const dir = join(OUT_RAW, c.case_id.replace(/[^A-Za-z0-9._-]/g, "_")); mkdirSync(dir, { recursive: true });
    const raw = r.rawOutputs.map((o, i) => { const p = join(dir, `forge-run-${i + 1}.txt`); writeFileSync(p, o); return p.slice(ROOT.length + 1); });
    if (r.test) writeFileSync(join(dir, "harness.t.sol"), r.test.content);
    const rec = { case_id: c.case_id, side: c.side, entry: c.entry, kind: c.kind, control_ids: c.control_ids, n13_included: c.n13_included, source_sha256: c.sha256, anchor: c.anchor,
      status: r.status, outcome: r.derived?.outcome ?? null, code: r.derived?.code ?? r.abstention?.code ?? (r.failure ? r.failure.code : null), effect_tier: r.derived?.effectTier ?? null,
      observations: r.derived?.observations ?? null, abstention: r.abstention ?? null, failure: r.failure ?? null, forge_runs: r.forge?.runs.length ?? 0, tools_verified: r.forge?.verified ?? null,
      solc: r.compile && "solc" in r.compile ? r.compile.solc : null, test_sha256: r.author.test_sha256, template: r.author.template, raw_output_sha256: r.forge?.runs.map((x) => x.raw_output_sha256) ?? [], raw_outputs: raw, wall_ms: Date.now() - s };
    writeFileSync(join(dir, "record.json"), `${JSON.stringify(rec, null, 1)}\n`);
    results.push(rec);
    console.log(`[AgentSmith] ${c.case_id} ${r.status} ${rec.outcome ?? "-"} ${rec.code ?? "-"} ${rec.wall_ms}ms`);
  }
  writeFileSync(OUT, `${JSON.stringify({ schema: "agentsmith-b10-qualification/1", label: "development data only; descriptive qualification; not a recall or false-alarm rate; not sealed",
    registry_2_sha256: REGISTRY_2_SHA256, preregistration_digest_2: preregistrationDigest2(), tools_lock_sha256: tools.lockSha256, started_utc: new Date(t0).toISOString(), wall_ms: Date.now() - t0, results }, null, 1)}\n`);
}

const cmd = process.argv[2];
if (cmd === "cases") for (const c of cases()) console.log([c.case_id, c.side, c.kind ?? "-", `${c.anchor.contract}.${c.anchor.function}`, c.n13_included ? "included" : "NOT-included", c.sha256].join("\t"));
else if (cmd === "run") void run().catch((e) => { console.error(e); process.exit(1); });
else { console.error("usage: qualify.ts cases | run"); process.exit(64); }
