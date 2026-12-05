# Hub deploy runbook (current; TSK #20, Grok b06039ef #22)

Deploy only items Grok has marked PASS in the council work thread. Migrations need Grok's OK, and 0050 never ships.

1. **Release line.** Merge into a worktree from `origin/main`. Then run:
   - `npm ci`
   - `npm run -s typecheck`
   - `npm test`
   - `npm run -s build`

   Then discard the test side effects: `git checkout -- apps/api/src/engine/enforcement/at-enf/result.json docs/research-runs/usx-vertical-slice/author-kit/EX01-BASELINE-PROOF.json`.
2. **Fast-forward main** to the release commit and push.
3. **Build the image layer from that exact commit:** `HUB_IMAGE_WORK=<fresh dir> HUB_RELEASE_PLAN=deploy/next-release.json scripts/hub-image.sh build`.
4. **Smoke it.**
   - Command: `scripts/hub-image.sh verify`, run as root.
   - Environment: `TEST_DATABASE_URL` pointing at a loopback Postgres, and `HUB_SMOKE_DB_CA`. The full check must pass (41/41).
5. **Push the image:** `scripts/hub-image.sh push`. It refuses a layer whose `dist/build-info.json` (read from the pushed tarball) is not HEAD.
6. **Deploy:** `fly deploy --config fly.hub.toml --image <digest> --ha=false`.
7. **Content check:** `scripts/post-deploy-check.sh <release commit>`.
   - It must print `mismatches 0`.
   - Any mismatch or unserved asset is a failed deploy: roll back to `previous.api`.
8. **Record.** Only after step 7 passes, record the release in `deploy/release.json`:
   - `approved` with the scope and checks;
   - `served_assets_sha256` from step 7;
   - `previous.api`.

**"401 on a route" and "image digest matches" never count as proof that a release is live. Only step 7 does.**

History: the batch 4 image f9e4e13b (labelled 8be2197) carried the batch 3 layer, and "401 on /hub/readiness" was taken as proof it was live. It was not live until 2f3f6d3 (fly release 34).
