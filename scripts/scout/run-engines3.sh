#!/usr/bin/env bash
# SCOUT-3 arm ENGINES (no AI): today's engines on every sample project, through the existing runners only.
#   scripts/scout/run-engines3.sh <sample3.json> <projects dir> <checkers out dir> <engines out dir> [contest ...]
# Per project: reuses <checkers out dir>/<c>/universe.json (engines-universe.mts, written by run-checkers3.sh; built here if
# absent), runs the Phase B collector unchanged (phase-b-collect.mts) -> <out>/<c>-engines-raw.json, then engines_list.py ->
# <out>/<c>-ENGINES.json. Status per project in <out>/status.tsv.
set -u
W="$(cd "$(dirname "$0")/../.." && pwd)"
SAMPLE=$1; PROJ=$2; CHK=$3; OUT=$4; shift 4
export AGENTSMITH_TOOLS_ROOT=${AGENTSMITH_TOOLS_ROOT:-/root/.cache/agentsmith-tools/image-fuzz}
mkdir -p "$OUT"
CONTESTS=("$@")
[ ${#CONTESTS[@]} -eq 0 ] && mapfile -t CONTESTS < <(python3 -I -c "import json,sys;[print(p['contest']) for p in json.load(open(sys.argv[1]))['projects'] if p['role']=='sample']" "$SAMPLE")
for c in "${CONTESTS[@]}"; do
  (
    cd "$W" || exit 1
    if [ ! -f "$CHK/$c/universe.json" ]; then
      mkdir -p "$CHK/$c"
      python3 -I -c "import json,sys;p=[p for p in json.load(open(sys.argv[1]))['projects'] if p['contest']==sys.argv[2]][0];print('\n'.join(p['scope']))" "$SAMPLE" "$c" > "$CHK/$c-scope.txt"
      npx tsx scripts/scout/engines-universe.mts "$PROJ/$c" "$CHK/$c-scope.txt" "$c" "$W" "$CHK/$c" || exit 1
    fi
    npx tsx scripts/scout/phase-b-collect.mts "$CHK/$c/universe.json" "$CHK/$c/closures" "$OUT/$c-engines-raw.json" \
      && python3 -I scripts/scout/engines_list.py "$CHK/$c/universe.json" "$OUT/$c-engines-raw.json" "$OUT/$c-ENGINES.json"
  ) > "$OUT/$c-run.log" 2>&1
  rc=$?
  printf '%s\t%s\t%s\n' "$c" "$rc" "$(tail -1 "$OUT/$c-run.log" | cut -c1-300)" >> "$OUT/status.tsv"
done
