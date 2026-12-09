"""Which mode tonight's run is in (AUTOPILOT.md step 0; MODE.json). Read-only.
  python3 hunt-engine/tools/mode_check.py [--since <commit>] [--file <MODE.json>]
Exit 0 = practice, 10 = live (TSK's dated word present), 2 = REFUSED: do not hunt tonight (pull, grade and fold still
run) and say why in the summary. Refused when: the file is missing or unreadable, the mode is not practice/live, live
without tsk_word {date, quote}, a word dated in the future or before set_on, or (with --since) MODE.json changed on
this branch since <commit>, i.e. during the run: the worker never edits it."""
import json, re, subprocess, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C


def check(m, today, changed_during_run=False):
    """(exit code, message)"""
    if not isinstance(m, dict) or not m:
        return 2, "REFUSED: MODE.json missing or unreadable"
    if changed_during_run:
        return 2, "REFUSED: MODE.json changed during this run; only TSK edits it"
    mode = m.get("mode")
    if mode == "practice":
        return 0, "mode: practice (worker picks its own target; the hub's bounty list is never a source)"
    if mode != "live":
        return 2, f"REFUSED: unknown mode {mode!r}"
    w = m.get("tsk_word")
    if not isinstance(w, dict) or not str(w.get("quote") or "").strip() or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(w.get("date") or "")):
        return 2, "REFUSED: mode is live but MODE.json carries no dated word from TSK (tsk_word.date and tsk_word.quote)"
    if w["date"] > today:
        return 2, f"REFUSED: TSK's word is dated {w['date']}, in the future"
    if m.get("set_on") and w["date"] < m["set_on"]:
        return 2, f"REFUSED: TSK's word ({w['date']}) is older than the file's set_on ({m['set_on']})"
    return 10, f"mode: live (TSK, {w['date']}: \"{w['quote'][:120]}\")"


def main(argv):
    path = argv[argv.index("--file") + 1] if "--file" in argv else C.MODE_FILE
    try:
        m = json.loads(open(path).read())
    except (OSError, ValueError):
        m = None
    changed = False
    if "--since" in argv:
        base = argv[argv.index("--since") + 1]
        r = subprocess.run(["git", "-C", str(C.ROOT), "diff", "--quiet", base, "--", str(path)])
        changed = r.returncode == 1
    code, msg = check(m, C.today(), changed)
    print(msg)
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
