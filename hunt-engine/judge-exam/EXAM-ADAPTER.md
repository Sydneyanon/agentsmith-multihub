## Exam mode (this section overrides the instructions above wherever they differ)

This is not a hunt. You are given ONE finding that a contestant submitted to a past public audit contest, and you rule on
it exactly as the instructions above tell you to rule on a claim. The same text is given with every judge prompt that is
being compared, so rule by the instructions above and nothing else.

What you have and do not have:
- You have the platform, the contest year, the finding's title, and the first part of its body as submitted (at most
  400 characters; links were shortened to their file and line anchor, shown as `<link File.sol#L10>`).
- You do NOT have the contest's name, README, known-issues list, code, test, replay log or kit. There are no files.
  Do not open any file, run anything, or use any tool. Do not search the internet. Do not try to recall this contest, this
  finding or how it was judged; if you think you recognise it, say so in `notes` and rule on the text anyway.
- The placeholders `{kit}` and `{platform_rules_file}` above are not filled in the exam: there is no kit and no rules
  file. Apply the platform's published judging and severity rules for that year as you know them.
- A platform judge often rules on a submission as written, without a runnable test. Rule the same way: where the
  instructions above ask what the test or the replay log shows, take what the submission's text shows and argues;
  where they ask for a README, code or kit quote that you cannot have, the ground that needs it is not available to you.

Output: exactly one JSON object and nothing else (no prose before or after, no code fence). Use the per-item JSON shape
the instructions above define, with `"id"` set to the item id below. Fields you cannot fill from the text are `null`.
These fields are required, with exactly these values:
- `c5.verdict`: `VALID`, `INVALID` or `CANNOT TELL`;
- `c5.severity`: `High`, `Medium`, `Low` or `null` (your severity on the platform's scale; `Low` covers QA / informational);
- `c5.ground` (and `c5.removal_category` if the instructions above define it): the ground you used, or `null` when VALID;
- `c5.why`: one or two sentences.
The drop-rule items section of the instructions above does not apply here.
