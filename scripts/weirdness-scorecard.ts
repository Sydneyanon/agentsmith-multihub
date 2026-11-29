/**
 * Weirdness v0 measurement (preregistered at 552f4d5, apps/api/src/engine/weirdness/PREREGISTRATION.md). Reads the demo outputs of the
 * crytic and smartbugs runs, runs the rules in PURE mode on N2 (eval/dev) and N3 (forge-std), and writes the per-engine contribution
 * scorecard. Nothing here changes a rule; it only counts.
 *
 *   npx tsx scripts/weirdness-scorecard.ts --crytic <clone> --smartbugs <clone> --forge-std <dir> [--out docs/research-runs/weirdness-v0]
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { ProgramIndex } from "../apps/api/src/analysis/solidity/index.js";
import { buildProtocolModel } from "../apps/api/src/analysis/solidity/protocol-model.js";
import { buildSharedModel } from "../apps/api/src/analysis/solidity/shared-model.js";
import { weirdnessQuestions, type Question } from "../apps/api/src/engine/weirdness/rules.js";

const arg = (n: string, d?: string) => { const i = process.argv.indexOf(`--${n}`); const v = i >= 0 ? process.argv[i + 1] : d; if (v === undefined) { console.error(`--${n} is required`); process.exit(2); } return v; };
const OUT = resolve(arg("out", "docs/research-runs/weirdness-v0"));
const CRYTIC = resolve(arg("crytic")); const SMARTBUGS = resolve(arg("smartbugs")); const FORGE_STD = resolve(arg("forge-std"));
const J = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const solFiles = (root: string, under = ""): Array<{ path: string; text: string }> => {
  const out: Array<{ path: string; text: string }> = [];
  const walk = (d: string) => { for (const n of readdirSync(d).sort()) { const p = join(d, n); if (n === ".git") continue; if (statSync(p).isDirectory()) walk(p); else if (n.endsWith(".sol")) out.push({ path: relative(root, p), text: readFileSync(p, "utf8") }); } };
  walk(join(root, under)); return out;
};
const pure = (sources: Array<{ path: string; text: string }>) => {
  const pm = buildProtocolModel(sources); const sm = buildSharedModel(sources, pm, { snapshot: { repository: "local/pure", commit_sha: "0".repeat(40), manifest_sha256: "0".repeat(64) }, dependencies: null });
  return weirdnessQuestions({ sources, shared: sm.doc, sharedSha256: sm.sha256, base: pm.model });
};
const fnName = (f: string) => f.replace(/\(.*$/s, "").replace(/^.*\./, "");

type Lead = { engine: "structural" | "slither" | "apex" | "weirdness"; id: string; contract: string; fn: string; file: string; cls: string; rule?: string; strength?: string;
  supportsCross: boolean; supportsSame: boolean; weakened: boolean; reproduced: "supports" | "weakens" | "measurement_fired" | "measurement_not_fired" | "abstained" | "not_attempted"; relation?: string };
const CROSS: Record<Lead["engine"], (evaluator: string) => boolean> = {
  structural: (e) => e === "foundry-forge", slither: (e) => e.startsWith("execution-challenge-") || e === "reentrancy-execution-validator" || e === "foundry-forge",
  weirdness: (e) => e === "foundry-forge", apex: () => false,
};

function runLeads(dir: string, apex: boolean): Lead[] {
  const hyps = J(join(dir, "hypotheses.json")).items as Array<{ id: string; generator: { id: string }; family: string; evaluations: Array<{ evaluator_id: string; outcome: string }>; evidence: Array<{ path: string }> }>;
  const rec = J(join(dir, "records.json")).step_outputs;
  const anchor = new Map<string, { contract: string; function: string; class: string; file: string }>();
  for (const k of ["analyze_structure", "slither_scan"]) for (const e of rec[k]?.lead_keys ?? []) anchor.set(e.hypothesis_id, { contract: e.anchor.contract, function: e.anchor.function, class: e.anchor.class, file: e.facts.file });
  // a run whose shared model was not stored records no Slither lead keys: fall back to the step's own lead list (class, contract, function, file)
  for (const l of rec["slither_scan"]?.leads ?? []) if (!anchor.has(l.hypothesisId)) anchor.set(l.hypothesisId, { contract: l.contract, function: l.function, class: l.class, file: l.file });
  const w = J(join(dir, "weirdness.json"));
  const wq = new Map<string, { question: Question; investigation: { relation: string } }>((w.questions_step.output.questions as Array<{ hypothesis_id: string; question: Question; investigation: { relation: string } }>).map((r) => [r.hypothesis_id, r]));
  const fo = new Map<string, { attempted: boolean; status?: string; derived?: { outcome: string; code: string } | null }>((w.challenge_step.output.foundry as Array<{ hypothesis_id: string }>).map((f) => [f.hypothesis_id, f as never]));
  const out: Lead[] = [];
  for (const h of hyps) {
    const engine = h.generator.id === "weirdness-rules" ? "weirdness" : h.generator.id === "slither" ? "slither" : "structural";
    const ev = h.evaluations ?? [];
    const base = { supportsCross: ev.some((e) => e.outcome === "supports" && CROSS[engine](e.evaluator_id)), supportsSame: ev.some((e) => e.outcome === "supports" && !CROSS[engine](e.evaluator_id) && e.evaluator_id !== "no-independent-validator"), weakened: ev.some((e) => e.outcome === "weakens" || e.outcome === "contradicts") };
    if (engine === "weirdness") {
      const r = wq.get(h.id)!; const q = r.question; const f = fo.get(h.id);
      const d = f?.derived; const reproduced: Lead["reproduced"] = !f?.attempted ? "not_attempted" : !d ? "abstained" : d.outcome === "supports" ? "supports" : d.outcome === "weakens" ? "weakens" : d.outcome === "measurement" ? (d.code === "oracle_fired" ? "measurement_fired" : "measurement_not_fired") : "abstained";
      out.push({ engine, id: h.id, contract: q.contract.replace(/@.*$/, ""), fn: q.function, file: q.file, cls: q.class, rule: q.rule, strength: q.strength, ...base, supportsCross: base.supportsCross || reproduced === "supports", weakened: base.weakened || reproduced === "weakens", reproduced, relation: r.investigation.relation });
    } else {
      const a = anchor.get(h.id); if (!a) continue;
      out.push({ engine, id: h.id, contract: a.contract.replace(/@.*$/, ""), fn: fnName(a.function), file: a.file, cls: a.class, ...base, reproduced: "not_attempted" });
    }
  }
  if (apex) {
    const ap = J(join(dir, "apex-shadow.json"));
    const items = (ap.step.output.would_be_hypotheses ?? ap.record?.payload?.result?.would_be_hypotheses ?? []) as Array<{ claim: string; contract: string; spans: Array<{ file: string }> }>;
    for (const x of items) { const m = /^([A-Za-z0-9_]+)\.([A-Za-z0-9_]+):/.exec(x.claim); if (m) out.push({ engine: "apex", id: `apex:${m[1]}.${m[2]}`, contract: m[1]!, fn: m[2]!, file: x.spans[0]?.file ?? "", cls: "apex-invariant", supportsCross: false, supportsSame: false, weakened: false, reproduced: "not_attempted" }); }
  }
  return out;
}

// stage-4 reproduction of local-real-run-2 (same repository, same commit; template reproduction was not re-run for the other engines here)
const RUN2_REPRO: Array<{ engine: Lead["engine"]; fn: string; reproduced: Lead["reproduced"] }> = [
  { engine: "structural", fn: "SecureAuction.withdraw", reproduced: "supports" }, { engine: "slither", fn: "SecureAuction.withdraw", reproduced: "supports" },
  { engine: "structural", fn: "CEOThrone.Stake", reproduced: "weakens" }, { engine: "apex", fn: "Overflow.add", reproduced: "measurement_fired" }, { engine: "apex", fn: "CEOThrone.withdraw", reproduced: "measurement_not_fired" },
];

const P = new Set(["SecureAuction.withdraw", "Overflow.add"]);
const N1 = new Set(["Overflow.safe_add", "Reentrance.withdrawBalance_fixed", "Reentrance.withdrawBalance_fixed_2", "Reentrance.addToBalance", "SecureAuction.bid"]);
const DEV_FILES = new Set(["denial_of_service/auction.sol", "integer_overflow/integer_overflow_1.sol", "reentrancy/Reentrancy.sol"]);
const key = (l: { contract: string; fn: string }) => `${l.contract}.${l.fn}`;

type Card = { found: number; functions: number; unique: number; unique_functions: string[]; survived_cross: number; corroborated_same_substrate: number; weakened: number; reproduced: string; noise: number; on_target?: number; by_rule?: Record<string, number> };
function card(set: Lead[], all: Lead[], engine: Lead["engine"], noiseOf: (l: Lead) => boolean, onTarget?: (l: Lead) => boolean): Card {
  const mine = set.filter((l) => l.engine === engine); const others = new Set(all.filter((l) => l.engine !== engine).map(key));
  const uniq = mine.filter((l) => !others.has(key(l)));
  const att = mine.filter((l) => l.reproduced !== "not_attempted"); const rep = att.filter((l) => l.reproduced === "supports" || l.reproduced === "measurement_fired");
  const by_rule: Record<string, number> = {}; if (engine === "weirdness") for (const l of mine) by_rule[l.rule!] = (by_rule[l.rule!] ?? 0) + 1;
  return { found: mine.length, functions: new Set(mine.map(key)).size, unique: uniq.length, unique_functions: [...new Set(uniq.map(key))].sort(), survived_cross: mine.filter((l) => l.supportsCross).length,
    corroborated_same_substrate: mine.filter((l) => l.supportsSame).length, weakened: mine.filter((l) => l.weakened).length, reproduced: `${rep.length}/${att.length}`, noise: mine.filter(noiseOf).length,
    ...(onTarget ? { on_target: mine.filter(onTarget).length } : {}), ...(engine === "weirdness" ? { by_rule } : {}) };
}

// ---------------------------------------------------------------- crytic (P, N1, H1)
const crytic = runLeads(join(OUT, "crytic"), true);
for (const r of RUN2_REPRO) for (const l of crytic) if (l.engine === r.engine && key(l) === r.fn && l.reproduced === "not_attempted") { l.reproduced = r.reproduced; if (r.reproduced === "supports") l.supportsCross = true; if (r.reproduced === "weakens") l.weakened = true; }
const inDev = (l: Lead) => DEV_FILES.has(l.file); const engines: Lead["engine"][] = ["structural", "slither", "apex", "weirdness"];
const pSet = crytic.filter((l) => P.has(key(l))); const n1Set = crytic.filter((l) => N1.has(key(l))); const h1 = crytic.filter((l) => !inDev(l));
const cryticCards = {
  P: Object.fromEntries(engines.map((e) => [e, card(pSet, crytic, e, (l) => l.weakened)])),
  N1: Object.fromEntries(engines.map((e) => [e, card(n1Set, crytic, e, () => true)])),
  H1: Object.fromEntries(engines.map((e) => [e, card(h1, crytic, e, (l) => l.weakened)])),
};

// ---------------------------------------------------------------- smartbugs (H2), ground truth vulnerabilities.json (opened only now)
const truth = J(join(SMARTBUGS, "vulnerabilities.json")) as Array<{ path: string; vulnerabilities: Array<{ lines: number[]; category: string }> }>;
const vulnLines = new Map(truth.map((t) => [t.path, t.vulnerabilities.flatMap((v) => v.lines)]));
const sbSources = solFiles(SMARTBUGS, "dataset"); const ix = new ProgramIndex(sbSources);
const range = new Map<string, Array<[number, number]>>();
for (const c of ix.contracts.values()) for (const f of [...c.functions, ...c.modifiers]) { const k = `${c.file}|${c.name.replace(/@.*$/, "")}.${f.name || f.kind}`; (range.get(k) ?? range.set(k, []).get(k)!).push([f.startLine, f.endLine]); }
const onTargetSB = (l: Lead) => { const lines = vulnLines.get(l.file) ?? []; return (range.get(`${l.file}|${key(l)}`) ?? []).some(([a, b]) => lines.some((n) => n >= a && n <= b)); };
const sb = runLeads(join(OUT, "smartbugs"), false);
const cat = (l: Lead) => l.file.split("/")[1] ?? "?";
const sbAll = Object.fromEntries((["structural", "slither", "weirdness"] as const).map((e) => [e, card(sb, sb, e, (l) => l.weakened || !onTargetSB(l), onTargetSB)]));
const sbByCat: Record<string, Record<string, Card>> = {};
for (const c of [...new Set(sb.map(cat))].sort()) sbByCat[c] = Object.fromEntries((["structural", "slither", "weirdness"] as const).map((e) => [e, card(sb.filter((l) => cat(l) === c), sb, e, (l) => l.weakened || !onTargetSB(l), onTargetSB)]));
const sbW = sb.filter((l) => l.engine === "weirdness");
const sbRule: Record<string, { questions: number; on_target: number; unique: number; unique_on_target: number }> = {};
const sbOthers = new Set(sb.filter((l) => l.engine !== "weirdness").map(key));
for (const l of sbW) { const r = (sbRule[l.rule!] ??= { questions: 0, on_target: 0, unique: 0, unique_on_target: 0 }); r.questions++; const ot = onTargetSB(l); const u = !sbOthers.has(key(l)); if (ot) r.on_target++; if (u) r.unique++; if (u && ot) r.unique_on_target++; }
// documented vulnerable functions found by ANY engine, and the ones only Weirdness reached (the combination effect)
const vulnFns = new Set<string>(); for (const [k, rs] of range) { const [file, fn] = k.split("|") as [string, string]; const lines = vulnLines.get(file) ?? []; if (rs.some(([a, b]) => lines.some((n) => n >= a && n <= b))) vulnFns.add(`${file}|${fn}`); }
const reached = (e: Lead["engine"][]) => new Set(sb.filter((l) => e.includes(l.engine) && onTargetSB(l)).map((l) => `${l.file}|${key(l)}`));
const before = reached(["structural", "slither"]); const after = reached(["structural", "slither", "weirdness"]);

// ---------------------------------------------------------------- N2 (eval/dev) and N3 (forge-std), pure mode
const labels = J("eval/dev/labels.json") as Array<{ contract: string; function: string; vulnerable: boolean }>;
const dev = pure(solFiles("eval/dev", "contracts").map((s) => ({ path: s.path, text: s.text })));
const negDev = new Set(labels.filter((l) => !l.vulnerable).map((l) => `${l.contract}.${l.function}`)); const posDev = new Set(labels.filter((l) => l.vulnerable).map((l) => `${l.contract}.${l.function}`));
const fstd = pure(solFiles(FORGE_STD, "src"));
const brief = (q: Question) => ({ rule: q.rule, strength: q.strength, function: q.function_id, file: q.file, line: q.line, question: q.question });

const W = (set: Lead[]) => set.filter((l) => l.engine === "weirdness");
const scorecard = {
  preregistration: "552f4d504500bf6fe36c5e85cb1c8eff6c59735e",
  crytic: { cards: cryticCards, weirdness_questions: W(crytic).map((l) => ({ set: P.has(key(l)) ? "P" : N1.has(key(l)) ? "N1" : inDev(l) ? "dev" : "H1", rule: l.rule, strength: l.strength, function: key(l), file: l.file, relation: l.relation, supportsCross: l.supportsCross, supportsSame: l.supportsSame, weakened: l.weakened, reproduced: l.reproduced })) },
  N2_eval_dev: { questions: dev.questions.length, on_negative: dev.questions.filter((q) => negDev.has(`${q.contract}.${q.function}`)).map(brief), on_positive: dev.questions.filter((q) => posDev.has(`${q.contract}.${q.function}`)).map(brief), other: dev.questions.filter((q) => !negDev.has(`${q.contract}.${q.function}`) && !posDev.has(`${q.contract}.${q.function}`)).map(brief), vulnerable_labelled: posDev.size },
  N3_forge_std: { files: solFiles(FORGE_STD, "src").length, questions: fstd.questions.map(brief) },
  H2_smartbugs: { cards: sbAll, by_category: sbByCat, weirdness_by_rule: sbRule, documented_vulnerable_functions: vulnFns.size, reached_by_structural_slither: before.size, reached_with_weirdness: after.size,
    only_weirdness: [...after].filter((x) => !before.has(x)).sort(),
    noise_ratio_weirdness: sbW.length ? sbW.filter((l) => l.weakened || !onTargetSB(l)).length / sbW.length : null,
    unique_on_target_weirdness: sbW.filter((l) => onTargetSB(l) && !sbOthers.has(key(l))).length },
};
writeFileSync(join(OUT, "scorecard.json"), JSON.stringify(scorecard, null, 1) + "\n");
const row = (name: string, c: Card) => `| ${name} | ${c.found} | ${c.unique} | ${c.survived_cross} | ${c.corroborated_same_substrate} | ${c.reproduced} | ${c.weakened} | ${c.noise}${c.on_target !== undefined ? ` | ${c.on_target}` : ""} |`;
for (const [set, cards] of Object.entries(cryticCards)) { console.log(`\n${set}`); for (const e of engines) console.log(row(e, (cards as Record<string, Card>)[e]!)); }
console.log("\nH2"); for (const e of ["structural", "slither", "weirdness"]) console.log(row(e, sbAll[e]!));
console.log(JSON.stringify({ sbRule, vulnFns: vulnFns.size, before: before.size, after: after.size, only: scorecard.H2_smartbugs.only_weirdness, noise: scorecard.H2_smartbugs.noise_ratio_weirdness, uniqOn: scorecard.H2_smartbugs.unique_on_target_weirdness }, null, 0));
console.log(JSON.stringify({ N2: { q: dev.questions.length, neg: scorecard.N2_eval_dev.on_negative, pos: scorecard.N2_eval_dev.on_positive.length, other: scorecard.N2_eval_dev.other.length }, N3: scorecard.N3_forge_std }, null, 0));
