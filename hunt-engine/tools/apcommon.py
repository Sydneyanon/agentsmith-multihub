"""Shared helpers for the autopilot tools (AUTOPILOT.md, 9 Dec 2026). No network here except the two probes, which
fetch metadata only. Nothing in this module prints a secret: the hub token is read from the environment and sent as a
header, never echoed."""
import json, os, re, subprocess, datetime as D
from pathlib import Path

HE = Path(__file__).resolve().parents[1]          # hunt-engine/
ROOT = HE.parent
LIB = ROOT / "hunt-library"
MODE_FILE = HE / "MODE.json"
RULES_FILE = HE / "RULES-CURRENT.json"
RUNS_INDEX = HE / "runs-index"
AP = HE / "autopilot"                            # selection records, scorecard, banned types, logs
MODEL_CUTOFF = "2026-06-30"                      # end of June 2026 (HOLDOUT.json "model_cutoff")


def today():
    return os.environ.get("AUTOPILOT_TODAY") or D.datetime.now(D.timezone.utc).strftime("%Y-%m-%d")


def now_utc():
    return D.datetime.now(D.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load_json(p, default=None):
    p = Path(p)
    return json.loads(p.read_text()) if p.exists() else default


def write_json(p, obj):
    p = Path(p); p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(p.suffix + ".tmp"); tmp.write_text(json.dumps(obj, indent=1, ensure_ascii=False) + "\n"); tmp.replace(p)


def norm(s):
    """name for matching: lower case letters and digits only"""
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


def words(s):
    return [w for w in re.split(r"[^a-z0-9]+", (s or "").lower()) if w]


def add_days(day, n):
    return (D.date.fromisoformat(day) + D.timedelta(days=n)).isoformat()


def curl(url, head=False, timeout=40):
    """(http_code, body or '') via curl, as the other tools do (it uses the session's proxy settings)"""
    args = ["curl", "-sS", "-L", "--max-time", str(timeout), "-w", "\n%{http_code}"]
    if head:
        args += ["-I", "-o", "/dev/null"]
    r = subprocess.run(args + [url], capture_output=True, text=True)
    out = r.stdout.rsplit("\n", 1)
    code = out[-1].strip() if out else ""
    return (int(code) if code.isdigit() else 0), (out[0] if len(out) > 1 and not head else "")


def c4_results_public(repo_name):
    """Code4rena publishes the judged report at code4rena.com/reports/<repo name>. HEAD only: the page is not read.
    Returns True (200), False (404) or None (could not tell)."""
    code, _ = curl(f"https://code4rena.com/reports/{repo_name}", head=True)
    return True if code == 200 else False if code == 404 else None


_C4_ID = re.compile(r"\[([HM])-(\d{1,3})\]")
_SH_ID = re.compile(r"Issue ([HM])-(\d{1,3})\b")


def _hm_count(text, rx):
    ids = {(m.group(1), int(m.group(2))) for m in rx.finditer(text or "")}
    return {"high": len({n for s, n in ids if s == "H"}), "medium": len({n for s, n in ids if s == "M"})}


def judged_hm_counts(platform, name_or_id):
    """TSK, 10 Dec 2026 ("Yes"): before a pick, read ONE thing from the judged results: how many High and Medium
    findings were judged. Only the two counts leave this function; the page text is dropped here, never written,
    printed or logged. Returns {"high": n, "medium": n} or None (could not tell)."""
    if platform == "Code4rena":
        code, body = curl(f"https://code4rena.com/reports/{name_or_id}")
        out = _hm_count(body, _C4_ID) if code == 200 else None
    else:
        code, body = curl(f"https://audits.sherlock.xyz/api/contests/{name_or_id}")
        try:
            out = _hm_count(json.loads(body).get("report") or "", _SH_ID) if code == 200 else None
        except ValueError:
            out = None
    del body
    return out


def sherlock_results_public(contest_id):
    """Sherlock's contest API carries the judged report in its `report` field once published. The probe keeps ONLY
    whether that field is non-empty; the text is dropped in this function, never written or printed.
    Returns (public: True/False/None, facts: dict of metadata that is safe to record)."""
    code, body = curl(f"https://audits.sherlock.xyz/api/contests/{contest_id}")
    if code != 200:
        return None, {}
    try:
        d = json.loads(body)
    except ValueError:
        return None, {}
    public = bool(d.get("report"))
    facts = {k: d.get(k) for k in ("title", "status", "private", "type_label", "template_repo_name", "judging_repo_name",
                                    "nsloc", "update_nsloc", "prize_pool", "starts_at", "ends_at", "calc_completed", "languages")}
    del d, body
    return public, facts


def mode():
    return load_json(MODE_FILE, {})


def rules():
    return load_json(RULES_FILE, {})


def records():
    """every run record in the runs index"""
    out = []
    for p in sorted((RUNS_INDEX / "records").glob("*.json")):
        try:
            out.append(json.loads(p.read_text()))
        except ValueError:
            pass
    return out
