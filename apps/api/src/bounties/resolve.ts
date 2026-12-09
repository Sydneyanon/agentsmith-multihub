import { ATTRIBUTION_RULES, type ExtractedOpportunity } from "./types.js";

/**
 * Resolves a programme's displayed fields from everything its sources said. Pure and deterministic.
 * - Each field takes the value from the most authoritative source that states it (0 operator, 3 official platform, 4 community
 *   board, 5 X, 6 other); a tie goes to the most recent observation.
 * - Every differing value from another source is kept as a conflict, so a community figure never silently replaces an official
 *   one and an official figure never silently erases what the community reported.
 * - Verification and status come only from what sources actually said and when, never from the absence of a contrary signal.
 * - project_announced (a bounty announced on the project's own social account), see `announcementOf`:
 *   - likely: the post's author is the project by the heuristic of extract.ts attributePost (posterRole first_party_likely: its handle
 *     or name matches a domain or programme the post links). Domain or handle similarity NEVER gives more than likely;
 *   - confirmed: the author account is linked to the programme by (a) an official platform listing that names or links the account
 *     (an x.com / twitter.com profile URL, or a socialAccounts entry, on an official_platform observation), or (b) an operator
 *     correction `socialAccount` mapping the account to the programme (a correction always carries a note).
 *   Without an official listing, confirmed ranks above a community report and likely below it.
 * - No silent upgrade: a social observation counts towards project_announced only when it was assessed under the current rules
 *   (its fields carry attributionRules = ATTRIBUTION_RULES, written when the observation is recorded), or when an operator action
 *   (an `announcementReview` or a `socialAccount` correction, each recorded with its author, note and time) asks for it. An
 *   observation recorded before this level existed therefore resolves exactly as before, however often it is re-resolved.
 */
export type SourceKind = "official_platform" | "community_index" | "social" | "manual" | "operator";
export type ObservationInput = {
  id: string; sourceKey: string; sourceKind: SourceKind; authority: number; listed: boolean;
  firstObservedAt: string; lastObservedAt: string; sourceUrl: string | null; fields: Partial<ExtractedOpportunity> & Record<string, unknown>;
};
export type ResolvedField = { value: unknown; source: string; authority: number; observedAt: string; conflicts: Array<{ value: unknown; source: string; authority: number }> };
export type Resolution = {
  projectName: string;
  resolved: Record<string, ResolvedField>;
  status: "active" | "reported_active" | "paused" | "closed" | "no_longer_listed" | "unknown" | "requires_verification";
  statusBasis: string;
  verification: "official_confirmed" | "official_stale" | "community_reported" | "project_announced" | "social_reported" | "unverified" | "conflicting";
  /** The evidence for project_announced (likely vs confirmed); null for every other level. */
  announcement?: Announcement | null;
  lastVerifiedAt: string | null;
  needsVerification: boolean;
  reasons: string[];
  /** Who posted the best social observation and why it was read that way (extract.ts attributePost); null without one. */
  socialBasis?: string | null;
};
export type Announcement = {
  strength: "likely" | "confirmed";
  /** the social observation announcing it, and its author's handle (lower case, no "@") */
  observationId: string; handle: string;
  /** why this strength, in words (credibility.why and the verification reasons) */
  reason: string;
  /** how the author was attributed (posterBasis of the observation) */
  basis: string;
  /** what links the account to the programme; null for likely */
  linkedBy: { kind: "official_listing" | "operator_mapping"; source: string; observationId: string; note: string | null; by: string | null; at: string } | null;
  /** what made the observation count: assessed under the current rules when recorded, or an explicit operator action */
  trigger: "observation" | "operator_review" | "operator_mapping";
};
const POSTER_RANK: Record<string, number> = { first_party_likely: 0, first_party_possible: 1, third_party: 2, unknown: 3 };

export const RESOLVED_FIELDS = [
  "projectName", "programmeName", "platform", "officialUrl", "maxReward", "rewardCurrency", "rewardText", "rewardType", "tiers", "chains",
  "technologies", "categories", "assetTypes", "kycRequired", "pocRequired", "submissionFee", "launchedAt", "sourceUpdatedAt", "description", "findingsCount",
] as const;
/** Fields where two sources disagreeing is a material conflict that blocks "confirmed". */
const MATERIAL = new Set(["maxReward", "rewardCurrency", "officialUrl", "platform"]);
export const OFFICIAL_FRESH_HOURS = 48;

const present = (v: unknown) => v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0) && v !== "";
const USD_PEGGED = /^(usd|usdc|usdt|dai|usds|pyusd)$/i;
const canonField = (f: string, v: unknown): unknown => (f === "rewardCurrency" && typeof v === "string" && USD_PEGGED.test(v.trim()) ? "USD" : v);
const canon = (v: unknown): string => JSON.stringify(Array.isArray(v) ? [...v].map((x) => (typeof x === "string" ? x.toLowerCase() : x)).sort() : typeof v === "string" ? v.trim().toLowerCase() : v);

const normHandle = (h: unknown): string | null => (typeof h === "string" && /^@?[A-Za-z0-9_]{1,30}$/.test(h.trim()) ? h.trim().replace(/^@/, "").toLowerCase() : null);
const PROFILE = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,30})\/?(?:[?#].*)?$/i;
/** The author handle of a social observation: the stamped posterHandle, else the handle of its x.com post URL or of "(@handle)". */
function handleOf(o: ObservationInput): string | null {
  return normHandle(o.fields.posterHandle)
    ?? normHandle(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,30})\/status\//i.exec(o.sourceUrl ?? "")?.[1])
    ?? normHandle(/\(@([A-Za-z0-9_]{1,30})\)/.exec(String(o.fields.sourceAuthor ?? ""))?.[1]);
}
/** Accounts an official platform listing names or links: x.com / twitter.com profile URLs and socialAccounts entries, never a domain. */
function officialAccounts(o: ObservationInput): string[] {
  const urls = [o.fields.officialUrl, ...(Array.isArray(o.fields.otherUrls) ? o.fields.otherUrls : [])].filter((u): u is string => typeof u === "string");
  const named = Array.isArray(o.fields.socialAccounts) ? o.fields.socialAccounts : [];
  return [...urls.map((u) => normHandle(PROFILE.exec(u.trim())?.[1])), ...named.map((a) => (typeof a === "string" ? normHandle(PROFILE.exec(a.trim())?.[1] ?? a) : null))]
    .filter((h): h is string => !!h);
}

/** The strongest first-party announcement among a programme's social observations, under the rules in the header; null if none. */
export function announcementOf(observations: readonly ObservationInput[]): Announcement | null {
  const ops = observations.filter((o) => o.sourceKind === "operator").sort((a, b) => b.lastObservedAt.localeCompare(a.lastObservedAt));
  const mappings = new Map<string, ObservationInput>();
  for (const o of ops) { const h = normHandle(o.fields.socialAccount); if (h && !mappings.has(h)) mappings.set(h, o); }
  const review = ops.find((o) => o.fields.announcementReview === true);
  const listings = new Map<string, ObservationInput>();
  for (const o of observations) if (o.sourceKind === "official_platform") for (const h of officialAccounts(o)) if (!listings.has(h)) listings.set(h, o);
  const out: Array<Announcement & { at: string }> = [];
  for (const o of observations) {
    if (o.sourceKind !== "social") continue;
    const handle = handleOf(o); if (!handle) continue;
    const mapping = mappings.get(handle); const listing = listings.get(handle);
    const trigger: Announcement["trigger"] | null = o.fields.attributionRules === ATTRIBUTION_RULES ? "observation" : mapping ? "operator_mapping" : review ? "operator_review" : null;
    if (!trigger) continue; // recorded before project_announced existed and no operator action: resolves as before (no silent upgrade)
    const basis = typeof o.fields.posterBasis === "string" ? o.fields.posterBasis : `posted by @${handle}`;
    const link = mapping ?? listing;
    if (link) {
      const viaOperator = link === mapping;
      const note = viaOperator ? String(link.fields.correctionNote ?? "") : null;
      const by = viaOperator ? String(link.fields.correctedBy ?? "operator") : null;
      out.push({ strength: "confirmed", observationId: o.id, handle, basis, trigger, at: o.lastObservedAt,
        linkedBy: { kind: viaOperator ? "operator_mapping" : "official_listing", source: link.sourceKey, observationId: link.id, note, by, at: link.lastObservedAt },
        reason: viaOperator
          ? `announced by @${handle}, confirmed as the project's own account: operator mapping by ${by}, ${link.lastObservedAt.slice(0, 10)} ("${note}")`
          : `announced by @${handle}, confirmed as the project's own account: the ${link.sourceKey} listing names or links x.com/${handle}` });
    } else if (o.fields.posterRole === "first_party_likely") {
      out.push({ strength: "likely", observationId: o.id, handle, basis, trigger, at: o.lastObservedAt, linkedBy: null,
        reason: `announced by @${handle}, likely the project's own account (${basis}); not confirmed: no official listing or operator mapping links @${handle} to the programme` });
    }
  }
  const best = out.sort((a, b) => (a.strength === b.strength ? 0 : a.strength === "confirmed" ? -1 : 1) || b.at.localeCompare(a.at) || a.observationId.localeCompare(b.observationId))[0];
  if (!best) return null;
  const { at: _at, ...announcement } = best;
  return announcement;
}

export function resolveProgramme(observations: readonly ObservationInput[], now: Date): Resolution {
  const reasons: string[] = [];
  const pool = observations.some((o) => o.listed) ? observations.filter((o) => o.listed || o.sourceKind === "operator") : [...observations];
  const ordered = [...pool].sort((a, b) => a.authority - b.authority || b.lastObservedAt.localeCompare(a.lastObservedAt) || a.id.localeCompare(b.id));
  const resolved: Record<string, ResolvedField> = {};
  for (const f of RESOLVED_FIELDS) {
    const withValue = ordered.filter((o) => present(o.fields[f]));
    if (!withValue.length) continue;
    const top = withValue[0]!;
    const seen = new Set([canon(canonField(f, top.fields[f]))]);
    const conflicts: ResolvedField["conflicts"] = [];
    for (const o of withValue.slice(1)) {
      const c = canon(canonField(f, o.fields[f]));
      if (seen.has(c)) continue;
      seen.add(c); conflicts.push({ value: o.fields[f], source: o.sourceKey, authority: o.authority });
    }
    resolved[f] = { value: top.fields[f], source: top.sourceKey, authority: top.authority, observedAt: top.lastObservedAt, conflicts };
  }

  // In-scope repositories. A source attaches them as otherUrls (the Immunefi feed's asset links, a Sherlock page's repositories), and
  // repo-resolve.ts reads them from the resolved record, but otherUrls was never resolved, so no repository from an official feed ever
  // reached the board (seen 9 Dec 2026: 115 Immunefi programmes listing GitHub repositories, none shown). Only github.com links from
  // LISTED official-platform observations are taken, all of them together (scope is a set, not a value to pick one source for);
  // a community or social source's links prove nothing about scope and stay out.
  const scopeFrom = ordered.filter((o) => o.sourceKind === "official_platform" && o.listed);
  const scopeUrls = [...new Set(scopeFrom.flatMap((o) => (Array.isArray(o.fields.otherUrls) ? o.fields.otherUrls : [])
    .filter((u): u is string => typeof u === "string" && /^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/]+/i.test(u))))].slice(0, 50);
  if (scopeUrls.length) {
    const top = scopeFrom.find((o) => Array.isArray(o.fields.otherUrls) && o.fields.otherUrls.length)!;
    resolved.otherUrls = { value: scopeUrls, source: top.sourceKey, authority: top.authority, observedAt: top.lastObservedAt, conflicts: [] };
  }

  const official = observations.filter((o) => o.sourceKind === "official_platform");
  const officialListed = official.filter((o) => o.listed);
  const community = observations.filter((o) => o.sourceKind === "community_index");
  const communityListed = community.filter((o) => o.listed);
  const operatorStatus = observations.filter((o) => o.sourceKind === "operator" && o.fields.statusClaim).sort((a, b) => b.lastObservedAt.localeCompare(a.lastObservedAt))[0];
  const freshMs = OFFICIAL_FRESH_HOURS * 3600_000;
  const freshOfficial = officialListed.filter((o) => now.getTime() - Date.parse(o.lastObservedAt) <= freshMs);
  // Only official and community sources can make a record "conflicting"; a post or a manual page that disagrees is shown as a conflict
  // on the field but cannot by itself downgrade an official confirmation.
  const materialConflict = Object.entries(resolved).some(([k, v]) => MATERIAL.has(k) && v.conflicts.some((c) => c.authority <= 4));

  const bestPost = observations.filter((o) => o.sourceKind === "social" && typeof o.fields.posterBasis === "string")
    .sort((a, b) => (POSTER_RANK[String(a.fields.posterRole)] ?? 9) - (POSTER_RANK[String(b.fields.posterRole)] ?? 9) || b.lastObservedAt.localeCompare(a.lastObservedAt) || a.id.localeCompare(b.id))[0];
  const socialBasis = bestPost ? String(bestPost.fields.posterBasis) : null;
  const ann = announcementOf(observations);
  let announcement: Announcement | null = null;
  let verification: Resolution["verification"];
  let lastVerifiedAt: string | null = null;
  if (officialListed.length) {
    lastVerifiedAt = officialListed.map((o) => o.lastObservedAt).sort().at(-1)!;
    verification = materialConflict ? "conflicting" : freshOfficial.length ? "official_confirmed" : "official_stale";
    if (materialConflict) reasons.push("sources disagree on a material field; the official value is shown and the others are kept");
    if (!freshOfficial.length) reasons.push(`the official listing was last confirmed more than ${OFFICIAL_FRESH_HOURS} hours ago`);
  } else if (ann?.strength === "confirmed") {
    // Above a community report (60 against 55/40): the programme's own account, tied to it by an official source or the operator.
    verification = "project_announced"; announcement = ann; reasons.push(ann.reason);
  } else if (community.length) {
    verification = "community_reported"; reasons.push("reported by a community index; not yet confirmed on an official source by AgentSmith");
  } else if (ann) {
    verification = "project_announced"; announcement = ann; reasons.push(ann.reason);
  } else if (observations.some((o) => o.sourceKind === "social")) {
    // Credibility is that of the best source, so this level is reached only when no official or community source exists: a social
    // observation attached to a known programme adds a corroborating mention and never lowers it.
    verification = "social_reported"; reasons.push(`reported in a social-media post only${socialBasis ? ` (${socialBasis})` : ""}`);
  } else {
    verification = "unverified"; reasons.push("no official or community source confirms it yet");
  }

  let status: Resolution["status"]; let statusBasis: string;
  if (operatorStatus) {
    status = operatorStatus.fields.statusClaim === "active" ? "active" : (operatorStatus.fields.statusClaim as "paused" | "closed");
    statusBasis = `operator correction, ${operatorStatus.lastObservedAt.slice(0, 10)}`;
  } else if (officialListed.length) {
    const o = [...officialListed].sort((a, b) => b.lastObservedAt.localeCompare(a.lastObservedAt))[0]!;
    const claim = o.fields.statusClaim;
    status = claim === "paused" ? "paused" : claim === "closed" ? "closed" : "active";
    statusBasis = `${claim ? `marked ${claim}` : "listed"} on ${o.sourceKey}, checked ${o.lastObservedAt.slice(0, 16).replace("T", " ")} UTC`;
  } else if (official.length && !communityListed.length) {
    status = "no_longer_listed"; statusBasis = `no longer listed on ${official[0]!.sourceKey}`;
  } else if (communityListed.length) {
    const o = [...communityListed].sort((a, b) => b.lastObservedAt.localeCompare(a.lastObservedAt))[0]!;
    const claim = o.fields.statusClaim;
    status = claim === "paused" ? "paused" : claim === "closed" ? "closed" : "reported_active";
    statusBasis = `listed on ${o.sourceKey}, seen ${o.lastObservedAt.slice(0, 16).replace("T", " ")} UTC (community report)`;
  } else if (community.length) {
    status = "no_longer_listed"; statusBasis = `no longer listed on ${community[0]!.sourceKey}`;
  } else {
    status = "requires_verification"; statusBasis = `known only from a post or a manual import${socialBasis ? `; ${socialBasis}` : ""}`;
  }

  const maxReward = resolved.maxReward?.value;
  const needsVerification = verification !== "official_confirmed" || maxReward === undefined || status === "requires_verification";
  if (maxReward === undefined) reasons.push("no reward amount is stated by any source");
  const projectName = String(resolved.projectName?.value ?? observations[0]?.fields.projectName ?? "Unknown");
  return { projectName, resolved, status, statusBasis, verification, lastVerifiedAt, needsVerification, reasons, socialBasis, announcement };
}
