#!/bin/bash
# Prepare one Rust PRACTICE contest (Solana/Anchor or CosmWasm). Rust twin of tools/practice_prep.sh.
#   rust-track/tools/rust_prep.sh <clone-dir> <name> <exclude-fragments,comma,list> <contest-end-date YYYY-MM-DD>
# Copies the clone, moves tests, audits, bot reports and chat exports out of the reviewers' sight, builds a review
# pack (library patterns with the practice contests left out, the Rust checklist, hacks before the end date) and
# runs the cheap static pass (cargo check, clippy, cargo-audit). Nothing here opens judged findings.
set -u
SRC=$1; NAME=$2; EXC=$3; END=$4
RT=$(cd "$(dirname "$0")/.." && pwd); HL=$RT/../../hunt-library
T=$RT/targets/$NAME; R=$T/.hunt; rm -rf "$T"; mkdir -p "$RT/targets"; cp -a "$SRC" "$T" || exit 1; rm -rf "$T/.git"; mkdir -p "$T/.hunt-removed" "$R/review" "$R/static"
for x in tests test audits audit bot-report.md 4naly3er-report.md discord-export slither.txt findings; do [ -e "$T/$x" ] && mv "$T/$x" "$T/.hunt-removed/"; done
find "$T" -maxdepth 1 -name '*.pdf' -exec mv {} "$T/.hunt-removed/" \;
# review pack: Rust sources flattened into one text so similar.py (which reads .sol/.md dirs) can score them
find "$T" -name '*.rs' -not -path '*/target/*' -not -path '*/.hunt-removed/*' -print0 | xargs -0 cat > "$R/review/src-text.txt"
[ -f "$T/README.md" ] && cat "$T/README.md" >> "$R/review/src-text.txt"
python3 "$HL/scripts/similar.py" "$R/review/src-text.txt" 12 "$EXC" 2> "$R/review/similar.err" \
  | python3 -c "import sys,json; x=[l for l in sys.stdin.read().splitlines()]; ex=sys.argv[1].split(','); print('\n'.join(l for l in x if not any(e and e in l for e in ex)))" "$EXC" > "$R/review/similar-patterns.json"
cp "$RT/checklist-solana.md" "$RT/checklist-cosmwasm.md" "$HL/checklist.md" "$R/review/" 2>/dev/null
python3 "$HL/scripts/hack_notes.py" recent --before "$END" > "$R/review/recent-hacks.md" 2>/dev/null
# static pass (each step may fail on old toolchains; the log says so)
( cd "$T" && cargo check --all-targets > "$R/static/check.log" 2>&1; echo "cargo check exit $?" >> "$R/static/check.log"
  cargo clippy --no-deps > "$R/static/clippy.log" 2>&1; echo "clippy exit $?" >> "$R/static/clippy.log"
  command -v cargo-audit >/dev/null && cargo audit > "$R/static/audit.log" 2>&1 )
echo "PREP DONE $T"
