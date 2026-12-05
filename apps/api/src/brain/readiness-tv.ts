/**
 * GET /hub/readiness: "Readiness to go live" as a plain, no-JavaScript page for an old smart-TV browser (Grok 0bd36050 #27).
 * Server-rendered from the same committed record as GET /v1/brain/readiness. Tables only: no modules, no CSS custom properties,
 * no flex/grid gap. The hub CSP forbids inline styles (style-src 'self'), so the CSS is the plain asset /hub/assets/readiness-tv.css.
 * Every value is escaped; the page refreshes itself with <meta http-equiv="refresh">.
 * "No source, no number" (Grok b06039ef #8 item 1): every number carries data-src (the committed definitions it is read from, and how it is
 * derived); gate ids, versions, paths and commits are identifiers (data-ident); a gate's readings are its record's text, with that source.
 */
import type { Readiness } from "./readiness.js";

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v: unknown): string => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]!);
const CLS: Record<string, string> = { pass: "pass", fail: "fail", "in progress": "prog", "threshold not set": "unset" };
const HOLDS = (v: boolean | null): string => (v === true ? "holds" : v === false ? "does not hold" : "not measured");

export function renderReadinessTv(r: Readiness): string {
  const defs = `${r.defs.path} @ ${r.defs.commit ?? "uncommitted"}`;
  const gateSrc = (g: Readiness["gates"][number]) => esc(g.source.length ? g.source.map((s) => `${s.path} @ ${s.commit ?? "uncommitted"}`).join("; ") : `${defs} · derived: the gate's committed definition (no source file yet)`);
  const cells = r.gates.map((g) => `<td class="seg ${CLS[g.status] ?? "unset"}" data-ident>${esc(g.id)}</td>`).join("");
  const rows = r.gates.map((g) => `<tr class="${CLS[g.status] ?? "unset"}"><td class="id" data-ident>${esc(g.id)}<br><span class="v">v${esc(g.version)}</span></td>`
    + `<td class="lbl"><b data-src="${gateSrc(g)}">${esc(g.label)}</b><br><span class="live" data-src="${gateSrc(g)}">${esc(g.live)}</span>`
    + `<ul>${g.thresholds.map((t) => `<li><b>${esc(HOLDS(t.holds))}:</b> <span data-src="${gateSrc(g)}">${esc(t.rule)}</span> <span class="dim" data-src="${gateSrc(g)}">· ${esc(t.reading)}</span></li>`).join("")}</ul>`
    + `<span class="dim">Source: <span data-ident>${g.source.length ? g.source.map((s) => `${esc(s.path)} @ ${esc(s.commit ?? "uncommitted")}`).join("; ") : "none yet"}</span></span></td>`
    + `<td class="st">${esc(g.status)}</td></tr>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="300">
<meta name="robots" content="noindex, nofollow">
<title>AgentSmith — Readiness</title>
<link rel="stylesheet" href="/hub/assets/readiness-tv.css">
</head>
<body>
<div class="safe">
<h1>Readiness to go live <span class="count" data-src="${esc(`${defs} · derived: gates with status pass, of all gates`)}">${esc(r.passed)} of ${esc(r.total)} gates passed</span></h1>
<table class="bar"><tr>${cells}</tr></table>
<p class="dim" data-src="${esc(defs)}">${esc(r.rule)}</p>
<table class="gates">${rows}</table>
</div>
</body>
</html>
`;
}
