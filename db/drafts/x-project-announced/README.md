# DRAFT: verification level `project_announced` (first-party X announcements)

- **Status:** draft only. Not applied anywhere. Needs the owner's approval before it becomes a migration.
- **Why a schema change:** `bounty_programs.verification` is `text` with a CHECK constraint (0011) listing the allowed values, so the
  application cannot store a new level without changing it.
- **What already works without it** (branch `x-post-credibility`): first-party / third-party detection of X posts
  (`extract.ts: attributePost`), project naming from the author account or from the mentioned project, the recorded basis in
  `status_basis` and `components.credibility.why`, attachment of third-party posts to known programmes (platform link, exact name, or
  the programme's own official domain), and suggested official links for new programmes. Verification stays `social_reported` (20).
- **What lands after it is applied** (not written yet, by instruction): `resolve.ts` emits `project_announced` when a social
  observation carries `posterRole` `first_party_likely` (credibility about 40) or when the author handle is linked to the programme by
  an operator correction or an official source (confirmed, about 60); `rank.ts` gets the two scores: confirmed (60) below
  `official_stale` (75) and above `community_reported` with an official link (55), because the programme's own account is a
  first-party statement tied to it by an official source or the operator; likely (40) level with `community_reported` without an
  official link (40) and above `social_reported` (20), because the account link is inferred, not established; `api.ts` (the `verification` filter enum) and
  `apps/web/src/public-bounties.ts` (labels) get the new value.
