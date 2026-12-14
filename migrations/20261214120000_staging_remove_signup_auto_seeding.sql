-- ============================================================================
-- NeuroHelper — Phase 3H staging migration (PRIMARY)
-- Remove the signup auto-seeding trigger
--
-- TARGET  : staging   vdmcivtzzbicejqmpuld
-- FORBIDDEN: production pnvrlmchkhkymxmpxqac
-- STATUS  : prepared for owner review — NOT EXECUTED
--
-- ---------------------------------------------------------------------------
-- IMPORTANT — privilege reality on this project (verified read-only):
--   auth.users is owned by  supabase_auth_admin
--   the SQL Editor role    postgres  is NOT a member of supabase_auth_admin
--   postgres only holds the TRIGGER privilege (enough to CREATE a trigger,
--   not enough to DROP one, because DROP TRIGGER requires table ownership)
--
--   => This file will very likely abort with the message
--      "ABORT: current role postgres does not own auth.users ..."
--      That is intended: it fails safely without changing anything.
--
--   => If it aborts, use the ownership-safe fallback instead:
--      migrations/20261214120500_staging_fallback_neutralize_seed_function.sql
--
--   Use this file only from a context that CAN drop the trigger, i.e. a
--   migration runner that applies as supabase_admin (CLI / management API),
--   or a role that owns auth.users.
-- ---------------------------------------------------------------------------
--
-- What this migration does when the role is allowed to run it
--   1. Fingerprints the database as staging and aborts otherwise.
--   2. Aborts early if the current role cannot drop the trigger.
--   3. Snapshots row counts and the auth.users trigger inventory.
--   4. Drops exactly one trigger: auth.users.seed_demo_task_after_signup.
--   5. Verifies the trigger is gone and no other trigger was touched.
--   6. Verifies auth.users / tasks / subtasks counts are unchanged.
--   7. Verifies the seed functions still exist (nothing else is dropped).
--   All of it runs in ONE transaction; any failed assertion rolls back.
--
-- Deliberately NOT done: DROP FUNCTION, DROP TABLE, TRUNCATE, DELETE, UPDATE,
-- RLS/grant/constraint/index changes. Existing users keep their data.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Staging fingerprint guard.
-- ----------------------------------------------------------------------------
do $$
declare
  v_synthetic bigint;
begin
  select count(*) into v_synthetic
  from auth.users
  where email like 'nh.staging.user.%@example.com';

  if v_synthetic = 0 then
    raise exception
      'ABORT: no nh.staging.user.%%@example.com accounts found, so this is not the verified staging project. Nothing was changed.'
      using hint = 'Never run this against production pnvrlmchkhkymxmpxqac.';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. Privilege pre-check: fail fast and safely if the trigger cannot be dropped.
-- ----------------------------------------------------------------------------
do $$
declare
  v_owner name;
  v_can   boolean;
begin
  select pg_get_userbyid(c.relowner) into v_owner
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'auth' and c.relname = 'users' and c.relkind = 'r';

  v_can := (v_owner = current_user) or pg_has_role(current_user, v_owner, 'MEMBER');

  if not v_can then
    raise exception
      'ABORT: current role % cannot drop a trigger on auth.users (table owner: %). Nothing was changed.',
      current_user, v_owner
      using hint = 'Run migrations/20261214120500_staging_fallback_neutralize_seed_function.sql instead, or run this file through a migration tool that applies as supabase_admin.';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 3. Baseline snapshot.
-- ----------------------------------------------------------------------------
create temp table nh_baseline on commit drop as
select
  (select count(*) from auth.users)                             as auth_users,
  (select count(*) from public.tasks)                           as tasks,
  (select count(*) from public.subtasks)                        as subtasks,
  (select count(*) from public.tasks where user_id is null)     as tasks_null_owner,
  (select count(*) from public.subtasks where task_id is null)  as subtasks_null_parent;

create temp table nh_triggers_before on commit drop as
select t.tgname
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'auth' and c.relname = 'users' and not t.tgisinternal;

create temp table nh_functions_before on commit drop as
select p.oid,
       p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as sig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname like 'seed_demo%';

-- ----------------------------------------------------------------------------
-- 4. The only change.
-- ----------------------------------------------------------------------------
drop trigger if exists seed_demo_task_after_signup on auth.users;

-- ----------------------------------------------------------------------------
-- 5. Verify the trigger is absent.
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname = 'users'
      and not t.tgisinternal and t.tgname = 'seed_demo_task_after_signup'
  ) then
    raise exception 'VERIFY FAILED: trigger seed_demo_task_after_signup is still present.';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 6. Verify no other auth.users trigger was accidentally removed.
-- ----------------------------------------------------------------------------
do $$
declare
  v_removed text;
begin
  select string_agg(tb.tgname, ', ') into v_removed
  from nh_triggers_before tb
  where tb.tgname <> 'seed_demo_task_after_signup'
    and not exists (
      select 1
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'auth' and c.relname = 'users'
        and not t.tgisinternal and t.tgname = tb.tgname
    );

  if v_removed is not null then
    raise exception 'VERIFY FAILED: unexpected trigger(s) removed: %', v_removed;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 7. Verify user data counts are unchanged.
-- ----------------------------------------------------------------------------
do $$
declare
  b nh_baseline;
  v_users bigint;
  v_tasks bigint;
  v_subtasks bigint;
  v_null_owner bigint;
  v_null_parent bigint;
begin
  select * into b from nh_baseline;

  select count(*) into v_users       from auth.users;
  select count(*) into v_tasks       from public.tasks;
  select count(*) into v_subtasks    from public.subtasks;
  select count(*) into v_null_owner  from public.tasks where user_id is null;
  select count(*) into v_null_parent from public.subtasks where task_id is null;

  if v_users <> b.auth_users then
    raise exception 'VERIFY FAILED: auth.users count changed % -> %', b.auth_users, v_users;
  end if;
  if v_tasks <> b.tasks then
    raise exception 'VERIFY FAILED: public.tasks count changed % -> %', b.tasks, v_tasks;
  end if;
  if v_subtasks <> b.subtasks then
    raise exception 'VERIFY FAILED: public.subtasks count changed % -> %', b.subtasks, v_subtasks;
  end if;
  if v_null_owner <> b.tasks_null_owner then
    raise exception 'VERIFY FAILED: tasks with NULL user_id changed % -> %', b.tasks_null_owner, v_null_owner;
  end if;
  if v_null_parent <> b.subtasks_null_parent then
    raise exception 'VERIFY FAILED: subtasks with NULL task_id changed % -> %', b.subtasks_null_parent, v_null_parent;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 8. Verify no seed function was dropped (this migration drops none).
--    Compares against the inventory captured before the change, so it stays
--    correct whether or not the dead seed_demo_task_for_new_user() still exists.
-- ----------------------------------------------------------------------------
do $$
declare
  v_missing text;
  v_before  bigint;
  v_after   bigint;
begin
  select count(*) into v_before from nh_functions_before;

  select count(*) into v_after
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'seed_demo%';

  if v_after <> v_before then
    raise exception 'VERIFY FAILED: seed function count changed % -> %', v_before, v_after;
  end if;

  select string_agg(b.sig, ', ') into v_missing
  from nh_functions_before b
  where not exists (select 1 from pg_proc p where p.oid = b.oid);

  if v_missing is not null then
    raise exception 'VERIFY FAILED: function(s) dropped: %', v_missing;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 9. Verification report for the SQL Editor result pane.
-- ----------------------------------------------------------------------------
select
  'signup trigger absent' as check_name,
  'absent' as expected,
  case when exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname='auth' and c.relname='users'
      and not t.tgisinternal and t.tgname='seed_demo_task_after_signup'
  ) then 'PRESENT' else 'absent' end as actual,
  case when exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname='auth' and c.relname='users'
      and not t.tgisinternal and t.tgname='seed_demo_task_after_signup'
  ) then 'FAIL' else 'PASS' end as status

union all
select 'auth.users row count', b.auth_users::text, (select count(*)::text from auth.users),
       case when b.auth_users = (select count(*) from auth.users) then 'PASS' else 'FAIL' end
from nh_baseline b

union all
select 'public.tasks row count', b.tasks::text, (select count(*)::text from public.tasks),
       case when b.tasks = (select count(*) from public.tasks) then 'PASS' else 'FAIL' end
from nh_baseline b

union all
select 'public.subtasks row count', b.subtasks::text, (select count(*)::text from public.subtasks),
       case when b.subtasks = (select count(*) from public.subtasks) then 'PASS' else 'FAIL' end
from nh_baseline b

union all
select 'tasks with NULL user_id', b.tasks_null_owner::text,
       (select count(*)::text from public.tasks where user_id is null),
       case when b.tasks_null_owner = (select count(*) from public.tasks where user_id is null)
            then 'PASS' else 'FAIL' end
from nh_baseline b;

commit;

-- ============================================================================
-- ROLLBACK
--   create trigger seed_demo_task_after_signup
--     after insert on auth.users
--     for each row execute function public.seed_demo_tasks_after_signup();
-- Restores seeding for future signups. Never rewrites existing data.
-- ============================================================================
