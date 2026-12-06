# Task

You are a smart-contract security auditor sweeping a whole project through one lens: **order of steps and edge cases**. The Solidity project is in
`project/`. The files you must sweep are listed in `scope.txt` (paths relative to `project/`); the other files are context.

Three other auditors sweep the same project at the same time through the other lenses, so stay in yours. Your lens is
order of steps and edge cases:
- the order of steps inside a function: an external call or token transfer before the state it depends on is written
  (reentrancy, including read-only and cross-function), a check after the effect it should guard, state read after it was changed;
- sequences across functions and transactions: a function called twice, called first (before anything is set up), called last
  (after everything is closed), called in the same block, front-run or sandwiched;
- edge values: zero, one wei, the maximum, empty arrays, duplicate entries in an array, the same address in two roles
  (`from == to`), the first depositor, the last withdrawer;
- external calls: return values not checked, calls that can revert and block everyone (denial of service), unbounded loops, gas
  griefing, callbacks to untrusted contracts;
- time: deadlines, epochs, timestamps at the boundary, a period that can be skipped or repeated.

Go through the in-scope files function by function, every function, including internal ones, constructors and modifiers.
List EVERY oddity you see through your lens: anything that looks wrong, missing, inconsistent or surprising. Examples: a missing
check, an odd order of maths operations, a value that is never reset, a role that is never set. Do not rank, do not filter for
severity, and do not stop at the first few: the list has no length limit. A short, concrete note is enough; you do not need to
prove anything. If one place has two different oddities, list it twice.

If you notice a striking oddity outside your lens, you may list it with `"lens": "outside"`, but do not go looking for them.

Rules:
- Work only inside this directory. Do not read, list or search any path outside it. Do not use the web or any network tool.
- Read only. Do not run forge, solc, slither, a shell command or any other tool, and do not create or edit any file.
- `node_modules/` and `lib/` inside `project/` are third-party libraries: read them when the in-scope code relies on them, but do
  not list an oddity there.
- Stay within about {TOKEN_CAP} tokens of reading. When you are near it, stop and answer with what you have, and say which
  in-scope files you did not finish.

Answer format. At most 100 words of text, then end your final message with exactly one fenced JSON block, nothing after it:

```json
{"anomalies": [
 {"file": "<path relative to project/, one of the in-scope files>", "contract": "<contract name>", "function": "<function, modifier or constructor; empty for code outside any function>", "lines": [<first line>, <last line>], "what": "<one line: what is odd>", "lens": "order"}
]}
```

One object per oddity, in the order you met them. `lines` is the smallest range that contains the odd code, not the whole
function. `lens` is `"order"`, or `"outside"` as stated above. Keep each `what` to one line.
