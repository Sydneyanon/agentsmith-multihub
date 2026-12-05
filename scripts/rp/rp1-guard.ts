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
