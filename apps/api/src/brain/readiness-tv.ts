/**
 * GET /hub/readiness: "Readiness to go live" as a plain, no-JavaScript page for an old smart-TV browser (Grok 0bd36050 #27).
 * Server-rendered from the same committed record as GET /v1/brain/readiness. Tables only: no modules, no CSS custom properties,
 * no flex/grid gap. The hub CSP forbids inline styles (style-src 'self'), so the CSS is the plain asset /hub/assets/readiness-tv.css.
 * Every value is escaped; the page refreshes itself with <meta http-equiv="refresh">.
 */
import type { Readiness } from "./readiness.js";

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v: unknown): string => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]!);
const CLS: Record<string, string> = { pass: "pass", fail: "fail", "in progress": "prog", "threshold not set": "unset" };
const HOLDS = (v: boolean | null): string => (v === true ? "holds" : v === false ? "does not hold" : "not measured");

export function renderReadinessTv(r: Readiness): string {
  const cells = r.gates.map((g) => `<td class="seg ${CLS[g.status] ?? "unset"}">${esc(g.id)}</td>`).join("");
  const rows = r.gates.map((g) => `<tr class="${CLS[g.status] ?? "unset"}"><td class="id">${esc(g.id)}<br><span class="v">v${esc(g.version)}</span></td>`
    + `<td class="lbl"><b>${esc(g.label)}</b><br><span class="live">${esc(g.live)}</span>`
    + `<ul>${g.thresholds.map((t) => `<li><b>${esc(HOLDS(t.holds))}:</b> ${esc(t.rule)} <span class="dim">· ${esc(t.reading)}</span></li>`).join("")}</ul>`
    + `<span class="dim">Source: ${g.source.length ? g.source.map((s) => `${esc(s.path)} @ ${esc(s.commit ?? "uncommitted")}`).join("; ") : "none yet"}</span></td>`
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
<h1>Readiness to go live <span class="count">${esc(r.passed)} of ${esc(r.total)} gates passed</span></h1>
<table class="bar"><tr>${cells}</tr></table>
<p class="dim">${esc(r.rule)}</p>
<table class="gates">${rows}</table>
</div>
</body>
</html>
`;
}
