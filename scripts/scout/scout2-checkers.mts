// SCOUT-2 checkers: cheap, no-AI signals on a whole project, written BEFORE any scout answer exists and never read by a scout.
// Their only use is to tag anomaly items afterwards (scripts/scout/scout2_lib.py tag_entries); they never remove an item.
//
//   AGENTSMITH_TOOLS_ROOT=<image> npx tsx scripts/scout/scout2-checkers.mts <universe.json> <closures root> <project dir> <out.json> \
//        [--no-rules] [--rules-tools medusa[,echidna]] [--max-contracts N]
//
// <universe.json> and <closures root> come from scripts/scout/engines-universe.mts (SCOUT-1, unchanged): one unit per in-scope file.
//   Slither   per unit, exactly the Phase B collector's call (scripts/scout/phase-b-collect.mts): runSlither through the verified tools
//             image, C3/C4 sandbox, offline, with the unit's closure and remappings and SLITHER_TIME_CAP_MS. Every detection is kept.
//   RULES-1   per non-abstract contract declared in an in-scope file: selectRules (apps/api/src/engine/fuzz-rules/select.ts) on the
//             project's surface; when the constructor binds and at least one rule applies, runRules (run.ts, DEFAULT_CAMPAIGN) with
//             those rules and the chosen tools (default Medusa only: the cheap one). Contracts are taken in scope order, at most
//             --max-contracts (default 40) per project.
// Output: per-unit Slither state, per-contract rule selection and verdicts, and a flat `signals` list:
//   {tool: "slither", id: <detector>, impact, confidence, file, lines, function, effect: "confirm" | "none"}
//       effect is "confirm" for impact High or Medium, "none" otherwise (kept for the record);
//   {tool: "rules", id: <rule>, class, verdict, contract, file, function, line, effect: "confirm" | "kill" | "none"}
//       one per function the rule bound (role, entry or surface action): broken -> confirm, held -> kill, error -> none.
// Nothing here reads a finding, a scout answer or a known location. Tool binaries run only through the runners; none by hand.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const W = new URL("../..", import.meta.url).pathname;
const args = process.argv.slice(2);
const flag = (n: string) => args.includes(n);
const opt = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const pos: string[] = [];
for (let i = 0; i < args.length; i++) { if (args[i]!.startsWith("--")) { if (args[i] !== "--no-rules") i++; } else pos.push(args[i]!); }
const [uniF, root, projDir, outF] = pos;
if (!outF) { console.error("usage: scout2-checkers.mts <universe.json> <closures root> <project dir> <out.json> [--no-rules] [--rules-tools medusa] [--max-contracts N]"); process.exit(2); }
const { verifyToolsImage, toolsImageId } = await import(`${W}/apps/api/src/engine/tools/tools-image.ts`);
await import(`${W}/apps/api/src/engine/tools/tool-host/register.ts`);
const { runSlither } = await import(`${W}/apps/api/src/engine/tools/slither.ts`);
const { SLITHER_TIME_CAP_MS } = await import(`${W}/scripts/brain-cycle/engines.ts`);
const { indexProject, loadSurface } = await import(`${W}/apps/api/src/engine/fuzz-rules/surface.ts`);
const { selectRules } = await import(`${W}/apps/api/src/engine/fuzz-rules/select.ts`);
const { runRules, DEFAULT_CAMPAIGN } = await import(`${W}/apps/api/src/engine/fuzz-rules/run.ts`);

const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() ?? "");
if (!image.ok) throw new Error("tools image not verified");
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const errText = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 300);
const uni = JSON.parse(readFileSync(uniF, "utf8")) as { contest: string; units: any[]; unresolved: any[] };
const out: any = { schema: "agentsmith-scout-2-checkers/1", contest: uni.contest, tools_image_id: toolsImageId(image), started_at: new Date().toISOString(),
  slither: [], unresolved: uni.unresolved, rules: [], signals: [] };
const signals: any[] = out.signals;

// ---- Slither, per in-scope unit (the collector's call)
for (const u of uni.units) {
  const rec = JSON.parse(readFileSync(join(W, u.closure), "utf8")) as { files: Array<{ path: string; sha256: string }> };
  const files = rec.files.map((f) => { const buf = readFileSync(join(root, u.id, f.path)); if (sha(buf) !== f.sha256) throw new Error(`${u.id}: ${f.path} sha256 differs`); return { path: f.path, buf }; });
  const main = files.find((f) => f.path === u.main)!;
  const row: any = { unit: u.id, file: u.project_path, main: u.main };
  const t = Date.now();
  try {
    const r: any = await runSlither({ files: [{ path: main.path, content: main.buf }], dependencyFiles: files.filter((f) => f !== main).map((f) => ({ path: f.path, content: f.buf })),
      remappings: u.remappings, image, slitherBin: image.slitherBin, solcBin: "", timeoutMs: SLITHER_TIME_CAP_MS });
    if (!r.ok) Object.assign(row, { state: "abstained", reason: r.failure.code, detail: String(r.failure.detail ?? "").slice(0, 300) });
    else {
      const comp = (r.compilations ?? []).map((c: any) => ({ path: c.path, solc: c.solc, outcome: c.outcome }));
      const bad = comp.filter((c: any) => c.outcome !== "compiled");
      if (bad.length) Object.assign(row, { state: "abstained", reason: bad.map((c: any) => c.outcome).join(","), compilations: comp });
      else {
        Object.assign(row, { state: "ran", compilations: comp, raw_sha256: r.rawOutputSha256, detections: r.detections.length });
        for (const d of r.detections) {
          const fnEl = d.elements.find((e: any) => e.type === "function");
          for (const e of d.elements) {
            if (!e.file || !e.lines?.length || !["function", "node"].includes(e.type)) continue;
            signals.push({ tool: "slither", id: d.check, impact: d.impact, confidence: d.confidence, unit: u.id, file: e.file,
              lines: [Math.min(...e.lines), Math.max(...e.lines)], function: e.type === "function" ? e.name : (fnEl?.name ?? ""),
              effect: ["High", "Medium"].includes(d.impact) ? "confirm" : "none" });
          }
        }
      }
    }
  } catch (e) { Object.assign(row, { state: "failed", reason: errText(e) }); }
  row.seconds = Math.round((Date.now() - t) / 100) / 10;
  out.slither.push(row);
  console.error(`[scout2-checkers] slither ${u.project_path}: ${row.state}${row.detections !== undefined ? ` (${row.detections})` : ""} ${row.seconds}s`);
}

// ---- RULES-1, per contract declared in an in-scope file
if (!flag("--no-rules")) {
  const tools = (opt("--rules-tools") ?? "medusa").split(",") as Array<"medusa" | "echidna">;
  const maxC = Number(opt("--max-contracts") ?? 40);
  let idx: any = null;
  try { idx = indexProject(projDir); } catch (e) { out.rules_error = errText(e); }
  const scope = uni.units.map((u) => u.project_path as string).concat(uni.unresolved.map((x: any) => x.file));
  const decl: Array<{ file: string; contract: string }> = [];
  for (const f of scope) {
    if (!existsSync(join(projDir, f))) continue;
    const src = readFileSync(join(projDir, f), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
    for (const m of src.matchAll(/(^|\n)\s*(abstract\s+)?(contract|library|interface)\s+([A-Za-z_]\w*)/g)) if (!m[2] && m[3] === "contract") decl.push({ file: f, contract: m[4]! });
  }
  for (const { file, contract } of idx ? decl.slice(0, maxC) : []) {
    const row: any = { contract, file };
    try {
      const s = loadSurface(projDir, contract, file, idx);
      const sel = selectRules(s);
      const app = sel.selections.filter((x: any) => x.applicable);
      row.constructor_error = "error" in sel.ctor ? sel.ctor.error : null;
      row.applicable = app.map((x: any) => x.rule);
      if (!app.length || row.constructor_error) { row.state = app.length ? "constructor-unbound" : "no-rule-applies"; out.rules.push(row); continue; }
      const bound = new Map<string, any[]>(app.map((x: any) => [x.rule, [...Object.values(x.roles).map((r: any) => r.fn), ...x.entries.map((e: any) => e.fn), ...x.surface]]));
      const res: any = await runRules({ projectDir: projDir, contract, file, rules: row.applicable, tools, campaign: DEFAULT_CAMPAIGN, log: () => {} });
      row.state = "ran"; row.solc = res.solc;
      row.runs = res.runs.map((r: any) => ({ rule: r.rule, class: r.class, tool: r.tool, verdict: r.verdict, ms: r.duration_ms, counterexample: r.counterexample, error: r.error }));
      for (const r of res.runs) {
        const seen = new Set<string>();
        for (const fn of bound.get(r.rule) ?? []) {
          const k = `${fn.file}:${fn.name}`; if (seen.has(k)) continue; seen.add(k);
          signals.push({ tool: "rules", id: r.rule, class: r.class, rules_tool: r.tool, verdict: r.verdict, contract, file: fn.file, function: fn.name, line: fn.line,
            effect: r.verdict === "broken" ? "confirm" : r.verdict === "held" ? "kill" : "none" });
        }
      }
    } catch (e) { row.state = "failed"; row.reason = errText(e); }
    out.rules.push(row);
    console.error(`[scout2-checkers] rules ${file}:${contract}: ${row.state} ${(row.applicable ?? []).join(",")}`);
  }
}
out.finished_at = new Date().toISOString();
writeFileSync(outF, JSON.stringify(out, null, 1) + "\n");
const n = (e: string) => signals.filter((s) => s.effect === e).length;
console.log(JSON.stringify({ contest: uni.contest, units: uni.units.length, slither_ran: out.slither.filter((x: any) => x.state === "ran").length,
  rules_ran: out.rules.filter((x: any) => x.state === "ran").length, signals: signals.length, confirm: n("confirm"), kill: n("kill") }));
