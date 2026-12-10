"""Pull every private lesson from the hub at the start of a hunt (AUTOPILOT.md step 0; built 9 Dec 2026).

  python3 hunt-engine/tools/hub_lessons.py                  pull (step 0, every night, both modes)
  python3 hunt-engine/tools/hub_lessons.py prep <run dir>   hand the private lessons to a run's reviewers (step 4)

The hub keeps one lesson per closed submission (hub_outcomes.py sends it when it acknowledges an outcome; the hub then
wipes that package's report and proof). The pull writes them, all of them, to the git-ignored folder
hunt-engine/autopilot/private-outcomes/: lessons.json (the hub's list as it came, every item marked origin `live` by
this tool) and lessons.md (the same, for the reviewers to read alongside hunt-library/lessons.jsonl). Nothing from that
folder is ever committed, pushed or posted: the repository is public and the lessons describe real programmes' bugs,
some still unfixed. Every lesson that comes through here is `live` by construction (tools/provenance.py): no tool will
fold it into the public library, the inbox, a rule proposal or the queue, in either mode.

THE TERM FILE (12 Dec 2026). A worker's container does not last, so the live guard cannot count on a live run's folder
still being on disk. The pull therefore also writes live-terms.json beside the lessons (git-ignored), from what the
hub's lessons route really returns (package_key, platform, bug_class, outcome, reason, paid_usd, amount_at_risk_usd,
outcome_on, lesson_text; no programme name of its own):
  names  the bounty slug of every package key (`<slug>.<claim id>`), also with its dashes and dots as spaces, and the
         programme named in the terms block hub_outcomes.py puts into each lesson it sends
  terms  every package key, and every claim title found in a lesson (a "Title:" line or the terms block)
live_guard.py reads it in both modes. A night with no pull keeps the old file and the guard says it is stale.
The pull also rebuilds the private live-learning files (live_learning.py restore), so the copy check has them.

`prep <run dir>` (practice and live hunts alike) rewrites lessons.md from the pulled lessons plus what this machine
still holds privately, and writes into the run ONLY ai-tasks/review/private-lessons.json: where to read them, how many
there are and the sha256 of the file. The text itself never enters a run folder: a practice run folder is sealed and
pushed. Each reviewer opens the private path named there at run time.
Fails soft: if the hub is unreachable or refuses, nothing is changed, one line says so, exit 0. Never prints a lesson."""
import hashlib, json, re, sys
from pathlib import Path
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import hubhttp
import provenance as PV

PRIVATE = C.AP / "private-outcomes"
WORDS = {"paid": "Paid", "duplicate": "Duplicate", "rejected": "Rejected", "not_sending": "Not sent"}
POINTER = "ai-tasks/review/private-lessons.json"
READ_FROM = "hunt-engine/autopilot/private-outcomes/lessons.md"
TERMS_HEAD = "---- live terms (private: names the guard must keep out of the repository) ----"
TERMS_TAIL = "---- end of live terms ----"
TERMS_RE = re.compile(re.escape(TERMS_HEAD) + r"\n(.*?)\n" + re.escape(TERMS_TAIL), re.S)
TITLE_RE = re.compile(r"^Title: (.+)$", re.M)


def render(items, held=()):
    out = ["# Private lessons from submitted reports (git-ignored; never commit, push or post this file)", "",
           "Origin: live. Read alongside hunt-library/lessons.jsonl. One entry per closed submission, oldest first.",
           "Never quote or restate any of this in a claim, a note, a lesson, a rule proposal or any file of a run.", ""]
    for i in items:
        money = f", paid ${i['paid_usd']:,.0f}" if i.get("paid_usd") else ""
        out += [f"## {WORDS.get(i.get('outcome'), i.get('outcome'))} · {i.get('platform')} · {i.get('bug_class')}{money}",
                f"Reason given: {i.get('reason') or 'none'}", "", TERMS_RE.sub("", str(i.get("lesson_text") or "")).strip(), ""]   # no names block for readers
    if held:
        out += ["## Held on this machine, not yet in the hub's lessons", ""]
        out += [f"- ({i.get('kind')}) " + " ".join(str(i.get("text") or "").split()) for i in held] + [""]
    return "\n".join(out)


def terms_block(programme, title):
    """the few names of a closed package, as a block inside its lesson text (the hub's lessons route returns no
    programme name; this is how the name comes back to a fresh container). None if there is nothing to say."""
    one = lambda s: " ".join(str(s or "").split())[:200]
    rows = [f"{k}: {one(v)}" for k, v in (("programme", programme), ("title", title)) if one(v)]
    return "\n".join([TERMS_HEAD] + rows + [TERMS_TAIL]) if rows else None


def spaced(s): return " ".join(re.sub(r"[-_.]+", " ", s).split())


def terms_of(items):
    """(names, terms) for the term file, from the hub's lesson items"""
    names, terms = [], []
    for i in items:
        if not isinstance(i, dict): continue
        key = str(i.get("package_key") or "").strip().lower()
        if key:
            terms.append(key)
            slug = key.rsplit(".", 1)[0] if "." in key else key
            names += [slug, spaced(slug)]
        text = str(i.get("lesson_text") or "")
        terms += [" ".join(t.split()) for t in TITLE_RE.findall(text)]
        for m in TERMS_RE.finditer(text):
            for l in m.group(1).split("\n"):
                k, _, v = l.partition(": ")
                if k == "programme" and v.strip(): names.append(v.strip())
                if k == "title" and v.strip(): terms.append(v.strip())
    clean = lambda xs: sorted({x.lower() for x in xs if x and x.lower() not in ("none", "null")})
    return clean(names), clean(terms)


def write_terms(items, private=None, now=None):
    names, terms = terms_of(items)
    C.write_json((private or PRIVATE) / PV.TERM_FILE, {
        "_private": "git-ignored; never commit, push or post. Written by hub_lessons.py from the hub's lessons; read by live_guard.py in both modes.",
        "origin": PV.LIVE, "pulled_at": now or C.now_utc(), "lessons": len(items), "names": names, "terms": terms})
    return len(names), len(terms)


def store_beside(private):
    """the live-learning store that goes with a private-outcomes folder: the engine's own for the engine's own folder,
    otherwise a folder inside the one given (never a path the caller did not name)"""
    import live_learning as LL
    return LL.STORE if Path(private) == PRIVATE else Path(private) / "live-learning"


def pull(private=None, store=None):
    """(ok, items or reason); on success writes lessons.json, lessons.md and the term file, every item marked live"""
    private = private or PRIVATE
    ok, data = hubhttp.call("GET", "/v1/council/participant/lessons")
    if not ok:
        return False, data
    items = [PV.stamp_live(i) for i in (data.get("items") or []) if isinstance(i, dict)]
    now = C.now_utc()
    C.write_json(private / "lessons.json", {"origin": PV.LIVE, "pulled_at": now, "items": items})
    (private / "lessons.md").write_text(render(items) + "\n")
    write_terms(items, private, now)
    try:
        import live_learning as LL
        LL.restore(private / "lessons.json", store or store_beside(private))
    except (OSError, ValueError, TypeError):
        pass   # the lessons are pulled either way; `live_learning.py restore` can be run again
    return True, items


def held_only(items, store=None):
    """live learning this machine holds that is not inside any pulled lesson yet"""
    import live_learning as LL
    d = store or LL.STORE
    inhub = []
    for i in items:
        for its in LL.parse(str(i.get("lesson_text") or "")).values(): inhub += its
    out = []
    for p in sorted(d.glob("live-*.json")) if d.is_dir() else []:
        out += [i for i in LL.items(p.stem, d) if not any(LL.same_item(i, o) for o in inhub)]
    return out


def prep(run, private=None, store=None):
    """(count, sha256 or None): rewrite the private reviewer file and leave in the run only a pointer to it"""
    private = private or PRIVATE
    try: d = C.load_json(private / "lessons.json", {}) or {}
    except ValueError: d = {}
    items = [i for i in (d.get("items") or []) if isinstance(i, dict)]
    held = held_only(items, store or store_beside(private))
    n = len(items) + len(held); sha = None
    if n:
        private.mkdir(parents=True, exist_ok=True)
        text = render(items, held) + "\n"; (private / "lessons.md").write_text(text)
        sha = hashlib.sha256(text.encode()).hexdigest()
    C.write_json(Path(run) / POINTER, {
        "_rule": "Private lessons from real-bounty runs are read from the private path at run time. Their text is never copied into "
                 "this run folder, a prompt, a claim, a note or any committed file; only this count and fingerprint are recorded.",
        "origin": PV.LIVE, "read_from": READ_FROM if n else None, "count": n, "sha256": sha,
        "pulled_at": d.get("pulled_at")})
    return n, sha


def main(argv):
    if argv and argv[0] in ("-h", "--help"): print(__doc__); return 0
    if argv and argv[0] == "prep":
        if len(argv) != 2 or not Path(argv[1]).is_dir(): print("REFUSED: prep <run dir>"); return 2
        try: n, _ = prep(argv[1])
        except (OSError, ValueError, TypeError) as e:
            print(f"private lessons not handed to the run: {type(e).__name__}"); return 0
        print(f"private lessons for the reviewers: {n} (read from {READ_FROM}; the run folder holds only the count and a fingerprint)")
        return 0
    try:
        ok, r = pull()
    except (OSError, ValueError, TypeError) as e:
        print(f"lessons not pulled: {type(e).__name__}; nothing changed (the live term list is not refreshed)"); return 0
    if not ok:
        print(("lessons not pulled: the hub has no lessons route yet (404); nothing changed" if r.startswith("HTTP 404") else f"lessons not pulled: {r}; nothing changed")
              + " (the live term list is not refreshed)")
        return 0
    print(f"lessons pulled: {len(r)} into hunt-engine/autopilot/private-outcomes/lessons.md (git-ignored; read it, never commit it); live term list refreshed")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
