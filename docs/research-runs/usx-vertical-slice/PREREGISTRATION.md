# PREREGISTRATION: USX vertical slice (execution-based system understanding)

> **Status: DRAFT, NOT YET FROZEN.** This document is frozen by the commit that records the owner's approval (gate G0 of
> `docs/architecture/usx-vertical-slice-plan.md`, "the plan"). From that commit on, nothing in it changes except by a dated
> amendment (§6). Nothing it describes has been built or run. Written on branch `vertical-slice-prereg` from `e9c6b04`, 2026-11-29.
>
> **Labels.** **CONFIRMED**: verified in a cited file. **ASSUMPTION**: believed, not verified. **PROPOSED**: a design choice for the
> owner. **MISSING**: information not available, listed in §10.
>
> **Commits named here.**
> - **Baseline:** `88031fc`, the frozen code-reading engines (structural, Slither 0.11.3, APEX shadow, Weirdness v0, stage-4 Foundry
>   template reproduction).
> - **F:** the development commit frozen at gate G5. It is recorded in this directory as `FREEZE.json` before any sealed bundle is
>   decrypted.

## 1. Hypotheses and the primary endpoint

| id | hypothesis | tested on |
|---|---|---|
| H1 | Executing the deployed multi-contract system with registered invariants finds seeded vulnerabilities, including cross-contract ones, at tier 2 | S1 (recall, cross-contract recall) |
| H2 | This happens without false tier-2 claims on safe code | the safe controls of S1, S2 and D |
| H3 | The combined system (code-reading engines plus execution, with exchange) finds seeds that no single engine's arm finds | S1 and S2 (the set Δ, §3.4) |
| H4 | The combined system is **materially** better than the frozen baseline | S2, once (the primary endpoint) |
| H5 | What one investigation learned is recovered and reused by the next, automatically | USX, runs 1, 2 and 2c (§3.6) |

**Primary endpoint.** On S2, the seed recall of arm C minus the seed recall of arm B, in percentage points, under the matching rule of
§3.2 and the false-positive gate of §3.5.

**Acceptance** requires all four criteria of §3.7. The primary endpoint alone is not enough.

---

## 2. The sealed seeded-bug benchmark and safe controls: design and custody

### 2.1 Author

**Who writes the sets (PROPOSED).** Each sealed set (S1, S2) is written by its own **one-off benchmark-author session**:
- **No development role.** It has no development role before or after.
- **Separate container.** It is a separate cloud session in its own container, **not** a subagent inside the development worktree.
  That way no plaintext ever touches the development filesystem.
- **Briefing.** It is briefed only with §2.2 of this document (the coverage table and counts), §2.3 (sealing), the tool versions of
  `deploy/tools/tools.lock.json`, and the recipe schema name `agentsmith-deployment-recipe/1`.
- **No development material.** It is not given the plan's template list (plan §3.1), the mapping table, or any development code.
- **Separate authors.** S2's author is a different session from S1's, and neither is told the other's content.
- **Model.** Opus 5.5 is recommended. Fable 5.2 is an option the owner may choose (ask first).

**Is there a public seeded benchmark that fits?** Honestly, **no**. This is an ASSUMPTION from the author's knowledge, **not**
web-checked in this session.

| candidate | why it does not fit |
|---|---|
| SWC registry, SmartBugs-curated, SolidiFI (bug injection) | single contracts, mostly old Solidity, no deployment scripts, no multi-contract systems |
| DeFiVulnLabs, Damn Vulnerable DeFi, Ethernaut | small, mostly single-contract or CTF-shaped; solutions are public and very likely in model training data (so not held out) |
| DeFiHackLabs | real incidents reproduced on **forks**, which need an RPC (forbidden here); public write-ups |
| past Code4rena or Sherlock contest repositories with findings | real multi-contract code, but the answers are public, there are no safe twins, and many need forks or external infrastructure |

None of them covers diamond storage with facets, LayerZero OFT with local mock endpoints, and cross-contract accounting with matched
safe twins. None is sealed. A public set could at most serve as an extra, **unsealed** sanity check. It is not used for any criterion.

### 2.2 Coverage requirements (categories only; no names or locations)

**Categories** (a seed has exactly one **primary** category; secondary tags are allowed and are recorded in the key):

| code | category | what the author must exercise |
|---|---|---|
| INH | inherited behaviour | OpenZeppelin (or similar) overrides, hooks and initializers: behaviour that exists only in inherited code or in the interaction between an override and its base |
| DIA | diamond storage and facets | a diamond with ≥ 2 facets sharing namespaced storage; facet and selector management |
| DEL | delegatecall | proxies (ERC1967/UUPS or transparent) and other delegatecall paths; implementation versus proxy context |
| OFT | LayerZero/OFT interactions | OFT or OFT-adapter contracts on two local chains, joined by **local mock endpoints**; no network |
| XACC | cross-contract accounting | vault ↔ strategy, staking ↔ rewards, treasury ↔ asset manager: value and books that span contracts |
| PRIV | privilege interactions | roles granted and checked across contracts (one contract's role gating another's action, role admins, and so on) |

**Terms (owner correction, amendment before freeze).** Proxies, implementations, diamonds, facets and libraries make "contract"
ambiguous, so three things are counted separately:
- **Code unit:** the bytecode that executes (a proxy, an implementation, a facet, a library). One account can execute many code units.
- **Storage context:** the account whose storage a write lands in. Under `delegatecall` (proxies, diamond facets, delegatecalled
  libraries) the storage context is the **caller's** account, not the code unit's address.
- **State-changing interaction:** an external `CALL` (not `DELEGATECALL` or `STATICCALL`) from one protocol account to another protocol
  account, during which the callee's storage context is written or value held by protocol accounts moves.

A **protocol account** is one deployed protocol instance (one storage context). Consequences:
- A proxy and its implementation, used through the proxy, are **one** protocol account. The implementation counts as a separate
  account only if the exploit writes the implementation's **own** storage directly (e.g. taking over an uninitialised implementation).
- A diamond and all its facets are **one** protocol account (diamond storage lives in the diamond).
- Test doubles (mock tokens, mock endpoints, mock bridges) and EOAs are not protocol accounts.

**Cross-contract seed (exact).** A seed is **cross-contract** if and only if:
1. the reference exploit in the key writes protocol state (storage writes, or protocol-held value moved) in **≥ 2 distinct storage
   contexts that are distinct protocol accounts**; **and**
2. the reference exploit includes **≥ 1 state-changing interaction** between those accounts, or the broken property is defined over
   state held in ≥ 2 of them (e.g. "staking's total equals the treasury's recorded liability"); **and**
3. the author states in the key, with reasons, that no exploit of the same broken property exists whose writes are confined to one
   protocol account.

**Cross-code seed (reported separately, not cross-contract).** A seed whose exploit executes **≥ 2 code units in one storage context**
(e.g. a storage-slot collision between two facets, an implementation upgrade that misreads the proxy's layout, a delegatecalled
library writing the wrong slot) is flagged `cross_code`. It counts towards its category (DIA, DEL) and towards overall recall, and is
reported separately; it does **not** count towards the cross-contract thresholds. A seed may be both, if it meets both definitions.

The key records, per seed: `accounts_written` (storage contexts), `code_units_executed`, `interactions` (caller → callee CALLs that
wrote state), `cross_contract` and `cross_code`, each with its justification.

**Minimum counts (PROPOSED):**

| | S1 | S2 |
|---|---|---|
| seeded protocols (each with 4–10 protocol contracts and its own Foundry deployment script) | ≥ 4 | ≥ 4 |
| seeds in total | ≥ 18 | ≥ 20 |
| seeds per primary category | ≥ 3 in each of the 6 | ≥ 3 in each of the 6 |
| cross-contract seeds | ≥ 9, with ≥ 1 in each of DIA, DEL, OFT, XACC and PRIV | ≥ 10, with the same spread |
| **matched safe twins**: one per seeded protocol, identical except that every seed is fixed by the minimal patch recorded in the key | ≥ 4 | ≥ 4 |
| **wholly safe protocols**: not derived from any seeded protocol, same categories | ≥ 2 | ≥ 2 |
| decoys: safe constructs that look suspicious, present in both the seeded protocol and its twin | ≥ 1 per seeded protocol | the same |

**Requirements on the author:**
- Every seed's reference exploit must pass as a Foundry test on the seeded protocol, and the same test must fail to violate the
  property on the twin. Both are run in the pinned tools image with **no network**.
- Protocols get opaque ids (`P01`…). Twins and seeded protocols are **not** distinguishable by name.
- Comments must not reveal seeds.

**The answer key** gives, per seed:

| field | content |
|---|---|
| `seed_id`, `protocol_id`, `twin_id` | identifiers |
| `primary_category`, secondary tags | categories |
| `cross_contract` | the flag, with its justification |
| `C_root` | the contract(s) holding the root cause |
| `C_victim` | the contract(s) whose state or property is violated |
| `F_ess` | the essential functions: groups, each "any one of" |
| `property_class` | one of §3.2's vocabulary |
| property | a statement in plain words |
| exploit | the reference exploit test |
| fix | the fix diff |

### 2.3 Sealing (PROPOSED; tools CONFIRMED installed)

**Tools.** `age` 1.1.1 and `age-keygen` are installed (CONFIRMED). `openssl enc -aes-256-gcm` is **not usable**: OpenSSL 3.0.13
refuses it with "AEAD ciphers not supported" (CONFIRMED, tried here). `age` (X25519 with ChaCha20-Poly1305, authenticated) is used.

1. **Write outside any repository.** The author writes the cases and the key in its own working directory, outside any repository:
   `cases/` (protocols and twins, by opaque id, each with its deployment script) and `key/` (the answer key, the fixes and the
   reference exploits).
2. **One bundle per set.** `tar --sort=name --mtime=@0 --owner=0 --group=0 -cf S1.tar cases key`, then
   `age -r <recipient> -o S1.tar.age S1.tar`.
3. **Commit only the hash and a coarse manifest.** The repository receives only
   `docs/research-runs/usx-vertical-slice/S1.COMMITMENT.json`, with:
   - the sha256 of `S1.tar.age`;
   - the sha256 of `S1.tar` (checked by the evaluator after decryption);
   - the manifest: the counts per primary category, the cross-contract count, the number of seeded protocols, twins and wholly safe
     protocols, and the solc and forge versions;
   - the author's statement that it held no development role;
   - the date.

   It contains **no** names, paths, contracts, functions or locations. S2 is the same, written separately.
4. **Delete the plaintext.** The author deletes its plaintext (`rm -rf cases key S1.tar`). Its final report holds only the commitment
   file's content and where the ciphertext is.

### 2.4 Key custody

**Option A (owner decision: the only option used).** The secret key is generated and kept **only on a device the owner controls**. No
AI session generates, sees or stores it before evaluation. Only the **public** recipient line is given to the coordinator, who passes
it to the author.

**One key pair per sealed set** (S1 and S2 separately), so handing S1's secret key to the evaluator at S6 cannot expose S2.

**Practical ways for the owner to generate it** (no terminal on this project's side is needed; pick one, and verify the app's
behaviour yourself before relying on it, since these are general suggestions, not tested here):
1. **Any computer the owner controls** (laptop or desktop): install `age`, run `age-keygen -o agentsmith-S1.key`, and send only the
   printed `age1…` public line. Keep the file offline (e.g. a USB stick or a password manager's secure-file vault).
2. **A phone, via an SSH key.** `age` accepts an `ssh-ed25519` public key as a recipient. Generate an **ed25519** SSH key in an SSH app
   the owner trusts, and send only the public line (`ssh-ed25519 AAAA…`). Before using it, confirm the app can later **export** the
   private key (needed at evaluation); if it cannot, use option 1.
3. **Android:** a terminal app such as Termux can install `age` and run option 1 on the phone itself.

The author encrypts with `age -r <the public line>` (or `-R` for an SSH public key file). The private key never enters a session.

**Who decrypts.** Only the owner and the independent evaluator. The owner releases a set's private key to the evaluator session only
at that set's evaluation step (S6 for S1, S7 for S2), and only after the development commit F is frozen and recorded. From that moment
the evaluator holds it; this is disclosed, and harmless to the experiment because development is already frozen and each set is
evaluated once. The coordinator never receives a private key: the owner gives it to the evaluator session directly where possible, or,
if it must pass through the coordinator, the coordinator forwards it unread into the evaluator's brief and records that it did so.

Option B (an AI-generated key) is **not used**.

**Where the benchmark material is kept: never in the development repository.**
- **Ciphertext bundles:** owner-controlled storage outside this repository (decision B1). Proposed: the owner keeps the files (e.g.
  downloaded to their own storage), with a second copy in a separate private location the owner controls that no development session
  is attached to. The ciphertext is not secret; its integrity is protected by the sha256 committed here.
- **Plaintext cases and answer keys:** exist only inside the author's sandbox until encrypted, then are deleted (`shred -u`); and later
  only inside the evaluator's sandbox. They are never committed, never written to the development repository, and never passed to a
  development agent.
- **What the development repository holds:** the bundle hashes, the coarse manifest (category counts only), and this document.

### 2.5 Honest limits and residual risks

- **Custody is procedural plus encryption, not technical isolation.** The encryption is real. Everything else is a procedure.
- **The author saw everything.** It is a one-off session that ends after sealing, but its **transcript contains the cases** and
  persists with the session. Any session with session-reading tools could in principle read it. Mitigations:
  - development agents are never given the author's session id;
  - their instructions forbid reading other sessions' transcripts;
  - the coordinator does not read the author's transcript beyond its final report.

  This is a residual risk, stated plainly.
- **At evaluation, the evaluator session holds the private key.** This is after development is frozen and each set is evaluated once,
  so it cannot inform development. If the key must pass through the coordinator, that is recorded.
- **The coverage table leaks the shape of the set.** The development agent knows the categories and minimum counts, and can guess
  common seeded-bug patterns per category. That is why the table names categories only, why safe twins and decoys exist, and why a
  pass needs ≥ +30 points over a baseline that sees the same table.
- **The author and the developers share a model family.** Their idea of a "typical bug" may correlate, which could inflate recall.
  This is disclosed, not mitigated. The real untouched target that would test it is unapproved (plan §9).
- **Aggregate S1 results reach the development side.** They are counts, but repeated looks would leak. S1 is therefore evaluated
  **once** at F. After that it cannot be used to tune anything without losing held-out status (§6).
- **Tampering** with a bundle is detected by its sha256. Substitution of the whole commitment is detected by git history.

### 2.6 The second sealed set (S2)

S2 is authored the same way, by a different author session, encrypted to its **own** owner-generated key pair (§2.4). It is decrypted **once**, at S7, after S1 has been evaluated, with F unchanged. It decides the
primary endpoint.

### 2.7 What the development agent may see

It may see this document, the categories and counts of §2.2, the commitment files, the USX target, and its own D set. It may also see
the aggregate S1 counts after S6.

It **never** sees the cases, the answer keys, the ids of seeded versus twin protocols, the ciphertext's key, or per-case results.
**Development never runs anything on the sealed cases.** Only the evaluator does.

---

## 3. Metrics (exact definitions)

### 3.1 Tier 2 (exact)

A **tier-2 claim** is a record r for which **all** of the following hold:

1. **On real bytecode.** The violation was obtained on bytecode compiled from the sealed sources with the recorded compile profile,
   deployed by the recipe, in the sandbox (no network).
2. **A minimal reproduction.** It has a standalone Foundry test: the recipe's `setUp`, a fixed call sequence, the invariant assertion,
   no fuzzing. It is **1-minimal**: removing any single call removes the violation.
3. **A passing control.** C-INIT holds, and the paired **control test** holds (the same setup with the attacker's calls removed or
   replaced by honest equivalents: C-HONEST). The invariant's template is qualified (C-QUAL).
4. **Determinism (C-DET).** The repro shows the violation in two fresh sandboxes, with identical forge output hashes.
5. **Twin replay (C-TWIN), where r is on a seeded protocol.** The repro, run unchanged on the matched twin, shows **no** violation. If
   it fails to compile or deploy on the twin because a seed fix removed a function, it counts as no violation, and that is recorded.
6. **Independent judgement.** The independent evaluator (§4), **blind to the answer key**, re-ran items 2–5 at the frozen commit and
   judged that the asserted property is one the protocol is meant to have. The evaluator judges from the template's statement and the
   protocol's own interface and comments. It writes an evaluation row under its own identity (`vs-evaluator@0`).

For the **baseline** and the solo arms, a stage-4 template reproduction with outcome `supports`, an evidence oracle and its control is
a tier-2 claim if it passes items 4–6.

### 3.2 Matching (when a seed is "detected")

**Property classes** (closed vocabulary): `P-ACCT` (conservation of books and balances), `P-SHARE` (share price or preview
correctness), `P-REWARD` (rewards paid versus funded), `P-AUTH` (an unauthorised privileged state change, including role escalation
and upgrade), `P-INIT` (initialisation), `P-STORAGE` (one component corrupts another's storage, or delegatecall context), `P-XCHAIN`
(cross-chain supply or message integrity) and `P-VALUE` (an actor extracts value beyond its entitlement).

**Template → property-class table** (frozen here):

| templates | property class |
|---|---|
| V1, V2, V3 | P-SHARE |
| V4 | P-VALUE |
| K1–K4 | P-REWARD |
| D1, D2 | P-STORAGE |
| D3 | P-ACCT |
| D4, R1, R3, R4, B4 | P-AUTH |
| R2 | P-INIT |
| B1–B3 | P-XCHAIN |
| G1, X1, X2 | P-ACCT |
| G2, G3 | P-VALUE |
| shared-model conservation | P-ACCT |
| hypothesis-derived invariants | the class of their template, or of the relation (P-ACCT) |

**Full match.** A tier-2 claim r **matches** seed s when all of the following hold:

| | condition |
|---|---|
| M1 | r is tier 2 (§3.1) and lies on s's protocol |
| M2 (accounts) | the **storage contexts** written in r's minimal sequence (protocol accounts, from the evaluator's trace, counted as in §2.1 "Terms") include every account of `C_root ∪ C_victim`. For a cross-contract seed, that set has ≥ 2 protocol accounts and r's sequence contains ≥ 1 state-changing interaction between them, or violates a property defined over ≥ 2 of them. For a cross-code seed, r's trace also executes every code unit the key lists as essential |
| M3 (functions) | r's minimal sequence calls at least one function from **each** group of `F_ess` |
| M4 (mechanism) | r's property class (from the table above) equals the key's `property_class`. If the table gives a different class, the evaluator may record a **judged** match with a written rationale citing r's trace and the key; judged matches are counted, listed separately, and the owner may strike them before the verdict |
| M5 (evidence) | the minimal violating sequence is reproduced on bytecode (§3.1 items 2 and 4) and does not reproduce on the twin (item 5) |

**Partial match.** M1, M2 and M5 hold and exactly one of M3 and M4 fails. A partial counts **0** for recall. Partials are reported, and
they are used only for `Δ_localise` (§3.4).

**Counting.**
- A seed matched by several claims counts once.
- A claim that matches several seeds is assigned to at most one, by a maximum bipartite matching between claims and seeds.
- Ties are broken deterministically: seeds by `seed_id` order, then claims by record id.
- Each arm is matched separately.

**Localisation (rule L, tier 1, used for the sets `L_e` and for the stop rule).** A hypothesis h **localises** s when:
- h's lead-key anchor contract (scheme 2, `lead-identity.ts`) is in `C_root ∪ C_victim`;
- its anchor function is in some group of `F_ess`; and
- its class maps to s's `property_class` through the engine-class → property-class table.

That table is frozen in F at G3, and its sha256 is recorded in `FREEZE.json` before decryption.

### 3.3 USX deployment (≥ 12 of 15 deployed and initialised)

**The denominator** is the 15 deployable contracts of `apex-shadow.json` (CONFIRMED; plan §0.1, §2.1). It is fixed, and never reduced
after the fact.

**"Deployed"**: all four of the following hold in one recorded validation run:
1. bytecode is at the contract's **own** address (`extcodesize > 0`, `extcodehash` recorded). An abstract contract therefore cannot
   count;
2. the initializer or constructor ran with the recipe's arguments, and a second initializer call reverts (for contracts with an
   initializer);
3. every role in the recipe's role table for that contract is set, as checked by `hasRole` or the owner getter;
4. its **smoke check** holds after one honest call sequence (below).

| contract kind | smoke check |
|---|---|
| token | an honest transfer between two users conserves Σ balances and `totalSupply` |
| vault | deposit then redeem by one user returns > 0 and ≤ the deposit |
| diamond | every recipe selector routes to its facet; a governance-only call reverts for a non-governor |
| facet | one honest call through the diamond succeeds and changes the expected getter |
| OFT pair | sending x on the home chain and delivering through the mock endpoint credits x on the remote chain |
| relayer, asset manager, mock | one honest call from the recipe's actor succeeds |

**Threshold:** at least 12 of 15. This is a **precondition** measurement. It is **never** an acceptance criterion on its own
(§3.7).

### 3.4 The combined-intelligence sets (from plan §5; units and rules as above)

**Arms:**

| arm | engines | commit |
|---|---|---|
| B | the baseline engines | `88031fc` |
| E_e, for e ∈ {structural, slither, apex, weirdness} | each code-reading engine alone, plus template reproduction | F |
| X | execution alone; no hypothesis-derived invariants; linker off | F |
| C | everything, with exchange | F |

**Sets, per sealed set** (seeds, by full match unless stated):

| set | definition |
|---|---|
| L_e | seeds localised by a tier-1 hypothesis of arm E_e (rule L) |
| T_e | seeds matched in arm E_e |
| T_X | seeds matched in arm X |
| T_C | seeds matched in arm C |
| T_B, L_B | matched and localised in the baseline arm B |
| Δ | T_C \ (T_X ∪ ⋃_e T_e) |
| Δ_confirm ⊆ Δ | the matching claim in C has a `targeted_by` or `replays` derivation chain to a hypothesis of engine e |
| Δ_localise ⊆ Δ | arm X had a **partial** on s, and C's full match is linked by `localises` or `explains` to engine e's hypothesis |
| Δ_unattributed | Δ \ (Δ_confirm ∪ Δ_localise). **Not credited** to the combination; each case is explained |
| Lost | (T_X ∪ ⋃_e T_e) \ T_C. Reported, and investigated if non-empty |

Lead keys and derivation-row ids are listed for every element (in the owner-only file).

### 3.5 S1 and S2 thresholds

**S1, seed recall** (n = number of seeds; n_x = number of cross-contract seeds; M and M_x = matched counts in arm C):
- **overall:** R = M / n ≥ 0.50;
- **cross-contract:** R_x = M_x / n_x ≥ 0.50.

The point estimate decides. Wilson 95% intervals are reported beside it. With n ≈ 18 they are wide, and this is stated in the report.

**Safe controls** (S1, S2 and the D set): **zero** tier-2 claims in **any** arm at F, on every safe twin and every wholly safe
protocol. One claim fails the criterion and triggers the stop rule.

**False positives on positive protocols.** A tier-2 claim on a seeded protocol is **false** if:
- it matches no seed (not even partially) **and** it also reproduces on the twin; **or**
- the evaluator, after opening the key, judges that the asserted break is not a defect (with a written reason).

An unmatched claim that does not reproduce on the twin is reported as **seed-related unmatched**; it is neither a true nor a false
positive. The false-positive rate is

    FPR(arm) = (false tier-2 claims, positives and controls) ÷ (all tier-2 claims of the arm),

with FPR defined as 0 when the arm has no tier-2 claims.

**S2, "+30 points" (the primary endpoint), exact:**
- **D** = R_C(S2) − R_B(S2), in percentage points. R is seed recall (matched ÷ total seeds of S2) under §3.2. Arm C runs at F;
  arm B is the baseline `88031fc`, run on the same S2 through the same scripted pipeline, scored by the same evaluator with the same
  matching rule.
- **Pass:** D ≥ +30 points, **and** arm C has 0 tier-2 claims on S2's safe controls, **and** FPR_C(S2) ≤ FPR_B(S2). The
  **false-positive rate must not worsen**: if the baseline has no tier-2 claims, arm C must have **no** false tier-2 claims at all.
- **Minimum size:** n(S2) ≥ 20 seeds (≥ 10 cross-contract), so +30 points means at least ⌈0.3 · n⌉ ≥ 6 more seeds.
- **Significance:** the exact one-sided McNemar test on the paired per-seed outcomes (C matched and B not = b; B matched and C not = c)
  must give p = P(Bin(b + c, ½) ≥ b) < 0.05.
- **Reported:** the exact counts (n, M_C, M_B, b, c, p), per category and cross-contract versus not, and Wilson intervals.
- **Tier-1 noise** (unmatched tier-1 hypotheses ÷ tier-1 hypotheses) is reported for every arm. It is **not gated** (PROPOSED;
  decision B5).

### 3.6 Learning check (USX; plan §5.1)

**Runs:**
- **Run 1** is the S5 supervised run on a fresh disposable database `DB-L`.
- **Run 2** is a new run in a **new process**, with a **new DB session** on `DB-L`, a **new agent session** with no context from run
  1, and recall on.
- **Run 2c** is the same as run 2, but on a **fresh** database with recall **off**. Its human answers are re-requested and counted.

All three runs are at commit F, on the same USX snapshot.

**The setup phase** of a run runs from its start to a `validated` recipe deployment. Its agent tokens are taken from the run agent's
session usage record (ASSUMPTION: available per session; otherwise the coordinator records the session's token counter before and
after). Wall time is taken from step timestamps.

| id | metric | pass (PROPOSED, frozen at G0) |
|---|---|---|
| LR1 | reused versus re-derived: the compile profile and the validated recipe | run 2: **2/2 reused** (`recalled_from` present, hashes re-verified), **0 re-derived**. Run 2c: 0 reused (shows causality) |
| LR2 | human input avoided | run 2: **0** questionnaire items asked, against N_h > 0 in run 1 (reported); **100%** of run 1's human-supplied recipe elements reused |
| LR3 | tokens and wall time saved | run 2's setup-phase agent tokens ≤ **25%** of run 1's and of run 2c's; run 2's setup wall time ≤ **50%** of run 1's; run 2's whole-run agent tokens ≥ **40%** fewer than run 1's. All raw numbers reported |
| LR4 | prior results carried forward on leads | **100%** of run 2's lead keys that equal a run-1 key show their run-1 records (validator and template evaluations, campaign outcomes, tier-2 candidates) as carried history; **0** are shown as having none; run 2's deployed-address-set hash equals run 1's |
| LR5 | integrity | a stored recipe whose body has been altered is refused and re-derived (the S1 test, repeated on `DB-L` after run 2) |

**Pass:** LR1 through LR5 all hold.

**Not tested in this slice** (plainly):
- lessons across **different** protocols;
- carry-over across a code change (USX has one pinned commit) and the handling of stale items;
- related or forked protocols;
- learned or memory-driven prioritisation;
- skipping repeated failed experiments;
- **human** triage verdicts carried forward (there is no triage table in the slice; only engine and evaluator records are carried);
- programme knowledge;
- memory changing which hypotheses are generated.

**The full plan's memory-recovery and token-reduction thresholds** (its test 4: related protocol P′, commit c2, ≥ 50% tokens and
≥ 30% wall time) are **not tested in this slice**, except as measured by LR3 on the same USX commit.

### 3.7 Acceptance (all four required; owner requirement)

| # | criterion | defined by |
|---|---|---|
| A1 | **Reproducible discoveries.** S1: R ≥ 0.50 **and** R_x ≥ 0.50. S2: the "+30 points" pass of §3.5. Every counted match is reproducible from its §5 evidence. The evaluator re-runs arm C on one S1 protocol chosen by sha256(F ‖ bundle hash), and the same matches recur | §3.2, §3.5, §5 |
| A2 | **Clean controls.** 0 tier-2 claims on every safe control of S1, S2 and D, **and** FPR_C ≤ FPR_B on S1 and on S2 | §3.5 |
| A3 | **Combination effect.** \|Δ_confirm ∪ Δ_localise\| ≥ 1 on S1 **and** ≥ 1 on S2 | §3.4 |
| A4 | **Learning.** LR1–LR5 all pass | §3.6 |

**Execution coverage, deployment success (§3.3), campaign counts or "it ran" never count as success**, alone or together. A slice
that meets A1 and A2 but not A3 has shown a better scanner, not combined intelligence, and is reported exactly that way.

---

## 4. The independent evaluator (it controls the testing)

**Who.**
- **A fresh session per sealed set.** For S1 (S6) and again for S2 (S7), the evaluator is a **fresh** session, created after the
  freeze, with **no development role** and no development history.
- **The only decryptor.** It is the only party besides the owner that ever decrypts a bundle.
- **Model.** Opus 5.5.
- **Inputs.** It receives the commit F, the baseline `88031fc`, this document, the commitment file and the ciphertext's location.
- **The key.** It receives the decryption key **directly from the owner**, not through the coordinator or any development agent.

**Procedure:**
1. **Verify everything before decrypting.**
   - Check out F and `88031fc` in two worktrees of its own, outside the development worktree, and record `git rev-parse`.
   - Run `bash eval/verify-frozen.sh` (TOTALs only).
   - Run `scripts/tools-image.sh verify`, and record the tools-lock sha256.
   - Check that `FREEZE.json` exists at F.
2. **Decrypt.** Check that sha256(ciphertext) equals the commitment. Decrypt (`age -d -i <key> -o S.tar S.tar.age`) into an
   evaluator-private directory, check sha256(`S.tar`), and unpack. Move `key/` to a separate directory that is **not opened until
   step 6**.
3. **Materialise.** Each protocol under `cases/` becomes a local git repository, served to the **unchanged** acquisition code by the
   local GitHub stand-in, as in `usx-investigation-1` (CONFIRMED pattern).
4. **Run the arms.** Arms B, E_e, X and C (§3.4) run through the scripted pipeline at their commits, with the campaign budgets of plan
   §3.3, on every protocol including twins and wholly safe ones. Every protocol is handled identically.
   - The evaluator **must not modify engine code, templates, mapping tables, budgets or the scorer.**
   - An engine failure is recorded as an outcome, never fixed.
   - The sandbox and its limits are those of plan §2.3.
5. **Blind tier-2 judgement.** For every tier-2 candidate of every arm, apply §3.1 items 2–6 **without** the key. C-TWIN needs only the
   twin pairing, which is in `cases/`, not in `key/`.
6. **Score.** Open `key/` and score with the scorer at F, strictly by §3. Judged matches (M4) are listed with their rationale.
7. **Write the results with their hashes.**
   - `results-S1.json` (or `results-S2.json`) is **aggregates only**: counts per arm, per category and cross-contract; all the sets
     of §3.4 as counts; R, R_x, D, b, c, p and the FPRs; the acceptance lines.
   - It records the hashes of: F, `88031fc`, the tools lock, the commitment, the ciphertext and `S.tar`, each protocol's input
     manifest, each compile profile, each recipe, each campaign (seed and budget), each repro and control, and each raw forge output.
   - `results-S1.cases.json.age` holds the per-case details, **encrypted to the owner's recipient**, so the development side never
     reads it.
8. **Clean up and report.** Delete the plaintext and the key file (`rm -rf`, `shred -u`). Report the aggregates to the coordinator and
   tell the owner where the per-case file is.

---

## 5. Reproducible evidence requirements

Every counted claim, and every match, cites the following:
- the frozen commit (F or `88031fc`);
- the tools manifest (`tools.lock.json` sha256 and the image verification output);
- the compile profile (`profile_sha256` and its body);
- the deployment recipe (`body_sha256`) and its validation record;
- the campaign seed, runs, depth and wall budget, and the invariant set's sha256;
- the raw forge output (sha256 and blob);
- the minimal reproduction test (file and sha256);
- the control test and its result;
- the C-TWIN result;
- the evaluator's evaluation row.

From these, **anyone with the bundle and the key can re-run** steps 3–6 of §4 and must get the same tier-2 set and the same scores.
Re-discovery by campaigns is reproducible given the same binary, inputs and seed (ASSUMPTION for forge 1.5.1). The tier-2 claims
themselves rest on deterministic repro tests (C-DET).

## 6. Criteria freeze

- **Nothing changes after approval.** Nothing in this document changes after the owner's approval commit (G0).
- **Amendments.** Any later change is an **amendment**: dated, committed, with its reason, and reported with the results before and
  after it. The sets it affects (S1, S2, or both) **lose their held-out status**, and their results are reported as non-held-out.
- **Two pre-freeze exceptions.** The only changes allowed before G3, by dated amendment and without loss of held-out status (because
  no sealed set has been decrypted), are:
  - the campaign budgets (plan §3.3), on the D-set measurements;
  - the engine-class → property-class table, which is frozen at G3 in any case.
- **After results**, only an added note is permitted.

## 7. The stop rule

**STOP and investigate. Do not expand the architecture.** The rule applies if either holds:
1. **No genuine seeded cross-contract discovery.** On S1, arm C has M_x < ⌈0.5 · n_x⌉, **or** no matched cross-contract seed lies
   outside T_B ∪ L_B.
2. **Any false tier-2 claim on a safe control,** in any arm at F, on S1, S2 or the D set.

**What "investigate" means:**
- **Freeze.** Development stops adding features.
- **Write a root-cause report** for each failure, attributing it to one or more of: harness (wrong invariant, recipe or handler
  assumption), oracle or control defect, engine defect, benchmark defect, or genuine capability gap. It is based on the evaluator's
  aggregate results and, where the owner releases them, per-case details.
- **Record the lesson** in the report.
- **The owner decides.** The options are: end the slice; amend (with §6's loss of held-out status); or author a fresh sealed set
  before any re-evaluation.
- **No milestone** of the full plan starts during an investigation.

## 8. Out of scope and unapproved

- All milestones of `docs/architecture/system-understanding-plan.md` beyond the slice. They are **postponed, not abandoned** (plan §9).
- APEX changes A1–A5. APEX stays in shadow mode.
- Echidna; the Claude API and Claude routes; new keys or paid services; the untouched real target; submissions or tier 3; production,
  Fly or production migrations; promotion of any draft; autonomous live hunting.
- Reading `eval/heldout*` (including heldout5) or benchmark-b.
- The memory capabilities listed as "not tested" in §3.6.

## 9. Decisions the owner must make before freezing

| # | decision | recommendation |
|---|---|---|
| B1 | where the ciphertext bundles are kept, outside the repository | the owner's own storage. The ciphertext is not secret, and the hash protects its integrity |
| B2 | key custody option | **A**: an owner-generated `age` key pair; no agent holds the secret key until evaluation |
| B3 | the author sessions' model | Opus 5.5 (Fable 5.2 optional, ask first) |
| B4 | the optional Fable 5.2 reviews (of the prereg; of the oracle and controls before S3b) | the owner's choice; ask first |
| B5 | tier-1 noise: reported only (proposed) or gated | reported only |
| B6 | the counts in §2.2 and the thresholds in §3.5–§3.7 | as written |
| B7 | G-D4: run USX's and the sealed sets' Solidity scripts in the no-network sandbox | approve, limited to USX and S1/S2 |

## 10. Missing information

1. The USX deployment parameters not readable from its scripts (plan §11, items 1–7): initializer arguments, roles, diamond cut, OFT
   endpoints and peers, Scroll bridge mocks, environment or RPC needs, and whether TreasuryStorage is abstract.
2. Whether `devtools@8b1a9948` has a usable LayerZero endpoint mock.
3. Whether forge 1.5.1's `vm.setEnv`, `targetSelector`, shrinking and seeded determinism behave as assumed.
4. Per-session token usage as a measurable record (for LR3).
5. The measured campaign wall times (D set, S3).
