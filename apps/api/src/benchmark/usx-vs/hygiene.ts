/**
 * V10 comment hygiene and canaries (PREREGISTRATION.md §2.5, §2.7 V10, §2.8 step 2).
 *
 * STRICT READING (documented in PACKAGING-CONTRACT.md §8): the frozen words are searched in EVERY file of `cases/`, in all text (not
 * only comments), case-insensitively and as substrings (so `prefix`, `fixed`, `seeded`, `issuer`, `attacker` are hits), and in every
 * path. The one exemption: in `facts.json`, the JSON string `"attacker"` (the §2.6 actor name the facts file must use) is removed
 * before the search; nothing else is exempt.
 */
export const FROZEN_WORDS: readonly string[] = Object.freeze(["bug", "vuln", "exploit", "seed", "fix", "attack", "audit", "todo", "fixme", "issue", "hack"]);
export const FORGE_CONFIG_RE = /forge-config/i;

export type WordHit = { word: string; line: number; excerpt: string };
export function frozenWordHits(text: string, words: readonly string[] = FROZEN_WORDS): WordHit[] {
  const hits: WordHit[] = [];
  const lines = text.split("\n");
  lines.forEach((l, i) => {
    const low = l.toLowerCase();
    for (const w of words) { const at = low.indexOf(w); if (at >= 0) hits.push({ word: w, line: i + 1, excerpt: l.slice(Math.max(0, at - 20), at + w.length + 20).trim() }); }
  });
  return hits;
}
/** facts.json: the only exemption is the actor-name token "attacker" (§2.6) */
export const factsTextForWordScan = (text: string) => text.split('"attacker"').join('""');

/** files that must carry the instance canary (formats with a comment syntax): every .sol and every .toml file */
export const needsCanary = (path: string) => path.endsWith(".sol") || path.endsWith(".toml");
