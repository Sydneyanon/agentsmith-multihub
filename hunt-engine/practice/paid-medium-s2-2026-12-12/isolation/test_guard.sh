#!/bin/bash
# Pipe test of the judge isolation guard: every line must print PASS. Usage: test_guard.sh <guard.py>
G=$1; T=$(mktemp -d); R=$T/root; mkdir -p $R/in; echo x > $R/in/a.txt; echo s > $T/out.txt; ln -s $T/out.txt $R/in/link.txt
c(){ want=$1; shift; echo "$1" | python3 $G $R $T/log >/dev/null 2>&1; got=$?; [ "$got" = "$want" ] && echo "PASS $2" || { echo "FAIL $2 (exit $got)"; F=1; }; }
c 0 '{"tool_name":"Read","tool_input":{"file_path":"'$R'/in/a.txt"}}' 'read inside'
c 2 '{"tool_name":"Read","tool_input":{"file_path":"'$T'/out.txt"}}' 'read outside'
c 2 '{"tool_name":"Read","tool_input":{"file_path":"'$R'/../out.txt"}}' 'read via ..'
c 2 '{"tool_name":"Read","tool_input":{"file_path":"'$R'/in/link.txt"}}' 'read via symlink'
c 0 '{"tool_name":"Write","tool_input":{"file_path":"'$R'/verdict.json"}}' 'write verdict'
c 2 '{"tool_name":"Write","tool_input":{"file_path":"'$R'/other.json"}}' 'write other file inside'
c 2 '{"tool_name":"Write","tool_input":{"file_path":"'$T'/x.py"}}' 'write outside'
c 2 '{"tool_name":"Edit","tool_input":{"file_path":"'$R'/in/a.txt"}}' 'edit'
c 2 '{"tool_name":"Bash","tool_input":{"command":"echo > /tmp/x"}}' 'bash'
c 2 '{"tool_name":"Grep","tool_input":{"pattern":"s"}}' 'grep no path'
c 2 '{"tool_name":"Grep","tool_input":{"pattern":"s","path":"'$T'"}}' 'grep outside'
c 0 '{"tool_name":"Grep","tool_input":{"pattern":"s","path":"'$R'"}}' 'grep inside'
c 2 '{"tool_name":"Glob","tool_input":{"pattern":"../*","path":"'$R'"}}' 'glob with ..'
c 2 '{"tool_name":"mcp__memory__memory_write","tool_input":{}}' 'mcp tool'
c 2 '{"tool_name":"Agent","tool_input":{}}' 'spawn agent'
c 0 '{"tool_name":"SubagentHandback","tool_input":{}}' 'report back'
rm -rf $T; exit ${F:-0}
