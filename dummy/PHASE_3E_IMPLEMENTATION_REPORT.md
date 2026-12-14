# NeuroHelper Phase 3E — Implementation Report

> **Update 2026-12-14 (post-Antigravity recovery):** superseded by **`PHASE_3G_RECOVERY_VERIFICATION.md`**. The implementation described here as blocked now exists in source (frontend CRUD, RESTRICT delete handling, preview-only suggestions, status normalization, shared UI). Staging hardening migrations also exist. What is still blocked is database-side remediation: removing the signup auto-seed trigger and tightening `tasks.user_id`, because this session's database access is read-only. Production unchanged.

## Status: BLOCKED — implementation is not authorized

The master prompt explicitly states that no source-code or database changes are authorized by the current instruction. Phase 3E also requires verified staging security tests and, before editing, a Git checkpoint and source backup. Staging and security tests are not verified.

## Changes made

- Source files: none.
- Database objects or records: none.
- Migrations: none.
- Production deployment: none.

## Proposed scope after approval

- Task create/read/update/delete, with database RESTRICT rejecting deletion while subtasks exist.
- Subtask create/read/update/delete and safe reordering.
- Remove automatic fixed-step seeding. Show editable AI suggestions only as previews once Phase 4 integration exists; persist only after explicit user approval.
- Standardize task/subtask status only after a complete inventory and approved mapping.
- Enforce owner-scoped RLS and review grants/functions before any app-side write operations.

## Phase 3E implementation plan (documentation only; not executed)

This sequence is conditional. Do not start it until the separate staging environment is verified, Phase 3D tests pass, and the required change authorization is explicit.

1. **Preflight:** Record the staging project reference and deployment mapping; review the schema, grants, RLS policies, FK actions, functions/triggers, and status inventory. Resolve status mapping and the ownerless-task decision with the data owner.
2. **Change control:** After approval, create a Git checkpoint and verified source backup. Present the exact files and staging migration plan before editing. Keep production credentials and deployment settings out of scope.
3. **Staging database security:** Replace broad subtask policies with operation-specific owner-scoped policies; verify `USING` and `WITH CHECK`, grants and schema access. Change task/subtask deletion to RESTRICT. Apply status constraints only after mapping approval. Never disable RLS.
4. **Task CRUD:** Add owner-bound create/read/update/delete flows. Derive `user_id` only from the authenticated session; allowlist editable fields; handle zero-row results safely; confirm deletion and surface RESTRICT rejection.
5. **Subtask CRUD and suggestions:** Add create/read/update/delete and order updates only for subtasks under an owned task. Do not permit moving a subtask to another task. Remove automatic fixed-step seeding; show no fabricated AI output. Persist suggestions only after explicit user approval and only when a real Phase 4 provider exists.
6. **Interaction states:** Add distinct loading, empty, success, and error states; prevent duplicate submits; keep messages non-sensitive and accessible. Preserve focus, keyboard operation, reduced-motion behavior, and existing routes.
7. **Verification and rollback:** Run the Phase 3D staging security suite, the Phase 3F regression plan, JavaScript/static checks, and browser/accessibility checks. Keep migration backups and the approved status mapping. Roll back only in staging using reviewed definitions; never solve a failure by disabling RLS or applying unreviewed changes to production.

### Likely file touchpoints after authorization

| Area | Candidate files | Planned responsibility |
|---|---|---|
| Dashboard task entry/list | `dashboard.html`, `js/dashboard.js` | Task creation affordance, owned-task refresh, empty/loading/error states. |
| Task and subtask details | `detail.html`, `js/detail.js` | Task edits/restricted delete, subtask CRUD/order, no automatic seed, approval-gated preview boundary. |
| Shared controls and styling | `js/ui.js`, `styles.css` | Reuse existing dialogs/forms/notifications and preserve keyboard/focus behavior. |
| Session and adjacent flows | `js/auth.js`, `js/reschedule.js`, `js/timer.js`, `js/success.js` | Keep authentication and existing reschedule/timer/success behavior compatible; add explicit session/error handling only where authorized and required. |

## Gates before implementation

1. Establish isolated staging and complete Phase 3C inventory.
2. Execute and pass Phase 3D two-user tests in staging.
3. Obtain explicit authorization for source and staging database changes.
4. Create and verify a Git checkpoint and source backup.
5. Present a concise file/migration plan before editing.

No Phase 3E implementation has begun.
