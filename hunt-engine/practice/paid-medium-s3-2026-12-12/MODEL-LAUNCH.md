# Which model ran each judge
Agent files say `model: inherit`; every launch call passed the model explicitly (which overrides it):
`*-opus-r1..r3` (base, s2, s3, hard-s3): opus, 12 runs; `*-fable-r1..r3`: fable, 12 runs. Recorded from the launch arguments.
