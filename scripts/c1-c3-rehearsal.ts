/**
 * LOCAL rehearsal of C1 (one shared protocol model, read by hash), C2 (shared lead identity) and C3 (dependency acquisition) on REAL
 * records of a DISPOSABLE database (never production), with controlled, self-authored fixtures:
 *
 *   acquire_repository -> acquire_dependencies -> analyze_structure -> slither_scan -> challenge_leads -> build_dossier -> apex_shadow
 *
 * Nothing is fetched from the network: a loopback GitHub stand-in serves local git repositories to the production GitHubSource. Slither is
 * a STAND-IN printing authored output (labelled in the record). APEX is the unchanged engine, eligible only because the fixture is served
 * as the approved repository, commit and scope; the production eligibility check is not changed. No model is called, no tool is installed.
 *
 *   TEST_DATABASE_URL=postgres://user@127.0.0.1:5432/postgres npx tsx scripts/c1-c3-rehearsal.ts [outDir]
 *
 * Prints the record of the run and saves it: <outDir>/c1-c3-rehearsal-record.json (everything, read back from the database),
 * c1-c3-rehearsal-summary.txt (what is printed) and c1-c3-rehearsal-dossier.md (the dossier of the main run).
 *
 * --screenshots <dir> (needs `npm run build` first, and Chromium): the same rehearsal, then the hub is served over the SAME records and
 * the coordination panels of the Operations view are captured (C3.1): the shared model, engine consumption, shared investigations,
 * dependencies and state labels of the main run, the engines of the run whose compiler stage abstained, and a phone-width view. The
 * coordination document each picture was taken from is saved beside them. Pictures are element or clipped shots at scale 1.
 */
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Page } from "playwright-core";
import { runC1C3Demonstration, type DemoRecord } from "../apps/api/src/integration/c1c3-demo.js";
import { migratedTestDatabase } from "../apps/api/src/integration/harness.js";
import { launchBrowser, startCoordinationDemo, type CoordinationDemo } from "./hub-demo.js";

process.env.NODE_ENV = "test"; // the loopback stand-in for GitHub is refused outside the test environment
if (!process.env.TEST_DATABASE_URL) { console.error("TEST_DATABASE_URL is required (a loopback Postgres; the rehearsal creates and drops its own database)"); process.exit(2); }
const args = process.argv.slice(2);
const shotsAt = args.indexOf("--screenshots");
const shotsDir = shotsAt >= 0 ? resolve(args[shotsAt + 1] ?? "docs/research-runs/screenshots/c3-1") : null;
const outDir = resolve(args.find((a, i) => !a.startsWith("--") && (shotsAt < 0 || i !== shotsAt + 1)) ?? "docs/research-runs/c1-c3-rehearsal");
mkdirSync(outDir, { recursive: true });

const lines: string[] = [];
const say = (s = "") => { lines.push(s); console.log(s); };
const short = (h: string | null | undefined) => (h ? `${h.slice(0, 16)}…` : "none");

function print(r: DemoRecord): void {
  say("C1-C3 REHEARSAL (controlled fixtures, disposable database)");
  say(`fixtures: ${r.fixtures}`); say(`slither:  ${r.slither}`); say(`apex:     ${r.apex}`);
  say(`run ${r.run.id}: ${r.run.repository}@${r.run.commit} -> ${r.run.status}`);
  for (const s of r.run.steps) say(`  ${s.sequence} ${s.step.padEnd(22)} ${s.status.padEnd(10)} ${s.result ?? ""}`);

  say(); say("1. THE SHARED PROTOCOL MODEL (built once, by structural analysis)");
  say(`   sha256 ${r.shared_model.sha256}`); say(`   base (P1-P3, unchanged) ${r.shared_model.base_sha256}`); say(`   schema ${r.shared_model.schema}`);
  for (const [k, v] of Object.entries(r.shared_model.sections)) say(`   ${k.padEnd(22)} ${v}`);
  say(`   facts: ${Object.entries(r.shared_model.facts).map(([k, v]) => `${k}=${v}`).join(", ")}`);
  for (const n of r.shared_model.not_computed) say(`   NOT COMPUTED ${n.section}: ${n.reason}`);
  say(`   example fact (state): ${JSON.stringify(r.shared_model.example_facts["state"])}`);

  say(); say("2-3. THE MODEL HASH EACH ENGINE READ");
  for (const [who, m] of Object.entries(r.model_hash_read_by)) say(`   ${who.padEnd(42)} ${m.sha256 ?? "none"}  (${m.read})${m.detail ? ` ${JSON.stringify(m.detail)}` : ""}`);
  say(`   all consumers read the same model: ${r.all_consumers_read_the_same_model}`);
  say(`   slither stand-in: remappings passed ${JSON.stringify(r.slither_stage.remappings_passed)}; ${r.slither_stage.dependency_files} dependency source file(s) written; dependency source on disk: ${r.slither_stage.dependency_source_on_disk}`);
  say(`   slither stand-in arguments: ${r.slither_stage.arguments_seen[0] ?? "none"}`);
  say(`   apex shadow: ${r.apex_shadow.status}; label "${r.apex_shadow.label}"; report ${short(r.apex_shadow.report_sha256)}; hypotheses written by APEX: ${r.apex_shadow.hypotheses_written}`);

  const inv = (title: string, i: DemoRecord["shared_hypothesis"]) => {
    say(); say(title);
    if (!i) { say("   (none)"); return; }
    say(`   lead key ${i.lead_key}`); say(`   anchor ${JSON.stringify(i.anchor)}`);
    say(`   ${i.contributions.length} hypotheses, ONE investigation; generator families ${i.generator_families.join(" + ")}; independent generation: ${i.independent_generation}; assessment: ${i.assessment}`);
    for (const c of i.contributions) {
      say(`   - generator ${c.generator} | family ${c.analysis_family} | step ${c.produced_by_step} | hypothesis ${c.hypothesis_id}`);
      say(`       cites ${c.evidence.map((e) => `${e.path}:${e.lines} (${e.role})`).join(", ")}`);
      for (const e of c.evaluations) say(`       evaluated by ${e.evaluator} | family ${e.analysis_family} | ${e.outcome} | ${e.relation} to its generator, ${e.relation_to_investigation} to the investigation`);
    }
    say(`   corroboration: ${JSON.stringify(i.corroboration)}`);
    for (const c of i.contradictions) say(`   CONTRADICTION ${c.kind} (${c.families}): ${c.for.engine} (${c.for.analysis_family}) ${c.for.stance}  <->  ${c.against.engine} (${c.against.analysis_family}) ${c.against.stance}`);
  };
  inv("4-5. ONE SHARED HYPOTHESIS, TWO ENGINES, EVIDENCE KEPT APART", r.shared_hypothesis);
  inv("5. THE CONTRADICTION CASE (both sides kept)", r.contradiction_case);
  say(`   dossier: ${r.dossier.entries} hypotheses listed, counted as ${r.dossier.investigations} investigations (step output: leads=${r.dossier.step_output_leads}, hypotheses=${r.dossier.step_output_hypotheses})`);
  say(`   independence (0016, unchanged): ${r.independence.self_evaluation_refused}`);

  say(); say("5b. IDENTITY (key scheme 2): WHAT WAS MERGED, WHAT WAS NOT, AND WHY");
  say(`   scheme ${r.identity.key_scheme}; resolver ${r.identity.resolver}; recorded by ${Object.entries(r.identity.lead_key_scheme_recorded_by).map(([k, v]) => `${k}=${v ?? "none"}`).join(", ")}`);
  if (r.shared_hypothesis) say(`   merged investigation: mechanism ${JSON.stringify(r.shared_hypothesis.identity.mechanism)}; pointers ${r.shared_hypothesis.identity.pointers.map((p) => `${p.file}:${p.line}`).join(", ")} (pointers are not the identity)`);
  if (r.uncertain_case) { say(`   NOT merged: ${r.uncertain_case.contributions[0]?.generator} function-level lead in ${r.uncertain_case.anchor?.contract}.${r.uncertain_case.anchor?.function}: identity ${r.uncertain_case.identity.status} (${r.uncertain_case.identity.unresolved_reasons[0] ?? ""})`);
    for (const rel of r.uncertain_case.relationships) say(`   RELATIONSHIP ${rel.relationship} (${rel.rule}): ${rel.reason}`); }
  for (const d of r.identity.decisions) say(`   DECISION ${d.decision}${d.relationship ? `/${d.relationship}` : ""} by rule ${d.rule}: ${d.hypothesis_ids.length} hypotheses; snapshot commit ${d.provenance.commit_sha.slice(0, 12)}, model ${d.provenance.model_sha256 ? d.provenance.model_sha256.slice(0, 12) : "none"}`);
  say(`   decisions recorded in the build_dossier step output: ${r.identity.step_output_decisions}; summary ${JSON.stringify({ merged: r.investigation_summary.merged, unresolved_identity: r.investigation_summary.unresolved_identity, legacy_scheme_1: r.investigation_summary.legacy_scheme_1, related_pairs: r.investigation_summary.related_pairs, uncertain_pairs: r.investigation_summary.uncertain_pairs })}`);

  const c = r.dossier.coverage;
  say(); say("5c. DOSSIER COVERAGE (never complete while anything is open)");
  say(`   status ${c.status.toUpperCase()} (${c.schema}); sources ${c.sources.discovered} discovered, ${c.sources.analysed} analysed; imports ${c.imports.total} (${c.imports.in_snapshot} in the snapshot, ${c.imports.from_dependencies} in acquired dependencies, ${c.imports.unresolved.length} unresolved)`);
  say(`   dependencies ${c.dependencies.status}: ${c.dependencies.resolved.length} resolved, ${c.dependencies.unresolved.length} unresolved ${JSON.stringify(c.dependencies.unresolved_by_reason)}`);
  say(`   not modelled by the structural analysis: ${c.unsupported_features.total} ${JSON.stringify(c.unsupported_features.by_feature)}`);
  for (const p of c.partial_because) say(`   PARTIAL BECAUSE ${p.code} (${p.count}): ${p.detail}`);

  say(); say("6. LIMITATION RECORDS");
  say(`   dependency manifest digest ${r.dependencies.digest} (blob ${short(r.dependencies.blob_sha256)})`);
  for (const d of r.dependencies.records) say(`   ${d.path.padEnd(40)} ${d.status.padEnd(22)} pin ${d.pinned_commit ? `${d.pinned_commit.slice(0, 12)}… (${d.pin_established_by})` : "NONE"}${d.status === "acquired" ? ` tree ${d.tree_sha!.slice(0, 12)}… manifest ${short(d.manifest_sha256)}` : ""}`);
  for (const l of r.dependencies.limitations) say(`   LIMITATION ${l.code} [${l.subject}]: ${l.reason}`);
  for (const p of r.dependencies.packages) say(`   package ${p.name}: ${p.status}${p.pin_established_by ? ` (${p.pin_established_by}, ${p.version})` : ""}`);
  const u = r.unsupported_features;
  say(`   unsupported features, predicted by the model (${u.predicted.epistemic}): ${JSON.stringify(u.predicted.by_feature)}`);
  if (u.gate.status === "computed") { say(`   unsupported features, observed by APEX's fidelity gate (${u.gate.provenance.reported_by}-reported, report ${short(u.gate.provenance.report_sha256)}): ${JSON.stringify(u.gate.by_feature)}`);
    say(`   prediction vs gate: both ${JSON.stringify(u.gate.predicted_and_observed)}; gate only ${JSON.stringify(u.gate.observed_not_predicted)}; predicted only ${JSON.stringify(u.gate.predicted_not_observed)}`);
    for (const a of u.gate.abstentions.slice(0, 3)) say(`   APEX ABSTAINED ${a.feature} at ${a.at} (${a.contract}.${a.function}): ${a.why.slice(0, 140)}`); }
  else say(`   fidelity gate: NOT COMPUTED: ${u.gate.reason}`);
  if (r.blocked_run) { say(`   second project (${r.blocked_run.repository}): slither ${r.blocked_run.slither_status}: ${JSON.stringify(r.blocked_run.abstention)}`);
    for (const i of r.blocked_run.unresolved_imports) say(`   UNRESOLVED IMPORT ${i.path}: ${i.reason}`); say(`   its dossier coverage: ${r.blocked_run.dossier_coverage_status}`); }

  say(); say("REPRODUCIBILITY AND IDENTITY ACROSS SNAPSHOTS");
  say(`   second run of the same parent commit: ${JSON.stringify(r.reproducibility)}`);
  if (r.cross_snapshot) { say(`   lead ${short(r.cross_snapshot.lead_key)} occurs at: ${r.cross_snapshot.occurrences.map((o) => `${o.commit_sha.slice(0, 8)} by ${o.generator}`).join("; ")}`); say(`   ${r.cross_snapshot.note}`); }
  if (r.continuity) { say(`   continuity at the other commit: ${JSON.stringify(r.continuity.leads.reduce<Record<string, number>>((m, l) => ({ ...m, [l.status]: (m[l.status] ?? 0) + 1 }), {}))}; disappeared ${r.continuity.disappeared.length}; compared with ${r.continuity.snapshots_compared} earlier snapshot(s)`);
    say(`   ${r.continuity.ordering}`); }
}

/** C3.1: the coordination panels of the hub over the rehearsal's own records. Element or clipped shots at scale 1, to keep the files small. */
async function screenshots(demo: CoordinationDemo, dir: string): Promise<void> {
  mkdirSync(dir, { recursive: true });
  const browser = await launchBrowser();
  const getJson = async (path: string) => (await fetch(`${demo.base}${path}`, { headers: { authorization: `Bearer ${demo.token}` } })).json();
  try {
    const open = async (p: Page, runId: string) => {
      await p.goto(`${demo.base}/hub/#/operations?run=${runId}`);
      await p.reload(); // a same-URL navigation keeps the old page: reload so every panel is fetched now
      await p.waitForSelector(".coord-grid .coord-states-panel", { timeout: 60_000 });
      await p.waitForFunction(() => !document.querySelector(".state-loading"), undefined, { timeout: 60_000 });
      // the decorative matrix-rain canvas only adds PNG noise; hidden through CSSOM (CSP-safe), nothing else on the page changes
      await p.evaluate(() => { document.querySelectorAll<HTMLElement>(".matrix-rain, .topbar, .tabbar").forEach((c) => c.style.setProperty("display", "none")); }); // and the sticky bars, which a full-page clip would paint over the panel
    };
    const shot = async (p: Page, name: string, selector: string, maxHeight = 1500) => {
      const el = (await p.$(selector))!; await el.scrollIntoViewIfNeeded();
      const box = (await el.boundingBox())!; const path = join(dir, `${name}.png`);
      const top = await p.evaluate((sel) => document.querySelector(sel)!.getBoundingClientRect().top + window.scrollY, selector);
      await p.screenshot({ path, fullPage: true, clip: { x: Math.max(0, box.x - 4), y: Math.max(0, top - 4), width: box.width + 8, height: Math.min(box.height + 8, maxHeight) } });
      console.log(`${name}.png ${Math.round(statSync(path).size / 1024)} KiB${box.height + 8 > maxHeight ? ` (first ${maxHeight} px of ${Math.round(box.height)}; the rest is in the saved coordination document)` : ""}`);
    };
    const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    await context.addInitScript((t) => sessionStorage.setItem("agentsmith.hub.token", t), demo.token);
    const page = await context.newPage();
    page.on("pageerror", (e) => console.error(`page error: ${e.message}`));
    await open(page, demo.runId);
    // a string, not a function: tsx would wrap a named inner helper in __name, which the page does not define
    await page.evaluate(`(() => { for (const d of document.querySelectorAll(".coord-model details, .coord-engines-panel details")) d.open = true; })()`);
    await shot(page, "c3-1-shared-model", ".coord-model");
    await shot(page, "c3-1-engine-consumption", ".coord-engines-panel", 1700);
    // the merged investigation (two engines, one root-cause statement) and the function-level lead that stays apart, both opened
    await page.evaluate(`(() => { const want = ${JSON.stringify([demo.record.shared_hypothesis?.investigation_id ?? "", demo.record.uncertain_case?.investigation_id ?? ""])};
      const list = document.querySelector(".coord-invs"); const items = [...list.children];
      for (const id of want.reverse()) { const li = items.find((x) => x.getAttribute("data-investigation") === id); if (li) { list.prepend(li); for (const d of li.querySelectorAll("details")) d.open = true; } } })()`);
    await shot(page, "c3-1-shared-investigations", ".coord-investigations", 2300);
    await shot(page, "c3-1-dependencies", ".coord-dependencies", 1900);
    await shot(page, "c3-1-operational-states", ".coord-states-panel", 1900);
    // the run whose compiler stage abstained and which has no APEX stage: "Abstained" and "Did not run"
    await open(page, demo.blockedRunId);
    await shot(page, "c3-1-engines-abstained-and-did-not-run", ".coord-engines-panel", 1700);
    await shot(page, "c3-1-dependencies-blocked-run", ".coord-dependencies", 1500);
    await context.close();
    // a phone, to show the layout holds at 390 px
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    await phone.addInitScript((t) => sessionStorage.setItem("agentsmith.hub.token", t), demo.token);
    const pp = await phone.newPage();
    await open(pp, demo.runId);
    await shot(pp, "c3-1-phone-390-shared-model", ".coord-model", 1700);
    await shot(pp, "c3-1-phone-390-engines", ".coord-engines-panel", 1700);
    await phone.close();
    // the exact documents behind the pictures (no token in them: only stored records)
    const docs = { main_run: await getJson(`/v1/research/runs/${demo.runId}/coordination`), blocked_run: await getJson(`/v1/research/runs/${demo.blockedRunId}/coordination`) };
    const json = JSON.stringify({ note: "GET /v1/research/runs/:id/coordination as shown in the pictures of this directory: stored records of a disposable database, controlled fixtures, Slither stand-in output", ...docs }, null, 1);
    if (json.includes(demo.token)) throw new Error("a secret appeared in a captured response");
    writeFileSync(join(dir, "c3-1-coordination-records.json"), json);
    console.log(`c3-1-coordination-records.json ${Math.round(json.length / 1024)} KiB`);
  } finally { await browser.close(); }
}

function save(record: DemoRecord, dossierMarkdown: string): void {
  print(record);
  writeFileSync(join(outDir, "c1-c3-rehearsal-record.json"), JSON.stringify(record, null, 2) + "\n");
  writeFileSync(join(outDir, "c1-c3-rehearsal-summary.txt"), lines.join("\n") + "\n");
  writeFileSync(join(outDir, "c1-c3-rehearsal-dossier.md"), dossierMarkdown);
  console.log(`\nsaved to ${outDir}: c1-c3-rehearsal-record.json, c1-c3-rehearsal-summary.txt, c1-c3-rehearsal-dossier.md`);
}

if (shotsDir) {
  // the hub is served over the rehearsal's own database, so the pictures and the printed record are of the SAME records
  const demo = await startCoordinationDemo();
  try { save(demo.record, demo.dossierMarkdown); await screenshots(demo, shotsDir); console.log(`screenshots in ${shotsDir}`); } finally { await demo.close(); }
} else {
  const db = await migratedTestDatabase();
  try { const { record, dossierMarkdown } = await runC1C3Demonstration(db); save(record, dossierMarkdown); } finally { await db.drop(); }
}
