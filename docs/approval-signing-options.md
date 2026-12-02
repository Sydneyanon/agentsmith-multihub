# Signing research approvals without a laptop: options (2026-12-02; for owner decision, nothing built)

**What must be true.** The worker accepts a run only if the owner's Ed25519 signature covers the exact repository, commit, stages,
scope and expiry (`apps/api/src/approvals/signed.ts`). The private key must never be reachable by the API, the database, a worker, a
CI system or an AI session; otherwise a compromised API (the threat the review tested) could sign for itself. Today the only signer is
the offline CLI (`npm run approvals:sign`), which needs Node.js on a computer the owner controls.

| Option | How the owner signs | Key custody | Work needed | Main risks |
|---|---|---|---|---|
| **1. Any trusted computer, occasionally** | Run the existing CLI on a computer the owner controls (borrowed laptop, library machine is NOT acceptable) | Key file on a USB stick or password manager export | None | Needs a trusted computer each time; key file can be copied |
| **2. Terminal app on the phone** | Termux (Android) or a-Shell (iOS) running `openssl pkeyutl -sign` (Ed25519) on the statement text | Key file in the app's private storage | A short documented recipe + a verification test that openssl's signature is accepted | Phone compromise exposes the key; app availability varies |
| **3. Static signing page on the phone (WebCrypto Ed25519)** | Open a small static page (hosted separately from the API, e.g. a fixed-content static site or a local file), paste the statement, read the decoded fields (repository, commit, stages, expiry), tap Sign, paste the signature back | Non-extractable key in the browser's storage (cannot be copied out; lost if browser data is cleared; then generate a new key and update the worker's public key) | Small page + tests; no change to the worker's verification | The page must come from an origin the API cannot alter; browser storage is the custody |
| **4. Passkey / security key (WebAuthn)** | Approve with face/fingerprint on the phone, or a hardware key | Non-exportable key in the phone's secure hardware or a hardware key | Worker must verify WebAuthn assertions (P-256 or Ed25519 over authenticator data + client data) instead of raw Ed25519; a signing page on a fixed origin | Most code to add and review; strongest custody |
| ~~AI session or the hub signs~~ | — | — | — | **Rejected:** the signer would sit inside the threat model |

**Recommendation:** start with **option 3** (no change to the reviewed verification path; works on a phone; key cannot be copied),
with **option 1** as a fallback for key rotation. Consider **option 4** later if hardware-backed custody is wanted; it needs a new
independent review because it changes what the worker verifies.

**In every option:** the owner reads the decoded statement before signing (repository, 40-hex commit, stages, expiry); signatures last
24 hours by default and cannot be revoked early; the public key goes into `fly.worker.toml` (runbook step A6).
