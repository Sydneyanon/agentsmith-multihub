/** Prints the Forge's sources, weaknesses and proposals as text (eval/brief/P2-misses/forge-view.txt). `npx tsx scripts/forge-view-text.ts` */
import { forgeView } from "../apps/api/src/brain/forge/forge.js";

const v = forgeView();
const L = ["$ npx tsx scripts/forge-view-text.ts   (forgeView(): sources, weaknesses and proposals only)", "", "sources:",
  ...v.sources.map((s) => `  ${s.id} ${s.kind} ${s.path} sha256 ${s.sha256} (${s.data_kind}; ${s.read_by})`), "", "weaknesses:"];
for (const w of v.weaknesses) L.push(`  ${w.id} [${w.kind}${w.needed_capability ? ` ${w.needed_capability}` : ""}] ${w.metric.name}: ${w.metric.value}`, `      ${w.statement}`);
L.push("", "proposals:");
for (const p of v.proposals) L.push(`  ${p.id} ${p.rule}${p.engine_change ? ` [${p.engine_change.kind}${p.engine_change.engines.length ? `: ${p.engine_change.engines.join(", ")}` : ""}]` : ""} <- ${p.addresses.join(", ")}`, `      ${p.idea}`);
process.stdout.write(`${L.join("\n")}\n`);
