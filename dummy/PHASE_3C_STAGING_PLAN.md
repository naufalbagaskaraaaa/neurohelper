# NeuroHelper Phase 3C — Read-only Staging Plan

## Audit status

**Partial; database-dependent work is blocked.** This report uses source inspection, repository inventory, prior read-only audit notes, and the database findings supplied in the master prompt. It does not claim the supplied production database findings were re-verified.

No database connection, project dashboard, Supabase branch listing, or authorized read-only catalog access was available in this run. No SQL or data query, write test, account creation, staging project creation, or production data access was performed. One credential-free HTTP GET to the Auth health route was used to check the configured endpoint; it returned 401 because no API key was sent.

## Project and environment evidence

### VERIFIED

- Four source modules configure the same Supabase URL; the project reference is `pnvrlmchkhkymxmpxqac`. This matches the user-supplied reference. No key or token is included here.
- Local Git shows `main` and `origin/main`. This is repository branch evidence only, not evidence about Supabase database branches.
- No local Supabase schema/migrations directory or SQL files were found in the repository inventory.
- On 2026-12-14, a credential-free `GET https://pnvrlmchkhkymxmpxqac.supabase.co/auth/v1/health` returned HTTP 401 with `UNAUTHORIZED_MISSING_API_KEY`; the response project-reference header matched the configured reference. This verifies only that the Supabase gateway responded for that reference, not Auth health or database availability.
- `Get-Command supabase` returned `SUPABASE_CLI_NOT_FOUND`; the environment-name check found no Supabase/Postgres connection variables. No Supabase management/database tool was available in the tool search.

### Historical findings from the earlier backend pre-audit — not re-verified

The earlier read-only pre-audit recorded that the configured Supabase endpoint was reachable, the Auth health endpoint returned HTTP 200, selected core task/subtask field queries returned HTTP 200, and the task-to-subtask API relationship resolved. It also reported that `tasks.updated_at` and `subtasks.deskripsi` were absent from the queried schema. These are historical observations from that earlier audit, not findings re-established in this run; schema, endpoint behavior, and environment may have changed.

That audit did not verify RLS policies, authenticated ownership isolation, constraints, or delete behavior. It found no local SQL schema/migration source to inspect. Do not treat API reachability or relationship resolution as proof of authorization or exact foreign-key delete semantics.

### UNCONFIRMED

- Whether the configured project is production, staging, or development.
- Project ownership/organization, access roles, and whether a separate staging project or Supabase branch exists.
- Deployment-to-project mapping and environment-specific configuration.
- Database schema, policies, grants, indexes, constraints, status census, and production function/trigger definitions.
- Current Auth health. The current credential-free request was rejected for missing API key; no credential-bearing health request was made.
- Whether a separate Supabase staging branch/project exists. The local Git `main` branch does not answer this.

### UNCONFIRMED — user-supplied project classification

- The master prompt identifies `NEURO_HELPER` as the production project. Independently, the configured project reference matches the supplied reference, but this run could not confirm the project name or environment in Supabase. Treat it as production and do not write to it.
- No staging project is configured in the inspected repository. This does not establish that no staging project exists elsewhere.

## Read-only query record for this run

| Query/check | Result | Classification | Limitation |
|---|---|---|---|
| Credential-free `GET /auth/v1/health` against configured reference | HTTP 401; missing API key; response identified the configured project reference | VERIFIED: gateway response only | Not an Auth health success; no user or table data queried. |
| Supabase project/branch listing | Not executed | BLOCKED | CLI absent; no authorized dashboard/management access or Supabase-specific tool available. |
| PostgreSQL catalog queries for schema, constraints, policies, grants, functions, triggers, indexes | Not executed | BLOCKED | No authorized read-only database connection/tool supplied. |
| Status distribution, orphan count, ownerless task inspection | Not executed | BLOCKED | No production rows were queried; the ownerless task was not read. |
| API table reads using the browser key | Not executed | BLOCKED by safety choice | The reported broad `anon` policies could expose task/subtask content; no potentially private production data was requested. |

No SQL was run. No API key, JWT, password, cookie, or secret is recorded in this plan.

### Semantic review of the read-only audit package — 2026-12-14

`PHASE_3C_READONLY_AUDIT.sql` and `PHASE_3C_AUDIT_GUIDE.md` are now the authoritative owner-review package; the older example snippets later in this plan are illustrative and are superseded by those files. A static semantic review covered all 19 statements without executing SQL.

- The table-grant inventory uses PostgreSQL catalog ACLs (`aclexplode`/`acldefault`); effective table privilege checks remain a separate query.
- Function and trigger source/argument outputs are for local review only. Share sanitized conclusions, not raw code or defaults.
- Section G is gated on confirming base tables, reviewing applicable RLS expressions and transitive function paths for indirect calls/side effects, confirming a controlled status vocabulary, using an authorized read-only role, and establishing a read-only transaction. A read-only transaction does not prevent every effect, including sequence advancement or external side effects. Its counts may be RLS-filtered.
- Static validation confirmed 19 statements start with `SELECT` or `WITH`, every `WITH` has a top-level `SELECT`, and the guide documents all 19 individually. No SQL was run, no database was accessed, and no database or application configuration was changed.

**Disposition:** SAFE TO SUBMIT FOR OWNER REVIEW; NOT AUTHORIZED FOR EXECUTION. The owner must satisfy the guide's pre-run checks before running any data query, especially section G.

## Owner review handoff — no execution authorization

### Short owner checklist

- [ ] Confirm the project reference and owning organization in Supabase Dashboard; do not identify a project by URL alone.
- [ ] Have the project owner explicitly classify the environment as staging or production. Treat it as production until confirmed. Confirm staging is separate and isolated before any Phase 3D test.
- [ ] Confirm the query executor has read-only privileges. Do not send credentials or elevate privileges to make a query work.
- [ ] Review policy expressions, `SECURITY DEFINER` functions, trigger definitions/arguments, and any referenced functions locally. Do not share raw source or secret-like literals.
- [ ] Before section G, confirm both relations are base tables, required columns/types exist, relevant RLS expressions and transitive function paths have been reviewed as side-effect-free, statuses are a controlled non-sensitive vocabulary, the role's row visibility is understood, and the client session is in a read-only transaction.
- [ ] If any check is unknown, stop and mark the affected query BLOCKED. Do not use production as a substitute for staging.

### Query groups for owner consideration

| Group | Owner review category | Handling |
|---|---|---|
| A–F | Metadata/catalog inventory: connection context, tables/columns, constraints/indexes, RLS, grants, function ACLs/definitions, and triggers | May be considered for metadata review by an authorized read-only role. Review outputs locally first. Function/trigger bodies, arguments, defaults, and definitions are LOCAL-ONLY; share sanitized findings, not raw output. A–F do not prove runtime API behavior or end-user authorization. |
| G1–G5 | Status distribution and integrity aggregates | Additional safety gates apply. Run only after all section G checks above pass, in a read-only transaction. Counts may be incomplete under RLS; report the execution role's visibility and do not bypass RLS without explicit owner approval. |
| G6 | Optional ownerless task IDs | Prefer the aggregate G3. Run only if identifiers are necessary and the owner approves, in a read-only transaction; keep the IDs local unless sharing a minimum set is explicitly approved. Never retrieve task content. |

This separation means “metadata query” is not equivalent to “runtime-safe” or “proven secure.” A SELECT from a view, foreign table, or a relation with RLS can invoke functions indirectly. A read-only role alone may not prevent a SECURITY DEFINER function from writing as its owner; a read-only transaction is required for G, and unknown function/sequence/lock/external side-effect paths block the query. A read-only transaction does not prevent every side effect. Static review of SQL text cannot establish the behavior of live policies, functions, roles, or database objects.

### Sanitized audit-result template

Copy this template when returning results. Use `NOT VERIFIED` or `BLOCKED` instead of guessing. Do not include credentials, environment-variable values, raw function/trigger definitions, personal account details, task names/descriptions, or task IDs unless the optional G6 exception is approved.

```text
Project reference:
Organization confirmed: yes / no
Environment: staging / production / development / unconfirmed
Confirmation source and date:
Separate staging isolated: yes / no / not verified
Executor role name (not credentials):
Read-only privileges confirmed: yes / no / not verified

Metadata inventory (A-F):
A. Tables/columns: VERIFIED / BLOCKED / NOT VERIFIED — sanitized result:
B. Constraints/indexes: VERIFIED / BLOCKED / NOT VERIFIED — sanitized result:
C. RLS state/policies: VERIFIED / BLOCKED / NOT VERIFIED — sanitized result:
D. Direct/default ACL and effective privileges: VERIFIED / BLOCKED / NOT VERIFIED — sanitized result:
E. SECURITY DEFINER/EXECUTE: VERIFIED / BLOCKED / NOT VERIFIED — sanitized findings only:
F. Triggers/dependencies: VERIFIED / BLOCKED / NOT VERIFIED — sanitized findings only:

Section G preflight:
Both relations confirmed base tables: yes / no / not verified
Columns and compatible types confirmed: yes / no / not verified
Applicable RLS expressions and called functions reviewed: yes / no / not verified
No unreviewed side-effect path identified: yes / no / not verified
Status values confirmed controlled/non-sensitive: yes / no / not verified
Read-only transaction confirmed for section G: yes / no / not applicable
Row visibility and RLS limitations recorded: yes / no / not verified
Decision: ELIGIBLE FOR OWNER-AUTHORIZED REVIEW / BLOCKED

Aggregates (only if section G was separately authorized and all gates passed):
Status distribution: sanitized counts only
Null/blank status counts:
Ownerless task count:
Null-parent subtask count:
Orphan-subtask count:
Optional ownerless IDs: NOT RUN / withheld / approved minimum set reviewed locally

Errors or missing evidence (sanitized; no secrets):
No SQL execution / database mutation performed as part of this preparation: confirmed
```

Static validation confirms only the text structure and documented query intent. It is not evidence that the live database is safe, that runtime functions are side-effect-free, that RLS works, or that API access is isolated.

### Evidence needed

Obtain owner-authorized, read-only confirmation of the Supabase organization/project reference, intended environment, project access level, and deployment mapping. Request catalog exports or a read-only database role for schema, policy, grant, function, trigger, index, and constraint inspection. Do not use the project URL or a publishable key as proof of ownership or environment.

## Owner access and evidence request checklist

The owner may provide sanitized screenshots/exports or run the applicable queries in `PHASE_3C_READONLY_AUDIT.sql` and return outputs as directed by `PHASE_3C_AUDIT_GUIDE.md`. The older examples in this checklist are illustrative only and are superseded by that package; they are proposed, not executed. Do not send API keys, `service_role` keys, passwords, JWTs, session cookies, or password-bearing database URLs. Redact personal account details and any secret-like literals from function definitions. Do not return task titles/descriptions or other user content.

### 1. Project identity and environment

- [ ] **Information:** Confirm project name, project reference, owning organization, project role, and intended environment (`production`, `staging`, or `development`). Confirm whether the supplied label `NEURO_HELPER` is the production project.
- [ ] **Dashboard evidence:** Supabase organization project list and the project's General settings showing name/reference/organization. Owner or Administrator should explicitly confirm the environment; names/URL alone are not proof.
- [ ] **SELECT alternative:** No database SELECT proves organization ownership or environment. Provide these from the dashboard.
- [ ] **Minimum access:** Read-only project access for project identity; Owner/Administrator confirmation for organization ownership and plan/billing details. No credentials need to be shared.
- [ ] **Risk if missing:** The audit could inspect or test the wrong project or mistake production for staging.

### 2. Staging branch/project availability

- [ ] **Information:** Whether a separate Supabase project or database branch exists; its reference, parent project, current status, and whether it is isolated from production. Confirm whether it is already provisioned—do not create one for this request.
- [ ] **Dashboard evidence:** Project/organization list and Database Branching/Branches view, if enabled. A local Git branch is not Supabase staging evidence.
- [ ] **SELECT alternative:** No database SELECT can reliably list organization projects or branches. This requires dashboard/management-plane evidence.
- [ ] **Minimum access:** Read-only access to the project/branch list; Owner/Administrator may be needed to confirm organization plan, billing, or branch availability.
- [ ] **Risk if missing:** Phase 3D tests cannot run safely; using the configured project as a substitute is prohibited.
- [ ] **Cost evidence:** Owner confirms plan and available compute credits. Official pricing checked 2026-12-14 lists Preview branch Micro compute at `$0.01344/hour` (about `$9.68` for 720 active hours, before other usage); a separate Pro Micro project may add about `$10/month`, depending on credits and usage. A Free project may be `$0` if eligible, but Free has project limits/pausing and does not include branching. See the [Supabase pricing page](https://supabase.com/pricing) and [branching usage page](https://supabase.com/docs/guides/platform/manage-your-usage/branching). Do not incur these costs without approval.

### 3. Schema, constraints, indexes

- [ ] **Information:** Exact columns, types, nullability, defaults, primary/foreign keys and delete rules, checks/unique constraints, and indexes for `public.tasks` and `public.subtasks`. Include `user_id`, `task_id`, status, deadline, and ordering columns.
- [ ] **Dashboard evidence:** Database → Table Editor for columns/constraints; Database → Indexes or the SQL Editor for complete definitions.
- [ ] **SELECT-only examples:** Run only after confirming the tables exist.

```sql
SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('tasks', 'subtasks')
ORDER BY table_name, ordinal_position;

SELECT conrelid::regclass AS table_name,
       conname AS constraint_name,
       contype AS constraint_type,
       pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid IN ('public.tasks'::regclass, 'public.subtasks'::regclass)
ORDER BY table_name, conname;

SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('tasks', 'subtasks')
ORDER BY tablename, indexname;
```

- [ ] **Minimum access:** A dedicated read-only database/catalog role, or Owner/Administrator runs these read-only statements and returns sanitized results. Do not provide elevated connection credentials.
- [ ] **Risk if missing:** Migrations could duplicate or conflict with existing constraints/indexes, or preserve the reported cascade behavior contrary to RESTRICT.

### 4. RLS policies and grants

- [ ] **Information:** `relrowsecurity` and `relforcerowsecurity` for both tables; every policy's name, permissiveness, roles, command, `USING`, and `WITH CHECK`; table privileges for `PUBLIC`, `anon`, `authenticated`, and `service_role`.
- [ ] **Dashboard evidence:** Database → Table Editor → Policies for policies; use SQL Editor/catalog output for forced-RLS state and effective table grants. Return all policies, including policies that look broad or duplicate.
- [ ] **SELECT-only examples:**

```sql
SELECT n.nspname AS schema_name, c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS rls_forced
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('tasks', 'subtasks')
ORDER BY c.relname;

SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('tasks', 'subtasks')
ORDER BY tablename, policyname;

SELECT grantee, table_schema, table_name, privilege_type, is_grantable
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('tasks', 'subtasks')
  AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
ORDER BY table_name, grantee, privilege_type;
```

- [ ] **Minimum access:** Read-only database/catalog access; alternatively Owner/Administrator runs the queries and supplies results. No role changes are requested.
- [ ] **Risk if missing:** Broad permissive policies may OR with owner policies; anonymous access or UPDATE policies without `WITH CHECK` could undermine ownership. The reported subtask policy/grant findings remain historical until this evidence is supplied.

### 5. `SECURITY DEFINER` functions, EXECUTE privileges, triggers

- [ ] **Information:** Definitions, owners, `SECURITY DEFINER` flag, configured `search_path`, EXECUTE ACLs for `PUBLIC`, `anon`, and `authenticated`; triggers, timing/events, and called functions. Check especially `public.seed_demo_task_for_new_user()`, `public.seed_demo_tasks_after_signup()`, and `public.seed_demo_tasks_for_user(uuid)`.
- [ ] **Dashboard evidence:** Database → Functions and Database → Triggers. Review function settings/definition and each trigger attached to `auth.users`; redact any secret-like literals before sharing.
- [ ] **SELECT-only examples:**

```sql
SELECT p.oid::regprocedure AS function_signature,
       pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef AS security_definer,
       p.proconfig AS function_settings,
       p.proacl AS function_acl,
       pg_get_functiondef(p.oid) AS definition
FROM pg_proc AS p
JOIN pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'seed_demo_task_for_new_user',
    'seed_demo_tasks_after_signup',
    'seed_demo_tasks_for_user'
  )
ORDER BY p.oid::regprocedure::text;

SELECT routine_schema, routine_name, specific_name, grantee,
       privilege_type, is_grantable
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND routine_name IN (
    'seed_demo_task_for_new_user',
    'seed_demo_tasks_after_signup',
    'seed_demo_tasks_for_user'
  )
  AND grantee IN ('PUBLIC', 'anon', 'authenticated')
ORDER BY routine_name, specific_name, grantee, privilege_type;

SELECT t.tgname AS trigger_name,
       n.nspname AS table_schema,
       tbl.relname AS table_name,
       t.tgenabled AS enabled_state,
       pg_get_triggerdef(t.oid) AS trigger_definition,
       p.oid::regprocedure AS called_function,
       p.prosecdef AS function_security_definer,
       p.proconfig AS function_settings
FROM pg_trigger AS t
JOIN pg_class AS tbl ON tbl.oid = t.tgrelid
JOIN pg_namespace AS n ON n.oid = tbl.relnamespace
JOIN pg_proc AS p ON p.oid = t.tgfoid
WHERE NOT t.tgisinternal
  AND ((n.nspname = 'auth' AND tbl.relname = 'users')
       OR (n.nspname = 'public'
           AND p.proname IN (
             'seed_demo_task_for_new_user',
             'seed_demo_tasks_after_signup',
             'seed_demo_tasks_for_user'
           )))
ORDER BY n.nspname, tbl.relname, t.tgname;
```

- [ ] **Minimum access:** Read-only database/catalog access; otherwise Owner/Administrator runs SELECTs and returns sanitized output. Do not request function execution, credentials, or permission changes.
- [ ] **Risk if missing:** Elevated functions may be publicly executable, use unsafe search paths, trust caller-supplied UUIDs, or seed data through an unexpected signup trigger. Do not test invocation against production.

### 6. Status distribution, orphan records, ownerless tasks

- [ ] **Information:** Counts per exact task/subtask status, NULL/empty status counts, count of orphan/null-parent subtasks, count of tasks with NULL `user_id`, and—only if required for owner resolution—the IDs of ownerless tasks. Do not return titles, descriptions, emails, or other user content.
- [ ] **Dashboard evidence:** Table Editor filters and counts may help, but provide only aggregates/IDs and do not open unrelated task records.
- [ ] **SELECT-only examples:**

```sql
SELECT 'tasks' AS table_name, status, count(*) AS row_count
FROM public.tasks
GROUP BY status
UNION ALL
SELECT 'subtasks' AS table_name, status, count(*) AS row_count
FROM public.subtasks
GROUP BY status
ORDER BY table_name, status NULLS FIRST;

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
    SELECT 1 FROM public.tasks AS t WHERE t.task_id = s.task_id
  );

-- Only if the ownerless task IDs are needed for remediation planning:
SELECT task_id
FROM public.tasks
WHERE user_id IS NULL
ORDER BY task_id;
```

- [ ] **Minimum access:** Read-only SQL/catalog access or Owner/Administrator runs the aggregate queries. A data owner must decide ownership; no one should assign an owner based on guesswork.
- [ ] **Risk if missing:** Status migration could lose or misclassify records; orphan/ownerless rows could become inaccessible or be wrongly attributed. No production record should be changed during this audit.

### 7. Deployment configuration and project mapping

- [ ] **Information:** Production deployment URL/name, source branch/commit, build target, project reference used by each deployment environment, and whether a separate staging deployment targets a separate Supabase project. Confirm variable names and environment scopes only.
- [ ] **Dashboard evidence:** Read-only repository/deployment project settings showing deployment targets and environment-variable **names/scopes**. Keep all values masked; if project reference is visible in a Supabase URL, provide only the reference.
- [ ] **SELECT alternative:** No database SELECT proves which frontend deployment uses which project. Compare the deployment configuration and repository config read-only.
- [ ] **Minimum access:** Read-only repository and deployment-project access; Owner/Administrator only if required to confirm deployment ownership/settings. Do not request or reveal environment-variable values, API keys, JWTs, or passwords.
- [ ] **Risk if missing:** A future staging build could accidentally target production, or an audit could attribute results to the wrong deployment.

## What the owner should return

- [ ] Project reference, organization, environment classification, and current project role (no personal email needed).
- [ ] Whether an isolated staging project/branch already exists; plan tier and available credits only if cost estimation is needed.
- [ ] Sanitized outputs for the SELECT queries above, with no row titles/descriptions or credentials.
- [ ] Deployment-to-project mapping using project references only.
- [ ] Explicit confirmation that no staging resource or database change is being authorized by supplying this evidence.

## Additional master-prompt production findings — historical / not re-verified

The master prompt supplied the following initial production findings:

- 27 tasks and 109 subtasks; task `task_id 1` has no `user_id`; no orphan subtasks; no NULL/empty statuses.
- Task statuses: `Belum Selesai` 24 and `Terkumpul` 3. Subtask statuses: `Belum Selesai` 92 and `Selesai` 17.
- RLS enabled but not forced on both tables. Task policies described as owner-scoped. Four broad permissive subtask policies: anyone can delete, insert, or update subtasks, and public users can view subtasks. Reported effective grants include SELECT/INSERT/UPDATE/DELETE for `anon` and `authenticated` on both tables.
- Task ownership FK to `auth.users(id)` reportedly uses `ON DELETE CASCADE`; the subtask FK to tasks also reportedly uses `ON DELETE CASCADE`, conflicting with the locked product decision **RESTRICT**.
- Reported `SECURITY DEFINER` functions: `public.seed_demo_task_for_new_user()`, `public.seed_demo_tasks_after_signup()`, and `public.seed_demo_tasks_for_user(uuid)`. A trigger on `auth.users` reportedly calls `seed_demo_tasks_after_signup`.

These are **user-provided historical findings, NOT VERIFIED in this run**. No production rows or catalogs were read. The ownerless row was not inspected or changed. If the broad permissive policies and grants are accurate, they represent a serious privacy and authorization risk because permissive policies can allow access independently of owner policies. If the cascade report is accurate, it conflicts with the approved deletion rule. Treat these as urgent verification items, not current verified database facts.

## Security Definer functions and signup trigger

The repository contains no SQL definition for the named functions or trigger. The following remain **NOT VERIFIED**: function bodies, `prosecdef`, configured `search_path`, EXECUTE ACLs, caller-controlled arguments, trigger event/timing, dependencies, and whether public RPC exposure is required.

For each function, the authorized reviewer should capture its exact definition, owner, security mode, configured search path, EXECUTE privileges by role, and dependent triggers. Inspect whether caller-supplied UUIDs can select or mutate another user’s rows. Prefer deriving user identity from `auth.uid()` in invoker-scoped logic; revoke unnecessary execution only after assessing signup dependencies and testing in staging. Do not change functions, grants, or triggers as part of this audit.

## Ownerless task

The source has no special ownership recovery path. The user-supplied finding that task 1 lacks `user_id` is **NOT VERIFIED** here. Do not assign it to a user based on task title, creator inference, or convenience. In an authorized read-only catalog/data review, identify only the minimum fields needed to determine business ownership, then obtain a data-owner decision. Until resolved, keep it inaccessible to normal users under owner-scoped policies; do not copy it to staging.

## Staging options and cost estimate

No staging option was created. Costs below are estimates from Supabase’s official pricing pages checked on 2026-12-14; actual cost depends on organization plan, compute credits, branch lifetime, disk, egress, storage, and other usage.

| Option | Current published pricing signal | Estimate and caveats |
|---|---|---|
| Free separate project | Free plan lists $0, up to 2 active projects, and pausing after one week of inactivity; branching is not included on Free. | Potentially $0 if an eligible project slot exists and its limits suit temporary synthetic testing. Pausing and limited resources make it unsuitable to assume continuous staging availability. |
| Preview/database branch | No fixed branch fee; default Micro compute starts at `$0.01344/branch-hour`. | About `$9.68` for 720 active hours (30 × 24), or `$2.15` for 160 active hours, before branch egress/storage or other usage. |
| Separate project on Pro | Pro starts at `$25/month`; published pricing lists additional projects from `$10/month` on Micro compute, with compute credits affecting the invoice. | Budget around `$10/month` incremental Micro compute when the existing organization’s `$10` compute credit is already consumed; usage beyond included quotas may add cost. Confirm actual organization plan and billing before approval. |

Sources: [Supabase pricing](https://supabase.com/pricing) and [Supabase branching usage documentation](https://supabase.com/docs/guides/platform/manage-your-usage/branching). Prices and terms can change; confirm in the owner’s billing dashboard. Do not create a paid branch automatically.

## Staging setup checklist

1. Obtain user approval and have the authorized project owner designate or create a separate staging project. Do not create a Supabase branch automatically or incur cost.
2. Confirm staging project reference and deployment mapping independently from production.
3. Build from schema-only migration/source material or an approved sanitized schema export; do not copy production personal data.
4. Capture baseline schema, policy, grant, function/trigger, index, constraint, and status inventories.
5. Seed only synthetic users and records after explicit approval.
6. Verify broad subtask policies are absent and owner policies effective for both `anon` and `authenticated`.
7. Test RESTRICT task deletion, the approved status mapping, and security-definer invocation boundaries.
8. Keep staging-only credentials out of source control and production configuration.

## Two-user test plan (not run)

After isolated staging and explicit approval to create synthetic test accounts/rows:

| Case | Expected result |
|---|---|
| A reads own task/subtask; B reads own task/subtask | Allowed. |
| A reads B’s task/subtask by list and direct ID | Denied or no rows; no data disclosed. |
| A inserts a subtask under B’s task | Denied. |
| A updates/deletes B’s subtask | Denied. |
| A changes `user_id` on an owned task | Denied by `WITH CHECK`. |
| A updates a subtask’s parent to B’s task | Denied by `WITH CHECK`. |
| Anonymous reads or writes private rows | Denied. |
| Delete task with a subtask | Rejected by FK RESTRICT. |
| Delete task with no subtasks | Allowed only to owner if task-delete policy/product flow is approved. |
| Invoke each security-definer function with A/B/unknown UUIDs | No cross-user data access or mutation; only intended roles can execute. |

Test both Postgres RLS semantics and actual PostgREST/Auth behavior using synthetic data. Do not run these tests against the configured project.

## Proposed migration order (documentation only)

1. Establish staging and record a rollback baseline.
2. Inventory every exact status value and approve a complete mapping. The supplied counts are not independently verified.
3. Resolve or quarantine ownerless/null-owner rows; do not assign an owner automatically.
4. In staging, replace broad subtask policies with operation-specific owner policies; verify grants and effective access for both roles.
5. Change task-subtask FK behavior to RESTRICT; test that tasks with children cannot be deleted.
6. Apply approved status mapping, then add status/nullability constraints after preflight validation.
7. Add only validated, non-duplicate indexes and constraints.
8. Review security-definer functions and signup trigger before application integration.
9. Run two-user tests; only then request separate approval for implementation or production changes.

## Rollback strategy

- Snapshot the staging schema/policies/grants and synthetic test state before migrations.
- Keep status old-to-new mapping and a recoverable staging backup.
- Prefer additive changes and reversible migrations; do not use destructive rollback for transformed data.
- If an RLS migration fails, restore the captured policy/grant state while keeping RLS enabled. Never roll back by broadening policies or disabling RLS.
- If FK or constraint validation fails, stop and repair only synthetic staging data or revise the migration; do not relax security to make tests pass.
- Do not apply a staging rollback plan to production without separate approval and a recovery plan.

## Approval gates

Required before proceeding: authorized read-only database metadata access; project-owner confirmation of environment; approval to designate/create staging; approval to create two synthetic accounts and records; approval of status mapping; approval of staging DDL/policy changes. No production changes are authorized by this report.

## Phase 3C readiness and owner decisions

**Readiness: PARTIAL / database verification BLOCKED.** The configured project reference and credential-free gateway response are documented, but the project’s environment, staging availability, database metadata, current policies/grants, function/trigger behavior, and aggregate data findings remain unconfirmed. The historical findings are retained and are not represented as current verification.

Waiting for the project owner to:

1. Confirm the project identity, organization, environment, current plan, and deployment mapping.
2. Confirm whether an isolated staging project/branch already exists; separately approve any cost-incurring staging creation if none exists.
3. Provide the sanitized read-only evidence requested in the seven-category checklist above, or run the SELECT-only queries and return their outputs.
4. Confirm status mapping ownership and how to handle the ownerless task after reviewing only the minimum necessary identifiers.
5. Explicitly approve any later creation of synthetic test accounts/records and any staging DDL/security changes.

Until these confirmations arrive, do not access production table data, create staging resources, perform security tests, change source/database/configuration, or proceed to Phase 3D–3F.
