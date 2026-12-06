# Rule /1 held-out labels: structural note (Grok b06039ef #19, decision 1b option (ii))

- **The /1 held-out `label.json` files are structurally incomplete.**
  - `pairs.ts` (/1) wrote them with `JSON.stringify(o, Object.keys(o).sort())`. An array replacer is an allow-list at every level, so the nested keys (`location`, `provenance`, `confirmation`) came out as `{}`.
  - This is proven by the B1 regression test in `scripts/calibration/pairs-2.test.ts`. It was not measured on the files.
  - `scripts/calibration/label-check-1.ts` stays in the repository, unrun. The plaintext /1 copy was deleted after Grok's receipt, and Grok will not decrypt the held-out tarball.
- **The /1 `label_sha256` values stay pinned.** They hash those incomplete records. `heldout-manifest.json` and `heldout-tarball.json` are not edited.
- **Location for any /1 number.** For any /1 held-out number, the labelled location must come from the candidate record, never from `label.json`. Grok cannot verify that record against the sealed labels, so every such number carries "location from candidate record, unverified by Grok".
- **/2 labels.** These use the fixed `canonical()` serializer (recursive key sort). Their structural check is the B1 test.
