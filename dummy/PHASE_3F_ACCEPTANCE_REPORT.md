# NeuroHelper Phase 3F — Acceptance Report

> **Update 2026-12-14 (Phase 3H completion pass):** superseded by **`PHASE_3H_FINAL_ACCEPTANCE.md`**. Executed results: static 30/30, anonymous security 5/5, unauthenticated browser 22/22. The staging signup seeding trigger has been neutralised by the owner and verified inert, with data unchanged (2/18/68). Still BLOCKED: authenticated two-user isolation and authenticated browser flows (no test accounts, `mailer_autoconfirm=false`). Still FAIL: leaked password protection disabled.

> **Update 2026-12-14 (post-Antigravity recovery):** superseded in part by **`PHASE_3G_RECOVERY_VERIFICATION.md`**. Now PASS with real output: JavaScript syntax, HTML tag balance, duplicate-id check, selector resolution, staging-only config safety (30/30), and anonymous-access denial against staging (5/5 live HTTP). Still BLOCKED/NOT TESTED: authenticated two-user RLS, browser/keyboard/responsive runtime checks, timer/reschedule/success interaction regressions. The frontend implementation the blocked rows refer to now exists in source.

## Status: BLOCKED — no Phase 3 implementation or staging

No CRUD implementation exists from this execution, and staging security tests are blocked. The checks below are not a Phase 3 acceptance run.

| Test | Expected result | Actual result | Status |
|---|---|---|---|
| JavaScript syntax (`node --check`) | All application modules parse | Passed for all 9 JavaScript files | PASS (static check only) |
| HTML validation | All six pages validate | Not run; no validator/test harness found and dependencies were not installed | BLOCKED |
| Authentication with real users | Authenticated access behaves correctly | Not run | BLOCKED |
| Task CRUD | Owner-scoped operations and RESTRICT deletion | No implementation; not run | BLOCKED |
| Subtask CRUD and approval flow | Owner-scoped edits/deletes; suggestions not persisted without approval | No implementation; not run | BLOCKED |
| RLS/API two-user tests | Cross-user/anonymous access denied | No staging or test users; not run | BLOCKED |
| Accessibility and responsive browser checks | Keyboard, focus, mobile/tablet/desktop behavior verified | Not run | BLOCKED |
| Timer, rescheduling, dashboard, detail regressions | Existing interactions preserved | Not run in browser | BLOCKED |
| Loading/error/empty states | Distinct and usable states verified | Not run | BLOCKED |

The local pages were not opened during this run because the application is configured for the supplied Supabase project and the detail page can automatically insert fixed subtasks when opened on a task with an empty list. No browser-driven test was considered safe without staging verification.

## Detailed regression plan for a future authorized staging run

None of the cases below has been run. Use only a verified isolated staging deployment with synthetic users and records. Capture the expected and actual result for each case; mark unavailable tests BLOCKED rather than inferring a pass.

| ID | Area and scenario | Expected result |
|---|---|---|
| R1 | Sign in/out and session expiry on dashboard, detail, timer, and success routes | Protected pages handle missing/expired sessions consistently; no private rows render. |
| R2 | Dashboard: task list success, empty result, and query failure | Each state is distinct; a failed read is not shown as a successful empty list; retry remains available where designed. |
| R3 | Task create/edit with valid and invalid fields | Valid changes persist only for the current owner; invalid names/dates are rejected with clear, accessible messages. |
| R4 | Task delete with and without subtasks | Task with subtasks is rejected by RESTRICT with a clear message; eligible task deletion requires confirmation and only affects the owner’s task. |
| R5 | Subtask create/edit/delete and ordering | Changes are limited to the owned parent; invalid or duplicate submissions are handled; order stays consistent after failure/reload. |
| R6 | Empty subtask state and suggestion preview | No fixed steps or fabricated suggestions are inserted; preview is distinguishable from saved data; persistence requires explicit approval. |
| R7 | Status transitions and refresh | Only approved mapped values are written; labels and persisted values remain consistent on dashboard, detail, timer, and success pages. |
| R8 | Focus timer start/pause/complete/exit and reload | Existing timer controls and completion flow still work; unauthenticated access cannot expose private task data. |
| R9 | Rescheduling proposal, cancel, and save | No deadline changes before explicit Save; cancel preserves the original deadline; successful save updates only the owner’s task. |
| R10 | Success page completion/submission behavior | Existing submission workflow and user feedback remain intact; status semantics match the approved mapping. |
| R11 | Network/server error and duplicate-submit behavior | Errors do not become success-shaped empty states; controls prevent duplicate writes while pending; messages avoid raw sensitive server details. |
| R12 | Keyboard and screen-reader interaction for forms/dialogs | Labels, focus order, visible focus, Escape/close behavior, focus restoration, and live feedback are usable without a pointer. |
| R13 | Responsive layout and reduced motion | Dashboard, detail, timer, reschedule, and success remain usable at mobile/tablet/desktop sizes and honor reduced-motion preferences. |
| R14 | Regression of routes, navigation, and shared UI | Existing routes, sign-in flow, accessibility panel, dialogs, and navigation remain functional after CRUD changes. |
| R15 | Two-user security suite | Run all Phase 3D ownership, anonymous, update-transfer, RESTRICT, and function exposure cases; all unauthorized access is denied. |

## Acceptance decision

Phase 3 is **not accepted**. The syntax check is limited evidence and does not establish runtime correctness, authorization, database safety, accessibility conformance, or regression behavior.
