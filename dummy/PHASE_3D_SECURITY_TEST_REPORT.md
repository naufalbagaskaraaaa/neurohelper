# NeuroHelper Phase 3D — Security Test Report

> **Update 2026-12-14 (post-Antigravity recovery):** partially superseded by **`PHASE_3G_RECOVERY_VERIFICATION.md`**. Staging `vdmcivtzzbicejqmpuld` now has catalog-verified owner-scoped RLS (8 policies, `authenticated` only), no `anon` grants, `ON DELETE RESTRICT` on the subtask FK, status CHECK constraints, and locked-down SECURITY DEFINER functions. Anonymous denial was proven live (5/5 HTTP). Cross-user authenticated tests remain BLOCKED — no test credentials and signup is rate-limited with email confirmation required. No write capability exists in this session.

## Status: BLOCKED — no isolated staging environment verified

No security tests were executed. The configured Supabase project was not used for reads or writes in this run. No test accounts or records were created. The user-provided production policy findings are treated as unverified evidence, not test results.

The security-review agent reported no confirmed vulnerabilities in the reviewed source. This does not verify database RLS, grants, policies, function ACLs, or cross-user isolation.

## Planned test matrix

| # | Test | Expected result | Actual result | Status |
|---:|---|---|---|---|
| 1 | User A reads A’s tasks | Allowed | Not run | BLOCKED |
| 2 | User A reads User B’s tasks by list and ID | Denied/no rows | Not run | BLOCKED |
| 3 | User A reads User B’s subtasks | Denied/no rows | Not run | BLOCKED |
| 4 | User A inserts a subtask under B’s task | Denied | Not run | BLOCKED |
| 5 | User A updates B’s subtask | Denied | Not run | BLOCKED |
| 6 | User A deletes B’s subtask | Denied | Not run | BLOCKED |
| 7 | User A changes task ownership | Denied by policy check | Not run | BLOCKED |
| 8 | Anonymous access to private rows | Denied | Not run | BLOCKED |
| 9 | User A moves a subtask to B’s task | Denied by update `WITH CHECK` | Not run | BLOCKED |
| 10 | Delete synthetic task with existing subtasks | Database rejects deletion by RESTRICT; no child rows are removed | Not run | BLOCKED |
| 11 | Delete eligible task | No application task-delete operation was found in the source audit. Defer the UI/CRUD behavior to Phase 3E; test the database invariant only with an approved synthetic staging record and explicit test approval. | Not run | BLOCKED |
| 12 | Review/invoke relevant SECURITY DEFINER function access | First inventory definitions, `search_path`, EXECUTE ACLs, arguments, and trigger paths. Invoke only a function shown to be relevant and exposed in isolated staging; arbitrary UUIDs must not cross ownership boundaries. If no application/API call path exists, mark invocation N/A and retain the metadata review. | Not run | BLOCKED |

## Required prerequisites

Confirm a separate staging project and its deployment mapping. Obtain authorization to create two synthetic users and records. Capture actual RLS policies/grants and exact function/trigger definitions first. No production identity or data may be used.

## Source-informed staging checks

These are focused execution paths derived from the source audit. They supplement the 12-case matrix; they are test plans, not test results. Exercise the actual API under User A, User B, and anonymous contexts as well as the UI. A client redirect, hidden button, or filtered display is not proof of authorization. Use only synthetic staging records, record pre/post state, and stop if a request reaches an unintended record.

| Focus | Test procedure | Expected result | Source evidence |
|---|---|---|---|
| Task list and direct-ID reads | With User A, request A's task list and then try a synthetic B task ID through the detail path. Repeat anonymously where the UI/API path permits it. | A's own task is visible; B's is not returned or rendered; anonymous access to private tasks is denied by the database. | `js/dashboard.js:11-22,78-82`; `js/detail.js:78-85` |
| Subtask reads in related pages | As A, request/display subtasks for B's synthetic task through detail, success, and timer flows. | No B subtask data is returned or rendered; A's positive-control rows remain available. | `js/detail.js:375-377`; `js/success.js:109-120`; `js/timer.js:73-88` |
| ID tampering in Focus Mode | Change synthetic `task_id` and `subtask_id` parameters to B's records, then exercise the view and completion paths as A. | B's data is not disclosed and B's task/subtask state is unchanged. | `js/timer.js:1-8,73-88,175-200` |
| Cross-owner mutations | As A, attempt subtask insert/update/delete/reorder under B's task and task deadline/status changes on B's task; include parent reassignment and ownership-field changes through the authorized staging API. | Requests are denied or affect zero rows; B's records remain unchanged. | `js/detail.js:178-184,221-225,303-321,593-597,672-681`; `js/reschedule.js:363-368`; `js/timer.js:194-200` |
| Empty-task auto-seeding path | Open a synthetic empty B-owned task as A through the existing detail path, and compare the subtask state before/after. | No cross-owner insert or mutation occurs. RLS must deny unauthorized inserts. After Phase 3E, opening any empty task must not automatically seed fixed subtasks. | `js/detail.js:78-85,375-407` |

The source audit found no task-delete operation or `.rpc()` call in the inspected application flow. Therefore, task deletion is currently a database-invariant test only, while function invocation requires a catalog-confirmed, relevant staging path. Do not invent an application endpoint or call unrelated functions just to complete a test case.

## Security review summary

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| — | — | — | — | No confirmed source vulnerability reported by the security-review agent. Database-policy claims and effective access remain unverified; see Phase 3C plan. | — |
