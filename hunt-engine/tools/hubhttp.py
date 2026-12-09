"""One call to the hub's participant routes, for hub_submissions.py, hub_outcomes.py and hub_lessons.py (9 Dec 2026).

call(method, path, body=None) -> (ok, data_or_reason). It never raises and never prints: the callers say what happened.
The token (COUNCIL_TOKEN) is sent as a header and never appears in a reason. A refusal's reason is the hub's short error
code and message only (at most 200 characters), never the request body: a package's report never comes back in a line."""
import json, os, urllib.request, urllib.error


def where():
    return os.environ.get("HUB_URL") or os.environ.get("COUNCIL_API_URL"), os.environ.get("COUNCIL_TOKEN")


def call(method, path, body=None, timeout=30):
    url, tok = where()
    if not url or not tok:
        return False, "HUB_URL/COUNCIL_API_URL or COUNCIL_TOKEN is not set"
    head = {"authorization": "Bearer " + tok, "accept": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body).encode(); head["content-type"] = "application/json"
    req = urllib.request.Request(url.rstrip("/") + path, data=data, method=method, headers=head)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
            return True, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        return False, f"HTTP {e.code} {short(e.read())}"
    except (OSError, ValueError) as e:
        return False, f"hub unreachable ({type(e).__name__})"


def short(raw):
    """the hub's {error, message} as one short line; anything else is not repeated"""
    try:
        d = json.loads(raw or b"{}")
        msg = " ".join(str(d.get("message") or "").split())
        return f"{d.get('error') or 'error'}: {msg}"[:200] if isinstance(d, dict) else "error"
    except ValueError:
        return "error"
