import re,json
from bs4 import BeautifulSoup

def _finders_from_text(t):
    t=t.replace('\xa0',' ')
    t=re.sub(r'\(\s*\d+(\s*,\s*\d+)*\s*\)','',t)   # numbered multi-issue links
    t=re.sub(r'^\s*Submitted by\s*','',t)
    t=re.sub(r',?\s*also found by\s*',', ',t)
    parts=[a.strip(' .\u200b') for a in re.split(r',|\band\b|&',t)]
    out=[]
    for p in parts:
        if not p or re.fullmatch(r'\d+',p): continue
        if p not in out: out.append(p)
    return out

def parse_c4(path,contest):
    raw=open(path,encoding='utf-8',errors='replace').read()
    u=raw.replace('\\"','"')
    end=re.search(r'"end_time":"([^"]+)"',u)
    soup=BeautifulSoup(raw,'lxml')
    out=[];section=None
    for el in soup.find_all(['h1','h2','h3']):
        t=el.get_text(' ',strip=True)
        if el.name=='h1':
            if re.search(r'High Risk Findings',t): section='H'
            elif re.search(r'Medium Risk Findings',t): section='M'
            else: section=None
            continue
        if not section or el.name=='h1': continue
        m=re.match(r'\[([HM]-\d+)\]\s*(.*)',t)
        if not m or m.group(1)[0]!=section: continue
        sub=None;p=el.find_next_sibling()
        for _ in range(4):
            if p is None: break
            if p.name in ('h1','h2'): break
            if 'Submitted by' in p.get_text():
                sub=p;break
            p=p.find_next_sibling()
        finders=_finders_from_text(sub.get_text(' ',strip=True)) if sub else []
        summ=''
        q=(sub or el).find_next_sibling()
        while q is not None and q.name not in ('h2','h1'):
            if q.name in ('h3','h4') and q.get_text(strip=True).lower() in ('impact','proof of concept','recommended mitigation steps','tools used','vulnerability details','details'):
                break
            if q.name in ('p','ul','ol') and q.get_text(strip=True) and 'Submitted by' not in q.get_text():
                t=q.get_text(' ',strip=True)
                if not re.fullmatch(r'(https?://\S+\s*)+',t):
                    summ=t;break
            q=q.find_next_sibling()
        link=el.find('a',href=re.compile(r'/issues/\d+'))
        out.append(dict(finding_id=m.group(1),title=re.sub(r'\s+',' ',m.group(2)).strip(),
            severity='High' if section=='H' else 'Medium',finders=finders,
            n_finders=len(finders) if finders else None,summary=summ[:700],
            source_url=f'https://code4rena.com/reports/{contest}',
            issue_url=link['href'] if link else None))
    return (end.group(1)[:10] if end else None), out

def parse_sherlock(path,contest):
    s=open(path,encoding='utf-8',errors='replace').read()
    blocks=re.split(r'\n(?=# Issue )',s)
    out=[]
    for b in blocks:
        m=re.match(r'# Issue ([HM])-(\d+):\s*(.*)',b)
        if not m: continue
        src=re.search(r'Source:\s*(\S+)',b)
        f=re.search(r'## Found by\s*\n+([^\n#]*)',b)
        finders=[]
        if f:
            finders=[x.strip().replace('\\_','_') for x in f.group(1).split(',') if x.strip()]
        # summary: text after ## Summary up to next heading
        sm=re.search(r'##+ Summary\s*\n(.*?)(?=\n##)',b,re.S)
        summ=re.sub(r'\s+',' ',sm.group(1)).strip() if sm else ''
        if not summ:
            vd=re.search(r'##+ Vulnerability Detail\s*\n(.*?)(?=\n##)',b,re.S)
            summ=re.sub(r'\s+',' ',vd.group(1)).strip() if vd else ''
        sev='High' if m.group(1)=='H' else 'Medium'
        out.append(dict(finding_id=f'{m.group(1)}-{int(m.group(2)):02d}',title=re.sub(r'\s+',' ',m.group(3)).strip(),
            severity=sev,finders=finders,n_finders=len(finders) if finders else None,summary=summ[:700],
            source_url=src.group(1) if src else f'https://github.com/sherlock-audit/{contest}-judging',issue_url=src.group(1) if src else None))
    return out
