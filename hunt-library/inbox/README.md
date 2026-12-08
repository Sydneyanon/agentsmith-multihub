# inbox

`x-hacks.jsonl`: one JSON object per line, raw leads to fold into the library weekly (via a proposal, never
straight into promises.json).

    {"added": "YYYY-MM-DD", "source_url": "...", "protocol": "...", "date_of_incident": "YYYY-MM-DD",
     "loss_usd": 0, "root_cause": "one sentence", "promise_broken": "existing pattern id or NEW",
     "notes": "...", "status": "new|folded|rejected"}

Weekly fold: group `status: new` by promise_broken; existing pattern -> add an example; NEW -> draft a pattern in
`proposals/YYYY-MM-DD-inbox.json`; after review merge and set status. Autopsy misses from every blind run are folded the
same way. Incidents dated on/after the held-out cutoff of a contest still to be tested must not be folded until that
test is done.
