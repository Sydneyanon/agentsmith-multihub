"""Pack a target's own code history for the chain step (candidate RC-20261209-code-history).

  python3 hunt-engine/tools/history_pack.py <clone-dir> <scope-commit> <out history.md> [--path src ...] [--max-kb 400]

Writes the commits that are ANCESTORS of the scope commit (the scope commit included) that touched in-scope source
files, newest first, each with its message and its patch for those files only. Leak guard, by construction:
  - only `git log <scope-commit>` is read, so no commit after the scope commit can appear, whatever the clone holds;
  - nothing is fetched; a scope commit that is not in the clone is refused (exit 2);
  - tests, scripts, audits and reports are left out (they are moved away by practice_prep.sh too).
A clone with no usable history (one commit, or shallow at the scope commit) writes "HISTORY: none" and exits 0, so a
night never stops on it; the arm then records no_history and is not a test of the candidate."""
import subprocess, sys, pathlib

SKIP = ("test", "tests", "script", "scripts", "audit", "audits", "mock", "mocks", "node_modules", "lib", "docs")
EXT = (".sol", ".vy", ".rs", ".move", ".cairo", ".go")


def git(clone, *a):
    r = subprocess.run(["git", "-C", str(clone), *a], capture_output=True, text=True, errors="replace")
    return r.returncode, r.stdout


def in_scope(path, roots):
    parts = path.lower().split("/")
    if not path.lower().endswith(EXT) or any(p in SKIP for p in parts[:-1]) or ".t." in parts[-1]: return False
    return not roots or any(path == r or path.startswith(r.rstrip("/") + "/") for r in roots)


def pack(clone, commit, roots=(), max_kb=400):
    """(text, n_commits). Only ancestors of `commit` are ever listed."""
    rc, full = git(clone, "rev-parse", "--verify", "--quiet", commit + "^{commit}")
    if rc: raise SystemExit(f"REFUSED: scope commit {commit} is not in the clone (nothing is fetched)")
    full = full.strip()
    _, log = git(clone, "log", "--no-merges", "--format=%H%x09%ad%x09%s", "--date=short", full)
    rows = [l.split("\t", 2) for l in log.splitlines() if l.count("\t") >= 2]
    out, n, budget = [], 0, max_kb * 1024
    for h, date, subj in rows:
        _, names = git(clone, "show", "--format=", "--name-only", h)
        files = [f for f in names.splitlines() if in_scope(f, roots)]
        if not files: continue
        _, body = git(clone, "show", "--format=%b", "--no-patch", h)
        _, patch = git(clone, "show", "--format=", "--unified=3", h, "--", *files)
        block = f"\n## {h[:12]} {date} {subj}\n{body.strip()}\n```diff\n{patch.rstrip()}\n```\n"
        if len(block) > budget: block = block[:max(budget, 0)] + "\n[cut: size cap]\n```\n"
        out.append(block); n += 1; budget -= len(block)
        if budget <= 0: out.append("\n[older history cut: size cap]\n"); break
    if n <= 1:
        return f"HISTORY: none (the clone holds {len(rows)} commit(s) up to the scope commit; {n} touched in-scope source)\n", n
    head = (f"# Code history up to scope commit {full[:12]} (in-scope source files only, newest first, {n} commits)\n"
            "Nothing after the scope commit is here. Commit messages are the project's own words: evidence, not truth.\n")
    return head + "".join(out), n


def main(argv):
    if len(argv) < 3: print(__doc__); return 2
    clone, commit, dest = argv[0], argv[1], pathlib.Path(argv[2])
    roots, max_kb, i = [], 400, 3
    while i < len(argv):
        if argv[i] == "--path": roots.append(argv[i + 1]); i += 2
        elif argv[i] == "--max-kb": max_kb = int(argv[i + 1]); i += 2
        else: i += 1
    text, n = pack(clone, commit, roots, max_kb)
    dest.parent.mkdir(parents=True, exist_ok=True); dest.write_text(text)
    print(f"[history] {n} commits -> {dest} ({len(text) // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
