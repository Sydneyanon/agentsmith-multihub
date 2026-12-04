# Bounty collection test fixtures

Real captures, fetched 2026-11-27 from the public pages and stored unmodified (gzip-compressed):
- `board-programs-2026-11-27.json.gz`: https://bug-bounty-board.vercel.app/programs.json
- `sherlock-bug-bounties-2026-11-27.html.gz`: https://audits.sherlock.xyz/bug-bounties (the legacy listing; since Dec 2026 that URL answers 307
  to app.sherlock.xyz)
- `hackenproof-programs-p1-2026-11-27.html.gz`: https://hackenproof.com/programs (page 1)
- `x-oembed-jack-20.json`: the response of https://publish.x.com/oembed?url=https://x.com/jack/status/20, used to check the oEmbed format only
- `cantina-robots.txt`, `x-robots.txt`: those hosts' robots.txt files

Real captures, fetched 2026-12-04 from the public pages (no sign-in) and stored unmodified (gzip-compressed):
- `sherlock-app-bug-bounties-2026-12-04.html.gz`: https://app.sherlock.xyz/bug-bounties (40 programmes; page sha256
  64693dff13838216290676601bb13301730a52d11e263dc23ab3a5cf3d0a19bb)
- `sherlock-app-bug-bounty-9-2026-12-04.html.gz`: https://app.sherlock.xyz/bug-bounties/9 (Cap; the enricher's official page; sha256
  65b1646ce7cd213c6c5b70363f3af984c9d803c2a0ee7275699e3e8c18231e0f)

Reconstructed (NOT a capture):
- `x-oembed-yeno.json`: the oEmbed response for https://x.com/yenomarkets/status/2126677303245918631 rebuilt in the documented format from
  the values the owner reported (author_name "YeNo", author_url https://x.com/YeNoMarkets, the post's opening, the "We're launching a
  $10,000 Bug Bounty Program" line and the admin@yeno.market contact); the elided parts of the text are paraphrased.

The fixtures make parser tests repeatable. They are not the end-to-end evidence: the live collection runs are recorded in
`docs/bounty-intelligence.md`. Synthetic inputs (roundup pages, X post text) are written inline in the tests and named as synthetic.
