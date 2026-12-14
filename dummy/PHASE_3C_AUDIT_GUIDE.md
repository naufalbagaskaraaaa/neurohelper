# NeuroHelper Phase 3C read-only audit guide

This package is for a Supabase project owner or authorized read-only auditor. It is designed to collect database metadata and the minimum aggregates needed for Phase 3C. It does not establish project ownership or environment by itself. The SQL statements are read-only by their direct operation, but data queries are not safe to run blindly against unknown views, foreign tables, or unreviewed RLS policy functions.

## Safety rules

- Confirm the Supabase project reference, organization, and environment in the Dashboard before running anything. Treat the configured project as production until its owner confirms otherwise.
- Do not run any statement against a project unless the owner has authorized this read-only audit. Do not run the package against production as a substitute for staging verification.
- The SQL file contains only `SELECT` and `WITH` statements. No statement directly invokes an application function, changes session configuration, accesses a sequence, takes an advisory lock, uses dynamic SQL, calls `dblink`, or accesses an external service. Catalog formatting and privilege-check functions are used only to read metadata/check privileges.
- A `SELECT` can still invoke functions indirectly through a view, foreign table, or RLS policy. Do not run section G until the data objects are confirmed to be base tables and all applicable RLS policy expressions and transitive function paths have been reviewed locally for side effects, including sequence operations, locks, temporary-object writes, and external calls. Do not run it if any called function or path is unknown.
- Use an authorized database role with read-only privileges. Do not assume the SQL Editor role is read-only. For section G, the session must additionally be established in a read-only transaction; a read-only role alone may not prevent a `SECURITY DEFINER` policy function from writing as its owner. If the client cannot guarantee a read-only transaction, do not run G. A read-only transaction does not prevent every side effect (for example sequence advancement or external calls), so reviewed function paths must also be side-effect-free. Catalog visibility and row-level security may limit results; report those limits rather than requesting elevated credentials.
- Do not send API keys, `service_role` keys, passwords, JWTs, cookies, database URLs containing passwords, or environment-variable values.
- Do not return task names, descriptions, user emails, auth records, or other user content. Status values are shared only after confirming they use a controlled, non-sensitive vocabulary; otherwise map/redact them locally. The optional ownerless-task query returns stable IDs only; prefer the aggregate and run/share IDs only if necessary and approved.
- Function definitions, trigger definitions, trigger arguments, column defaults, constraint definitions, and index definitions can contain secret-like literals or sensitive implementation details. Review them locally; do not share raw definitions/defaults/arguments. Return sanitized findings only. Do not execute function definitions or trigger functions.
- Stop if any query returns unexpected personal data or a secret. Do not share that output; tell the project owner that the result needs local review and redaction.

## How to run

1. In Supabase Dashboard, open the organization and project list. Confirm the selected project's reference, owning organization, and environment classification with the owner. Dashboard identity is required; a database query cannot prove that a project is staging or production.
2. Confirm a separate staging project or branch exists and is isolated from production. Do not create a branch/project as part of this audit. If none exists, report staging as unavailable and stop before Phase 3D.
3. Open `PHASE_3C_READONLY_AUDIT.sql` in the SQL Editor for the confirmed project. Run sections A through F first, using a role with read-only privileges. Inspect metadata outputs locally before sharing.
4. In A, confirm the objects exist as `BASE TABLE` and confirm columns/defaults locally; B is constraints and indexes, not columns. In C, review all applicable policy expressions and their transitive function paths. Do not run G if either object is a view/foreign table, if any called function/path is unknown or side-effecting, or if the status vocabulary may contain personal/sensitive content. A read-only transaction is required but is not sufficient by itself. If blocked, report that; do not adapt the queries by retrieving task content.
5. Run section G only after its preconditions are met, all transitive function paths are reviewed and side-effect-free, and the connection is confirmed to be in a read-only transaction. Do not add transaction-control statements to the audit SQL file; configure the authorized client/session separately. Interpret counts as visible to the executing role; RLS can make them incomplete. Do not use a more privileged role merely to bypass RLS unless the owner explicitly authorizes that read-only aggregate and the session is confirmed read-only.
6. Run the optional ownerless-ID query only with specific approval and only when aggregate counts are insufficient for remediation planning.
7. Return the outputs listed below, with the project reference and environment confirmation. Share sanitized text or screenshots; redact account details, secret-like values, and any unexpected user content.

The script contains a database context query, but it does not reveal the Supabase project reference, project owner, or environment. Provide those separately from the Dashboard using the project reference only.

## Query groups and output to return

| Group | Query results to return | Notes |
|---|---|---|
| A. Project/schema inventory | Database context; whether `tasks` and `subtasks` exist in `public`; all columns, types, nullability, and defaults for those tables | Pair with Dashboard confirmation of project reference, organization, environment, and staging availability. Review defaults locally and return only sanitized schema findings. |
| B. Constraints and foreign keys | Primary keys, foreign keys, unique/check/exclusion constraints, definitions, validation/deferrability, `ON DELETE` behavior, and index definitions | Confirm specifically whether the task-subtask FK is `CASCADE`, `RESTRICT`, or another action. |
| C. RLS policies | RLS enabled/forced state and every policy's roles, command, permissiveness, `USING`, and `WITH CHECK` | Include broad, duplicate, or apparently redundant policies. Do not infer safety from policy names. |
| D. Table grants | Direct/default ACL entries for `PUBLIC`, `anon`, `authenticated`, and `service_role`; effective table-privilege matrix for the named roles | The ACL query reads catalog ACLs; the matrix checks object privileges only, not schema `USAGE`, RLS filtering, or API reachability. If a role is absent, return `role_exists=false`. |
| E. SECURITY DEFINER / EXECUTE | All non-system `SECURITY DEFINER` function signatures, owners, language, settings, ACLs, definitions; direct/default EXECUTE ACL entries and effective EXECUTE privilege for named roles | Inspect source locally. Share sanitized conclusions, not raw code. “Effective EXECUTE” does not prove schema `USAGE` or API reachability. Do not invoke functions. |
| F. Triggers | All non-internal triggers outside system schemas, their table, enabled state, definition, arguments, called function, owner, security mode, settings, and function definition | Inspect definitions/arguments locally; share only sanitized findings. Identify triggers on `auth.users` and any task/subtask seeding path. Do not execute a trigger function. |
| G. Status/integrity aggregates | Task/subtask counts grouped by status; null/blank status and total counts; ownerless-task count; null-parent and orphan-subtask counts | Run only after the base-table, column, RLS-function, and status-vocabulary checks above. No task content is selected. Counts may be RLS-filtered. If approved and necessary, return only ownerless task IDs. |

## Statement-by-statement semantic review

The following review is static; no SQL was executed. “Direct effect” describes the statement itself. Indirect function execution is possible for section G through views, foreign tables, or RLS policy expressions, so those queries have the preconditions above.

| # | Statement | Semantic assessment | Privilege and information limits |
|---|---|---|---|
| 1 | A1 — database context | Safe metadata read. `current_database`, `current_user`, and `current_setting(..., true)` read connection context; they do not change session settings. | Requires a connection and visibility of the settings. Reveals database/role/version context, not project identity or environment. |
| 2 | A2 — table inventory | Safe metadata read from `information_schema.tables`; no application rows or application functions are queried. | Visibility depends on the role. Use `table_type` as a gate: section G requires both objects to be base tables. |
| 3 | A3 — column inventory | Safe metadata read from `information_schema.columns`; defaults are returned as expressions, not executed. | May reveal literal/default implementation details. Inspect locally and share sanitized defaults only. |
| 4 | B1 — constraints | Safe catalog read. `pg_get_constraintdef` formats catalog definitions; it does not execute constraint expressions. | Requires catalog visibility. Definitions can reveal literals/business rules; sanitize before sharing. |
| 5 | B2 — indexes | Safe metadata read from `pg_indexes`; index expressions/predicates are returned, not executed by this query. | Requires visibility. Review definitions locally and sanitize implementation details. |
| 6 | C1 — RLS state | Safe catalog read from `pg_class`/`pg_namespace`; does not evaluate policies or table rows. | Requires catalog visibility. Reports ordinary/partitioned tables only. |
| 7 | C2 — RLS policies | Safe metadata read from `pg_policies`; `USING`/`WITH CHECK` are returned as text, not evaluated here. | Requires visibility. Review policy expressions locally; any function they call is a precondition for section G. |
| 8 | D1 — table ACLs | Safe catalog read. `aclexplode`/`acldefault` decode stored/default ACL metadata; they do not execute application functions. | Requires catalog visibility. Lists direct/default ACL entries for the named grantees, not all effective role membership effects; D2 covers object-level effective privileges. |
| 9 | D2 — effective table privileges | Safe privilege check. `format` quotes identifiers and `has_table_privilege` checks privileges without modifying data or executing application functions. | Requires the objects and catalog visibility. Checks object privileges only, not schema `USAGE`, RLS, or API behavior. |
| 10 | E1 — SECURITY DEFINER inventory/definitions | Safe as a metadata/source retrieval query; `pg_get_functiondef` formats function source but does not invoke it. No dynamic SQL is executed by this statement. | Requires catalog visibility. Returns all non-system SECURITY DEFINER source, which can contain secrets or unrelated implementation details: keep raw output local and share sanitized findings only. |
| 11 | E2 — direct/default EXECUTE ACLs | Safe catalog read. `aclexplode`/`acldefault` interpret ACL metadata; no function body is invoked. | Requires catalog visibility. Shows direct/default ACL entries for PUBLIC and named roles; does not by itself establish schema access or API reachability. |
| 12 | E3 — effective EXECUTE | Safe privilege check. `has_function_privilege` checks EXECUTE for named roles; it does not invoke the target functions. | Requires catalog visibility. Report as effective EXECUTE only; it does not prove schema `USAGE` or API reachability. |
| 13 | F — triggers and called functions | Safe metadata/source retrieval. `pg_get_triggerdef` and `pg_get_functiondef` format definitions; `encode` formats trigger arguments. None invokes a trigger or called function. | Requires catalog visibility. Arguments/definitions may contain secrets; keep raw output local and share sanitized findings only. |
| 14 | G1 — status distribution | Aggregate read only if run against confirmed base tables, after reviewing applicable RLS expressions and transitive function paths, in a read-only transaction. Grouping and counting do not themselves modify data. | Requires SELECT and approved row visibility; RLS may make counts incomplete. Status values are returned, so confirm they are controlled/non-sensitive or redact/map before sharing. Read-only transaction alone is not sufficient if a called function has side effects. |
| 15 | G2 — null/blank status counts | Aggregate read only under the same section G preconditions, including a read-only transaction; `count`, `btrim`, and aggregate filters do not modify data. | Requires compatible status columns and SELECT. RLS may make counts incomplete. |
| 16 | G3 — ownerless-task count | Minimal aggregate read under the same section G preconditions, including a read-only transaction; no identifiers or task content are returned. | Requires SELECT and visibility of the intended rows; RLS may make the count incomplete. |
| 17 | G4 — null-parent subtask count | Minimal aggregate read under the same section G preconditions, including a read-only transaction; no task content is returned. | Requires SELECT and visibility of the intended rows; RLS may make the count incomplete. |
| 18 | G5 — orphan-subtask count | Aggregate read under the same section G preconditions, including a read-only transaction. `NOT EXISTS` checks parent presence; it does not modify rows. | Requires SELECT on both tables and visibility of the complete parent/child set; RLS may create false orphan counts. |
| 19 | G6 — optional ownerless task IDs | Read-only but returns stable identifiers. Use only if the aggregate is insufficient and the project owner approves sharing the minimum IDs; use a read-only transaction. | Requires SELECT and may be RLS-filtered. Do not return task names, descriptions, or other content. |

If a result set is empty, return “no rows” rather than omitting it. If access is denied, the object is missing, or a query fails, return the query group and sanitized error text without attempting permissions changes.

## Minimum access

- **Project identity and staging confirmation:** Dashboard read-only visibility is sufficient to inspect project listings; an Owner or Administrator must confirm ownership, environment classification, plan, billing, and staging isolation.
- **Database catalog and aggregates:** An authorized read-only database role is preferred. The project owner may run the SELECT-only statements if the available SQL Editor role permits them and return sanitized output. Do not request or transmit an elevated connection string or secret.
- **Application/deployment mapping:** Read-only repository/deployment settings are sufficient to compare project references and variable names/scopes. Keep values masked; project references are not credentials.

## Interpretation cautions

- A successful catalog query proves only what that database role could see at that time. It does not prove actual API behavior under anonymous or authenticated end-user sessions.
- The SQL statements make no direct sequence calls, advisory-lock calls, session configuration changes, dynamic SQL, `dblink` calls, or external-service calls. This does not rule out indirect effects from a view, foreign table, or RLS policy function. A read-only transaction does not prevent every effect, including sequence advancement or external calls; section G must remain blocked until all transitive paths are reviewed as side-effect-free and a read-only transaction is guaranteed.
- Section G counts only rows visible to the executing role. Do not treat RLS-filtered counts as database-wide totals or bypass RLS without explicit owner approval.
- A `SECURITY DEFINER` definition or ACL listing is not proof that its behavior is safe. Assess the owner, `search_path`, function body, caller-controlled parameters, trigger path, and effective EXECUTE access together.
- This package does not test RLS by impersonating users and does not create users or records. Two-user security tests require a separately approved isolated staging environment and synthetic accounts.
- Treat earlier supplied database findings as historical until compared with outputs from the confirmed project. Do not silently overwrite or “resolve” prior findings without evidence.
- The product decision remains task deletion `RESTRICT`; empty subtasks must not be automatically seeded; status standardization requires a complete inventory and approved mapping; no production change is authorized by this audit.

## Request to the project owner

Please confirm the project reference, organization, and environment in the Dashboard; confirm whether isolated staging already exists; then run the applicable query groups in `PHASE_3C_READONLY_AUDIT.sql` and return only the sanitized outputs above. Do not send credentials or create/change anything.
