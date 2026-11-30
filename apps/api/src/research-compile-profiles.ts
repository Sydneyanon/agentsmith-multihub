import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";

type Db = Pick<PoolClient, "query">;

/** A compile profile (USX slice S1 / full-plan M3; draft 0025): how a snapshot is compiled, so every engine compiles it identically. */
export type Remapping = { context: string | null; prefix: string; target: string; implicit: boolean };
export type CompileProfile = {
  solc_version: string;
  via_ir: boolean;
  optimizer_enabled: boolean;
  optimizer_runs: number;
  evm_version: string | null;
  remappings: Remapping[];
};

const sortRemaps = (rs: Remapping[]): Remapping[] =>
  [...rs].sort((a, b) => `${a.context ?? ""}\0${a.prefix}\0${a.target}\0${a.implicit}`.localeCompare(`${b.context ?? ""}\0${b.prefix}\0${b.target}\0${b.implicit}`));

/** Deterministic serialization: the hashed source of truth. Field order fixed, remappings sorted. */
export function canonicalProfile(p: CompileProfile): string {
  return JSON.stringify({
    solc_version: p.solc_version,
    via_ir: p.via_ir,
    optimizer_enabled: p.optimizer_enabled,
    optimizer_runs: p.optimizer_runs,
    evm_version: p.evm_version,
    remappings: sortRemaps(p.remappings).map((r) => ({ context: r.context, prefix: r.prefix, target: r.target, implicit: r.implicit })),
  });
}
export const profileSha256 = (p: CompileProfile): string => createHash("sha256").update(Buffer.from(canonicalProfile(p), "utf8")).digest("hex");

const parseRemap = (s: string, implicit: boolean): Remapping | null => {
  const eq = s.indexOf("="); if (eq < 0) return null;
  let left = s.slice(0, eq).trim(); const target = s.slice(eq + 1).trim(); if (!target) return null;
  let context: string | null = null; const colon = left.indexOf(":");
  if (colon >= 0) { context = left.slice(0, colon).trim() || null; left = left.slice(colon + 1).trim(); }
  if (!left) return null;
  return { context, prefix: left, target, implicit };
};

/**
 * Minimal reader of `[profile.default]` compile settings from a foundry.toml, plus implicit remappings (e.g. forge-std, which Foundry
 * adds automatically — pass them from usableRemappings / the dependency manifest). Not a general TOML parser: it reads solc(_version),
 * via_ir/via-ir, optimizer, optimizer_runs, evm_version and a single-line remappings array in the default profile.
 */
export function deriveCompileProfile(input: { foundryToml?: string; implicitRemappings?: string[]; solcFallback?: string }): CompileProfile {
  const kv = new Map<string, string>();
  const explicit: Remapping[] = [];
  let section = "";
  for (const raw of (input.foundryToml ?? "").split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim(); if (!line) continue;
    const sec = /^\[(.+)\]$/.exec(line); if (sec) { section = sec[1]!.trim(); continue; }
    const inDefault = section === "profile.default" || section === "default" || section === "";
    if (!inDefault) continue;
    const m = /^([A-Za-z0-9_\-]+)\s*=\s*(.+)$/.exec(line); if (!m) continue;
    const key = m[1]!.replace(/-/g, "_"); let val = m[2]!.trim();
    if (key === "remappings") {
      const arr = /^\[(.*)\]$/.exec(val); if (arr) for (const item of arr[1]!.split(",")) { const r = parseRemap(item.trim().replace(/^["']|["']$/g, ""), false); if (r) explicit.push(r); }
    } else kv.set(key, val.replace(/^["']|["']$/g, ""));
  }
  const bool = (k: string) => kv.get(k) === "true";
  const implicit = (input.implicitRemappings ?? []).map((s) => parseRemap(s, true)).filter((r): r is Remapping => r !== null);
  // dedup exact (context,prefix,target,implicit)
  const seen = new Set<string>(); const remappings: Remapping[] = [];
  for (const r of [...explicit, ...implicit]) { const k = `${r.context ?? ""}\0${r.prefix}\0${r.target}\0${r.implicit}`; if (!seen.has(k)) { seen.add(k); remappings.push(r); } }
  return {
    solc_version: kv.get("solc_version") ?? kv.get("solc") ?? input.solcFallback ?? "",
    via_ir: bool("via_ir"),
    optimizer_enabled: bool("optimizer"),
    optimizer_runs: Number.isInteger(Number(kv.get("optimizer_runs"))) ? Number(kv.get("optimizer_runs")) : 0,
    evm_version: kv.get("evm_version") ?? null,
    remappings,
  };
}

/** Store a compile profile (content-addressed, idempotent). Returns its sha256. */
export async function storeCompileProfile(db: Db, p: CompileProfile): Promise<string> {
  if (!p.solc_version) throw new Error("compile profile needs a solc_version");
  const canonical = canonicalProfile(p); const sha = createHash("sha256").update(Buffer.from(canonical, "utf8")).digest("hex");
  await db.query(
    `INSERT INTO research_compile_profiles (profile_sha256, canonical, solc_version, via_ir, optimizer_enabled, optimizer_runs, evm_version, remappings)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) ON CONFLICT (profile_sha256) DO NOTHING`,
    [sha, canonical, p.solc_version, p.via_ir, p.optimizer_enabled, p.optimizer_runs, p.evm_version, JSON.stringify(sortRemaps(p.remappings))]);
  return sha;
}

/** Read a compile profile by hash; the database re-hashes on read. */
export async function readCompileProfile(db: Pool | Db, sha256: string): Promise<CompileProfile> {
  const r = await db.query<{ canonical: string }>("SELECT research_read_compile_profile($1) AS canonical", [sha256]);
  return JSON.parse(r.rows[0]!.canonical) as CompileProfile;
}
