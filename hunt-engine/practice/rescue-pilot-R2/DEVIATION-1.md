# R2 deviation 1 (12 Dec 2026): driver crash before any agent ran; one-line fix

What happened: the first `pilot2.py harness sukukfi bitvault hybra` crashed in all three launch threads before any
agent started. A leftover placeholder line `INCOMPLETE = None` in the constants block overwrote the stop-flag path
set a few lines earlier, so the INCOMPLETE check raised AttributeError. The dry run had not reached that code.

Effect: no agent ran, nothing was spent (ledger empty, US$0.00), no output exists. The three empty run folders and
their MAP entries (h3dd898, hbb2728, hf243fb) were deleted; the crash log is kept outside the repo
(unseen1/ops2-harness-crash.log).

Fix: that single line deleted. Nothing else changed: caps, limits, prompts, criteria and every other pinned file are as
frozen in e63f380. pilot2.py sha256 was f75a1a6d243494433c64c782a2f72d66429279544ad034f24a48f6abbdaa2a2f and is now a98be0b0e5923bfb5d5e81136886ae4daba2ca1465589a4d5da1a0be09a22c00.

Check before relaunch: the real (non-dry) launch path was run against the fake CLI in a throw-away folder. A run is
logged; a run that stops on a cap writes INCOMPLETE; every later run is then refused.
