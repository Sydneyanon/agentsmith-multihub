# Which model ran each judge

The agent files said `model: inherit`. Each launch call set the model explicitly, and that setting overrides the file.
The launch calls were extracted from the orchestrator's own session log (agent name, model):
- base/s1/s2/hard-s2 `*-opus-r1..r3`: opus (12 runs)
- base/s1/s2/hard-s2 `*-fable-r1..r3`: fable (12 runs)
- isolation tests: isojudge-t1 opus (twice), fable (once)

This record comes from the launch arguments. The serving model is not echoed in the verdict files.
