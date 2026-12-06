/**
 * SCOUT-2 pre-check: scripts/re-corpus/project-check.ts WITHOUT its one forbidden source (eval/blind-exclusions.json, which a
 * SCOUT-2 builder may not open, even in code). Used only to pick candidates; it is NOT the project check. The full check
 * (`npx tsx scripts/re-corpus/project-check.ts <repos>`) is a pending step the main session runs on the final sample
 * (eval/brief/SCOUT-2/prereg.md, "Pending checks").
 *
 *   npx tsx scripts/scout/scout2-precheck.mts <owner/repo>... > <out.json>
 *
 * Sources and pins are project-check.ts's, unchanged. Output: per repository, refused or not, nothing else; refusal counts per
 * source (summed) go to stderr, exactly as project-check.ts reports them. One difference: entries.json is read at its pinned commit.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { identities, titleHit, tokenMatches } from "../calibration/pairs-2.js";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);
const sha = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
const PINS: Record<string, string> = {
  "eval/reserved-sources.json": "524a03e63df283add299192b11049573e98e89fadd62a4c188499a9a007dfbce",
  "eval/library-used.json": "ad856f5756db9c2895ff07dc17de6ba64fca6f17518ea519546a726dec787a28",
  "eval/exposure.json": "689e72a125c4d08d445435a2c77d3bf49670f31c07dfad0fbf9e399dcb0a21b4",
  "library/records/entries.json": "9b1b8d921edf13cbacc9ad1f4b307fe30807b660b74e83175c4e4f55261377e9",
  "eval/brief/Q-017/dev-pairs.json": "92bc5e759cfa6e698981f1e47b81269dd4514ec10dcc31a0b4ad33d1640b4c1e",
  "eval/brief/Q-017/candidates-rejected.json": "1104a591ac9f03d1592f0e53128267f5fbccce83f962795bab985b73e82f08a8",
  "eval/brief/N-12/dev-pool-projects-sha256.json": "61e152a545f3217da6ddf888222efa91c7ffe8c77f04243a5710249ed23e91e7",
  "eval/brief/N-12/sealed-projects-sha256.json": "a841e7bf0a1a2c8bcf917257f1dfc21154a04bda7601631da96a2ba8c6620b54",
};
// library/records/entries.json has changed since project-check.ts pinned it (f47bbd5 dropped the 2026 DeFiHackLabs incidents,
// decision 30), so project-check.ts stops on this checkout. The pinned version is read from git history (835f693): it is a
// superset of today's file, so the check is stricter, not looser.
const PINNED_AT: Record<string, string> = { "library/records/entries.json": "835f693" };
const read = (p: string): string => {
  const b = PINNED_AT[p] ? execFileSync("git", ["-C", ROOT, "show", `${PINNED_AT[p]}:${p}`], { maxBuffer: 1 << 28 }) : readFileSync(join(ROOT, p)); if (PINS[p] && sha(b) !== PINS[p]) throw new Error(`${p}: sha256 is not the pinned one`); return b.toString("utf8");
};
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

const plain: Array<[string, Set<string>]> = [];
for (const p of ["eval/library-used.json", "eval/exposure.json", "library/records/entries.json", "eval/brief/Q-017/dev-pairs.json", "eval/brief/Q-017/candidates-rejected.json", "eval/reserved-sources.json"]) plain.push([p, identities(read(p))]);
plain.push(["eval/hunting/*", new Set(walk(join(ROOT, "eval/hunting")).flatMap((f) => [...identities(readFileSync(f, "utf8"))]))]);
const reserved = JSON.parse(read("eval/reserved-sources.json")) as { reservations: Array<{ kind: string; match: string[] }> };
const tokens = reserved.reservations.filter((r) => r.kind === "name-token").flatMap((r) => r.match);
const repoRes = new Set(reserved.reservations.filter((r) => r.kind === "repository").flatMap((r) => r.match.map((m) => m.toLowerCase())));
const rp2Text = execFileSync("git", ["-C", ROOT, "show", "origin/claude/brief-p1:eval/brief/RP-2/exclusions.json"], { encoding: "utf8" });
if (sha(rp2Text) !== "0d870790240657313a574c00fd27289ce4f9d3f3d9d936a79e32125c06e2e415") throw new Error("RP-2 exclusions.json: sha256 is not the pinned one");
const rp2 = JSON.parse(rp2Text) as { salt_prefix: string; sha256: string[] };
const hashSets: Array<[string, string, Set<string>]> = [["eval/brief/RP-2/exclusions.json", rp2.salt_prefix, new Set(rp2.sha256)]];
for (const p of ["eval/brief/N-12/dev-pool-projects-sha256.json", "eval/brief/N-12/sealed-projects-sha256.json"]) {
  const d = JSON.parse(read(p)) as { salt_prefix: string; sha256: string[] }; hashSets.push([p, d.salt_prefix, new Set(d.sha256)]);
}
const entries = (JSON.parse(read("library/records/entries.json")) as { entries: Array<{ source?: string; title?: string }> }).entries;
const dhlTitles = entries.filter((e) => /defihacklabs/i.test(e.source ?? "")).map((e) => e.title ?? "");
if (!dhlTitles.length) throw new Error("no DeFiHackLabs titles read");

const out: Record<string, { refused: boolean }> = {}; const perSource: Record<string, number> = {};
for (const raw of process.argv.slice(2)) {
  const p = raw.toLowerCase();
  const by = [
    ...plain.filter(([, s]) => s.has(p)).map(([l]) => l),
    ...(repoRes.has(p) ? ["eval/reserved-sources.json (repository)"] : []),
    ...(tokens.some((t) => tokenMatches(p, t)) ? ["eval/reserved-sources.json (name token)"] : []),
    ...hashSets.filter(([, salt, s]) => s.has(sha(salt + p))).map(([l]) => l),
    ...(titleHit(p, dhlTitles) ? ["Library DeFiHackLabs titles (tokens)"] : []),
    ...(/^[89a-f]/.test(sha(p)) ? ["blind half (sha256 8-f)"] : []),
  ];
  out[p] = { refused: by.length > 0 }; for (const b of by) perSource[b] = (perSource[b] ?? 0) + 1;
}
console.log(JSON.stringify(out, null, 1));
console.error(`[scout2-precheck] ${Object.keys(out).length} repositories, ${Object.values(out).filter((x) => x.refused).length} refused (blind-exclusions.json NOT checked); refusals per source (summed): ${JSON.stringify(perSource)}`);
