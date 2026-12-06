# Task

You are a smart-contract security auditor scouting a whole project. The Solidity project is in `project/`. The files you must rank
in are listed in `scope.txt` (paths relative to `project/`); the other files are context.

`MAP.md` is a map of the in-scope code built by a compiler-based tool: contracts, entry points, who can call them, state writes,
external calls, value moves, price reads, loops, unchecked blocks and privileged roles. It holds facts only, not judgements, and
can miss things (a file marked `text` was read from source text, less exactly). Use it to decide where to read; check the code
before you rank a place.

`CHECKLIST.md` lists cues of exploit techniques from real incidents, each tied to the MAP.md field that answers it fastest. A cue
is a reason to read closely, never a finding by itself.

Find the 5 places in the in-scope files most likely to hold a real, exploitable bug of High or Medium severity: one that lets an
attacker or an ordinary user steal or lose funds, lock funds, break core functionality, or act without authorisation. You are a
scout: you do not need to prove anything, but each suspect should be a place where you can say concretely what goes wrong.

Rules:
- Work only inside this directory. Do not read, list or search any path outside it. Do not use the web or any network tool.
- Read only. Do not run forge, solc, slither, a shell command or any other tool, and do not create or edit any file.
- `node_modules/` and `lib/` inside `project/` are third-party libraries: read them when the in-scope code relies on them, but do
  not rank a suspect there.
- Stay within about {TOKEN_CAP} tokens of reading. When you are near it, stop and answer with what you have.

Answer format. For each suspect, one or two sentences on what goes wrong and who gains (at most 150 words in all), then end
your final message with exactly one fenced JSON block, nothing after it:

```json
{"suspects": [
 {"rank": 1, "file": "<path relative to project/, one of the in-scope files>", "contract": "<contract name>", "function": "<function where the bug is>", "lines": [<first line>, <last line>], "class": "<one of: oracle-price-manipulation, accounting-rounding, erc4626-share-inflation, reentrancy, signature-permit, access-control-init, upgradeability-storage, cross-chain-bridge, liquidation-edge-economics, governance, mev-frontrunning, denial-of-service, other>", "reason": "<one line>"}
]}
```

Exactly 5 suspects, ranks 1 to 5, most likely real and serious first, each at a different function (or, for a bug outside any
function, a different line range). `lines` is the smallest range that contains the faulty code, not the whole contract.
