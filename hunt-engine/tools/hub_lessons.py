"""Pull every private lesson from the hub at the start of a hunt (AUTOPILOT.md step 0; built 9 Dec 2026).

  python3 hunt-engine/tools/hub_lessons.py

The hub keeps one lesson per closed submission (hub_outcomes.py sends it when it acknowledges an outcome; the hub then
wipes that package's report and proof). This writes them, all of them, to the git-ignored folder
hunt-engine/autopilot/private-outcomes/: lessons.json (the hub's list as it came) and lessons.md (the same, for the
reviewers to read alongside hunt-library/lessons.jsonl). Nothing from that folder is ever committed, pushed or posted:
the repository is public and the lessons describe real programmes' bugs, some still unfixed.
Fails soft: if the hub is unreachable or refuses, nothing is changed, one line says so, exit 0. Never prints a lesson."""
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import hubhttp

PRIVATE = C.AP / "private-outcomes"
WORDS = {"paid": "Paid", "duplicate": "Duplicate", "rejected": "Rejected", "not_sending": "Not sent"}


def render(items):
    out = ["# Private lessons from submitted reports (git-ignored; never commit, push or post this file)", "",
           "Read alongside hunt-library/lessons.jsonl. One entry per closed submission, oldest first.", ""]
    for i in items:
        money = f", paid ${i['paid_usd']:,.0f}" if i.get("paid_usd") else ""
        out += [f"## {WORDS.get(i.get('outcome'), i.get('outcome'))} · {i.get('platform')} · {i.get('bug_class')}{money}",
                f"Reason given: {i.get('reason') or 'none'}", "", str(i.get("lesson_text") or "").strip(), ""]
    return "\n".join(out)


def pull(private=None):
    """(ok, items or reason); on success writes lessons.json and lessons.md"""
    private = private or PRIVATE
    ok, data = hubhttp.call("GET", "/v1/council/participant/lessons")
    if not ok:
        return False, data
    items = data.get("items") or []
    C.write_json(private / "lessons.json", {"pulled_at": C.now_utc(), "items": items})
    (private / "lessons.md").write_text(render(items) + "\n")
    return True, items


def main(argv):
    if argv and argv[0] in ("-h", "--help"): print(__doc__); return 0
    try:
        ok, r = pull()
    except (OSError, ValueError, TypeError) as e:
        print(f"lessons not pulled: {type(e).__name__}; nothing changed"); return 0
    if not ok:
        print("lessons not pulled: the hub has no lessons route yet (404); nothing changed" if r.startswith("HTTP 404") else f"lessons not pulled: {r}; nothing changed")
        return 0
    print(f"lessons pulled: {len(r)} into hunt-engine/autopilot/private-outcomes/lessons.md (git-ignored; read it, never commit it)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
