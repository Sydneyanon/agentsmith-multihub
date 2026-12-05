/**
 * Real vulnerable/fixed pairs (CLAUDE-BRIEF Q-017) split by rule agentsmith-n12-heldout/1 (eval/brief/N-12/split-rule.md).
 *
 * Reads the candidate list, takes both versions of every candidate from a local clone of its repository (`git show <commit>:<path>`),
 * and checks the bytes against the candidate's recorded sha256. A pair is VERIFIED when both versions match, the fix commit is named,
 * and its confirmation includes a fix commit or a report with a URL. Then:
 *   - ineligible projects (named in eval/library-used.json or eval/exposure.json) are development;
 *   - eligible projects are ranked by sha256("agentsmith-n12-heldout/1:" + project) and assigned to held-out until it holds 15
 *     verified pairs, then the held-out set is sealed; every later project is development.
 * Held-out pairs (code and label records) are written ONLY to --heldout, a directory outside the repository; the repository gets a
 * hash manifest (per pair: sha256 of vulnerable, fixed and label record; counts by class; one sha256 over the manifest). Development
 * pairs go to --store (outside the repository: sources are not committed) with a committed manifest that carries their labels.
 * The console prints counts only.
 * --corrections <file> (optional, committed): label corrections and finding groups for DEVELOPMENT pairs only (a correction that names a
 * held-out pair is refused). Each correction keeps the original value beside the new one; a finding group counts several pairs that
 * fix one reported finding as one finding.
 *
 *   npx tsx scripts/calibration/pairs.ts <candidates.json> --clones <dir> --store <dir> --heldout <dir> --manifests <dir in repo> [--corrections <file>]
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const RULE = "agentsmith-n12-heldout/1";
export const HELDOUT_TARGET = 15;
export const PAIRS_SCHEMA = "agentsmith-real-pairs/1";
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

export interface Corrections {
  corrections: Array<{ id: string; field: "class"; from: string; to: string; reason: string; by: string }>;
  finding_groups: Array<{ ids: string[]; finding: string; reason: string; by: string }>;
}
/** Applies corrections to development records (never held-out); returns the records and the finding count. */
export function applyCorrections<R extends { id: string; class: string; confirmation: { finding: string } }>(rows: R[], k: Corrections, heldoutIds: ReadonlySet<string>):
  { rows: Array<R & { class_original?: string; correction?: string; finding_group?: string }>; findings: number } {
  const ids = new Set(rows.map((r) => r.id));
  for (const c of k.corrections) { if (heldoutIds.has(c.id)) throw new Error("a correction names a held-out pair"); if (!ids.has(c.id)) throw new Error(`correction for unknown development pair ${c.id}`); }
  for (const g of k.finding_groups) for (const id of g.ids) { if (heldoutIds.has(id)) throw new Error("a finding group names a held-out pair"); if (!ids.has(id)) throw new Error(`finding group names unknown pair ${id}`); }
  const out = rows.map((r) => {
    const c = k.corrections.find((x) => x.id === r.id); const g = k.finding_groups.find((x) => x.ids.includes(r.id));
    if (c && r[c.field] !== c.from) throw new Error(`correction for ${r.id}: ${c.field} is ${r[c.field]}, not ${c.from}`);
    return { ...r, ...(c ? { class: c.to, class_original: c.from, correction: `${c.reason} (${c.by})` } : {}), ...(g ? { finding_group: g.finding } : {}) };
  });
  const findings = new Set(out.map((r) => r.finding_group ?? `pair:${r.id}`)).size;
  return { rows: out, findings };
}

export interface Candidate {
  id: string; project: string; class: string; title: string; severity: string; finding_url: string; confirmation: string[]; confirmation_urls: string;
  repo_url: string; path: string; vulnerable_commit: string; fixed_commit: string; fix_url: string; vulnerable_sha256: string; fixed_sha256: string;
  pragma: string; licence: string; location: { contract: string; function: string; lines: number[] }; retrieved: string; notes: string;
}
/** The unit of split: lowercase owner/repository that holds the pair's code. */
export const projectOf = (c: Pick<Candidate, "repo_url">) => c.repo_url.replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/$/, "").toLowerCase();
export const rankKey = (project: string) => sha(`${RULE}:${project}`);

/** Rule steps 2-5 over already-verified flags. Returns the held-out projects (in rank order) and whether the target was reached. */
export function split(pairs: ReadonlyArray<{ project: string; verified: boolean }>, ineligible: ReadonlySet<string>): { heldout: string[]; sealed: boolean } {
  const projects = [...new Set(pairs.map((p) => p.project))].filter((p) => !ineligible.has(p)).sort((a, b) => (rankKey(a) < rankKey(b) ? -1 : 1));
  const heldout: string[] = []; let n = 0;
  for (const p of projects) { if (n >= HELDOUT_TARGET) break; heldout.push(p); n += pairs.filter((x) => x.project === p && x.verified).length; }
  return { heldout, sealed: n >= HELDOUT_TARGET };
}

const canonical = (o: unknown) => JSON.stringify(o, Object.keys(o as object).sort());
const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const a = process.argv.slice(2); const opt = (k: string) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const [candPath] = a; const clones = opt("--clones"), store = opt("--store"), heldoutDir = opt("--heldout"), manifests = opt("--manifests"), corrPath = opt("--corrections");
  if (!candPath || !clones || !store || !heldoutDir || !manifests) { console.error("usage: pairs.ts <candidates.json> --clones <dir> --store <dir> --heldout <dir> --manifests <dir>"); process.exit(2); }
  const ROOT = resolve(new URL("../..", import.meta.url).pathname);
  if (resolve(heldoutDir).startsWith(ROOT + "/") || resolve(store).startsWith(ROOT + "/")) { console.error("[pairs] --heldout and --store must be outside the repository"); process.exit(2); }
  const cands = JSON.parse(readFileSync(candPath, "utf8")) as Candidate[];
  // clone directory per project, found by its origin URL
  const cloneOf = new Map<string, string>();
  for (const d of readdirSync(clones)) {
    try { const u = execFileSync("git", ["-C", join(clones, d), "remote", "get-url", "origin"], { encoding: "utf8" }).trim(); cloneOf.set(projectOf({ repo_url: u }), join(clones, d)); } catch { /* not a clone */ }
  }
  const show = (dir: string, commit: string, path: string) => { try { return execFileSync("git", ["-C", dir, "show", `${commit}:${path}`], { maxBuffer: 1 << 26 }); } catch { return null; } };
  const pairs = cands.map((c) => {
    const project = projectOf(c); const dir = cloneOf.get(project);
    const v = dir ? show(dir, c.vulnerable_commit, c.path) : null; const f = dir ? show(dir, c.fixed_commit, c.path) : null;
    const urls = c.confirmation_urls ?? "";
    const problems = [
      !dir && "no clone", !v && "vulnerable version not found", !f && "fixed version not found",
      v && sha(v) !== c.vulnerable_sha256 && "vulnerable sha256 differs", f && sha(f) !== c.fixed_sha256 && "fixed sha256 differs",
      !c.fixed_commit && "no fix commit", !(c.confirmation.includes("fix-commit") || (c.confirmation.includes("report") && /https?:\/\//.test(urls))) && "fix not confirmed",
    ].filter((x): x is string => !!x);
    return { c, project, v, f, verified: problems.length === 0, problems };
  });
  const used = (readFileSync(join(ROOT, "eval/library-used.json"), "utf8") + readFileSync(join(ROOT, "eval/exposure.json"), "utf8")).toLowerCase();
  const ineligible = new Set(pairs.map((p) => p.project).filter((p) => used.includes(p)));
  const { heldout, sealed } = split(pairs, ineligible); const H = new Set(heldout);
  const record = (p: (typeof pairs)[number]) => ({
    id: p.c.id, project: p.project, class: p.c.class, title: p.c.title, severity: p.c.severity, location: p.c.location,
    provenance: { repository: p.c.repo_url, path: p.c.path, vulnerable_commit: p.c.vulnerable_commit, fixed_commit: p.c.fixed_commit, licence: p.c.licence, pragma: p.c.pragma, retrieved: p.c.retrieved },
    confirmation: { levels: p.c.confirmation, finding: p.c.finding_url, fix: p.c.fix_url, urls: p.c.confirmation_urls, by: p.project },
    vulnerable_sha256: p.c.vulnerable_sha256, fixed_sha256: p.c.fixed_sha256, notes: p.c.notes,
  });
  mkdirSync(manifests, { recursive: true });
  // held-out: outside the repository only
  const hRows = pairs.filter((p) => H.has(p.project) && p.verified).map((p) => {
    const dir = join(heldoutDir, "pairs", p.c.id); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "vulnerable.sol"), p.v!); writeFileSync(join(dir, "fixed.sol"), p.f!);
    const label = canonical(record(p)); writeFileSync(join(dir, "label.json"), label);
    return { vulnerable_sha256: sha(p.v!), fixed_sha256: sha(p.f!), label_sha256: sha(label), class: p.c.class };
  }).sort((x, y) => (x.label_sha256 < y.label_sha256 ? -1 : 1));
  writeFileSync(join(heldoutDir, "unverified.json"), JSON.stringify(pairs.filter((p) => H.has(p.project) && !p.verified).map((p) => ({ id: p.c.id, problems: p.problems })), null, 1));
  const byClass = (rows: Array<{ class: string }>) => Object.fromEntries([...rows.reduce((m, r) => m.set(r.class, (m.get(r.class) ?? 0) + 1), new Map<string, number>())].sort());
  const hBody = { schema: `${PAIRS_SCHEMA}/heldout-manifest`, rule: RULE, sealed, pairs: hRows.map(({ class: _c, ...r }) => r), counts: { pairs: hRows.length, projects: heldout.length, by_class: byClass(hRows), insufficient_classes_rule: "a class with fewer than 3 held-out pairs is graded insufficient" } };
  const hManifest = { ...hBody, manifest_sha256: sha(JSON.stringify(hBody)) };
  writeFileSync(join(manifests, "heldout-manifest.json"), `${JSON.stringify(hManifest, null, 1)}\n`); writeFileSync(join(heldoutDir, "heldout-manifest.json"), `${JSON.stringify(hManifest, null, 1)}\n`);
  // development: code to the store, labels in the committed manifest
  const dev = pairs.filter((p) => !H.has(p.project));
  for (const p of dev.filter((x) => x.verified)) { const dir = join(store, "pairs", p.c.id); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, "vulnerable.sol"), p.v!); writeFileSync(join(dir, "fixed.sol"), p.f!); }
  const corr: Corrections = corrPath ? JSON.parse(readFileSync(corrPath, "utf8")) : { corrections: [], finding_groups: [] };
  const { rows: dRows, findings: dFindings } = applyCorrections(dev.filter((p) => p.verified).map(record).sort((x, y) => x.id.localeCompare(y.id)), corr,
    new Set(pairs.filter((p) => H.has(p.project)).map((p) => p.c.id)));
  const devProjects = [...new Set(dRows.map((r) => r.project))];
  writeFileSync(join(manifests, "dev-pairs.json"), `${JSON.stringify({ schema: `${PAIRS_SCHEMA}/dev`, rule: RULE, store: "<store>/pairs/<id>/{vulnerable,fixed}.sol (not committed: third-party sources)", pairs: dRows,
    unverified: dev.filter((p) => !p.verified).map((p) => ({ id: p.c.id, project: p.project, problems: p.problems })),
    corrections: corrPath ? { file: corrPath.replace(/^.*\/eval\//, "eval/"), sha256: sha(readFileSync(corrPath)), applied: corr.corrections.length, finding_groups: corr.finding_groups.length } : null,
    counts: { pairs: dRows.length, findings: dFindings, projects: devProjects.length, by_class: byClass(dRows), by_project: byClass(dRows.map((r) => ({ class: r.project }))), classes_under_3: Object.entries(byClass(dRows)).filter(([, n]) => n < 3).map(([k]) => k) } }, null, 1)}\n`);
  console.log(`[pairs] candidates ${pairs.length}; verified ${pairs.filter((p) => p.verified).length}; projects ${new Set(pairs.map((p) => p.project)).size}; ineligible ${ineligible.size}`);
  console.log(`[pairs] held-out: ${hRows.length} verified pairs from ${heldout.length} projects; sealed ${sealed}; written outside the repository only`);
  console.log(`[pairs] development: ${dRows.length} verified pairs (${dFindings} findings) from ${devProjects.length} projects; ${dev.filter((p) => !p.verified).length} unverified; ${corr.corrections.length} label corrections`);
  if (!existsSync(join(heldoutDir, "heldout-manifest.json"))) process.exit(1);
}
