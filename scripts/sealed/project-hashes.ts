/**
 * PROPOSAL (eval/brief/N-12/sealed-hasher-proposal.md): NOT RUN until Grok passes it and the owner's sealed-path rule allows it.
 *
 * The sealed-side hasher for rule /2's exclusion list. It reads the sealed folders it is given, extracts every GitHub repository
 * identity named in them (github.com/<owner>/<repo>, any text file), and writes ONLY:
 *   eval/brief/N-12/sealed-projects-sha256.json = { schema, salt_prefix, count, sha256: [sorted sha256("agentsmith-n12-sealed:" + owner/repo)] }
 * It never prints, logs or writes a name: stdout is the count and the output file's own sha256. An identity named only in prose
 * (no github.com URL) is missed; that is a stated limit, and the count is for the custodian to compare with the set it holds.
 * Over-inclusion (a library repository merely mentioned) only excludes more projects, which is the safe side.
 *
 *   npx tsx scripts/sealed/project-hashes.ts eval/heldout3 eval/heldout4 eval/usx-vs
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);
const OUT = "eval/brief/N-12/sealed-projects-sha256.json";
const SALT = "agentsmith-n12-sealed:";
const ALLOWED = new Set(["eval/heldout3", "eval/heldout4", "eval/usx-vs"]);
const dirs = process.argv.slice(2);
if (!dirs.length || dirs.some((d) => !ALLOWED.has(d))) { console.error(`only ${[...ALLOWED].join(", ")}`); process.exit(2); }

const names = new Set<string>();
const walk = (p: string): void => {
  const st = statSync(p);
  if (st.isDirectory()) { for (const e of readdirSync(p)) walk(join(p, e)); return; }
  if (st.size > 8 * 1024 * 1024) return;
  const t = readFileSync(p).toString("utf8");
  for (const m of t.matchAll(/github\.com[/:]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?=[/\s"'#?)\]]|$)/g)) names.add(`${m[1]}/${m[2]}`.toLowerCase());
};
for (const d of dirs) walk(join(ROOT, d));
const sha256 = [...names].map((n) => createHash("sha256").update(SALT + n).digest("hex")).sort();
names.clear();
const body = `${JSON.stringify({ schema: "agentsmith-n12-sealed-projects/1", salt_prefix: SALT, sources: dirs, count: sha256.length, sha256 }, null, 1)}\n`;
writeFileSync(join(ROOT, OUT), body);
console.log(`count ${sha256.length}; ${OUT} sha256 ${createHash("sha256").update(body).digest("hex")}`);
