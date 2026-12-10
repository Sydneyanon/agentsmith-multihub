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

Real captures, fetched 2026-12-10 from https://cantina.xyz without signing in (user agent "agentsmith-bounty-collector/1.0", no bot check met),
TRIMMED to keep the repository small: stylesheets, external script tags, inline SVG, class/style attributes and inline scripts other than
the page's `self.__next_f.push(...)` data chunks were removed; the text, links and data chunks are as served. Nothing under the paths
robots.txt disallows (`/api/`, `/code/`, `/login` ...) was requested.
- `cantina-sitemap-index-2026-12-10.xml`: https://cantina.xyz/sitemap.xml (unmodified)
- `cantina-sitemap-0-trimmed-2026-12-10.xml`: https://cantina.xyz/sitemap-0.xml cut down to 7 of its 1,148 URLs (2 site pages, 2
  competitions, the 3 programmes below); the full file listed 44 /bounties/ pages (sha256 of the full file
  5da51070b52b6763c9a768bffea60c45925215c48b5b523633dcf653bfd10816)
- `cantina-bounty-panoptic-2026-12-10.html.gz`: https://cantina.xyz/bounties/01da0370-eacb-48a2-a2df-3aa44f7bc838 (Panoptic, "Judging";
  full page sha256 c41bd7269f2c4dcd4c883af75d4806a741ce944503ab866076869e69483f8f10)
- `cantina-bounty-euler-2026-12-10.html.gz`: https://cantina.xyz/bounties/4d285eee-602e-440a-845e-25e155cec26a (Euler, "Live", reward in
  "USDC + rEUL"; full page sha256 9f703140cae265911c317e52421d5dec04ea42fa2188c41de56d9a2eb58e7586)
- `cantina-bounty-stackup-2026-12-10.html.gz`: https://cantina.xyz/bounties/21db17ac-67d1-489b-87d2-88470e25ddd5 (Stackup, "Judging", with
  asset groups; full page sha256 af81ba491d92e72d381eef922b18c8c9b106ba4fd20866907aff24a1ae6afd43)
- `cantina-robots.txt` was compared with the live file on 2026-12-10: unchanged.

Reconstructed (NOT a capture):
- `x-oembed-yeno.json`: the oEmbed response for https://x.com/yenomarkets/status/2126677303245918631 rebuilt in the documented format from
  the values the owner reported (author_name "YeNo", author_url https://x.com/YeNoMarkets, the post's opening, the "We're launching a
  $10,000 Bug Bounty Program" line and the admin@yeno.market contact); the elided parts of the text are paraphrased.

The fixtures make parser tests repeatable. They are not the end-to-end evidence: the live collection runs are recorded in
`docs/bounty-intelligence.md`. Synthetic inputs (roundup pages, X post text) are written inline in the tests and named as synthetic.
