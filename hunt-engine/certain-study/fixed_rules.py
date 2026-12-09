"""Per-contest results of a few rules declared by meaning (not chosen by search). Post-hoc: written after the data were seen."""
import json, sys
sys.argv = ["x"]; import analyse as A
RULES = {
 "PROPOSED CERTAIN (E1-E4 + no same-root known issue + direct claim)": ["R:unmodified_code", "R:actor_unprivileged", "R:asserts_loss_or_accounting", "R:harm_not_dust", "R:not_known_both", "C:first_pass_reviewer"],
 "PROPOSED + refuter not high": ["R:unmodified_code", "R:actor_unprivileged", "R:asserts_loss_or_accounting", "R:harm_not_dust", "R:not_known_both", "C:first_pass_reviewer", "R:refuter_no_high"],
 "PROPOSED (E1-E4 + no same-root known issue)": ["R:unmodified_code", "R:actor_unprivileged", "R:asserts_loss_or_accounting", "R:harm_not_dust", "R:not_known_both"],
 "E3: unprivileged + asserts numeric loss/accounting + not dust": ["R:actor_unprivileged", "R:asserts_loss_or_accounting", "R:harm_not_dust"],
 "E4: E3 + refuter not 'high'": ["R:actor_unprivileged", "R:asserts_loss_or_accounting", "R:harm_not_dust", "R:refuter_no_high"],
 "E4p: E3 + first-pass reviewer": ["C:first_pass_reviewer", "R:actor_unprivileged", "R:asserts_loss_or_accounting", "R:harm_not_dust"],
 "E3 + public entry only": ["R:actor_unprivileged", "R:asserts_loss_or_accounting", "R:harm_not_dust", "R:public_entry_only"],
 "E3 + no in-scope mock": ["R:actor_unprivileged", "R:asserts_loss_or_accounting", "R:harm_not_dust", "R:no_inscope_mock"],
 "E3 + material+": ["R:actor_unprivileged", "R:asserts_loss_or_accounting", "R:harm_material+"],
 "today v3/v4 core: both judges VALID": ["J:both_judges_valid"],
 "either judge VALID": ["J:either_judge_valid"],
 "both judges VALID + E3": ["J:both_judges_valid", "R:actor_unprivileged", "R:asserts_loss_or_accounting", "R:harm_not_dust"],
}
out = {}
for name, ks in RULES.items():
    f = A.rule_fn(ks); tot = A.evaluate(f)
    per = {c: A.evaluate(f, [c]) for c in A.CONTESTS}
    out[name] = dict(conditions=ks, all=tot, per_contest=per)
    print(f"\n{name}: n={tot['n']} m={tot['matched']} p={tot['precision']} ci={tot['ci95']} bugs={tot['bugs']} H={tot['highs']} pay={tot['payout_share']}")
    for c, v in per.items(): print(f"   {c:20s} n={v['n']} m={v['matched']} bugs={v['per_contest'][c]['bugs']} H={v['highs']} pay={v['payout_share']}")
    ids = [(r['contest'][:8], r['id'], r['matched']) for r in A.rows if f(r) and not r['matched']]
    print("   unmatched:", ids)
json.dump(out, open(A.H / "fixed-rules.json", "w"), indent=1, default=str)
