"""Pull what the hunting loop needs from the hub: TSK's hunt ticks and Grok's hack notes.
  python3 hunt-engine/tools/hub_pull.py [--days 90]
Writes hunt-engine/bounties/selected.json (exactly what TSK ticked in the hub; the loop hunts nothing else),
hunt-engine/bounties/hub-bounty-list.json (every bounty name, key and link on the hub's whole live list, plus anything
ticked now or ever: the practice-mode guard stops on any of them; AUTOPILOT.md step 3) and appends hack notes
not yet in hunt-library/inbox/x-hacks.jsonl (same link and protocol = same note). Read-only on the hub.
Needs HUB_URL (or COUNCIL_API_URL) and COUNCIL_TOKEN (the claude participant token) in the environment; the token is never printed.
If the hub refuses or is unreachable nothing is changed: an old selected.json is NOT a licence to hunt, so the file
carries the time it was pulled and the loop must not act on one older than a day."""
import sys, os, json, re, datetime as D, urllib.request, urllib.error
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
SELECTED, INBOX = ROOT / "hunt-engine/bounties/selected.json", ROOT / "hunt-library/inbox/x-hacks.jsonl"
BOUNTY_LIST = ROOT / "hunt-engine/bounties/hub-bounty-list.json"

def key(u): return re.sub(r"[?#].*$", "", (u or "").lower().rstrip("/"))

def to_note(h):
    """hub hack note -> the inbox shape hack_notes.py reads"""
    return {"links": [h["primary_url"], *(h.get("other_urls") or [])], "date": h.get("hack_date") or "", "protocol": h.get("protocol") or "",
            "loss_usd": h.get("amount_lost_usd"), "loss_text": h.get("amount_lost_text") or "", "what_went_wrong": h.get("what_went_wrong") or "",
            "guessed_type": h.get("bug_type") or "", "code_kind": h.get("code_kinds") or [], "vulnerable_ref": h.get("vulnerable_code_url") or "",
            "exploit_tx": h.get("exploit_tx_url") or "", "from": "hub", "hub_id": h.get("id"), "origin": "hack-note"}   # a public hack (provenance.py)

def to_selected(items, now):
    return {"source": "hub hunt ticks (TSK)", "pulled_at": now, "items": [
        {"project": i.get("project"), "key": i.get("key"), "program_id": i.get("program_id"), "official_url": i.get("official_url"), "ticked_at": i.get("decided_at"), "note": i.get("note"),
         "trust": i.get("trust_now"), "bond_required": bool(i.get("bond_required")), "bond_acknowledged": bool(i.get("bond_acknowledged")),
         "expected_profit_usd": i.get("expected_profit_usd"), "priority": i.get("priority")} for i in items]}

def to_bounty_list(ticks, now, public=None):
    """names, keys and links of every bounty on the hub: the whole live list (the hub's public /public/bounties.json, whatever its
    status: a closed or paused programme is still off limits in practice) plus the current ticks and the tick history"""
    seen, out = set(), []
    for i in (ticks.get("items") or []) + (ticks.get("history") or []) + ((public or {}).get("programmes") or []):
        k = (i.get("project") or "", i.get("key") or "", i.get("official_url") or "")
        if k in seen: continue
        seen.add(k); out.append({"project": k[0], "key": k[1], "official_url": k[2], "ticked_now": i in (ticks.get("items") or [])})
    return {"source": "hub /public/bounties.json (the whole live list) + /v1/council/participant/hunting (items + history)", "pulled_at": now,
            "whole_list": public is not None, "count": len(out), "bounties": out}

def slug(s): return re.sub(r"[^a-z0-9]+", "", (s or "").lower())

def new_notes(hub_notes, inbox_lines):
    """one note per hack (link + protocol), not per link: a roundup post can cover several hacks"""
    have = set()
    for l in inbox_lines:
        n = json.loads(l); links = n.get("links") or ([n["source_url"]] if n.get("source_url") else [])
        if links: have.add((key(links[0]), slug(n.get("protocol"))))
    out = []
    for h in sorted(hub_notes, key=lambda h: (h.get("hack_date") or "", h.get("id") or "")):
        k = (key(h.get("primary_url")), slug(h.get("protocol")))
        if k[0] and k not in have: have.add(k); out.append(to_note(h))
    return out

def get(path, public=False):
    """public=True: the hub's public page data, read without the token (the token is sent only to participant routes)"""
    url, tok = os.environ.get("HUB_URL") or os.environ.get("COUNCIL_API_URL"), os.environ.get("COUNCIL_TOKEN")
    if not url or not (tok or public): sys.exit("not pulled: HUB_URL/COUNCIL_API_URL or COUNCIL_TOKEN is not set; nothing changed")
    req = urllib.request.Request(url.rstrip("/") + path, headers={"accept": "application/json"} if public else {"authorization": "Bearer " + tok})
    try:
        with urllib.request.urlopen(req, timeout=30) as r: return json.loads(r.read())
    except urllib.error.HTTPError as e: sys.exit(f"not pulled: HTTP {e.code} on {path} {e.read()[:200].decode(errors='replace')}; nothing changed")
    except OSError as e: sys.exit(f"not pulled: {path} unreachable ({type(e).__name__}); nothing changed")

if __name__ == "__main__":
    days = int(sys.argv[sys.argv.index("--days") + 1]) if "--days" in sys.argv else 90
    ticks, hacks = get("/v1/council/participant/hunting"), get(f"/v1/council/participant/hack-notes?days={days}")
    public = get("/public/bounties.json", public=True)  # all three read before anything is written; a failure changes nothing
    now = D.datetime.now(D.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    SELECTED.parent.mkdir(parents=True, exist_ok=True)
    SELECTED.write_text(json.dumps(to_selected(ticks["items"], now), indent=1) + "\n")
    BOUNTY_LIST.write_text(json.dumps(to_bounty_list(ticks, now, public), indent=1) + "\n")
    lines = [l for l in INBOX.read_text().splitlines() if l.strip()] if INBOX.exists() else []
    add = new_notes(hacks["items"], lines)
    if add:
        with open(INBOX, "a") as f:
            for n in add: f.write(json.dumps(n, ensure_ascii=False) + "\n")
    print(f"hub bounty list (off limits in practice): {len(public.get('programmes') or [])} live programmes; selected for hunting: {len(ticks['items'])}; hack notes on the hub (last {days} days): {len(hacks['items'])}, new in the inbox: {len(add)}")
