import { createHash } from "node:crypto";
import { canonicalFromUrl, normaliseUrl } from "./canonical.js";
import { checkRobots, type HttpGet } from "./http.js";
import { amountsIn, tier } from "./money.js";
import { githubRepoFromUrl } from "./repo-resolve.js";
import { BountyError, emptyOpportunity, type ExtractedOpportunity, type SourceFetchResult } from "./types.js";

/**
 * Source adapters. Adding a source means adding an adapter here and a row in bounty_sources; the pipeline (collect.ts) is unchanged.
 * An adapter only fetches and extracts. It never writes, never decides identity and never resolves conflicts.
 */
export type SourceAdapter = {
  key: string;
  /** Hosts this adapter may contact. A request elsewhere is a bug and is refused. */
  hosts: string[];
  /** Why it cannot run, when it is blocked by terms, robots or technology (checked by the pipeline before fetching anything). */
  blocked?: string;
  retrieve: (get: HttpGet, context: { robots: Map<string, string | null>; sleep: (ms: number) => Promise<void> }) => Promise<SourceFetchResult>;
};

const CHAINS = ["Ethereum", "ETH", "Arbitrum", "Optimism", "Base", "Polygon", "BSC", "BNB Chain", "Avalanche", "Solana", "Sui", "Aptos", "Near", "Cosmos", "Osmosis", "Starknet",
  "zkSync", "Linea", "Scroll", "Blast", "Mantle", "Gnosis", "Celo", "Moonbeam", "Fantom", "Sonic", "Berachain", "Hyperliquid", "HyperEVM", "TON", "Tron", "Bitcoin", "Rootstock",
  "Polkadot", "Kusama", "Cardano", "Algorand", "Stellar", "XRPL", "Injective", "Sei", "Kaia", "Mezo", "Unichain", "Katana", "Plasma", "Monad", "MegaETH", "Abstract", "Ink", "Mode", "Taiko", "Zora", "Metis", "Kava", "Flow", "Hedera", "Aurora", "Cronos", "Harmony", "Klaytn", "Movement", "Fuel", "Eclipse", "Bera", "Merlin", "Core", "Story", "Plume"];
const CHAIN_BY_LOWER = new Map(CHAINS.map((c) => [c.toLowerCase(), c === "ETH" ? "Ethereum" : c === "Bera" ? "Berachain" : c]));
const ASSET = /^(smart contracts?|websites?( (&|and) (apps|applications))?|web(sites)? and mobile|apps?|blockchain[ /]?dlt|blockchain|dlt|other|infrastructure|mobile|documentation)$/i;
const LANG = /^(solidity|vyper|rust|move|cairo|go|golang|typescript|javascript|c\+\+|python|huff|yul|clarity|noir|circom|zk|ink!?)$/i;

/** Splits a source's free tag list into chains, asset types and other technologies. Unknown tags stay as technologies, never dropped. */
export function classifyTags(tags: readonly string[]): { chains: string[]; assetTypes: string[]; technologies: string[] } {
  const chains = new Set<string>(); const assetTypes = new Set<string>(); const technologies = new Set<string>();
  for (const raw of tags) {
    const t = raw.trim(); if (!t) continue;
    const chain = CHAIN_BY_LOWER.get(t.toLowerCase());
    if (chain) chains.add(chain); else if (ASSET.test(t)) assetTypes.add(t); else if (LANG.test(t)) technologies.add(t); else technologies.add(t);
  }
  return { chains: uniqCI([...chains]), assetTypes: uniqCI([...assetTypes]), technologies: uniqCI([...technologies]) };
}

/** Case-insensitive de-duplication that keeps the first spelling seen. */
export function uniqCI(values: readonly string[]): string[] {
  const seen = new Set<string>(); const out: string[] = [];
  for (const v of values) { const k = v.trim().toLowerCase(); if (k && !seen.has(k)) { seen.add(k); out.push(v.trim()); } }
  return out;
}

/** a stated calendar date as YYYY-MM-DD. Text without a zone ("22 Oct 2026") is read as UTC, so the result does not depend on the
 *  host's time zone (it moved a day east of UTC before; CLAUDE-BRIEF N-03). Text with a zone or time is parsed as written. */
export const isoDate = (v: unknown): string | null => {
  if (typeof v !== "string" || !v.trim()) return null;
  const utc = Date.parse(`${v.trim()} UTC`);
  const t = Number.isFinite(utc) ? utc : Date.parse(v); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
};

// ---------------------------------------------------------------------------------------------------------------------------
// Community Bug Bounty Board: https://bug-bounty-board.vercel.app/programs.json (the board's own structured data file).

type BoardProgram = {
  p: string; id: string; name: string; org?: string | null; max?: number | null; cur?: string | null; url?: string | null; since?: string | null; upd?: string | null;
  kyc?: boolean | null; poc?: boolean | null; fee?: number | null; feeNote?: string | null; tags?: string[]; tiers?: Array<[string, string, string]>; desc?: string | null;
  findings?: number | null; extra?: string[]; featured?: boolean;
};
export const BOARD_URL = "https://bug-bounty-board.vercel.app/programs.json";
export const BOARD_PAGE = "https://bug-bounty-board.vercel.app/";

export function parseBoard(json: unknown): { generatedAt: string | null; declaredCounts: Record<string, number>; items: ExtractedOpportunity[]; problems: string[] } {
  const problems: string[] = [];
  const doc = json as { generatedAt?: unknown; sources?: unknown; programs?: unknown };
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.programs)) throw new Error("programs.json has no programs array");
  const items: ExtractedOpportunity[] = []; const seen = new Set<string>();
  for (const raw of doc.programs as BoardProgram[]) {
    if (!raw || typeof raw.p !== "string" || typeof raw.id !== "string" || typeof raw.name !== "string" || !raw.name.trim()) { problems.push(`skipped a listing without platform, id or name`); continue; }
    const ref = `${raw.p.toLowerCase()}:${raw.id}`;
    if (seen.has(ref)) { problems.push(`duplicate listing ${ref} in one file`); continue; }
    seen.add(ref);
    const o = emptyOpportunity(ref, (raw.org && raw.org.trim()) || raw.name.trim());
    o.programmeName = raw.name.trim();
    o.platform = raw.p.trim();
    o.officialUrl = raw.url ? normaliseUrl(raw.url) : null;
    if (raw.extra?.length) for (const x of raw.extra) { const u = typeof x === "string" && /^https?:\/\//.test(x) ? normaliseUrl(x) : null; if (u) o.otherUrls.push(u); }
    o.maxReward = typeof raw.max === "number" && raw.max > 0 ? raw.max : null;
    o.rewardCurrency = raw.cur?.trim() || null;
    o.rewardType = o.maxReward !== null ? "up_to" : null;
    o.tiers = (raw.tiers ?? []).filter((t) => Array.isArray(t) && t.length >= 3).map(([sev, asset, text]) => tier(String(sev), String(asset), String(text)));
    if (o.tiers.some((t) => /% of funds/i.test(t.text))) o.rewardType = "percentage_capped";
    const tags = classifyTags(raw.tags ?? []);
    const tierAssets = [...new Set(o.tiers.map((t) => t.asset).filter((a): a is string => !!a))];
    o.chains = tags.chains; o.technologies = tags.technologies; o.assetTypes = uniqCI([...tags.assetTypes, ...tierAssets]);
    o.kycRequired = typeof raw.kyc === "boolean" ? raw.kyc : null;
    o.pocRequired = typeof raw.poc === "boolean" ? raw.poc : null;
    o.submissionFee = typeof raw.fee === "number" && raw.fee > 0 ? { amount: raw.fee, note: raw.feeNote ?? null } : null;
    o.launchedAt = isoDate(raw.since); o.sourceUpdatedAt = isoDate(raw.upd);
    o.description = raw.desc ? raw.desc.slice(0, 600) : null;
    o.findingsCount = typeof raw.findings === "number" ? raw.findings : null;
    o.sourceTitle = raw.name.trim();
    if (o.maxReward === null) o.unresolved.push("maxReward");
    if (!o.officialUrl) o.unresolved.push("officialUrl");
    else if (!canonicalFromUrl(o.officialUrl)) problems.push(`${ref}: official URL ${o.officialUrl} is not a recognised platform programme URL`);
    items.push(o);
  }
  const declaredCounts: Record<string, number> = {};
  if (doc.sources && typeof doc.sources === "object") for (const [k, v] of Object.entries(doc.sources as Record<string, unknown>)) if (typeof v === "number") declaredCounts[k] = v;
  return { generatedAt: typeof doc.generatedAt === "string" ? doc.generatedAt : null, declaredCounts, items, problems };
}

export const communityBoard: SourceAdapter = {
  key: "community-board", hosts: ["bug-bounty-board.vercel.app"],
  async retrieve(get, ctx) {
    const robots = await checkRobots(get, BOARD_URL, ctx.robots);
    if (!robots.allowed) return { ok: false, httpStatus: null, error: `robots.txt: ${robots.reason}`, retryable: true, retryAfterSeconds: 3600 };
    const r = await get(BOARD_URL, { accept: "application/json", maxBytes: 8 * 1024 * 1024 });
    if (r.status === 429 || r.status >= 500) return { ok: false, httpStatus: r.status, error: `HTTP ${r.status}`, retryable: true, retryAfterSeconds: r.retryAfterSeconds };
    if (r.status !== 200) return { ok: false, httpStatus: r.status, error: `HTTP ${r.status}`, retryable: false, retryAfterSeconds: null };
    let parsed;
    try { parsed = parseBoard(JSON.parse(r.body)); } catch (e) { return { ok: false, httpStatus: r.status, error: `could not parse programs.json: ${(e as Error).message}`, retryable: false, retryAfterSeconds: null }; }
    const declared = Object.values(parsed.declaredCounts).reduce((a, b) => a + b, 0);
    const notes = [`board generatedAt ${parsed.generatedAt ?? "not stated"}`, ...parsed.problems.slice(0, 20)];
    if (declared && declared !== parsed.items.length) notes.push(`board declares ${declared} programmes; ${parsed.items.length} were usable`);
    return { ok: true, complete: parsed.items.length > 0, httpStatus: r.status, bytes: r.bytes, contentSha256: r.sha256, pages: 1, items: parsed.items, notes };
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// Sherlock. Since Dec 2026 the public listing is https://app.sherlock.xyz/bug-bounties (audits.sherlock.xyz/bug-bounties answers 307 to it,
// and an old programme URL to /legacy/...). The page embeds the listing as a `programs` array in its React Server Components stream.
// Access check (2026-12-04, docs/sherlock-collector.md): app.sherlock.xyz publishes no robots.txt (404, so nothing is disallowed); the
// listing answers 200 without signing in; the Terms of Service do not forbid reading public pages. Sherlock's separate data server
// (api-audit-engine.sherlock.xyz) is NOT used: only the public page is read, once per run.

export const SHERLOCK_URL = "https://app.sherlock.xyz/bug-bounties";
/** The listing before Dec 2026 (legacy ids); kept for parsing old captures only. */
export const SHERLOCK_LEGACY_URL = "https://audits.sherlock.xyz/bug-bounties";

/** Reassembles the RSC flight data from the page's `self.__next_f.push([1,"..."])` chunks. */
export function rscFlight(html: string): string {
  const out: string[] = [];
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try { out.push(JSON.parse(m[1]!) as string); } catch { /* a malformed chunk is skipped; the parse below fails loudly if data is missing */ }
  }
  return out.join("");
}

/** Text rows of the flight stream ("<id>:T<hex byte length>,<text>") referenced from data as "$<id>". */
function flightTexts(flight: string): Map<string, string> {
  const texts = new Map<string, string>(); const buf = Buffer.from(flight, "utf8");
  const re = /(?:^|\n)([0-9a-f]+):T([0-9a-f]+),/g; let m: RegExpExecArray | null;
  while ((m = re.exec(flight))) {
    const start = Buffer.byteLength(flight.slice(0, m.index + m[0].length), "utf8");
    texts.set(m[1]!, buf.subarray(start, start + parseInt(m[2]!, 16)).toString("utf8"));
  }
  return texts;
}

/** Extracts the JSON object that starts at `from` by bracket matching (strings respected). */
function jsonObjectAt(s: string, from: number): unknown {
  let depth = 0; let inStr = false; let esc = false;
  for (let i = from; i < s.length; i += 1) {
    const c = s[i]!;
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === "{") depth += 1; else if (c === "}") { depth -= 1; if (depth === 0) return JSON.parse(s.slice(from, i + 1)); }
  }
  throw new Error("unterminated JSON object");
}

type SherlockItem = { id: number; title: string; description?: string; payout?: number | null; displayCurrency?: string | null; severities?: Array<{ severityName: string; depositAmount?: number | null }>;
  categories?: Array<{ name: string }>; lastUpdatedTimestamp?: number | null; isReady?: boolean };

/** Reward tiers from the programme's own markdown ("## Reward Amounts" / "### Critical" / "- $16,000,000 maximum payout"). */
export function sherlockTiers(markdown: string): ExtractedOpportunity["tiers"] {
  const section = /##\s*Reward Amounts([\s\S]*?)(?:\n##\s[^#]|$)/i.exec(markdown)?.[1] ?? "";
  const out: ExtractedOpportunity["tiers"] = [];
  for (const m of section.matchAll(/###\s*([^\n]+)\n([\s\S]*?)(?=\n###\s|$)/g)) {
    const text = m[2]!.split("\n").map((l) => l.replace(/^\s*[-*]\s*/, "").trim()).filter(Boolean)[0] ?? "";
    if (text) out.push(tier(m[1]!.trim(), null, text.replace(/\*/g, "")));
  }
  return out;
}

type SherlockAppProgram = { number: number; title: string; max_payout_cents?: number | null; display_currency?: string | null; categories?: Array<{ name?: string }>;
  live_since?: string | null; last_updated?: string | null; ready?: boolean; severities?: Array<{ severity?: string; deposit_amount_cents?: number | null }> };

/** The array that starts at `from` (bracket matching, strings respected). */
function jsonArrayAt(s: string, from: number): unknown {
  let depth = 0; let inStr = false; let esc = false;
  for (let i = from; i < s.length; i += 1) {
    const c = s[i]!;
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === "[") depth += 1; else if (c === "]") { depth -= 1; if (depth === 0) return JSON.parse(s.slice(from, i + 1)); }
  }
  throw new Error("unterminated JSON array");
}

/**
 * The app.sherlock.xyz listing (Dec 2026 onwards). Amounts are in cents. The listing has no programme text, so tiers, chains and asset types
 * are left unresolved here (the enricher reads each programme's own page for its repositories). A programme not marked ready is kept and noted.
 */
export function parseSherlockApp(html: string): { items: ExtractedOpportunity[]; problems: string[] } {
  const flight = rscFlight(html);
  const at = flight.indexOf('"programs":[');
  if (at < 0) throw new Error("the page does not contain the programs listing data");
  if (flight.indexOf('"programs":[', at + 1) >= 0) throw new Error("more than one programs array: layout not recognised");
  const list = jsonArrayAt(flight, at + '"programs":'.length);
  if (!Array.isArray(list)) throw new Error("programs is not an array");
  const problems: string[] = [];
  const items = (list as SherlockAppProgram[]).flatMap((it): ExtractedOpportunity[] => {
    if (!Number.isInteger(it?.number) || typeof it.title !== "string" || !it.title.trim()) { problems.push("skipped an item without number or title"); return []; }
    const o = emptyOpportunity(`sherlock:app-${it.number}`, it.title.trim());
    o.programmeName = it.title.trim(); o.platform = "Sherlock"; o.officialUrl = `https://app.sherlock.xyz/bug-bounties/${it.number}`;
    o.maxReward = typeof it.max_payout_cents === "number" && it.max_payout_cents > 0 ? it.max_payout_cents / 100 : null;
    o.rewardCurrency = it.display_currency ?? null; o.rewardType = o.maxReward !== null ? "up_to" : null;
    const deposits = (it.severities ?? []).map((x) => x.deposit_amount_cents).filter((d): d is number => typeof d === "number" && d > 0);
    o.submissionFee = deposits.length ? { amount: Math.max(...deposits) / 100, note: "refundable stake per report" } : null;
    o.categories = (it.categories ?? []).map((c) => c?.name ?? "").filter(Boolean);
    const updated = it.last_updated ?? it.live_since ?? null;
    o.sourceUpdatedAt = typeof updated === "string" && /^\d{4}-\d{2}-\d{2}/.test(updated) ? updated.slice(0, 10) : null;
    o.sourceTitle = it.title;
    if (it.ready === false) problems.push(`programme ${it.number} (${it.title.trim()}) is listed but not marked ready`);
    if (o.maxReward === null) o.unresolved.push("maxReward");
    return [o];
  });
  return { items, problems };
}

/** The audits.sherlock.xyz listing (legacy ids, before Dec 2026). Not fetched any more; kept so old captures stay readable. */
export function parseSherlock(html: string): { items: ExtractedOpportunity[]; problems: string[] } {
  const flight = rscFlight(html);
  const keyAt = flight.indexOf('"queryKey":["bug-bounties","all"]');
  if (keyAt < 0) throw new Error("the page does not contain the bug-bounties listing data");
  const stateAt = flight.lastIndexOf('{"state":{"data":{"items":', keyAt);
  if (stateAt < 0) throw new Error("listing data has an unexpected shape");
  const state = jsonObjectAt(flight, stateAt) as { state: { data: { items: SherlockItem[] } } };
  const texts = flightTexts(flight); const problems: string[] = [];
  const items = state.state.data.items.flatMap((it): ExtractedOpportunity[] => {
    if (typeof it.id !== "number" || !it.title) { problems.push("skipped an item without id or title"); return []; }
    const o = emptyOpportunity(`sherlock:${it.id}`, it.title.trim());
    const md = typeof it.description === "string" ? (it.description.startsWith("$") ? texts.get(it.description.slice(1)) ?? "" : it.description) : "";
    o.programmeName = (/^#\s+(.+)$/m.exec(md)?.[1] ?? it.title).trim();
    o.platform = "Sherlock"; o.officialUrl = `https://audits.sherlock.xyz/bug-bounties/${it.id}`;
    o.maxReward = typeof it.payout === "number" && it.payout > 0 ? it.payout : null; o.rewardCurrency = it.displayCurrency ?? null; o.rewardType = o.maxReward !== null ? "up_to" : null;
    o.tiers = sherlockTiers(md);
    if (/discretionary/i.test(md) && o.tiers.some((t) => t.max === null)) o.rewardType = o.rewardType ?? "discretionary";
    const deposits = (it.severities ?? []).map((s) => s.depositAmount).filter((d): d is number => typeof d === "number" && d > 0);
    o.submissionFee = deposits.length ? { amount: Math.max(...deposits), note: "refundable stake per report" } : null;
    o.categories = (it.categories ?? []).map((c) => c.name).filter(Boolean);
    const chainHits = classifyTags((md.match(/\b[A-Z][A-Za-z]+\b/g) ?? []).filter((w) => CHAIN_BY_LOWER.has(w.toLowerCase()) && w !== "Base" && w !== "Core" && w !== "Flow" && w !== "Story")).chains;
    o.chains = [...new Set(chainHits)].slice(0, 12);
    if (/solidity|smart contract/i.test(md)) o.assetTypes.push("Smart contract");
    o.sourceUpdatedAt = typeof it.lastUpdatedTimestamp === "number" ? new Date(it.lastUpdatedTimestamp * 1000).toISOString().slice(0, 10) : null;
    o.description = md ? md.replace(/^#.*$/m, "").trim().split(/\n\s*\n/)[0]!.slice(0, 600) : null;
    o.sourceTitle = it.title;
    if (o.maxReward === null) o.unresolved.push("maxReward");
    return [o];
  });
  return { items, problems };
}

export const sherlock: SourceAdapter = {
  key: "sherlock", hosts: ["app.sherlock.xyz"],
  async retrieve(get, ctx) {
    const robots = await checkRobots(get, SHERLOCK_URL, ctx.robots);
    if (!robots.allowed) return { ok: false, httpStatus: null, error: `robots.txt: ${robots.reason}`, retryable: true, retryAfterSeconds: 3600 };
    const r = await get(SHERLOCK_URL, { maxBytes: 8 * 1024 * 1024 });
    if (r.status === 429 || r.status >= 500) return { ok: false, httpStatus: r.status, error: `HTTP ${r.status}`, retryable: true, retryAfterSeconds: r.retryAfterSeconds };
    if (r.status !== 200) return { ok: false, httpStatus: r.status, error: `HTTP ${r.status}`, retryable: false, retryAfterSeconds: null };
    // a failure leaves every stored programme and observation as it was (collect.ts): only a complete, parsed listing changes anything
    try {
      const { items, problems } = parseSherlockApp(r.body);
      return { ok: true, complete: items.length > 0, httpStatus: r.status, bytes: r.bytes, contentSha256: r.sha256, pages: 1, items, notes: problems };
    } catch (e) { return { ok: false, httpStatus: r.status, error: `page structure not recognised: ${(e as Error).message}`, retryable: false, retryAfterSeconds: null }; }
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// HackenProof: https://hackenproof.com/programs?page=N (server-rendered cards).

export const HACKENPROOF_URL = "https://hackenproof.com/programs";
const stripTags = (s: string) => s.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

export function parseHackenproofPage(html: string): ExtractedOpportunity[] {
  const out: ExtractedOpportunity[] = [];
  for (const art of html.match(/<article\b[\s\S]*?<\/article>/g) ?? []) {
    const slug = /href="\/programs\/([a-z0-9][a-z0-9-]*)"/i.exec(art)?.[1];
    const name = /<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(art)?.[1];
    if (!slug || !name) continue;
    const title = stripTags(name);
    const o = emptyOpportunity(`hackenproof:${slug}`, title.replace(/\s+(smart contracts?|web( and mobile)?|web & mobile|bug bounty)$/i, "").trim() || title);
    o.programmeName = title; o.platform = "HackenProof"; o.officialUrl = `https://hackenproof.com/programs/${slug}`;
    const pairs = new Map<string, string>();
    for (const m of art.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)) pairs.set(stripTags(m[1]!).replace(/:$/, "").toLowerCase(), stripTags(m[2]!));
    const upTo = pairs.get("up to");
    if (upTo) { const a = amountsIn(upTo); o.maxReward = a.length ? Math.max(...a) : null; o.rewardCurrency = a.length ? "USD" : null; o.rewardText = upTo; o.rewardType = a.length ? "up_to" : null; }
    o.launchedAt = isoDate(pairs.get("started date")); o.sourceUpdatedAt = isoDate(pairs.get("last updated"));
    const statusText = stripTags(/<span[^>]*>\s*(?:<!--[\s\S]*?-->\s*)*<span[^>]*aria-hidden="true"[^>]*><\/span>([\s\S]*?)<\/span>/i.exec(art)?.[1] ?? "").toLowerCase();
    o.statusClaim = /live|active|open/.test(statusText) ? "active" : /pause/.test(statusText) ? "paused" : /close|finish|ended/.test(statusText) ? "closed" : null;
    const desc = /<p[^>]*>([\s\S]*?)<\/p>/i.exec(art)?.[1]; o.description = desc ? stripTags(desc).slice(0, 600) : null;
    const tags = [...art.matchAll(/<li[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>\s*<\/li>/g)].map((m) => stripTags(m[1]!)).filter(Boolean);
    const c = classifyTags(tags); o.chains = c.chains; o.assetTypes = c.assetTypes; o.technologies = c.technologies;
    if (/smart contract/i.test(title) || tags.some((t) => /smart contract/i.test(t))) o.assetTypes = uniqCI(["Smart contract", ...o.assetTypes]);
    o.sourceTitle = title;
    if (o.maxReward === null) o.unresolved.push("maxReward");
    out.push(o);
  }
  return out;
}

export const hackenproof: SourceAdapter = {
  key: "hackenproof", hosts: ["hackenproof.com"],
  async retrieve(get, ctx) {
    const robots = await checkRobots(get, HACKENPROOF_URL, ctx.robots);
    if (!robots.allowed) return { ok: false, httpStatus: null, error: `robots.txt: ${robots.reason}`, retryable: true, retryAfterSeconds: 3600 };
    const items: ExtractedOpportunity[] = []; const seen = new Set<string>(); let bytes = 0; let pages = 0; let complete = false; const shas: string[] = [];
    for (let page = 1; page <= 60; page += 1) {
      if (page > 1) await ctx.sleep(2000); // polite pacing between pages
      const r = await get(page === 1 ? HACKENPROOF_URL : `${HACKENPROOF_URL}?page=${page}`, { maxBytes: 4 * 1024 * 1024 });
      if (r.status === 429 || r.status >= 500) return { ok: false, httpStatus: r.status, error: `HTTP ${r.status} on page ${page}`, retryable: true, retryAfterSeconds: r.retryAfterSeconds };
      if (r.status !== 200) return { ok: false, httpStatus: r.status, error: `HTTP ${r.status} on page ${page}`, retryable: false, retryAfterSeconds: null };
      pages += 1; bytes += r.bytes; shas.push(r.sha256);
      const found = parseHackenproofPage(r.body).filter((o) => !seen.has(o.sourceRef));
      if (!found.length) { complete = page > 1 || items.length > 0; break; }
      for (const o of found) { seen.add(o.sourceRef); items.push(o); }
    }
    return { ok: true, complete, httpStatus: 200, bytes, contentSha256: createHash("sha256").update(shas.join(",")).digest("hex"), pages, items,
      notes: complete ? [] : ["pagination did not end within 60 pages; the listing is treated as incomplete, so nothing is marked delisted"] };
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// Immunefi: https://immunefi.com/public-api/bounties.json — a public JSON feed of every programme. robots.txt is `Allow: /` and the
// response is `cache-control: public`. It carries official status, rewards, chains and the in-scope assets (GitHub/docs URLs), so it
// confirms programmes and gives verified repositories. It is DISABLED by default and the registry keeps it off pending an owner decision
// on whether Immunefi's Terms of Use permit reading this endpoint (see docs/source-access-decisions.md); enabling is an operator action.

export const IMMUNEFI_URL = "https://immunefi.com/public-api/bounties.json";
type ImmunefiAsset = { url?: string; type?: string };
export type ImmunefiProgram = { slug?: string; project?: string; maxBounty?: number | null; rewardsToken?: string | null; ecosystem?: string[]; productType?: string[]; projectType?: string[];
  kyc?: boolean | null; isPaused?: boolean; inviteOnly?: boolean; launchDate?: string | null; updatedDate?: string | null; endDate?: string | null; assets?: ImmunefiAsset[]; githubUrl?: string | null; websiteUrl?: string | null };

export function parseImmunefi(json: unknown): { items: ExtractedOpportunity[]; problems: string[] } {
  if (!Array.isArray(json)) throw new Error("the public-api response is not a JSON array");
  const items: ExtractedOpportunity[] = []; const problems: string[] = []; const seen = new Set<string>();
  for (const raw of json as ImmunefiProgram[]) {
    if (!raw || typeof raw.slug !== "string" || !raw.slug) { problems.push("skipped a programme without a slug"); continue; }
    if (seen.has(raw.slug)) { problems.push(`duplicate slug ${raw.slug}`); continue; }
    seen.add(raw.slug);
    const o = emptyOpportunity(`immunefi:${raw.slug}`, (raw.project && String(raw.project).trim()) || raw.slug);
    o.programmeName = (raw.project && String(raw.project).trim()) || raw.slug;
    o.platform = "Immunefi";
    o.officialUrl = `https://immunefi.com/bug-bounty/${raw.slug}/information`;
    o.maxReward = typeof raw.maxBounty === "number" && raw.maxBounty > 0 ? raw.maxBounty : null;
    // maxBounty is a US-dollar figure; rewardsToken is only the token the reward is PAID in ("OUSD", "CAKE or USDT", "USDC, SUSHI").
    // Storing the payout token as the currency made 52 active programmes "conflicting" with the board's "USD" for the same number
    // and left their reward unscored (seen 9 Dec 2026). The currency of the figure is USD; the payout token is kept as text.
    const paidIn = raw.rewardsToken ? String(raw.rewardsToken).trim().slice(0, 80) : "";
    o.rewardCurrency = o.maxReward !== null ? "USD" : null;
    o.rewardText = paidIn && !/^(usd|usdc|usdt|dai)$/i.test(paidIn) ? `paid in ${paidIn}` : null;
    o.rewardType = o.maxReward !== null ? "up_to" : null;
    o.chains = uniqCI((raw.ecosystem ?? []).map(String));
    const assetTypes = new Set<string>();
    const repos: string[] = [];
    for (const a of raw.assets ?? []) {
      if (a?.type === "smart_contract") assetTypes.add("Smart contract");
      else if (a?.type === "websites_and_applications" || a?.type === "web") assetTypes.add("Websites & apps");
      else if (a?.type === "blockchain_dlt") assetTypes.add("Blockchain/DLT");
      const u = a?.url && /^https?:\/\//.test(a.url) ? normaliseUrl(a.url) : null;
      if (u && /github\.com\//i.test(u)) repos.push(u);
    }
    o.assetTypes = [...assetTypes];
    o.technologies = uniqCI([...(raw.productType ?? []), ...(raw.projectType ?? [])].map(String));
    o.otherUrls = [...new Set(repos)].slice(0, 50);
    o.kycRequired = typeof raw.kyc === "boolean" ? raw.kyc : null;
    o.statusClaim = raw.isPaused ? "paused" : "active";
    o.launchedAt = raw.launchDate ? String(raw.launchDate).slice(0, 10) : null;
    o.sourceUpdatedAt = raw.updatedDate ? String(raw.updatedDate).slice(0, 10) : null;
    o.sourceTitle = o.programmeName;
    if (raw.inviteOnly) o.unresolved.push("inviteOnly");
    if (o.maxReward === null) o.unresolved.push("maxReward");
    items.push(o);
  }
  return { items, problems };
}

export const immunefi: SourceAdapter = {
  key: "immunefi", hosts: ["immunefi.com"],
  async retrieve(get, ctx) {
    const robots = await checkRobots(get, IMMUNEFI_URL, ctx.robots);
    if (!robots.allowed) return { ok: false, httpStatus: null, error: `robots.txt: ${robots.reason}`, retryable: true, retryAfterSeconds: 3600 };
    const r = await get(IMMUNEFI_URL, { accept: "application/json", maxBytes: 16 * 1024 * 1024 });
    if (r.status === 429 || r.status >= 500) return { ok: false, httpStatus: r.status, error: `HTTP ${r.status}`, retryable: true, retryAfterSeconds: r.retryAfterSeconds };
    if (r.status !== 200) return { ok: false, httpStatus: r.status, error: `HTTP ${r.status}`, retryable: false, retryAfterSeconds: null };
    try {
      const { items, problems } = parseImmunefi(JSON.parse(r.body));
      return { ok: true, complete: items.length > 0, httpStatus: r.status, bytes: r.bytes, contentSha256: r.sha256, pages: 1, items, notes: problems.slice(0, 20) };
    } catch (e) { return { ok: false, httpStatus: r.status, error: `could not parse the public-api response: ${(e as Error).message}`, retryable: false, retryAfterSeconds: null }; }
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// Cantina (owner's word, 10 Dec 2026: "pull cantina just like we did with immunefi"). Cantina's listing is built in the browser from
// /api/, which robots.txt disallows, and that is never touched. The route used is the one robots.txt allows and points crawlers to:
// https://cantina.xyz/sitemap.xml (an index) -> its sitemap file(s) -> each https://cantina.xyz/bounties/<uuid> page, which is
// server-rendered and carries the programme as a `"bounty":{...}` object in its React Server Components stream (the visible text is
// read as a fallback). Competitions (/competitions/<uuid>) are out of scope. Requests are sequential, 2 s apart, at most
// CANTINA_MAX_PAGES programme pages a run; robots.txt is read at the start of every run and the run stops if it disallows the route.

export const CANTINA_ORIGIN = "https://cantina.xyz";
export const CANTINA_SITEMAP_URL = `${CANTINA_ORIGIN}/sitemap.xml`;
/** robots.txt's Disallow list as read on 2026-12-10, refused in code whatever robots.txt says later (a later Disallow is also honoured). */
export const CANTINA_DISALLOWED_PREFIXES = ["/api/", "/api", "/code/", "/login", "/logout", "/signup", "/sow", "/cdn-cgi/"] as const;
export const CANTINA_MAX_PAGES = 150;
export const CANTINA_MAX_SITEMAPS = 5;
/** Pause before every request after the first (robots.txt, sitemaps, pages). Never below 1.5 s. */
export const CANTINA_GAP_MS = 2000;
/** More page failures than this in one run stop the run (the source then backs off like any failed source). */
export const CANTINA_MAX_PAGE_FAILURES = 5;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The only URLs the Cantina adapter may request: https://cantina.xyz/robots.txt, /sitemap.xml, /sitemap-<n>.xml and
 * /bounties/<uuid>, with no query, fragment, credentials or port. Anything under a disallowed prefix is refused first.
 */
export function cantinaUrlAllowed(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "https:" || u.hostname !== "cantina.xyz" || u.port || u.username || u.password || u.search || u.hash) return false;
  let path: string;
  try { path = decodeURIComponent(u.pathname).toLowerCase(); } catch { return false; }
  if (path.includes("..") || path.includes("//")) return false;
  if (CANTINA_DISALLOWED_PREFIXES.some((p) => path.startsWith(p))) return false;
  if (path === "/robots.txt" || path === "/sitemap.xml" || /^\/sitemap-\d{1,3}\.xml$/.test(path)) return true;
  const m = /^\/bounties\/([^/]+)$/.exec(path);
  return !!m && UUID_RE.test(m[1]!);
}

/** The programme page for a Cantina bounty id, or null when the id is not a UUID. The adapter builds no other page URL. */
export function cantinaBountyUrl(id: string): string | null {
  return UUID_RE.test(id) ? `${CANTINA_ORIGIN}/bounties/${id.toLowerCase()}` : null;
}

const xmlUnescape = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

/** A sitemap file: either an index (child sitemap files) or a URL set (Cantina programme page ids, in order, without duplicates). */
export function parseCantinaSitemap(xml: string): { kind: "index" | "urlset" | "unknown"; sitemaps: string[]; bountyIds: string[]; otherUrls: number } {
  const locs = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => xmlUnescape(m[1]!));
  const kind = /<sitemapindex[\s>]/.test(xml) ? "index" : /<urlset[\s>]/.test(xml) ? "urlset" : "unknown";
  if (kind === "index") return { kind, sitemaps: [...new Set(locs.filter((l) => cantinaUrlAllowed(l) && /\/sitemap(-\d+)?\.xml$/.test(l)))], bountyIds: [], otherUrls: 0 };
  const ids: string[] = []; let other = 0;
  for (const l of locs) {
    const m = /^https:\/\/cantina\.xyz\/bounties\/([0-9a-f-]{36})\/?$/i.exec(l);
    if (m && UUID_RE.test(m[1]!)) { const id = m[1]!.toLowerCase(); if (!ids.includes(id)) ids.push(id); } else other += 1;
  }
  return { kind, sitemaps: [], bountyIds: ids, otherUrls: other };
}

type CantinaRewardRow = { severity?: string; minReward?: string | number | null; maxReward?: string | number | null };
type CantinaAssetGroup = { name?: string; description?: string; outOfScope?: boolean; hidden?: boolean; rewards?: CantinaRewardRow[]; assets?: Array<{ name?: string; reference?: string; description?: string; hidden?: boolean }>; subGroups?: CantinaAssetGroup[] };
type CantinaBounty = { id?: string; name?: string; url?: string; company?: { name?: string; handle?: string; website?: string | null; github?: string | null; twitter?: string | null } | null;
  timeframe?: { start?: string | null; end?: string | null } | null; status?: string; currencyCode?: string | null; totalRewardPot?: string | number | null; submissionFee?: string | number | null;
  instructions?: string; kycRequired?: boolean | null; totalFindings?: number | null; kind?: string; assetGroups?: CantinaAssetGroup[] };

/**
 * Cantina's status words (page data or the visible badge) as a status claim. Every phase after "live" takes no new reports; "migrated"
 * (seen on 5 programmes on 10 Dec 2026) is a programme moved elsewhere, so this page takes none either.
 */
export function cantinaStatus(raw: string | null | undefined): ExtractedOpportunity["statusClaim"] | undefined {
  const s = (raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!s) return undefined;
  if (s === "live" || s === "active" || s === "open") return "active";
  if (s === "paused" || s === "on_hold") return "paused";
  if (/^(judging|escalations?|escalations_ended|reviewing_escalations|complete|completed|ended|closed|finished|retired|archived|migrated)$/.test(s)) return "closed";
  return undefined; // a word not seen before: not guessed
}

const STABLE_ONLY = /^(usd|usdc|usdt|dai|usds|pyusd)$/i;
const toAmount = (v: unknown): number | null => { const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/,/g, "")) : NaN; return Number.isFinite(n) && n > 0 ? n : null; };
const fmtAmount = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** "https://github.com/Owner/Repo/blob/x" -> "https://github.com/owner/repo" (repo-resolve.ts rules); null when it is not a repository link. */
export function githubRepo(raw: string): string | null {
  const r = githubRepoFromUrl(raw.trim());
  return r ? `https://github.com/${r}` : null;
}

/** In-scope repositories: every link in a listed in-scope asset group, plus links in the text that belong to the project's own GitHub org. */
function cantinaRepos(groups: CantinaAssetGroup[], text: string, org: string | null): string[] {
  const out: string[] = [];
  const walk = (gs: CantinaAssetGroup[]) => { for (const g of gs) { if (g.outOfScope || g.hidden) continue; for (const a of g.assets ?? []) { if (a.hidden) continue; const r = githubRepo(a.reference ?? "") ?? githubRepo(a.description ?? ""); if (r) out.push(r); } walk(g.subGroups ?? []); } };
  walk(groups);
  if (org) for (const m of text.matchAll(/https?:\/\/(?:www\.)?github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/gi)) { const r = githubRepo(m[0]); if (r && r.split("/")[3]!.toLowerCase() === org.toLowerCase()) out.push(r); }
  return uniqCI(out).slice(0, 50);
}

function cantinaTiers(groups: CantinaAssetGroup[]): ExtractedOpportunity["tiers"] {
  const out: ExtractedOpportunity["tiers"] = [];
  for (const g of groups) {
    if (g.outOfScope || g.hidden) continue;
    for (const r of g.rewards ?? []) {
      const max = toAmount(r.maxReward); const min = toAmount(r.minReward);
      if (!r.severity || max === null) continue;
      out.push(tier(r.severity, g.name ?? null, min !== null ? `$${fmtAmount(min)} - $${fmtAmount(max)}` : `Up to $${fmtAmount(max)}`));
    }
  }
  return out.slice(0, 40);
}

/** The first paragraph of the programme's own text, without markdown headings or links' syntax, at most 600 characters. */
function firstParagraph(md: string): string | null {
  for (const para of md.split(/\n\s*\n/)) {
    const t = para.split("\n").filter((l) => !/^\s*(#|\||[-*_]{3,}\s*$|!\[)/.test(l)).join(" ").replace(/\[![A-Z]+\]\s*/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`>]/g, "").replace(/\s+/g, " ").trim();
    if (t.length >= 40) return t.slice(0, 600);
  }
  return null;
}

function applyReward(o: ExtractedOpportunity, amount: number | null, code: string | null): void {
  o.maxReward = amount;
  if (amount === null) { o.unresolved.push("maxReward"); return; }
  o.rewardType = "up_to";
  const c = (code ?? "").trim();
  // As with Immunefi: a US-dollar or stablecoin pot is "USD". A pot stated with a token ("USDC + rEUL", "BOLD") keeps Cantina's own wording,
  // which is also what the community board stores for these programmes, so the two never disagree over the same figure.
  if (!c || STABLE_ONLY.test(c)) o.rewardCurrency = "USD";
  else { o.rewardCurrency = c.slice(0, 40); o.rewardText = `${fmtAmount(amount)} ${c}`.slice(0, 120); }
}

function fromFlightBounty(b: CantinaBounty, id: string, texts: Map<string, string>): { item: ExtractedOpportunity; problems: string[] } {
  const problems: string[] = [];
  const company = b.company?.name?.trim() || null;
  const name = typeof b.name === "string" && b.name.trim() ? b.name.trim() : null;
  const o = emptyOpportunity(`cantina:${id}`, company ?? name ?? id);
  o.programmeName = name ?? company; o.platform = "Cantina"; o.officialUrl = cantinaBountyUrl(id);
  applyReward(o, toAmount(b.totalRewardPot), b.currencyCode ?? null);
  const fee = toAmount(b.submissionFee);
  o.submissionFee = fee !== null ? { amount: fee, note: "deposit per submission" } : null;
  o.kycRequired = typeof b.kycRequired === "boolean" ? b.kycRequired : null;
  o.findingsCount = typeof b.totalFindings === "number" && b.totalFindings >= 0 ? b.totalFindings : null;
  o.launchedAt = typeof b.timeframe?.start === "string" && /^\d{4}-\d{2}-\d{2}/.test(b.timeframe.start) ? b.timeframe.start.slice(0, 10) : null;
  const claim = cantinaStatus(b.status);
  if (claim === undefined) { o.unresolved.push("status"); if (b.status) problems.push(`${id}: status "${String(b.status).slice(0, 40)}" not recognised; left unstated`); }
  else o.statusClaim = claim;
  const md = typeof b.instructions === "string" ? (/^\$[0-9a-f]+$/i.test(b.instructions) ? texts.get(b.instructions.slice(1)) ?? "" : b.instructions) : "";
  const groups = Array.isArray(b.assetGroups) ? b.assetGroups : [];
  o.otherUrls = cantinaRepos(groups, md, b.company?.github ?? null);
  o.tiers = cantinaTiers(groups);
  const scopeText = [md, ...groups.filter((g) => !g.outOfScope).map((g) => `${g.name ?? ""} ${g.description ?? ""}`)].join("\n");
  const assetTypes: string[] = [];
  if (o.otherUrls.length || /smart contracts?/i.test(scopeText)) assetTypes.push("Smart contract");
  if (/web ?(application|app|interface)|website/i.test(scopeText)) assetTypes.push("Websites & apps");
  o.assetTypes = assetTypes;
  o.description = md ? firstParagraph(md) : null;
  o.sourceTitle = company && name ? `${company} / ${name}` : (name ?? company);
  return { item: o, problems };
}

const visibleSegments = (html: string): string[] =>
  html.replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ")
    .split(/<[^>]+>/).map((s) => stripTags(s)).filter(Boolean);

/** Fallback when the page data is missing: the server-rendered visible text ("Total reward", "Findings submitted", "Start date", the badge). */
function fromVisibleText(html: string, id: string): { item: ExtractedOpportunity; problems: string[] } | null {
  const title = stripTags(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  const t = /^(.+?)\s*\/\s*(.+?)\s+bounty\s*\|\s*Cantina$/i.exec(title);
  if (!t) return null;
  const seg = visibleSegments(html);
  const after = (label: RegExp) => { const i = seg.findIndex((s) => label.test(s)); return i >= 0 ? seg[i + 1] ?? null : null; };
  const o = emptyOpportunity(`cantina:${id}`, t[1]!.trim());
  o.programmeName = t[2]!.trim(); o.platform = "Cantina"; o.officialUrl = cantinaBountyUrl(id); o.sourceTitle = `${t[1]!.trim()} / ${t[2]!.trim()}`;
  const REWARD_LABEL = /^(total|maximum|max\.?) reward$/i;
  const reward = after(REWARD_LABEL);
  if (reward) {
    const m = /^(?:up to\s*)?(\$|US\$)?\s*([\d][\d,]*(?:\.\d+)?)\s*(.*)$/i.exec(reward);
    applyReward(o, m ? toAmount(m[2]) : null, m ? (m[1] ? "USD" : m[3]!.trim() || null) : null);
    if (!m) o.rewardText = reward.slice(0, 120);
  } else o.unresolved.push("maxReward");
  const findings = after(/^Findings submitted$/i); o.findingsCount = findings && /^\d+$/.test(findings) ? Number(findings) : null;
  o.launchedAt = isoDate(after(/^Start date$/i));
  const deposit = after(/^Deposit required$/i); const fee = deposit ? amountsIn(deposit)[0] ?? null : null;
  o.submissionFee = fee !== null ? { amount: fee, note: "deposit per submission" } : null;
  o.kycRequired = seg.some((s) => /^KYC$/i.test(s)) ? /required/i.test(after(/^KYC$/i) ?? "") : null;
  const badgeEnd = seg.findIndex((s) => REWARD_LABEL.test(s));
  const badge = seg.slice(0, badgeEnd >= 0 ? badgeEnd : 40).map((s) => cantinaStatus(s)).find((c) => c !== undefined);
  if (badge === undefined) o.unresolved.push("status"); else o.statusClaim = badge;
  const body = html.replace(/<script\b[\s\S]*?<\/script>/gi, " ");
  const org = [...body.matchAll(/href="https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/?"/gi)].map((m) => m[1]!)[0] ?? null;
  o.otherUrls = cantinaRepos([], [...body.matchAll(/href="([^"]+)"/g)].map((m) => xmlUnescape(m[1]!)).join("\n"), org);
  if (o.otherUrls.length) o.assetTypes = ["Smart contract"];
  return { item: o, problems: [`${id}: page data not found; read from the visible text`] };
}

/**
 * One Cantina programme page. Never throws: a page whose layout is not recognised gives { item: null } and a problem. Nothing of the page is
 * kept but the extracted fields (no HTML is stored).
 */
export function parseCantinaBountyPage(html: string, id: string): { item: ExtractedOpportunity | null; via: "page-data" | "visible-text" | null; problems: string[] } {
  try {
    const flight = rscFlight(html);
    const at = flight.indexOf(`"bounty":{"id":"${id.toLowerCase()}"`);
    if (at >= 0) {
      const b = jsonObjectAt(flight, at + '"bounty":'.length) as CantinaBounty;
      const r = fromFlightBounty(b, id.toLowerCase(), flightTexts(flight));
      return { item: r.item, via: "page-data", problems: r.problems };
    }
  } catch (e) { /* fall through to the visible text */ void e; }
  try {
    const r = fromVisibleText(html, id.toLowerCase());
    if (r) return { item: r.item, via: "visible-text", problems: r.problems };
  } catch (e) { return { item: null, via: null, problems: [`${id}: page not readable: ${(e as Error).message}`.slice(0, 200)] }; }
  return { item: null, via: null, problems: [`${id}: page layout not recognised`] };
}

const BOT_CHECK = /<title>\s*(just a moment|attention required|access denied|security check)|cf-chl-|challenges\.cloudflare\.com|cf_chl_opt|<form[^>]+action="\/login/i;

export const cantina: SourceAdapter = {
  key: "cantina", hosts: ["cantina.xyz"],
  async retrieve(get, ctx) {
    let requests = 0;
    // Every request goes through this guard: Cantina host and allowed paths only, never a redirect followed, 2 s between requests.
    const guarded: HttpGet = async (url, o = {}) => {
      if (!cantinaUrlAllowed(url)) throw new BountyError("cantina_path_refused", `refused to request ${url.slice(0, 120)}: not a Cantina sitemap or programme page`);
      if (requests > 0) await ctx.sleep(Math.max(1500, CANTINA_GAP_MS));
      requests += 1;
      return get(url, { ...o, followRedirects: false });
    };
    const stop = (error: string, r?: { status: number; retryAfterSeconds: number | null }, retryable = true): SourceFetchResult =>
      ({ ok: false, httpStatus: r?.status ?? null, error, retryable, retryAfterSeconds: r?.retryAfterSeconds ?? (retryable ? null : 86_400) });
    const refusal = (r: { status: number; body: string; location?: string | null }) =>
      r.status === 401 || r.status === 403 ? `HTTP ${r.status}` : r.status >= 300 && r.status < 400 && /\/(login|signup|sign-in|auth)/i.test(r.location ?? "") ? `redirect to ${r.location}` : BOT_CHECK.test(r.body.slice(0, 20_000)) && !r.body.includes('"bounty":{"id"') ? "a bot check or sign-in page" : null;

    // 1. robots.txt, read afresh each run (the robots map is per run): the sitemap and /bounties/ must both be allowed.
    for (const probe of [CANTINA_SITEMAP_URL, `${CANTINA_ORIGIN}/bounties/00000000-0000-0000-0000-000000000000`]) {
      const robots = await checkRobots(guarded, probe, ctx.robots);
      if (!robots.allowed) return stop(`blocked by robots.txt for ${new URL(probe).pathname.replace(/[0-9a-f-]{36}$/, "<id>")} (${robots.reason}); Cantina run stopped`, undefined, false);
    }

    // 2. Sitemap index -> sitemap files -> programme ids.
    const sitemapQueue = [CANTINA_SITEMAP_URL]; const read = new Set<string>(); const ids: string[] = []; const shas: string[] = []; let bytes = 0; let pages = 0;
    while (sitemapQueue.length && read.size < CANTINA_MAX_SITEMAPS) {
      const url = sitemapQueue.shift()!; if (read.has(url)) continue; read.add(url);
      if (!(await checkRobots(guarded, url, ctx.robots)).allowed) return stop(`blocked by robots.txt for ${new URL(url).pathname}; Cantina run stopped`, undefined, false);
      const r = await guarded(url, { accept: "application/xml,text/xml;q=0.9,*/*;q=0.5", maxBytes: 4 * 1024 * 1024 });
      const why = refusal(r); if (why) return stop(`${why} on ${new URL(url).pathname}; Cantina run stopped, nothing worked around`, r, false);
      if (r.status === 429 || r.status >= 500) return stop(`HTTP ${r.status} on ${new URL(url).pathname}`, r);
      if (r.status !== 200) return stop(`HTTP ${r.status} on ${new URL(url).pathname}`, r, false);
      pages += 1; bytes += r.bytes; shas.push(r.sha256);
      const sm = parseCantinaSitemap(r.body);
      if (sm.kind === "index") sitemapQueue.push(...sm.sitemaps);
      else if (sm.kind === "urlset") for (const id of sm.bountyIds) if (!ids.includes(id)) ids.push(id);
      else return stop(`${new URL(url).pathname} is not a sitemap`, r, false);
    }
    const notes: string[] = [];
    if (sitemapQueue.length) notes.push(`more than ${CANTINA_MAX_SITEMAPS} sitemap files; the rest were not read`);
    if (!ids.length) return { ok: true, complete: false, httpStatus: 200, bytes, contentSha256: createHash("sha256").update(shas.join(",")).digest("hex"), pages, items: [], notes: ["the sitemap lists no /bounties/ pages", ...notes] };
    const todo = ids.slice(0, CANTINA_MAX_PAGES);
    if (ids.length > todo.length) notes.push(`the sitemap lists ${ids.length} programmes; only the first ${CANTINA_MAX_PAGES} were read this run`);

    // 3. Each programme page, one at a time. A bad page is noted and skipped; it never fails the run.
    const items: ExtractedOpportunity[] = []; let failed = 0; let gone = 0; let viaText = 0;
    for (const id of todo) {
      const url = cantinaBountyUrl(id); if (!url) continue;
      if (!(await checkRobots(guarded, url, ctx.robots)).allowed) return stop("blocked by robots.txt for /bounties/<id>; Cantina run stopped", undefined, false);
      let r;
      try { r = await guarded(url, { maxBytes: 2 * 1024 * 1024 }); } catch (e) { failed += 1; notes.push(`${id}: ${(e as Error).message}`.slice(0, 200)); if (failed > CANTINA_MAX_PAGE_FAILURES) return stop(`${failed} programme pages failed; Cantina run stopped`); continue; }
      const why = refusal(r); if (why) return stop(`${why} on /bounties/${id}; Cantina run stopped, nothing worked around`, r, false);
      if (r.status === 429) return stop(`HTTP 429 on /bounties/${id}; Cantina run stopped`, r);
      if (r.status === 404 || r.status === 410) { gone += 1; notes.push(`${id}: HTTP ${r.status} (listed in the sitemap, page gone)`); continue; }
      if (r.status !== 200) { failed += 1; notes.push(`${id}: HTTP ${r.status}`); if (failed > CANTINA_MAX_PAGE_FAILURES) return stop(`${failed} programme pages failed; Cantina run stopped`, r); continue; }
      pages += 1; bytes += r.bytes; shas.push(r.sha256);
      const p = parseCantinaBountyPage(r.body, id);
      notes.push(...p.problems);
      if (!p.item) { failed += 1; if (failed > CANTINA_MAX_PAGE_FAILURES) return stop(`${failed} programme pages failed; Cantina run stopped`, r, false); continue; }
      if (p.via === "visible-text") viaText += 1;
      items.push(p.item);
    }
    // Complete (so a programme that left the sitemap is marked no longer listed, as for Immunefi) only when every listed page was read.
    const complete = items.length > 0 && failed === 0 && ids.length === todo.length && !sitemapQueue.length;
    if (failed) notes.unshift(`${failed} programme page(s) could not be read; the listing is treated as incomplete, so nothing is marked delisted`);
    if (gone) notes.unshift(`${gone} sitemap programme page(s) answered 404/410`);
    if (viaText) notes.unshift(`${viaText} page(s) read from the visible text (page data missing)`);
    notes.unshift(`${requests} requests: robots.txt, ${read.size} sitemap file(s), ${todo.length} programme page(s)`);
    return { ok: true, complete, httpStatus: 200, bytes, contentSha256: createHash("sha256").update(shas.join(",")).digest("hex"), pages, items, notes: notes.slice(0, 40) };
  },
};

/** A source registered so its state is visible but never fetched (none at present; kept for a source that loses its permitted route). */
export const blockedAdapter = (key: string, reason: string): SourceAdapter => ({ key, hosts: [], blocked: reason, retrieve: async () => ({ ok: false, httpStatus: null, error: reason, retryable: false, retryAfterSeconds: null }) });

export const ADAPTERS: Record<string, SourceAdapter> = { "community-board": communityBoard, sherlock, hackenproof, immunefi, cantina };
