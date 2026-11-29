# DRAFT migration 0049: Council (private hub chat with Claude, Grok and GPT)

- **Status:** draft only. Owner-approved to BUILD locally (2026-11-30); not approved to deploy. Number 0049 is the one
  `docs/architecture/grok-lessons-proposal.md` §4.10 reserves for the private hub chat (0046-0048 are other drafts of that proposal).
  Not in `db/migrations/`, not in `deploy/next-release.json`, never applied to production. Applied by tests, the hub demo and the
  layout check to THROWAWAY databases only (`apps/api/src/integration/drafts.ts` `applyCouncilDraft`).
- **What it adds** (no existing table is referenced or altered):
  - `council_threads` (kind `chat`|`refine`, title, `created_by = 'owner'`, `private`, limits `max_ai_streak` 1-3 and
    `max_refine_exchanges` 1-8, created_at),
  - `council_messages` (thread_id, gap-free `seq`, `author_kind` owner|claude|grok|gpt, `author_label`, `relay` direct|owner_relay,
    `credential_id`, `addressed_to[]`, `message_type` message|summary, structured `summary` jsonb, `adds`/`adds_key`, `content`
    (at most 16,000 characters / 64 KiB), `content_sha256`, `prev_chain_sha256`/`chain_sha256` (hash chain per thread), created_at),
  - `council_thread_events` (closed / reopened / stopped / kill_on / kill_off / message_rejected): thread status and the per-thread
    kill switch are the latest event,
  - `council_settings` (the global kill switch as append-only rows),
  - `council_participant_tokens` + `council_token_revocations` (scoped participant credentials: SHA-256 of the secret only),
  - view `council_thread_state`; trigger functions `council_reject_mutation`, `council_messages_guard`, `council_messages_after_summary`.
- **Database guards** (for every role, including the table owner): no UPDATE, DELETE or TRUNCATE on any Council table; seq assigned
  and checked; the hash chain and the `adds` key computed by the database; content hash and size checked; an AI message is refused while
  either kill switch is on, when the thread is not open, with a credential that is not a live token of the same participant, on a
  private thread (only the owner and Claude), as the 4th consecutive AI message of a chat thread, beyond the refine exchange limit (then
  only a summary), and for a refine turn without a new `adds`. A summary stops the thread (same transaction).
- **Code behaviour:** `apps/api/src/council/**`. Where the tables do not exist (production today) the owner routes answer 503
  `council_not_installed` (the thread list says `installed: false`) and the participant routes refuse every token.
- **Grants:** `runtime-grants.draft.json`: SELECT and INSERT on the six tables, SELECT on the view; nothing else.
- **Rollback:** `0049_council.rollback.sql` drops every Council object; the catalog is then identical to before (tested twice in a row
  in `council.integration.test.ts`). Council history is lost: export first on a non-throwaway database.
- **Tests:** `apps/api/src/integration/council.integration.test.ts` (as owner and as the restricted role), `apps/api/src/council/*.test.ts`,
  `apps/web/test/council.test.ts`, `scripts/council.test.ts`.
- **To promote it (owner decision):** move `0049_council.sql` into `db/migrations/`, the rollback into `db/rollbacks/`, merge
  `runtime-grants.draft.json` into `db/runtime-grants.json`, add 0049 to a release plan, delete this directory.
