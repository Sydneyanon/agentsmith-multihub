# hunt-library + hunt-engine (branch grok/promises-library)

* `hunt-library/` - promise library (`promises.json`, `promises.md`, `checklist.md`), public finding corpus (`findings.jsonl`) and
  candidate detectors from miss_autopsy (`detectors.jsonl`). `upstreams-registry.json` lists the pinned public upstream clones
  that fork_diff diffs against.
* `hunt-engine/` - staged bug-hunting funnel (`./hunt run <target>`), including the six v1.1 detection stages.
  **How to run: see `hunt-engine/README.md`.**

## Rebuild (free tools only, no keys)
```
cd hunt-engine
./install/install-all.sh [--with-certora]
./hunt doctor
./hunt run <local-contest-repo> --budget-minutes 45 [--harness ai --harness-dir examples/ramses-blind-harness] [--new-stages all]
```
Not committed: tool binaries (`tools-bin/`), the Certora build (`opt/`), vendored third-party sources (`vendor/`, re-cloned at pinned
commits by the install script), run outputs (`runs/`), target repos (`targets/`) and upstream clones (`hunt-library/upstreams/`).
Small run summaries (report.md / results.json / run.json) are kept in `hunt-engine/runs-summaries/`.
