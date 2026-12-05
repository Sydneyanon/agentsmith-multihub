/**
 * Q-018 wide: which lock scripts/tools-image.ts builds, verifies or destroys. Default: deploy/tools/tools.lock.json (the active lock).
 * `--lock <path>` (before any `--`) names another lock, for an image installed SIDE BY SIDE with the active one. Such a lock must name
 * its own image_root: a side-by-side lock that pointed at the active lock's image_root could replace or destroy the active image.
 * Pure (no file system), so it is testable without an image.
 */
import { resolve } from "node:path";

/** the `--lock <path>` argument, resolved against `cwd`; null when absent. Arguments after `--` (a sandboxed command) are never read. */
export function lockArg(argv: readonly string[], cwd: string): string | null {
  const end = argv.indexOf("--"); const own = end < 0 ? argv : argv.slice(0, end);
  const i = own.indexOf("--lock"); if (i < 0) return null;
  const p = own[i + 1];
  if (!p || p.startsWith("--")) throw new Error("--lock needs a path");
  return resolve(cwd, p);
}

/** a side-by-side lock must not install into the active lock's image root; null when it is acceptable, else the refusal */
export function sideBySideRefusal(altLockPath: string, activeLockPath: string, altRoot: unknown, activeRoot: unknown): string | null {
  if (resolve(altLockPath) === resolve(activeLockPath)) return null; // the active lock itself
  if (typeof altRoot !== "string" || !altRoot.startsWith("/")) return `${altLockPath} has no absolute image_root`;
  if (resolve(altRoot) === resolve(String(activeRoot))) return `${altLockPath} names the active image root ${altRoot}: a side-by-side lock needs its own image_root, so the active image is never replaced`;
  return null;
}
