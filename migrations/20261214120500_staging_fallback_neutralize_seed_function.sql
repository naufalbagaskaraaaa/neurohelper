-- ============================================================================
-- NeuroHelper — Phase 3H staging migration (OWNERSHIP-SAFE FALLBACK)
-- Stop signup auto-seeding by neutralizing the trigger function body
--
-- TARGET  : staging   vdmcivtzzbicejqmpuld
-- FORBIDDEN: production pnvrlmchkhkymxmpxqac
-- STATUS  : prepared for owner review — NOT EXECUTED
--
-- ---------------------------------------------------------------------------
-- WHY THIS FILE EXISTS (verified read-only on staging, 2026-12-14)
--
--   auth.users is owned by            supabase_auth_admin
--   the SQL Editor connects as        postgres
--   postgres is a member of           supabase_auth_admin?  NO
--   postgres holds TRIGGER privilege? YES  (enough to CREATE, not to DROP)
--
--   DROP TRIGGER requires ownership of the table. So the primary file
--   (20261214120000_staging_remove_signup_auto_seeding.sql) will abort with
--   "ABORT: current role postgres cannot drop a trigger on auth.users".
--
--   The trigger FUNCTION, however, is owned by  postgres  — verified:
--     public.seed_demo_tasks_after_signup()   owner=postgres   secdef=true
--   So postgres CAN replace its body.
--
--   This file therefore makes the trigger a no-op instead of removing it.
--   The trigger stays registered and fires, but does nothing: no task, no
--   subtask, no rename. The product requirement is satisfied identically —
--   a new user is NOT given demo tasks or fixed starter subtasks.
--
--   Difference to state honestly:
--     primary  => trigger gone from the catalog
--     fallback => trigger present but inert; function body returns NEW
--   If literal trigger removal is required, run the primary file through a
--   runner that applies as supabase_admin (CLI / management API).
-- ---------------------------------------------------------------------------
--
-- What this file does
--   1. Fingerprints the database as staging and aborts otherwise.
--   2. Aborts if the current role does not own the seed function.
--   3. Captures row counts and the auth.users trigger inventory.
--   4. CREATE OR REPLACE the trigger function with a no-op body, keeping
--      RETURNS trigger, SECURITY DEFINER and search_path = '' unchanged.
--   5. Asserts the body no longer inserts rows, no longer calls the seeding
--      helper, and that the security attributes are still intact.
--   6. Asserts no trigger disappeared and all counts are unchanged.
--   7. Prints a PASS/FAIL verification grid.
--   One transaction; any failed assertion rolls the whole thing back.
--
-- Deliberately NOT done: DROP TRIGGER, DROP FUNCTION, DROP TABLE, TRUNCATE,
-- DELETE, UPDATE of user data, RLS/grant/constraint/index changes.
-- Existing users keep every task and subtask they already have.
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
-- 2. Ownership pre-check for the function we are about to replace.
-- ----------------------------------------------------------------------------
do $$
declare
  v_owner name;
begin
  select pg_get_userbyid(p.proowner) into v_owner
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'seed_demo_tasks_after_signup';

  if v_owner is null then
    raise exception 'ABORT: public.seed_demo_tasks_after_signup() not found. Nothing was changed.';
  end if;

  if not ((v_owner = current_user) or pg_has_role(current_user, v_owner, 'MEMBER')) then
    raise exception
      'ABORT: current role % cannot replace public.seed_demo_tasks_after_signup() (owner: %). Nothing was changed.',
      current_user, v_owner
      using hint = 'Use the Supabase dashboard SQL Editor (role postgres), which owns this function.';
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

-- ----------------------------------------------------------------------------
-- 4. The only change: the trigger function becomes a no-op.
--    Signature, return type, SECURITY DEFINER and search_path are preserved,
--    so the existing trigger keeps working without a catalog error.
-- ----------------------------------------------------------------------------
create or replace function public.seed_demo_tasks_after_signup()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  -- Phase 3H: automatic demo seeding is disabled by product decision.
  -- New users must start with an empty dashboard; subtask suggestions stay
  -- preview-only until the user explicitly approves them in the UI.
  return new;
end;
$function$;

-- ----------------------------------------------------------------------------
-- 5. Verify the body is inert and the security attributes survived.
-- ----------------------------------------------------------------------------
do $$
declare
  v_src   text;
  v_secdef boolean;
  v_cfg   text;
begin
  select p.prosrc, p.prosecdef, coalesce(array_to_string(p.proconfig, ','), '')
    into v_src, v_secdef, v_cfg
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'seed_demo_tasks_after_signup';

  if v_src ~* '\minsert\M' then
    raise exception 'VERIFY FAILED: function body still contains INSERT.';
  end if;
  if v_src ~* 'seed_demo_tasks_for_user' then
    raise exception 'VERIFY FAILED: function body still calls seed_demo_tasks_for_user().';
  end if;
  if v_src ~* '\mupdate\M' or v_src ~* '\mdelete\M' then
    raise exception 'VERIFY FAILED: function body contains UPDATE or DELETE.';
  end if;
  if not v_secdef then
    raise exception 'VERIFY FAILED: SECURITY DEFINER was lost.';
  end if;
  if v_cfg not like '%search_path=%' then
    raise exception 'VERIFY FAILED: search_path hardening was lost (config=%).', v_cfg;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 6. Verify nothing else changed: no trigger lost, all counts identical.
-- ----------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  select string_agg(tb.tgname, ', ') into v_missing
  from nh_triggers_before tb
  where not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname = 'users'
      and not t.tgisinternal and t.tgname = tb.tgname
  );

  if v_missing is not null then
    raise exception 'VERIFY FAILED: trigger(s) disappeared: %', v_missing;
  end if;
end $$;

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
-- 7. Verification report for the SQL Editor result pane.
-- ----------------------------------------------------------------------------
select
  'trigger function no longer seeds' as check_name,
  'no INSERT/UPDATE/DELETE and no helper call' as expected,
  case when s.inert then 'inert' else 'still seeds' end as actual,
  case when s.inert then 'PASS' else 'FAIL' end as status
from (
  select not (
    p.prosrc ~* '\minsert\M'
    or p.prosrc ~* '\mupdate\M'
    or p.prosrc ~* '\mdelete\M'
    or p.prosrc ~* 'seed_demo_tasks_for_user'
  ) as inert
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'seed_demo_tasks_after_signup'
) s

union all
select 'function still SECURITY DEFINER', 'true',
       coalesce((select p.prosecdef::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                 where n.nspname='public' and p.proname='seed_demo_tasks_after_signup'), 'missing'),
       case when (select p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                  where n.nspname='public' and p.proname='seed_demo_tasks_after_signup') then 'PASS' else 'FAIL' end

union all
select 'search_path hardening intact', 'search_path=""',
       coalesce((select array_to_string(p.proconfig, ',') from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                 where n.nspname='public' and p.proname='seed_demo_tasks_after_signup'), 'missing'),
       case when (select array_to_string(p.proconfig, ',') from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                  where n.nspname='public' and p.proname='seed_demo_tasks_after_signup') like '%search_path=%'
            then 'PASS' else 'FAIL' end

union all
select 'auth.users trigger count', b.n::text,
       (select count(*)::text from pg_trigger t
        join pg_class c on c.oid=t.tgrelid
        join pg_namespace n2 on n2.oid=c.relnamespace
        where n2.nspname='auth' and c.relname='users' and not t.tgisinternal),
       case when b.n = (select count(*) from pg_trigger t
                        join pg_class c on c.oid=t.tgrelid
                        join pg_namespace n2 on n2.oid=c.relnamespace
                        where n2.nspname='auth' and c.relname='users' and not t.tgisinternal)
            then 'PASS' else 'FAIL' end
from (select count(*) as n from nh_triggers_before) b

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
from nh_baseline b;

commit;

-- ============================================================================
-- ROLLBACK — restore the original seeding body (copy from
-- supabase_migrations.schema_migrations version 20261214091347), i.e.:
--
--   create or replace function public.seed_demo_tasks_after_signup()
--   returns trigger language plpgsql security definer set search_path to ''
--   as $function$
--   begin
--     perform public.seed_demo_tasks_for_user(new.id);
--     return new;
--   end;
--   $function$;
--
-- Rolling back re-enables automatic seeding for FUTURE signups only. It never
-- recreates rows for users who signed up while seeding was off, and it never
-- touches existing tasks or subtasks.
-- ============================================================================
