#!/usr/bin/env bash
# SCOUT-3 checkers: Slither + RULES-1 on every sample project, through the existing runners only (no AI, no answers read).
#   scripts/scout/run-checkers3.sh <sample3.json> <projects dir> <out dir> [contest ...]
# Per project: engines-universe.mts (SCOUT-1, unchanged) -> <out>/<c>/{universe.json,closures,records}, then scout2-checkers.mts
# (SCOUT-2, unchanged) -> <out>/<c>-checkers.json, log <out>/<c>-run.log. A failing project is recorded in <out>/status.tsv and the
# loop goes on. Tools run only through the verified image (AGENTSMITH_TOOLS_ROOT, default image-fuzz).
set -u
W="$(cd "$(dirname "$0")/../.." && pwd)"
SAMPLE=$1; PROJ=$2; OUT=$3; shift 3
export AGENTSMITH_TOOLS_ROOT=${AGENTSMITH_TOOLS_ROOT:-/root/.cache/agentsmith-tools/image-fuzz}
mkdir -p "$OUT"
CONTESTS=("$@")
[ ${#CONTESTS[@]} -eq 0 ] && mapfile -t CONTESTS < <(python3 -I -c "import json,sys;[print(p['contest']) for p in json.load(open(sys.argv[1]))['projects'] if p['role']=='sample']" "$SAMPLE")
for c in "${CONTESTS[@]}"; do
  python3 -I -c "import json,sys;p=[p for p in json.load(open(sys.argv[1]))['projects'] if p['contest']==sys.argv[2]][0];print('\n'.join(p['scope']))" "$SAMPLE" "$c" > "$OUT/$c-scope.txt"
  rm -rf "$OUT/$c"; mkdir -p "$OUT/$c"  # engines-universe.mts writes no folder when no closure resolves
  ( cd "$W" && npx tsx scripts/scout/engines-universe.mts "$PROJ/$c" "$OUT/$c-scope.txt" "$c" "$W" "$OUT/$c" \
    && npx tsx scripts/scout/scout2-checkers.mts "$OUT/$c/universe.json" "$OUT/$c/closures" "$PROJ/$c" "$OUT/$c-checkers.json" ) > "$OUT/$c-run.log" 2>&1
  rc=$?
  printf '%s\t%s\t%s\n' "$c" "$rc" "$(tail -1 "$OUT/$c-run.log" | cut -c1-300)" >> "$OUT/status.tsv"
done
