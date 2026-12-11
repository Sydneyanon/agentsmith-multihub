#!/usr/bin/env python3
"""Build the 4 blinded reviewer run dirs per case (arm cur/lw1 x run 1/2) from the engine base, and their isolated agent files."""
import sys, os, json, shutil, subprocess, secrets
from pathlib import Path
S='/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad'; A=Path(f'{S}/lw1-arms')
MAPF=A/'map'/'MAP.json'; (A/'map').mkdir(exist_ok=True)
M=json.loads(MAPF.read_text()) if MAPF.exists() else {}
LENS={1:('A','A value flows'),2:('C','C state over time')}
def lw1_leads(case):
    L=json.load(open(f'{S}/lw1-run/tool/{case}.r1.json')) if os.path.exists(f'{S}/lw1-run/tool/{case}.r1.json') else []
    out=[]
    for l in L:
        out.append({'tool':'lost_write','kind':'static','check':f"lost-write-{l['kind']}",
                    'impact':'Low' if l['confidence']=='low' else 'Medium','confidence':l['confidence'].capitalize(),
                    'title':f"lost-write-{l['kind']}: {l['contract']}.{l['function'] or '(state)'} field {l['field']}: {l['evidence']}",
                    'file':l['file'],'line':l['line'],'function':l['function'],'in_scope':True,'proven':False})
    return out
def delink(ws):
    for f in ws.iterdir():
        if f.is_file() and not f.name.endswith('.sol'):
            d=f.read_bytes(); f.unlink(); f.write_bytes(d)
for case in sys.argv[1:]:
    base=A/'base'/case
    assert (base/'stage1/static-leads.json').exists(), case
    for arm in ('cur','lw1'):
        for r in (1,2):
            key=f'{case}|{arm}|{r}'
            if key in M: continue
            bid='r'+secrets.token_hex(3); root=A/'runs'/bid
            root.mkdir(parents=True)
            for sub in ('stage0','stage1','ai-tasks'):
                shutil.copytree(base/sub, root/sub)
            for f in root.joinpath('ai-tasks').rglob('*.md'):
                f.write_text(f.read_text().replace(str(base), str(root)))
            leads=json.load(open(base/'stage1/static-leads.json'))
            if arm=='lw1': leads=leads+lw1_leads(case)
            json.dump(leads, open(root/'stage1/static-leads.json','w'), indent=2)
            letter=LENS[r][0]
            (root/'ai-tasks/review'/letter).mkdir(parents=True, exist_ok=True)
            json.dump([], open(root/'ai-tasks/review/similar-patterns.json','w'))
            subprocess.run(['cp','-al',str(base/'workspace'),str(root/'workspace')],check=True); delink(root/'workspace')
            name=f'lw1r-{bid}'
            Path(f'/root/.claude/agents/{name}.md').write_text(f'''---
name: {name}
description: Isolated first-pass reviewer {bid} for a past-contest detection experiment (works only inside its own run folder).
tools: Read, Glob, Grep, Write, Edit, Bash
model: opus
hooks:
  PreToolUse:
    - matcher: ".*"
      hooks:
        - type: command
          command: "python3 {A}/iso/guard.py {root} {A}/map/guard-{bid}.log"
---
You are an isolated code reviewer. Your run folder is {root}. Follow the task you are given.
''')
            M[key]={'bid':bid,'root':str(root),'agent':name,'letter':letter,'lens':LENS[r][1],'n_leads':len(leads)}
            MAPF.write_text(json.dumps(M,indent=1))
            print(key,bid,len(leads),flush=True)
