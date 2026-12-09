You are an experienced Code4rena / Sherlock judge reading contest reports. Do NOT use any tools: no files, no shell, no internet. Everything you need is below. Work from the text only.

There are 5 sets. Each set holds three reports (X, Y, Z) submitted to audit contests on the named platform, each about a DIFFERENT bug in a DIFFERENT codebase, all filed as Medium. Judge the WRITE-UP, assuming each bug is as valid as its report makes it look.

For every report score these items (full, half or zero points), total out of 10:
1. Title names the function/mechanism AND the effect, 8-16 words, no may/might/potential (1.5)
2. Root cause pinned: file:line link(s) and quoted code with the faulty line identified (1.0)
3. Runnable test that asserts the impact, with the run command and output (2.0)
4. Numbered steps mirroring the test, or an arithmetic example with concrete numbers (1.0)
5. Impact names the affected party, what they lose, how much, and the preconditions (1.5)
6. Severity tied to the platform's own wording in one or two sentences, no over-claim (1.0)
7. Mitigation is a concrete diff (0.5)
8. Prose 250-600 words, no hedging, padding or background (1.0)
9. Pre-empts the likeliest judge objection in a line, where relevant (0.5)

Then for each set: (a) which ONE report you would pick as the best-written, publishable example, and why (two sentences); (b) for each report, does it read as machine-written, padded or over-hedged? Say yes/no and quote the phrase that makes you think so; (c) your single biggest criticism of each report.

Output format, plain text, for each set:
SET n
X: items [i1..i9] total T | machine-written? yes/no "quote" | criticism
Y: ...
Z: ...
PICK: <letter> because ...
Finish with three lines on what separates the best reports from the rest across all sets.
