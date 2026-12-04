/**
 * Stage 5 evaluation library: two public, permissively licensed datasets added beside the Security Knowledge Library, pinned to a
 * commit and read from local clones (offline after the clone). Nothing is fabricated: a label is what the dataset states, with its
 * provenance; the confidence says how strong that statement is.
 *
 *   SWC-registry test cases (MIT), commit 3b6a677 (the last commit before the test cases were removed): each test case's YAML names
 *     the SWC weakness ids it contains, with line numbers and bytecode offsets, and `count: 0` for a fixed version. 31 vulnerable/fixed
 *     pairs (`x` and `x_fixed`). Labelled by the registry's maintainers for benchmarking analysis tools: independent of this project,
 *     but authored teaching contracts, not deployed code.
 *   not-so-smart-contracts (crytic, Apache-2.0), commit 020dbdb: vulnerable examples per class, some taken from real deployed
 *     contracts involved in documented incidents (the `*_source_code` folders). Vulnerable versions only; honeypots are traps whose
 *     "vulnerability" is deliberately fake, so they are kept out of the positives.
 *
 * Duplicates: a version whose code is identical (after whitespace normalisation) or near-identical (word Jaccard >= 0.8) to a Library
 * entry is marked `dup_of`; the Library's SmartBugs-curated entries were exposed in earlier stages, so a duplicate is never an unseen
 * case. The check is automatic; nobody reads the new code to decide it.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { jaccard, wordsOf } from "../stage4/memory.js";

export const STAGE5_DATASETS = {
  "swc-registry": { repository: "SmartContractSecurity/SWC-registry", url: "https://github.com/SmartContractSecurity/SWC-registry", commit: "3b6a6773592d07ca997df26dd63068d964f46d50", licence: "MIT", root: "test_cases/solidity" },
  "not-so-smart-contracts": { repository: "crytic/not-so-smart-contracts", url: "https://github.com/crytic/not-so-smart-contracts", commit: "020dbdbde3e0c2e8de5f3944e7455e438b0995d5", licence: "Apache-2.0", root: "" },
} as const;
export type DatasetId = keyof typeof STAGE5_DATASETS;

/** SWC weakness id -> Library class: a fixed table written before any Stage 5 grading (DASP convention, as SmartBugs-curated uses) */
export const SWC_CLASS: Readonly<Record<string, string>> = {
  "SWC-101": "arithmetic", "SWC-107": "reentrancy", "SWC-115": "access-control", "SWC-112": "access-control", "SWC-118": "access-control",
  "SWC-105": "access-control", "SWC-106": "access-control", "SWC-100": "access-control", "SWC-120": "bad-randomness", "SWC-116": "time-manipulation",
  "SWC-104": "unchecked-call", "SWC-113": "denial-of-service", "SWC-128": "denial-of-service", "SWC-114": "front-running",
};
/** not-so-smart-contracts folder -> Library class (folder names are the dataset's own labels) */
export const NSSC_CLASS: Readonly<Record<string, string>> = {
  bad_randomness: "bad-randomness", denial_of_service: "denial-of-service", forced_ether_reception: "other", incorrect_interface: "other",
  integer_overflow: "arithmetic", race_condition: "front-running", reentrancy: "reentrancy", unchecked_external_call: "unchecked-call",
  unprotected_function: "access-control", "variable shadowing": "other", wrong_constructor_name: "access-control",
};
/** files that are not targets: an exploit written against another file, or a second file of a multi-file example */
const NSSC_NOT_TARGET = new Set(["reentrancy/ReentrancyExploit.sol", "incorrect_interface/Alice.sol", "incorrect_interface/Bob.sol", "reentrancy/SpankChain_source_code/SpankChain.sol"]);

export type Confidence = "benchmark-labelled" | "real-world-incident" | "teaching-example" | "honeypot";
export interface EvalVersion {
  id: string; dataset: DatasetId; pair: string | null; version: "vulnerable" | "fixed";
  path: string; sha256: string; store: string;
  labels: Array<{ swc: string; count: number; lines: number[] }>; label_source: string;
  class: string | null; classes: string[]; confidence: Confidence; real_world: boolean;
  dup_of: string | null; dup_rule: string | null;
  provenance: { repository: string; url: string; commit: string; licence: string; path: string };
}

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const git = (dir: string, ...a: string[]) => execFileSync("git", ["-C", dir, ...a], { maxBuffer: 64 << 20 });
const norm = (s: string) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").trim();

/** the SWC YAML subset the registry uses: issues: - id, count, line_numbers: { file: [n] } */
export function parseSwcYaml(text: string): Array<{ swc: string; count: number; lines: number[] }> {
  const out: Array<{ swc: string; count: number; lines: number[] }> = []; let cur: { swc: string; count: number; lines: number[] } | null = null; let inLines = false;
  for (const raw of text.split("\n")) {
    const id = raw.match(/^-\s+id:\s*(SWC-\d+)/) ?? raw.match(/^\s*-\s+id:\s*(SWC-\d+)/);
    if (id) { cur = { swc: id[1]!, count: 0, lines: [] }; out.push(cur); inLines = false; continue; }
    if (!cur) continue;
    const c = raw.match(/^\s+count:\s*(\d+)/); if (c) { cur.count = Number(c[1]); continue; }
    if (/^\s+line_numbers:/.test(raw)) { inLines = true; continue; }
    if (/^\s+bytecode_offsets:|^\s+-\s+bytecode_offsets:/.test(raw)) { inLines = false; continue; }
    const l = inLines ? raw.match(/^\s+[^:]+\.sol:\s*\[([0-9,\s]*)\]/) : null;
    if (l) cur.lines.push(...l[1]!.split(",").map((x) => x.trim()).filter(Boolean).map(Number));
  }
  return out;
}

export function buildInventory(input: { clones: Record<DatasetId, string>; store: string; library: ReadonlyArray<{ id: string; text: string }> }): { versions: EvalVersion[]; refused: string[] } {
  const refused: string[] = []; const versions: EvalVersion[] = [];
  const lib = input.library.map((l) => ({ id: l.id, n: sha(norm(l.text)), w: wordsOf(l.text) }));
  const dupOf = (text: string): { id: string; rule: string } | null => {
    const n = sha(norm(text)); const e = lib.find((l) => l.n === n); if (e) return { id: e.id, rule: "identical code after removing comments and whitespace" };
    const w = wordsOf(text); let best: { id: string; j: number } | null = null; for (const l of lib) { const j = jaccard(w, l.w); if (j >= 0.8 && (!best || j > best.j)) best = { id: l.id, j }; }
    return best ? { id: best.id, rule: `word Jaccard ${best.j.toFixed(3)} >= 0.8` } : null;
  };
  for (const [ds, pin] of Object.entries(STAGE5_DATASETS) as Array<[DatasetId, (typeof STAGE5_DATASETS)[DatasetId]]>) {
    const dir = input.clones[ds];
    const have = (() => { try { git(dir, "cat-file", "-e", `${pin.commit}^{commit}`); return true; } catch { return false; } })();
    if (!have) { refused.push(`${ds}: commit ${pin.commit} not in ${dir}`); continue; }
    const files = git(dir, "ls-tree", "-r", "--name-only", pin.commit, ...(pin.root ? [pin.root] : [])).toString().split("\n").filter((f) => f.endsWith(".sol"));
    const put = (path: string) => { const b = git(dir, "show", `${pin.commit}:${path}`); const rel = join("stage5", ds, path); mkdirSync(dirname(join(input.store, rel)), { recursive: true }); writeFileSync(join(input.store, rel), b); return { b, rel }; };
    const prov = (path: string) => ({ repository: pin.repository, url: `${pin.url}/blob/${pin.commit}/${path}`, commit: pin.commit, licence: pin.licence, path });
    if (ds === "swc-registry") {
      const byName = new Map(files.map((f) => [f.split("/").pop()!.replace(/\.sol$/, ""), f]));
      for (const [name, f] of [...byName].sort()) {
        if (name.endsWith("_fixed") && byName.has(name.slice(0, -6))) continue; // added with its pair
        const fixed = byName.get(`${name}_fixed`) ?? null;
        for (const [version, path] of [["vulnerable", f], ...(fixed ? [["fixed", fixed]] : [])] as Array<["vulnerable" | "fixed", string]>) {
          const { b, rel } = put(path); const yml = path.replace(/\.sol$/, ".yaml");
          let labels: EvalVersion["labels"] = []; try { labels = parseSwcYaml(git(dir, "show", `${pin.commit}:${yml}`).toString()); } catch { refused.push(`${path}: no YAML label`); }
          const found = labels.filter((l) => l.count > 0); const classes = [...new Set(found.map((l) => SWC_CLASS[l.swc] ?? "other"))].sort();
          const d = dupOf(b.toString("utf8"));
          versions.push({ id: `swc-${name.replace(/_/g, "-").toLowerCase()}${version === "fixed" ? "-fixed" : ""}`, dataset: ds, pair: fixed ? `swc-${name.replace(/_/g, "-").toLowerCase()}` : null, version, path, sha256: sha(b), store: rel,
            labels, label_source: `SWC-registry YAML ${yml} (maintainers' labels: SWC id, count, line numbers, bytecode offsets)`,
            class: version === "vulnerable" ? (classes[0] ?? null) : null, classes: version === "vulnerable" ? classes : [], confidence: "benchmark-labelled", real_world: false,
            dup_of: d?.id ?? null, dup_rule: d?.rule ?? null, provenance: prov(path) });
        }
      }
    } else {
      for (const path of files.sort()) {
        if (NSSC_NOT_TARGET.has(path)) continue;
        const folder = path.split("/")[0]!; const { b, rel } = put(path); const d = dupOf(b.toString("utf8"));
        const conf: Confidence = folder === "honeypots" ? "honeypot" : /_source_code\//.test(path) ? "real-world-incident" : "teaching-example";
        const cls = folder === "honeypots" ? null : NSSC_CLASS[folder] ?? null;
        versions.push({ id: `nssc-${path.replace(/\.sol$/, "").replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}`, dataset: ds, pair: null, version: "vulnerable", path, sha256: sha(b), store: rel,
          labels: [], label_source: `not-so-smart-contracts folder "${folder}" (the dataset's own class)`, class: cls, classes: cls ? [cls] : [], confidence: conf, real_world: conf === "real-world-incident",
          dup_of: d?.id ?? null, dup_rule: d?.rule ?? null, provenance: prov(path) });
      }
    }
  }
  return { versions, refused };
}

/** the inventory's summary, by dataset, confidence, pairing and duplication (no code) */
export function inventorySummary(versions: readonly EvalVersion[]) {
  const c = (xs: string[]) => { const m: Record<string, number> = {}; for (const x of xs) m[x] = (m[x] ?? 0) + 1; return Object.fromEntries(Object.entries(m).sort()); };
  const pairs = new Set(versions.filter((v) => v.pair && v.version === "fixed").map((v) => v.pair!));
  const vulnDup = new Map(versions.filter((v) => v.version === "vulnerable").map((v) => [v.pair ?? v.id, v.dup_of]));
  return {
    versions: versions.length, by_dataset: c(versions.map((v) => `${v.dataset}/${v.version}`)), by_confidence: c(versions.map((v) => v.confidence)),
    pairs: pairs.size, pairs_vulnerable_not_duplicate: [...pairs].filter((p) => !vulnDup.get(p)).length,
    duplicates_of_library: versions.filter((v) => v.dup_of).map((v) => ({ id: v.id, dup_of: v.dup_of, rule: v.dup_rule })),
    vulnerable_by_class: c(versions.filter((v) => v.version === "vulnerable").map((v) => v.class ?? "none")),
    real_world_vulnerable: versions.filter((v) => v.real_world).length,
  };
}

/**
 * The audit of every Library entry against the five questions of an evaluation example: real vulnerable code (not authored here), real
 * fixed code, a label supported independently of this project, reliable provenance (repository, commit, path), and a reproducible
 * expected outcome (an executed reproduction). Synthetic twins are kept apart from real pairs. Read from the entry records only.
 */
export interface LibraryAuditRow {
  id: string; source: string; class: string; partition: string;
  real_vulnerable_code: boolean; real_fixed_code: boolean; synthetic_twin: boolean;
  label: "independent-executed (T1)" | "independent-judged (T2)" | "extracted-unchecked (T3)" | "authored-here (S)" | "none";
  provenance: "commit-pinned" | "url-only" | "none"; reproducible_outcome: boolean;
  confidence: "high" | "medium" | "low" | "synthetic"; usable_as: string[];
}
export function libraryAudit(entries: ReadonlyArray<{ id: string; source: string; class: string; partition: string; labels: Array<{ label: string; tier: string }>; provenance: { url?: string; commit?: string; path?: string }; parts: Record<string, { status: string; tier: string | null; where: string | null } | unknown> }>): LibraryAuditRow[] {
  return entries.map((e) => {
    const part = (k: string) => e.parts[k] as { status: string; tier: string | null; where: string | null };
    const vc = part("vulnerable_code"), fc = part("fixed_code"), rp = part("reproduction");
    const synthetic = e.source === "synthetic";
    const tiers = new Set(e.labels.map((l) => l.tier));
    const label: LibraryAuditRow["label"] = synthetic || tiers.has("S") ? "authored-here (S)" : tiers.has("T1") ? "independent-executed (T1)" : tiers.has("T2") ? "independent-judged (T2)" : tiers.has("T3") ? "extracted-unchecked (T3)" : "none";
    const provenance: LibraryAuditRow["provenance"] = e.provenance.commit && e.provenance.path ? "commit-pinned" : e.provenance.url ? "url-only" : "none";
    const real_vulnerable_code = !synthetic && vc.status === "present" && !!vc.where?.endsWith(".sol");
    const real_fixed_code = !synthetic && fc.status === "present" && !!fc.where?.endsWith(".sol");
    const reproducible_outcome = rp.status === "present" && rp.tier === "T1";
    const confidence: LibraryAuditRow["confidence"] = synthetic ? "synthetic" : label.startsWith("independent-executed") && real_vulnerable_code ? "high" : label.startsWith("independent-judged") ? "medium" : "low";
    const usable_as = [real_vulnerable_code ? "vulnerable example" : synthetic && vc.status === "present" ? "synthetic vulnerable example (development)" : null, real_fixed_code ? "real fixed version" : synthetic && fc.status === "present" ? "synthetic fixed twin (development)" : null, reproducible_outcome ? "reproduction reference" : null].filter((x): x is string => !!x);
    return { id: e.id, source: e.source, class: e.class, partition: e.partition, real_vulnerable_code, real_fixed_code, synthetic_twin: synthetic && fc.status === "present", label, provenance, reproducible_outcome, confidence, usable_as };
  });
}
