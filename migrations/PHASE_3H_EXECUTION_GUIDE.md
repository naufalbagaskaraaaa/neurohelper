# Phase 3H — Staging Execution Guide

**Target:** staging `vdmcivtzzbicejqmpuld` — **never** production `pnvrlmchkhkymxmpxqac`
**Status:** prepared and dry-run verified, **not executed against staging**. Owner runs it manually.

| File | Purpose | Needs |
|---|---|---|
| `20261214120000_staging_remove_signup_auto_seeding.sql` | **Primary** — drops the trigger | a role that owns `auth.users` |
| `20261214120500_staging_fallback_neutralize_seed_function.sql` | **Fallback** — makes the trigger function a no-op | a role that owns the seed function (the SQL Editor does) |

---

## Read this first: which file will work

Verified on staging, read-only:

| Fact | Value |
|---|---|
| `auth.users` owner | `supabase_auth_admin` |
| SQL Editor role | `postgres` |
| `postgres` is a member of `supabase_auth_admin`? | **no** |
| `postgres` has `TRIGGER` privilege on `auth.users`? | yes (can create, **cannot** drop) |
| `public.seed_demo_tasks_after_signup()` owner | **`postgres`** |

`DROP TRIGGER` requires ownership of the table. So the **primary will abort** when run from the SQL Editor. That abort is deliberate and harmless — it changes nothing. If you see:

```
ERROR:  ABORT: current role postgres cannot drop a trigger on auth.users
        (table owner: supabase_auth_admin). Nothing was changed.
```

…switch to the **fallback** file. It satisfies the same product requirement by emptying the trigger function body, because the SQL Editor does own that function.

Both files are protected by a staging fingerprint guard: they abort unless `nh.staging.user.%@example.com` accounts exist, so they cannot silently run against production.

---

## Path A — Fallback (works from the dashboard SQL Editor)

1. Open <https://supabase.com/dashboard/project/vdmcivtzzbicejqmpuld/sql/new>
2. Confirm the project ref in the URL is `vdmcivtzzbicejqmpuld`. If not, stop.
3. Optional baseline:

```sql
select
  (select count(*) from auth.users)                         as auth_users,
  (select count(*) from public.tasks)                       as tasks,
  (select count(*) from public.subtasks)                    as subtasks,
  (select count(*) from public.tasks where user_id is null) as tasks_null_owner;
```

Expected today: `2 | 18 | 68 | 0`.

4. Paste the whole fallback file, press **Run**.
5. Expect **7 rows, all `PASS`**:

| check_name | expected | status |
|---|---|---|
| trigger function no longer seeds | no INSERT/UPDATE/DELETE and no helper call | PASS |
| function still SECURITY DEFINER | true | PASS |
| search_path hardening intact | search_path="" | PASS |
| auth.users trigger count | unchanged | PASS |
| auth.users row count | unchanged | PASS |
| public.tasks row count | unchanged | PASS |
| public.subtasks row count | unchanged | PASS |

6. The trigger remains registered but inert. New signups get **zero** demo tasks.

## Path B — Primary (only from a runner that owns `auth.users`)

Use the Supabase CLI, a management-API migration, or any session that runs as `supabase_admin`:

```bash
supabase db push --project-ref vdmcivtzzbicejqmpuld   # or your normal staging migration flow
```

Expected result: **5 rows, all `PASS`** (trigger absent, three counts unchanged, 0 NULL owners), and the trigger is removed from the catalog. If the role is insufficient, it aborts before changing anything.

Trying the primary first from the SQL Editor is safe — it fails closed.

---

## Dry-run evidence (executed locally, 2026-12-14)

Both files were run against a throwaway `postgres:15` container that reproduces the staging privilege layout (`auth.users` owned by a separate role, SQL-Editor-equivalent role with only `TRIGGER` privilege, seed functions owned by that role, 2 synthetic staging accounts).

| Scenario | Result |
|---|---|
| Control: scaffold seeds 6 tasks on signup | confirmed (test is meaningful) |
| Primary as non-owner (SQL-Editor equivalent) | aborts with the privilege message, trigger still present → **fails closed** |
| Primary as table owner | exit 0, **5/5 PASS**, trigger gone |
| Fallback as function owner | exit 0, **7/7 PASS** |
| Fallback's first grid row before the change | `inert_before = f` → the row is sensitive, not vacuous |
| New user after fallback | **0 tasks / 0 subtasks** |
| Existing data | 30 tasks / 150 subtasks unchanged |

The dry run also caught and fixed three defects:
1. the primary hard-coded the three seed-function names, so it aborted if the dead `seed_demo_task_for_new_user()` had already been cleaned up;
2. the primary fed `pg_get_function_identity_arguments()` output (which includes parameter names) to `to_regprocedure()`, a syntax error;
3. the fallback's PASS row only looked for a literal `INSERT`, but the real staging body delegates with `perform public.seed_demo_tasks_for_user(new.id)` — so it reported `inert` before any change too. Confirmed against the live catalog (`body_has_insert=false`, `body_calls_helper=true`); the row now also tests `UPDATE`/`DELETE` and the helper call.

The current versions snapshot function OIDs before the change and compare after, and the fallback's grid row now fails on the pre-change state.

---

## Verify afterwards (independent of the migration's own checks)

```sql
-- 1a. Path A: trigger present but inert?
select p.prosrc
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'seed_demo_tasks_after_signup';
-- expected: body is only "return new;" — no INSERT, no call to seed_demo_tasks_for_user

-- 1b. Path B: trigger gone?
select t.tgname
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'auth' and c.relname = 'users' and not t.tgisinternal;
-- expected: zero rows

-- 2. Seed functions untouched
select p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname like 'seed_demo%'
order by 1;
```

### Product proof (do this once)

1. Dashboard → **Authentication → Users → Add user**, create `nh.verify.noseed@example.com` with **Auto Confirm User** on.
2. Run:

```sql
select u.email,
       (select count(*) from public.tasks t where t.user_id = u.id) as tasks,
       (select count(*) from public.subtasks s
          join public.tasks t on t.task_id = s.task_id
        where t.user_id = u.id) as subtasks
from auth.users u
where u.email = 'nh.verify.noseed@example.com';
```

Expected: **0 | 0**. Before the migration this same check returns a seeded batch.

3. Delete the verification user when done, or keep it as a fixture.

Existing synthetic users keep their old demo tasks. That is correct: the change stops future seeding and never rewrites stored data.

---

## Rollback

Path A — restore the original body (verbatim from migration `20261214091347`):

```sql
create or replace function public.seed_demo_tasks_after_signup()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  perform public.seed_demo_tasks_for_user(new.id);
  return new;
end;
$function$;
```

Path B — restore the trigger:

```sql
create trigger seed_demo_task_after_signup
  after insert on auth.users
  for each row execute function public.seed_demo_tasks_after_signup();
```

Either rollback re-enables seeding for **future** signups only. It never recreates rows for users who signed up in between, and it never touches existing tasks or subtasks.

---

## Separately proposed, not part of this migration

`proposals/20261214_proposal_task_ownership_not_null.sql` — `tasks.user_id NOT NULL` (and optionally `subtasks.task_id NOT NULL`).

Verified: both columns are nullable, **0 NULL rows and 0 orphans exist**, and RLS already prevents NULL-owned inserts through the API. So it is defense-in-depth, not a fix, and it intentionally stays out of the seeding change.

---

## After the migration

Record the actual result grid in §2 of `PHASE_3H_BLOCKER_RESOLUTION.md`. Until then the status stays **PENDING OWNER EXECUTION**.
