"""The private home of what a LIVE run teaches (AUTOPILOT.md live step L7; built 11 Dec 2026).

TSK, 10 Dec 2026: on live nights, lessons and rule proposals that come from a live run go to the hub only (private),
never the repository. The repository is public and the live guard matches names, not meaning: a lesson that describes
a live bug in other words would pass its term scan. So in live mode the guard refuses every free-text path
(live_guard.py, "the live allow-list"), and what the run learned is written here instead:

  python3 hunt-engine/tools/live_learning.py add <run id> --kind lesson|rule-proposal --file <text file> [--package <package key>]
  python3 hunt-engine/tools/live_learning.py add --package <package key> --kind ... --file <text file>
          (no run id: the run is read from that package's pulled outcome in autopilot/private-outcomes/)
  python3 hunt-engine/tools/live_learning.py count [<run id>] [--since YYYY-MM-DD]   prints "L,P": lessons, rule proposals
          (the numbers for `live_guard.py daily --held L,P`; nothing else about them is ever public)
  python3 hunt-engine/tools/live_learning.py restore        after hub_lessons.py: rebuild the files from the hub's lessons

The file is hunt-engine/autopilot/private-live/lessons/<run id>.json: git-ignored (autopilot/private-live/) and refused
by the live guard in both modes even when force-added. It works in both modes: an outcome of a live run can come back
on a later practice night, and what it teaches is just as private then.

HOW IT REACHES THE HUB (no hub change; the worker's container does not last):
  1. hub_submissions.py appends the run's learning to each package's proof text as one delimited block, after the seal
     block. The hub keeps the proof text private with the package.
  2. When the package is closed (paid, duplicate, rejected, not sent), hub_outcomes.py ack sends the night's lesson for
     it and appends the block again: the items that travelled in the proof text (the hub wipes the proof at that
     moment) together with any written since, here, for that run. The hub keeps the lesson text for good.
  3. hub_lessons.py brings every lesson back at the start of each night; `restore` rebuilds the files from the blocks.
What has NO way to the hub without a hub change: learning from a live run that posted no package (nothing CERTAIN), and
learning written after a package was posted but before it is closed, once TSK has marked it sent (the hub then refuses
a re-post). Both stay in this folder only and are lost with the container. The summary line counts them all the same.

A rule proposal held here is NOT registered, queued or tested: `rule_candidate.py` never sees it. TSK reads it in the
hub and decides. Never prints an item's text.

ORIGIN (12 Dec 2026; AUTOPILOT.md hard rule 12, tools/provenance.py): every item this tool writes, reads back or
rebuilds from the hub carries origin `live`, set here and never by the caller. The folding tools, rule_candidate.py and
every other writer of committed text refuse a live item in both modes, so nothing held here can be folded into the
public library, the inbox, a rule proposal or the queue."""
import json, re, sys
from pathlib import Path
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import provenance as PV

STORE = C.AP / "private-live" / "lessons"
OUTCOMES = C.AP / "private-outcomes"
SCHEMA = "live-learning/1"
KINDS = ("lesson", "rule-proposal")
LIVE_ID_RE = re.compile(r"^live-\d{8}-[0-9a-f]{8}$")
KEY_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,119}$")
HEAD = "---- live learning (private: lessons and rule proposals from this live run; hub only, never the repository) ----"
TAIL = "---- end of live learning ----"
BLOCK_RE = re.compile(re.escape(HEAD) + r"\n(.*?)\n" + re.escape(TAIL), re.S)
MAX_ITEM = 8000


def path_for(run_id, store=None):
    if not LIVE_ID_RE.match(str(run_id or "")): raise ValueError("the run id must be a live run's opaque id (live-YYYYMMDD-xxxxxxxx)")
    return (store or STORE) / f"{run_id}.json"


def items(run_id, store=None):
    try: d = C.load_json(path_for(run_id, store), {}) or {}
    except ValueError: return []
    return [PV.stamp_live(i) for i in (d.get("items") or []) if isinstance(i, dict) and i.get("kind") in KINDS and str(i.get("text") or "").strip()] if isinstance(d, dict) else []


def same_item(a, b): return (a.get("kind"), a.get("package_key"), a.get("text")) == (b.get("kind"), b.get("package_key"), b.get("text"))


def merge(a, b):
    out = list(a)
    for i in b:
        if not any(same_item(i, o) for o in out): out.append(i)
    return out


def write(run_id, its, store=None):
    C.write_json(path_for(run_id, store), {"_private": "git-ignored; never commit, push or post outside the hub", "schema": SCHEMA,
                                           "origin": PV.LIVE, "run_id": run_id, "items": [PV.stamp_live(i) for i in its]})


def add(run_id, kind, text, package_key=None, store=None, now=None):
    """(exit code, one line that never holds the text)"""
    if kind not in KINDS: return 2, f"REFUSED: kind is one of {', '.join(KINDS)}"
    text = str(text or "").strip()
    if not text: return 2, "REFUSED: the text is empty"
    if len(text) > MAX_ITEM: return 2, f"REFUSED: one item is at most {MAX_ITEM} characters"
    if package_key is not None and not KEY_RE.match(package_key): return 2, "REFUSED: bad package key"
    try: p = path_for(run_id, store)
    except ValueError as e: return 2, f"REFUSED: {e}"
    its = merge(items(run_id, store), [{"kind": kind, "package_key": package_key, "written_at": now or C.now_utc(), "text": text}])
    write(run_id, its, store)
    return 0, f"held privately: {kind} {len(its)} of run {run_id} ({p.parent.name}/ is git-ignored; it goes to the hub with the run's packages)"


def count(run_id=None, since=None, store=None):
    """(lessons, rule proposals) held, for one run or all; since: written on or after that day"""
    d = store or STORE
    runs = [run_id] if run_id else sorted(p.stem for p in d.glob("live-*.json")) if d.is_dir() else []
    n = {k: 0 for k in KINDS}
    for r in runs:
        for i in items(r, store):
            if since and str(i.get("written_at") or "")[:10] < since: continue
            n[i["kind"]] += 1
    return n["lesson"], n["rule-proposal"]


# ---------- the block that travels (proof text at posting, lesson text at acknowledgement) ----------
def block(run_id, its, room=None):
    """the items as one delimited text block (one JSON line each), or None if there are none or no room; oldest are
    left out first when `room` (characters) is too small, and the block says how many"""
    its = [i for i in its if i.get("kind") in KINDS and str(i.get("text") or "").strip()]
    if not its or not LIVE_ID_RE.match(str(run_id or "")): return None
    rows = [json.dumps({k: i.get(k) for k in ("kind", "package_key", "written_at", "text")}, ensure_ascii=False) for i in its]
    def make(rs, left):
        head = [HEAD, f"run_id: {run_id}", f"items: {len(rs)}"] + ([f"left_out: {left} (no room; they are in the worker's private folder only)"] if left else [])
        return "\n".join(head + rs + [TAIL])
    left = 0
    while rows and room is not None and len(make(rows, left)) > room: rows.pop(0); left += 1
    return make(rows, left) if rows else None


def parse(text):
    """every learning block in a text -> {run id: [items]}; a damaged line is skipped, never an error"""
    out = {}
    for m in BLOCK_RE.finditer(text or ""):
        lines = m.group(1).split("\n")
        rid = lines[0][len("run_id: "):].strip() if lines and lines[0].startswith("run_id: ") else None
        if not rid or not LIVE_ID_RE.match(rid): continue
        got = []
        for l in lines[1:]:
            if not l.startswith("{"): continue
            try: i = json.loads(l)
            except ValueError: continue
            if isinstance(i, dict) and i.get("kind") in KINDS and str(i.get("text") or "").strip():
                got.append(PV.stamp_live({k: i.get(k) for k in ("kind", "package_key", "written_at", "text")}))
        out[rid] = merge(out.get(rid, []), got)
    return out


def strip(text):
    """the text without its learning blocks"""
    return BLOCK_RE.sub("", text or "").rstrip("\n")


def run_of(text):
    """the live run a proof text belongs to: from its learning block, else from its seal block"""
    for rid in parse(text): return rid
    m = re.search(r"^run_id: (live-\d{8}-[0-9a-f]{8})$", text or "", re.M)
    return m.group(1) if m else None


def for_package(proof_text, store=None, room=None):
    """the block to send with a closed package's lesson: what travelled in its proof text plus what is held here for
    the same run(s). None if there is nothing."""
    carried = parse(proof_text)
    runs = list(carried) or ([run_of(proof_text)] if run_of(proof_text) else [])
    blocks = []
    for rid in runs:
        b = block(rid, merge(carried.get(rid, []), items(rid, store)), room)
        if b: blocks.append(b)
    return "\n\n".join(blocks) if blocks else None


def restore(lessons_json=None, store=None):
    """rebuild the private files from the hub's lessons (hub_lessons.py wrote them); returns (runs, items)"""
    d = C.load_json(lessons_json or OUTCOMES / "lessons.json", {}) or {}
    found = {}
    for i in d.get("items") or []:
        for rid, its in parse(str((i or {}).get("lesson_text") or "")).items(): found[rid] = merge(found.get(rid, []), its)
    n = 0
    for rid, its in found.items():
        allof = merge(its, items(rid, store)); write(rid, allof, store); n += len(allof)
    return len(found), n


def main(argv):
    def val(flag): return argv[argv.index(flag) + 1] if flag in argv and argv.index(flag) + 1 < len(argv) else None
    cmd = argv[0] if argv else ""
    try:
        if cmd == "add":
            run_id = argv[1] if len(argv) > 1 and not argv[1].startswith("--") else None
            pk = val("--package")
            if not run_id and pk and KEY_RE.match(pk):
                rec = C.load_json(OUTCOMES / f"{pk}.json", {}) or {}
                run_id = run_of(str((rec.get("outcome") or {}).get("proof_text") or ""))
                if not run_id: print("REFUSED: that package's pulled outcome names no live run; pass the run id"); return 2
            f = val("--file")
            if not f: print("REFUSED: --file <text file> (the text is never passed on the command line)"); return 2
            code, line = add(run_id, val("--kind"), Path(f).read_text(errors="replace"), pk)
        elif cmd == "count":
            run_id = argv[1] if len(argv) > 1 and not argv[1].startswith("--") else None
            code, line = 0, "%d,%d" % count(run_id, val("--since"))
        elif cmd == "restore":
            code, line = 0, "live learning restored from the hub's lessons: %d runs, %d items (private folder)" % restore()
        else:
            print(__doc__); return 2
    except (OSError, ValueError, TypeError) as e:
        code, line = 2, f"REFUSED: live learning: {type(e).__name__}"
    print(line)
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
