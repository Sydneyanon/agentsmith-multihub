import { readFileSync } from "node:fs";
/**
 * rp1-try's case-folder guard (post-trial fix, Grok fe077795 #4). The runner never reads a fixed file, so it refuses a case folder
 * that could hold one. Trial version: any path whose last component starts with "fixed" — that also refused reproducer libraries
 * such as FixedPoint128.sol and FixedPointMathLib.sol. Now: a case folder may hold only label.json, target/ and files/ at its top
 * level, and no file anywhere may be named fixed.sol (the pair's fixed-file name) or sit under a directory named fixed.
 * Paths are relative to the case folder, "/"-separated.
 */
export const ALLOWED_TOP = new Set(["label.json", "target", "files"]);
export function caseFolderRefusal(paths: string[]): string | null {
  for (const p of paths) {
    const parts = p.split("/");
    if (!ALLOWED_TOP.has(parts[0]!)) return `unexpected entry at the case folder's top level: ${parts[0]}`;
    if (parts.some((c, i) => (i === parts.length - 1 ? /^fixed\.sol$/i.test(c) : /^fixed$/i.test(c)))) return `a fixed file is in the case folder: ${p}`;
  }
  return null;
}

/** Grok fe077795 #7 §3: also refuse any file whose sha256 is a recorded fixed-file hash (cases.json fixed_sha256). Needs only the hash. */
export function fixedHashRefusal(files: Array<{ path: string; sha256: string }>, fixedShas: Iterable<string>): string | null {
  const set = new Set([...fixedShas].map((s) => s.toLowerCase()));
  const hit = files.find((f) => set.has(f.sha256.toLowerCase()));
  return hit ? `a file matches a recorded fixed-file hash: ${hit.path}` : null;
}

/** the recorded fixed-file hashes, or null when cases.json is missing, unreadable or has a case without one (fail closed, Grok fe077795 #10 §2) */
export function recordedFixedShas(casesPath: string): string[] | null {
  try {
    const cases = (JSON.parse(readFileSync(casesPath, "utf8")) as { cases?: Array<{ fixed_sha256?: unknown }> }).cases;
    if (!Array.isArray(cases) || !cases.length) return null;
    const shas = cases.map((c) => c.fixed_sha256); return shas.every((x) => typeof x === "string" && /^[0-9a-f]{64}$/i.test(x)) ? (shas as string[]) : null;
  } catch { return null; }
}

/**
 * Grok fe077795 #7 §5: the preview must not pretend. Which pinned solc versions satisfy the target's pragma; an empty list means
 * "no preview for this compiler" (case 6: ^0.4.9 against an image with only 0.8.x). Supports ^, ~, >=, >, <=, <, = and bare versions,
 * space-separated (all must hold) and "||" alternatives.
 */
const parseV = (v: string): [number, number, number] => { const [a = 0, b = 0, c = 0] = v.split(".").map((x) => Number.parseInt(x, 10) || 0); return [a, b, c]; };
const cmp = (x: [number, number, number], y: [number, number, number]) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
function holds(v: [number, number, number], term: string): boolean {
  const m = /^(\^|~|>=|<=|>|<|=)?\s*v?(\d+(?:\.\d+){0,2})$/.exec(term.trim()); if (!m) return false;
  const op = m[1] ?? "="; const t = parseV(m[2]!); const c = cmp(v, t);
  switch (op) {
    case "^": return c >= 0 && (t[0] > 0 ? v[0] === t[0] : v[0] === 0 && v[1] === t[1]);
    case "~": return c >= 0 && v[0] === t[0] && v[1] === t[1];
    case ">=": return c >= 0; case ">": return c > 0; case "<=": return c <= 0; case "<": return c < 0; default: return c === 0;
  }
}
export function pragmaRange(source: string): string | null { return /pragma\s+solidity\s+([^;]+);/.exec(source)?.[1]?.trim() ?? null; }
export function satisfying(range: string, versions: Iterable<string>): string[] {
  const alts = range.split("||").map((a) => a.trim().replace(/([<>=^~]+)\s+/g, "$1").split(/\s+/).filter(Boolean));
  return [...versions].filter((s) => { const v = parseV(s); return alts.some((terms) => terms.every((t) => holds(v, t))); }).sort();
}

/** the pinned solc versions that satisfy every range at once (target, each attempt file, forge-std): one compiler must build the import graph */
export function commonVersions(ranges: Array<string | null>, versions: Iterable<string>): string[] {
  let out = [...versions]; for (const r of ranges) if (r) out = satisfying(r, out); return out.sort();
}
