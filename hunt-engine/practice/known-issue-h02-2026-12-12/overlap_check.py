#!/usr/bin/env python3
"""8-word overlap check: each case file vs H02 README + H02 finding + the candidate bullet. Prints hits only."""
import re, sys, glob, os
def words(t): return re.findall(r"[a-z0-9']+", t.lower())
def grams(t, n=8):
    w = words(t); return {' '.join(w[i:i+n]) for i in range(len(w) - n + 1)}
refs = {}
for p in sys.argv[2:]: refs[p] = grams(open(p).read())
ref_all = set().union(*refs.values())
hits = 0
for f in sorted(glob.glob(os.path.join(sys.argv[1], 'cases', 'K*', '*.md'))):
    g = grams(open(f).read()) & ref_all
    if g: hits += 1; print('HIT', f, len(g), sorted(g)[:3])
for phrase in ['case by case', 'inside the window', 'challenge window', 'finalised again', 'credited twice']:
    for f in sorted(glob.glob(os.path.join(sys.argv[1], 'cases', 'K*', '*.md'))):
        if phrase in open(f).read().lower(): print('PHRASE', phrase, f)
print('files with 8-gram hits:', hits)
