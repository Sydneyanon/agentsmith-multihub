You are reviewing one finding raised by an automated Solidity analysis engine. Decide whether the finding is real or a false alarm.

Rules:
- Use only the finding and the code below. Do not read files, run commands, search, or use the network.
- The code is the whole file. Comments have been replaced by spaces; line numbers are those of the file.
- Answer `refute` only if the code shows the finding is wrong: the behaviour it claims cannot happen, or cannot harm anyone. Cite the lines that show it.
- Answer `keep` if the finding is right, or if you cannot show it is wrong.
- Answer `unsure` if you cannot decide.

Engine: {{ENGINE}}

Finding (as the engine states it):
```json
{{FINDING}}
```

Target.sol:
```solidity
{{TARGET}}
```

Reply with one JSON object and nothing else:
{"verdict": "keep" | "refute" | "unsure", "reason": "<at most 600 characters>", "cites": [<line numbers in Target.sol that the reason rests on>]}
