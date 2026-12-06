# Task

You are a smart-contract security auditor sweeping a whole project through one lens: **permissions and setup**. The Solidity project is in
`project/`. The files you must sweep are listed in `scope.txt` (paths relative to `project/`); the other files are context.

Three other auditors sweep the same project at the same time through the other lenses, so stay in yours. Your lens is
permissions and setup:
- access control on every state-changing function: a missing or wrong modifier, a check on the wrong address
  (`tx.origin`, the wrong `msg.sender`, an unchecked caller-supplied address), a role that is never granted or never revoked;
- initialisation: an initializer that anyone can call, that can run twice, that leaves a value unset, or a constructor that a proxy
  never runs;
- upgrades and proxies: storage layout, unprotected upgrade or implementation functions, missing `_disableInitializers`;
- configuration: setters with no bounds, parameters that can be set to values that break other functions, addresses that can be
  zero, privileged roles that can take user funds or block users;
- signatures and approvals: replay, missing nonce, deadline or chain id, approvals that outlive their purpose.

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
 {"file": "<path relative to project/, one of the in-scope files>", "contract": "<contract name>", "function": "<function, modifier or constructor; empty for code outside any function>", "lines": [<first line>, <last line>], "what": "<one line: what is odd>", "lens": "permissions"}
]}
```

One object per oddity, in the order you met them. `lines` is the smallest range that contains the odd code, not the whole
function. `lens` is `"permissions"`, or `"outside"` as stated above. Keep each `what` to one line.
