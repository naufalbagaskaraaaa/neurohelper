# NeuroHelper Phase 3B — CRUD Implementation Specification

## Decisions that must be preserved

- Task deletion is **RESTRICT**: a task with subtasks cannot be deleted.
- Empty subtasks show AI-assisted suggestions only as previews. No automatic fixed seeding and no persistence before explicit user approval.
- Actual LLM integration belongs to Phase 4. Until then, show an empty state/manual-add path rather than fabricated suggestions.
- Task statuses are standardized only after a complete database inventory and approved mapping. Proposed values: `pending`, `in_progress`, `completed`, and `submitted` only if the existing submission workflow is retained. Subtasks use `pending` and `completed`.
- No automatic rescheduling. Keep user confirmation and clear, non-judgmental feedback.

## Data model

### Source-level expectations

The current client uses:

- `tasks`: `task_id`, `user_id`, `nama_tugas`, optional `deskripsi`, `deadline`, and `status`; `updated_at` is read optionally.
- `subtasks`: `subtask_id`, `task_id`, `nama_subtugas`, `status`, and `urutan`; description is optional in rendering.

These are source expectations, not DDL verification. The supplied production inventory states both IDs are `bigint identity` primary keys; tasks have a nullable `user_id` FK to `auth.users(id)`; subtasks have a nullable task FK currently configured with cascade. Those production claims remain unverified in this run.

### Recommended target constraints

Subject to authorized staging inspection and data validation:

- Preserve existing ID types and primary keys.
- Make task ownership non-null only after resolving the ownerless task.
- Make `subtasks.task_id` non-null only after checking for null/orphan rows.
- Enforce `tasks.user_id → auth.users(id)` and `subtasks.task_id → tasks(task_id)` with correct existing types.
- Set the subtask FK delete action to `RESTRICT`.
- Require nonblank task and subtask names. Decide maximum lengths before enforcing limits.
- Add status checks only after the full-value inventory and mapping are approved.
- Consider unique `(task_id, urutan)` only after duplicate inspection and concurrency-safe reorder design.
- Candidate indexes: `tasks(user_id, deadline)` and `subtasks(task_id, urutan)`; inspect existing indexes and query plans first.

## CRUD behavior and ownership

| Operation | Behavior | Ownership rule |
|---|---|---|
| Task list/detail read | Read only current user’s tasks; distinguish loading, empty, and error. | RLS `SELECT` requires `user_id = auth.uid()`. Add owner filters client-side as defense in depth. |
| Task create | Validate name and optional fields; set owner from the authenticated session, never from form input. | RLS `INSERT WITH CHECK` requires owner to equal `auth.uid()`. |
| Task update | Allowlist editable fields; keep task ID and owner immutable. | RLS `UPDATE USING` checks current ownership and `WITH CHECK` checks resulting ownership. |
| Task delete | Confirm deletion; allow only when there are no subtasks. Show a clear message if RESTRICT rejects it. | RLS `DELETE` checks task ownership; database FK enforces RESTRICT regardless of client behavior. |
| Subtask read/create/update/delete | Allow only against an owned parent. Updates allowlist name, status, and order; do not move a subtask between tasks. | Each policy verifies the referenced task belongs to `auth.uid()`. UPDATE checks both existing and resulting rows. |
| Suggestion preview | Phase 4 integration may return editable suggestions; user can accept, edit, or discard. | Preview is not persisted. Saving requires an explicit user action and normal owner-scoped INSERT policy. |

Use separate RLS policies per operation and the `authenticated` role. Do not assume that adding owner policies restricts existing permissive policies; inventory and resolve all existing policies and grants first. Do not provide anonymous access to private tasks/subtasks.

## Status inventory and mapping gate

The source currently compares/writes localized strings, including task `"Belum Selesai"` / `"Terkumpul"` and subtask `"Belum Selesai"` / `"Selesai"`. This is not a complete database inventory.

Provisional mapping only, pending read-only verification and product approval:

| Existing value | Proposed target | Gate |
|---|---|---|
| Task `Belum Selesai` | `pending` | Confirm all current task values and semantics. |
| Task `Terkumpul` | `submitted` | Retain only if the submission workflow remains. |
| Subtask `Belum Selesai` | `pending` | Confirm all current subtask values. |
| Subtask `Selesai` | `completed` | Confirm all current subtask values. |
| Any other, blank, or NULL value | No automatic mapping | Inventory and approve an explicit mapping before migration. |

No migration may proceed from these provisional rows alone. Capture counts per exact value, decide how task completion differs from submission, map every value, validate the post-migration counts, then add constraints.

## Validation, states, and accessibility

- Trim required names; enforce a documented maximum length in client and database. Validate dates and IDs before sending requests.
- Use loading, empty, success, and error states with retry where appropriate. Do not turn failed reads into successful empty lists.
- Disable duplicate submissions while requests are pending. Treat zero-row mutations as “not found or unavailable” without revealing another user’s records.
- Show user-safe messages; log diagnostic errors without secrets or unnecessary personal data.
- Keep keyboard focus visible, label controls, support keyboard operation, restore focus after dialogs, and announce mutation feedback through suitable live regions.
- For deletion, state that tasks containing subtasks cannot be deleted. Do not suggest an automatic cascade or silently delete children.
- For AI suggestions, visibly distinguish preview from saved subtasks and require explicit approval before insert.

## Likely source changes after authorization

- `dashboard.html` / `js/dashboard.js`: task creation entry point, task-list actions, refresh, and empty/loading/error states.
- `detail.html` / `js/detail.js`: task editing and restricted deletion; subtask edit/delete; explicit suggestion-preview integration point; remove automatic fixed seed.
- `styles.css` and existing `js/ui.js`: only if shared form, confirmation, or status patterns need refinement.
- Review current Supabase client helper and script order before consolidating the duplicated initializers. Do not change project credentials or authentication settings.

## Migration and rollback

1. Capture the staging schema, grants, policies, triggers/functions, indexes, constraints, and status inventory.
2. Resolve/quarantine the ownerless task; do not guess an owner.
3. Approve a complete status map and test it on synthetic staging rows.
4. In staging, replace broad policies with owner-scoped policies and verify effective grants/RLS before application writes.
5. Change the task-subtask FK from cascade to RESTRICT and test delete rejection with existing children.
6. Apply data normalization and constraints only after preflight checks pass; add indexes only after checking for duplicates and existing equivalents.
7. Test APIs with two synthetic users before any later production authorization request.

Keep migrations versioned and reversible where possible. Take a staging backup first. Preserve an old-to-new status mapping and recovery copy. Roll back by restoring known policy/grant definitions without disabling RLS; avoid destructive rollback of transformed data. Production deployment is a separate approval gate.

## Unresolved decisions

- Confirm whether `submitted` remains a distinct task status.
- Approve maximum lengths, task-name semantics, and whether task completion can differ from submission.
- Resolve the ownerless task through an authorized data-owner decision.
- Confirm AI suggestion provider/API, privacy boundaries, and expected preview UX in Phase 4.
- Confirm actual schema, policies, grants, and current migration history before choosing DDL.
