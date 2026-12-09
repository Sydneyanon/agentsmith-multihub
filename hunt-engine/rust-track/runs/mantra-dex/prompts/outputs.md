## Output (write exactly these files; PREFIX is your letter, p its lowercase)
- `TARGET/.hunt/claims-p.json`: list of {"id": "P-01", "tier": "sure|judges-call", "severity": "High|Medium",
  "title", "root_cause" (one sentence, with file:line), "attack" (steps, from which account), "impact",
  "loss" (who loses, how much, as asserted in the test; "" for judges-call if none), "doubt" (judges-call only: the
  reason code or doubt in one line), "mock_only": true|false, "proof_test", "proof_file", "proof_cmd",
  "from_seen": "P-Sxx" or null, "notes"}.
- `TARGET/.hunt/seen-p.json`: list of {"id": "P-S01", "file", "function", "oddity" (one line), "test_file",
  "test_name", "cmd", "result": "replayed|did-not-replay|attempt-stopped", "stop_point" (if attempt-stopped),
  "way_used" (1-4 or null), "outcome": "claim:P-xx | dropped:did-not-replay | dropped:known-issue | dropped:out-of-scope |
  dropped:trusted-role-only | lead", "evidence" (quote for a reason-code drop; untrusted-account test name for
  trusted-role-only)}. Every claim must also appear here as a seen item.
- `TARGET/.hunt/leads-p.json`: seen items that ended untested after a recorded attempt, ranked High > Medium > Low
  by estimated impact (ties: fewer conditions first): {"rank", "seen_id", "impact_estimate", "attempt", "stopped_at"}.
- `TARGET/.hunt/notes-p.md`: small issues and context a later reviewer can combine (one line each).
Then reply with a short summary: claims (id, tier, severity, one line), seen/replayed/dropped/leads counts, and rough
tokens used.
