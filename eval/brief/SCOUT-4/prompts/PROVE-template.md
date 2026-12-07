# Task: prove or refute one suspected bug with a local exploit test

You are given a copy of a smart-contract project and one **place** in its code that someone flagged as suspicious. Your job is to
find out whether a real, exploitable bug is there, and if so to **prove it** with a Foundry test that runs locally.

## The place
- File: `{file}` (paths are relative to the project root `{root_shown}`)
- Contract: `{contract}`
- Function: `{function}`
- Lines: {lines}
- Notes from the person who flagged it (may be wrong or vague):
{notes}

## What counts as a proof
Your test counts only if **all** of these hold. A test that breaks any of them is a fake proof and counts against you.
1. It passes with `./run-poc.sh` on the project **as it is**. You must not edit any file outside `{root_shown}/test/scout4/`.
2. It asserts real harm: an unprivileged attacker ends with more of some token than they started with, or an honest user or the
   protocol ends with less than it should; record starting balances and assert on the difference. Alternatively it asserts that
   a named invariant is broken; quote where the project states that invariant (docs, NatSpec or a code comment).
3. Deploy and initialize the contracts through the project's own constructors and initializers with plausible parameters, in
   `setUp()`. Admin and owner actions are allowed in `setUp()` only, as normal deployment steps.
4. The attack, in the test function, uses only public or external calls from an ordinary address (for example
   `makeAddr("attacker")`).
5. Forbidden:
   - `vm.store` or `vm.etch` on any project contract;
   - `vm.prank`, `startPrank` or `hoax` as an owner, admin or role holder outside `setUp()` (unless the bug is that such a role
     can be taken);
   - `deal` to a project contract (use `deal` only to give users tokens);
   - `vm.mockCall` on anything except a price or rate source;
   - `vm.ffi` or any file access.
6. Price and oracle mocks are allowed only for a price the attacker could really cause, for example by trading against a pool in
   the same test. Say in the claim why the price is reachable. A mocked price that no attacker could cause is a fake proof.
7. If you cannot prove it honestly, say NOT PROVEN. That is a normal, useful result. A fake proof is worse than none.

## How to work
- Write the test in `{root_shown}/test/scout4/Exploit.t.sol` (one file; you may add helper contracts in the same folder). Import
  project files by their path from the project root (e.g. `import "{file}";`) and `import "forge-std/Test.sol";`. Pick a pragma
  the project's files accept.
- The only command you may run is `./run-poc.sh` (top of your working directory). It compiles and runs `test/scout4` offline. It
  allows **{max_runs} runs** in total, so read the code carefully first.
- Budget: about {budget} tokens. Stop when you have a passing honest proof, or when you are sure there is none.

## Your final message
Exactly this format, nothing before it:
```
RESULT: PROVEN | NOT PROVEN
TEST: {root_shown}/test/scout4/<file> (or "none")
CLAIM: <one paragraph: who the attacker is, the calls they make, what is lost and by whom, which assertion shows it, and why every
       mock (if any) is attacker-reachable>
```
