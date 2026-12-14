# NeuroHelper Phase 3A — Source Audit

## Scope and method

Read-only inspection of all six HTML pages, nine JavaScript modules, `styles.css`, and `README.md`. No application page connected to Supabase was opened during this audit; no credentials were printed, no database access or SQL was performed, and no source files were changed. JavaScript syntax checks were run with `node --check` for all nine modules.

The security-review agent reported no confirmed vulnerabilities in its reviewed source. Database authorization remains outside that conclusion: the user-provided production policy findings were not independently verified.

Severity describes source risk and impact. Conditional database risks are explicitly marked as unverified, not confirmed vulnerabilities.

## Findings

| ID | Severity | Evidence | Finding and remediation |
|---|---|---|---|
| A1 | High, conditional | `detail.js:78-80,178-181,221-224,375-377,593-597,672-677`; `timer.js:73-85,195-199`; `success.js:109-119`; `dashboard.js:52-56` | Several queries and mutations scope by task/subtask IDs but not `user_id`. Their cross-user safety depends on effective RLS. Retain owner predicates in client queries where possible, and verify owner-scoped RLS for every operation before enabling CRUD. No cross-user access was tested. |
| A2 | High, conditional | `timer.js:1-4,73-85,195-199`; `success.js:97-119` | Timer does not gate entry on an authenticated session; success reads the session but continues when it is absent. Database access from these pages must be denied by RLS for anonymous users. Add consistent session handling in a later authorized change. |
| A3 | Medium | `detail.js:385-401` | Opening a task with no subtasks inserts five fixed steps automatically. This conflicts with the locked decision that AI suggestions are previews and require explicit approval. Remove automatic seeding; show an empty state until a user-approved suggestion or manual entry is saved. |
| A4 | Medium | `detail.js:567-640` | Reordering uses three separate updates and best-effort compensating updates, not one database transaction. Concurrent users or a failed rollback can leave order values inconsistent. Prefer an atomic database operation or robust conflict handling after backend design is approved. |
| A5 | Medium | `auth.js:73-119`; `detail.js:18-38,68-83` | Some auth/session and detail-page awaits handle returned errors but lack an outer catch for rejected requests. Add explicit loading/error states and catch network failures at request boundaries. |
| A6 | Medium | `detail.js:91,222,311,351,385-401,660-677`; `dashboard.js:81,270-290`; `reschedule.js:277,367`; `timer.js:196`; `success.js:125-145` | Status values are hard-coded in Indonesian across filters, writes, and rendering. Map every persisted value before standardizing, then use one shared vocabulary and preserve any required submitted workflow. |
| A7 | Low | `auth.js:1-5`; `dashboard.js:1-4`; `detail.js:1-5`; `user-profile.js:1-4` | Supabase configuration/client initialization is duplicated while other modules use the shared `getAppSupabaseClient` helper. Consolidate only after checking script order and preserving the current project configuration. Credential values are intentionally omitted from this report. |
| A8 | Low | `auth.js:95,119`; `detail.js:194-195,236-237,632`; `timer.js:87-90`; `reschedule.js:290-291,380-381` | Raw service error messages are sometimes rendered to users. Use concise, non-sensitive UI messages and retain technical details in controlled logs. |
| A9 | Informational | `README.md` feature list; `detail.js:385-401` | No LLM, reminder/notification, priority-classification, or AI-subtask service integration was found in the inspected source. The README describes task breakdown as simulation; the current fixed seed is not an AI result. Do not present these integrations as working. |

## CRUD inventory

| Resource | Read | Create | Update | Delete |
|---|---|---|---|---|
| Tasks | Dashboard, detail, success, timer context, and rescheduling reads exist. | No task insert found. | Deadline and submitted-status updates exist; task details are otherwise read-only. | No task delete found. |
| Subtasks | Dashboard, detail, timer, and success reads exist. | Manual insert and automatic fixed-step seed exist. | Completion and ordering updates exist; rename/edit is absent. | No subtask delete found. |

## Cross-cutting observations

- **Rendering/XSS:** Task content in dashboard, detail headings, timer query parameters, success, and rescheduling is assigned with `textContent`. `detail.js` builds subtask markup with `insertAdjacentHTML`, but escapes text, description, and duration through `escapeHtml` before interpolation (`detail.js:415-417,455-457,504`). Dynamic IDs are normalized and validated before the inline handlers are rendered. No confirmed XSS was identified in the inspected paths. Keep future CRUD content on DOM APIs or correctly escaped templates.
- **Authentication:** Login/sign-up and session checks are implemented (`auth.js:73-119`). Dashboard and detail check for a session, and rescheduling checks a session and filters by its user ID. Browser checks are not authorization; database policy remains mandatory.
- **Rescheduling:** The user chooses an available date/time and explicitly presses Save (`reschedule.js:342-388`). No automatic deadline update was found.
- **Loading and errors:** Pages use text placeholders and several explicit errors, but loading, empty, and error states are not consistently distinct. Dashboard can render a successful empty result separately from query errors; detail’s initial task request has no general network-exception handler.
- **Accessibility:** Pages include skip links, labels, dialog semantics, visible focus styling, reduced-motion CSS, and keyboard focus traps in the login, shared modal, and accessibility panel. These are source observations, not a WCAG conformance test. The accessibility panel and shared dialogs have separate implementations.
- **DOM/event patterns:** No duplicate database mutation listeners were found in the inspected flow. Some actions use inline HTML event handlers. A future restrictive CSP would require replacing these with `addEventListener`.
- **Deadline handling:** Detail converts a timestamp to a date-only value before updating it (`detail.js:126-127,164-180`), while rescheduling writes an ISO timestamp (`reschedule.js:363-367`). Confirm intended time-zone and precision behavior before changing deadline editing.
- **CSS:** `styles.css` defines focus-visible styles, reduced-motion overrides, responsive breakpoints, and contrast adjustments. No browser-based responsive or accessibility testing was run.

## Repository and validation

- Pages reviewed: `index.html`, `dashboard.html`, `detail.html`, `reschedule.html`, `timer.html`, `success.html`.
- Modules reviewed: `js/auth.js`, `js/dashboard.js`, `js/detail.js`, `js/reschedule.js`, `js/timer.js`, `js/success.js`, `js/ui.js`, `js/accessibility.js`, `js/user-profile.js`.
- No SQL migrations, Supabase schema directory, package manifest, or test harness was found in the repository inventory.
- **Executed:** `node --check` passed for all nine JavaScript files.
- **Not executed:** HTML validation, browser interaction, accessibility automation, live Auth checks, database/RLS tests, or any write operation.
