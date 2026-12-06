import csv, json, os, re, subprocess, sys
D=sys.argv[1]
cs={x['repo'].rstrip('/').split('/')[-1]: x for x in csv.DictReader(open(f"{D}/c4-contests.csv"))}
GH=re.compile(r"github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)")
COMMON_OWNERS={'openzeppelin','ethereum','smartcontractkit','sc-forks','trufflesuite','nomiclabs','crytic','trailofbits','foundry-rs','dapphub','gakonst','code-423n4'}
COMMON_REPOS={'transmissions11/solmate','rari-capital/solmate','ethereum/solidity','ethereum/eips'}
out={}
for s in open(f"{D}/eligible.txt").read().split():
    c=cs[s]; d=f"{D}/ext/contests/{s}"
    if not os.path.isdir(d): out[s]={"skip":"contest repository not public"}; continue
    end=c['end_time']
    head=subprocess.run(["git","-C",d,"rev-parse","HEAD"],capture_output=True,text=True).stdout.strip()
    log=subprocess.run(["git","-C",d,"log","--first-parent","--format=%H %cI","HEAD"],capture_output=True,text=True).stdout.split("\n")
    log=[l.split() for l in log if l]
    before=[h for h,t in log if t<=end.replace('.000Z','+00:00')]  # ISO compare, approximate on offsets
    audit=before[0] if before else log[-1][0]
    rep=open(f"{D}/reports/{s}.md",errors="replace").read()
    readme=subprocess.run(["git","-C",d,"show",f"{audit}:README.md"],capture_output=True).stdout.decode("utf8","replace")
    named=set()
    for t in (rep,readme):
        for o,r in GH.findall(t):
            r=re.sub(r"\.git$","",r).rstrip(".")
            named.add(f"{o}/{r}".lower())
    proj=s[8:]
    toks={t for t in re.split(r"[-_ ]",proj+" "+c['sponsor'].lower()) if len(t)>3} - {"finance","protocol","labs","network","contest","money","dao"}
    sponsorlike=sorted(n for n in named if n.split('/')[0] not in COMMON_OWNERS and n not in COMMON_REPOS and any(t in n for t in toks))
    others=sorted(n for n in named if n.split('/')[0] not in COMMON_OWNERS and n not in COMMON_REPOS and n not in sponsorlike)
    m=re.search(r'^date:\s*"?([^"\n]*)',rep,re.M)
    out[s]={"sponsor":c['sponsor'],"start":c['start_time'],"end":end,"report_date":m.group(1) if m else None,"head":head,"audit_commit":audit,
            "audit_commit_rule":"last first-parent commit at or before the contest end time" if before else "first commit (none before end time)",
            "check":sorted({f"code-423n4/{s}",f"code-423n4/{s}-findings"}|set(sponsorlike)),"third_party_named":others}
json.dump(out,open(f"{D}/c4-meta.json","w"),indent=1)
print(len(out), sum(len(v.get('check',[])) for v in out.values()))
