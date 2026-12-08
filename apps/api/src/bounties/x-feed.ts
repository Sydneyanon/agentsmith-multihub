import { normaliseUrl } from "./canonical.js";
import { parseTierText } from "./money.js";
import { emptyOpportunity, type ExtractedOpportunity, type XEntryFields } from "./types.js";

/**
 * The X bounty feed (migration 0055): pure parts. An entry Grok posts goes straight into the normal intake (suggestions.ts
 * submitSuggestion); these functions decide its trust and build the observation it is recorded as. Nothing here fetches anything.
 *
 * Trust (owner-approved spec, 8 Dec 2026), from what Grok states, never from a blue tick or a business badge:
 * - official_link (65): an official link to the project's own page (docs, GitHub SECURITY.md, platform listing), whoever posted it;
 * - project_confirmed (60): no official link, but the project announces its own bounty AND a page on the project's own website or docs
 *   links to that X account (Grok gives that page as text: project_account_evidence_url);
 * - project_unconfirmed (40): the project announces it, but no page of the project is given that links to the account;
 * - unverified (20): no official link at all. Its link is shown as plain text marked "unverified", never as a clickable link.
 * 40 or below is never hunted automatically (hunt-select.ts autoHuntAllowed).
 */
export type TrustLevel = XEntryFields["trustLevel"];
export const TRUST_SCORE: Record<TrustLevel, number> = { official_link: 65, project_confirmed: 60, project_unconfirmed: 40, unverified: 20 };
export const LINK_KIND_WORDS: Record<string, string> = {
  platform_listing: "its listing on a bug bounty platform", security_policy: "its security policy (for example GitHub SECURITY.md)", project_docs: "its own documentation",
  project_site: "its own website", programme_page: "its bounty page",
};
const SOCIAL_HOSTS = /^(?:www\.|mobile\.)?(?:x\.com|twitter\.com|t\.co)$/i;
export const isSocialUrl = (u: string): boolean => { try { return SOCIAL_HOSTS.test(new URL(u).hostname); } catch { return false; } };
const host = (u: string) => { try { return new URL(u).hostname.toLowerCase(); } catch { return u; } };

/** The posting account without "@", spelled as given (X handles ignore case), else from an x.com / twitter.com post URL. */
export function posterHandle(given: string | null | undefined, sourceUrl: string): string | null {
  const g = given?.trim().replace(/^@/, "");
  if (g && /^[A-Za-z0-9_]{1,30}$/.test(g)) return g;
  return /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,30})\/status\//i.exec(sourceUrl)?.[1] ?? null;
}

export type TrustInput = { url: string | null; official_link_kind: string | null; poster_is_project: boolean; project_account_evidence_url: string | null; handle: string | null };
export function computeTrust(b: TrustInput): { level: TrustLevel; score: number; why: string } {
  const who = b.handle ? `@${b.handle}` : "the poster";
  if (b.url) {
    const what = b.official_link_kind ? LINK_KIND_WORDS[b.official_link_kind] ?? "its own page" : "its own page";
    return { level: "official_link", score: TRUST_SCORE.official_link, why: `official link to the project's ${what.replace(/^its /, "")} (${host(b.url)}); who posted it on X does not matter` };
  }
  if (b.poster_is_project && b.project_account_evidence_url && !isSocialUrl(b.project_account_evidence_url)) {
    return { level: "project_confirmed", score: TRUST_SCORE.project_confirmed, why: `the project announced it from ${who}, and its own site links to that account (${host(b.project_account_evidence_url)}); no official bounty page given` };
  }
  if (b.poster_is_project) {
    return { level: "project_unconfirmed", score: TRUST_SCORE.project_unconfirmed, why: `said to be announced by the project from ${who}, but no page of the project's own site links to that account (a blue tick or badge does not count)` };
  }
  return { level: "unverified", score: TRUST_SCORE.unverified, why: "no official link: unverified until it is confirmed on an official page" };
}

/** The entry as stored (bounty_suggestions row, 0055 columns included). */
export type XEntryRow = { id: string; title: string; url: string | null; source_url: string; platform: string; max_reward_text: string; scope_summary: string; code_url: string | null;
  deadline: string | null; kind: "contract" | "web" | "other"; official_link_kind: string | null; unverified_link: string | null; poster_handle: string | null;
  trust_level: TrustLevel | null; trust_score: number | null; trust_basis: string | null; payout_model: "platform_managed" | "self_hosted" | null; bond_required: boolean; bond_text: string | null;
  reward_pool_text: string | null; code_tags: string[]; chains: string[] };

/**
 * The observation an entry is recorded as (source x-scout, nothing fetched). An official link becomes the programme's officialUrl; an
 * entry without one has NO officialUrl, its link stays in xEntry.unverifiedLink (plain text), and its code link is not offered as a
 * clickable link either.
 */
export function xEntryOpportunity(s: XEntryRow): ExtractedOpportunity {
  const item = emptyOpportunity(`x-scout:${s.id}`, s.title);
  const tier = parseTierText(s.max_reward_text);
  const official = s.trust_level === "official_link" && !!s.url;
  item.platform = s.platform; item.officialUrl = official ? s.url : null; item.otherUrls = official && s.code_url ? [s.code_url] : [];
  item.rewardText = s.max_reward_text || null; item.maxReward = tier.max;
  item.rewardCurrency = tier.max !== null && /\$|\busd[ct]?\b/i.test(s.max_reward_text) ? "USD" : null;
  item.rewardType = tier.max !== null && /up to/i.test(s.max_reward_text) ? "up_to" : null;
  item.description = s.scope_summary || null; item.sourceTitle = s.title; item.sourceAuthor = `x-scout (grok)${s.poster_handle ? `, posted by @${s.poster_handle}` : ""}`;
  item.assetTypes = s.kind === "contract" ? ["smart contract"] : s.kind === "web" ? ["websites & apps"] : [];
  item.chains = [...s.chains]; item.technologies = [...s.code_tags];
  item.unresolved = [...(item.maxReward === null ? ["maxReward"] : []), "statusClaim", "kycRequired"];
  item.xEntry = {
    suggestionId: s.id, trustLevel: s.trust_level ?? "unverified", trustScore: s.trust_score ?? 20, trustWhy: s.trust_basis ?? "", officialLinkKind: s.official_link_kind,
    unverifiedLink: official ? s.unverified_link : s.unverified_link ?? s.url, codeUrl: official ? null : s.code_url, posterHandle: s.poster_handle,
    payoutModel: s.payout_model, bondRequired: s.bond_required, bondText: s.bond_text, deadline: s.deadline, rewardPoolText: s.reward_pool_text, codeTags: [...s.code_tags],
  };
  return item;
}

/** A programme whose resolved official link is the same page (normalised); the oldest wins. Used before the name rule. */
export function sameOfficialLink(candidates: ReadonlyArray<{ id: string; url: string | null; first_seen_at: Date }>, url: string): string | null {
  const key = normaliseUrl(url); if (!key) return null;
  const hit = candidates.filter((c) => c.url && normaliseUrl(c.url) === key).sort((a, b) => a.first_seen_at.getTime() - b.first_seen_at.getTime() || a.id.localeCompare(b.id))[0];
  return hit?.id ?? null;
}
