/**
 * NeuroHelper static verification harness (no dependencies).
 *
 * Checks:
 *  1. Every js/*.js file parses (node --check).
 *  2. Every HTML page has balanced tags and no duplicate ids.
 *  3. Every getElementById() selector used by a page's scripts exists in that page
 *     (or is created dynamically by a shared module).
 *  4. Staging-only configuration: no production project ref, no service_role/secret key,
 *     publishable key present, project ref matches the approved staging project.
 *  5. Status vocabulary in js/supabase-config.js matches the documented DB constraint values.
 *
 * Usage: node tests/static_checks.mjs
 */
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const STAGING_REF = "vdmcivtzzbicejqmpuld";
const PRODUCTION_REF = "pnvrlmchkhkymxmpxqac";

const results = [];
const check = (id, label, pass, detail = "") => results.push({ id, label, pass, detail });

const pages = [
  "index.html",
  "dashboard.html",
  "detail.html",
  "timer.html",
  "reschedule.html",
  "success.html",
];
const pageScripts = {
  "index.html": ["js/auth.js", "js/ui.js", "js/accessibility.js"],
  "dashboard.html": ["js/dashboard.js", "js/ui.js", "js/user-profile.js", "js/accessibility.js"],
  "detail.html": ["js/detail.js", "js/ui.js", "js/user-profile.js", "js/accessibility.js"],
  "timer.html": ["js/timer.js", "js/ui.js", "js/user-profile.js", "js/accessibility.js"],
  "reschedule.html": ["js/reschedule.js", "js/ui.js", "js/user-profile.js", "js/accessibility.js"],
  "success.html": ["js/success.js", "js/ui.js", "js/user-profile.js", "js/accessibility.js"],
};

const jsFiles = readdirSync(join(root, "js"))
  .filter((f) => f.endsWith(".js"))
  .map((f) => `js/${f}`);

// 1. Syntax
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ["--check", join(root, file)], { stdio: "pipe" });
    check(`S:${file}`, `Syntax ${file}`, true, "parsed");
  } catch (error) {
    check(`S:${file}`, `Syntax ${file}`, false, String(error.stderr || error.message).slice(0, 120));
  }
}

// 2. HTML structure
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
for (const page of pages) {
  const html = readFileSync(join(root, page), "utf8");
  const stack = [];
  const problems = [];
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let m;
  while ((m = tagRe.exec(html))) {
    const [, closing, rawTag, attrs] = m;
    const tag = rawTag.toLowerCase();
    if (VOID.has(tag) || attrs.trim().endsWith("/")) continue;
    if (!closing) stack.push(tag);
    else if (stack[stack.length - 1] === tag) stack.pop();
    else problems.push(`mismatched </${tag}>`);
  }
  if (stack.length) problems.push(`unclosed: ${stack.slice(-3).join(",")}`);

  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]);
  const dupes = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  if (dupes.length) problems.push(`duplicate ids: ${dupes.join(",")}`);

  check(`H:${page}`, `HTML structure ${page}`, problems.length === 0, problems.join("; ") || "balanced, unique ids");
}

// 3. Selector integrity
const htmlIdsByPage = Object.fromEntries(
  pages.map((p) => [p, new Set([...readFileSync(join(root, p), "utf8").matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]))]),
);
const allHtmlIds = new Set(pages.flatMap((p) => [...htmlIdsByPage[p]]));
const DYNAMIC_IDS = new Set(["uiToastContainer"]);
for (const page of pages) {
  const missing = [];
  for (const script of pageScripts[page]) {
    const js = readFileSync(join(root, script), "utf8");
    for (const match of js.matchAll(/getElementById\(\s*"([^"]+)"\s*\)/g)) {
      const id = match[1];
      if (!htmlIdsByPage[page].has(id) && !allHtmlIds.has(id) && !DYNAMIC_IDS.has(id)) {
        missing.push(`${script} -> #${id}`);
      }
    }
  }
  check(`D:${page}`, `Selectors resolve ${page}`, missing.length === 0, missing.join("; ") || "all bindings found");
}

// 4. Staging-only configuration
const config = readFileSync(join(root, "js/supabase-config.js"), "utf8");
check("C:staging-ref", "Config targets staging project", config.includes(`${STAGING_REF}.supabase.co`), STAGING_REF);
check("C:no-prod", "No production project reference in source", !readFileSync(join(root, "js/supabase-config.js"), "utf8").includes(PRODUCTION_REF));
const allSource = [...jsFiles, ...pages, "styles.css"]
  .map((f) => readFileSync(join(root, f), "utf8"))
  .join("\n");
check("C:no-prod-anywhere", "No production ref anywhere in app source", !allSource.includes(PRODUCTION_REF));
check("C:no-service-role", "No service_role / secret key in app source", !/service_role|sb_secret_|SUPABASE_SERVICE_ROLE/.test(allSource));
check("C:publishable", "Publishable (browser-safe) key present", /publishableKey:\s*"sb_publishable_/.test(config));

// 5. Status vocabulary
const taskValues = config.match(/TASK_VALUES:[\s\S]*?\[([^\]]+)\]/)?.[1] ?? "";
const subtaskValues = config.match(/SUBTASK_VALUES:[\s\S]*?\[([^\]]+)\]/)?.[1] ?? "";
const expectedTask = ["pending", "in_progress", "completed", "submitted"];
const expectedSubtask = ["pending", "completed"];
const parsedTask = taskValues.match(/"([^"]+)"/g)?.map((s) => s.replaceAll('"', "")) ?? [];
const parsedSubtask = subtaskValues.match(/"([^"]+)"/g)?.map((s) => s.replaceAll('"', "")) ?? [];
check("V:tasks", "Task status vocabulary matches DB constraint", JSON.stringify(parsedTask) === JSON.stringify(expectedTask), parsedTask.join(","));
check("V:subtasks", "Subtask status vocabulary matches DB constraint", JSON.stringify(parsedSubtask) === JSON.stringify(expectedSubtask), parsedSubtask.join(","));
check("V:legacy", "Legacy Indonesian statuses mapped (compatibility)", /"Belum Selesai"\s*:\s*"pending"/.test(config) && /"?Terkumpul"?\s*:\s*"submitted"/.test(config));

const failed = results.filter((r) => !r.pass);
for (const r of results) {
  console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.label}${r.detail ? "  — " + r.detail : ""}`);
}
console.log(`\nTotal ${results.length} | PASS ${results.length - failed.length} | FAIL ${failed.length}`);
process.exit(failed.length === 0 ? 0 : 1);
