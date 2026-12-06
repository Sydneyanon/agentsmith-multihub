#!/usr/bin/env python3
"""SCOUT-3 sample: SCOUT-2's sealed, name-checked sample minus the pilot project, with the answer-key fix. SCOUT-2's sample.json
is read, never edited.

    python3 -I scripts/scout/sample3.py <SCOUT-2 sample.json> <located candidates.json> <work dir> <out sample3.json> <out log.md>

<located candidates.json> is DEV-LIB's parse_reports.py + locate.py output (41ef08a, unchanged), the same file sample2.py read
(it carries each finding's title and the functions its body names). <work dir>/ext/contests/<slug> is the contest clone at the
audited commit (sample2.py's).

Universe: every SCOUT-2 `sample` project except 2023-06-lybra (used by the pilot): 11 projects. Reserve: 2023-09-asymmetry only,
the replacement for 2025-07-cap if TSK rules on cap's short-name hits (SCOUT-2 prereg §9a) by swapping it.

Answer-key fix, decided before any SCOUT-3 answer exists (none exists for these projects) and without reading any answer:
  A. REFUSE: a graded location with no lines and no functions can never be matched by grade.at. It leaves the graded set and its
     findings are kept as excluded rows ("location has no lines and no functions"), which still count as known for noise.
  B. TITLE RULE, for each finding excluded with "no location in the report text":
     1. names = identifiers named in its title (scout3_lib.title_idents: backticked tokens and code-like bare tokens);
     2. F = in-scope files declaring a function, modifier or constructor whose name is in names (scout3_lib.declarations);
        C = in-scope files declaring a contract or library (not an interface) whose name is in names;
     3. exactly one file in F                     -> location (that file, functions = the title's names declared there);
        several files in F, exactly one also in C -> location (that file, functions = the title's names declared there);
        F empty, exactly one file in C            -> location (that file, functions = the finding's functions_named, from the
                                                     report body by DEV-LIB's parser, that are declared in that file; if none,
                                                     lines = the contract's declaration span);
        anything else                             -> stays excluded, with the reason.
     A located finding joins an existing location with the same (file, function set) (SCOUT-1's rule); else it is a new location
     numbered after the existing ones. Every change is written to the log.
Only paths, names, line numbers and counts are written.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import scout3_lib as T  # noqa: E402

PILOT = "2023-06-lybra"
RESERVE = "2023-09-asymmetry"
PENDING = {"2025-07-cap": "dev-pool short-name check: 'cap' had 2 hits (SCOUT-2 prereg §9a); TSK's call pending; replacement "
                          "if swapped: 2023-09-asymmetry"}


def src_at(wd, slug, commit, path):
    r = subprocess.run(["git", "-C", os.path.join(wd, "ext/contests", slug), "show", f"{commit}:{path}"], capture_output=True)
    return r.stdout.decode("utf-8", "replace") if r.returncode == 0 else None


def scan(wd, p):
    fns, cons = {}, {}
    for f in p["scope"]:
        s = src_at(wd, p["contest"], p["commit"], f)
        if s is None:
            continue
        d, c = T.declarations(s)
        fns[f] = d
        cons[f] = c
    return fns, cons


def title_rule(row, fns, cons):
    names = T.title_idents(row["title"])
    F = {f: sorted({d["function"] for d in ds if d["function"] in names}) for f, ds in fns.items()}
    F = {f: v for f, v in F.items() if v}
    C = {f: [c for c in cs if c["contract"] in names and c["kind"] != "interface"] for f, cs in cons.items()}
    C = {f: v for f, v in C.items() if v}
    base = {"title": row["title"], "title_names": names, "function_files": sorted(F), "contract_files": sorted(C)}
    if len(F) == 1:
        f = next(iter(F))
        return dict(base, rule="title function, one file", file=f, functions=F[f], lines=[])
    if len(F) > 1:
        both = [f for f in F if f in C]
        if len(both) == 1:
            return dict(base, rule="title function, file fixed by title contract", file=both[0], functions=F[both[0]], lines=[])
        return dict(base, rule=None, why="title names a function declared in several in-scope files and no contract fixes one")
    if len(C) == 1:
        f = next(iter(C))
        declared = {d["function"] for d in fns[f]}
        body = sorted(x for x in row.get("functions_named") or [] if x in declared)
        if body:
            return dict(base, rule="title contract, body functions declared in its file", file=f, functions=body, lines=[])
        c = C[f][0]
        return dict(base, rule="title contract, declaration span", file=f, functions=[], lines=[c["lines"]])
    return dict(base, rule=None, why="title names no function or contract declared in one in-scope file")


def main():
    s2f, candf, wd, outf, logf = sys.argv[1:6]
    s2 = json.load(open(s2f))
    cand = {(r["contest"], r["finding"]): r for r in json.load(open(candf))["rows"]}
    keep = [p for p in s2["projects"] if (p.get("role") == "sample" and p["contest"] != PILOT) or p["contest"] == RESERVE]
    log = ["# SCOUT-3 answer-key fix log (scripts/scout/sample3.py)", "",
           f"Source: SCOUT-2 `sample.json` (read only). Universe: the {sum(p['role'] == 'sample' for p in keep)} SCOUT-2 sample "
           f"projects except {PILOT}; reserve {RESERVE}.", ""]
    out = []
    for p in keep:
        p = json.loads(json.dumps(p))
        c = p["contest"]
        p["role"] = "sample" if c != RESERVE else "reserve"
        before = len(p["known_locations"])
        fix = {"refused": [], "title_rule_added": [], "still_excluded": []}
        kept = []
        for loc in p["known_locations"]:
            if not loc["lines"] and not loc["functions"]:
                fix["refused"].append({"loc": loc["loc"], "file": loc["file"], "findings": loc["findings"]})
                for fid in loc["findings"]:
                    p["excluded_findings"].append({"id": fid, "reason": "location has no lines and no functions (SCOUT-3 refusal)",
                                                   "file": loc["file"], "lines": [], "functions": []})
            else:
                kept.append(loc)
        fns, cons = scan(wd, p)
        nxt = len(p["known_locations"])
        new_excl = []
        for e in p["excluded_findings"]:
            if e.get("reason") != "no location in the report text":
                new_excl.append(e)
                continue
            fid = e["id"]
            row = cand[tuple(fid.split(":", 1))]
            r = title_rule(row, fns, cons)
            if r["rule"] is None:
                fix["still_excluded"].append(dict(id=fid, **r))
                new_excl.append(e)
                continue
            sev = row["severity"]
            tgt = next((l for l in kept if l["file"] == r["file"] and r["functions"] and sorted(l["functions"]) == r["functions"]), None)
            if tgt:
                tgt["findings"].append(fid)
                if sev == "High":
                    tgt["max_severity"] = "High"
                loc_id = tgt["loc"]
            else:
                nxt += 1
                loc_id = f"{c}#L{nxt:02d}"
                kept.append({"loc": loc_id, "file": r["file"], "functions": r["functions"], "lines": r["lines"], "findings": [fid],
                             "max_severity": "High" if sev == "High" else "Medium", "added_by": "SCOUT-3 title rule"})
            fix["title_rule_added"].append(dict(id=fid, loc=loc_id, **r))
        p["known_locations"] = kept
        p["excluded_findings"] = new_excl
        p["answer_key_fix"] = fix
        p["graded_before_fix"] = before
        p["function_pool_note"] = "pool built by scout3_lib.function_pool on the bundle's project tree"
        if c in PENDING:
            p["pending"] = PENDING[c]
        out.append(p)
        log.append(f"## {c} ({p['role']}): graded locations {before} -> {len(kept)}")
        for x in fix["refused"]:
            log.append(f"- REFUSED {x['loc']} ({', '.join(x['findings'])}): `{x['file']}` has no lines and no functions")
        for x in fix["title_rule_added"]:
            where = f"functions {x['functions']}" if x["functions"] else f"lines {x['lines']}"
            log.append(f"- ADDED {x['id']} -> {x['loc']}: `{x['file']}` {where}; rule: {x['rule']}; title: \"{x['title']}\"")
        for x in fix["still_excluded"]:
            log.append(f"- STILL EXCLUDED {x['id']}: {x['why']}; title: \"{x['title']}\"; names {x['title_names']}")
        if not any(fix.values()):
            log.append("- no change")
        log.append("")
    smp = [p for p in out if p["role"] == "sample"]
    doc = {"schema": "agentsmith-scout-3-sample/1", "source": "eval/brief/SCOUT-2/sample.json (SCOUT-2, unchanged) minus " + PILOT,
           "rules": __doc__, "projects": out,
           "summary": {"projects": len(smp), "graded_locations": sum(len(p["known_locations"]) for p in smp),
                       "graded_high": sum(l["max_severity"] == "High" for p in smp for l in p["known_locations"]),
                       "graded_before_fix": sum(p["graded_before_fix"] for p in smp),
                       "scope_lines": sum(p["scope_lines"] for p in smp), "pending": PENDING}}
    json.dump(doc, open(outf, "w"), indent=1)
    log.append(f"**Total (sample, {len(smp)} projects): graded locations {doc['summary']['graded_before_fix']} -> "
               f"{doc['summary']['graded_locations']} ({doc['summary']['graded_high']} with a High); in-scope lines "
               f"{doc['summary']['scope_lines']}.**")
    open(logf, "w").write("\n".join(log) + "\n")
    print(json.dumps(doc["summary"]))


if __name__ == "__main__":
    main()
