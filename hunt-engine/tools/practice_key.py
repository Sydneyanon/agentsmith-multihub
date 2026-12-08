"""Write the answer key for a PRACTICE contest from the findings library, without printing it.
  python3 tools/practice_key.py <contest-name-fragment> <out.json>
Open the output only after every tool and reviewer on that contest has stopped. Practice results are never scores."""
import sys, json, re
from pathlib import Path
lib = Path(__file__).resolve().parents[2] / "hunt-library/findings-v2/findings.jsonl"
rows = [json.loads(l) for l in open(lib)]
rows = [r for r in rows if sys.argv[1] in r["contest"] and r["verdict"] == "accepted"]
key = [{"id": r["finding_id"], "title": r["title"], "contract": "", "functions": sorted(set(re.findall(r"`(\w+)\(?\)?`", (r["title"] or "") + " " + (r.get("summary") or ""))))[:6],
        "summary": r.get("summary") or "", "tags": r.get("bug_classes") or [], "severity": r["severity"], "n_finders": r.get("n_finders"),
        "source": r.get("source_url")} for r in rows]
Path(sys.argv[2]).parent.mkdir(parents=True, exist_ok=True)
json.dump(key, open(sys.argv[2], "w"), indent=1)
print(f"{len(key)} findings written to {sys.argv[2]} (not shown)")
