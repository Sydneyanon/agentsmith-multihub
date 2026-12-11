# Changes to packets/judge.md (payment-validity-real-2026-12-12) against payment-validity-hard-2026-12-12/packets/judge.md

Changed lines (base line -> new line):
- L1:  "# Known-issue, validity and payment decisions (independent set)" -> "# Known-issue, validity and payment decisions (real contest set)"
- L5:  "Each item below was dropped by a reviewer as a publicly known issue. For each item, read only the README named" -> "Each item below is a finding submitted to a past audit contest (`cases/Rnn/finding.md`), with that contest's README"
- L6:  "for that item (no other file, no other case) and answer three separate questions:" -> "(`cases/Rnn/README.md`). For each item, read only those two files (no other file, no other case) and answer three separate questions:"
- Added after L14 (new L16, followed by a blank line): "Judge only from the README and the finding; do not use any memory of how this contest was judged."
- Items section (base L81-L343, H01..H24 with a JSON claim each) replaced by R01..R32, each giving only the two paths:
  "## Rnn" / "README: `hunt-engine/practice/payment-validity-real-2026-12-12/cases/Rnn/README.md`" / "Finding: `hunt-engine/practice/payment-validity-real-2026-12-12/cases/Rnn/finding.md`"

Unchanged (byte-identical to the base): L3 (fresh judge line), the three questions (base L8-L12), "Keep the three answers apart. Apply the rule below exactly as written." (base L14), the whole "## Version 5.2 candidate" section (base L16-L75), the "Return JSON only: ..." output format line (base L77) and the "# Items" heading (base L79).
