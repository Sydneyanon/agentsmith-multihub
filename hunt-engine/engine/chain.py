"""v1.7 chain step (TSK, 8 Dec 2026: "one thing can lead to another").
The engine does the bookkeeping: every small fact a run produced goes into one pool, so nothing judged "low" on its own
is lost. The AI does the thinking (prompts/01c-chain.md): which fact enables which, and who loses at the end. A chain
is a claim only with ONE forge test that runs it end to end; it is taken in like any review claim (reviewer letter C).
  python3 -m engine.chain <run-dir>        writes ai-tasks/chain/facts.json and ai-tasks/01c-chain.md"""
import json, re, sys
from pathlib import Path
ENGINE = Path(__file__).resolve().parent.parent

def _load(p, default):
    try: return json.loads(Path(p).read_text())
    except Exception: return default

def collect_facts(run_dir: Path):
    run_dir = Path(run_dir); facts = []
    def add(source, text, **kw):
        if text and text.strip(): facts.append(dict(id=f"F-{len(facts)+1:02d}", source=source, fact=text.strip()[:600], **kw))
    claim_ids = set()
    for f in sorted((run_dir / "ai-tasks/review").glob("*/claims.json")):
        if f.parent.name == "C": continue                                  # chains never feed themselves
        for c in _load(f, []):
            claim_ids.add(c.get("id"))
            add("proven claim", f"{c.get('title')} | condition: {c.get('condition','')}", ref=c.get("id"), severity=c.get("severity"))
    for name, label in (("seen-low.json", "seen, judged low"), ("dropped.json", "suspicion dropped unproven")):
        for f in sorted((run_dir / "ai-tasks/review").glob(f"*/{name}")):
            for x in _load(f, []):
                add(label, x if isinstance(x, str) else f"{x.get('title','')} | {x.get('why','') or x.get('reason','')}", where=(x.get("where") if isinstance(x, dict) else None))
    for h in _load(run_dir / "ai-tasks/out/hypotheses.json", []):
        if isinstance(h, dict): add("hunt hypothesis", f"{h.get('title') or h.get('hypothesis','')}", confidence=h.get("confidence"))
    props = Path(run_dir / "ai-tasks/harness/Properties.sol"); src = props.read_text(errors="replace") if props.exists() else ""
    bound = dict((m.group(2), m.group(1)) for m in re.finditer(r"///\s*claim\s+([\w-]+)[^\n]*\n(?:\s*///[^\n]*\n)*\s*function\s+(\w+)", src))
    seen = set()
    for r in _load(run_dir / "stage2/summary.json", {}).get("runs", []):
        for b in r.get("breaks", []):
            p = b.get("property")
            if p and p not in seen and p not in bound:
                seen.add(p); add("fuzzer broke a property no claim explains", p, tool=r.get("tool"), sequence=[s.get("fn") for s in (b.get("sequence") or [])][:12])
    leads = [l for l in _load(run_dir / "stage1/static-leads.json", []) if l.get("in_scope") and not l.get("known") and l.get("impact") in ("High", "Medium")]
    for l in leads[:40]: add("static tool lead", f"{l.get('title')}", where=f"{l.get('file')}:{l.get('line')}", tool=l.get("tool"))
    for fn in _load(run_dir / "stage2/coverage-gate.json", {}).get("never_exercised", [])[:40]: add("money function the run never exercised", str(fn))
    out = run_dir / "ai-tasks/chain"; out.mkdir(parents=True, exist_ok=True)
    (out / "facts.json").write_text(json.dumps(facts, indent=1))
    prompt = (ENGINE / "prompts/01c-chain.md").read_text().replace("{run}", str(run_dir)).replace("{n_facts}", str(len(facts)))
    (run_dir / "ai-tasks/01c-chain.md").write_text(prompt)
    return facts

if __name__ == "__main__":
    fs = collect_facts(Path(sys.argv[1])); import collections
    print(len(fs), "facts:", dict(collections.Counter(f["source"] for f in fs)))
