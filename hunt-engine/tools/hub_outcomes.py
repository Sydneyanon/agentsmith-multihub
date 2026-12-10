"""What happened to the packages TSK sent: pull the hub's closed outcomes, keep them privately, learn, acknowledge
(AUTOPILOT.md step 1b, every night in both modes; built 9 Dec 2026).

  python3 hunt-engine/tools/hub_outcomes.py pull     # outcomes -> private records + the ledger; nothing acknowledged
  python3 hunt-engine/tools/hub_outcomes.py ack      # send each record's lesson; the hub then wipes report and proof
  python3 hunt-engine/tools/hub_outcomes.py          # both, with the plain lesson for any record nobody wrote one for

The hub's feed holds every closed submission (paid, duplicate, rejected, not sent) not yet acknowledged, with its full
report and proof. Each one is written to hunt-engine/autopilot/private-outcomes/<package key>.json, which is
GIT-IGNORED: nothing in that folder is ever committed, pushed or posted (the repository is public; a rejected or unsent
report can describe a bug that is still live). The record carries a `lesson` field: between `pull` and `ack` the night
writes it (what was sent, in general terms; what the platform said; what to check next time). An empty lesson gets the
plain one built here. `ack` sends {package_key, lesson_text} for every record not yet acknowledged; the hub stores the
lesson and, in the same step, deletes the report and proof text. Lessons come back at the start of every hunt through
hub_lessons.py.

The one committed output is hunt-engine/autopilot/outcome-ledger.json: counts by outcome and by bug class, money paid,
and rejection reasons folded into a short fixed list of generic words. No programme, package key, title, summary,
platform reference, report or proof text ever goes in it (tests/test_hub_outcomes.py checks).
Money in the ledger is coarse on purpose (11 Dec 2026): the file is rewritten every night and git keeps every version,
so an exact total would show each payment's amount on the night it was recorded, next to the bug class whose count
moved, and a programme that announces its payouts could be matched. The total is rounded DOWN to a whole $1,000 and is
refreshed only once a calendar month (`paid_usd_as_of_month`); the exact figures are in the hub.

Live learning (11 Dec 2026): what a live run taught (tools/live_learning.py) travels in the package's proof text. The
hub wipes that text at the acknowledgement, so `ack` appends it again, with anything written since for the same run,
as one delimited block after the lesson. If the hub's 20,000 characters cannot hold it all, the lesson comes first and
the oldest items are left out (the block says how many).

Origin and terms (12 Dec 2026; AUTOPILOT.md hard rule 12): every record written here carries origin `live`, set by this
tool (tools/provenance.py), and so does everything derived from it: no tool folds it into the public library, the
inbox, a rule proposal or the queue, on a live night or a practice night. `ack` also ends each lesson with a short
terms block (the programme's name and the claim's title): the hub's lessons route returns no programme name, and this
is how hub_lessons.py can rebuild the guard's term list in a fresh container.

Idempotent: a record already acknowledged is never sent again; the hub answers a repeat as `already` and keeps the first
lesson. The acknowledgement goes only after the private record and the ledger are written. Fails soft like
hub_results.py: unreachable or refused is one line and exit 0. Never prints a report, a proof, a lesson or the token."""
import json, re, sys
from pathlib import Path
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import hubhttp
import hub_lessons
import live_learning as LL
import provenance as PV

PRIVATE = hub_lessons.PRIVATE
LEDGER = C.AP / "outcome-ledger.json"
OUTCOMES = ("paid", "duplicate", "rejected", "not_sending")
KEY_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,119}$")
CLASS_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")
MAX_LESSON = 20000
PAID_STEP = 1000   # the committed total is rounded down to this, and moves at most once a month
BATCH = 20
# rejection and not-sending reasons, folded to generic words (first match wins); the reason text itself never leaves
REASONS = (("known issue", r"\bknown\b|acknowledg|already (?:known|reported|listed)|listed in"),
           ("out of scope", r"scope|excluded|not covered|not eligible|ineligible"),
           ("intended behaviour", r"intended|by design|design choice|expected behaviou?r|documented|as designed|works as"),
           ("trusted role", r"\badmin|owner|trusted|privileged|governance|multisig|centrali[sz]"),
           ("not shown well enough", r"proof|poc|reproduc|unclear|insufficient|not demonstrated|no evidence|invalid|not valid|false positive"),
           ("impact too low", r"impact|severity|\blow\b|informational|griefing|dust|negligible|gas"),
           ("programme closed or silent", r"closed|paused|ended|no (?:reply|response|answer)|unresponsive|timed? out"),
           ("worker found a problem", r"stale|fixed already|already fixed|patched|wrong|mistake|duplicate of ours"))


def generic_reason(text):
    t = (text or "").lower()
    for word, pat in REASONS:
        if re.search(pat, t):
            return word
    return "other"


def safe_class(k):
    k = str(k or "").lower()
    return k if CLASS_RE.match(k) else "other"


def plain_lesson(o):
    """the lesson when the night wrote none: everything the hub said, in a few lines (stays private on the hub)"""
    head = {"paid": f"Paid ${o.get('paid_usd') or 0:,.2f}", "duplicate": "Duplicate", "rejected": "Rejected",
            "not_sending": "Not sent by TSK"}.get(o.get("outcome"), str(o.get("outcome")))
    check = {"paid": "Repeat: this kind of bug, proven this way, was paid on this platform.",
             "duplicate": "Check next time: search the programme's known issues and past reports for this bug shape before writing it up.",
             "rejected": "Check next time: test the claim against the reason above before it reaches CERTAIN.",
             "not_sending": "Check next time: the reason above is why TSK kept it back; the gate should catch it first."}.get(o.get("outcome"), "")
    lines = [f"{head} ({o.get('platform')}, {o.get('bug_class')}).", f"Title: {o.get('title')}", f"Summary: {o.get('summary')}",
             f"Reason given: {o.get('reason') or 'none'}", check]
    return "\n".join(l for l in lines if l)[:MAX_LESSON]


def record_path(key, private=None):
    if not KEY_RE.match(key or ""):
        raise ValueError("bad package key from the hub")
    return (private or PRIVATE) / f"{key}.json"


def write_records(items, private=None):
    """one private record per outcome; an existing record keeps its lesson and its acknowledgement"""
    new = 0
    for o in items:
        p = record_path(o.get("package_key"), private)
        old = C.load_json(p, {}) or {}
        if not old: new += 1
        C.write_json(p, {"_private": "git-ignored; never commit, push or post", "origin": PV.LIVE, "outcome": o, "lesson": old.get("lesson"),
                         "pulled_at": old.get("pulled_at") or C.now_utc(), "acked_at": old.get("acked_at")})
    return new


def records(private=None):
    d = private or PRIVATE
    return [(p, json.loads(p.read_text())) for p in sorted(d.glob("*.json")) if p.name not in ("lessons.json", PV.TERM_FILE)] if d.exists() else []


def ledger(rows, today=None):
    """detail-free counts from [{outcome, bug_class, paid_usd, reason}]; one row per package (key used only to dedupe)"""
    seen = {}
    for r in rows:
        if r.get("outcome") in OUTCOMES and r.get("package_key"): seen[r["package_key"]] = r
    by_outcome = {k: 0 for k in OUTCOMES}; by_class = {}; reasons = {}; held = {}; paid = 0.0
    for r in seen.values():
        o = r["outcome"]; by_outcome[o] += 1
        c = by_class.setdefault(safe_class(r.get("bug_class")), {k: 0 for k in OUTCOMES}); c[o] += 1
        if o == "paid": paid += float(r.get("paid_usd") or 0)
        if o == "rejected": w = generic_reason(r.get("reason")); reasons[w] = reasons.get(w, 0) + 1
        if o == "not_sending": w = generic_reason(r.get("reason")); held[w] = held.get(w, 0) + 1
    today = today or C.today()
    return {"_rule": "Detail-free by design (TSK, 9 Dec 2026; the repository is public): counts by outcome and by bug class, money paid, "
                     "and generic reason words only. Written by tools/hub_outcomes.py, never by hand. Details stay on the hub and in "
                     "the git-ignored autopilot/private-outcomes/. paid_usd is the total rounded down to a whole $1,000 and is "
                     "refreshed once a calendar month, so a payment's exact amount and the day it was recorded cannot be read from this file's history.",
            "schema": "outcome-ledger/1", "updated_on": today, "closed": len(seen), "by_outcome": by_outcome,
            "paid_usd": int(paid // PAID_STEP) * PAID_STEP, "paid_usd_as_of_month": today[:7], "by_bug_class": dict(sorted(by_class.items())),
            "rejection_reasons": dict(sorted(reasons.items())), "not_sent_reasons": dict(sorted(held.items()))}


def ledger_rows(private=None):
    """the hub's lessons (every acknowledged outcome, pulled this night) plus tonight's records"""
    d = private or PRIVATE
    rows = [dict(i) for i in ((C.load_json(d / "lessons.json", {}) or {}).get("items") or [])]
    rows += [r["outcome"] for _, r in records(d)]
    return rows


def write_ledger(private=None, path=None, today=None):
    d = private or PRIVATE
    if not (d / "lessons.json").exists():
        return False   # without every past lesson the counts would shrink; the ledger waits for a night with a pull
    new = ledger(ledger_rows(d), today)
    try: old = C.load_json(path or LEDGER, {}) or {}
    except ValueError: old = {}
    if (isinstance(old, dict) and old.get("paid_usd_as_of_month") == new["paid_usd_as_of_month"]
            and type(old.get("paid_usd")) in (int, float) and old["paid_usd"] % PAID_STEP == 0):
        new["paid_usd"] = old["paid_usd"]   # same month: the total stays as it was first written this month
    C.write_json(path or LEDGER, new)
    return True


def pull(private=None):
    ok, data = hubhttp.call("GET", "/v1/council/participant/outcomes")
    if not ok:
        return False, data
    items = [o for o in (data.get("items") or []) if o.get("outcome") in OUTCOMES]
    return True, (len(items), write_records(items, private))


def lesson_with_learning(r, learning=None):
    """the record's lesson, then the terms block (programme and title, for the guard's term list), then the
    live-learning block of its run if there is one (the lesson is never cut for either)"""
    lesson = str(r["lesson"])[:MAX_LESSON]
    o = r.get("outcome") or {}
    t = hub_lessons.terms_block(o.get("programme"), o.get("title"))
    if t and len(lesson) + 2 + len(t) <= MAX_LESSON: lesson = lesson + "\n\n" + t
    try: b = LL.for_package(str((r.get("outcome") or {}).get("proof_text") or ""), learning, MAX_LESSON - len(lesson) - 2)
    except (OSError, ValueError, TypeError): b = None
    return lesson + "\n\n" + b if b else lesson


def ack(private=None, learning=None):
    """(sent, already, reason or None); marks each record only after the hub answered"""
    sent = already = 0
    todo = [(p, r) for p, r in records(private) if not r.get("acked_at")]
    for i in range(0, len(todo), BATCH):
        part = todo[i:i + BATCH]
        for p, r in part:
            if not str(r.get("lesson") or "").strip():
                r["lesson"] = plain_lesson(r["outcome"]); C.write_json(p, r)
        body = {"items": [{"package_key": r["outcome"]["package_key"], "lesson_text": lesson_with_learning(r, learning)} for _, r in part]}
        ok, data = hubhttp.call("POST", "/v1/council/participant/outcomes/ack", body)
        if not ok:
            return sent, already, data
        got = set(data.get("acknowledged") or []); old = set(data.get("already") or [])
        for p, r in part:
            k = r["outcome"]["package_key"]
            if k in got or k in old:
                r["acked_at"] = C.now_utc(); C.write_json(p, r)
        sent += len(got); already += len(old)
    return sent, already, None


def main(argv):
    if argv and argv[0] in ("-h", "--help"): print(__doc__); return 0
    cmd = argv[0] if argv else "run"
    if cmd not in ("pull", "ack", "run"): print(__doc__); return 0
    try:
        if cmd in ("pull", "run"):
            okl, rl = hub_lessons.pull()
            if not okl: print(f"lessons not pulled ({rl}); the ledger keeps its old counts")
            ok, r = pull()
            if not ok:
                print("outcomes not pulled: the hub has no outcomes feed yet (404)" if r.startswith("HTTP 404") else f"outcomes not pulled: {r}")
                return 0
            wrote = write_ledger()
            print(f"outcomes pulled: {r[0]} closed ({r[1]} new) into autopilot/private-outcomes/ (git-ignored); ledger {'rewritten' if wrote else 'kept'}")
        if cmd in ("ack", "run"):
            sent, already, why = ack()
            print(f"outcomes acknowledged: {sent} (already: {already})" + (f"; stopped: {why}" if why else ""))
    except (OSError, ValueError, KeyError, TypeError) as e:
        print(f"outcomes stopped: {type(e).__name__}; nothing acknowledged after this point")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
