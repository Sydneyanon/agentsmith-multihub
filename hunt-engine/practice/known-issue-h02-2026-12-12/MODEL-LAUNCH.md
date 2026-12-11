# Model launch record

Each judge was launched by the orchestrator with the model passed explicitly in the launch call (agent files say
`model: inherit`; the launch parameter overrides it). base-opus-r1..r3 and h02-opus-r1..r3 were launched with `opus`;
base-fable-r1..r3 and h02-fable-r1..r3 with `fable`. All 12 used the same wrapper prompt, changing only the folder name.
Builder: `opus` (the first launch was interrupted; the relaunch built the set). Sentinel: `fable`.
