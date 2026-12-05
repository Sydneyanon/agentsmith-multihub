You are auditing one Solidity file for security bugs. Report the bugs you find, most likely first.

Rules:
- Use only the code below. Do not read files, run commands, search, or use the network.
- The code is the whole file. Comments have been replaced by spaces; line numbers are those of the file.
- Report at most 5 findings, ranked: the first is the one you are most confident is a real, exploitable bug. Report none if you find none.
- `class` must be one of: reentrancy, access-control, arithmetic, signature, initializer, front-running, denial-of-service, time-manipulation, unchecked-call, bad-randomness, business-logic, other.
- `contract` and `function` name where the bug is. `lines` is [start, end]: the smallest range inside that one function that shows the bug.
- `reason` explains the bug in at most 400 characters.

Pragma: {{PRAGMA}}

Target.sol:
```solidity
{{TARGET}}
```

Reply with one JSON object and nothing else:
{"findings": [{"class": "...", "contract": "...", "function": "...", "lines": [<start>, <end>], "reason": "..."}]}
