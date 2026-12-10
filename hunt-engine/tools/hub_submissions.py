"""Post a finished LIVE report package to the hub's Submissions list (AUTOPILOT.md live step L4; built 9 Dec 2026).

  python3 hunt-engine/tools/hub_submissions.py <package dir> --run <run folder name> [--platform P] [--bug-class K]
                                               [--summary "<one line>"] [--at-risk USD] [--bounty-id UUID] [--dry]

The package is the folder `live_package.py prepare` wrote and the writer filled (bounties/packages/<slug>/<claim id>/).
The hub keeps it private for TSK, who sends it himself and records what happened; the worker never submits to any
platform. The body: package_key `<slug>.<claim id>`, programme and bounty id (from bounties/selected.json, the tick
whose `key` is the slug), platform, title, one-line summary, bug class, amount at risk, REPORT.md as the report text and
PROOF.md as the proof text, mode "live", and the run key of the run that made it (--run: the same run folder name
hub_progress.py and hub_results.py send, normalised the same way), so the hub's Today film can show that run's package
counts and outcome. Without --run (or with one that is not a valid key) the package is posted without a run key.

REFUSED (exit 2, nothing sent) unless MODE.json is live (mode_check exit 10), SEND.json says live and not sent, and
`live_package.py check` passes with a REPORT.md (a STOP.md package is never posted). The hub takes the same package
again while it is still "ready to send" (it replaces it) and refuses it (409) once TSK has recorded it as sent.
Everything else fails soft, like hub_results.py: unreachable, refused or not installed is one line and exit 0.
It never prints the report, the proof or the token; --dry prints the body with the two texts replaced by their sizes.

The live seal (10 Dec 2026): when --run names a live run that was sealed (`seal_predictions.py live`), its private seal
(bounties/packages/_seals/<run>/SEAL-PRIVATE.json: run id, seal time, fingerprint, the secret and the file list) is
appended to the proof text as one block, so the proof of WHEN the claim existed travels with the package to the
private hub. The repository holds only the fingerprint (live-seals/<run>.json). The hub API is unchanged.

Live learning (11 Dec 2026): what that live run taught (lessons and rule proposals held in the git-ignored
autopilot/private-live/lessons/<run>.json, tools/live_learning.py) is appended after the seal as a second block, so it
reaches the private hub with the package and never the repository. If the proof has no room for all of it the oldest
items are left out and the block says how many; a package is never refused over it.

Platform layouts (10 Dec 2026): the platform posted is --platform, else the one the package was laid out for
(LAYOUT.json, written by live_package.py prepare), else the tick's. The warnings `live_package.py check` raises (a box
missing in practice, "impact list not available: TSK to confirm by eye", ...) are appended to the proof text (after the seal) as one
block, so TSK sees them in the hub next to the package; REPORT.md goes up unchanged, box markers included (the hub
splits it into one Copy button per box)."""
import json, re, sys
from pathlib import Path
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import mode_check as MC
import live_package as LP
import live_learning as LL
import hubhttp

KEY_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,119}$")
CLASS_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,59}$")
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)
MAX_TEXT = 200000
SEALS = C.HE / "bounties/packages/_seals"
SEAL_HEAD = "---- live seal (private: proves when this run's claims were sealed) ----"
WARN_HEAD = "---- package check warnings (TSK: confirm these by eye before sending) ----"


def seal_block(run, seals=None):
    """the run's private live seal as a text block, or None if the run has none"""
    if not run or not re.fullmatch(r"live-\d{8}-[0-9a-f]{8}", str(run)): return None
    d = C.load_json((seals or SEALS) / run / "SEAL-PRIVATE.json")
    if not isinstance(d, dict) or d.get("run_id") != run: return None
    head = [SEAL_HEAD, f"run_id: {d.get('run_id')}", f"sealed_at_utc: {d.get('sealed_at_utc')}", f"canon: {d.get('canon')}",
            f"fingerprint_hmac_sha256: {d.get('fingerprint_hmac_sha256')}", f"secret_hex: {d.get('secret_hex')}",
            f"public_record: {d.get('public_record')}", f"files: {len(d.get('files') or [])}"]
    files = [f"{f.get('sha256')} {f.get('size')} {f.get('path')}" for f in d.get("files") or []]
    tail = ["verify: python3 hunt-engine/tools/seal_predictions.py verify-live <public record> <SEAL-PRIVATE.json> <contents dir>",
            "---- end of live seal ----"]
    full = "\n".join(head + files + tail)
    return full if len(full) < MAX_TEXT // 2 else "\n".join(head + ["(file list left out: too long; it is in SEAL-PRIVATE.json)"] + tail)


def one_line(s, n):
    return " ".join(str(s or "").split())[:n]


def package_key(slug, cid):
    k = re.sub(r"[^a-z0-9._-]+", "-", f"{slug}.{cid}".lower()).strip("-._")[:120]
    return k if KEY_RE.match(k) else None


def bug_class_of(claim, given=None):
    raw = given or claim.get("bug_class") or claim.get("class") or claim.get("category") or claim.get("type") or "other"
    k = re.sub(r"[^a-z0-9_-]+", "-", str(raw).lower()).strip("-_")[:60]
    return k if CLASS_RE.match(k or "") else "other"


def run_key_of(run):
    """the run folder name as the hub's run key (hub_progress.py and hub_results.py normalise it the same way); None if unusable"""
    if not run: return None
    k = re.sub(r"[^a-z0-9._-]+", "-", str(run).lower()).strip("-.")[:120]
    return k if KEY_RE.match(k) else None


tick_for = LP.tick_for
slugify = LP.slugify


def warnings_block(pkg):
    """live_package.py check's warnings for a package laid out by platform (LAYOUT.json) as one text block, or None"""
    if not (Path(pkg) / "LAYOUT.json").exists(): return None
    w = LP.check_warnings(pkg)
    return "\n".join([WARN_HEAD] + [f"WARNING {x}" for x in w] + ["---- end of warnings ----"]) if w else None


def build(pkg, opts=None, mode_code=None, selected=None):
    """(body, None) or (None, reason it is refused)"""
    opts = opts or {}; pkg = Path(pkg)
    if mode_code is None:
        mode_code, msg = MC.check(C.mode(), C.today())
    else:
        msg = "given"
    if mode_code != 10:
        return None, f"REFUSED: packages are posted by live runs only ({msg})"
    send = C.load_json(pkg / "SEND.json", {}) or {}
    if send.get("mode") != "live" or send.get("sent"):
        return None, "REFUSED: SEND.json is not a live, unsent package"
    if (pkg / "STOP.md").exists() or not (pkg / "REPORT.md").exists():
        return None, "REFUSED: a stopped package (STOP.md) or one with no REPORT.md is never posted"
    probs = LP.check(pkg)
    if probs:
        return None, f"REFUSED: live_package.py check found {len(probs)} problem(s); fix them first"
    claim = C.load_json(pkg / "claim.json", {}) or {}
    cid, slug = pkg.name, pkg.parent.name
    key = package_key(slug, cid)
    if not key: return None, "REFUSED: no valid package key from the folder names"
    report = (pkg / "REPORT.md").read_text()
    proof = (pkg / "PROOF.md").read_text() if (pkg / "PROOF.md").exists() else None
    sb = seal_block(opts.get("run"))
    if sb: proof = (proof.rstrip("\n") + "\n\n" if proof else "") + sb + "\n"
    wb = warnings_block(pkg)
    if wb: proof = (proof.rstrip("\n") + "\n\n" if proof else "") + wb + "\n"
    if sb and len(proof) < MAX_TEXT:   # a sealed live run only: its private learning travels with the package
        lb = LL.block(opts.get("run"), LL.items(opts.get("run"), opts.get("learning_dir")), MAX_TEXT - len(proof) - 2)
        if lb: proof = proof + "\n" + lb + "\n"
    if len(report) > MAX_TEXT or (proof and len(proof) > MAX_TEXT):
        return None, f"REFUSED: report or proof over {MAX_TEXT} characters"
    tick = tick_for(slug, selected if selected is not None else C.load_json(C.HE / "bounties/selected.json", {}))
    bid = opts.get("bounty_id") or tick.get("program_id")
    title = one_line(claim.get("title") or cid, 200)
    body = {"mode": "live", "package_key": key, "programme": one_line(tick.get("project") or slug, 120),
            "platform": one_line(opts.get("platform") or (C.load_json(pkg / "LAYOUT.json", {}) or {}).get("platform") or tick.get("platform") or "unknown", 40),
            "bounty_program_id": bid if bid and UUID_RE.match(str(bid)) else None, "run_key": run_key_of(opts.get("run")), "title": title,
            "summary": one_line(opts.get("summary") or claim.get("summary") or claim.get("impact") or title, 300),
            "bug_class": bug_class_of(claim, opts.get("bug_class")), "amount_at_risk_usd": None,
            "report_text": report, "proof_text": proof}
    risk = opts.get("at_risk") if opts.get("at_risk") is not None else claim.get("amount_at_risk_usd")
    if risk is not None:
        try:
            body["amount_at_risk_usd"] = round(float(risk), 2) if float(risk) >= 0 else None
        except (TypeError, ValueError):
            pass
    return body, None


def shown(body):
    """the body as --dry prints it: the two texts become their sizes"""
    return {k: (f"<{len(v)} characters, not shown>" if k in ("report_text", "proof_text") and v else v) for k, v in body.items()}


def post(body):
    ok, data = hubhttp.call("POST", "/v1/council/participant/submissions", body)
    if ok:
        return f"package posted: {body['package_key']} ({'new' if data.get('created') else 'replaced'}; posts {data.get('posts')}); TSK sends it from the hub"
    if data.startswith("HTTP 404"):
        return "package not posted: the hub has no Submissions list yet (404)"
    if data.startswith("HTTP 409"):
        return f"package not posted: TSK has already recorded {body['package_key']} as sent (409); nothing changed"
    return f"package not posted: {data}"


def main(argv):
    if not argv or argv[0].startswith("--"): print(__doc__); return 0
    def val(flag): return argv[argv.index(flag) + 1] if flag in argv and argv.index(flag) + 1 < len(argv) else None
    opts = {"run": val("--run"), "platform": val("--platform"), "bug_class": val("--bug-class"), "summary": val("--summary"),
            "at_risk": val("--at-risk"), "bounty_id": val("--bounty-id")}
    try:
        body, why = build(argv[0], opts)
    except (OSError, ValueError, KeyError, TypeError) as e:
        print(f"package not posted: {type(e).__name__}"); return 0
    if why: print(why); return 2
    if "--dry" in argv: print(json.dumps(shown(body), indent=1)); return 0
    print(post(body))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
