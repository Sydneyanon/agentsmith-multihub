"""Where a lesson or rule proposal came from, and the one rule built on it (AUTOPILOT.md hard rule 12; 12 Dec 2026).

THE RULE: lessons, outcome notes and rule proposals that come from a real-bounty (live) run live in the hub for good.
They are only ever read into git-ignored folders and are NEVER folded into the public library, the public lessons inbox,
the rule-proposal folders or queue, the weakness ledger or any other committed file, in either mode. The public library
learns only from public contests and public hacks.

Every lesson or proposal item carries an `origin`:
  practice   a past public contest we practised on           shadow     a sealed run of a public contest (or a hold-out)
  hack-note  a public hack (the hub's hack feed, a replay)   live       a real-bounty run or its outcome
`live` is set BY THE TOOL that brings the item in (hub_lessons.py, hub_outcomes.py, live_learning.py: `stamp_live`),
never by the caller. Every tool that writes lessons or proposals where git can see them calls `refuse_reason` first and
refuses, in BOTH modes, an item that
  - says origin live, says no origin (fail closed) or an origin this file does not know;
  - names a live run (an id `live-YYYYMMDD-xxxxxxxx`) or a private folder anywhere in it;
  - carries a term of a live run (live_guard's term scan, which also reads the hub's term file); or
  - repeats 12 or more consecutive words of a privately held lesson (`Copies`).
The gated writers: hunt-library/scripts/library_fold.py (lessons and hack notes), hunt-library/scripts/hack_notes.py
fold, tools/rule_candidate.py register and queue, tools/miss_breakdown.py add, tools/run_record.py add (practice
records), and tools/live_guard.py for whatever is staged or pushed by hand.

What this cannot see: a lesson rewritten in other words and labelled `practice`. The tools refuse the label `live`,
the names and the copied text; they cannot read meaning. Nothing printed here ever holds an item's text or a term."""
import hashlib, json, re
from pathlib import Path

ORIGINS = ("practice", "shadow", "hack-note", "live")
PUBLIC = ORIGINS[:3]
LIVE = "live"
LIVE_ID_ANY = re.compile(r"(?<![a-z0-9])live-\d{8}-[0-9a-f]{8}(?![a-z0-9])")
PRIVATE_PATH = re.compile(r"autopilot/private-(?:live|outcomes)/|(?:^|/)live-runs/|bounties/packages/")
# rule proposals written before any live run existed (MODE.json had never said live); they carry no origin field
GRANDFATHERED = frozenset({"RC-20261209-code-history", "RC-20261209-judge-reasons", "RC-20261209-no-hints", "RC-20261209-no-mocks",
                           "RC-20261209-objection-loop", "RC-20261209-repeat-rounds", "RC-20261210-tiebreak-judge",
                           "RC-20261210-certain-evidence"})
RUN = 12                       # consecutive words that count as a copy
TERM_FILE = "live-terms.json"  # in autopilot/private-outcomes/ (git-ignored), written by hub_lessons.py
WORD_EDGE = re.compile(r"^[^a-z0-9]+|[^a-z0-9]+$")


def stamp_live(item):
    """the item, marked as coming from a live run (the tool's word, whatever the item said before)"""
    return {**item, "origin": LIVE} if isinstance(item, dict) else item


def strings(x):
    """every string anywhere in a JSON value, keys included"""
    if isinstance(x, str): yield x
    elif isinstance(x, dict):
        for k, v in x.items():
            yield str(k); yield from strings(v)
    elif isinstance(x, (list, tuple)):
        for v in x: yield from strings(v)


def dicts(x):
    """every object anywhere in a JSON value"""
    if isinstance(x, dict):
        yield x
        for v in x.values(): yield from dicts(v)
    elif isinstance(x, (list, tuple)):
        for v in x: yield from dicts(v)


def origin_problem(item, grandfathered=False, need_origin=True):
    """None, or why this item may not be written where git can see it (a class, never the item's content)"""
    if not isinstance(item, dict): return "the item is not an object, so it has no origin"
    o = item.get("origin")
    if o == LIVE: return "its origin is live: it stays in the hub and the private folders"
    if o is None:
        if need_origin and not grandfathered: return "it has no origin (practice, shadow or hack-note): refused, fail closed"
    elif o not in PUBLIC: return "its origin is not one this engine knows"
    if any(d.get("origin") == LIVE for d in dicts(item)): return "a part of it has origin live: it stays in the hub and the private folders"
    for s in strings(item):
        if LIVE_ID_ANY.search(s.lower()): return "it names a live run"
        if PRIVATE_PATH.search(s): return "it names a private folder"
    return None


# ---------- the copy check: 12 consecutive words of a privately held lesson ----------
def words(text):
    out = []
    for w in str(text or "").lower().split():
        w = WORD_EDGE.sub("", w)
        if w: out.append(w)
    return out


def shingles(text, n=RUN):
    w = words(text)
    return {hashlib.sha1(" ".join(w[i:i + n]).encode()).digest()[:10] for i in range(len(w) - n + 1)}


def boilerplate():
    """fixed sentences the engine's own (public) tools put into a private lesson: not private text"""
    import hub_lessons as HL, hub_outcomes as HO, live_learning as LL
    fixed = [LL.HEAD, LL.TAIL, HL.render([])]
    fixed += [HO.plain_lesson({"outcome": o}) for o in HO.OUTCOMES]
    out = set()
    for t in fixed: out |= shingles(t)
    return out


def private_texts(he):
    """every privately held lesson text on this machine: the hub's lessons as pulled, the outcome records' lessons and
    the live-learning store (a learning block inside a lesson is unpacked, so its items match as plain text too)"""
    import live_learning as LL
    he = Path(he); out = []
    po, store = he / "autopilot/private-outcomes", he / "autopilot/private-live/lessons"
    def load(p):
        try:
            d = json.loads(p.read_text()); return d if isinstance(d, dict) else {}
        except (OSError, ValueError): return {}
    def take(text):
        text = str(text or "")
        if not text.strip(): return
        out.append(LL.strip(text))
        for its in LL.parse(text).values(): out.extend(str(i.get("text") or "") for i in its)
    if po.is_dir():
        for i in load(po / "lessons.json").get("items") or []:
            if isinstance(i, dict): take(i.get("lesson_text"))
        for p in sorted(po.glob("*.json")):
            if p.name not in ("lessons.json", TERM_FILE): take(load(p).get("lesson"))
    if store.is_dir():
        for p in sorted(store.glob("*.json")):
            for i in load(p).get("items") or []:
                if isinstance(i, dict): take(i.get("text"))
    return [t for t in out if t.strip()]


class Copies:
    """the 12-word runs of every private lesson on this machine; `hit(text)` says whether a text repeats one"""
    def __init__(self, he):
        self.set = set(); self.texts = 0
        for t in private_texts(he):
            self.set |= shingles(t); self.texts += 1
        if self.set: self.set -= boilerplate()

    def hit(self, text):
        return bool(self.set) and not self.set.isdisjoint(shingles(text))


# ---------- the hub's term file (a fresh container has no live run folder to take terms from) ----------
def term_file(he): return Path(he) / "autopilot/private-outcomes" / TERM_FILE


def read_term_file(he):
    """(names, long terms, state): state is None when the file is from today or yesterday's pull, else a few plain
    words for the guard's output line (missing / stale since <day> / unreadable)"""
    import apcommon as C
    p = term_file(he)
    if not p.exists(): return [], [], "missing (no lessons pull has reached this machine)"
    try: d = json.loads(p.read_text())
    except (OSError, ValueError): return [], [], "unreadable"
    if not isinstance(d, dict): return [], [], "unreadable"
    strs = lambda k: [x for x in (d.get(k) or []) if isinstance(x, str) and x.strip()]
    day = str(d.get("pulled_at") or "")[:10]
    ok = bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", day)) and day >= C.add_days(C.today(), -1)
    return strs("names"), strs("terms"), None if ok else f"stale (last pulled {day or 'at an unknown time'})"


def text_problem(text, he, cache=None, hub_names=True):
    """None, or the class of private text this text carries (a live run's term, or 12 words of a private lesson).
    hub_names False: the hub term file's slugs and programme names are not looked for (the public hack feed names
    protocols by design); its package keys and claim titles still are."""
    import live_guard as G
    cache = cache if cache is not None else {}
    if "terms" not in cache: cache["terms"] = G.terms(Path(he), []); cache["hub"] = G.hub_terms(he)[0]
    if "copies" not in cache: cache["copies"] = Copies(he)
    hub = cache["hub"] if hub_names else G.Terms(cache["hub"], ())
    if G.has_term(text, cache["terms"]) or G.has_term(text, hub): return "it carries a term of a live run"
    if cache["copies"].hit(text): return "it repeats the text of a private live lesson"
    return None


def refuse_reason(item, he, grandfathered=False, need_origin=True, extra_text="", cache=None, hub_names=True):
    """None, or the one plain reason a gated writer must refuse this item (origin first, then its text)"""
    why = origin_problem(item, grandfathered, need_origin)
    if why: return why
    return text_problem("\n".join(strings(item)) + "\n" + str(extra_text or ""), he, cache, hub_names)


def quarantine(path, he):
    """move a refused file out of the tracked tree into the private folder; returns the new (git-ignored) path"""
    import shutil
    path = Path(path); d = Path(he) / "autopilot/private-live/quarantine"; d.mkdir(parents=True, exist_ok=True)
    dest = d / (hashlib.sha256(path.read_bytes()).hexdigest()[:16] + path.suffix)
    shutil.move(str(path), str(dest))
    return dest
