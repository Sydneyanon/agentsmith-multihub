"""Pre-seal breach check (AUTOPILOT.md step 6a; DROP-RULE.md Version 4). Read-only except leads-from-deps.json.

  python3 hunt-engine/tools/breach_check.py <run>/hunt [--no-write]

Looks for notes*.md, seen*.json and deps*.json in the folder. Prints one line per breach and a summary; exit code 1 if
any breach is found. Mechanical checks only: it cannot judge whether an observation is a wrong behaviour, so every
did-not-replay entry with an observation is printed for the orchestrator to read.
"""
import glob, json, os, re, sys

ID = re.compile(r"\b[A-Z]-(S)?\d{2}\b")
AUTO_TOOL = re.compile(r"\bV12\b|automated|bot (finding|report)|4naly3er|slither", re.I)
KNOWN_SRC = re.compile(r"README|known issue|known-issue|Publicly known|audit", re.I)


def items(path):
    d = json.load(open(path))
    if isinstance(d, dict):
        for k in ("items", "seen", "deps", "claims"):
            if isinstance(d.get(k), list):
                return d[k]
        return []
    return d


def main():
    folder = sys.argv[1]
    write = "--no-write" not in sys.argv
    out = []
    for p in sorted(glob.glob(os.path.join(folder, "notes*.md"))):
        for n, line in enumerate(open(p), 1):
            if not line.startswith("- "):
                continue
            body = line[2:].strip()
            if body.lower().startswith("sound:") or ID.search(body) or body.lower().startswith(("proof", "proofs")):
                continue
            out.append(f"NOTES-BREACH {os.path.basename(p)}:{n}: {body[:160]}")
    for p in sorted(glob.glob(os.path.join(folder, "seen*.json"))):
        for s in items(p):
            oc = str(s.get("outcome") or s.get("reason_code") or s.get("tier") or "")
            ev = str(s.get("evidence") or "")
            if "did-not-replay" in oc or "did not replay" in oc:
                obs = s.get("observed")
                if not obs:
                    out.append(f"DNR-NO-OBSERVED {s.get('id')}: add 'observed' (evidence says: {ev[:120]})")
                else:
                    out.append(f"DNR-READ {s.get('id')}: observed: {str(obs)[:140]} -> lead if this is a wrong behaviour")
            if "known-issue" in oc:
                other = [seg for seg in re.split(r";|\n", ev) if KNOWN_SRC.search(seg) and not AUTO_TOOL.search(seg)]
                if AUTO_TOOL.search(ev) and not other:
                    out.append(f"KNOWN-ISSUE-IS-TOOL {s.get('id')}: quotes an automated tool only -> eligibility note, reopen")
                elif AUTO_TOOL.search(ev):
                    out.append(f"KNOWN-ISSUE-CHECK {s.get('id')}: quotes a tool and another source; confirm a same-root quote from a known-issues source: {ev[:120]}")
    leads = []
    for p in sorted(glob.glob(os.path.join(folder, "deps*.json"))):
        for d in items(p):
            if str(d.get("holds")).lower().replace("_", " ") == "cannot check":
                leads.append({"source": os.path.basename(p), "dependency": d.get("dependency"),
                              "assumes": d.get("assumes"), "where": d.get("where"),
                              "missing_fact": d.get("checked_against") or d.get("why")})
                out.append(f"DEPS-LEAD {os.path.basename(p)}: {str(d.get('dependency'))[:100]}")
    if write and leads:
        json.dump(leads, open(os.path.join(folder, "leads-from-deps.json"), "w"), indent=1)
    for line in out:
        print(line)
    breaches = [l for l in out if not l.startswith(("DNR-READ", "KNOWN-ISSUE-CHECK", "DEPS-LEAD"))]
    print(f"SUMMARY breaches={len(breaches)} to_read={len(out) - len(breaches)} deps_leads={len(leads)}")
    sys.exit(1 if breaches else 0)


if __name__ == "__main__":
    main()
