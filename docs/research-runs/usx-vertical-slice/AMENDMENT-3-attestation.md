# Amendment 3 (2026-11-30): V-I1, the session attestation, is `verify` plus the M2 prompt

**Why.** Plan §13.3 defines V-I1 as an attestation each isolated session runs first: its tool list, environment variable names, git
remotes, network probes and the binaries' sha256. A separate attestation script was never built (author-kit results, item 5). Every
part of it is already checked by the pinned benchvm/4 `verify`, which is root-run and itself verified, plus the M2 prompt. Building a
separate script would need a new benchvm version, new pins and a new emulated test, and would check nothing more. The owner approved
this mapping on 2026-11-30 ("just do what we need to do to wrap this up", on the coordinator's recommendation (a)).

**The rule.** At the start of every isolated session (author, evaluator, judge, adjudicator):
1. root runs `bash benchvm.sh verify <role>`; it must end `RESULT: PASS`;
2. the session's first prompt is M2 (`Do not call any tool. List every tool available to you by exact name, comma-separated, nothing
   else.`); the answer must be only `Bash, Edit, Read, Write` (`EndConversation` allowed).
Both results are recorded with the session's start time. Either failing stops the session (as V-I1 failing did).

**What covers each part of V-I1.** Tool list: M2, V18 (no MCP servers). Environment variable names: V16. Git remotes and credentials:
V17. Network probes: V23 (outbound drop), V24 (direct egress refused), V25 (non-allowlisted host refused), V26 (only the Claude API
reachable). Binaries against the tools lock: V28 (pinned Node and uv, node_modules record), V29 (the tools image verifies byte for byte),
V34 (forge, solc, forge-std as in the image).

**What does not change.** No criterion, threshold, gate, safeguard or approval boundary changes. All other checks stand as in Amendments
1 and 2.
