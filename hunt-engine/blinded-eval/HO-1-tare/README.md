# Blinded evaluation on hold-out HO-1 (Tare): plan only

Written 12 Dec 2026 on TSK's instruction to prepare an independent, blinded evaluation. Nothing has been run. The full
plan, with the hashes of the frozen baseline files and of each candidate's files, is `PREREG.json`. This folder is never
edited after it is pushed; a changed plan is a new file.

- **What is compared:** the frozen v4 rules against the registered candidate (judge-reasons, which by the standing rule
  is the only one this run can adopt) and, measured beside it, the known-issue decision and precision brake candidates.
- **Blinding:** nobody opens Tare's judged results until every arm's lists are sealed in one commit; a fresh grader
  grades once Sherlock publishes them; the run counts only if it was sealed before the results were public.
- **Measures:** judged bugs kept in the top lists, bugs recovered, bugs previously caught and now lost, false positives
  and precision per list, scope accuracy and evidence quality.
- **Sentinel:** a fresh Fable agent with no part in the run recomputes every number from the sealed files and reports
  each disagreement to TSK.
- **To start it:** TSK's word releasing HO-1 for this run, then the worker runs it as a hold-out night (AUTOPILOT.md).
