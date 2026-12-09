#!/bin/bash
# Replay every proof of one Rust practice target. A proof is a #[test] named hunt_<claim id>_* that FAILS on safe code
# and PASSES on the buggy code by asserting the loss (funds moved, invariant broken, instruction wrongly accepted/refused).
#   rust-track/tools/replay.sh <target-dir> [cargo package]
# Solana/Anchor: tests use solana-program-test in native mode (no SBF build needed) or LiteSVM on a built .so.
# CosmWasm: tests use cw-multi-test. Writes .hunt/replay.json: claim -> pass/fail, plus the command to rerun.
set -u
T=$1; PKG=${2:-}; R=$T/.hunt; mkdir -p "$R"
cd "$T" && cargo test ${PKG:+-p $PKG} hunt_ -- --test-threads=1 > "$R/replay.log" 2>&1; echo "exit $?" >> "$R/replay.log"
python3 - "$R/replay.log" "$R/replay.json" "${PKG:-}" <<'PY'
import sys, re, json
log = open(sys.argv[1]).read(); res = {}
for name, st in re.findall(r"test (?:\S+::)?(hunt_\w+) \.\.\. (ok|FAILED)", log): res[name] = "proven" if st == "ok" else "not proven"
json.dump({"results": res, "rerun": f"cargo test {('-p ' + sys.argv[3]) if sys.argv[3] else ''} hunt_ -- --test-threads=1"}, open(sys.argv[2], "w"), indent=1)
print(json.dumps(res, indent=1))
PY
