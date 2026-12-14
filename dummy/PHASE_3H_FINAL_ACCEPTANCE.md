# NeuroHelper — Phase 3H Final Acceptance

**Date:** 2026-12-14
**Project:** `C:\Users\Naufall\neuro_helper`
**Staging:** `vdmcivtzzbicejqmpuld` — **Production:** `pnvrlmchkhkymxmpxqac`, never contacted
**Database mutations by this session:** none (read-only role). The fallback migration was executed by the owner; this report verifies the result.

Labels: **PASS**, **FAIL**, **BLOCKED**, **NOT TESTED**, **OWNER ACTION REQUIRED**.

---

## 1. Overall status

| Workstream | Status | Basis |
|---|---|---|
| 3H.1 Signup auto-seeding audit | **PASS** | live catalog |
| 3H.2 Fallback migration executed | **PASS** | function body verified inert in staging |
| New users receive no demo data | **PASS (mechanism verified) / NOT TESTED (live signup)** | trigger has no remaining data-writing path; live signup blocked by email confirmation |
| 3H.3 Leaked password protection | **FAIL / OWNER ACTION REQUIRED** | advisor still reports it disabled |
| 3H.4 Two-user isolation executed | **BLOCKED** | no credentials; `mailer_autoconfirm=false` |
| 3H.5 Browser smoke (unauthenticated) | **PASS** | 22/22 real Chromium |
| 3H.5 Authenticated browser E2E | **BLOCKED** | no session obtainable |
| Static checks | **PASS** | 30/30 |
| Anonymous security | **PASS** | 5/5 live HTTP |
| RLS / policies / grants / constraints | **PASS** | catalog verified |
| Existing data integrity | **PASS** | 2 / 18 / 68, unchanged |
| Production | **PASS (untouched)** | no production access |

**Phase 3H overall: PARTIAL.** All agent-executable work is complete. Two acceptance criteria remain unverified because they require credentials or a dashboard toggle.

---

## 2. Signup auto-seeding — **PASS (mechanism), verified in staging**

The owner executed `migrations/20261214120500_staging_fallback_neutralize_seed_function.sql`. Verified now, read-only:

| Check | Observed | Status |
|---|---|---|
| `seed_demo_task_after_signup` trigger | present (1), registered — expected for the fallback path | PASS |
| `public.seed_demo_tasks_after_signup()` body | `begin -- Phase 3H: automatic demo seeding is disabled by product decision. return new; end;` | PASS |
| Body calls `seed_demo_tasks_for_user` | **false** | PASS |
| Body contains `INSERT`/`UPDATE`/`DELETE` | **false** | PASS |
| `prosecdef` | true | PASS |
| `proconfig` | `search_path=""` | PASS |
| Function ACL | `postgres=X | service_role=X` only | PASS |

All three `seed_demo*` functions still exist; only the trigger entry point was neutralised, exactly as the migration intends. Because the trigger's only action is `return new;`, an `auth.users` insert can no longer create a task or subtask. The trigger is deliberately left registered — the fallback does not need ownership of `auth.users`.

### Live signup test — **NOT TESTED (instructed, environment blocked)**

`GET /auth/v1/settings` → `mailer_autoconfirm = false`. A signup therefore creates an unconfirmed user with no session and needs external email confirmation. Per the instruction not to create accounts that require external confirmation, no account was created and no signup retries were attempted. Staging counts remain 2 users.

Residual risk: low. The path is `INSERT auth.users → trigger → no-op function`; there is no other seeding trigger, no `pg_cron` job, and the client never calls an RPC (verified: zero `rpc(`/`seed_demo` references in `js/`).

FFYI for the owner: the migration is idempotent (`CREATE OR REPLACE` with the same body), but it does not need to be re-run.

---

## 3. Existing-data integrity — **PASS**

```
auth_users=2  tasks=18  subtasks=68
null_owner_tasks=0  null_parent_subtasks=0  migrations=5
```

Identical to the pre-execution baseline recorded in `PHASE_3H_BLOCKER_RESOLUTION.md`. The migration changed no row in any table.

---

## 4. Anonymous security — **PASS (5/5)**

```
node tests/staging_security_test.mjs anon → Total: 5 | PASS: 5 | FAIL: 0
```

| ID | Check | Actual |
|---|---|---|
| A1 | anon SELECT tasks | 401 `42501 permission denied for table tasks` |
| A2 | anon SELECT subtasks | 401 `42501` |
| A3 | anon INSERT task | 401 `42501` |
| A4 | anon SELECT by known `user_id` | 401 `42501` |
| A5 | seed RPC exposed to anon | 404 `PGRST202` |

---

## 5. RLS, policies, grants, constraints — **PASS**

| Control | Evidence |
|---|---|
| RLS enabled | `tasks` true, `subtasks` true (not forced) |
| Policies | 4 per table, all `{authenticated}`, owner-scoped; no `anon` policy |
| Table ACL | `tasks`/`subtasks`: `{postgres=arwdDxtm/postgres, service_role=arwdDxtm/postgres, authenticated=arwd/postgres}` |
| anon privileges | `has_table_privilege('anon', …)` → false for SELECT and INSERT on both tables |
| FK | `subtasks.task_id → tasks ON DELETE RESTRICT`; `tasks.user_id → auth.users ON DELETE CASCADE` |
| CHECKs | task statuses `{pending,in_progress,completed,submitted}`, subtask `{pending,completed}`, non-blank names |
| SECURITY DEFINER hygiene | 3 functions, `search_path=""`, EXECUTE to `postgres`/`service_role` only |

**Note on a query artefact:** `information_schema.role_table_grants` returns **no rows** for `anon`/`authenticated` in this session because `supabase_read_only_user` is not a member of those roles. That is a visibility limitation, not a revoked grant. The authoritative `pg_class.relacl` and `has_table_privilege()` results above show the grants intact. Do not read the empty result as a regression.

### Advisors — **FAIL (1 warning)**

```
WARN auth_leaked_password_protection — Leaked Password Protection Disabled
```

0 critical, 1 warning. Unchanged from earlier runs.

---

## 6. Authenticated two-user isolation — **BLOCKED**

```
node tests/staging_security_test.mjs auth
BLOCKED: missing credentials for A, B.   (exit 3)
```

Missing prerequisite, verified this run:

| Item | State |
|---|---|
| `NH_TEST_EMAIL_A/PASSWORD_A/EMAIL_B/PASSWORD_B` | unset |
| credential files (`.env`, `staging_creds.json`) | absent |
| prior signup state file `/tmp/nh_staging_test_state.json` | absent |
| credentials in git history / shell history | none |
| `mailer_autoconfirm` | `false` → signup yields no session |
| DB role | `supabase_read_only_user` → no session can be seeded from SQL |
| `service_role` key | not available, not requested |

The 25 assertions are written and will run unchanged once credentials exist: fixtures, cross-user SELECT/INSERT/UPDATE/DELETE in **both directions**, post-attack integrity, RESTRICT (`23503`), status CHECK, RPC exposure, and cleanup limited to ids created by the run.

New convenience runner (added this pass, syntax-checked, empty-input guarded):

```bash
bash tests/run_auth_isolation.sh
```

It prompts with `read -s`, exports the four variables into the child process only, runs the suite, then unsets them. Nothing is echoed, logged, or written to disk.

Until it produces output, isolation remains **BLOCKED** — not PASS.

---

## 7. Browser testing — **PASS (22/22) unauthenticated / authenticated BLOCKED**

```
node tests/browser_smoke.mjs → Total 22 | PASS 22 | FAIL 0
```

Toolchain verified before use: `playwright-core@1.65.2` (unslop skill install) + Chromium `159.0.8154.6` from `~/.cache/ms-playwright`. No installs.

Covered: landing render, document title, no uncaught page errors, **all same-origin assets < 400**, login modal open/focus/Escape, all five protected pages redirecting unauthenticated visitors, registration rejecting passwords under 6 characters, required-field semantics, accessibility sidebar open/close with focus restore, first-Tab skip link, toast SVG icons with correct `status`/`alert` roles, and 0 px horizontal overflow at 390 px and 360 px. Screenshots reviewed: `/tmp/opencode/nh-landing-desktop.png`, `nh-mobile-360.png`, `nh-toast.png`.

**Not claimed:** dashboard, detail, subtask interaction, timer, reschedule, success runtime flows. Without a session those pages redirect, so only the guard is proven. Prerequisite: two confirmed accounts (§6).

---

## 8. Static checks — **PASS (30/30)**

```
node tests/static_checks.mjs → Total 30 | PASS 30 | FAIL 0
```

Covers all ten scripts' syntax, HTML balance, duplicate ids, every `getElementById` resolving in its page, staging-only configuration, no `service_role`/production reference, and status-vocabulary parity with the DB.

Supplementary checks: 21 SVGs all carry `viewBox`; all six pages have `lang="id"` and a skip link; no emoji or arrow glyphs remain; user data never passes through `innerHTML` (only two static string injections).

---

## 9. Auth security configuration — **FAIL / OWNER ACTION REQUIRED**

| Setting | Observed |
|---|---|
| Security advisors | 0 critical, 1 warning |
| `auth_leaked_password_protection` | disabled (warning) |
| `mailer_autoconfirm` | `false` |
| `disable_signup` | `false` |
| External providers | email only |
| Server minimum password length | not exposed by `/auth/v1/settings` → **NOT TESTED** |
| Client minimum | 6 characters (`js/auth.js`) |

Enable: `https://supabase.com/dashboard/project/vdmcivtzzbicejqmpuld/auth/providers?provider=Email` → **Prevent use of leaked passwords** → Save. Requires Pro plan or above; on Free the toggle is unavailable and that limitation stands. Consider raising the minimum to 8 to match the recommendation.

---

## 10. Frontend / UI verification — **PASS (code-level) + 4 fixes**

| Area | Finding |
|---|---|
| Palette | tokens `#174a72` / `#123d60` / `#0b6b63`; `text-blue-500/600` remapped; no gradients, glows, colored shadows, `animate-pulse`, `transition-all` |
| Icons | one SVG set at 1.5 stroke, `currentColor`, no emoji (toast glyphs converted previously) |
| Type | Lexend, weights ≤ 600, no uppercase tracked labels, no italic, no exclamation marks |
| Responsive | 900/560/500/479 breakpoints; 0 px overflow at 390 and 360 |
| Accessibility | 2.75 rem targets, teal `:focus-visible`, reduced-motion, contrast, dyslexia levels, focus traps + Escape + focus restore, live regions |
| States | loading / empty / error / success strings present on all app pages |
| Session | `requireAppSession` on every app page; owner-scoped queries with monotonic fetch guard |
| Status normalisation | canonical on write, `LEGACY_*_MAP` on read |
| Suggestion preview | persists only inside `approveSuggestionPreview()`; nothing on load |
| Client seeding | none — no `rpc(`, no `seed_demo*` in `js/` |
| Assets | all same-origin requests < 400 |

Fixes applied earlier in Phase 3H (kept): landing footer palette, landing FAB palette, two off-palette input focus rings, toast icons → SVG.

---

## 11. Skills actually used

| Skill | Present | Use |
|---|---|---|
| `unslop` | yes | checklist applied (no emoji, one icon set, weights ≤ 600, no gradients/glows) |
| `frontend-design` | yes | read in full; restraint/copy/consistency guidance applied |
| `ui-ux-pro-max` | **no** | not installed — not claimed |
| `web-design-guidelines` | **no** | not installed — not claimed |

`OPENCODE_RULES.md` does not exist in the project; the governing rules are `~/.config/opencode/AGENTS.md` and `SCOPE.md`.

---

## 12. Ownership NOT NULL proposal — still separate, still unapplied

`proposals/20261214_proposal_task_ownership_not_null.sql` remains unexecuted.

Now: `null_owner_tasks = 0`, `null_parent_subtasks = 0`. Not required for the security model — `WITH CHECK (auth.uid() = user_id)` blocks NULL-owned inserts through the API and owner-scoped reads would hide such a row. It is defense-in-depth only, and it would break any future admin/seed path that omits `user_id`. Keep it as an owner-approved hardening step, separate from this phase.

---

## 13. Files changed in this pass

| File | Change |
|---|---|
| `tests/run_auth_isolation.sh` | new — hidden-input runner for the 25-assertion suite |
| `PHASE_3H_FINAL_ACCEPTANCE.md` | updated with post-execution evidence |
| `PHASE_3H_BLOCKER_RESOLUTION.md` | seeding blocker marked resolved; statuses refreshed |
| `PHASE_3_FINAL_SUMMARY.md`, `PHASE_3F_ACCEPTANCE_REPORT.md` | dated addenda updated |

No source file was modified in this pass. No deletion, commit, push, deploy, or destructive git command.

---

## 14. Remaining blockers

| # | Blocker | Blocks | Owner action |
|---|---|---|---|
| B2 | Leaked password protection disabled | Auth hardening | Toggle it (§9) |
| B3 | No test credentials; `mailer_autoconfirm=false` | 25-assertion isolation | Run `bash tests/run_auth_isolation.sh` with two confirmed users |
| B4 | No authenticated session | Dashboard/detail/timer/reschedule/success E2E | Same as B3 |
| B5 | Product decision | Deleting the now-dead `seed_demo*` functions | Decide separately |
| — | Live signup no-seed check | Literal end-to-end signup proof | Create one confirmed user, confirm 0/0, delete it |

Resolved this phase: B1 (no DB write access → owner executed the fallback), B6 (no trigger ownership → fallback path used).

---

## 15. Production status — **PASS (untouched)**

No production query, migration, deploy, commit, or push. Endpoints contacted: staging Auth settings, staging REST/RPC, and the Supabase MCP bound to `vdmcivtzzbicejqmpuld`. The production ref `pnvrlmchkhkymxmpxqac` appears nowhere in application source (automated check). No production credential was requested or used.

---

## 16. Acceptance criteria scorecard

| Criterion | Status |
|---|---|
| Static checks pass | **PASS** — 30/30 |
| Browser smoke passes | **PASS** — 22/22 |
| Authenticated E2E passes | **BLOCKED** — no credentials, no session |
| A/B isolation proven | **BLOCKED** — same |
| No auto-seeding for new signups | **PASS (mechanism verified inert); live signup NOT TESTED** |
| Existing data unchanged | **PASS** — 2 / 18 / 68 |
| Production untouched | **PASS** |
| Every result has command + output | **PASS** — see §4, §6, §7, §8 and the catalog queries in §2, §3, §5 |
