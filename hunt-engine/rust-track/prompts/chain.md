# Rust chain reviewer (practice run)

Same rules as `first-pass.md` (read it: what you may read, what you must not do, proof format). A first-pass reviewer
has already written `TARGET/.hunt/claims.json` and `TARGET/.hunt/notes-first-pass.md`. Your job: find High/Medium bugs
it MISSED, especially ones that appear only when several small issues combine (a weak check plus an ordering quirk plus
a rounding edge), and bugs in code paths the first pass did not prove. Do not re-file its claims.
Name your claims `<PREFIX>-01`, ... and your proof tests `hunt_<prefix lowercase>01_...`. Write
`TARGET/.hunt/claims-<prefix lowercase>.json` (same fields) and put proofs in new test files only (never edit the
first pass's files). Reply with a short summary and rough tokens used.
v3 (9 Dec 2026): the "outside dependencies" step in `first-pass.md` applies to you too. Read the first pass's
`deps.json`, add what it left out, and write your own `deps-<prefix lowercase>.json`.

v4 (9 Dec 2026, after K2): the "v4" section of `first-pass.md` applies to you too (known issue = same root cause; a
tool finding is an eligibility note, not a drop; did-not-replay needs `observed`; every notes bullet starts with an id
or `sound:`; in-scope cross-contract calls go in deps). Your notes file follows the same rule.
