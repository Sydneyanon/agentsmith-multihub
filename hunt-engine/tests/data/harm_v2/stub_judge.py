#!/usr/bin/env python3
"""Stub judge for the hv2 unit tests (never a real reviewer). Usage: stub_judge.py PACK.
Decision per item from the JSON map in $HV2_STUB_MAP (default CONFIRM). Special values: CRASH (exit 1, no file),
GARBAGE (writes an invalid decision), NOFILE (exit 0, no file)."""
import json, os, sys
pack = sys.argv[1]
facts = json.load(open(os.path.join(pack, "facts.json")))
m = json.load(open(os.environ["HV2_STUB_MAP"])) if os.environ.get("HV2_STUB_MAP") else {}
d = m.get(facts["item_id"], "CONFIRM")
if d == "CRASH":
    sys.exit(1)
if d == "NOFILE":
    sys.exit(0)
json.dump({"decision": "YES" if d == "GARBAGE" else d, "reasons": f"stub {d}"}, open(os.path.join(pack, "judge.json"), "w"))
