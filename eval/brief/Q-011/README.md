# Q-011: authoritative engine inventory (built)

Generated, not hand-written: `npx tsx scripts/inventory/engines.ts --out eval/brief/Q-011`
(test: `npx vitest run scripts/inventory/engines.test.ts`).

It reads the only two engine lists in code, the Brain's `ENGINES` (apps/api/src/brain/engines.ts) and the
calibration registry `ENGINE_REGISTRY` (scripts/brain-cycle/engines.ts), and records each source's sha256.

Result: the Brain routes 7 engines, the scoreboard measures 5, all 5 are in both.
`challenge` and `claude` are routed by the Brain but have no calibration cell, so no recall or false-alarm
number exists for them. APEX claims no class: its flags count as any-flag, never as detections.

Files: `engines.json` (machine-readable), `engines.md` (table), `q011.log` (stdout of the command).
