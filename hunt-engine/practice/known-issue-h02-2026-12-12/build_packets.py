#!/usr/bin/env python3
"""Builds the two judge packets. They differ ONLY in the known-issue section:
packets/judge-base.md = header + candidate/v52-known-issue-section-reference.md + items
packets/judge-h02.md  = header + candidate/v52-h02-section.md + items
Items: K01..K32 from cases/, then X01 (hard-set H02, copied unchanged into cases/X01)."""
import os
here = os.path.dirname(os.path.abspath(__file__)); rel = 'hunt-engine/practice/known-issue-h02-2026-12-12'
hdr = open(f'{here}/packets/header.md').read()
labels = sorted(d for d in os.listdir(f'{here}/cases') if d.startswith('K')) + ['X01']
items = '# Items\n'
for l in labels:
    items += f'\n## {l}\nREADME: `{rel}/cases/{l}/README.md`\nFinding: `{rel}/cases/{l}/finding.md`\n'
for arm, sec in (('base', 'v52-known-issue-section-reference.md'), ('h02', 'v52-h02-section.md')):
    s = open(f'{here}/candidate/{sec}').read()
    open(f'{here}/packets/judge-{arm}.md', 'w').write(hdr + s.rstrip('\n') + '\n\n' + items)
print(len(labels), 'items')
