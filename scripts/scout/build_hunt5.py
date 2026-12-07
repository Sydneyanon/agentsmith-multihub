#!/usr/bin/env python3
"""SCOUT-5 hunt bundles (prereg §4, errata E2). No AI.

    python3 -I scripts/scout/build_hunt5.py <stage> <sample5.json> <projects dir> <contest clones dir> <prompts dir> <lessons> <hunt dir>

stage: MAP | HUNTERS | TRIAGE. One folder <hunt dir>/<contest>-<STAGE>/ per agent:
  project/      copy of the gated project (harness included; test/scout4 empty, or seeded as below)
  LESSONS.md    eval/brief/SCOUT-5/LESSONS.md
  HUNT.md       HUNT-common.md with the stage's task from HUNT-tasks.md
  scope.txt     in-scope paths (relative to project/)
  KNOWN/        from the contest repository at the audited commit: README.md, bot-report.md, 4naly3er-report.md (when present);
                and the README-linked preliminary known-issues repository (<repo>-known-issues), *.md files (errata E2)
  upstream/     a GitHub repository linked on a README line within 2 lines of a line containing "fork" (errata E2), cloned at its
                last commit on or before the audited commit's date, .sol files only (network here, never for an agent)
  notes/        MAP: empty. HUNTERS: MAP's notes. TRIAGE: MAP's notes.
  hunts/        TRIAGE only: <member>/ANSWER.md (verbatim final answer), <member>/notes/, <member>/test/, <member>/logs/
  run-*.sh      scout5_lib wrappers; the run counter is <hunt dir>.runs/<contest>-<STAGE>.log (outside the folder)
HUNTERS and TRIAGE seed test/scout4/ with MAP's ScoutBase files (the team's deployment base).
Answers are read from <hunt dir>/answers/<contest>-<STAGE>.md (the agent's final message, saved verbatim by the parent).
<hunt dir>/hunt5-<stage>.json records each bundle's HUNT.md sha256 and the upstream and known-issue sources.
"""
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import scout5_lib as F  # noqa: E402

SKIP = shutil.ignore_patterns("out-scout4", "cache-scout4", ".scout4", ".scout5", "out", "cache", ".git", "crytic-export")
GH = re.compile(r"https?://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)")
HUNTERS = ("FUZZ", "REVIEW-A", "REVIEW-B", "REVIEW-C")
sha = lambda b: hashlib.sha256(b).hexdigest()


def git(d, *a, text=True):
    r = subprocess.run(["git", "-C", d, *a], capture_output=True, text=text)
    return r.stdout if r.returncode == 0 else None


def tasks(promptd):
    out, cur = {}, None
    for line in open(os.path.join(promptd, "HUNT-tasks.md")).read().split("\n"):
        m = re.match(r"^=== ([A-Z-]+)\s*$", line)
        if m:
            cur = m.group(1)
            out[cur] = []
        elif cur:
            out[cur].append(line)
    return {k: "\n".join(v).strip() + "\n" for k, v in out.items()}


def hunt_md(promptd, stage, root, max_runs, budget):
    t = tasks(promptd)
    task = t[stage].replace("{candidates}", t["CANDIDATES"])
    common = open(os.path.join(promptd, "HUNT-common.md")).read()
    for k, v in (("{stage}", stage), ("{root_shown}", root or "."), ("{max_runs}", str(max_runs)), ("{budget}", budget),
                 ("{task}", task)):
        common = common.replace(k, v)
    return common


def fork_urls(readme, own_org=("code-423n4",)):
    lines = readme.split("\n")
    hits = [i for i, l in enumerate(lines) if "fork" in l.lower()]
    urls = []
    for i in hits:
        for l in lines[max(0, i - 2):i + 3]:
            for o, r in GH.findall(l):
                r = re.sub(r"\.git$", "", r)
                if o.lower() in own_org:
                    continue
                if (o, r) not in urls:
                    urls.append((o, r))
    return urls


def known_issue_repos(readme):
    return sorted({f"{o}/{r}" for o, r in GH.findall(readme) if r.endswith("-known-issues")})


def fetch(url, dst, before=None):
    if not os.path.isdir(dst):
        subprocess.run(["git", "clone", "--quiet", "--filter=blob:none", url, dst], check=True)
    commit = None
    if before:
        commit = (git(dst, "rev-list", "-1", f"--before={before}T23:59:59Z", "HEAD") or "").strip() or None
    return commit or (git(dst, "rev-parse", "HEAD") or "").strip()


def export(repo_dir, commit, out, suffixes):
    n = 0
    for f in (git(repo_dir, "ls-tree", "-r", "--name-only", commit) or "").split("\n"):
        if f.endswith(suffixes):
            b = git(repo_dir, "show", f"{commit}:{f}", text=False)
            if b is not None:
                os.makedirs(os.path.dirname(os.path.join(out, f)) or out, exist_ok=True)
                open(os.path.join(out, f), "wb").write(b)
                n += 1
    return n


def contest_sources(p, clones, cache):
    """KNOWN/ and upstream/ material for one contest (built once, copied into each bundle)"""
    c = p["contest"]
    src = os.path.join(cache, c)
    if os.path.isdir(src):
        return src, json.load(open(os.path.join(src, "sources.json")))
    os.makedirs(os.path.join(src, "KNOWN"))
    cd = os.path.join(clones, c)
    readme = git(cd, "show", f"{p['commit']}:README.md") or ""
    rec = {"known": [], "known_issue_repos": [], "upstream": []}
    for f in ("README.md", "bot-report.md", "4naly3er-report.md"):
        b = git(cd, "show", f"{p['commit']}:{f}", text=False)
        if b is not None:
            open(os.path.join(src, "KNOWN", f), "wb").write(b)
            rec["known"].append(f)
    for full in known_issue_repos(readme):
        d = os.path.join(cache, "_repos", full.replace("/", "_"))
        try:
            commit = fetch(f"https://github.com/{full}", d)
        except subprocess.CalledProcessError:
            rec["known_issue_repos"].append({"repo": full, "error": "clone failed (private or removed)"})
            continue
        n = export(d, commit, os.path.join(src, "KNOWN", full.split("/")[1]), (".md",))
        rec["known_issue_repos"].append({"repo": full, "commit": commit, "files": n})
    for o, r in fork_urls(readme):
        d = os.path.join(cache, "_repos", f"{o}_{r}")
        try:
            commit = fetch(f"https://github.com/{o}/{r}", d, before=p.get("commit_date"))
        except subprocess.CalledProcessError:
            rec["upstream"].append({"repo": f"{o}/{r}", "error": "clone failed"})
            continue
        n = export(d, commit, os.path.join(src, "upstream", f"{o}_{r}"), (".sol",))
        rec["upstream"].append({"repo": f"{o}/{r}", "commit": commit, "sol_files": n})
    json.dump(rec, open(os.path.join(src, "sources.json"), "w"), indent=1)
    return src, rec


def make_bundle(hunt, p, stage, projd, promptd, lessons, src):
    c, root = p["contest"], (p.get("project_root") or "")
    d = os.path.join(hunt, f"{c}-{stage}")
    if os.path.exists(d):
        shutil.rmtree(d)
    os.makedirs(d)
    shutil.copytree(os.path.join(projd, c), os.path.join(d, "project"), symlinks=True, ignore=SKIP)
    t4 = os.path.join(d, "project", root, "test", "scout4")
    shutil.rmtree(t4, ignore_errors=True)
    os.makedirs(t4)
    for x in ("KNOWN", "upstream"):
        if os.path.isdir(os.path.join(src, x)):
            shutil.copytree(os.path.join(src, x), os.path.join(d, x))
    os.makedirs(os.path.join(d, "notes"))
    shutil.copy2(lessons, os.path.join(d, "LESSONS.md"))
    open(os.path.join(d, "scope.txt"), "w").write("\n".join(p["scope"]) + "\n")
    runs, budget = F.STAGES[stage]
    md = hunt_md(promptd, stage, root, runs, budget)
    open(os.path.join(d, "HUNT.md"), "w").write(md)
    counter = os.path.join(os.path.abspath(hunt.rstrip("/")) + ".runs", f"{c}-{stage}.log")
    if os.path.exists(counter):
        os.remove(counter)
    F.write_wrappers(d, root, counter, runs)
    return d, md


def seed_from_map(hunt, p, d):
    """MAP's notes and ScoutBase files into a later bundle"""
    c, root = p["contest"], (p.get("project_root") or "")
    m = os.path.join(hunt, f"{c}-MAP")
    for f in glob.glob(os.path.join(m, "notes", "*")):
        if os.path.isfile(f):
            shutil.copy2(f, os.path.join(d, "notes"))
    for f in glob.glob(os.path.join(m, "project", root, "test", "scout4", "ScoutBase*.sol")):
        shutil.copy2(f, os.path.join(d, "project", root, "test", "scout4"))


def seed_hunts(hunt, p, d):
    c, root = p["contest"], (p.get("project_root") or "")
    for h in HUNTERS:
        src = os.path.join(hunt, f"{c}-{h}")
        dst = os.path.join(d, "hunts", h)
        os.makedirs(dst)
        ans = os.path.join(hunt, "answers", f"{c}-{h}.md")
        shutil.copy2(ans, os.path.join(dst, "ANSWER.md")) if os.path.exists(ans) else open(os.path.join(dst, "ANSWER.md"), "w").write("(no answer)\n")
        if os.path.isdir(os.path.join(src, "notes")):
            shutil.copytree(os.path.join(src, "notes"), os.path.join(dst, "notes"))
        t4 = os.path.join(src, "project", root, "test", "scout4")
        if os.path.isdir(t4):
            shutil.copytree(t4, os.path.join(dst, "test"))
            # members' tests become runnable in TRIAGE's own project under test/scout4/<member>/
            shutil.copytree(t4, os.path.join(d, "project", root, "test", "scout4", h.replace("-", "_")))
        lg = os.path.join(src, "project", root, ".scout5")
        if os.path.isdir(lg):
            shutil.copytree(lg, os.path.join(dst, "logs"), ignore=shutil.ignore_patterns("*corpus*"))


def main():
    stage, s5f, projd, clones, promptd, lessons, hunt = sys.argv[1:8]
    s5 = json.load(open(s5f))
    os.makedirs(os.path.join(hunt, "answers"), exist_ok=True)
    cache = os.path.join(hunt, "_sources")
    os.makedirs(cache, exist_ok=True)
    stages = {"MAP": ("MAP",), "HUNTERS": HUNTERS, "TRIAGE": ("TRIAGE",)}[stage]
    index = []
    for c in s5["chosen"]:
        p = s5["entries"][c]
        src, rec = contest_sources(p, clones, cache)
        for st in stages:
            d, md = make_bundle(hunt, p, st, projd, promptd, lessons, src)
            if st != "MAP":
                seed_from_map(hunt, p, d)
            if st == "TRIAGE":
                seed_hunts(hunt, p, d)
            index.append({"id": f"{c}-{st}", "dir": d, "hunt_md_sha256": sha(md.encode()), "sources": rec})
            print(f"{c}-{st}", d)
    json.dump({"schema": "agentsmith-scout-5-hunt/1", "stage": stage, "bundles": index},
              open(os.path.join(hunt, f"hunt5-{stage}.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
