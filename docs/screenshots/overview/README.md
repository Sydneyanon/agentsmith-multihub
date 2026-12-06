# Brain and Loop tabs: merged picture and structure pass (graded on dev fixtures)

These screenshots come from fixtures. No production data was used.

Command:
`tsc -p apps/web/tsconfig.json && node scripts/copy-web.mjs && node scripts/overview-screenshots.cjs docs/screenshots/overview`

The script writes PNGs at deviceScaleFactor 2. The committed copies are JPEG (quality 78) to keep them small, and the `*-full` copies are at half size.

The output is in `screenshots.log`, with the scratch path redacted as in eval/brief/REDACTION.md. It measures whether items 1 to 3 fit above the fold:
- iPhone 13 (Playwright device): the brain canvas ends at 584 px. The visible area ends at 602 px, which is the 664 px viewport minus the fixed bottom navigation.
- Desktop at 1440×900: the canvas ends below the fold. The fold rule was only for the phone.

The only console errors are 404s for `/v1/engine/evaluation`, which has no fixture. The page says it could not be loaded.

Fixtures:
- `apps/web/test/fixtures/{brain,forge,autopilot,library}.json`.
- `/v1/loop` is the committed ledger, run through the API's own `loopView` at the ledger time.
- `/v1/mission` is a small fixture scout record written inside the script: 143 programmes and 3 scans, 2 of them in the Brain fixture's 24 h window.

| File | What |
|---|---|
| desktop-brain-top / desktop-loop-top | the shared top at 1440×900 |
| phone-brain-top / phone-loop-top | iPhone 13 |
| *-full | the whole page, with Details folded |
| reduced-loop-* | prefers-reduced-motion: the still picture, with no animation loop |
