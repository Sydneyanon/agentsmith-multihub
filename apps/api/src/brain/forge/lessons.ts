/**
 * The Forge's lessons: what each research loop taught, as data. A loop is not finished until its lessons are recorded.
 *
 * A lesson is never edited to say it worked. Its status is DERIVED (forge.ts) from what later happened: a candidate built against
 * it, that candidate's qualification, and a later loop's measurement on real code. Only that last step can say "helped".
 */
export type LessonCause =
  | "blind-spot"        // no engine looks where the bug is
  | "model-defect"      // the world model misreads the code
  | "rule-scope"        // a rule asks too much or too little
  | "experiment-reach"  // a question could not be tested
  | "cost"              // too slow or too expensive for what it returns
  | "overlap"           // an existing engine already raises it
  | "mapping"           // an engine fired at the bug, but its finding's class does not count for the label (route: N-30)
  | "location"          // a finding of a counting class was in the file, not in the labelled function (route: function attribution)
  | "by-design"         // the behaviour is intended, not a bug
  | "tooling"           // the measurement instrument itself was wrong
  | "process";          // how the work was done, not what the Brain knows

export interface Lesson {
  id: string; loop: string; cause: LessonCause;
  observed: string;      // exact, with numbers and where
  evidence: string[];    // committed paths
  action: string;        // the concrete change it implies
  check: string;         // how a later loop shows whether acting on it helped (a metric, never an opinion)
}

export const LESSONS: readonly Lesson[] = [
  { id: "L1", loop: "LOOP-1", cause: "model-defect",
    observed: "11 of 14 Brain-only H2 questions were on WalletLibrary, whose writers run under `onlymanyowners(...)`, a gate `if (confirmAndCheck(op)) _;` with an indirect caller check. Builder state-conditions/1 recorded those writes as caller_guarded false.",
    evidence: ["eval/dev/brain-h2-nssc-1/RESULT.md", "eval/dev/brain-h2-nssc-1/result.json"],
    action: "Record a write under an unresolved call gate as caller_guarded unknown; ask nothing about it; count it as missing information.",
    check: "On the next real-code loop: questions whose writer is gated by an unresolved call = 0; missing_information counts them." },
  { id: "L2", loop: "LOOP-1", cause: "model-defect",
    observed: "2 Brain-only questions (HumanStandardToken.transferFrom <- transfer) came from looking up the ledger role under the inheriting contract; schema 1 keys it under the declaring StandardToken.",
    evidence: ["eval/dev/brain-h2-nssc-1/RESULT.md"],
    action: "Record each variable's declaring contract; look roles up there.",
    check: "On the next real-code loop: questions on a variable whose declaring contract holds a ledger or aggregate role = 0." },
  { id: "L3", loop: "LOOP-1", cause: "experiment-reach",
    observed: "59 of 60 state-sequence runs abstained: linked library 50, no compiler for the pragma 3, fallback writer 3, constructor arguments 2, bytes argument 1.",
    evidence: ["eval/dev/brain-h2-nssc-1/RESULT.md"],
    action: "Deploy linked libraries; a fixed constructor-argument policy; fallback and receive writers; bytes and string arguments.",
    check: "Abstention rate of the experiment on the next real-code loop, by cause, against 59/60." },
  { id: "L4", loop: "LOOP-1", cause: "overlap",
    observed: "69 of 83 H2 questions sit on a function an engine already flagged (58 on the guarded function); on synthetic fixtures 3 of 4. The structural analyzer flags privileged-looking open writes by name.",
    evidence: ["eval/dev/brain-h2-nssc-1/result.json"],
    action: "Report Brain-only questions first; do not count an overlapping question as the Brain's contribution.",
    check: "Brain-only share of questions, and Brain-only questions supported by an experiment, per loop." },
  { id: "L5", loop: "LOOP-1", cause: "tooling",
    observed: "The measurement runner split function ids at the first '.', which breaks for contracts the index renames `Name@path.sol`; 1 row affected, category unchanged.",
    evidence: ["eval/dev/brain-h2-nssc-1/RESULT.md"],
    action: "Runners parse function ids with a shared parser that knows the `@path` form, tested on such ids.",
    check: "Rows with an unparsed contract id in the next measurement = 0." },
  { id: "L6", loop: "LOOP-1", cause: "process",
    observed: "The frozen runner failed the strict type-check (noUncheckedIndexedAccess) and could not be fixed without breaking its recorded hash.",
    evidence: ["eval/dev/brain-h2-nssc-1/RESULT.md", "tsconfig.frozen-runners.json"],
    action: "Type-check a runner before it is frozen (its preregistration commit must pass `npm run typecheck`).",
    check: "Listed exceptions in tsconfig.frozen-runners.json added after this one = 0." },
  { id: "L7", loop: "LOOP-2", cause: "model-defect",
    observed: "Found while fixing L2 on synthetic twins: builder v1 keeps one write per (variable, line); with `balances[msg.sender] -= v; balances[to] += v;` on one line it kept only the caller-keyed write, so a pair was skipped as self-scoped. Right answer, wrong reason.",
    evidence: ["apps/api/src/brain/hypothesize-state-2.test.ts", "apps/api/src/engine/reproduction/testing/brain/state2/InheritedLedger.sol"],
    action: "Two writes on one line are two writes (builder v2).",
    check: "Synthetic: both writes are recorded. Real code: NOT MEASURED until a loop compares v1 and v2 write counts." },
  { id: "L8", loop: "LOOP-2", cause: "process",
    observed: "PR #70 was merged before its GitHub checks were read. They were the known two-second failures of Actions on this account (identical on 953179b), so nothing was hidden, but the order was wrong.",
    evidence: ["docs/agentsmith-brain-execution-record.md"],
    action: "Read the head commit's check runs, and compare them with the previous release's, before every merge; state them in the PR.",
    check: "Merges whose checks were read after the merge = 0." },
  { id: "L9", loop: "LOOP-3", cause: "blind-spot",
    observed: "solc 0.4 names a link placeholder by the first 36 characters of 'path:Name'. With a long path every library in a file shares one placeholder, so the first reach build abstained library_ambiguous on a fixture it was written to handle.",
    evidence: ["apps/api/src/engine/reproduction/brain-reach.ts", "apps/api/src/integration/brain-experiment-reach.integration.test.ts"],
    action: "Resolve an ambiguous 0.4 placeholder with a second compile that links distinct marker addresses through solc --libraries; deploy the original bytecode.",
    check: "Abstentions with library_ambiguous in the next real-code loop; NOT MEASURED until it runs." },
  { id: "L10", loop: "LOOP-3", cause: "tooling",
    observed: "The pinned compilers are solc 0.4.15, 0.4.26, 0.8.28 and 0.8.30. A pragma that admits none of them cannot compile: in LOOP-1, 3 abstentions and the 23 WalletLibrary questions never run.",
    evidence: ["eval/dev/brain-h2-nssc-1/RESULT.md"],
    action: "Propose added compilers to the owner; the tools lock changes only with the owner's approval.",
    check: "Questions not run for lack of a compiler in the next loop." },
  { id: "L11", loop: "LOOP-3", cause: "process",
    observed: "Commit dafc613 went in after a type-check that printed 43 errors: the web test imported API code outside its rootDir. It was read only after the commit.",
    evidence: ["apps/web/test/brain-forge.test.ts"],
    action: "Gate the commit on the check's exit status, not on reading its output; the web test reads a snapshot that forge.test.ts holds equal to the API record.",
    check: "Commits followed by a type-check fix for the same change = 0." },
  { id: "L12", loop: "LOOP-3/1", cause: "process",
    observed: "LOOP-3/1's selection rule was a list written from memory without checking the project's own records: it picked SunWeb3Sec/DeFiVulnLabs @ f61f6ee, over all 57 files of which eval/hunting/controlled-reentrancy had already run the structural analyzer; every target sits under src/test/ (no engine lead possible), imports a missing forge-std, and has no licence. Withdrawn before running.",
    evidence: ["eval/dev/brain-loop3-unseen-1/WITHDRAWN.md", "eval/dev/brain-loop3-unseen-1/RULES.md"],
    action: "Select real code only by checks S1 to S7 run as code (selection.ts) before anything runs on it: not seen (exposure.json and a repository-wide name search, sealed folders excluded), not a copy or fork, production code, dependencies resolvable, a pinned compiler, an allowed licence, engines can analyse it. A development loop on real code must reference a committed selection record whose checks all pass (forge.test.ts).",
    check: "Picks that turn out to be seen = 0; development loops on real code without an all-pass selection record (other than the grandfathered LOOP-1 and LOOP-3/1) = 0." },
  { id: "L13", loop: "Q-018", cause: "tooling",
    observed: "Slither 0.11.3 fails internally on 3 SmartBugs vulnerable files that the pinned solc 0.4.26 compiles: reentrancy_bonus and reentrancy_cross_function (AssertionError `isinstance(right, TupleVariable)` in SlithIR expression_to_slithir) and unchecked_low_level_calls/0x89c1b380… (NotConstant in constants_folding). No pinned compiler changes this: they stay unanalysed with 6 or 23 pinned solc versions.",
    evidence: ["eval/brief/Q-018/before.json", "eval/brief/Q-018/after.json", "eval/brief/Q-018/README.md"],
    action: "Report it as a tool-defect miss, never as 'not vulnerable': the three files are Slither abstentions. Check a newer Slither release on them before any version change; the tools lock changes only with the owner's approval.",
    check: "SmartBugs files Slither leaves unanalysed by reason slither_crashed in the next coverage run (3 now)." },
];
