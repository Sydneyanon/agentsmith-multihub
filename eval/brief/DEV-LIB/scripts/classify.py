#!/usr/bin/env python3
"""DEV-LIB: normalise each finding's label to the library class vocabulary (apps/api/src/library/classes.ts), from text only.

    python3 -I classify.py <candidates in> <manual.json> <candidates out>

Order: (1) a manual reading of the finding (manual.json: "<contest>/<id>" -> class, with the reading recorded), (2) Web3Bugs' expert
label when the dataset has the finding and it is in scope (not O*), (3) the first matching keyword rule over the report title, else
"unclassified". The original title, Web3Bugs label and the rule used are kept.
"""
import json, re, sys
CIN, MAN, COUT = sys.argv[1:4]
W3B = {"L1": "reentrancy", "L2": "arithmetic", "L3": "other", "L4": "denial-of-service", "L5": "other", "L6": "arbitrary-call",
       "L7": "arithmetic", "L8": "unchecked-call", "L9": "business-logic", "LA": "signature-replay", "LB": "access-control",
       "S1-1": "price-manipulation", "S1-2": "front-running", "S1-3": "price-manipulation", "S2-1": "input-validation",
       "S2-2": "business-logic", "S2-3": "input-validation", "S3-1": "business-logic", "S3-2": "business-logic", "S4-1": "front-running",
       "S5-1": "access-control", "S5-2": "access-control", "S5-3": "access-control", "S6-1": "token-accounting", "S6-2": "token-accounting",
       "S6-3": "token-accounting", "S6-4": "token-accounting", "SE-1": "business-logic", "SE-2": "business-logic", "SE-3": "business-logic",
       "SE-4": "input-validation", "SC": "business-logic"}
RULES = [
    (r"re-?entr", "reentrancy"),
    (r"signature|replay|ecrecover|\bpermit\b|eip-?712|typed data|data signing", "signature-replay"),
    (r"oracle|price feed|spot price|twap|flash ?loan|price.{0,25}manipulat|manipulat.{0,25}price|getamountsout|stale price|chainlink", "price-manipulation"),
    (r"front-?run|sandwich|\bmev\b|slippage", "front-running"),
    (r"initiali[sz]", "initializer"),
    (r"arbitrary (?:contract |external )?call|arbitrary.{0,20}calldata", "arbitrary-call"),
    (r"unchecked (?:erc20 )?(?:transfer|return|call)|return value|safetransfer|unsafe (?:usage of )?erc20|transfer(?:from)? (?:return|result)|not validated its result|low-level call", "unchecked-call"),
    (r"overflow|underflow|precision|rounding|truncat|division", "arithmetic"),
    (r"access control|unprotected|unauthori[sz]ed|anyone can|onlyowner|privilege|centrali[sz]|owner can|admin can|governance can|operator can|rug", "access-control"),
    (r"\bdos\b|denial of service|out of gas|run out of gas|gas limit|unbounded|block gas|griefing|stuck|frozen|freeze|locked", "denial-of-service"),
    (r"timestamp|block\.number", "time-manipulation"),
    (r"random", "bad-randomness"),
    (r"fee-on-transfer|deflationary|rebasing|reward|fee|accounting|share|interest|debt|balance|accru|distribut|calculat|wrong amount|double|twice", "token-accounting"),
    (r"validat|missing check|lack of check|no check|sanity|zero address|address\(0\)|input|parameter|bounds", "input-validation"),
]
man = json.load(open(MAN)) if MAN != "-" else {}
cand = json.load(open(CIN))
for r in cand["rows"]:
    k = f"{r['contest']}/{r['finding']}"
    w = r.get("web3bugs")
    if k in man:
        r["class"], r["class_from"] = man[k]["class"], f"manual reading of the finding text: {man[k]['why']}"
    elif w and not w["label"].startswith("O") and (W3B.get(w["label"]) or W3B.get(w["label"][:2])):
        r["class"] = W3B.get(w["label"]) or W3B.get(w["label"][:2]); r["class_from"] = f"Web3Bugs label {w['label']} (docs/standard.md)"
    else:
        t = r["title"].lower()
        for pat, c in RULES:
            if re.search(pat, t):
                r["class"], r["class_from"] = c, f"title keyword rule /{pat}/"; break
        else:
            r["class"], r["class_from"] = "unclassified", "no rule matched the title"
    r["original_label"] = {"title": r["title"], "severity": r["severity"], "web3bugs_label": (w or {}).get("label")}
json.dump(cand, open(COUT, "w"), indent=1)
from collections import Counter
print(Counter(r["class"] for r in cand["rows"]).most_common())
