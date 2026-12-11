"""Payment never decides validity (JUDGING-PRINCIPLES.md P1; TSK, 12 Dec 2026). Read-only except its own output.

  python3 hunt-engine/tools/payment_validity_check.py <run> [<run> ...] [--no-write] [--reader 1|2]

P1: "Payment eligibility must never determine vulnerability validity. When payment is uncertain, retain the finding and
flag the payment question for human review."

This check finds every place in a run where a payment question took a finding out:
  PV-DROP     a reviewer drop (dropped*.json, seen*.json, drop-ledger.json under <run>/hunt*) whose reason is payment:
              a date, cutoff, submission window, walkthrough disclosure, eligibility, award, a tool or bot found it
  PV-RULING   a gate judge's not-VALID verdict, or a `drop-stands`, under <run>/verdicts whose ground or reason is payment
  PV-KNOWN    a `known` decision (known-issue-decisions.json, or a judge's c3) whose quoted entry states a time or payment
              CONDITION: walkthrough, cutoff, submissions before/after, disclosed during the contest, live-code rule,
              first-reporter rule. Such an item is payment_uncertain, never known (RC-20261212-known-issue-decision-v2/v3).
              Reader v2 (default) also reopens any CONDITION SENTENCE: scope or payment words with a time, order or
              condition word. A backstop for wording of those shapes, not a guarantee: the judges' K3 is the rule
Every hit is written to <run>/payment-validity-reopen.json with a payment_review_note for TSK. The orchestrator sends
each back to both gate judges with one instruction: decide validity only. Exit 1 on any hit.

A plain known-issue entry with no condition ("anything in this section is ineligible for awards", then the issue) is
NOT a hit: payment is then certain (not payable) and the decision rules handle it. Only a CONDITION makes payment
uncertain. The term lists are deliberately wide: a false hit costs one extra judge look, a miss costs a real bug.
"""
import glob, json, os, re, sys

# conditions that make payment depend on time, order or circumstance (searched in a known-issue entry's full quote)
CONDITION = re.compile(
    r"walk-?through|cut-?off|submission (window|deadline|period)|(contest|submission|reporting|audit) window|"
    r"(submitted|reported|received|filed) (in|during|within) the (final|last|first)|(final|last|first) \d+ (hours?|days?)|"  # added after T2 missed (12 Dec 2026)
    r"submi\w*\s+(that were\s+)?(created|made|filed|received|sent|reported)?\s*(prior to|before|after|until|by)\b|"
    r"(prior to|before|after) the (dissemination|disclosure|publication|release|announcement)|"
    r"disclosed during|erroneously disclosed|(added|updated)( to [^.\n]{0,30})? (on|during|after) (day \d|\d|the (start|walkthrough|contest|code))|"
    r"(as of|from) day \d|live[- ]code|deploy(ed|ment) (date|before|after)|"
    r"first (valid )?(report|submission)|reported first|earliest submission|"
    r"(will be|are|is|remain|remains) (considered )?(in-?scope|eligible|valid for (an )?award)\s+(if|when|for|provided|unless)|"
    r"(eligible|in-?scope) (only )?(if|when|provided|unless)", re.I)
# payment reasons in a drop or ruling (eligibility or award language, tools and bots, lateness)
PAYMENT = re.compile(
    CONDITION.pattern + r"|eligib|for awards?\b|payout|be paid|not (be )?paid|bot race|"
    r"(found|reported|flagged|caught|listed) by (the )?(V12|a bot|the bot|an automated|automated)|V12 (already|found|reported|flagged)|"
    r"automated (tool|finding|report)s? (already|found|reported)|already (reported|submitted) by|"
    r"(made|found|submitted|reported) (long )?after the (contest|walkthrough|deadline|cutoff)|too late", re.I)
KNOWN = re.compile(r"known[- ]issue|publicly (known|disclosed)|\bdisclosed\b|acknowledged|already (known|audited)|"
                   r"(previous|prior|earlier) audit|known (bug|limitation|risk)", re.I)
QUOTE = re.compile(r"[\'\"\u2018\u201c`]([^\'\"\u2019\u201d]{25,}?)[\'\"\u2019\u201d]")
HEADING = re.compile(r"^(#{1,6})\s")
TECHNICAL = re.compile(r"behaviour-not-real|not-reachable|trusted-role|intended-design|duplicate|severity|did[- ]not[- ]replay|"
                       r"out-of-scope|no-oddity|not found|sound\b|behaved correctly|no (gain|loss|lock)|reverts?\b|not tested", re.I)


def _norm(t):
    return re.sub(r"[\s`*_]+", " ", t or "").strip().lower()


def entry_for(readme, text):
    """The whole README entry a quoted fragment comes from: its heading, every line under it up to the next heading of
    the same or higher level, and the intro lines of the enclosing section (the section's own conditions count too).
    A judge who quotes a fragment cannot hide the entry's exception from this check."""
    if not readme or not text: return ""
    lines = readme.splitlines()
    frags = [_norm(m.group(1)) for m in QUOTE.finditer(text)] or [_norm(text)]
    for frag in sorted(frags, key=len, reverse=True):
        frag = frag[:120]
        if len(frag) < 25: continue
        hit = [i for i in range(len(lines)) if frag[:60] in _norm(" ".join(lines[i:i + 4]))]
        if not hit: continue
        i = hit[0]
        while i + 1 < len(lines) and frag[:60] in _norm(" ".join(lines[i + 1:i + 5])): i += 1   # the line it starts on
        start = next((j for j in range(i, -1, -1) if HEADING.match(lines[j])), 0)
        lvl = len(HEADING.match(lines[start]).group(1)) if HEADING.match(lines[start]) else 7
        end = next((j for j in range(i + 1, len(lines)) if HEADING.match(lines[j])), len(lines))
        body = lines[start:end]
        if lines[i].lstrip().startswith(("- ", "* ")):
            b0 = i; b1 = next((j for j in range(i + 1, end) if lines[j].lstrip().startswith(("- ", "* ")) or not lines[j].strip()), end)
            pre = [ln for ln in lines[start:b0] if not ln.lstrip().startswith(("- ", "* "))]
            body = pre + lines[b0:b1]
        parent = next((j for j in range(start - 1, -1, -1) if HEADING.match(lines[j]) and len(HEADING.match(lines[j]).group(1)) < lvl), None)
        intro = []
        if parent is not None:
            for ln2 in lines[parent:start]:
                if ln2.lstrip().startswith(("- ", "* ", "|")) or (intro and HEADING.match(ln2)): break
                intro.append(ln2)
        return "\n".join(intro + body)
    return entry_by_overlap(readme, text)


WORD = re.compile(r"[a-z][a-z0-9_]{3,}")


def entry_by_overlap(readme, text, floor=0.5):
    """Fallback for a paraphrase with no exact quote (a reviewer's notes line): the README block under one heading that
    shares the most words with it, if at least `floor` of the paraphrase's words are in that block."""
    quoted = " ".join(m.group(1) for m in QUOTE.finditer(text))
    stems = lambda t: {w[:5] for w in WORD.findall(_norm(t))}
    words = stems(quoted or text)
    if len(words) < 4: return ""
    lines = readme.splitlines()
    heads = [i for i, ln in enumerate(lines) if HEADING.match(ln)] + [len(lines)]
    best, block = 0.0, ""
    for a, b in zip(heads, heads[1:]):
        blk = "\n".join(lines[a:b]); score = len(words & stems(blk)) / len(words)
        if score > best: best, block = score, blk
    return block if best >= floor else ""


def _readme(run):
    for name in ("contest-README.md", "README.md", "contest/README.md"):
        p = os.path.join(run, name)
        if os.path.exists(p): return open(p, errors="replace").read()
    return ""

REASON_KEYS = ("reason", "reason_code", "outcome", "tier", "why", "allowed_drop", "evidence")


def _load(p):
    try: return json.load(open(p))
    except (OSError, ValueError): return None


def _items(d):
    if isinstance(d, list): return d
    if isinstance(d, dict):
        for k in ("items", "seen", "dropped", "drops", "rows", "claims", "decisions"):
            if isinstance(d.get(k), list): return d[k]
    return []


# Condition reader v2 (12 Dec 2026, candidate v5.2): a CONDITION SENTENCE names scope or payment together with a time,
# order or condition word. Written before the Sentinel's held-apart phrasings were opened; never tuned on them.
# Reader v1 (the phrase list above) is kept for the frozen evidence of 12 Dec (`--reader 1`); v2 = v1 OR the structure.
# payment-to-finder words pair with any condition word; scope words pair only with time words (an "if" or a "from" next
# to "in scope" is usually a technical condition, judged as K3 `no`, not a payment question). "pay", "payment" and
# "rewards" are left out: in DeFi text they are usually the protocol's own money flows.
PAY = re.compile(r"\bsubmi\w*|\b(in)?eligib\w*|\bawards?\b|\brewarded\b|\bbount(y|ies)\b|"
                 r"\b(valid|invalid) (finding|submission|report|issue)s?\b", re.I)
SCOPE = re.compile(r"\bin[- ]scope\b|\bout[- ]of[- ]scope\b", re.I)
DATEISH = (r"\b(19|20)\d{2}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d|\b\d{1,2}(st|nd|rd|th)? "
           r"(of )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\bday \d|\b\d+ (hours?|days?|weeks?|months?)\b")
WHEN = re.compile(r"\b(before|after|until|since|prior|following|during|within)\b|\bfrom (day|the (start|end|date))\b|" + DATEISH, re.I)
WHEN_IF = re.compile(r"\b(only|if|unless|provided|first|last|final)\b|" + WHEN.pattern, re.I)
SENT = re.compile(r"(?<=[.!?])\s+|\n\s*\n|\n(?=\s*[-*] )")
READER = 2


def condition_sentences(text):
    out = []
    for sent in SENT.split(text or ""):
        t = " ".join(sent.split())
        if t and ((PAY.search(t) and WHEN_IF.search(t)) or (SCOPE.search(t) and WHEN.search(t))): out.append(t[:240])
    return out


def conditions(text, reader=None):
    """the time or payment conditions stated in a known-issue entry (empty: none)"""
    hits = {m.group(0).strip() for m in CONDITION.finditer(text or "")}
    if (reader or READER) >= 2: hits |= set(condition_sentences(text))
    return sorted(hits)


def payment_only(reason):
    """True if a drop or ruling reason is a payment reason and names no technical ground"""
    return bool(reason and PAYMENT.search(reason)) and not TECHNICAL.search(reason)


def _dropped(item, path):
    if os.path.basename(path).startswith("dropped"): return True
    if item.get("carried") is True: return False
    oc = " ".join(str(item.get(k) or "") for k in ("outcome", "reason_code", "tier", "allowed_drop", "kind"))
    return bool(re.search(r"drop|known", oc, re.I))


def _note(kind, why):
    return (f"{kind}: payment may have decided this item ({why[:160]}). Judge validity only; the payment question "
            "goes to TSK for review (JUDGING-PRINCIPLES.md P1).")


def scan(run):
    hits, done = [], set()
    readme = _readme(run)
    def known_cond(*texts):
        t = " ".join(str(x or "") for x in texts)
        if not KNOWN.search(t): return []
        return conditions(t + "\n" + entry_for(readme, t))
    def add(kind, iid, src, why, extra=None):
        key = (kind, iid, src)
        if key in done: return
        done.add(key)
        hits.append({"kind": kind, "id": iid, "source": src, "reason": why[:600], "payment_review_note": _note(kind, why),
                     **(extra or {})})
    for folder in sorted(glob.glob(os.path.join(run, "hunt*"))) or [run]:
        for p in sorted(glob.glob(os.path.join(folder, "dropped*.json")) + glob.glob(os.path.join(folder, "seen*.json")) +
                        glob.glob(os.path.join(folder, "drop-ledger.json"))):
            for it in _items(_load(p)):
                if not isinstance(it, dict) or not _dropped(it, p): continue
                why = " ".join(str(it.get(k) or "") for k in REASON_KEYS).strip()
                cond = known_cond(why)
                if cond:
                    add("PV-KNOWN", it.get("id") or it.get("item"), os.path.relpath(p, run),
                        f"dropped as known; the full README entry states a condition: {'; '.join(cond)}", {"conditions": cond})
                elif payment_only(why):
                    add("PV-DROP", it.get("id") or it.get("item"), os.path.relpath(p, run), why)
        for p in glob.glob(os.path.join(folder, "known-issue-decisions.json")):
            for d in _items(_load(p)):
                if not isinstance(d, dict) or str(d.get("decision", "")).lower() != "known": continue
                cond = conditions(str(d.get("quote_full") or "") + "\n" + entry_for(readme, str(d.get("quote_full") or d.get("quote") or "")))
                if cond: add("PV-KNOWN", d.get("item_id") or d.get("id"), os.path.relpath(p, run),
                             f"known-issue entry states a condition: {'; '.join(cond)}", {"conditions": cond})
        for p in sorted(glob.glob(os.path.join(folder, "notes*.md"))):
            for n, line in enumerate(open(p, errors="replace"), 1):
                if not line.startswith("- "): continue
                cond = known_cond(line[2:])
                if cond: add("PV-KNOWN", f"{os.path.basename(p)}:{n}", os.path.relpath(p, run),
                             f"set aside as known in notes; the README entry states a condition: {'; '.join(cond)}", {"conditions": cond})
    for p in sorted(glob.glob(os.path.join(run, "verdicts", "*.json"))):
        d = _load(p)
        if not isinstance(d, dict): continue
        for c in d.get("claims") or []:
            if not isinstance(c, dict): continue
            c5 = c.get("c5") or {}
            if str(c5.get("verdict", "")).upper() == "VALID": continue
            ground = str(c5.get("ground") or "")
            why = f"{ground} {c5.get('why') or ''}".strip()
            c3 = c.get("c3") or {}
            cond = known_cond(why, *(c3.get(k) for k in ("quote", "k1", "k3"))) if "known" in ground.lower() else []
            if ground and "known" not in ground.lower() and TECHNICAL.search(ground): continue
            if cond:
                add("PV-KNOWN", c.get("id"), os.path.relpath(p, run), f"known-issue ruling on an entry with a condition: {'; '.join(cond)}",
                    {"conditions": cond})
            elif payment_only(why):
                add("PV-RULING", c.get("id"), os.path.relpath(p, run), why)
        for r in d.get("drops") or []:
            if not isinstance(r, dict) or r.get("v4_ruling") != "drop-stands": continue
            why = str(r.get("why") or "")
            cond = known_cond(why, *(r.get(k) for k in ("observation", "k1", "k3", "quote", "quote_full")))
            if cond:
                add("PV-KNOWN", r.get("id"), os.path.relpath(p, run), f"drop-stands as known on an entry with a condition: {'; '.join(cond)}",
                    {"conditions": cond})
            elif payment_only(why):
                add("PV-RULING", r.get("id"), os.path.relpath(p, run), why)
    return hits


def main(argv):
    global READER
    write = "--no-write" not in argv
    if "--reader" in argv:
        i = argv.index("--reader"); READER = int(argv[i + 1]); argv = argv[:i] + argv[i + 2:]
    runs = [a for a in argv if not a.startswith("--")]
    total = 0
    for run in runs:
        hits = scan(run); total += len(hits)
        for h in hits: print(f"{h['kind']} {os.path.basename(os.path.normpath(run))}/{h['id']} ({h['source']}): {h['reason'][:150]}")
        if write: json.dump({"what": "items where payment may have decided validity; reopened for both gate judges, validity only "
                                     "(tools/payment_validity_check.py, JUDGING-PRINCIPLES.md P1)", "items": hits},
                            open(os.path.join(run, "payment-validity-reopen.json"), "w"), indent=1)
    print(f"SUMMARY payment_validity_reopen={total}")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
