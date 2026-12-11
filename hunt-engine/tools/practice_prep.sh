#!/bin/bash
# Prepare one PRACTICE contest: copy the clone, move tests, scripts and anything that leaks findings out of the way,
# run the engine's setup stages, and pull similar past patterns with the contest's own findings left out.
#   tools/practice_prep.sh <clone-dir> <target-name> <exclude-fragment>
# Audit 10 Dec 2026: stops on the first failed step (it used to carry on), finds its run folder by what is new rather
# than by sorting names, keeps every step's errors in <run>/ai-tasks/review/prep-errors/ (they went to /dev/null), and
# always leaves out the clone's own repository name as well as the fragment typed (it was the fragment only).
set -euo pipefail
SRC=$1; NAME=$2; EXC=$3
HE=$(cd "$(dirname "$0")/.." && pwd); T=$HE/targets/$NAME
ORIGIN=$(git -C "$SRC" remote get-url origin 2>/dev/null || true); ORIGIN=${ORIGIN%.git}; ORIGIN=${ORIGIN##*/}
EXC="$EXC,$NAME${ORIGIN:+,$ORIGIN}"
BEFORE=$(ls -d "$HE"/runs/"$NAME"-* 2>/dev/null || true)
rm -rf "$T"; cp -a "$SRC" "$T"; rm -rf "$T/.git"; mkdir -p "$T/.hunt-removed"
for x in test tests script 4naly3er-report.md bot-report.md bot-ingest discord-export audits slither.txt; do if [ -e "$T/$x" ]; then mv "$T/$x" "$T/.hunt-removed/"; fi; done
find "$T" -maxdepth 1 -name '*.pdf' -exec mv {} "$T/.hunt-removed/" \;
echo "PREP: leaving out library rows matching: $EXC"
cd "$HE" && ./hunt run "targets/$NAME" --budget-minutes ${BUDGET:-12} --new-stages none --library "$HE/../hunt-library" --name "$NAME"
RUN=$(comm -13 <(printf '%s\n' $BEFORE | sort) <(ls -d "$HE"/runs/"$NAME"-* | sort))
[ "$(printf '%s\n' "$RUN" | grep -c .)" = 1 ] || { echo "PREP FAILED: expected one new run folder for $NAME, found: ${RUN:-none}"; exit 3; }
mkdir -p "$RUN/ai-tasks/review/prep-errors"; E=$RUN/ai-tasks/review/prep-errors
# 11 Dec 2026: build the contest and run its own tests first (from the clone, which still has them), and give the
# reviewers one working testbed (real copy, isolate off as in contest-era Foundry). A failed build stops the prep.
python3 "$HE/tools/preflight.py" "$SRC" "$RUN" || { echo "PREP FAILED: preflight (see $RUN/ai-tasks/review/preflight.json)"; exit 3; }
# the whole workspace, not workspace/src: many contests keep code in contracts/ (10 Dec 2026: Panoptic's lookup ran on an
# empty folder and returned generic patterns). similar.py skips libraries, build output and .hunt-removed, and exits
# non-zero on an empty target; a failed lookup stops the prep instead of handing reviewers a blank list.
python3 "$HE/../hunt-library/scripts/similar.py" "$RUN/workspace" 12 "$EXC" > "$RUN/ai-tasks/review/similar-patterns.json" 2> "$E/similar.err" \
  || { echo "PREP FAILED: library lookup found no target text (see $E/similar.err)"; exit 3; }
# recent hacks for the reviewers; for a sealed blind run set HACKS_BEFORE to the day the contest ended (no hindsight)
python3 "$HE/../hunt-library/scripts/hack_notes.py" recent ${HACKS_BEFORE:+--before $HACKS_BEFORE} > "$RUN/ai-tasks/review/recent-hacks.md" 2> "$E/hack_notes.err"
# lessons from earlier graded runs (library_fold.py), the target's own left out
python3 "$HE/../hunt-library/scripts/library_fold.py" lessons --exclude "$EXC" > "$RUN/ai-tasks/review/lessons.md" 2> "$E/lessons.err"
# private lessons from real-bounty runs (hub_lessons.py pulled them at step 0): the reviewers read them from the private,
# git-ignored path at run time. Only a pointer with a count and a fingerprint goes into the run folder, never their
# text: this folder is sealed and pushed (AUTOPILOT.md hard rule 12).
python3 "$HE/tools/hub_lessons.py" prep "$RUN" 2> "$E/hub_lessons.err"
# the reviewers must not get a library row from this contest (checked again before the seal by blind_check.py)
# (a library row stops the prep; an address hit is shown here and must be cleared before the seal, step 6)
python3 "$HE/tools/blind_check.py" "$RUN" --names "$EXC" > "$E/blind_check.txt" || cat "$E/blind_check.txt"
if grep -q "library row from this contest" "$E/blind_check.txt"; then echo "PREP FAILED: this contest's own findings reached the reviewers' inputs"; exit 3; fi
echo "PREP DONE $RUN"
