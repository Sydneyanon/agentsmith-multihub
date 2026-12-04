import { h, type Child } from "./dom.js";
import { chip, empty, kv, panel, statCard } from "./components.js";
import { liveInto } from "./live.js";
import type { Ctx } from "./ctx.js";
import { link, linkWith } from "./router.js";

/**
 * Investigations by finding tier (step 4, workstream B; development view). One investigation per lead identity, across engines: every
 * contributing engine and family, the tier with the rule that produced it, the challenges each hypothesis received, the cross-engine
 * links with their independence, and the traceability (anchors, hashes, tools, the reproducible test). Leads are never called findings;
 * a tier is a mechanical reading of the records, not a confirmation. APEX is measurement-only and Weirdness is experimental.
 */
type Tier = "reproduced" | "supported" | "inconclusive" | "weakened" | "hypothesis";
const TIERS: Tier[] = ["reproduced", "supported", "inconclusive", "weakened", "hypothesis"];
const TIER_TONE: Record<Tier, string> = { reproduced: "green", supported: "cyan", inconclusive: "amber", weakened: "red", hypothesis: "grey" };
const TIER_NOTE: Record<Tier, string> = { reproduced: "a preregistered template fired, twice, verified", supported: "cross-family support", inconclusive: "evaluated, not supported", weakened: "an engine weakened it", hypothesis: "claimed, not evaluated" };
type Rec = {
  investigation_id: string; lead_key: string; class: string | null; anchor: { contract: string; function: string; class: string; file: string | null } | null; tier: Tier;
  tier_decision: { clause: string; reason: string; disagreement: boolean; corroboration_only: string[] };
  hypotheses: Array<{ hypothesis_id: string; generator: string; analysis_family: string | null; tier: Tier; claim: string }>;
  engines: Array<{ engine: string; family: string | null; roles: string[]; label: string | null }>;
  independence: { generator_families: string[]; independent_generation: boolean; cross_family_supports: number; same_family_supports: number };
  links: Array<{ kind: string; from: { engine: string }; to: { engine: string; hypothesis_id: string | null }; independence: string; effect: string; note: string }>;
  challenges: Array<{ hypothesis_id: string; challenger: string; challenger_family: string; kind: string; independence: string; status: string; outcome: string | null; counts_for_tier: boolean; reason: string }>;
  traceability: { anchors: Array<{ path: string; line_start: number; line_end: number; role: string; excerpt_sha256: string; blob_sha256: string }>;
    tools: Array<{ engine: string; name: string; version: string | null; verified: boolean | null; manifest_sha256: string | null }>;
    reproducible_test: { template: string | null; harness: Array<{ path: string; blob_sha256: string; rehash_ok: boolean }>; raw_output_sha256: string[] } | null };
  record_sha256: string;
};
type Summary = { rule: string; tier_rules: Record<Tier, string>; investigations: number; hypotheses: number; by_tier: Record<Tier, number>; hypotheses_by_tier: Record<Tier, number>;
  by_engine: Record<string, { family: string | null; label: string | null; hypotheses: number; investigations: number; by_tier: Record<Tier, number>; evaluations: number; evaluations_by_outcome: Record<string, number> }>;
  links_by_kind: Record<string, number>; challenges: Record<string, number>; disagreements: number; measurement_only: { engine: string; note: string }; experimental: string[] };

const short = (s: string, n = 12) => s.slice(0, n);
const mono = (s: string) => h("span", { class: "mono small" }, s);

export function renderInvestigations(ctx: Ctx, query: Record<string, string>): HTMLElement {
  const body = h("div", {});
  const view = h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, "Investigations by tier"),
    h("p", { class: "muted" }, "One investigation per lead identity across every engine. The tier is read mechanically from the stored records by the stated rule; it is never a confirmation, and leads are not findings.")), body);
  // the given snapshot, or the most recent one
  liveInto(body, async () => {
    const snapshotId = query.snapshot ?? (await ctx.api.get<{ items: Array<{ id: string }> }>("/v1/research/snapshots", { limit: 1 })).items[0]?.id;
    return snapshotId ? { snapshotId, data: await ctx.api.get<{ summary: Summary; items: Rec[] }>(`/v1/research/snapshots/${encodeURIComponent(snapshotId)}/investigations`) } : null;
  }, (x) => x ? content(x.data, x.snapshotId, query.tier as Tier | undefined) : empty("No repository snapshots", "No repository has been analysed, so there is no investigation to show."));
  return view;
}

function content(d: { summary: Summary; items: Rec[] }, snapshotId: string, tier: Tier | undefined): HTMLElement {
  const s = d.summary;
  if (!s.investigations) return empty("No investigations", "This snapshot has no stored hypotheses.");
  const items = tier ? d.items.filter((r) => r.tier === tier) : d.items;
  const engines = Object.entries(s.by_engine).sort((a, b) => b[1].hypotheses - a[1].hypotheses || a[0].localeCompare(b[0]));
  return h("div", { class: "stack" },
    h("p", { class: "muted small" }, "Snapshot ", h("a", { class: "link mono", href: link("repository", snapshotId) }, short(snapshotId, 8)), ` · rule ${s.rule} · ${s.investigations} investigations from ${s.hypotheses} hypotheses · ${s.disagreements} with a recorded disagreement`),
    h("div", { class: "stats" }, ...TIERS.map((t) => h("a", { href: linkWith("#/investigations", { snapshot: snapshotId, tier: tier === t ? undefined : t }), class: "stat-link", "aria-current": tier === t ? "true" : null },
      statCard(t, s.by_tier[t], `${TIER_NOTE[t]} (${s.hypotheses_by_tier[t]} hypotheses)`, TIER_TONE[t] as never)))),
    h("details", { class: "panel" }, h("summary", {}, "The exact tier rules (first that holds wins: W, R, S, I, H)"), h("ul", { class: "small" }, ...(["weakened", "reproduced", "supported", "inconclusive", "hypothesis"] as Tier[]).map((t) => h("li", {}, h("strong", {}, t), `: ${s.tier_rules[t]}`)))),
    panel("Engines and families", [
      h("table", { class: "table" }, h("thead", {}, h("tr", {}, ...["Engine", "Family", "Hypotheses", "Investigations by tier", "Evaluations by outcome"].map((x) => h("th", {}, x)))),
        h("tbody", {}, ...engines.map(([name, e]) => h("tr", {}, h("td", {}, name, e.label ? h("div", {}, chip(e.label, "amber")) : null), h("td", { class: "mono small" }, e.family ?? "not recorded"),
          h("td", {}, String(e.hypotheses)), h("td", { class: "small" }, TIERS.filter((t) => e.by_tier[t]).map((t) => `${t} ${e.by_tier[t]}`).join(", ") || "—"),
          h("td", { class: "small" }, Object.entries(e.evaluations_by_outcome).map(([k, v]) => `${k} ${v}`).join(", ") || "—"))))),
      h("p", { class: "muted small" }, chip("APEX: measurement only", "amber"), " ", s.measurement_only.note, s.experimental.length ? h("span", {}, " ", chip("experimental", "amber"), ` ${s.experimental.join("; ")}`) : null),
      h("p", { class: "muted small" }, `Challenges: ${Object.entries(s.challenges).map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(", ")}. Cross-engine links: ${Object.entries(s.links_by_kind).map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(", ") || "none"}. Same-family agreement is corroboration only; only cross-family evaluations count toward a tier.`)]),
    items.length ? h("div", { class: "stack" }, ...items.slice(0, 150).map(card)) : empty(`No ${tier} investigations`, "Nothing in this snapshot has this tier."),
    items.length > 150 ? h("p", { class: "muted small" }, `${items.length - 150} more not shown; filter by tier.`) : null);
}

function card(r: Rec): HTMLElement {
  const title = r.anchor ? `${r.anchor.contract}.${r.anchor.function} — ${r.anchor.class}` : `lead ${short(r.lead_key, 16)}`;
  const rows: Array<[string, Child]> = [
    ["Why this tier", h("span", {}, `rule ${r.tier_decision.clause}: ${r.tier_decision.reason}`, r.tier_decision.disagreement ? h("span", {}, " ", chip("disagreement kept", "red")) : null)],
    ["Hypotheses", h("ul", { class: "small" }, ...r.hypotheses.map((x) => h("li", {}, h("a", { class: "link", href: link("hypotheses", x.hypothesis_id) }, x.generator), ` (${x.analysis_family ?? "family not recorded"}) · own tier `, chip(x.tier, TIER_TONE[x.tier] as never))))],
    ["Engines", h("span", { class: "small" }, ...r.engines.map((e) => h("span", { class: "engine-tag" }, `${e.engine} [${e.roles.join("/")}] `, e.label ? chip(e.label, "amber") : null, " ")))],
    ["Independence", `${r.independence.generator_families.join(" + ") || "no known family"}${r.independence.independent_generation ? " — independent generation (not validation)" : ""}; supports: ${r.independence.cross_family_supports} cross-family, ${r.independence.same_family_supports} same-family (corroboration only)`],
    ["Anchors", h("span", {}, ...r.traceability.anchors.slice(0, 6).map((a) => h("span", {}, mono(`${a.path}:${a.line_start}-${a.line_end}`), ` (${a.role}, excerpt ${short(a.excerpt_sha256)}) `)))],
    ["Tools", h("span", { class: "small" }, r.traceability.tools.map((t) => `${t.name}${t.version ? ` ${t.version}` : ""}${t.verified === true ? " (verified)" : ""}${t.manifest_sha256 ? ` manifest ${short(t.manifest_sha256)}` : ""}`).join(" · ") || "—")],
    ...(r.traceability.reproducible_test ? [["Reproducible test", h("span", {}, `${r.traceability.reproducible_test.template}: `, ...r.traceability.reproducible_test.harness.map((x) => mono(`${x.path} ${short(x.blob_sha256)}${x.rehash_ok ? " ✓" : " (hash NOT verified)"}`)), ` · raw outputs ${r.traceability.reproducible_test.raw_output_sha256.map((x) => short(x)).join(", ")}`)] as [string, Child]] : []),
  ];
  return h("article", { class: "panel investigation", "data-tier": r.tier },
    h("h3", {}, chip(r.tier, TIER_TONE[r.tier] as never), " ", title),
    kv(rows),
    h("details", {}, h("summary", { class: "small" }, `Challenges (${r.challenges.length}) and cross-engine links (${r.links.length})`),
      h("table", { class: "table" }, h("thead", {}, h("tr", {}, ...["Hypothesis", "Challenger", "Independence", "Status", "Outcome", "Counts for tier", "Reason"].map((x) => h("th", {}, x)))),
        h("tbody", {}, ...r.challenges.map((c) => h("tr", {}, h("td", { class: "mono small" }, short(c.hypothesis_id, 8)), h("td", {}, c.challenger), h("td", {}, chip(c.independence, c.independence === "cross-family" ? "cyan" : "grey")), h("td", {}, c.status.replace(/_/g, " ")),
          h("td", {}, c.outcome ?? "—"), h("td", {}, c.counts_for_tier ? "yes" : "no"), h("td", { class: "small" }, c.reason))))),
      h("ul", { class: "small" }, ...r.links.map((l) => h("li", {}, `${l.kind.replace(/_/g, " ")}: ${l.from.engine} → ${l.to.engine} (${l.independence}) ${l.effect.replace(/_/g, " ")} — ${l.note}`)))),
    h("p", { class: "muted small" }, "record ", mono(short(r.record_sha256, 16))));
}
