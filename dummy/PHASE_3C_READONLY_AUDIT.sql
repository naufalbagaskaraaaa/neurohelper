-- NeuroHelper Phase 3C: read-only Supabase audit package.
-- Run only after confirming the project reference and environment in the Dashboard.
-- Do not run these statements against production unless the project owner authorizes
-- this read-only audit. Never execute function bodies or perform API write tests.
-- Sections G data queries require the named tables and columns to exist.

-- A. Project/schema inventory
-- Database context only; project ownership, reference, and environment must be
-- confirmed separately in Supabase Dashboard.
SELECT current_database() AS database_name,
       current_user AS executing_role,
       current_setting('server_version') AS postgres_version,
       current_setting('cluster_name', true) AS cluster_name;

SELECT table_schema,
       table_name,
       table_type
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('tasks', 'subtasks')
ORDER BY table_name;

SELECT table_schema,
       table_name,
       column_name,
       ordinal_position,
       data_type,
       udt_name,
       is_nullable,
       column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('tasks', 'subtasks')
ORDER BY table_name, ordinal_position;

-- B. Constraints and foreign keys
SELECT n.nspname AS schema_name,
       tbl.relname AS table_name,
       c.conname AS constraint_name,
       CASE c.contype
           WHEN 'p' THEN 'PRIMARY KEY'
           WHEN 'f' THEN 'FOREIGN KEY'
           WHEN 'u' THEN 'UNIQUE'
           WHEN 'c' THEN 'CHECK'
           WHEN 'x' THEN 'EXCLUSION'
           ELSE c.contype::text
       END AS constraint_type,
       pg_get_constraintdef(c.oid, true) AS definition,
       CASE c.confdeltype
           WHEN 'a' THEN 'NO ACTION'
           WHEN 'r' THEN 'RESTRICT'
           WHEN 'c' THEN 'CASCADE'
           WHEN 'n' THEN 'SET NULL'
           WHEN 'd' THEN 'SET DEFAULT'
           ELSE NULL
       END AS foreign_key_on_delete,
       c.convalidated AS is_validated,
       c.condeferrable AS is_deferrable,
       c.condeferred AS is_initially_deferred
FROM pg_constraint AS c
JOIN pg_class AS tbl ON tbl.oid = c.conrelid
JOIN pg_namespace AS n ON n.oid = tbl.relnamespace
WHERE n.nspname = 'public'
  AND tbl.relname IN ('tasks', 'subtasks')
ORDER BY tbl.relname, c.conname;

SELECT schemaname AS schema_name,
       tablename AS table_name,
       indexname AS index_name,
       indexdef AS index_definition
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('tasks', 'subtasks')
ORDER BY tablename, indexname;

-- C. RLS policies and enabled/forced state
SELECT n.nspname AS schema_name,
       c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS rls_forced
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('tasks', 'subtasks')
  AND c.relkind IN ('r', 'p')
ORDER BY c.relname;

SELECT schemaname AS schema_name,
       tablename AS table_name,
       policyname AS policy_name,
       permissive,
       roles,
       cmd AS command,
       qual AS using_expression,
       with_check AS with_check_expression
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('tasks', 'subtasks')
ORDER BY tablename, policyname;

-- D. Table grants
-- Direct/default ACL entries for PUBLIC and the Supabase API roles.
WITH target_tables AS (
    SELECT c.oid,
           c.relname AS table_name,
           c.relowner,
           c.relacl
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname IN ('tasks', 'subtasks')
      AND c.relkind IN ('r', 'p')
),
table_acl AS (
    SELECT t.table_name,
           acl.grantee,
           acl.grantor,
           acl.privilege_type,
           acl.is_grantable
    FROM target_tables AS t
    CROSS JOIN LATERAL aclexplode(
        COALESCE(t.relacl, acldefault('r', t.relowner))
    ) AS acl
)
SELECT a.table_name,
       CASE
           WHEN a.grantee = 0 THEN 'PUBLIC'
           ELSE grantee_role.rolname
       END AS grantee,
       grantor_role.rolname AS grantor,
       a.privilege_type,
       a.is_grantable
FROM table_acl AS a
LEFT JOIN pg_roles AS grantee_role ON grantee_role.oid = a.grantee
LEFT JOIN pg_roles AS grantor_role ON grantor_role.oid = a.grantor
WHERE a.grantee = 0
   OR grantee_role.rolname IN ('anon', 'authenticated', 'service_role')
ORDER BY a.table_name, grantee, a.privilege_type;

-- This result checks effective table privileges for the named Supabase roles.
-- Run only after section A confirms both tables exist.
WITH target_tables(schema_name, table_name) AS (
    VALUES ('public', 'tasks'), ('public', 'subtasks')
),
target_roles(role_name) AS (
    VALUES ('anon'), ('authenticated'), ('service_role')
),
target_privileges(privilege_name) AS (
    VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')
)
SELECT t.table_name,
       r.role_name,
       p.privilege_name,
       CASE
           WHEN role_info.oid IS NULL THEN NULL
           ELSE has_table_privilege(
               role_info.oid,
               format('%I.%I', t.schema_name, t.table_name),
               p.privilege_name
           )
       END AS role_has_effective_privilege,
       role_info.oid IS NOT NULL AS role_exists
FROM target_tables AS t
CROSS JOIN target_roles AS r
CROSS JOIN target_privileges AS p
LEFT JOIN pg_roles AS role_info ON role_info.rolname = r.role_name
ORDER BY t.table_name, r.role_name, p.privilege_name;

-- E. SECURITY DEFINER functions and EXECUTE privileges
-- Function definitions are code metadata, not to be executed. Inspect locally;
-- redact any secret-like literals before sharing results.
SELECT n.nspname AS schema_name,
       p.oid::regprocedure AS function_signature,
       pg_get_userbyid(p.proowner) AS function_owner,
       l.lanname AS language,
       p.prosecdef AS security_definer,
       p.proconfig AS function_settings,
       p.proacl AS function_acl,
       pg_get_functiondef(p.oid) AS function_definition
FROM pg_proc AS p
JOIN pg_namespace AS n ON n.oid = p.pronamespace
JOIN pg_language AS l ON l.oid = p.prolang
WHERE p.prosecdef
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND n.nspname NOT LIKE 'pg_toast%'
ORDER BY n.nspname, p.oid::regprocedure::text;

-- Direct/default ACL entries for PUBLIC and the Supabase API roles.
WITH target_functions AS (
    SELECT p.oid,
           p.proowner,
           p.oid::regprocedure AS function_signature,
           n.nspname AS schema_name,
           p.proname AS function_name
    FROM pg_proc AS p
    JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE p.prosecdef
      AND n.nspname NOT IN ('pg_catalog', 'information_schema')
      AND n.nspname NOT LIKE 'pg_toast%'
),
function_acl AS (
    SELECT f.schema_name,
           f.function_name,
           f.function_signature,
           acl.grantee,
           acl.grantor,
           acl.privilege_type,
           acl.is_grantable
    FROM target_functions AS f
    JOIN pg_proc AS p ON p.oid = f.oid
    CROSS JOIN LATERAL aclexplode(
        COALESCE(p.proacl, acldefault('f', f.proowner))
    ) AS acl
)
SELECT a.schema_name,
       a.function_name,
       a.function_signature,
       CASE
           WHEN a.grantee = 0 THEN 'PUBLIC'
           ELSE grantee_role.rolname
       END AS grantee,
       grantor_role.rolname AS grantor,
       a.privilege_type,
       a.is_grantable
FROM function_acl AS a
LEFT JOIN pg_roles AS grantee_role ON grantee_role.oid = a.grantee
LEFT JOIN pg_roles AS grantor_role ON grantor_role.oid = a.grantor
WHERE a.privilege_type = 'EXECUTE'
  AND (
      a.grantee = 0
      OR grantee_role.rolname IN ('anon', 'authenticated', 'service_role')
  )
ORDER BY a.schema_name, a.function_signature::text, grantee;

-- Effective EXECUTE check for named roles; PUBLIC access is listed separately above.
WITH target_functions AS (
    SELECT p.oid,
           p.oid::regprocedure AS function_signature,
           n.nspname AS schema_name
    FROM pg_proc AS p
    JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE p.prosecdef
      AND n.nspname NOT IN ('pg_catalog', 'information_schema')
      AND n.nspname NOT LIKE 'pg_toast%'
),
target_roles(role_name) AS (
    VALUES ('anon'), ('authenticated'), ('service_role')
)
SELECT f.schema_name,
       f.function_signature,
       r.role_name,
       role_info.oid IS NOT NULL AS role_exists,
       CASE
           WHEN role_info.oid IS NULL THEN NULL
           ELSE has_function_privilege(role_info.oid, f.oid, 'EXECUTE')
       END AS role_has_effective_execute
FROM target_functions AS f
CROSS JOIN target_roles AS r
LEFT JOIN pg_roles AS role_info ON role_info.rolname = r.role_name
ORDER BY f.schema_name, f.function_signature::text, r.role_name;

-- F. Triggers and called functions
-- Function definitions and trigger arguments can contain secret-like literals.
-- Inspect these fields locally and do not share raw values.
SELECT n.nspname AS table_schema,
       tbl.relname AS table_name,
       t.tgname AS trigger_name,
       t.tgenabled AS enabled_state,
       pg_get_triggerdef(t.oid, true) AS trigger_definition,
       encode(t.tgargs, 'escape') AS trigger_arguments,
       p.oid::regprocedure AS called_function,
       pg_get_userbyid(p.proowner) AS function_owner,
       p.prosecdef AS function_security_definer,
       p.proconfig AS function_settings,
       pg_get_functiondef(p.oid) AS called_function_definition
FROM pg_trigger AS t
JOIN pg_class AS tbl ON tbl.oid = t.tgrelid
JOIN pg_namespace AS n ON n.oid = tbl.relnamespace
JOIN pg_proc AS p ON p.oid = t.tgfoid
WHERE NOT t.tgisinternal
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND n.nspname NOT LIKE 'pg_toast%'
ORDER BY n.nspname, tbl.relname, t.tgname;

-- G. Status distribution and minimal integrity aggregates
-- Run only after confirming A2 reports BASE TABLE for both objects, A3 confirms
-- the referenced columns, and C2's applicable RLS expressions have been locally
-- reviewed for function calls or other side effects. Views and foreign tables are
-- excluded from this data-read step. Counts are limited to rows visible to the
-- executing role; use only an authorized read-only role with approved visibility.
-- Also require the client session to be in a read-only transaction. A read-only
-- role alone may not stop a SECURITY DEFINER policy function from writing.
-- Configure that session outside this file; this file intentionally has no
-- transaction-control or session-configuration statements. A read-only transaction
-- does not prevent every effect (including sequence advancement or external calls),
-- so keep G blocked unless every transitive function path is reviewed and side-effect-free.
SELECT 'tasks' AS table_name,
       status,
       count(*) AS row_count
FROM public.tasks
GROUP BY status
UNION ALL
SELECT 'subtasks' AS table_name,
       status,
       count(*) AS row_count
FROM public.subtasks
GROUP BY status
ORDER BY table_name, status NULLS FIRST;

SELECT 'tasks' AS table_name,
       count(*) FILTER (WHERE status IS NULL) AS null_status_count,
       count(*) FILTER (WHERE status IS NOT NULL AND btrim(status) = '') AS blank_status_count,
       count(*) AS total_rows
FROM public.tasks
UNION ALL
SELECT 'subtasks' AS table_name,
       count(*) FILTER (WHERE status IS NULL) AS null_status_count,
       count(*) FILTER (WHERE status IS NOT NULL AND btrim(status) = '') AS blank_status_count,
       count(*) AS total_rows
FROM public.subtasks
ORDER BY table_name;

SELECT count(*) AS tasks_without_user_id
FROM public.tasks
WHERE user_id IS NULL;

SELECT count(*) AS subtasks_without_task_id
FROM public.subtasks
WHERE task_id IS NULL;

SELECT count(*) AS orphan_subtasks
FROM public.subtasks AS s
WHERE s.task_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1
      FROM public.tasks AS t
      WHERE t.task_id = s.task_id
  );

-- Optional, only if ownerless IDs are necessary for remediation planning and
-- the project owner approves sharing those identifiers. Never fetch task content.
SELECT task_id
FROM public.tasks
WHERE user_id IS NULL
ORDER BY task_id;
