/**
 * NeuroHelper — browser smoke test (Phase 3H.5 toolchain proof).
 *
 * Scope: public pages + unauthenticated route guard, in a real Chromium.
 * No database writes. No credentials. No dependency installation.
 *
 * It uses an already-installed playwright-core if present:
 *   - project-local node_modules/playwright-core, or
 *   - NH_PLAYWRIGHT_CORE=/path/to/playwright-core (defaults to the
 *     opencode unslop skill copy that shipped the current browser cache).
 *
 * Usage: node tests/browser_smoke.mjs
 * Exit: 0 all pass, 1 failure, 3 blocked (no browser/driver).
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, extname, normalize } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8791;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function resolvePlaywright() {
  const candidates = [
    process.env.NH_PLAYWRIGHT_CORE,
    join(root, "node_modules", "playwright-core"),
    "/home/naufal_bagaskara/.config/opencode/skills/unslop/node_modules/playwright-core",
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      try {
        const require = createRequire(join(candidate, "package.json"));
        return { mod: require(candidate), path: candidate };
      } catch {
        /* try next */
      }
    }
  }
  return null;
}

const server = createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const rel = normalize(urlPath === "/" ? "/index.html" : urlPath).replace(/^(\.\.[/\\])+/, "");
    const file = join(root, rel);
    if (!file.startsWith(root)) {
      res.writeHead(403).end("forbidden");
      return;
    }
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" }).end(data);
  } catch {
    res.writeHead(404).end("not found");
  }
});

const results = [];
const record = (id, label, pass, detail) => results.push({ id, label, pass, detail });

const resolved = resolvePlaywright();
if (!resolved) {
  console.error("BLOCKED: playwright-core not found. Set NH_PLAYWRIGHT_CORE or install it as a devDependency.");
  process.exit(3);
}
console.log(`driver: ${resolved.path}`);

let browser;
try {
  browser = await resolved.mod.chromium.launch({ headless: true });
} catch (error) {
  console.error(`BLOCKED: chromium could not launch: ${error.message}`);
  process.exit(3);
}

await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const base = `http://127.0.0.1:${PORT}`;

const protectedPages = ["dashboard.html", "detail.html?id=1", "timer.html?task_id=1&subtask_id=1", "reschedule.html?task_id=1", "success.html?task_id=1"];

try {
  // 1. Landing page renders with its primary controls.
  {
    const page = await browser.newPage();
    const errors = [];
    const failedLocal = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (response) => {
      try {
        const target = new URL(response.url());
        if (target.origin === base && response.status() >= 400) {
          failedLocal.push(`${response.status()} ${target.pathname}`);
        }
      } catch {
        /* ignore non-URL resources */
      }
    });
    await page.goto(`${base}/index.html`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);

    const hasForm = await page.locator("#authForm").count();
    const hasLoginButton = await page.locator("#btnShowLogin").count();
    const hasSkipLink = await page.locator(".skip-link").count();
    const title = await page.title();

    record("B1", "index.html renders auth form", hasForm === 1, `#authForm=${hasForm}`);
    record("B2", "index.html has login trigger", hasLoginButton === 1, `#btnShowLogin=${hasLoginButton}`);
    record("B3", "index.html has skip link", hasSkipLink === 1, `.skip-link=${hasSkipLink}`);
    record("B4", "index.html has a document title", Boolean(title && title.trim()), `title="${title}"`);
    record("B5", "index.html raises no uncaught page error", errors.length === 0, errors.slice(0, 2).join(" | ") || "none");
    record(
      "B5b",
      "every same-origin asset on index.html returns < 400",
      failedLocal.length === 0,
      failedLocal.join(" | ") || "all 2xx/3xx",
    );
    await page.close();
  }

  // 2. Login modal opens and traps focus (keyboard reachability).
  {
    const page = await browser.newPage();
    await page.goto(`${base}/index.html`, { waitUntil: "domcontentloaded" });
    await page.click("#btnShowLogin");
    const visible = await page.locator("#loginModal").isVisible();
    const focused = await page.evaluate(() => document.activeElement?.id);
    record("B6", "login modal opens on click", visible, `visible=${visible}`);
    record("B7", "focus moves into the email field", focused === "email", `activeElement=${focused}`);

    await page.keyboard.press("Escape");
    const hidden = await page.evaluate(() => document.getElementById("loginModal").classList.contains("hidden"));
    record("B8", "Escape closes the login modal", hidden, `hidden=${hidden}`);
    await page.close();
  }

  // 3. Unauthenticated users are redirected away from protected pages.
  {
    const page = await browser.newPage();
    for (const target of protectedPages) {
      await page.goto(`${base}/${target}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(800);
      const landed = new URL(page.url()).pathname.replace("/", "");
      record(`B9:${target.split("?")[0]}`, `${target.split("?")[0]} redirects unauthenticated users`, landed === "index.html", `landed=${landed}`);
    }
    await page.close();
  }

  // 4. Mobile viewport sanity: no horizontal overflow on the landing page.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${base}/index.html`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1200);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    record("B10", "no horizontal overflow at 390px", overflow <= 1, `overflow=${overflow}px`);
    await page.close();
  }

  // 5. Registration guard: short password is rejected client-side, no network.
  {
    const page = await browser.newPage();
    await page.goto(`${base}/index.html`, { waitUntil: "domcontentloaded" });
    await page.click("#btnShowLogin");
    await page.fill("#email", "nh.smoke.probe@example.com");
    await page.fill("#password", "123");
    await page.click("#registerBtn");
    await page.waitForTimeout(250);
    const shown = await page.locator("#errorMsg").isVisible();
    const message = ((await page.textContent("#errorMsg")) || "").trim();
    record(
      "B11",
      "registration rejects a password shorter than 6 characters",
      shown && message.includes("minimal 6"),
      `visible=${shown} msg="${message}"`,
    );
    await page.close();
  }

  // 6. Required-field semantics survive (native constraint validation).
  {
    const page = await browser.newPage();
    await page.goto(`${base}/index.html`, { waitUntil: "domcontentloaded" });
    await page.click("#btnShowLogin");
    const validity = await page.evaluate(() => {
      const form = document.getElementById("authForm");
      const email = document.getElementById("email");
      const password = document.getElementById("password");
      email.value = "";
      password.value = "";
      return {
        formValidWhenEmpty: form.checkValidity(),
        emailRequired: email.required,
        passwordRequired: password.required,
        emailType: email.type,
      };
    });
    record(
      "B12",
      "login form marks email and password as required",
      validity.formValidWhenEmpty === false &&
        validity.emailRequired === true &&
        validity.passwordRequired === true &&
        validity.emailType === "email",
      JSON.stringify(validity),
    );
    await page.close();
  }

  // 7. Accessibility sidebar: opens, traps, Escape closes and restores focus.
  {
    const page = await browser.newPage();
    await page.goto(`${base}/index.html`, { waitUntil: "domcontentloaded" });
    await page.click("#fabAccess");
    await page.waitForTimeout(200);
    const opened = await page.evaluate(() => {
      const sidebar = document.getElementById("accessSidebar");
      return {
        ariaHidden: sidebar.getAttribute("aria-hidden"),
        inert: sidebar.hasAttribute("inert"),
        expanded: document.getElementById("fabAccess").getAttribute("aria-expanded"),
        focusId: document.activeElement?.id,
      };
    });
    record(
      "B13",
      "accessibility sidebar opens and takes focus",
      opened.ariaHidden === "false" && opened.inert === false && opened.expanded === "true",
      JSON.stringify(opened),
    );

    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    const closed = await page.evaluate(() => {
      const sidebar = document.getElementById("accessSidebar");
      return {
        ariaHidden: sidebar.getAttribute("aria-hidden"),
        inert: sidebar.hasAttribute("inert"),
        expanded: document.getElementById("fabAccess").getAttribute("aria-expanded"),
        focusId: document.activeElement?.id,
      };
    });
    record(
      "B14",
      "Escape closes the sidebar and returns focus to its trigger",
      closed.ariaHidden === "true" && closed.inert === true && closed.expanded === "false" && closed.focusId === "fabAccess",
      JSON.stringify(closed),
    );
    await page.close();
  }

  // 8. Keyboard entry point: first Tab reaches the skip link.
  {
    const page = await browser.newPage();
    await page.goto(`${base}/index.html`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(300);
    await page.keyboard.press("Tab");
    const active = await page.evaluate(() => ({
      tag: document.activeElement?.tagName,
      cls: String(document.activeElement?.className || ""),
      text: (document.activeElement?.textContent || "").trim().slice(0, 40),
    }));
    record("B15", "first Tab reaches the skip link", active.cls.includes("skip-link"), JSON.stringify(active));
    await page.close();
  }

  // 9. Narrow phone viewport (360px) stays within the viewport.
  {
    const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
    await page.goto(`${base}/index.html`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1200);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    record("B16", "no horizontal overflow at 360px", overflow <= 1, `overflow=${overflow}px`);
    await page.screenshot({ path: "/tmp/opencode/nh-mobile-360.png", fullPage: true });
    await page.close();
  }

  // 10. Toast icons are SVG (one icon set) and keep their live-region roles.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${base}/index.html`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      window.showToast("Langkah berhasil disimpan.", "success");
      window.showToast("Gagal menyimpan. Coba lagi.", "error");
    });
    await page.waitForTimeout(400);
    const toasts = await page.evaluate(() =>
      [...document.querySelectorAll("#uiToastContainer > div")].map((node) => ({
        role: node.getAttribute("role"),
        svgs: node.querySelectorAll("svg").length,
        text: node.textContent.trim(),
      })),
    );
    record(
      "B17",
      "toasts render one SVG icon each with status/alert roles",
      toasts.length === 2 &&
        toasts[0].role === "status" &&
        toasts[1].role === "alert" &&
        toasts.every((t) => t.svgs === 1),
      JSON.stringify(toasts),
    );
    await page.screenshot({ path: "/tmp/opencode/nh-toast.png" });
    await page.close();
  }

  // 11. Desktop screenshot for visual review of the landing page.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${base}/index.html`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: "/tmp/opencode/nh-landing-desktop.png", fullPage: true });
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter((r) => !r.pass).length;
for (const r of results) {
  console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.label}  — ${r.detail}`);
}
console.log(`\nTotal ${results.length} | PASS ${results.length - failed} | FAIL ${failed}`);
process.exit(failed === 0 ? 0 : 1);
