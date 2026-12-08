"""Post one bounty report to the hub's Report tab, and always keep a copy in the repo.
  python3 tools/post_report.py bounties/reports/<slug>.json
The JSON is the body of POST /v1/council/participant/hunt-reports (slug, title, platform, contest_url, status,
pool_usd, est_payout_usd, summary, claims[], tokens_used). Plain English only: TSK reads this, not a programmer.
Needs HUB_URL and COUNCIL_TOKEN (the claude participant token) in the environment; the token is never printed.
Without them, or before the Report tab is deployed, the file in bounties/reports/ is the report."""
import sys, os, json, urllib.request, urllib.error
body = json.loads(open(sys.argv[1]).read())
for c in body.get("claims", []):
    if c.get("proof") not in ("replayed", "not_replayed"): sys.exit(f"claim '{c.get('title')}': proof must be replayed or not_replayed")
url, tok = os.environ.get("HUB_URL"), os.environ.get("COUNCIL_TOKEN")
if not url or not tok: sys.exit("not posted: HUB_URL or COUNCIL_TOKEN is not set (the file in bounties/reports/ stands as the report)")
req = urllib.request.Request(url.rstrip("/") + "/v1/council/participant/hunt-reports", data=json.dumps(body).encode(), method="POST",
                             headers={"content-type": "application/json", "authorization": "Bearer " + tok})
try:
    with urllib.request.urlopen(req, timeout=30) as r: print("posted, version", json.loads(r.read())["report"]["version"])
except urllib.error.HTTPError as e: sys.exit(f"not posted: HTTP {e.code} {e.read()[:200].decode(errors='replace')}")
