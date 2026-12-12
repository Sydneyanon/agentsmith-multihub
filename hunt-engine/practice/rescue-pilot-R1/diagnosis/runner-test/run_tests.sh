#!/bin/bash
# Runner v2 tests against fake CLIs. No model calls.
cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/codemap-dev/runner-test
run() { name=$1; shift; rm -rf out-$name; CLAUDE_BIN=/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/codemap-dev/runner-test/bin/${BIN:-fakeclaude} python3 /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/wt-integ-1210/hunt-engine/tools/capped_agent_v2.py --root root --prompt-file p-$name.txt --model fake --guard /dev/null --out out-$name --guard-log /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/codemap-dev/runner-test/guard-$name/g.log "$@" >/dev/null 2>&1; python3 -c "import json;d=json.load(open('out-$name/summary.json'));print('$name',{k:d[k] for k in ('stop','peak_context','new_tokens','processed_tokens','tool_calls','compactions','cost_usd','est_usd')})"; }
run compact   --budget-usd 50 --cap-processed 100000000 --compact-window 160000 --peak-backstop 400000 --price 4,5,0.2,20 --cap-new 100000000
run budget    --budget-usd 1  --cap-processed 100000000 --cap-new 100000000 --price 4,5,0.2,20 --est-factor 0
run peak      --budget-usd 50 --cap-processed 100000000 --peak-backstop 200000 --cap-new 100000000 --price 4,5,0.2,20
run processed --budget-usd 50 --cap-processed 1000000 --cap-new 100000000 --price 4,5,0.2,20
run newtok    --budget-usd 50 --cap-processed 100000000 --cap-new 300000 --price 4,5,0.2,20
run estusd    --budget-usd 0.5 --cap-processed 100000000 --cap-new 100000000 --price 4,5,0.2,20 --est-factor 1
run estfac    --budget-usd 0.5 --cap-processed 100000000 --cap-new 100000000 --price 4,5,0.2,20
run timeout   --budget-usd 50 --cap-processed 100000000 --cap-new 100000000 --price 4,5,0.2,20 --max-seconds 3
BIN=envclaude run env --budget-usd 1 --cap-processed 1000000 --cap-new 100000000 --price 4,5,0.2,20 --compact-window 160000 --compact-pct 80
python3 -c "import json;print(json.load(open('out-env/summary.json'))['result'])"
