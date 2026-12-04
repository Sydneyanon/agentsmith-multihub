// Brain over the recovered contracts (development material, never a frozen Stage 5 set): behaviour features, retrieval measurement,
// per-contract hypotheses with provenance, engine comparison against the written account's class, and cross-contract lessons.
// Pure reads of local files. usage (from wt-s4): npx tsx ../recover/brain-overnight.mts $PWD ../recover/flat-index.json ../recover/run5-all.json ../overnight/knowledge-919.json ../overnight/brain-overnight.json
import { readFileSync, writeFileSync } from "node:fs"; import { createHash } from "node:crypto";
const [W, ixP, runP, knP, outP] = process.argv.slice(2) as [string, string, string, string, string];
const M = await import(`${W}/scripts/brain-cycle/stage4/memory.ts`);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const ix = JSON.parse(readFileSync(ixP, "utf8")) as any[]; const run = JSON.parse(readFileSync(runP, "utf8")) as Record<string, any>;
const kn = new Map((JSON.parse(readFileSync(knP, "utf8")).accounts as any[]).map((a) => [a.entry, a]));
// Library class (as recorded) -> the engine bug classes that would count as "raised the account's class". Documented mapping, coarse on purpose.
const CLASS_MAP: Record<string, string[]> = {
  reentrancy: ["reentrancy"], "access-control": ["access-control", "tx-origin", "unprotected-function", "arbitrary-send", "delegatecall", "uninitialized-state"],
  arithmetic: ["arithmetic", "integer-overflow"], "price-manipulation": ["price-manipulation", "oracle"], "arbitrary-call": ["arbitrary-call", "arbitrary-send", "delegatecall", "unchecked-call"],
  "signature-replay": ["signature-replay", "signature"], "bad-randomness": ["bad-randomness", "weak-randomness"], initializer: ["initializer", "uninitialized-state", "access-control"],
  "input-validation": ["input-validation"], "token-accounting": ["token-accounting", "arithmetic"], "business-logic": [], unclassified: [], "front-running": ["front-running"],
};
const cases: any[] = []; const records: any[] = [];
for (const x of ix) {
  const key = `${x.entry}/${x.target}`; const r = run[key]; const a = kn.get(x.entry);
  const text = readFileSync(x.path, "utf8"); const path = `contracts/${x.entry}__${x.target}.sol`;
  let beh: any; try { beh = M.behaviourOf(path, text); } catch (e) { beh = { status: "not_computed", reason: String(e).slice(0, 80), features: [] }; }
  const cls = a?.plan?.library_class ?? "unclassified";
  cases.push({ id: key, entry: x.entry, class: cls, code_sha256: x.sha256, behaviour: beh.features, words: M.wordsOf(text) });
  if (!r) { records.push({ id: key, entry: x.entry, state: "engines_not_run_yet" }); continue; }
  const want = CLASS_MAP[cls] ?? [];
  const raisedBy: Record<string, string[]> = { structural: r.structural?.classes ?? [], slither: r.slither?.classes ?? [], apex: r.apex?.classes ?? [] };
  const matching = Object.fromEntries(Object.entries(raisedBy).map(([k, v]) => [k, v.filter((c) => want.includes(c))]));
  const ran = Object.fromEntries(["structural", "slither", "weirdness", "apex", "foundry"].map((k) => [k, r[k]?.state ?? "missing"]));
  const s5 = Object.entries(r.stage5 ?? {}).filter(([, v]: any) => v.outcome === "supports").map(([k]) => k);
  const anyMatch = Object.values(matching).some((v) => v.length);
  const hypothesis = !want.length ? { kind: "no_engine_class_for_account_class", text: `the account class '${cls}' has no engine class; engines can only produce leads, never coverage`, status: "untestable_by_current_engines" }
    : anyMatch ? { kind: "engine_lead_matches_account", text: `${Object.entries(matching).filter(([, v]) => v.length).map(([k, v]) => `${k}:${v.join("+")}`).join(", ")} raised the account class '${cls}'`, status: r.foundry?.outcome === "supports" || s5.length ? "reproduced_by_foundry_check_required" : "suspected_not_reproduced" }
    : { kind: "blind_spot", text: `no engine raised the account class '${cls}' (raised: ${Object.entries(raisedBy).map(([k, v]) => `${k}=${v.join("+") || "-"}`).join(" ")})`, status: "missed" };
  records.push({ id: key, entry: x.entry, contract: x.contract, class: cls, code_sha256: x.sha256, behaviour: beh.features, ran, raised: raisedBy, matching, weirdness_questions: r.weirdness?.questions ?? null,
    foundry: r.foundry, stage5_supports: s5, hypothesis, account_root_cause: a?.account?.root_cause_text ?? null, poc_primitives: a?.derived?.poc_attack_primitives ?? [],
    provenance: { flat_sha256: x.sha256, run_record_sha256: sha(JSON.stringify(r)), knowledge: "knowledge-919.json", rules: "brain-overnight/1 (CLASS_MAP in this file)", parser_derived: ["behaviour", "poc_primitives", "account_root_cause"] } });
}
// retrieval: does behaviour similarity find a contract from the same account class better than random? (dedup of near-duplicates on)
const scored = cases.filter((c) => c.class !== "unclassified" && c.behaviour.length);
const retrieval = M.scoreRetrieval(scored, scored, 5, true);
// cross-contract lessons
const done = records.filter((r) => r.hypothesis);
const byClass: Record<string, Record<string, number>> = {};
for (const r of done) { const k = r.class; byClass[k] ??= {}; byClass[k][r.hypothesis.kind] = (byClass[k][r.hypothesis.kind] ?? 0) + 1; }
const prim: Record<string, Record<string, number>> = {};
for (const r of done) for (const p of r.poc_primitives) { prim[p] ??= {}; prim[p][r.hypothesis.kind] = (prim[p][r.hypothesis.kind] ?? 0) + 1; }
const engineState: Record<string, Record<string, number>> = {};
for (const r of done) for (const [e, s] of Object.entries(r.ran)) { engineState[e] ??= {}; engineState[e][s as string] = (engineState[e][s as string] ?? 0) + 1; }
const lessons = {
  contracts_with_engine_results: done.length,
  hypothesis_kinds: done.reduce((m: any, r) => ((m[r.hypothesis.kind] = (m[r.hypothesis.kind] ?? 0) + 1), m), {}),
  by_account_class: byClass, by_poc_primitive: prim, engine_states: engineState,
  foundry_supports: done.filter((r) => r.foundry?.outcome === "supports").map((r) => r.id),
  stage5_supports: done.filter((r) => r.stage5_supports.length).map((r) => ({ id: r.id, candidates: r.stage5_supports, class: r.class })),
  retrieval: { queries: retrieval.queries, k: retrieval.k, behaviour_precision: retrieval.behaviour_precision, words_precision: retrieval.words_precision, random_precision: retrieval.random_precision, behaviour_hit1: retrieval.behaviour_hit1, words_hit1: retrieval.words_hit1 },
  caveats: ["the account class is the DeFiHackLabs label as imported; it is not an independent label", "behaviour features and PoC primitives are parser-derived and not independent of each other",
    "a raised class is a lead, not a vulnerability; only a Foundry or candidate 'supports' with controls is a reproduction", "recovered contracts are development material and never enter a frozen Stage 5 set"],
};
writeFileSync(outP, JSON.stringify({ schema: "agentsmith-brain-overnight/1", lessons, records }, null, 1));
console.log(JSON.stringify(lessons, null, 1).slice(0, 4000));
