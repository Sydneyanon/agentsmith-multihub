/**
 * Candidate skeletons (Grok, thread 0bd36050 #2.3 and #6): the Forge drafts, from one PR3 proposal (P-CAP-*), the frame of an engine
 * candidate and its pre-registration. A skeleton has no detector logic and grades nothing. It names:
 *   - the design inputs: the real misses that exposed the gap. They are SEEN, so they shape the design and can never grade it;
 *   - the mechanisms (authored, below) and, for each, a vulnerable fixture, its fixed version and a safe look-alike;
 *   - the metrics and the pass rule, with the class-precision bound (eval/loop/README.md, Preregistration rules) and the false-alarm
 *     bar on the N-13 fixed mutation controls (APEX's measured rate there, 6/128 = 4.7%: eval/brief/N-13/rates.json).
 * A skeleton is a DRAFT until its fixtures are committed, Grok has reviewed the prereg, and the prereg is pushed before any number.
 */
import type { Proposal } from "./forge.js";
import type { RealMiss } from "./sources.js";
import { canonicalClass, PAIR_CLASS_ALIASES } from "../../library/classes.js";

export const SKELETON_SCHEMA = "agentsmith-forge-skeleton/1";

export interface FixtureSpec { file: string; mechanism: string; role: "vulnerable" | "fixed" | "look-alike"; contract: string; function: string; expect: "fires" | "silent"; why: string }
export interface Mechanism { id: string; statement: string; why_missed: string; fixtures: FixtureSpec[] }
export interface HeldoutCounts { source: string; by_class: Readonly<Record<string, number>> }
/** N-12: a class with fewer than 3 held-out pairs is graded insufficient. */
export const HELDOUT_MIN = 3;
/** Grok #17.3: a candidate must analyse at least this many of the 132 N-13 controls, so abstaining cannot lower its rate. */
export const CONTROLS_FLOOR = 120;
export interface FalseAlarmBar { source: string; controls: number; apex: { flagged: number; analysed: number; rate: number }; incumbent: Record<string, { flagged: number; analysed: number; rate: number }> }
export interface Skeleton {
  schema: typeof SKELETON_SCHEMA; id: string; proposal: string; status: "draft"; capability: string; library_class: string;
  engine_change: NonNullable<Proposal["engine_change"]>; incumbent: string | null;
  design_inputs: Array<{ id: string; function: string; pragma: string; reason: string; engines: Record<string, string> }>;
  mechanisms: Mechanism[]; later_mechanisms: string[];
  heldout: { source: string; items: number; measurable: boolean }; metrics: string[]; pass_rule: string[]; universe: string[]; not_in_scope: string[]; open_questions: string[];
}


/** Authored mechanisms (Claude, from the design inputs; reviewed by Grok before the prereg freezes). A capability with none cannot freeze. */
export const MECHANISMS: Readonly<Record<string, readonly Mechanism[]>> = {
  "solidity-reentrancy": [{
    id: "M-RE-HOOK",
    statement: "A token operation calls a receiver hook (ERC1155 _mint/_mintBatch/safeTransferFrom, ERC721 _safeMint/safeTransferFrom, onERC721Received/onERC1155Received) on an address the caller chooses, and only afterwards writes state that ANOTHER entry point reads: a holder re-entering that entry point from the hook sees the old value (cross-function reentrancy through a token hook).",
    why_missed: "Structural's reentrancy rule needs the later write to a variable read earlier in the SAME function. In the design inputs the stale read is in another entry point (the OZ ERC1155Supply pattern: totalSupply written after the hook in _mint, read elsewhere). Fixture check: the incumbent is silent on hook-vulnerable.sol, and it does fire on a first draft where mint itself read totalSupply before the hook.",
    fixtures: [
      { file: "hook-vulnerable.sol", mechanism: "M-RE-HOOK", role: "vulnerable", contract: "SharesVulnerable", function: "mint", expect: "fires", why: "_mint calls onERC1155Received on `to` before totalSupply is updated; redeem reads totalSupply" },
      { file: "hook-fixed.sol", mechanism: "M-RE-HOOK", role: "fixed", contract: "SharesFixed", function: "mint", expect: "silent", why: "totalSupply is updated before _mint" },
      { file: "hook-lookalike-nohook.sol", mechanism: "M-RE-HOOK", role: "look-alike", contract: "SharesNoHook", function: "mint", expect: "silent", why: "same order, but this _mint calls no receiver" },
      { file: "hook-lookalike-locked.sol", mechanism: "M-RE-HOOK", role: "look-alike", contract: "SharesLocked", function: "mint", expect: "silent", why: "same order, but mint and redeem hold one lock" },
    ],
  }],
  "solidity-signature": [{
    id: "M-SIG-REPLAY",
    statement: "A signature authorises a state change, and the signed digest binds neither a nonce consumed on use nor the chain and the verifying contract, so the same signature works again (same chain or another).",
    why_missed: "No engine claims the class: Structural and Slither have no signature detector, and Slither did not compile 4 of the 5 design inputs.",
    fixtures: [
      { file: "replay-vulnerable.sol", mechanism: "M-SIG-REPLAY", role: "vulnerable", contract: "VaultReplay", function: "withdrawWithSig", expect: "fires", why: "digest is (to, amount) only" },
      { file: "replay-fixed.sol", mechanism: "M-SIG-REPLAY", role: "fixed", contract: "VaultNonce", function: "withdrawWithSig", expect: "silent", why: "digest binds nonces[to]++, block.chainid and address(this)" },
      { file: "replay-lookalike-view.sol", mechanism: "M-SIG-REPLAY", role: "look-alike", contract: "SigView", function: "isValidSignature", expect: "silent", why: "the same recovery, in a view function that changes no state" },
    ],
  }, {
    id: "M-SIG-MALLEABLE",
    statement: "Replay protection is keyed by the signature bytes, and the recovery accepts both s and n - s (or 64- and 65-byte forms), so a second valid signature for the same digest passes the check.",
    why_missed: "As M-SIG-REPLAY: no engine claims the class.",
    fixtures: [
      { file: "malleable-vulnerable.sol", mechanism: "M-SIG-MALLEABLE", role: "vulnerable", contract: "ClaimBySig", function: "claim", expect: "fires", why: "used[keccak256(sig)] with no upper bound on s" },
      { file: "malleable-fixed.sol", mechanism: "M-SIG-MALLEABLE", role: "fixed", contract: "ClaimBySigFixed", function: "claim", expect: "silent", why: "s is bounded to the lower half order" },
      { file: "malleable-lookalike-digest.sol", mechanism: "M-SIG-MALLEABLE", role: "look-alike", contract: "ClaimByDigest", function: "claim", expect: "silent", why: "no s bound, but replay is keyed by the digest, so a second form of the signature is refused" },
    ],
  }, {
    id: "M-SIG-DEADLINE",
    statement: "A signed authorisation carries no deadline or expiry, so a signature never used (or held back by a relayer) stays valid indefinitely (Grok #17.4).",
    why_missed: "As M-SIG-REPLAY: no engine claims the class.",
    fixtures: [
      { file: "deadline-vulnerable.sol", mechanism: "M-SIG-DEADLINE", role: "vulnerable", contract: "PermitNoDeadline", function: "permit", expect: "fires", why: "nonce, chain and contract are bound, but no deadline" },
      { file: "deadline-fixed.sol", mechanism: "M-SIG-DEADLINE", role: "fixed", contract: "PermitDeadline", function: "permit", expect: "silent", why: "deadline signed and checked" },
      { file: "deadline-lookalike-window.sol", mechanism: "M-SIG-DEADLINE", role: "look-alike", contract: "SignedPoll", function: "vote", expect: "silent", why: "no per-signature deadline, but the contract's own window (pollEnd) closes every signature" },
    ],
  }, {
    id: "M-SIG-ZERO",
    statement: "The ecrecover result is compared with a signer that can be address(0), without rejecting address(0): an invalid signature recovers to address(0) and passes (Grok #17.4).",
    why_missed: "As M-SIG-REPLAY: no engine claims the class.",
    fixtures: [
      { file: "zero-vulnerable.sol", mechanism: "M-SIG-ZERO", role: "vulnerable", contract: "PayoutZero", function: "payout", expect: "fires", why: "signer is unset (address(0)) until setSigner; recovered == signer" },
      { file: "zero-fixed.sol", mechanism: "M-SIG-ZERO", role: "fixed", contract: "PayoutZeroChecked", function: "payout", expect: "silent", why: "recovered != address(0) is required" },
      { file: "zero-lookalike-immutable.sol", mechanism: "M-SIG-ZERO", role: "look-alike", contract: "PayoutFixedSigner", function: "payout", expect: "silent", why: "no zero check, but the signer is immutable and never address(0)" },
    ],
  }, {
    id: "M-SIG-DOMAIN",
    statement: "An EIP-712 domain separator is cached at deployment and never recomputed when block.chainid changes, so after a chain fork the same signatures are valid on both chains (Grok #17.4).",
    why_missed: "As M-SIG-REPLAY: no engine claims the class.",
    fixtures: [
      { file: "domain-vulnerable.sol", mechanism: "M-SIG-DOMAIN", role: "vulnerable", contract: "CachedDomain", function: "transferWithSig", expect: "fires", why: "immutable DOMAIN_SEPARATOR, never rebuilt" },
      { file: "domain-fixed.sol", mechanism: "M-SIG-DOMAIN", role: "fixed", contract: "CachedDomainChecked", function: "transferWithSig", expect: "silent", why: "rebuilt when block.chainid differs from the cached chain id" },
      { file: "domain-lookalike-fresh.sol", mechanism: "M-SIG-DOMAIN", role: "look-alike", contract: "FreshDomain", function: "transferWithSig", expect: "silent", why: "not cached: built from the current chain id on every call" },
    ],
  }],
};

/** Engines whose code is ours and can be extended. Slither is a third-party tool: a class it claims is extended in Structural. */
export const EXTENSIBLE_ENGINES: ReadonlySet<string> = new Set(["structural"]);

/** Mechanisms named for a later version (not in this skeleton's fixtures or pass rule). */
export const LATER_MECHANISMS: Readonly<Record<string, readonly string[]>> = {
  "solidity-reentrancy": ["M-RE-READONLY: read-only reentrancy, a view function read mid-call by another protocol while this contract's state is stale (Grok #17.4)."],
};

const pct = (n: number, d: number) => `${n}/${d} = ${(Math.round(1000 * n / d) / 10).toFixed(1)}%`;

/** Pure: the false-alarm bar from the N-13 rates file (eval/brief/N-13/rates.json): APEX and the incumbents on the 132 fixed controls. */
export function barFrom(ratesJson: string, source: string): FalseAlarmBar {
  type Rate = { analysed: number; flagged: number; rate: number };
  const mut = (JSON.parse(ratesJson) as { rates: { mutation: Record<string, Rate> } }).rates.mutation;
  const pick = (r: Rate | undefined) => { if (!r) throw new Error(`${source}: rate missing`); return { flagged: r.flagged, analysed: r.analysed, rate: r.rate }; };
  return { source, controls: 132, apex: pick(mut.apex), incumbent: { structural: pick(mut.structural), slither: pick(mut.slither) } };
}

/** Pure: per-class counts from the N-12 held-out manifest (the `counts` block only; the sealed pairs are never opened). */
export function heldoutFrom(manifestJson: string, source: string): HeldoutCounts {
  const m = JSON.parse(manifestJson) as { sealed?: boolean; counts?: { by_class?: Record<string, number> } };
  if (!m.sealed || !m.counts?.by_class) throw new Error(`${source}: not a sealed manifest with per-class counts`);
  return { source, by_class: m.counts.by_class };
}

/** Pure: the skeleton a PR3 proposal implies, from the real misses it addresses, the N-13 false-alarm rates and the held-out counts. */
export function draftSkeleton(p: Proposal, misses: readonly RealMiss[], bar: FalseAlarmBar, heldout: HeldoutCounts): Skeleton {
  if (p.rule !== "PR3" || !p.engine_change) throw new Error(`${p.id}: skeletons are drafted from PR3 (P-CAP-*) proposals only`);
  const capability = p.id.replace(/^P-CAP-/, "");
  const cls = capability.replace(/^solidity-/, ""); const library_class = canonicalClass(cls);
  const inputs = misses.filter((m) => p.addresses.includes(`W-GAP-${m.needed_capability}`) && m.route === "engine-candidate");
  const mechanisms = [...(MECHANISMS[capability] ?? [])];
  const extend = p.engine_change.kind === "extend-existing";
  const engines = p.engine_change.engines.filter((e) => EXTENSIBLE_ENGINES.has(e));
  // held-out items of this class, read through the pair-label aliases (counts only; no sealed file is opened)
  const items = Object.entries(heldout.by_class).filter(([k]) => canonicalClass(k) === library_class).reduce((a, [, n]) => a + n, 0);
  const measurable = items >= HELDOUT_MIN;
  const apexRate = pct(bar.apex.flagged, bar.apex.analysed);
  const aliases = Object.entries(PAIR_CLASS_ALIASES).filter(([, v]) => v === library_class).map(([k]) => k);
  return {
    schema: SKELETON_SCHEMA, id: `SK-${cls}-1`, proposal: p.id, status: "draft", capability, library_class, engine_change: p.engine_change,
    incumbent: extend ? `${engines.join(" and ")} ${cls} detection as on this commit; it stays in use, unchanged, until a promotion${p.engine_change.engines.some((e) => !EXTENSIBLE_ENGINES.has(e)) ? ` (${p.engine_change.engines.filter((e) => !EXTENSIBLE_ENGINES.has(e)).join(", ")} also claims the class; it is a third-party tool and is not extended)` : ""}` : null,
    design_inputs: inputs.map((m) => ({ id: m.id, function: m.function, pragma: m.pragma, reason: m.reason, engines: m.engines })),
    mechanisms, later_mechanisms: [...(LATER_MECHANISMS[capability] ?? [])],
    heldout: { source: heldout.source, items, measurable },
    metrics: [
      `F. Fixtures: for every fixture, whether the candidate raises class ${library_class} at the fixture's function (fires) or raises nothing of that class anywhere in the file (silent).`,
      `H. Unseen recall: on the sealed held-out pairs of class ${library_class} (${items} in the manifest), graded once by Grok and Sentinel-checked: vulnerable versions the candidate locates at the labelled function, beside the incumbent's count on the same pairs.`,
      `P. Class precision, two sets reported separately, never pooled: (a) SmartBugs-curated vulnerable files the candidate marks with ${library_class}, the share labelled ${library_class} (reported only); (b) DeFiHackLabs library entries and Q-017 development pairs with a fixed version, the same share (the bound applies here).`,
      `A. False alarms on the ${bar.controls} N-13 fixed mutation controls (${bar.source}): fixed versions where the candidate raises ${library_class}, divided by the controls it analysed; the number it did not analyse is reported. The candidate's rate is class-specific; APEX's ${apexRate} is any-flag. Both are reported.` +
        (extend ? ` Also the extended ${engines.join("/")} claimed-class rate on the same controls, beside the incumbent's.` : ""),
      "R. Design inputs: whether each design input now fires at its labelled function. Reported, never graded (they are seen).",
    ],
    pass_rule: [
      "Every `fires` fixture fires at its function; every `silent` fixture is silent. One wrong fixture fails the candidate.",
      measurable
        ? `Unseen recall H: the candidate locates at least one more held-out ${library_class} pair than the incumbent, and none the incumbent locates is lost.`
        : `Unseen recall H: NOT MEASURABLE. The sealed set holds ${items} ${library_class} ${items === 1 ? "pair" : "pairs"}, under N-12's minimum of ${HELDOUT_MIN}. A result here is a hint, never a pass, and the candidate cannot pass until TSK adds held-out ${library_class} pairs from projects outside the development pool.`,
      "Class precision on set (b) at least 50% (the default bound, eval/loop/README.md). Fewer than 5 files marked in (b): not measurable, and the candidate cannot pass. Set (a) is reported only.",
      `False-alarm rate A no higher than APEX on the same controls (${apexRate}, the cap for a new producer), with at least ${CONTROLS_FLOOR} of ${bar.controls} controls analysed.`,
      ...(extend ? engines.map((e) => {
        const inc = bar.incumbent[e];
        return inc ? `No regression for ${e}: its claimed-class false alarms on the controls stay at ${pct(inc.flagged, inc.analysed)} or below (its own cap, not APEX's).` : `No regression for ${e}: its incumbent rate on the controls is not in ${bar.source}; measure it before the freeze.`;
      }) : []),
      "No item any engine counted before stops counting (the scoreboard re-scored with the candidate added).",
    ],
    universe: [
      `Synthetic fixtures under eval/brief/${`SK-${cls}-1`}/fixtures (committed before the prereg freezes; sha256 in fixtures.json).`,
      "Library set and N-13 mutation controls: stored inputs, named by sha256 in the frozen prereg.",
      `Sealed held-out pairs (${heldout.source}): graded once, by Grok, through Sentinel; Claude never opens them.`,
      "The design inputs are seen: they shape the design and never grade it.",
    ],
    not_in_scope: ["No change to any active engine, class map or capability claim", "No promotion: that needs TSK and a blind test"],
    open_questions: [
      ...(mechanisms.length ? [] : [`No mechanism is named for ${capability}: the prereg cannot freeze.`]),
      ...(extend && !engines.length ? [`${p.id} is extend-existing, but no engine that claims the class can be extended here: decide between a new engine and a third-party rule.`] : []),
      ...(measurable ? [] : [`For TSK: add sealed held-out ${library_class} pairs (at least ${HELDOUT_MIN}, from projects outside the development pool) if this candidate is to be gateable.`]),
      ...(aliases.length ? [`Canonical class: \`${library_class}\`. The real-pair records say \`${aliases.join("`, `")}\`; they are read through PAIR_CLASS_ALIASES (apps/api/src/library/classes.ts).`] : []),
      ...(inputs.some((m) => /not_analysed \(abstained:compile_failed\)/.test(m.engines.slither ?? "")) ? ["Slither did not compile some design inputs (compile_failed): its baseline there is unknown, not zero."] : []),
    ],
  };
}

/** Pure: the pre-registration text of a skeleton (DRAFT until the fixtures exist and Grok has reviewed it). */
export function renderPrereg(s: Skeleton): string {
  const L: string[] = [`# ${s.id} pre-registration (DRAFT): ${s.capability} engine candidate`, "",
    `Drafted by the Forge from ${s.proposal} (${s.engine_change.kind}${s.engine_change.engines.length ? `: ${s.engine_change.engines.join(", ")}` : ""}). Development data only.`,
    "DRAFT: nothing is frozen. The prereg freezes when the fixtures are committed, Grok has reviewed this text, and it is pushed before any number.", "",
    "## Hypothesis", s.mechanisms.length ? s.mechanisms.map((m) => `- ${m.id}: ${m.statement}`).join("\n") : "- none named yet", ""];
  if (s.incumbent) L.push("## Incumbent", `- ${s.incumbent}.`, "");
  L.push("## Design inputs (seen: shape the design, never grade it)", ...s.design_inputs.map((d) => `- ${d.id}: function ${d.function}, pragma ${d.pragma}, ${d.reason}; ${Object.entries(d.engines).map(([e, v]) => `${e} ${v}`).join("; ")}`), "");
  L.push("## Held-out", `- ${s.heldout.items} sealed ${s.library_class} pairs in ${s.heldout.source}: ${s.heldout.measurable ? "measurable" : "NOT MEASURABLE (a result is a hint, never a pass)"}.`, "");
  if (s.later_mechanisms.length) L.push("## Later mechanisms (not in this version)", ...s.later_mechanisms.map((m) => `- ${m}`), "");
  L.push("## Why the engines miss it", ...s.mechanisms.map((m) => `- ${m.id}: ${m.why_missed}`), "");
  L.push("## Fixtures", "| File | Mechanism | Role | Contract.function | Expect | Why |", "|---|---|---|---|---|---|",
    ...s.mechanisms.flatMap((m) => m.fixtures.map((f) => `| ${f.file} | ${f.mechanism} | ${f.role} | ${f.contract}.${f.function} | ${f.expect} | ${f.why} |`)), "");
  L.push("## Universe", ...s.universe.map((u) => `- ${u}`), "", "## Metrics", ...s.metrics.map((m) => `- ${m}`), "", "## Pass rule", ...s.pass_rule.map((r) => `- ${r}`), "",
    "## Not in scope", ...s.not_in_scope.map((n) => `- ${n}`), "");
  if (s.open_questions.length) L.push("## Open before the freeze", ...s.open_questions.map((q) => `- ${q}`), "");
  return `${L.join("\n")}`;
}
