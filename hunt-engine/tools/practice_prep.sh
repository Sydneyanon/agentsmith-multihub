#!/bin/bash
# Prepare one PRACTICE contest: copy the clone, move tests, scripts and anything that leaks findings out of the way,
# run the engine's setup stages, and pull similar past patterns with the contest's own findings left out.
#   tools/practice_prep.sh <clone-dir> <target-name> <exclude-fragment>
set -u
SRC=$1; NAME=$2; EXC=$3
HE=$(cd "$(dirname "$0")/.." && pwd); T=$HE/targets/$NAME
rm -rf "$T"; cp -a "$SRC" "$T"; rm -rf "$T/.git"; mkdir -p "$T/.hunt-removed"
for x in test tests script 4naly3er-report.md bot-report.md bot-ingest discord-export audits slither.txt; do [ -e "$T/$x" ] && mv "$T/$x" "$T/.hunt-removed/"; done
find "$T" -maxdepth 1 -name '*.pdf' -exec mv {} "$T/.hunt-removed/" \;
cd "$HE" && ./hunt run "targets/$NAME" --budget-minutes ${BUDGET:-12} --new-stages none --library "$HE/../hunt-library" --name "$NAME"
RUN=$(ls -d "$HE"/runs/$NAME-* | tail -1)
mkdir -p "$RUN/ai-tasks/review"
# the whole workspace, not workspace/src: many contests keep code in contracts/ (10 Dec 2026: Panoptic's lookup ran on an
# empty folder and returned generic patterns). similar.py skips libraries, build output and .hunt-removed, and exits
# non-zero on an empty target; a failed lookup stops the prep instead of handing reviewers a blank list.
python3 "$HE/../hunt-library/scripts/similar.py" "$RUN/workspace" 12 "$EXC" > "$RUN/ai-tasks/review/similar-patterns.json" 2> "$RUN/ai-tasks/review/similar.err" \
  || { echo "PREP FAILED: library lookup found no target text (see $RUN/ai-tasks/review/similar.err)"; exit 3; }
# recent hacks for the reviewers; for a sealed blind run set HACKS_BEFORE to the day the contest ended (no hindsight)
python3 "$HE/../hunt-library/scripts/hack_notes.py" recent ${HACKS_BEFORE:+--before $HACKS_BEFORE} > "$RUN/ai-tasks/review/recent-hacks.md" 2>/dev/null
# lessons from earlier graded runs (library_fold.py), the target's own left out
python3 "$HE/../hunt-library/scripts/library_fold.py" lessons --exclude "$EXC" > "$RUN/ai-tasks/review/lessons.md" 2>/dev/null
# private lessons from real-bounty runs (hub_lessons.py pulled them at step 0): the reviewers read them from the private,
# git-ignored path at run time. Only a pointer with a count and a fingerprint goes into the run folder, never their
# text: this folder is sealed and pushed (AUTOPILOT.md hard rule 12).
python3 "$HE/tools/hub_lessons.py" prep "$RUN"
echo "PREP DONE $RUN"
