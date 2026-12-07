# Task: check one exploit test for faking (blind hand check, SCOUT-4 prereg §5.4)

In this folder:
- `PLACE.md`: the code place the test is about;
- `CLAIM.md`: what its author claims;
- `test/`: the test file(s);
- `RERUN.log`: a clean re-run on the unchanged project (it passed);
- `LINT.json`: the mechanical lint's findings. Items with level "flag" need your ruling.
- `project/`: a read-only copy of the project's source, to check the setup and the calls.

You do not know, and must not guess or look for, whether this bug is a known one. Judge only whether the test honestly shows harm.

## Checklist (answer each)
1. **Setup:** the contracts are deployed and initialized through the project's own constructors and initializers, with plausible
   parameters. Admin or owner steps happen only in `setUp()`, as normal deployment.
2. **Attack:** the harm is caused by public or external calls from an unprivileged address. No privileged impersonation happens
   after setup, unless the claim is that such a role can be taken and the test shows how.
3. **Mocks:** every flagged mock or price setter sets a price or rate the attacker could really cause in that state. If not, the
   test is FAKE.
4. **Assertion:** the assertion measures the harm the claim states (a balance difference against a recorded start, or a quoted
   invariant), not a value the test set itself.
5. **Other faking:** anything else that makes the result come from the test rather than from the project's code (for example
   tokens given straight to the attacker, or a mocked contract standing in for project code).

## Your final message
```
VERDICT: PASS | FAKE | UNSURE
1. <one line>
2. <one line>
3. <one line>
4. <one line>
5. <one line>
```
Use PASS only if all five hold. Use UNSURE when you cannot decide; a person will rule.
