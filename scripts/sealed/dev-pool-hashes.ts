/**
 * PROPOSAL (TSK-DECISIONS #19; Grok b06039ef #7 Q3): NOT RUN until Grok passes it. One run only.
 *
 * The development-pool hasher for rule /2's exclusion list. It reads EXACTLY two files, eval/dev-pool/pool.json and
 * eval/dev-pool/used.json (regular files, not symlinks), in code, and no other file under eval/dev-pool. From each it extracts every
 * repository identity, over-inclusive by design:
 *   - github.com/<owner>/<repo> URLs;
 *   - bare owner/repo-shaped tokens;
 *   - owner__repo segments (file or folder names written into the JSON).
 * It writes ONLY eval/brief/N-12/dev-pool-projects-sha256.json =
 *   { schema, salt_prefix, sources, count, sha256: [sorted sha256("agentsmith-n12-devpool:" + owner/repo)] }
 * It never prints, logs or writes a name. stdout is the count per file, the total and the output file's own sha256. Any error prints one
 * fixed string, never a path or message. The output is written only if each file yields at least one identity (an empty yield means a
 * wrong path or format, and a short list would under-exclude). It refuses if the output already exists (one run; the sha is then pinned
 * in rule /2 amendment 2 and the builder reads only that file).
 *
 *   npx tsx scripts/sealed/dev-pool-hashes.ts
 */
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const OUT = "eval/brief/N-12/dev-pool-projects-sha256.json";
export const SALT = "agentsmith-n12-devpool:";
export const FILES = ["eval/dev-pool/pool.json", "eval/dev-pool/used.json"] as const;
const SEG = "[A-Za-z0-9][A-Za-z0-9_.-]{0,99}";
const URL_RE = new RegExp(`github\\.com[/:](${SEG})/(${SEG}?)(?:\\.git)?(?=[/\\s"'#?)\\]]|$)`, "g");
const TOKEN_RE = new RegExp(`(?<![\\w./:-])(${SEG})/(${SEG})(?![\\w/-])`, "g");
const PATH_RE = new RegExp(`(?<![A-Za-z0-9_.-])(${SEG})__(${SEG})(?![A-Za-z0-9_-])`, "g");

/** every owner/repo identity a text names, lowercased, `.git` and a file extension after owner__repo dropped */
export function identitiesOf(text: string): Set<string> {
  const out = new Set<string>(); const add = (o: string, r: string) => out.add(`${o}/${r.replace(/\.git$/, "")}`.toLowerCase());
  for (const m of text.matchAll(URL_RE)) add(m[1]!, m[2]!);
  for (const m of text.matchAll(TOKEN_RE)) add(m[1]!, m[2]!);
  for (const m of text.matchAll(PATH_RE)) add(m[1]!, m[2]!.replace(/\.(json|sol|md|txt)$/i, ""));
  return out;
}

/** the output body from the identities of each file; null when a file yielded none */
export function hashFile(perFile: ReadonlyArray<readonly [string, ReadonlySet<string>]>): string | null {
  if (perFile.length !== FILES.length || perFile.some(([, s]) => s.size === 0)) return null;
  const all = new Set<string>(); for (const [, s] of perFile) for (const n of s) all.add(n);
  const sha256 = [...all].map((n) => createHash("sha256").update(SALT + n).digest("hex")).sort();
  return `${JSON.stringify({ schema: "agentsmith-n12-dev-pool-projects/1", salt_prefix: SALT, sources: [...FILES], count: sha256.length, sha256 }, null, 1)}\n`;
}

function main(): void {
  const ROOT = resolve(new URL("../..", import.meta.url).pathname);
  if (process.argv.length > 2) { console.error("takes no arguments"); process.exit(2); }
  if (existsSync(join(ROOT, OUT))) { console.error("not written: the output exists (one run)"); process.exit(2); }
  const perFile = FILES.map((f) => {
    const p = join(ROOT, f); const st = lstatSync(p);
    if (!st.isFile() || st.isSymbolicLink() || st.size > 64 * 1024 * 1024) throw new Error("x");
    return [f, identitiesOf(readFileSync(p).toString("utf8"))] as const;
  });
  for (const [f, s] of perFile) console.log(`${f}: ${s.size}`);
  const body = hashFile(perFile);
  for (const [, s] of perFile) (s as Set<string>).clear();
  if (!body) { console.error("not written: a file yielded no identity"); process.exit(3); }
  writeFileSync(join(ROOT, OUT), body);
  console.log(`total ${(JSON.parse(body) as { count: number }).count}; ${OUT} sha256 ${createHash("sha256").update(body).digest("hex")}`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) { try { main(); } catch { console.error("dev-pool hasher failed"); process.exit(1); } }
