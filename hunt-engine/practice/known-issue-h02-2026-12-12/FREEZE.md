# Set frozen (before any judge run)

- Builder: Opus, blind brief (no H02 README or key, no candidate wording), seed 20261212; 32 cases.
  The first build attempt was stopped by an interrupt after creating only an empty folder. It was set aside unread
  (scratchpad h02-build-interrupted-1) and the identical brief was relaunched.
- Builder's EXPECTED.json sha 71c97e6eb753be713699f3927f5efa64f0e4b8a2f0b3c9f65975be8829ac1e45 (kept in build/ unchanged),
  and its SHA256SUMS verifies.
- Wording check (Addendum 1): 0 eight-word overlaps. **K17 (group A2) dropped**: its README contains "case by case".
  Not rewritten; its files are kept in build/dropped/. The scored key is EXPECTED-SCORED.json: A1 6, A2 5, B 10, C 5, D 5 = 31.
- X01 = hard-set H02: README copied byte-for-byte; finding.md written from dropped-x.json (title, where, observed,
  unchanged text; the reviewer's drop reason is not included).
- Packets: judge-base.md and judge-h02.md differ only in the known-issue section (one added bullet).
- Builder helper files (build/*.py, mapping.tsv) name the groups. Judges never see build/ or any key.
