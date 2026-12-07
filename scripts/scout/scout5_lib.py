"""SCOUT-5 shared helpers (prereg §4): the offline tool wrappers for the hunt bundles, and the run counter. No AI."""
import os

TOOLS = os.environ.get("AGENTSMITH_TOOLS_ROOT", "/root/.cache/agentsmith-tools/image-fuzz")
HALMOS_BIN = os.environ.get("SCOUT5_HALMOS_BIN", "/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/halmos-venv/bin")
CONFIG = "scout4.toml"  # SCOUT-4's harness config (test dir test/scout4)

# Stage -> (max tool runs, token cap) (prereg §4)
STAGES = {"MAP": (10, "250,000"), "FUZZ": (40, "500,000"), "REVIEW-A": (25, "350,000"), "REVIEW-B": (25, "350,000"),
          "REVIEW-C": (25, "350,000"), "TRIAGE": (15, "250,000")}
TIMEOUTS = {"forge": 900, "echidna": 1200, "medusa": 1200, "halmos": 900}
CRYTIC = "--compile-force-framework foundry --foundry-out-directory out-scout4 --foundry-compile-all"

HEADER = """#!/usr/bin/env bash
# SCOUT-5 hunt wrapper ({tool}; prereg §4): offline, {timeout} s limit, shared limit of {max_runs} tool runs for this agent.
set -u
B="$(cd "$(dirname "$0")" && pwd)"
cd "$B/project/{root}"
C="{counter}"
mkdir -p "$(dirname "$C")" .scout5
N=$(cat "$C" 2>/dev/null | wc -l)
if [ "$N" -ge {max_runs} ]; then echo "[scout5] tool-run limit ({max_runs}) reached"; exit 3; fi
printf '%s\\t{tool}\\t%s\\n' "$(date -u +%FT%TZ)" "$*" >> "$C"
export PATH="{halmos}:{tools}/venv/bin:{tools}/bin:$PATH" FOUNDRY_CONFIG={config} FOUNDRY_OFFLINE=true NO_COLOR=1
LOG=.scout5/run-$((N+1))-{tool}.log
"""
FOOTER = """RC=$?
printf '%s\\t{tool}\\trc=%s\\t%s\\n' "$(date -u +%FT%TZ)" "$RC" "$LOG" >> .scout5/runs.log
tail -c 20000 "$LOG"
echo "[scout5] {tool} run $((N+1)) of {max_runs}, exit $RC, full log: project/{root}/$LOG"
exit $RC
"""
BODY = {
    "forge": """if [ $# -gt 0 ]; then M="test/scout4/$1"; else M='test/scout4/*'; fi
timeout {timeout} "{tools}/bin/forge" test --offline --match-path "$M" -vvv > "$LOG" 2>&1
""",
    "echidna": """if [ $# -lt 1 ]; then echo "usage: run-echidna.sh <Contract in test/scout4> [property|assertion] [testLimit] [seqLen]"; exit 2; fi
MODE=${{2:-property}}; LIMIT=${{3:-50000}}; SEQ=${{4:-100}}
CFG=.scout5/echidna-$1.yaml
printf 'testMode: %s\\ntestLimit: %s\\nseqLen: %s\\ntimeout: {timeout}\\nformat: text\\ncorpusDir: %s\\n' "$MODE" "$LIMIT" "$SEQ" "$B/.corpus/echidna-$1" > "$CFG"
timeout $(({timeout}+60)) echidna . --contract "$1" --config "$CFG" --crytic-args "{crytic}" > "$LOG" 2>&1
""",
    "medusa": """if [ $# -lt 1 ]; then echo "usage: run-medusa.sh <Contract in test/scout4> [seconds<={timeout}] [callSequenceLength]"; exit 2; fi
SECS=${{2:-600}}; [ "$SECS" -gt {timeout} ] && SECS={timeout}; SEQ=${{3:-100}}
CFG=.scout5/medusa-$1.json
cat > "$CFG" <<EOF
{{"fuzzing":{{"workers":2,"timeout":$SECS,"callSequenceLength":$SEQ,"targetContracts":["$1"],"corpusDirectory":"$B/.corpus/medusa-$1",
 "testing":{{"propertyTesting":{{"enabled":true,"testPrefixes":["property_","echidna_"]}},"assertionTesting":{{"enabled":true}},"optimizationTesting":{{"enabled":false}}}}}},
 "compilation":{{"platform":"crytic-compile","platformConfig":{{"target":"$PWD","args":[{crytic_json}]}}}}}}
EOF
timeout $(({timeout}+120)) medusa fuzz --config "$CFG" > "$LOG" 2>&1
""",
    "halmos": """if [ $# -lt 1 ]; then echo "usage: run-halmos.sh <Contract in test/scout4> [function prefix, default check_] [loop bound, default 3]"; exit 2; fi
FN=${{2:-check_}}; LOOP=${{3:-3}}
timeout {timeout} halmos --root . --forge-build-out out-scout4 --contract "$1" --function "$FN" --loop "$LOOP" --solver-timeout-assertion 120000 > "$LOG" 2>&1
""",
}


def wrapper_text(tool, root, counter, max_runs, tools=TOOLS, halmos=HALMOS_BIN):
    t = TIMEOUTS[tool]
    kw = dict(tool=tool, timeout=t, max_runs=max_runs, root=root or ".", counter=counter, halmos=halmos, tools=tools,
              config=CONFIG, crytic=CRYTIC, crytic_json=", ".join(f'"{a}"' for a in CRYTIC.split()))
    return HEADER.format(**kw) + BODY[tool].format(**kw) + FOOTER.format(**kw)


def write_wrappers(bundle, root, counter, max_runs, tools=TOOLS, halmos=HALMOS_BIN):
    out = []
    for tool in ("forge", "echidna", "medusa", "halmos"):
        p = os.path.join(bundle, f"run-{tool}.sh")
        open(p, "w").write(wrapper_text(tool, root, counter, max_runs, tools, halmos))
        os.chmod(p, 0o755)
        out.append(p)
    return out
