import { readFileSync } from "node:fs";
const W = process.argv[2]!; const A = await import(`${W}/scripts/brain-cycle/apex.ts`);
const ix = JSON.parse(readFileSync(process.argv[3]!, "utf8")) as any[]; const n = Number(process.argv[4] ?? 466);
const why = new Map<string, number>(); const feat = new Map<string, number>(); let dep = 0, ran = 0, ab = 0;
for (const x of ix.slice(0, n)) {
  const r: any = A.apexRaw(`contracts/x.sol`, readFileSync(x.path, "utf8"));
  if (r.state === "ran") ran++; else ab++;
  if (r.state === "failed") continue;
  const s = JSON.parse(r.raw);
  for (const c of s.contracts) if (c.status === "abstained_at_deployment") { dep++; const k = String(c.reason).replace(/0x[0-9a-f]+|\d+/gi, "N").replace(/@.*$/, "").slice(0, 140); why.set(k, (why.get(k) ?? 0) + 1); }
  for (const [k, v] of Object.entries(s.abstentions_by_feature ?? {})) feat.set(k, (feat.get(k) ?? 0) + (v as number));
}
console.log(JSON.stringify({ files: Math.min(n, ix.length), ran, not_ran: ab, contracts_abstained_at_deployment: dep, top_deployment_reasons: [...why.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15), abstentions_by_feature: Object.fromEntries([...feat.entries()].sort((a, b) => b[1] - a[1])) }, null, 1));
