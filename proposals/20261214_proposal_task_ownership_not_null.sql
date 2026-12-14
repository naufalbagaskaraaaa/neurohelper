-- ============================================================================
-- NeuroHelper — PROPOSAL ONLY (do not execute with the 3H trigger migration)
-- Tighten task ownership: public.tasks.user_id -> NOT NULL
-- Optionally: public.subtasks.task_id -> NOT NULL
--
-- TARGET : staging   vdmcivtzzbicejqmpuld
-- FORBIDDEN: production pnvrlmchkhkymxmpxqac
-- STATUS : proposal — NOT EXECUTED, needs separate owner approval
--
-- Why this is a separate proposal, not part of Phase 3H:
--   It changes a schema constraint, not the signup trigger. The Phase 3H
--   migration must stay single-purpose and trivially reviewable.
--
-- Current verified state (read-only inspection, 2026-12-14):
--   public.tasks.user_id           uuid, NULLABLE, FK -> auth.users(id) ON DELETE CASCADE
--   public.subtasks.task_id        bigint, NULLABLE, FK -> tasks(task_id) ON DELETE RESTRICT
--   tasks with NULL user_id        = 0
--   subtasks with NULL task_id     = 0
--   orphan subtasks                = 0
--   indexes: tasks_pkey, idx_tasks_user_id, subtasks_pkey, idx_subtasks_task_id
--
-- Is it a security hole today?  No.
--   INSERT policy: WITH CHECK (auth.uid() = user_id) — a row cannot be created
--   with a NULL owner through the API, because NULL = auth.uid() is never true.
--   SELECT/UPDATE/DELETE policies are owner-scoped, so an ownerless row would be
--   invisible to every user. This proposal is defense-in-depth, not a fix for an
--   exploitable issue.
--
-- Dependency review before enabling this:
--   1. RLS policies reference user_id — unaffected by NOT NULL.
--   2. idx_tasks_user_id — unaffected (NULLs are indexed in btree anyway).
--   3. Client code always sends user_id from the authenticated session
--      (js/dashboard.js task insert). No client path inserts without it.
--   4. Server-side seed functions insert an explicit user_id. If the signup
--      trigger is removed by the 3H migration, they stop running at signup.
--   5. Any external/admin insert path that omits user_id would start failing.
--      Confirm none exists before enabling.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- STEP 1 — Pre-flight (read-only). Run and inspect the output first.
-- Expected: 0 | 0 | 0
-- ----------------------------------------------------------------------------
select
  (select count(*) from public.tasks where user_id is null)          as tasks_null_owner,
  (select count(*) from public.subtasks where task_id is null)       as subtasks_null_parent,
  (select count(*) from public.subtasks s
     left join public.tasks t on t.task_id = s.task_id
   where t.task_id is null)                                          as orphan_subtasks;

-- Any non-zero value above means: STOP. Decide what those rows mean before
-- constraining the column. Do not delete or guess an owner.


-- ----------------------------------------------------------------------------
-- STEP 2 — Apply (only if STEP 1 returned 0 | 0 | 0).
-- Wrap in a transaction so both changes succeed or neither does.
-- ----------------------------------------------------------------------------
begin;

alter table public.tasks
  alter column user_id set not null;

-- Optional, same evidence required (0 null, 0 orphan):
alter table public.subtasks
  alter column task_id set not null;

-- Verify the constraint is in place.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='tasks'
      and column_name='user_id' and is_nullable='YES'
  ) then
    raise exception 'VERIFY FAILED: tasks.user_id is still nullable.';
  end if;
end $$;

-- Verify no rows were lost.
select
  (select count(*) from public.tasks)    as tasks,
  (select count(*) from public.subtasks) as subtasks;

commit;


-- ----------------------------------------------------------------------------
-- STEP 3 — Application re-check after enabling
--   - Create a task from the dashboard (sends user_id from session).
--   - Add/edit/delete a subtask.
--   - Delete a task that still has subtasks -> must be rejected (RESTRICT).
-- ----------------------------------------------------------------------------


-- ----------------------------------------------------------------------------
-- ROLLBACK
--   alter table public.tasks      alter column user_id drop not null;
--   alter table public.subtasks   alter column task_id drop not null;
-- Safe to roll back: dropping NOT NULL never changes data.
-- ----------------------------------------------------------------------------
