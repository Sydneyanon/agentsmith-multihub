/**
 * PROPOSAL (eval/brief/N-12/sealed-hasher-proposal.md): NOT RUN until Grok passes it and TSK's word is recorded in
 * eval/brief/TSK-DECISIONS.md (Grok 0bd36050 #34).
 *
 * The sealed-side hasher for rule /2's exclusion list. It reads the sealed folders it is given and extracts every repository identity
 * named in them, in three shapes (Grok #34 ii):
 *   - github.com/<owner>/<repo> URLs, in any text file;
 *   - bare owner/repo-shaped tokens in text (over-inclusive by design);
 *   - owner__repo path segments (file or folder names).
 * It writes ONLY eval/brief/N-12/sealed-projects-sha256.json =
 *   { schema, salt_prefix, sources, count, sha256: [sorted sha256("agentsmith-n12-sealed:" + owner/repo)] }
 * It never prints, logs or writes a name. stdout is the count per folder, the total and the output file's own sha256. Any error
 * prints one fixed string, never a path or message (iii). The output is written only if every folder yields at least one identity
 * (v): an empty folder means a wrong path or format, and a short list would under-exclude.
 * Over-inclusion (a library repository merely mentioned) only excludes more projects, which is the safe side. The USX benchmark
 * folder is not read (i): its project is excluded through eval/reserved-sources.json.
 *
 *   npx tsx scripts/sealed/project-hashes.ts eval/heldout3 eval/heldout4
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);
const OUT = "eval/brief/N-12/sealed-projects-sha256.json";
const SALT = "agentsmith-n12-sealed:";
const ALLOWED = new Set(["eval/heldout3", "eval/heldout4"]);
const SEG = "[A-Za-z0-9][A-Za-z0-9_.-]{0,99}";
const URL_RE = new RegExp(`github\\.com[/:](${SEG})/(${SEG}?)(?:\\.git)?(?=[/\\s"'#?)\\]]|$)`, "g");
const TOKEN_RE = new RegExp(`(?<![\\w./:-])(${SEG})/(${SEG})(?![\\w/-])`, "g");
const PATH_RE = new RegExp(`^(${SEG})__(${SEG})$`);

function main(): void {
  const dirs = process.argv.slice(2);
  if (!dirs.length || dirs.some((d) => !ALLOWED.has(d))) { console.error(`only ${[...ALLOWED].join(", ")}`); process.exit(2); }
  const all = new Set<string>(); const perFolder: Array<[string, number]> = [];
  const add = (set: Set<string>, o: string, r: string) => { const n = `${o}/${r.replace(/\.git$/, "")}`.toLowerCase(); set.add(n); };
  for (const d of dirs) {
    const found = new Set<string>();
    const walk = (p: string): void => {
      const st = statSync(p);
      const seg = basename(p).replace(/\.[A-Za-z0-9]+$/, "").match(PATH_RE); if (seg) add(found, seg[1]!, seg[2]!);
      if (st.isDirectory()) { for (const e of readdirSync(p)) walk(join(p, e)); return; }
      if (st.size > 8 * 1024 * 1024) return;
      const t = readFileSync(p).toString("utf8");
      for (const m of t.matchAll(URL_RE)) add(found, m[1]!, m[2]!);
      for (const m of t.matchAll(TOKEN_RE)) add(found, m[1]!, m[2]!);
    };
    walk(join(ROOT, d));
    perFolder.push([d, found.size]); for (const n of found) all.add(n); found.clear();
  }
  for (const [d, n] of perFolder) console.log(`${d}: ${n}`);
  if (perFolder.some(([, n]) => n === 0)) { all.clear(); console.error("not written: a folder yielded no identity"); process.exit(3); }
  const sha256 = [...all].map((n) => createHash("sha256").update(SALT + n).digest("hex")).sort();
  all.clear();
  const body = `${JSON.stringify({ schema: "agentsmith-n12-sealed-projects/1", salt_prefix: SALT, sources: dirs, count: sha256.length, sha256 }, null, 1)}\n`;
  writeFileSync(join(ROOT, OUT), body);
  console.log(`total ${sha256.length}; ${OUT} sha256 ${createHash("sha256").update(body).digest("hex")}`);
}

try { main(); } catch { console.error("sealed hasher failed"); process.exit(1); }
