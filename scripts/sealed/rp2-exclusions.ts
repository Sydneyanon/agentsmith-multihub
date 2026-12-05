/**
 * RP-2 exclusion list (Grok fe077795 #15, prereg revision 3 edit 1). Salted project hashes, written before any RP-2 search:
 *   - RP-1's projects and the Q-017 development-pair projects (eval/brief/Q-017/dev-pairs.json; RP-1's 31 cases are those pairs);
 *   - rule /1's projects: every Q-017 candidate project (development AND held-out) from the candidate file outside the repository
 *     (`<q017>/candidates.json`, the file /2's rule step 3 already read in code by project name only), plus
 *     eval/brief/Q-017/candidates-rejected.json. Over-inclusion (the rejected and development projects) only excludes more: the safe side.
 * It never prints, logs or writes a project name. It writes eval/brief/RP-2/exclusions.json =
 *   { schema, salt_prefix, sources: {path: sha256 of the file}, count, sha256: [sorted sha256(salt + lowercase owner/repo)],
 *     also: [the two committed N-12 lists, referenced by path and sha256, checked with their own salts] ,
 *     pair_level: [the /1 and /2 manifests, by path and sha256: file-level dedupe by vulnerable/fixed file sha256] }
 * stdout: counts per source, the total and the output's own sha256.
 * Project-level dedupe against /2 is NOT available (its plaintext is deleted): deferred to TSK (hash-only run over the sealed set).
 *
 *   npx tsx scripts/sealed/rp2-exclusions.ts <q017>/candidates.json
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);
export const SALT = "agentsmith-rp2-excl:";
export const OUT = "eval/brief/RP-2/exclusions.json";
const sha = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
const REPO = /([A-Za-z0-9][A-Za-z0-9_.-]{0,99})\/([A-Za-z0-9][A-Za-z0-9_.-]{0,99})/;

/** lowercase owner/repo from a project field, a github URL or free text ("owner/repo (C4 ...)"); null when none */
export function projectOf(s: unknown): string | null {
  if (typeof s !== "string") return null;
  const t = s.replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/\.git$/i, "");
  const m = REPO.exec(t); return m ? `${m[1]}/${m[2]}`.toLowerCase() : null;
}
export const hashProject = (p: string) => sha(SALT + p.toLowerCase());

export function build(candidatesPath: string) {
  const sources: Record<string, string> = {}; const counts: Record<string, number> = {}; const all = new Set<string>();
  const take = (label: string, path: string, names: Array<string | null>) => {
    sources[label] = sha(readFileSync(path)); const ok = names.filter((n): n is string => !!n);
    if (ok.length === 0) throw new Error("empty source"); // a wrong path or format would under-exclude
    counts[label] = new Set(ok).size; for (const n of ok) all.add(hashProject(n));
  };
  const dev = JSON.parse(readFileSync(join(ROOT, "eval/brief/Q-017/dev-pairs.json"), "utf8")) as { pairs: Array<{ project: string }> };
  take("eval/brief/Q-017/dev-pairs.json", join(ROOT, "eval/brief/Q-017/dev-pairs.json"), dev.pairs.map((p) => projectOf(p.project)));
  const rej = JSON.parse(readFileSync(join(ROOT, "eval/brief/Q-017/candidates-rejected.json"), "utf8")) as Array<{ looked_at: string }>;
  take("eval/brief/Q-017/candidates-rejected.json", join(ROOT, "eval/brief/Q-017/candidates-rejected.json"), rej.map((r) => projectOf(r.looked_at)));
  const cand = JSON.parse(readFileSync(candidatesPath, "utf8")) as Array<{ project?: string; repo_url?: string }>;
  take("<q017>/candidates.json (outside the repository)", candidatesPath, cand.map((c) => projectOf(c.project) ?? projectOf(c.repo_url)));
  const ref = (p: string) => ({ path: p, sha256: sha(readFileSync(join(ROOT, p))) });
  return {
    schema: "agentsmith-rp2-exclusions/1", salt_prefix: SALT, sources, counts_per_source: counts, count: all.size, sha256: [...all].sort(),
    also_exclude_by_their_own_salt: [ref("eval/brief/N-12/dev-pool-projects-sha256.json"), ref("eval/brief/N-12/sealed-projects-sha256.json")],
    pair_level: [ref("eval/brief/Q-017/heldout-manifest.json"), ref("eval/brief/N-12/heldout-2-manifest.json")],
    not_available: "project-level dedupe against /2 (plaintext deleted): deferred to TSK; file-level only via pair_level",
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  try {
    const out = build(process.argv[2] ?? "");
    const text = JSON.stringify(out, null, 1) + "\n"; writeFileSync(join(ROOT, OUT), text);
    for (const [k, v] of Object.entries(out.counts_per_source)) console.log(`[rp2-exclusions] ${k}: ${v} projects`);
    console.log(`[rp2-exclusions] total distinct: ${out.count}; ${OUT} sha256 ${sha(text)}`);
  } catch { console.log("[rp2-exclusions] failed (no detail printed)"); process.exit(1); }
}
