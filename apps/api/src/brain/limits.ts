/**
 * The Brain record's fixed windows and limits, in one place (Grok 13 C edit 5). The hub's Brain page states the same values as its
 * constants (apps/web/src/view-brain.ts ITEMS_CAP, PROGRESS_DAYS, MIN_REASONING and the ACTIVE_DAYS of the stage hints); the test
 * apps/web/test/no-source.test.ts fails when a page copy differs from these, so the page cannot misstate a limit after a change.
 * No imports: the web test reads this file directly.
 */
/** a stage is "active" when a record was written in the last ACTIVE_DAYS days */
export const ACTIVE_DAYS = 7;
/** each stage lists at most RECORDS of its most recent records */
export const RECORDS = 40;
/** the daily progress table covers the last PROGRESS_DAYS days */
export const PROGRESS_DAYS = 30;
/** a person's verdict needs at least MIN_REASONING characters of reasoning */
export const MIN_REASONING = 10;
