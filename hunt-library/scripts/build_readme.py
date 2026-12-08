import json
from collections import defaultdict,Counter
OUT='/home/box/hunt-library'
rows=json.load(open('rows.json'))
cs=defaultdict(lambda: dict(H=0,M=0,unk=0))
meta={}
for r in rows:
    c=cs[r['contest']]; c[r['severity'][0]]+=1; c['unk']+= r['n_finders'] is None
    meta[r['contest']]=(r['platform'],r['contest_end_date'],r['protocol_type'])
sh_ids={'2023-02-gmx':6,'2024-08-sentiment-v2':349,'2024-06-magicsea':437,'2024-05-beefy-cowcentrated-liquidity-manager':303,'2025-02-rova':498,'2025-03-symm-io-stacking':838,'2025-05-yearn-ybold':977,'2025-05-layeredge':952,'2024-07-kwenta-staking-contracts':493,'2024-10-gamma-rewarder':496,'2024-06-velocimeter':442}
L=[]
L.append('# Promises library v1 (bug-hunting)\n')
L.append('Built 2026-12-08 (Sydney) on the box. Read-only use of public sources; nothing committed, pushed, submitted or sent.\n')
L.append('## Files\n')
L.append('- `findings.jsonl`: one row per High/Medium finding (731 rows) with contest, platform, end date, protocol type, finding id, title, severity, finder count, payout (always null, see gaps), the broken promise in plain English, root-cause tag, trigger, generic invariant template, tool hint, and source URL.')
L.append('- `promises.md`: promise patterns grouped by protocol type, ranked within each type.')
L.append('- `promises.json`: machine-readable version (pattern catalogue, per-type rankings, global ranking) for hunters and fuzz-harness generation.')
L.append('- `checklist.md`: top 30 promises across all types to check first on any new target.')
L.append('- `scripts/`: the parsers and builders used (re-runnable).\n')
L.append('## Train/test split rule\n')
L.append('- **Included (training library):** only contests that **ended before 2025-06-01**.')
L.append('- **Held out:** contests ending on or after 2025-06-01 are reserved for future testing. None of their findings were read. (Contest *lists* with end dates were used only to check eligibility.)')
L.append('- **Excluded entirely (already used as tests):** `2024-02-althea-liquid-infrastructure`, `2024-10-ramses-exchange`.\n')
L.append('## Sources\n')
L.append('- Code4rena report pages `https://code4rena.com/reports/<contest>`: H/M sections, titles, and the "Submitted by X, also found by Y, Z" finder lists. End dates from the `end_time` embedded in each report page, cross-checked against the embedded data on `https://code4rena.com/reports`.')
L.append('- Sherlock judging repos `https://github.com/sherlock-audit/<contest>-judging`, file `README.md`: "# Issue H-n / M-n" blocks with "Found by" lists and a "Source:" link to the judging issue. End dates from Sherlock\'s public contest list (`https://mainnet-contest.sherlock.xyz/contests`).')
L.append('- Finder counts for 50 NOYA (C4 2024-04) findings: the report only names the submitter and links "View additional reports submitted by other wardens" to a GitHub label search. The duplicate issues under that label were counted via the GitHub API (satisfactory duplicates only) and stored as `duplicate_submissions_upper_bound`.\n')
L.append('## Contests (41)\n')
L.append('| Protocol type | Platform | Contest | End date | High | Medium | Findings | End-date source |')
L.append('|---|---|---|---|---|---|---|---|')
for c in sorted(cs,key=lambda c:(meta[c][2],meta[c][1],c)):
    p,e,pt=meta[c]
    src=f"https://code4rena.com/reports/{c}" if p=='Code4rena' else f"Sherlock contest id {sh_ids.get(c)}"
    L.append(f"| {pt} | {p} | {c} | {e} | {cs[c]['H']} | {cs[c]['M']} | {cs[c]['H']+cs[c]['M']} | {src} |")
tot=len(rows); H=sum(r['severity']=='High' for r in rows)
L.append(f"\n**Totals:** {len(cs)} contests, {tot} H/M findings ({H} High, {tot-H} Medium).\n")
L.append('### Breakdown by protocol type\n')
L.append('| Protocol type | Contests | Findings | High | Medium |')
L.append('|---|---|---|---|---|')
bt=defaultdict(lambda:[0,0,0,0])
for c in cs:
    bt[meta[c][2]][0]+=1
for r in rows:
    bt[r['protocol_type']][1]+=1
    bt[r['protocol_type']][2 if r['severity']=='High' else 3]+=1
for pt in sorted(bt): L.append(f"| {pt} | {bt[pt][0]} | {bt[pt][1]} | {bt[pt][2]} | {bt[pt][3]} |")
L.append('\n## Scoring used in promises.md / promises.json / checklist.md\n')
L.append('- `rank_score` = sum over the pattern\'s findings of finder_weight x severity_weight. finder_weight: 1.0 if n_finders <= 3, 0.6 if 4-10, 0.3 if > 10, 0.5 if unknown. severity_weight: 1.5 High, 1.0 Medium.')
L.append('- `crowd-miss score` (`rare_share`) = share of the pattern\'s findings with known n_finders that were found by 3 or fewer finders. Higher = more often missed by the crowd.\n')
L.append('## Known gaps and caveats\n')
L.append('- **Payout per finding: null for every row.** Neither the C4 report pages nor the Sherlock judging READMEs state a dollar payout per finding. C4 award splits depend on duplicate counts and quality scores; Sherlock pools are split across issues. We did not estimate payouts.')
L.append('- **NOYA finder counts:** 50 of 86 NOYA findings have `n_finders = null` because the report hides the duplicate finders behind a link. `duplicate_submissions_upper_bound` gives 1 + satisfactory duplicates, which can overcount if one warden filed several duplicates. These rows are excluded from medians and counted with finder_weight 0.5.')
L.append('- **Finder counts elsewhere** count the names in the report\'s "Submitted by / also found by" (C4) or "Found by" (Sherlock) line. A team counts as one finder.')
L.append('- **Promise assignment is a judgement call.** Each finding was read (title + summary) and mapped by hand to one of 65 generic promise patterns. Borderline cases (e.g. design issues, "X02 external integration", "X01 logic error") are coarse buckets.')
L.append('- **Coverage is uneven.** Staking/rewards/gauges has 5 contests but only 13 findings; governance/voting-escrow has 3 contests and 20 findings. NOYA alone contributes 86 findings, so vault patterns lean towards NOYA\'s connector/TVL issues.')
L.append('- **Candidates dropped:** C4 `2024-02-uniswap-foundation` (UniStaker Infrastructure: no H/M findings, only QA/analysis), Sherlock `2025-01-aave-v3-3` (judging README empty, issues carry no severity/duplicate labels), Sherlock `2024-06-makerdao-endgame` (final report: 0 High, 0 Medium, 2 Informational). C4 `2023-01-opensea` (1 Medium) was downloaded but not used. Also downloaded but not used (enough coverage already, or few findings; all ended before 2025-06-01): C4 2023-01-opensea, 2023-06-stader, 2023-07-nounsdao, 2024-12-flex-perpetuals, 2025-03-starknet-perpetual, 2025-01-liquid-ron, 2024-09-fenix-finance, 2023-11-shellprotocol, 2024-02-thruster, 2024-06-badger; Sherlock 2023-07-kyber-swap, 2024-05-gamma-staking, 2024-03-woofi-swap, 2023-12-dodo, 2024-11-tally (judging README empty).')
L.append('- **Header mismatch:** the C4 Axelar report header says "Medium Risk Findings (9)" but lists M-01 to M-10; all 10 listed findings are included.')
L.append('- **Tool hints** are per promise pattern (what kind of tool suits that property), not a record of which tool found the original bug.')
L.append('- Sherlock repo names use the contest *start* month; eligibility used the API end date (e.g. Sherlock repo `2025-05-dodo-cross-chain-dex` ended 2025-06-09 and is held out; it was not read).')
open(f'{OUT}/README.md','w').write('\n'.join(L)+'\n')
