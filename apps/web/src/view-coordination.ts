import { h } from "./dom.js";
import { chip, empty, mono, panel } from "./components.js";
import { exactTime, shortHash } from "./format.js";
import type { CoordDependency, CoordEngine, CoordEvidence, CoordInvestigation, CoordStateLabel, RunCoordination } from "./types.js";
import type { Tone } from "./vocab.js";

/**
 * Coordination panels of the Operations view (development only), from GET /v1/research/runs/:id/coordination. Every value shown is a
 * stored record or the literal words "not recorded" with the reason; there is no percentage on this part of the page, and nothing is
 * coloured green unless the record itself says so.
 * Wording rules kept here:
 *  - an engine with no finished step in this run reads "Did not run"; it is never shown as operational;
 *  - support by an evaluator of the generator's own analysis family reads "same-family corroboration (NOT independent)". The word
 *    "confirmation" is only ever used to say that there is none;
 *  - the APEX shadow is labelled a measurement on its row, and is never listed under evidence.
 */
const NOT_RECORDED = "not recorded";
const words = (s: string) => s.replace(/_/g, " ");
const list = (title: string, n: number | null, items: Array<Node | null>, open = false) => h("details", { class: "coord-list", open }, h("summary", { class: "small" }, n === null ? title : `${title} (${n})`), h("ul", { class: "rows small" }, ...items.filter((x): x is Node => x !== null)));
const hash = (v: string | null | undefined, n = 16) => (v && v !== "not_recorded" ? mono(`${shortHash(v, n)}…`) : h("span", { class: "muted" }, NOT_RECORDED));

const EPISTEMIC_TONE: Record<string, Tone> = { parsed: "grey", derived: "cyan", verified: "green", unknown: "amber" };
export function sharedModelCard(c: RunCoordination): HTMLElement {
  const m = c.shared_model;
  if (!m.recorded) return panel("Shared protocol model", [empty("Not recorded", m.reason.replace(/^not recorded: /, ""))], { class: "ops-panel coord-panel coord-model" });
  if (!m.available) return panel("Shared protocol model", [h("p", { class: "issue issue-error" }, chip("not available", "red"), ` recorded hash `, hash(m.sha256), `: ${m.reason}`)], { class: "ops-panel coord-panel coord-model" });
  const counts = Object.entries(m.fact_counts);
  return panel("Shared protocol model", [
    h("dl", { class: "kv small coord-kv" },
      h("dt", {}, "identity"), h("dd", {}, mono(m.schema), " · sha256 ", mono(m.sha256), h("span", { class: "muted" }, ` · ${m.verified_on_read}`)),
      h("dt", {}, "base model"), h("dd", {}, "sha256 ", mono(m.base_sha256), h("span", { class: "muted" }, " · named by hash, not copied")),
      h("dt", {}, "repository"), h("dd", {}, m.repository),
      h("dt", {}, "sealed snapshot"), h("dd", {}, "commit ", mono(m.snapshot.commit_sha), " · manifest ", mono(`${shortHash(m.snapshot.manifest_sha256, 16)}…`), " ",
        m.snapshot.matches_sealed_snapshot ? chip("is the run's sealed snapshot", "green") : chip("NOT the run's sealed snapshot", "red")),
      h("dt", {}, "created"), h("dd", {}, `${m.created_at ? exactTime(m.created_at) : NOT_RECORDED} · built once by ${m.built_by} · `, m.derived_by === "api" ? chip("derived by the API", "green") : chip("reported by the worker", "amber")),
      h("dt", {}, "inputs"), h("dd", {}, `${m.inputs} source files, each with its content hash · dependency manifest `, m.dependency_manifest_digest ? mono(`${shortHash(m.dependency_manifest_digest, 16)}…`) : h("span", { class: "muted" }, "none (no dependency stage)"))),
    h("div", { class: "coord-facts" }, h("p", { class: "small" }, h("strong", {}, "Facts by their own status"), h("span", { class: "muted" }, " (counts; a parsed or derived fact is not thereby understood)")),
      h("ul", { class: "legend legend-inline coord-counts" }, ...counts.map(([k, v]) => h("li", {}, chip(k, EPISTEMIC_TONE[k] ?? "grey"), h("strong", {}, ` ${v}`))))),
    h("p", { class: "muted small" }, m.fact_provenance),
    h("ul", { class: "rows small coord-sections" }, ...m.sections.map((s) => h("li", { class: "row-static", "data-section": s.key },
      h("span", { class: "row-main" }, h("strong", {}, words(s.key)),
        s.status === "computed"
          ? h("span", { class: "muted" }, `${s.provenance?.analysis ?? "?"} · ${s.provenance?.method ?? ""}${s.facts ? ` · facts: ${Object.entries(s.facts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`).join(", ") || "none"}` : s.in_base.length ? ` · facts are the base model's ${s.in_base.join(", ")}` : ""}`)
          : h("span", { class: "muted" }, `reason: ${s.reason}`)),
      s.status === "computed" ? chip(`computed · ${s.epistemic}`, EPISTEMIC_TONE[s.epistemic ?? "grey"] ?? "grey") : chip("not computed", "amber")))),
    m.not_computed.length ? list("Not computed, with reasons", m.not_computed.length, m.not_computed.map((n) => h("li", {}, h("strong", {}, n.section), h("span", { class: "muted" }, `: ${n.reason}`))), true) : null,
  ].filter((x) => x !== null) as HTMLElement[], { class: "ops-panel coord-panel coord-model" });
}

const RAN: Record<string, { label: string; tone: Tone }> = {
  did_not_run: { label: "Did not run", tone: "grey" }, queued: { label: "Queued", tone: "grey" }, running: { label: "Running", tone: "cyan" }, completed: { label: "Completed", tone: "green" },
  abstained: { label: "Abstained", tone: "violet" }, refused: { label: "Refused", tone: "amber" }, failed: { label: "Failed", tone: "red" },
};
function engineRow(e: CoordEngine): HTMLElement {
  const ran = RAN[e.ran] ?? { label: e.ran, tone: "grey" as Tone };
  const match = e.model.matches_sealed_model;
  return h("li", { class: `coord-engine engine-${e.ran}`, "data-engine": e.id },
    h("div", { class: "coord-engine-head" }, h("strong", {}, e.label), chip(ran.label, ran.tone),
      e.basis === "api_derived" ? chip("derived by the API", "green") : e.basis === "worker_reported" ? chip("reported by the worker", "amber") : null),
    h("p", { class: "muted small" }, e.ran_basis),
    h("dl", { class: "kv small coord-kv" },
      h("dt", {}, e.model.relation === "builds" ? "model built" : "model consumed"), h("dd", {}, hash(e.model.consumed_sha256 === "not_recorded" ? null : e.model.consumed_sha256, 20)),
      h("dt", {}, "input matches the sealed model"), h("dd", {}, match === true ? chip("yes", "green") : match === false ? chip("NO", "red") : h("span", { class: "muted" }, NOT_RECORDED), h("span", { class: "muted" }, ` · ${e.model.detail}`)),
      h("dt", {}, "result"), h("dd", {}, e.result)),
    e.limitations.length ? list("Limitations", e.limitations.length, e.limitations.map((l) => h("li", {}, l))) : h("p", { class: "muted small" }, `Limitations: ${NOT_RECORDED}.`),
    h("p", { class: "metric-source small" }, "source: ", e.source));
}
export function enginesCard(c: RunCoordination): HTMLElement {
  const mc = c.model_consistency;
  return panel("Engine consumption of the model", [
    h("p", { class: "small" }, mc.recorded_model_sha256 ? h("span", {}, "Run's shared model ", mono(`${shortHash(mc.recorded_model_sha256, 20)}…`), " · consumers that recorded a hash: ", h("strong", {}, String(mc.consumers_recording_a_hash.length)), " · ",
      mc.all_equal === true ? chip("all read that model", "green") : mc.all_equal === false ? chip("NOT all the same model", "red") : chip(NOT_RECORDED, "grey")) : h("span", { class: "muted" }, mc.note)),
    h("ul", { class: "coord-engines" }, ...c.engines.map(engineRow)),
  ], { class: "ops-panel coord-panel coord-engines-panel" });
}

const STATUS_TONE: Record<string, Tone> = { contradicted: "grey", weakened: "amber", supported_cross_family: "cyan", corroborated_same_family: "cyan", supported_unknown_family: "violet", open: "amber" };
const IDENTITY: Record<string, { label: string; tone: Tone }> = { resolved: { label: "identity resolved", tone: "cyan" }, unresolved: { label: "identity unresolved", tone: "amber" }, legacy: { label: "legacy key (scheme 1)", tone: "violet" }, unkeyed: { label: "no key recorded", tone: "grey" } };
const REL_TONE: Record<string, Tone> = { same_issue: "cyan", related: "violet", uncertain: "amber" };
const evidenceItem = (e: CoordEvidence) => h("li", {}, h("strong", {}, e.evaluator), ` ${e.outcome} `, chip(e.label, e.relation_to_investigation === "cross-family" ? "cyan" : e.relation_to_investigation === "same-family" ? "amber" : "grey"),
  h("span", { class: "muted" }, ` on ${e.generator}'s hypothesis · family ${e.analysis_family ?? NOT_RECORDED}${e.cited.length ? ` · cites ${e.cited.map((x) => `${x.path}:${x.lines}`).join(", ")}` : ""}`), h("div", { class: "muted" }, e.rationale));
function investigationItem(i: CoordInvestigation, index: Map<string, string>): HTMLElement {
  const title = i.anchor ? `${i.anchor.contract}${i.anchor.function ? `.${i.anchor.function}` : ""} · ${i.anchor.class}` : "hypothesis without a recorded key";
  const idt = IDENTITY[i.identity_status] ?? { label: i.identity_status, tone: "grey" as Tone };
  return h("li", { class: "coord-inv", "data-investigation": i.investigation_id },
    h("details", {},
      h("summary", {}, h("strong", {}, title), " ", chip(words(i.evaluation_status), STATUS_TONE[i.evaluation_status] ?? "grey"), " ", chip(idt.label, idt.tone), " ",
        chip(`${i.engines.length} hypothes${i.engines.length === 1 ? "is" : "es"} · ${i.analysis_families.length || "no recorded"} famil${i.analysis_families.length === 1 ? "y" : "ies"}`, "grey")),
      h("dl", { class: "kv small coord-kv" },
        h("dt", {}, "identity"), h("dd", {}, "key ", mono(`${shortHash(i.lead_key, 16)}…`), h("span", { class: "muted" }, ` · ${i.key_scheme === "none" ? "no scheme" : i.key_scheme}${i.contract_scope ? ` · contract scope ${i.contract_scope}` : ""}`)),
        h("dt", {}, "mechanism anchor"), h("dd", {}, i.mechanism.length ? h("span", {}, ...i.mechanism.map((t) => h("code", { class: "mono coord-token" }, t))) : h("span", { class: "muted" }, i.identity_status === "legacy" ? "not part of key scheme 1" : NOT_RECORDED)),
        h("dt", {}, "pointers"), h("dd", { class: "muted" }, i.pointers.length ? i.pointers.map((p) => `${p.file}:${p.line}${p.written.length ? ` (names ${p.written.join(", ")})` : ""}`).join(" · ") + " · pointers only, not the identity" : NOT_RECORDED),
        h("dt", {}, "independence"), h("dd", {}, chip(i.independence.label, i.independence.cross_family > 0 ? "cyan" : i.independence.same_family > 0 ? "amber" : "grey"),
          h("span", { class: "muted" }, ` same family ${i.independence.same_family} · another family ${i.independence.cross_family} · family not recorded ${i.independence.unknown_family}. ${i.independence.note}`))),
      h("p", { class: "small" }, h("strong", {}, "Contributing engines"), i.independent_generation ? h("span", { class: "muted" }, " · independent generation, not validation") : null),
      h("ul", { class: "rows small" }, ...i.engines.map((e) => h("li", {}, h("strong", {}, e.generator), h("span", { class: "muted" }, ` · family ${e.analysis_family ?? NOT_RECORDED} · step ${e.produced_by_step ?? NOT_RECORDED} · claim ${words(e.claim_provenance)} · cites ${e.cites.map((x) => `${x.path}:${x.lines}`).join(", ") || "nothing"}`), h("div", {}, e.claim)))),
      list("Supporting evidence (separate records)", i.evidence.supporting.length, i.evidence.supporting.map(evidenceItem), true),
      list("Contradicting evidence (separate records)", i.evidence.contradicting.length, i.evidence.contradicting.map(evidenceItem), true),
      i.evidence.other.length ? list("Other evaluations (inconclusive or abstained)", i.evidence.other.length, i.evidence.other.map(evidenceItem)) : null,
      list("Uncertainty", i.uncertainty.length, i.uncertainty.map((u) => h("li", {}, u)), true),
      list("Unresolved questions about this code (from the shared model)", i.unresolved_questions.length, i.unresolved_questions.map((q) => h("li", {}, q))),
      i.relationships.length ? list("Relationships to other investigations (never merged)", i.relationships.length, i.relationships.map((r) => h("li", {}, chip(r.relationship, REL_TONE[r.relationship] ?? "grey"), ` ${index.get(r.with) ?? shortHash(r.with, 12)}`, h("span", { class: "muted" }, ` · rule ${words(r.rule)} · ${r.reason}`))), true) : null,
      list("Identity-resolution decisions", i.decisions.length, i.decisions.map((d) => h("li", {}, chip(words(d.decision), d.decision === "merged" ? "cyan" : "grey"), d.relationship ? h("span", {}, " ", chip(d.relationship, REL_TONE[d.relationship] ?? "grey")) : null,
        h("span", { class: "muted" }, ` rule ${words(d.rule)} · ${d.provenance.resolver} · ${d.provenance.key_scheme} · snapshot commit ${shortHash(d.provenance.commit_sha, 12)} · model ${d.provenance.model_sha256 ? `${shortHash(d.provenance.model_sha256, 12)}…` : NOT_RECORDED}`), h("div", {}, d.reason)))),
      h("p", { class: "muted small" }, i.note)));
}
export function investigationsCard(c: RunCoordination): HTMLElement {
  const v = c.investigations;
  if (!v.available) return panel("Shared investigations", [empty("Not recorded", v.reason.replace(/^not recorded: /, ""))], { class: "ops-panel coord-panel coord-investigations" });
  const s = v.summary; const index = new Map(v.items.map((i) => [i.investigation_id, i.anchor ? `${i.anchor.contract}${i.anchor.function ? `.${i.anchor.function}` : ""} (${i.anchor.class}; ${i.engines.map((e) => e.generator.split("@")[0]).join(" + ")})` : i.investigation_id]));
  const cont = "leads" in v.continuity ? v.continuity : null;
  return panel("Shared investigations", [
    h("p", { class: "small" }, h("strong", {}, `${s.hypotheses}`), " hypotheses are ", h("strong", {}, `${s.investigations}`), ` investigations · merged ${s.merged} · identity unresolved ${s.unresolved_identity} · legacy keys ${s.legacy_scheme_1} · no key ${s.unkeyed} · related pairs ${s.related_pairs} · uncertain pairs ${s.uncertain_pairs} · with contradictions ${s.with_contradictions}`,
      h("span", { class: "muted" }, ` · ${v.key_scheme} · ${v.resolver}`)),
    h("p", { class: "callout callout-warn small coord-apex-note" }, v.apex_shadow_exclusion.note),
    v.items.length ? h("ul", { class: "coord-invs" }, ...v.items.map((i) => investigationItem(i, index))) : empty("No leads", "No hypothesis is recorded for this snapshot. That is NOT evidence that the code is free of vulnerabilities."),
    v.items_total > v.items.length ? h("p", { class: "muted small" }, `… ${v.items_total - v.items.length} more investigations are in the stored records.`) : null,
    cont ? list("Across snapshots of this repository", null, [
      h("li", { class: "muted" }, `${cont.ordering}. Compared with ${cont.snapshots_compared} earlier snapshot(s); ${cont.legacy_snapshots_not_comparable} earlier snapshot(s) carry scheme-1 keys only and are not comparable.`),
      ...cont.leads.map((l) => h("li", {}, chip(words(l.status), l.status === "continuing" ? "cyan" : l.status === "reappeared" ? "violet" : "grey"), ` ${index.get(l.lead_key) ?? `${shortHash(l.lead_key, 12)}…`}`,
        h("span", { class: "muted" }, ` · seen in ${l.seen_in.length} earlier snapshot(s)${l.absent_in.length ? ` · absent from ${l.absent_in.length}` : ""}${l.moved_from ? ` · pointer moved from ${l.moved_from}` : ""}${l.possibly_changed_from.length ? ` · possibly changed from ${l.possibly_changed_from.length} earlier lead(s): uncertain, not joined` : ""}`))),
      ...cont.disappeared.map((d) => h("li", {}, chip("not reported now", "amber"), ` ${d.anchor.contract}.${d.anchor.function} (${d.anchor.class})`, h("span", { class: "muted" }, ` · ${d.note}`))),
    ]) : h("p", { class: "muted small" }, `Across snapshots: ${NOT_RECORDED} (${"not_recorded" in v.continuity ? v.continuity.not_recorded : "no continuity record"}).`),
    h("p", { class: "metric-source small" }, "source: ", v.source),
  ].filter((x) => x !== null) as HTMLElement[], { class: "ops-panel coord-panel coord-investigations" });
}

const DEP_STATUS: Record<string, { label: string; tone: Tone }> = { acquired: { label: "acquired", tone: "green" }, refused: { label: "refused", tone: "amber" }, not_acquired: { label: "not acquired", tone: "grey" } };
const depItem = (d: CoordDependency) => h("li", { class: "coord-dep", "data-dependency": d.name },
  h("div", { class: "coord-engine-head" }, h("strong", {}, d.name), chip(words(d.type), "grey"), chip(DEP_STATUS[d.status]?.label ?? d.status, DEP_STATUS[d.status]?.tone ?? "grey"), d.refusal_code ? chip(words(d.refusal_code), "amber") : null),
  h("dl", { class: "kv small coord-kv" },
    h("dt", {}, "parent"), h("dd", {}, d.parent),
    h("dt", {}, d.type === "npm_package" ? "pinned version" : "pinned commit"), h("dd", {}, d.pinned ? mono(d.pinned) : h("span", { class: "muted" }, "none: unpinned"), h("span", { class: "muted" }, d.pin_established_by ? ` · established by ${words(d.pin_established_by)}` : "")),
    h("dt", {}, "hash"), h("dd", {}, d.hash ?? h("span", { class: "muted" }, `${NOT_RECORDED}: nothing was acquired`)),
    h("dt", {}, "provenance"), h("dd", {}, d.provenance),
    d.refusal_reason ? h("dt", {}, "refusal reason") : null, d.refusal_reason ? h("dd", {}, d.refusal_reason) : null,
    h("dt", {}, "analysis"), h("dd", {}, d.affected.analysis),
    h("dt", {}, "compilation"), h("dd", {}, d.affected.compilation)));
export function dependenciesCard(c: RunCoordination): HTMLElement {
  const d = c.dependencies;
  if (!d.manifest_digest) return panel("Dependencies", [empty(d.stage === "not_in_run" ? "No dependency stage in this run" : "Not recorded", (d.reason ?? NOT_RECORDED).replace(/^not recorded: /, ""))], { class: "ops-panel coord-panel coord-dependencies" });
  return panel("Dependencies", [
    h("p", { class: "small" }, "Manifest ", mono(`${shortHash(d.manifest_digest, 20)}…`), h("span", { class: "muted" }, ` · ${d.digest_checked} · derived by the ${d.derived_by ?? NOT_RECORDED} · `),
      h("strong", {}, `${d.counts?.acquired ?? 0}`), " acquired · ", h("strong", {}, `${d.counts?.refused ?? 0}`), " refused · ", h("strong", {}, `${d.counts?.packages_not_acquired ?? 0}`), " packages not acquired",
      d.model_uses_this_manifest === true ? h("span", {}, " · ", chip("the shared model was built from this manifest", "green")) : d.model_uses_this_manifest === false ? h("span", {}, " · ", chip("the shared model names ANOTHER manifest", "red")) : null),
    h("ul", { class: "coord-deps" }, ...d.items.map(depItem)),
    d.remappings?.length ? list("Remappings as declared", d.remappings.length, d.remappings.map((r) => h("li", {}, mono(r.remapping), h("span", { class: "muted" }, ` · ${r.declared_in} · resolves to ${words(r.resolves_to.kind)}${r.resolves_to.path ? ` ${r.resolves_to.path}` : r.resolves_to.name ? ` ${r.resolves_to.name}` : ""} · `), r.available ? chip("usable", "green") : chip("not usable", "amber")))) : null,
    d.limitations?.length ? list("Recorded limitations", d.limitations.length, d.limitations.map((l) => h("li", {}, chip(words(l.code), "amber"), ` ${l.subject}`, h("span", { class: "muted" }, ` · ${l.reason} · established by the ${l.established_by}`)))) : null,
    h("p", { class: "metric-source small" }, "source: ", d.source ?? NOT_RECORDED),
  ].filter((x) => x !== null) as HTMLElement[], { class: "ops-panel coord-panel coord-dependencies" });
}

const STATE_ORDER = ["implemented", "tested", "integrated", "available", "executed", "independently_validated", "production_deployed"] as const;
const VALUE: Record<string, { label: string; tone: Tone }> = { yes: { label: "yes", tone: "green" }, no: { label: "no", tone: "grey" }, not_recorded: { label: NOT_RECORDED, tone: "amber" }, not_applicable: { label: "not applicable", tone: "grey" } };
const stateCell = (key: string, l: CoordStateLabel | undefined) => h("li", { class: "coord-state", "data-state": key, "data-value": l?.value ?? "not_recorded" },
  h("span", { class: "coord-state-name" }, words(key)), chip(VALUE[l?.value ?? "not_recorded"]?.label ?? String(l?.value), VALUE[l?.value ?? "not_recorded"]?.tone ?? "amber"), h("span", { class: "muted small" }, l?.evidence ?? "no evidence was returned for this label"));
export function statesCard(c: RunCoordination): HTMLElement {
  return panel("Operational state, from evidence", [
    h("p", { class: "muted small" }, "Seven separate labels per component. Each value is derived from the record named beside it; a label with nothing stored behind it reads \"not recorded\". Executed is not validated, and validated is not deployed."),
    h("ul", { class: "coord-components" }, ...c.states.components.map((x) => h("li", { class: "coord-component", "data-component": x.id }, h("strong", {}, x.label), h("ul", { class: "coord-states" }, ...STATE_ORDER.map((k) => stateCell(k, x.labels[k])))))),
    list("How each label is established", null, STATE_ORDER.map((k) => h("li", {}, h("strong", {}, words(k)), h("span", { class: "muted" }, `: ${c.states.rules[k] ?? NOT_RECORDED}`)))),
  ], { class: "ops-panel coord-panel coord-states-panel" });
}

export function coordinationBody(c: RunCoordination): HTMLElement {
  if (!c?.shared_model || !Array.isArray(c.engines) || !c.states?.components) return empty("Coordination view unrecognised", "The backend answered, but not in the run-coordination/1 shape. Nothing is shown rather than a guess.");
  return h("div", { class: "coord-grid" },
    h("p", { class: "callout small coord-banner" }, h("strong", {}, "Development view."), " Shared protocol model, engine consumption, shared investigations and dependencies of this run, read from stored records at ", exactTime(c.generated_at), ". No percentage appears here; where nothing is recorded the page says so."),
    sharedModelCard(c), enginesCard(c), investigationsCard(c), dependenciesCard(c), statesCard(c));
}
