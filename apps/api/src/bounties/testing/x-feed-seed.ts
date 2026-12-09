/**
 * The five X bounty entries the owner gave as the test set (8 Dec 2026), as Grok would post them to
 * POST /v1/council/participant/bounty-suggestions. Used by x-feed.integration.test.ts and as seed data for the Bounties screenshot.
 *
 * The posts' text was NOT read (one oEmbed try per post failed; nothing else was fetched), so every official link below is a
 * PLACEHOLDER on the reserved .invalid domain, marked as such, and the scope text says so. The facts come from the owner's brief:
 * Safe up to $1M posted by @safefndn with a 1337 SAFE bond; SendAI Fraction on Solana, 10% up to $50k, self-hosted, posted by a
 * third party with an official GitHub link; Across up to $1M, Marginfi up to $500k and Squads up to $300k in one post.
 * All five are treated as official (the owner's instruction).
 */
export const PLACEHOLDER_NOTE = "PLACEHOLDER official link (the post was not read; replace with the project's real page)";

const common = { code_url: null, deadline: null, kind: "contract" as const, payout_model: null, bond_required: false, bond_text: null, reward_pool_text: null, unverified_link: null, project_account_evidence_url: null };

export const X_FEED_SEED = [
  {
    ...common, title: "Safe", url: "https://placeholder.invalid/safe/bug-bounty", official_link_kind: "programme_page" as const,
    source_url: "https://x.com/safefndn/status/2130301687869177946", poster_handle: "safefndn", poster_is_project: true,
    platform: "Safe", max_reward_text: "up to $1,000,000", scope_summary: `${PLACEHOLDER_NOTE}. Safe smart accounts.`, needed_capability: "solidity-smart-accounts",
    bond_required: true, bond_text: "1337 SAFE", code_tags: ["solidity"], chains: ["Ethereum"],
  },
  {
    ...common, title: "SendAI Fraction", url: "https://placeholder.invalid/sendai/fraction-github", official_link_kind: "project_docs" as const,
    source_url: "https://x.com/W3B_AI_SR/status/2130157672540385587", poster_handle: "W3B_AI_SR", poster_is_project: false,
    platform: "self-hosted", max_reward_text: "10% of funds at risk, up to $50,000", scope_summary: `${PLACEHOLDER_NOTE}. Fraction programs on Solana.`, needed_capability: "rust-anchor",
    payout_model: "self_hosted" as const, code_tags: ["rust", "solana"], chains: ["Solana"],
  },
  ...([["Across", "up to $1,000,000", "solidity-bridge", ["solidity", "bridge"], []], ["Marginfi", "up to $500,000", "rust-anchor", ["rust", "lending"], ["Solana"]], ["Squads", "up to $300,000", "rust-anchor", ["rust", "multisig"], ["Solana"]]] as const).map(([name, reward, cap, tags, chains]) => ({
    ...common, title: name, url: `https://placeholder.invalid/${name.toLowerCase()}/bug-bounty`, official_link_kind: "programme_page" as const,
    source_url: "https://x.com/AZ1Z1M/status/2130343672357257498", poster_handle: "AZ1Z1M", poster_is_project: false,
    platform: name, max_reward_text: reward, scope_summary: `${PLACEHOLDER_NOTE}. One of three bounties listed in the same post.`, needed_capability: cap,
    code_tags: [...tags], chains: [...chains],
  })),
];
