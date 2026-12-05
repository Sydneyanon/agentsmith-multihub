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

export const SKELETON_SCHEMA = "agentsmith-forge-skeleton/1";

export interface FixtureSpec { file: string; mechanism: string; role: "vulnerable" | "fixed" | "look-alike"; contract: string; function: string; expect: "fires" | "silent"; why: string }
export interface Mechanism { id: string; statement: string; why_missed: string; fixtures: FixtureSpec[] }
export interface FalseAlarmBar { source: string; controls: number; apex: { flagged: number; analysed: number; rate: number }; incumbent: Record<string, { flagged: number; analysed: number; rate: number }> }
export interface Skeleton {
  schema: typeof SKELETON_SCHEMA; id: string; proposal: string; status: "draft"; capability: string; library_class: string;
  engine_change: NonNullable<Proposal["engine_change"]>; incumbent: string | null;
  design_inputs: Array<{ id: string; function: string; pragma: string; reason: string; engines: Record<string, string> }>;
  mechanisms: Mechanism[]; metrics: string[]; pass_rule: string[]; universe: string[]; not_in_scope: string[]; open_questions: string[];
}

/**
 * The library class a capability is scored against. The dev pairs say `signature`; the library's class list says `signature-replay`
 * (apps/api/src/library/classes.ts). Precision is measured against the library class.
 */
export const LIBRARY_CLASS_OF: Readonly<Record<string, string>> = { "solidity-signature": "signature-replay" };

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
  }],
};

/** Engines whose code is ours and can be extended. Slither is a third-party tool: a class it claims is extended in Structural. */
export const EXTENSIBLE_ENGINES: ReadonlySet<string> = new Set(["structural"]);

const pct = (n: number, d: number) => `${n}/${d} = ${(Math.round(1000 * n / d) / 10).toFixed(1)}%`;

/** Pure: the false-alarm bar from the N-13 rates file (eval/brief/N-13/rates.json): APEX and the incumbents on the 132 fixed controls. */
export function barFrom(ratesJson: string, source: string): FalseAlarmBar {
  type Rate = { analysed: number; flagged: number; rate: number };
  const mut = (JSON.parse(ratesJson) as { rates: { mutation: Record<string, Rate> } }).rates.mutation;
  const pick = (r: Rate | undefined) => { if (!r) throw new Error(`${source}: rate missing`); return { flagged: r.flagged, analysed: r.analysed, rate: r.rate }; };
  return { source, controls: 132, apex: pick(mut.apex), incumbent: { structural: pick(mut.structural), slither: pick(mut.slither) } };
}

/** Pure: the skeleton a PR3 proposal implies, from the real misses it addresses and the N-13 false-alarm rates. */
export function draftSkeleton(p: Proposal, misses: readonly RealMiss[], bar: FalseAlarmBar): Skeleton {
  if (p.rule !== "PR3" || !p.engine_change) throw new Error(`${p.id}: skeletons are drafted from PR3 (P-CAP-*) proposals only`);
  const capability = p.id.replace(/^P-CAP-/, "");
  const cls = capability.replace(/^solidity-/, ""); const library_class = LIBRARY_CLASS_OF[capability] ?? cls;
  const inputs = misses.filter((m) => p.addresses.includes(`W-GAP-${m.needed_capability}`) && m.route === "engine-candidate");
  const mechanisms = [...(MECHANISMS[capability] ?? [])];
  const extend = p.engine_change.kind === "extend-existing";
  const engines = p.engine_change.engines.filter((e) => EXTENSIBLE_ENGINES.has(e));
  const apex = pct(bar.apex.flagged, bar.apex.analysed);
  return {
    schema: SKELETON_SCHEMA, id: `SK-${cls}-1`, proposal: p.id, status: "draft", capability, library_class, engine_change: p.engine_change,
    incumbent: extend ? `${engines.join(" and ")} ${cls} detection as on this commit; it stays in use, unchanged, until a promotion${p.engine_change.engines.some((e) => !EXTENSIBLE_ENGINES.has(e)) ? ` (${p.engine_change.engines.filter((e) => !EXTENSIBLE_ENGINES.has(e)).join(", ")} also claims the class; it is a third-party tool and is not extended)` : ""}` : null,
    design_inputs: inputs.map((m) => ({ id: m.id, function: m.function, pragma: m.pragma, reason: m.reason, engines: m.engines })),
    mechanisms,
    metrics: [
      "F. Fixtures: for every fixture, whether the candidate raises class " + `${cls} at the fixture's function (fires) or raises nothing of that class anywhere in the file (silent).`,
      `P. Class precision: among the library vulnerable files the candidate marks with ${cls}, the share whose library class is ${library_class}. Library set: the Phase 1 scoreboard's library cells.`,
      `A. False alarms on the ${bar.controls} N-13 fixed mutation controls (${bar.source}): fixed versions where the candidate raises ${cls}, divided by those it analysed.` +
        (extend ? ` Also the extended ${engines.join("/")} claimed-class rate on the same controls, beside the incumbent's.` : ""),
      "R. Design inputs: whether each design input now fires at its labelled function. Reported, never graded (they are seen).",
    ],
    pass_rule: [
      "Every `fires` fixture fires at its function; every `silent` fixture is silent. One wrong fixture fails the candidate.",
      `Class precision P at least 50% (the default bound, eval/loop/README.md). Fewer than 5 marked files: P is reported as not measurable, and the candidate cannot pass.`,
      `False-alarm rate A no higher than APEX on the same controls (${apex}): the bar Grok set for a new producer.`,
      ...(extend ? engines.map((e) => {
        const inc = bar.incumbent[e];
        return inc ? `No regression for ${e}: its claimed-class false alarms on the controls stay at ${pct(inc.flagged, inc.analysed)} or below.` : `No regression for ${e}: its incumbent rate on the controls is not in ${bar.source}; measure it before the freeze.`;
      }) : []),
      "No item any engine counted before stops counting (the scoreboard re-scored with the candidate added).",
    ],
    universe: [
      `Synthetic fixtures under eval/brief/${`SK-${cls}-1`}/fixtures (committed before the prereg freezes; sha256 in fixtures.json).`,
      "Library set and N-13 mutation controls: stored inputs, named by sha256 in the frozen prereg.",
      "Real code: grading only on repositories not yet seen, or the held-out set through Grok. The design inputs are seen.",
    ],
    not_in_scope: ["No change to any active engine, class map or capability claim", "No promotion: that needs TSK and a blind test", "No held-out data"],
    open_questions: [
      ...(mechanisms.length ? [] : [`No mechanism is named for ${capability}: the prereg cannot freeze.`]),
      ...(extend && !engines.length ? [`${p.id} is extend-existing, but no engine that claims the class can be extended here: decide between a new engine and a third-party rule.`] : []),
      ...(library_class !== cls ? [`Dev pairs label the class \`${cls}\`; the library class is \`${library_class}\`. Precision uses the library class.`] : []),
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
  L.push("## Why the engines miss it", ...s.mechanisms.map((m) => `- ${m.id}: ${m.why_missed}`), "");
  L.push("## Fixtures", "| File | Mechanism | Role | Contract.function | Expect | Why |", "|---|---|---|---|---|---|",
    ...s.mechanisms.flatMap((m) => m.fixtures.map((f) => `| ${f.file} | ${f.mechanism} | ${f.role} | ${f.contract}.${f.function} | ${f.expect} | ${f.why} |`)), "");
  L.push("## Universe", ...s.universe.map((u) => `- ${u}`), "", "## Metrics", ...s.metrics.map((m) => `- ${m}`), "", "## Pass rule", ...s.pass_rule.map((r) => `- ${r}`), "",
    "## Not in scope", ...s.not_in_scope.map((n) => `- ${n}`), "");
  if (s.open_questions.length) L.push("## Open before the freeze", ...s.open_questions.map((q) => `- ${q}`), "");
  return `${L.join("\n")}`;
}
