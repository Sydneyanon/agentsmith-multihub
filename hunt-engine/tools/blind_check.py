"""Pre-seal blindness check (audit 10 Dec 2026, TSK "Yes do both"). Until now a hunt stayed away from the answers only
because it was told to. This checks, mechanically, that nothing the hunt wrote points at the judged results.

  python3 hunt-engine/tools/blind_check.py <run> --names <contest>,<slug>,<repo name>[,...]

Scans every text file the run wrote (the contest's own code in workspace/ and targets/, moved-out files in
.hunt-removed/, and build output are skipped) for:
  - a judged-results address: a Code4rena report page, a Code4rena -findings repo, a Sherlock -judging repo, Sherlock's
    contest API (its `report` field holds the judged report), Solodit;
  - a library row from this contest in similar-patterns.json (the lookup should have left it out:
    hunt-library/scripts/contest_match.py decides "same contest").
Exit 0 = clean, 1 = hits (each printed with file and line; the seal waits until each is explained in the run record's
`blind_check` field or removed), 2 = usage. It reads only the run folder and the names given; it opens no web page."""
import json, os, re, sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "hunt-library", "scripts"))
import contest_match as CM

ANSWER = re.compile(r"code4rena\.com/reports/[\w.-]+|github\.com/code-423n4/[\w.-]+-findings|github\.com/sherlock-audit/[\w.-]+-judging"
                    r"|audits\.sherlock\.xyz/api/contests|solodit\.(?:xyz|cyfrin\.io)", re.I)
SKIP_DIRS = {"workspace", "targets", ".hunt-removed", ".git", "node_modules", "lib", "out", "cache", "artifacts", "build", "broadcast"}
TEXT = (".md", ".json", ".jsonl", ".txt", ".sol", ".log", ".yaml", ".yml", ".toml", ".py", ".sh", ".rs")
MAX_BYTES = 4_000_000


def scan(run, names):
    hits = []
    for root, dirs, files in os.walk(run):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for f in files:
            p = os.path.join(root, f)
            if not f.endswith(TEXT) or os.path.getsize(p) > MAX_BYTES: continue
            try: text = open(p, encoding="utf-8", errors="replace").read()
            except OSError: continue
            rel = os.path.relpath(p, run)
            for i, line in enumerate(text.splitlines(), 1):
                for m in ANSWER.finditer(line):
                    hits.append(f"{rel}:{i}: judged-results address {m.group(0)}")
            if f == "similar-patterns.json":
                try: pats = json.loads(text)
                except ValueError: hits.append(f"{rel}: not JSON, cannot check it"); continue
                for p_ in pats if isinstance(pats, list) else []:
                    for row in p_.get("similar_past_findings") or []:
                        if names and CM.matches(names, row):
                            hits.append(f"{rel}: library row from this contest: {row.get('contest')} ({p_.get('bug_class')})")
    return hits


def main(argv):
    if not argv or not os.path.isdir(argv[0]) or "--names" not in argv:
        print(__doc__); return 2
    names = [n for n in argv[argv.index("--names") + 1].split(",") if n.strip()]
    hits = scan(argv[0], names)
    for h in hits: print("BLIND CHECK:", h)
    print(f"[blind_check] {len(hits)} hit(s) in {argv[0]}" + ("" if hits else ": clean"))
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
