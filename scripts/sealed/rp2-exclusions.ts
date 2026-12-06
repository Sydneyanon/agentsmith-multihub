/**
 * RP-2 exclusion list (Grok fe077795 #15, prereg revision 3 edit 1; revision 4 review items 3 and 4). Salted project hashes,
 * written before any RP-2 search:
 *   - RP-1's projects and the Q-017 development-pair projects (eval/brief/Q-017/dev-pairs.json; RP-1's 31 cases are those pairs);
 *   - rule /1's projects: every Q-017 candidate project (development AND held-out) from the candidate file outside the repository
 *     (`<q017>/candidates.json`, the file /2's rule step 3 already read in code by project name only), plus
 *     eval/brief/Q-017/candidates-rejected.json. Over-inclusion (the rejected and development projects) only excludes more;
 *   - revision 4 (rule /2 v1.1 step 3): eval/reserved-sources.json (repository reservations and every owner/repo it names),
 *     eval/hunting/* (every owner/repo named), and the Knowledge Library (eval/library-used.json, eval/exposure.json,
 *     library/records/entries.json: every owner/repo named).
 * Per-row sources fail closed: a row with no owner/repo, or whose only match looks like a version ("4.7.1/4.7.2"), stops the
 * build unless OVERRIDES below names that exact row (source, index and the sha256 of its text). Text sources fail closed when
 * unreadable. eval/blind-exclusions.json is NOT read here: it is referenced by path and sha256 (`check_in_code`) and the RP-2
 * builder reads it in code, as /2's builder did; so are the reserved name tokens and the Library DeFiHackLabs titles.
 * It never prints, logs or writes a project name. It writes eval/brief/RP-2/exclusions.json =
 *   { schema, salt_prefix, sources: {label: sha256 of the file}, counts_per_source, overrides_applied, count,
 *     sha256: [sorted sha256(salt + lowercase owner/repo)],
 *     also_exclude_by_their_own_salt: [the two committed N-12 lists, by path and sha256],
 *     check_in_code: [sources not reducible to a project list here, by path and sha256],
 *     pair_level: [the /1 and /2 manifests, by path and sha256: file-level dedupe by vulnerable/fixed file sha256] }
 * stdout: counts per source, the total and the output's own sha256. Errors print only a source label and a row index.
 * Project-level dedupe against /2 is NOT available (its plaintext is deleted): deferred to TSK (hash-only run over the sealed set).
 *
 *   npx tsx scripts/sealed/rp2-exclusions.ts <q017>/candidates.json
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);
export const SALT = "agentsmith-rp2-excl:";
export const OUT = "eval/brief/RP-2/exclusions.json";
const sha = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
const SEG = "[A-Za-z0-9][A-Za-z0-9_.-]{0,99}";
const REPO = new RegExp(`(${SEG})\\/(${SEG})`);
const VERSIONISH = /^[\d.]+$/;

/** an error whose message holds only a source label and a row index, never a project name: safe to print */
export class ExclusionError extends Error {}

/** true when both sides of an owner/repo match are digits and dots: a version range, not a repository */
export const looksLikeVersion = (owner: string, repo: string) => VERSIONISH.test(owner) && VERSIONISH.test(repo);

/** lowercase owner/repo from a project field, a github URL or free text ("owner/repo (C4 ...)"); null when none, or when the
 *  first match looks like a version */
export function projectOf(s: unknown): string | null {
  if (typeof s !== "string") return null;
  const t = s.replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/\.git$/i, "");
  const m = REPO.exec(t); if (!m) return null;
  return looksLikeVersion(m[1]!, m[2]!) ? null : `${m[1]}/${m[2]}`.toLowerCase();
}
export const hashProject = (p: string) => sha(SALT + p.toLowerCase());

/** every owner/repo named in a text (GitHub URLs and bare owner/repo tokens), lowercased, versions dropped; over-inclusive */
export function identities(text: string): Set<string> {
  const out = new Set<string>();
  const add = (o: string, r: string) => { r = r.replace(/\.git$/i, ""); if (r && !looksLikeVersion(o, r)) out.add(`${o}/${r}`.toLowerCase()); };
  for (const m of text.matchAll(new RegExp(`github\\.com[/:](${SEG})/(${SEG})`, "g"))) add(m[1]!, m[2]!);
  for (const m of text.matchAll(new RegExp(`(?<![\\w./:-])(${SEG})/(${SEG})(?![\\w/-])`, "g"))) add(m[1]!, m[2]!);
  return out;
}

/** a committed per-row project override: the row is named by source, index and the sha256 of its extracted text */
export type Override = { source: string; row: number; text_sha256: string; projects: string[]; why: string };
const REJ = "eval/brief/Q-017/candidates-rejected.json";
const OZ = ["openzeppelin/openzeppelin-contracts", "openzeppelin/openzeppelin-contracts-upgradeable"];
const OZ_WHY = "OpenZeppelin library advisory (GHSA or release note): the contracts and the upgradeable mirror";
export const OVERRIDES: readonly Override[] = [
  { source: REJ, row: 18, text_sha256: "5da03011da93734dc51f7a6d4930f93886560a683a352975c65bb0c54b1d69a9", projects: OZ, why: OZ_WHY },
  { source: REJ, row: 19, text_sha256: "02be5aafe9411edf56e8caf4b8eb9361a321701c84df8bc39db2472179fb36c7", projects: OZ, why: OZ_WHY },
  { source: REJ, row: 20, text_sha256: "5cfc9118a43f41c6617501a88660579bdf6574a4ac59b4be20a820747561ed14", projects: OZ, why: OZ_WHY },
];

/** projects of a per-row source; fails closed on any row with no owner/repo unless an override names that exact row */
export function rowProjects(label: string, texts: ReadonlyArray<string | null | undefined>, overrides: readonly Override[] = OVERRIDES): { projects: Set<string>; overridden: number } {
  const projects = new Set<string>(); let overridden = 0;
  const mine = overrides.filter((o) => o.source === label);
  for (const o of mine) if (!(o.row >= 0 && o.row < texts.length)) throw new ExclusionError(`${label}: override row ${o.row} is out of range`);
  texts.forEach((text, i) => {
    const o = mine.find((x) => x.row === i);
    if (o) {
      if (sha(String(text ?? "")) !== o.text_sha256) throw new ExclusionError(`${label} row ${i}: override text hash differs (the row moved or changed)`);
      if (o.projects.length === 0 || o.projects.some((p) => projectOf(p) !== p.toLowerCase())) throw new ExclusionError(`${label} row ${i}: override is not owner/repo`);
      for (const p of o.projects) projects.add(p.toLowerCase()); overridden++; return;
    }
    const p = projectOf(text);
    if (!p) throw new ExclusionError(`${label} row ${i}: no owner/repo and no override`);
    projects.add(p);
  });
  if (projects.size === 0) throw new ExclusionError(`${label}: empty source`); // a wrong path or format would under-exclude
  return { projects, overridden };
}

export function build(candidatesPath: string, root: string = ROOT) {
  const sources: Record<string, string> = {}; const counts: Record<string, number> = {}; const applied: Record<string, number> = {};
  const all = new Set<string>();
  const must = (label: string, path: string): string => { try { return readFileSync(path, "utf8"); } catch { throw new ExclusionError(`cannot read ${label}`); } };
  const parse = <T>(label: string, text: string): T => { try { return JSON.parse(text) as T; } catch { throw new ExclusionError(`${label} is not JSON`); } };
  const keep = (label: string, text: string, projects: Set<string>) => { sources[label] = sha(text); counts[label] = projects.size; for (const p of projects) all.add(hashProject(p)); };
  const rows = (label: string, text: string, texts: ReadonlyArray<string | null | undefined>) => {
    const { projects, overridden } = rowProjects(label, texts); keep(label, text, projects); if (overridden) applied[label] = overridden;
  };

  const devL = "eval/brief/Q-017/dev-pairs.json"; const devT = must(devL, join(root, devL));
  const dev = parse<{ pairs?: Array<{ project?: string }> }>(devL, devT);
  if (!Array.isArray(dev.pairs)) throw new ExclusionError(`${devL}: no pairs array`);
  rows(devL, devT, dev.pairs.map((p) => p.project));

  const rejT = must(REJ, join(root, REJ)); const rej = parse<Array<{ looked_at?: string }>>(REJ, rejT);
  if (!Array.isArray(rej)) throw new ExclusionError(`${REJ}: not an array`);
  rows(REJ, rejT, rej.map((r) => r.looked_at));

  const candL = "<q017>/candidates.json (outside the repository)"; const candT = must(candL, candidatesPath);
  const cand = parse<Array<{ project?: string; repo_url?: string }>>(candL, candT);
  if (!Array.isArray(cand)) throw new ExclusionError(`${candL}: not an array`);
  rows(candL, candT, cand.map((c) => (projectOf(c.project) ? c.project : c.repo_url)));

  // revision 4: rule /2 v1.1 step 3 sources that are machine-readable project lists
  const resL = "eval/reserved-sources.json"; const resT = must(resL, join(root, resL));
  const res = parse<{ reservations?: Array<{ kind: string; match: string[] }> }>(resL, resT);
  if (!Array.isArray(res.reservations)) throw new ExclusionError(`${resL}: no reservations array`);
  const resP = identities(resT);
  for (const r of res.reservations) if (r.kind === "repository") for (const m of r.match) { const p = projectOf(m); if (!p) throw new ExclusionError(`${resL}: a repository reservation is not owner/repo`); resP.add(p); }
  keep(resL, resT, resP);

  const huntL = "eval/hunting/*"; const huntDir = join(root, "eval/hunting");
  if (!existsSync(huntDir)) throw new ExclusionError(`cannot read ${huntL}`);
  const walk = (d: string): string[] => readdirSync(d).sort().flatMap((e) => { const p = join(d, e); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const huntFiles = walk(huntDir); if (huntFiles.length === 0) throw new ExclusionError(`${huntL}: no files`);
  const huntT = huntFiles.map((p) => `${relative(root, p)}\n${sha(readFileSync(p))}`).join("\n");
  keep(huntL, huntT, identities(huntFiles.map((p) => must(huntL, p)).join("\n"))); // its source hash is over (path, file sha256) lines

  for (const libL of ["eval/library-used.json", "eval/exposure.json", "library/records/entries.json"]) {
    const t = must(libL, join(root, libL)); parse<unknown>(libL, t); const p = identities(t);
    if (p.size === 0) throw new ExclusionError(`${libL}: names no repository`);
    keep(libL, t, p);
  }

  const ref = (p: string) => ({ path: p, sha256: sha(readFileSync(join(root, p))) });
  return {
    schema: "agentsmith-rp2-exclusions/2", salt_prefix: SALT, sources, counts_per_source: counts, overrides_applied: applied,
    count: all.size, sha256: [...all].sort(),
    also_exclude_by_their_own_salt: [ref("eval/brief/N-12/dev-pool-projects-sha256.json"), ref("eval/brief/N-12/sealed-projects-sha256.json")],
    check_in_code: [
      { ...ref("eval/blind-exclusions.json"), rule: "every owner/repo it names; read in code by the RP-2 builder only, never printed" },
      { ...ref("eval/reserved-sources.json"), rule: "every name-token reservation, matched as a whole word of the project (rule /2 v1.1 step 3)" },
      { ...ref("library/records/entries.json"), rule: "DeFiHackLabs entry titles, matched by project-name tokens as rule /2's builder does (scripts/calibration/pairs-2.ts titleHit)" },
    ],
    pair_level: [ref("eval/brief/Q-017/heldout-manifest.json"), ref("eval/brief/N-12/heldout-2-manifest.json")],
    not_available: "project-level dedupe against /2 (plaintext deleted): deferred to TSK; file-level only via pair_level",
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  try {
    const out = build(process.argv[2] ?? "");
    const text = JSON.stringify(out, null, 1) + "\n"; writeFileSync(join(ROOT, OUT), text);
    for (const [k, v] of Object.entries(out.counts_per_source)) console.log(`[rp2-exclusions] ${k}: ${v} projects`);
    for (const [k, v] of Object.entries(out.overrides_applied)) console.log(`[rp2-exclusions] ${k}: ${v} rows by committed override`);
    console.log(`[rp2-exclusions] total distinct: ${out.count}; ${OUT} sha256 ${sha(text)}`);
  } catch (e) {
    console.log(e instanceof ExclusionError ? `[rp2-exclusions] failed: ${e.message}` : "[rp2-exclusions] failed (no detail printed)");
    process.exit(1);
  }
}
