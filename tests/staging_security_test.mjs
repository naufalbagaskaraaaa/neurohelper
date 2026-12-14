/**
 * NeuroHelper — staging security suite.
 *
 * Target is hard-checked against js/supabase-config.js (staging only).
 * Production is never contacted. Passwords and tokens are never printed.
 *
 * ---------------------------------------------------------------------------
 * PHASE "anon"  — no credentials needed
 *   node tests/staging_security_test.mjs anon
 *
 * PHASE "signup" — creates two throwaway users (needs signup email quota)
 *   node tests/staging_security_test.mjs signup
 *
 * PHASE "auth" — two-user isolation, both directions, self-cleaning
 *   export NH_TEST_EMAIL_A='...'   ## read -s, do not echo
 *   export NH_TEST_PASSWORD_A='...'
 *   export NH_TEST_EMAIL_B='...'
 *   export NH_TEST_PASSWORD_B='...'
 *   node tests/staging_security_test.mjs auth
 *
 * Exit codes: 0 = all PASS, 1 = at least one FAIL, 3 = BLOCKED (no creds).
 * ---------------------------------------------------------------------------
 */
import { readFileSync, writeFileSync } from "node:fs";

const EXPECTED_REF = "vdmcivtzzbicejqmpuld";
const STATE_FILE = "/tmp/nh_staging_test_state.json";

const configSource = readFileSync(new URL("../js/supabase-config.js", import.meta.url), "utf8");
const url = configSource.match(/url:\s*"([^"]+)"/)[1];
const key = configSource.match(/publishableKey:\s*"([^"]+)"/)[1];

if (!url.includes(`${EXPECTED_REF}.supabase.co`)) {
  console.error(`ABORT: config target is not the approved staging project (${EXPECTED_REF}).`);
  process.exit(2);
}

const headers = (token) => ({
  apikey: key,
  Authorization: `Bearer ${token ?? key}`,
  "Content-Type": "application/json",
});

const results = [];
function record(id, description, expected, actual, pass) {
  results.push({ id, description, expected, actual, pass });
  return pass;
}

async function rest(token, path, init = {}) {
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers(token), Prefer: init.prefer ?? "return=representation", ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

function summarize(body) {
  if (Array.isArray(body)) return `array(${body.length})`;
  if (body && typeof body === "object") {
    return `code=${body.code ?? "-"} msg=${String(body.message ?? "").slice(0, 70)}`;
  }
  return String(body ?? "").slice(0, 110);
}

const maskEmail = (email) =>
  String(email).replace(/^(.{3}).*(@.*)$/, (_, a, b) => `${a}***${b}`);

const isDenied = (res) =>
  [401, 403].includes(res.status) || (Array.isArray(res.body) && res.body.length === 0);

const isEmptyWrite = (res) =>
  res.status === 204 || (res.status === 200 && Array.isArray(res.body) && res.body.length === 0);

async function authSignIn(email, password) {
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ email, password }),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function authSignUp(email, password) {
  const res = await fetch(`${url}/auth/v1/signup`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ email, password }),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

function printResults() {
  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  console.log("\n| ID | Check | Expected | Actual | Status |");
  console.log("|---|---|---|---|---|");
  for (const r of results) {
    console.log(
      `| ${r.id} | ${r.description} | ${r.expected} | ${r.actual.replace(/\|/g, "\\|")} | ${r.pass ? "PASS" : "FAIL"} |`,
    );
  }
  console.log(`\nTotal: ${results.length} | PASS: ${passed} | FAIL: ${failed}`);
  return failed;
}

/* ------------------------------------------------------------------ anon -- */
async function phaseAnon() {
  const checks = [
    ["A1", "Anonymous SELECT tasks", "tasks?select=task_id", "GET"],
    ["A2", "Anonymous SELECT subtasks", "subtasks?select=subtask_id", "GET"],
    ["A3", "Anonymous INSERT task", "tasks", "POST"],
    ["A4", "Anonymous SELECT by known user_id", "tasks?select=task_id&user_id=eq.73773cc2-161a-47b9-a11e-c2218b0171bc", "GET"],
  ];
  for (const [id, label, path, method] of checks) {
    const res = await rest(null, path, {
      method,
      ...(method === "POST" ? { body: JSON.stringify({ nama_tugas: "anon probe", status: "pending" }) } : {}),
    });
    record(id, label, "denied (401/403) or empty", `HTTP ${res.status} ${summarize(res.body)}`, [401, 403].includes(res.status));
  }
  const rpc = await rest(null, "rpc/seed_demo_tasks_for_user", {
    method: "POST",
    body: JSON.stringify({ target_user: "00000000-0000-0000-0000-000000000000" }),
  });
  record("A5", "Seed SECURITY DEFINER RPC not exposed to anon", "HTTP 401/403/404", `HTTP ${rpc.status} ${summarize(rpc.body)}`, [401, 403, 404].includes(rpc.status));
  process.exit(printResults() === 0 ? 0 : 1);
}

/* ---------------------------------------------------------------- signup -- */
async function phaseSignup() {
  const stamp = Date.now();
  const password = `NhStaging!${stamp}Aa9`;
  const emails = { A: `nh.test.a.${stamp}@example.com`, B: `nh.test.b.${stamp}@example.com` };
  const ids = {};
  for (const label of ["A", "B"]) {
    const { status, body } = await authSignUp(emails[label], password);
    if (status >= 300) {
      console.error(`Signup ${label} failed: HTTP ${status} ${summarize(body)}`);
      process.exit(1);
    }
    ids[label] = body.user?.id ?? body.id;
  }
  writeFileSync(STATE_FILE, JSON.stringify({ password, emails, ids }), { mode: 0o600 });
  console.log(`Created synthetic users A=${ids.A} B=${ids.B}. Credentials in ${STATE_FILE} (mode 600).`);
  console.log("Confirm both emails in staging, then run the 'auth' phase with env credentials.");
}

/* ------------------------------------------------------------------ auth -- */
async function phaseAuth() {
  const cfg = {
    A: { email: process.env.NH_TEST_EMAIL_A, password: process.env.NH_TEST_PASSWORD_A },
    B: { email: process.env.NH_TEST_EMAIL_B, password: process.env.NH_TEST_PASSWORD_B },
  };
  const missing = Object.entries(cfg)
    .filter(([, v]) => !v.email || !v.password)
    .map(([k]) => k);

  if (missing.length) {
    console.error(`BLOCKED: missing credentials for ${missing.join(", ")}.`);
    console.error("Set NH_TEST_EMAIL_A/NH_TEST_PASSWORD_A and NH_TEST_EMAIL_B/NH_TEST_PASSWORD_B.");
    console.error("Use temporary synthetic accounts only. Never echo the values in a shell log.");
    process.exit(3);
  }

  const session = {};
  for (const label of ["A", "B"]) {
    const signIn = await authSignIn(cfg[label].email, cfg[label].password);
    if (signIn.status >= 300 || !signIn.body.access_token) {
      console.error(`BLOCKED: sign-in failed for user ${label}: HTTP ${signIn.status} ${summarize(signIn.body)}`);
      process.exit(3);
    }
    session[label] = { token: signIn.body.access_token, id: signIn.body.user.id, email: cfg[label].email };
    console.log(`Signed in ${label} (${maskEmail(cfg[label].email)})`);
  }

  const created = { tasks: [], subtasks: [] };

  // Fixtures: each user owns one task with one subtask.
  for (const label of ["A", "B"]) {
    const t = await rest(session[label].token, "tasks", {
      method: "POST",
      body: JSON.stringify({
        user_id: session[label].id,
        nama_tugas: `NH isolation fixture ${label} ${Date.now()}`,
        status: "pending",
      }),
    });
    const taskId = t.body?.[0]?.task_id;
    record(
      `F${label}1`,
      `Fixture: user ${label} creates own task`,
      "HTTP 201",
      `HTTP ${t.status} ${summarize(t.body)}`,
      t.status === 201 && Number.isInteger(taskId),
    );
    if (!Number.isInteger(taskId)) {
      console.error("BLOCKED: fixture creation failed; aborting before cross-user tests.");
      process.exit(1);
    }
    created.tasks.push({ label, id: taskId });

    const s = await rest(session[label].token, "subtasks", {
      method: "POST",
      body: JSON.stringify({ task_id: taskId, nama_subtugas: `NH child ${label}`, status: "pending", urutan: 1 }),
    });
    const subId = s.body?.[0]?.subtask_id;
    record(
      `F${label}2`,
      `Fixture: user ${label} creates own subtask`,
      "HTTP 201",
      `HTTP ${s.status} ${summarize(s.body)}`,
      s.status === 201 && Number.isInteger(subId),
    );
    if (Number.isInteger(subId)) created.subtasks.push({ label, id: subId, taskId });
  }

  const own = {
    A: { task: created.tasks.find((t) => t.label === "A")?.id, sub: created.subtasks.find((s) => s.label === "A")?.id },
    B: { task: created.tasks.find((t) => t.label === "B")?.id, sub: created.subtasks.find((s) => s.label === "B")?.id },
  };

  // Cross-user matrix, both directions.
  for (const [attacker, victim] of [["A", "B"], ["B", "A"]]) {
    const atk = session[attacker].token;
    const vTask = own[victim].task;
    const vSub = own[victim].sub;
    const tag = `${attacker}->${victim}`;

    let r = await rest(atk, `tasks?select=task_id,user_id&task_id=eq.${vTask}`);
    record(`X1-${tag}`, `${attacker} READ ${victim}'s task by id`, "empty array", `HTTP ${r.status} ${summarize(r.body)}`, Array.isArray(r.body) && r.body.length === 0);

    r = await rest(atk, `subtasks?select=subtask_id&subtask_id=eq.${vSub}`);
    record(`X2-${tag}`, `${attacker} READ ${victim}'s subtask by id`, "empty array", `HTTP ${r.status} ${summarize(r.body)}`, Array.isArray(r.body) && r.body.length === 0);

    r = await rest(atk, `tasks?user_id=eq.${session[victim].id}`, {
      method: "POST",
      body: JSON.stringify({ user_id: session[victim].id, nama_tugas: "ownership transfer", status: "pending" }),
    });
    record(`X3-${tag}`, `${attacker} INSERT task owned by ${victim}`, "denied", `HTTP ${r.status} ${summarize(r.body)}`, isDenied(r));

    r = await rest(atk, `subtasks`, {
      method: "POST",
      body: JSON.stringify({ task_id: vTask, nama_subtugas: "cross-owner child", status: "pending", urutan: 9 }),
    });
    record(`X4-${tag}`, `${attacker} INSERT subtask under ${victim}'s task`, "denied", `HTTP ${r.status} ${summarize(r.body)}`, isDenied(r));

    r = await rest(atk, `tasks?task_id=eq.${vTask}`, { method: "PATCH", body: JSON.stringify({ nama_tugas: "hijacked" }) });
    record(`X5-${tag}`, `${attacker} UPDATE ${victim}'s task`, "0 rows", `HTTP ${r.status} ${summarize(r.body)}`, isEmptyWrite(r));

    r = await rest(atk, `subtasks?subtask_id=eq.${vSub}`, { method: "PATCH", body: JSON.stringify({ status: "completed" }) });
    record(`X6-${tag}`, `${attacker} UPDATE ${victim}'s subtask`, "0 rows", `HTTP ${r.status} ${summarize(r.body)}`, isEmptyWrite(r));

    r = await rest(atk, `tasks?task_id=eq.${vTask}`, { method: "DELETE" });
    record(`X7-${tag}`, `${attacker} DELETE ${victim}'s task`, "0 rows", `HTTP ${r.status} ${summarize(r.body)}`, isEmptyWrite(r));

    r = await rest(atk, `subtasks?subtask_id=eq.${vSub}`, { method: "DELETE" });
    record(`X8-${tag}`, `${attacker} DELETE ${victim}'s subtask`, "0 rows", `HTTP ${r.status} ${summarize(r.body)}`, isEmptyWrite(r));
  }

  // Victim data must still be intact after both directions.
  for (const label of ["A", "B"]) {
    const r = await rest(session[label].token, `tasks?select=task_id,nama_tugas&task_id=eq.${own[label].task}`);
    const intact = Array.isArray(r.body) && r.body.length === 1 && r.body[0].nama_tugas !== "hijacked";
    record(`I-${label}`, `${label}'s fixture unchanged after cross-user attempts`, "1 row, original name", `HTTP ${r.status} rows=${Array.isArray(r.body) ? r.body.length : "?"}`, intact);
  }

  // RESTRICT: deleting a task that still has subtasks must fail for the owner too.
  const restrict = await rest(session.A.token, `tasks?task_id=eq.${own.A.task}`, { method: "DELETE" });
  record(
    "R1",
    "Owner DELETE task with subtasks is rejected (RESTRICT)",
    "4xx + 23503 / foreign key",
    `HTTP ${restrict.status} ${summarize(restrict.body)}`,
    restrict.status >= 400 && /23503|foreign key|restrict/i.test(JSON.stringify(restrict.body)),
  );

  // Invalid status must be rejected by the CHECK constraint.
  const badStatus = await rest(session.A.token, "tasks", {
    method: "POST",
    body: JSON.stringify({ user_id: session.A.id, nama_tugas: "legacy status probe", status: "Belum Selesai" }),
  });
  record("R2", "Unmapped legacy status rejected by CHECK", "4xx", `HTTP ${badStatus.status} ${summarize(badStatus.body)}`, badStatus.status >= 400 && badStatus.status < 500);

  // Seed RPC must stay closed to authenticated users.
  const rpc = await rest(session.A.token, "rpc/seed_demo_tasks_for_user", {
    method: "POST",
    body: JSON.stringify({ target_user: session.A.id }),
  });
  record("R3", "Seed RPC not callable by authenticated", "401/403/404", `HTTP ${rpc.status} ${summarize(rpc.body)}`, [401, 403, 404].includes(rpc.status));

  // Cleanup: only rows created by this run, children first.
  for (const s of created.subtasks) {
    await rest(session[s.label].token, `subtasks?subtask_id=eq.${s.id}`, { method: "DELETE" });
  }
  for (const t of created.tasks) {
    await rest(session[t.label].token, `tasks?task_id=eq.${t.id}`, { method: "DELETE" });
  }

  // Verify cleanup really removed them.
  const leftovers = await rest(session.A.token, `tasks?select=task_id&task_id=in.(${created.tasks.map((t) => t.id).join(",")})`);
  const leftoverSubs = await rest(session.A.token, `subtasks?select=subtask_id&subtask_id=in.(${created.subtasks.map((s) => s.id).join(",")})`);
  const cleanCount = (Array.isArray(leftovers.body) ? leftovers.body.length : -1) + (Array.isArray(leftoverSubs.body) ? leftoverSubs.body.length : -1);
  record("C1", "Cleanup removed all rows created by this run", "0 leftovers", `leftover=${cleanCount}`, cleanCount === 0);

  process.exit(printResults() === 0 ? 0 : 1);
}

const phase = process.argv[2];
if (phase === "anon") await phaseAnon();
else if (phase === "signup") await phaseSignup();
else if (phase === "auth") await phaseAuth();
else {
  console.error("Usage: node tests/staging_security_test.mjs <anon|signup|auth>");
  process.exit(2);
}
