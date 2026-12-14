# Phase 3H — Staging Blocker Resolution

**Date:** 2026-12-14
**Target:** staging `vdmcivtzzbicejqmpuld` — production `pnvrlmchkhkymxmpxqac` never contacted
**Database mutations:** **none** (MCP access is `supabase_read_only_user`; no write tool exists)

---

## 1. Signup auto-seeding — verified findings (3H.1)

### Trigger inventory on `auth.users`

| Property | Value |
|---|---|
| Trigger name | `seed_demo_task_after_signup` |
| Definition | `AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.seed_demo_tasks_after_signup()` |
| Enabled | yes (`tgenabled = 'O'`) |
| Other non-internal triggers on `auth.users` | none |

### Call graph (verified from `pg_proc.prosrc`)

```
auth.users INSERT
  └─ seed_demo_tasks_after_signup()            SECURITY DEFINER, search_path=''
       └─ seed_demo_tasks_for_user(new.id)     SECURITY DEFINER, search_path=''
            ├─ inserts 6 template tasks
            ├─ inserts 5 fixed subtasks per task
            └─ renames the pre-existing "Tugas Contoh - NeuroHelper" task
                 to "Algoritma Pemrograman"

seed_demo_task_for_new_user()                  ← DEAD CODE
     no trigger references it, no function calls it
```

### Does it create demo tasks and subtasks? **Yes.**

Two mechanisms exist, and the trigger path reaches both:
- `seed_demo_task_for_new_user()` would create 1 task + 5 fixed subtasks — but nothing calls it.
- `seed_demo_tasks_for_user(uuid)` creates 6 tasks × 5 fixed subtasks and is what the trigger actually runs.

Evidence in current staging data: 18 tasks / 68 subtasks across 2 synthetic users, both carrying 9 tasks / 34 subtasks each, including 2 rows named `Algoritma Pemrograman` produced by the rename step.

### Does any other feature depend on these functions? **No.**

| Dependency probe | Result |
|---|---|
| `pg_depend` reverse dependencies | exactly one: the trigger → `seed_demo_tasks_after_signup()` |
| Other functions whose body references `seed_demo*` | none |
| Views / materialized views referencing them | none |
| RLS policies referencing them | none |
| `pg_cron` / `pg_net` installed or jobs present | not installed, 0 jobs |
| Event triggers | none |
| Frontend calls to `rpc/seed_demo*` | none (repo-wide grep) |
| API exposure (anon) | HTTP 404 `PGRST202` — not exposed |
| EXECUTE grants | `postgres`, `service_role` only (revoked from `PUBLIC`, `anon`, `authenticated`) |

### Does removing the trigger affect existing users or records? **No.**

The trigger fires only on `auth.users` INSERT. Dropping it:
- does not delete, rename, or rewrite any existing task or subtask;
- does not change the `auth.users` row set;
- does not affect RLS, grants, constraints, or the client contract;
- does not remove the seed functions (they simply stop being invoked at signup).

Existing synthetic users keep their demo data — that is intentional. The requirement is about *new* users.

---

## 2. Migration ready for owner review (3H.2)

**Primary:** `migrations/20261214120000_staging_remove_signup_auto_seeding.sql`
**Fallback:** `migrations/20261214120500_staging_fallback_neutralize_seed_function.sql`
**Guide:** `migrations/PHASE_3H_EXECUTION_GUIDE.md`
**Status:** prepared, dry-run verified against real PostgreSQL 15, **not executed against staging**.

### What the primary contains

| Step | Action |
|---|---|
| 1 | **Staging fingerprint guard** — aborts unless `nh.staging.user.%@example.com` accounts exist, so it cannot silently run against production |
| 2 | Privilege guard — aborts before touching anything if the current role cannot drop a trigger on `auth.users` |
| 3 | Snapshots counts (`auth.users`, `tasks`, `subtasks`, NULL owners), the `auth.users` trigger inventory, and the `seed_demo%` function OIDs |
| 4 | `DROP TRIGGER IF EXISTS seed_demo_task_after_signup ON auth.users` — the only change |
| 5 | Asserts the trigger is absent |
| 6 | Asserts **no other** `auth.users` trigger disappeared |
| 7 | Asserts all five counts are unchanged |
| 8 | Asserts no `seed_demo%` function disappeared (OID comparison) |
| 9 | Returns a 5-row PASS/FAIL verification grid |

### What the fallback contains

Same guards and baseline snapshot, but the only change is `CREATE OR REPLACE FUNCTION public.seed_demo_tasks_after_signup()` with a body that just `return new;`, preserving `RETURNS trigger`, `SECURITY DEFINER` and `search_path = ''`. It then asserts the body contains no `INSERT`/`UPDATE`/`DELETE`, no call to `seed_demo_tasks_for_user()`, that the definer/search_path attributes survived, that no trigger disappeared, and that all counts are unchanged. Returns a 7-row PASS/FAIL grid.

Why both exist, and which one to run: see §2b.

Everything runs in one `begin … commit`. Any failed assertion raises and rolls back the whole thing. No `DROP FUNCTION`, no `DROP TABLE`, no `TRUNCATE`, no `DELETE`, no `UPDATE`, no schema/RLS/grant change.

Rollback (commented in both files): restore the trigger, or restore the original function body.

### Current baseline the migration will compare against

```
auth_users=2  tasks=18  subtasks=68  tasks_null_owner=0  subtasks_null_parent=0  orphan_subtasks=0
```

### Separately proposed, not included

`proposals/20261214_proposal_task_ownership_not_null.sql` — makes `tasks.user_id` (and optionally `subtasks.task_id`) `NOT NULL`.

Inspection results: `user_id` and `task_id` are both nullable today, but **0 NULL rows and 0 orphans exist**, the FK and indexes are in place, RLS `WITH CHECK` already prevents NULL-owned inserts through the API, and the client always sends `user_id` from the session. So this is defense-in-depth, **not** an exploitable gap, and it is deliberately kept out of the 3H migration.

---

## 2b. Privilege reality — why there are two migration files

A `DROP TRIGGER` requires ownership of the table, and the SQL Editor does not own `auth.users`:

| Fact | Verified value |
|---|---|
| `auth.users` owner | `supabase_auth_admin` |
| SQL Editor role | `postgres` (not superuser; `rolsuper = false`) |
| `postgres` member of `supabase_auth_admin`? | **no** (`pg_has_role` = false) |
| `postgres` holds `TRIGGER` on `auth.users`? | yes — enough to create, **not** to drop |
| `public.seed_demo_tasks_after_signup()` owner | **`postgres`** |

So:

| File | Mechanism | Runs from |
|---|---|---|
| `20261214120000_staging_remove_signup_auto_seeding.sql` (primary) | `DROP TRIGGER` | a role that owns `auth.users` (CLI / management API as `supabase_admin`) |
| `20261214120500_staging_fallback_neutralize_seed_function.sql` (fallback) | `CREATE OR REPLACE FUNCTION` with a no-op body, keeping `SECURITY DEFINER` and `search_path=''` | dashboard SQL Editor |

The primary aborts safely (`ABORT: current role postgres cannot drop a trigger on auth.users … Nothing was changed.`) rather than leaving a half-applied state. The fallback leaves the trigger registered but inert: no task, no subtask, no rename — the product requirement is met identically.

State honestly: the primary removes the trigger from the catalog; the fallback leaves it installed but harmless. A `REVOKE EXECUTE` is **not** an alternative — execute privilege on a trigger function is only checked at `CREATE TRIGGER` time, not when it fires.

### Dry-run verification (executed locally, real PostgreSQL 15)

Both files were executed against a throwaway `postgres:15` container reproducing the staging layout: `auth.users` owned by a separate role, the SQL-Editor-equivalent role non-member with only `TRIGGER` privilege, seed functions owned by that role, 2 synthetic `nh.staging.user.*` accounts.

| # | Scenario | Result |
|---|---|---|
| 1 | Control — scaffold seeds on signup before any change | 6 tasks created → the test can detect seeding |
| 2 | Primary as non-owner (SQL-Editor equivalent) | exit 3, privilege abort, trigger still present → **fails closed** |
| 3 | Primary as table owner | exit 0, **5/5 PASS**, trigger gone (0 triggers remain) |
| 4 | Fallback as function owner | exit 0, **7/7 PASS** |
| 4b | Fallback's first grid row before the change | reports `inert_before = f` → the row is sensitive, not vacuous |
| 5 | New user after fallback | **0 tasks / 0 subtasks** |
| 6 | Existing data after both runs | 30 tasks / 150 subtasks unchanged |

The dry run found three real defects, all fixed:

1. The primary hard-coded the three seed-function names, so it would have aborted on a database where the dead `seed_demo_task_for_new_user()` had already been removed. It now snapshots the `seed_demo%` function OIDs before the change and asserts none disappeared.
2. The primary passed `pg_get_function_identity_arguments()` output (which includes parameter names, e.g. `p_user_id uuid`) to `to_regprocedure()`, which is a syntax error. Removed.
3. The fallback's PASS row only tested for a literal `INSERT`. The real staging body delegates with `perform public.seed_demo_tasks_for_user(new.id)` and contains no `INSERT`, so that row reported `inert` **before** any change too — a vacuous check. Verified against the live catalog (`body_has_insert=false`, `body_calls_helper=true`). The row now also tests for `UPDATE`/`DELETE` and the helper call, and the dry run confirms it reports FAIL pre-change and PASS post-change.

Harness location: `/tmp/opencode/nh_sqlcheck/` (scaffold + runner). Nothing was installed into the project and no dependency was added.

---

## 2c. Post-execution verification (2026-12-14)

The owner ran the fallback migration in the staging SQL Editor. Read-only verification afterwards:

| Check | Observed |
|---|---|
| `seed_demo_task_after_signup` trigger | present (1) — expected for the fallback path |
| `seed_demo_tasks_after_signup()` body | `begin … return new; end;` with the Phase 3H comment |
| body calls `seed_demo_tasks_for_user` | **false** |
| body contains `INSERT`/`UPDATE`/`DELETE` | **false** |
| `prosecdef` / `proconfig` | `true` / `search_path=""` |
| seed function ACL | `postgres=X`, `service_role=X` |
| `auth.users` / `tasks` / `subtasks` | 2 / 18 / 68 — unchanged |
| migrations recorded | 5 (the fallback was run in the SQL Editor, not as a tracked migration) |
| security advisors | 0 critical, 1 warning (leaked password protection) |

Seeding is therefore inert: the trigger's only action is `return new;`, with no call to any seeding helper.

**Live signup proof: NOT TESTED.** `mailer_autoconfirm=false`, so a signup would need external email confirmation; no account was created, per instruction. To close it, create one confirmed user in the dashboard, confirm the 0/0 result, then delete it.

---

## 3. Exact manual execution steps

### Path A — dashboard SQL Editor (works today, recommended)

1. Open `https://supabase.com/dashboard/project/vdmcivtzzbicejqmpuld/sql/new`.
2. Confirm the URL project ref is `vdmcivtzzbicejqmpuld`. If it is not, stop.
3. Paste `migrations/20261214120500_staging_fallback_neutralize_seed_function.sql` in full, press **Run**.
4. Expect **7 rows, all `PASS`** (function inert, definer + search_path intact, 4 counts unchanged).
5. Run the independent verification queries in the guide (§ "Verify afterwards").
6. Product proof: add a test user with Auto Confirm, confirm it has **0 tasks / 0 subtasks**, then delete it.
7. Record the actual result grid in §2 of this document.

### Path B — primary file (only where the runner owns `auth.users`)

1. Run `migrations/20261214120000_staging_remove_signup_auto_seeding.sql` through a runner that applies as `supabase_admin`.
2. Expect **5 rows, all `PASS`** (trigger absent, 3 counts unchanged, 0 NULL owners) and zero non-internal triggers on `auth.users`.
3. Same product proof and recording steps as above.

Running the primary from the SQL Editor first is safe: it aborts before changing anything.

Full detail, troubleshooting and rollback: `migrations/PHASE_3H_EXECUTION_GUIDE.md`.

---

## 4. Auth security — leaked password protection (3H.3)

Current advisor state: **0 critical**, **1 warning** — `auth_leaked_password_protection` ("Leaked Password Protection Disabled").

### Prerequisite

Per Supabase documentation, leaked password protection is **only available on the Pro plan and above**. If staging is on the Free plan the toggle will not be available; upgrading is a billing decision for the owner, not a code change.

### Enable it

1. Open `https://supabase.com/dashboard/project/vdmcivtzzbicejqmpuld/auth/providers?provider=Email`.
2. In the **Email** provider panel, find the **Password strength / Password security** section.
3. Turn on **Prevent use of leaked passwords** (HaveIBeenPwned Pwned Passwords check).
4. While there, set **minimum password length to 8 or more** and require mixed character classes (the app's client-side minimum is currently 6 — worth aligning later).
5. Save.
6. Re-run the advisor check: `get_advisors` / the dashboard's Security Advisors page must no longer list `auth_leaked_password_protection`.

### Effect on existing users (documented behaviour)

Existing users can still sign in with their current password even if it does not meet the new requirements; they receive a weak-password error only when they next change or set a password. No user is locked out by enabling this.

No credential, key, or user secret was requested or handled at any point.

---

## 5. Two-user isolation test procedure (3H.4)

**Script:** `tests/staging_security_test.mjs` (rewritten in 3H: bidirectional, self-cleaning).
**Status:** **BLOCKED — not executed.** No credentials available; signup returns HTTP 429; `mailer_autoconfirm=false`; the DB role is read-only so no session can be seeded.

### Prepare temporary accounts

Use throwaway accounts only, e.g. `nh.test.a.<timestamp>@example.com` and `nh.test.b.<timestamp>@example.com`.
Create them in Dashboard → Authentication → Users → **Add user** with **Auto Confirm User** enabled (or via the Admin API with a service key held only by you).

### Provide credentials without leaking them

```bash
read -rsp "email A: " NH_TEST_EMAIL_A; echo
read -rsp "password A: " NH_TEST_PASSWORD_A; echo
read -rsp "email B: " NH_TEST_EMAIL_B; echo
read -rsp "password B: " NH_TEST_PASSWORD_B; echo
export NH_TEST_EMAIL_A NH_TEST_PASSWORD_A NH_TEST_EMAIL_B NH_TEST_PASSWORD_B
```

`read -s` keeps values out of shell history and out of the transcript. The script prints only masked emails (`nh.***@example.com`), never passwords or tokens.

### Run

```bash
node tests/staging_security_test.mjs auth
```

Exit codes: `0` all PASS, `1` a FAIL, `3` BLOCKED (missing credentials / sign-in refused).

### What it asserts

| Group | Assertions |
|---|---|
| Fixtures | each user creates one task + one subtask of their own (HTTP 201) |
| Read isolation | A↔B: cross-user `SELECT` by exact id returns an **empty array** (task and subtask) |
| Insert isolation | A↔B: insert a task owned by the other user → denied; insert a subtask under the other user's task → denied |
| Update isolation | A↔B: `PATCH` the other user's task / subtask → **0 rows affected** |
| Delete isolation | A↔B: `DELETE` the other user's task / subtask → **0 rows affected** |
| Integrity | after both directions, each owner's fixture still exists with its original name |
| RESTRICT | owner deleting a task that still has subtasks → 4xx with `23503` |
| Status CHECK | writing `"Belum Selesai"` → 4xx |
| RPC exposure | `seed_demo_tasks_for_user` from an authenticated token → 401/403/404 |
| Cleanup | only the ids created by this run are deleted (children first), then verified gone |

Cleanup touches **only tracked ids** created by the run. It never issues an unscoped `DELETE`, never filters by user, and never removes anything it did not create.

Expected result: 25 assertions (2 fixtures ×2, 8 cross-user ×2 directions, 2 integrity, 3 rule checks, 1 cleanup). Actual output goes into §5 status once the owner supplies credentials.

### Current runnable evidence

```
$ node tests/staging_security_test.mjs anon
Total: 5 | PASS: 5 | FAIL: 0

$ node tests/staging_security_test.mjs auth      # no credentials present
BLOCKED: missing credentials for A, B.
auth_exit=3
```

---

## 6. Browser E2E requirements (3H.5)

### Correction to Phase 3G

Phase 3G reported "no Chrome/Chromium, no Playwright/Puppeteer". That was **incomplete**. Re-inspection found:

| Component | Location | Status |
|---|---|---|
| `playwright-core@1.65.2` | `/home/naufal_bagaskara/.config/opencode/skills/unslop/node_modules/playwright-core` | present, launches |
| Chromium 159 (`chromium-1255`) | `~/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome` | present (414 MB) |
| Headless shell | `~/.cache/ms-playwright/chromium_headless_shell-1255/…/chrome-headless-shell` | present (282 MB) |
| ffmpeg | `~/.cache/ms-playwright/ffmpeg-1013/ffmpeg-linux` | present |
| Windows Chrome | `/mnt/c/Program Files/Google/Chrome/Application/chrome.exe` | present (not needed) |
| Project `package.json` / `node_modules` | — | absent |
| npm registry reachable | `npm ping` → PONG 451 ms | yes |

### Option A — zero-install (used and proven now)

Point the test at the existing driver and browser cache. **No project or global dependency is added.**

```bash
node tests/browser_smoke.mjs
# or, explicitly:
NH_PLAYWRIGHT_CORE=/home/<user>/.config/opencode/skills/unslop/node_modules/playwright-core \
  node tests/browser_smoke.mjs
```

Trade-off: it borrows another package's install, which can disappear when that skill is updated. Fine for local verification, not for CI.

### Option B — conventional project setup (proposed, **not applied**)

Adds a `package.json` and one devDependency; the browser download is already cached, so no 700 MB re-download.

```bash
npm init -y
npm i -D playwright@1.65.2        # driver only (~few MB metadata), reuses ~/.cache/ms-playwright
npx playwright --version
```

Then point the smoke test at `node_modules/playwright-core` (the resolver already prefers it) and add:

```json
"scripts": {
  "test:static": "node tests/static_checks.mjs",
  "test:security:anon": "node tests/staging_security_test.mjs anon",
  "test:security:auth": "node tests/staging_security_test.mjs auth",
  "test:browser": "node tests/browser_smoke.mjs"
}
```

No global install is required or recommended. I did **not** run `npm init` or install anything — this is a proposal awaiting your approval.

### Proven smoke result (executed)

```
Total 14 | PASS 14 | FAIL 0
```

Covers: landing page renders auth form, login trigger, skip link, document title, **no uncaught page error**; login modal opens, focus moves to the email field, Escape closes it; all five protected pages redirect an unauthenticated visitor to `index.html`; no horizontal overflow at 390 px.

Authenticated browser flows (dashboard CRUD, timer, reschedule, success) still need credentials — same blocker as §5.

---

## 7. Remaining blockers

| # | Blocker | Blocks | Unblock |
|---|---|---|---|
| ~~B1~~ | ~~No database write access~~ | — | **RESOLVED 2026-12-14:** owner executed the fallback migration; function verified inert in staging (§2c) |
| B2 | Leaked password protection disabled | Auth hardening | Owner toggles it (§4); requires Pro plan or higher |
| B3 | No test credentials; signup HTTP 429; `mailer_autoconfirm=false` | Two-user isolation suite | Create temp users with auto-confirm and run `bash tests/run_auth_isolation.sh` (§5) |
| B4 | No authenticated browser session | Dashboard/detail/timer/reschedule/success E2E | Same as B3, then extend the smoke test with a login step |
| B5 | Product decision | Removing the now-dead `seed_demo_task_for_new_user()` and the other seed functions | Separate owner decision |
| ~~B6~~ | ~~`postgres` does not own `auth.users`~~ | — | **RESOLVED:** the fallback path needs only function ownership, which the SQL Editor has |
| B7 | `mailer_autoconfirm=false` | Live signup no-seed proof | Create one confirmed user, confirm 0 tasks / 0 subtasks, then delete it |

---

## 8. Status summary

| Item | Status |
|---|---|
| 3H.1 Trigger + dependency audit | **PASS** — evidence in §1 |
| 3H.2 Staging migration (primary) | **PASS (prepared, dry-run 5/5, unexecuted on staging)** |
| 3H.2 Staging migration (fallback) | **PASS — executed by owner, verified inert in staging (§2c)** |
| New-user seeding (mechanism) | **PASS** — trigger resolves to a no-op |
| New-user seeding (live signup) | **BLOCKED** — `mailer_autoconfirm=false`, no live signup performed |
| 3H.2 Ownership NOT NULL review | **PASS (separate proposal, unexecuted)** |
| 3H.3 Auth instructions | **PASS (instructions only; toggle not changed)** |
| 3H.4 Two-user procedure | **PASS (procedure + script) / BLOCKED (execution)** |
| 3H.5 Browser tooling | **PASS** — 22/22 real Chromium assertions (extended in the 3H completion pass) |
| Static checks | **PASS** — 30/30 |
| Anonymous security | **PASS** — 5/5 |
| Phase 3H completion | **PARTIAL** — see `PHASE_3H_FINAL_ACCEPTANCE.md` |
| Production | **Unchanged** — no query, migration, deploy, commit or push |
