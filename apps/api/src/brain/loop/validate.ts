import { STAGES, type Ledger } from "./loop.js";

/** Structural checks on the loop ledger; a ledger that fails any of them is not compiled. */
export function validateLedger(l: Ledger): string[] {
  const p: string[] = []; const stageIds = new Set<string>(STAGES.map((s) => s.id));
  if (l.schema !== "agentsmith-loop-ledger/1") p.push(`schema ${String(l.schema)}`);
  if (Number.isNaN(Date.parse(l.generated_at))) p.push("generated_at is not a date");
  const ids = new Set<string>();
  l.events.forEach((e, i) => {
    if (ids.has(e.id)) p.push(`duplicate event ${e.id}`); ids.add(e.id);
    if (!stageIds.has(e.stage)) p.push(`event ${e.id}: unknown stage ${e.stage}`);
    if (Number.isNaN(Date.parse(e.at))) p.push(`event ${e.id}: bad time`);
    if (i > 0 && Date.parse(e.at) < Date.parse(l.events[i - 1]!.at)) p.push(`event ${e.id} is earlier than the event before it (the ledger is append-only)`);
    for (const x of e.inputs ?? []) if (!ids.has(x)) p.push(`event ${e.id}: input ${x} is not an earlier event`);
  });
  const exp = new Set(l.experience.map((x) => x.id));
  for (const r of l.retrievals) { if (!exp.has(r.experience)) p.push(`retrieval ${r.id}: unknown experience ${r.experience}`); if (!ids.has(r.used_by)) p.push(`retrieval ${r.id}: used_by ${r.used_by} is not an event`); }
  for (const i of l.improvements) {
    if (["active", "approved"].includes(i.state) && i.approval !== "approved") p.push(`${i.id}: ${i.state} without the owner's approval`);
    if (i.state === "active" && !(i.verdict === "pass" && i.sentinel && i.maturity === "active")) p.push(`${i.id}: active without a pass and a Sentinel review`);
    if (i.verdict && !i.prereg) p.push(`${i.id}: a verdict without a preregistration`);
  }
  // a failed experiment is not repeated without new evidence: the same candidate again needs retry_of + new_evidence
  l.improvements.forEach((i, k) => {
    const earlier = l.improvements.slice(0, k).find((e) => e.candidate === i.candidate && (e.verdict === "fail" || e.verdict === "insufficient"));
    if (earlier && !(i.retry_of === earlier.id && (i.new_evidence ?? "").trim().length >= 20)) p.push(`${i.id}: repeats ${earlier.id} (${earlier.verdict}) without naming new evidence`);
  });
  return p;
}
