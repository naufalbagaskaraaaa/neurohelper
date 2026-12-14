document.addEventListener("DOMContentLoaded", () => {
  const style = document.createElement("style");
  style.innerHTML = `
    @import url('https://fonts.cdnfonts.com/css/open-dyslexic');

    
    body.dyslexia-level-1,
    body.dyslexia-level-1 * {
      font-family: 'Open-Dyslexic', 'Trebuchet MS', 'Arial', sans-serif !important;
      letter-spacing: 0.04em !important;
      word-spacing: 0.08em !important;
      line-height: 1.65 !important;
    }

    
    body.dyslexia-level-2,
    body.dyslexia-level-2 * {
      font-family: 'Trebuchet MS', 'Arial', sans-serif !important;
      letter-spacing: 0.06em !important;
      word-spacing: 0.12em !important;
      line-height: 1.8 !important;
    }

    
    body.dyslexia-level-3,
    body.dyslexia-level-3 * {
      font-family: 'Trebuchet MS', 'Arial', sans-serif !important;
      letter-spacing: 0.1em !important;
      word-spacing: 0.2em !important;
      line-height: 2 !important;
      font-weight: 500 !important;
      text-align: left !important;
    }

    body[class*="dyslexia-level"] h1,
    body[class*="dyslexia-level"] h2,
    body[class*="dyslexia-level"] h3 {
      letter-spacing: 0.04em !important;
    }

    body[class*="dyslexia-level"] p,
    body[class*="dyslexia-level"] li {
      max-width: 62ch;
    }
  `;
  document.head.appendChild(style);

  const fabAccess = document.getElementById("fabAccess");
  const accessSidebar = document.getElementById("accessSidebar");
  const accessOverlay = document.getElementById("accessOverlay");
  const closeAccess = document.getElementById("closeAccess");
  const btnDyslexia = document.getElementById("btnDyslexia");
  const btnAdhd = document.getElementById("btnAdhd");
  const btnReduceMotion = document.getElementById("btnReduceMotion");
  const fabTimer = document.getElementById("fabTimer");
  const normalView = document.getElementById("normalView");
  const adhdView = document.getElementById("adhdView");
  const dyslexiaLevelText = document.getElementById("dyslexiaLevelText");
  const adhdModeText = document.getElementById("adhdModeText");
  const reduceMotionText = document.getElementById("reduceMotionText");
  const dyslexiaClasses = [
    "dyslexia-level-1",
    "dyslexia-level-2",
    "dyslexia-level-3",
  ];
  const levelLabels = ["Mati", "Level 1", "Level 2", "Level 3"];

  let previousAccessFocus = null;

  const getAccessFocusable = () =>
    Array.from(
      accessSidebar?.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ) || [],
    ).filter((element) => element instanceof HTMLElement && element.offsetParent);

  const openMenu = () => {
    if (!accessSidebar || !accessOverlay) return;
    previousAccessFocus = document.activeElement;
    accessSidebar.removeAttribute("inert");
    accessSidebar.setAttribute("aria-hidden", "false");
    accessOverlay.classList.remove("hidden");
    accessOverlay.removeAttribute("hidden");
    accessOverlay.setAttribute("aria-hidden", "false");
    void accessSidebar.offsetWidth;
    accessSidebar.classList.add("is-open");
    accessOverlay.classList.add("is-open");
    fabAccess?.setAttribute("aria-expanded", "true");
    closeAccess?.focus();
  };

  const closeMenu = (restoreFocus = true) => {
    if (!accessSidebar || !accessOverlay) return;
    accessSidebar.classList.remove("is-open");
    accessOverlay.classList.remove("is-open");
    accessSidebar.setAttribute("aria-hidden", "true");
    accessSidebar.setAttribute("inert", "");
    accessOverlay.classList.add("hidden");
    accessOverlay.setAttribute("aria-hidden", "true");
    fabAccess?.setAttribute("aria-expanded", "false");
    if (restoreFocus && previousAccessFocus instanceof HTMLElement) {
      previousAccessFocus.focus();
    }
  };

  fabAccess?.addEventListener("click", openMenu);
  closeAccess?.addEventListener("click", () => closeMenu());
  accessOverlay?.addEventListener("click", () => closeMenu());
  document.addEventListener("keydown", (event) => {
    if (!accessSidebar || accessSidebar.getAttribute("aria-hidden") === "true") {
      return;
    }
    if (event.key === "Escape") {
      closeMenu();
      return;
    }
    if (event.key !== "Tab") return;

    const focusable = getAccessFocusable();
    if (focusable.length === 0) {
      event.preventDefault();
      accessSidebar.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  const setViewVisibility = (element, visible, displayMode) => {
    if (!element) return;
    element.classList.toggle("hidden", !visible);
    element.style.display = visible ? displayMode : "none";
  };

  const applyAdhdMode = (enabled) => {
    if (normalView && adhdView) {
      setViewVisibility(normalView, !enabled, "block");
      setViewVisibility(adhdView, enabled, "block");
    }
    if (fabTimer) {
      fabTimer.classList.toggle("hidden", !enabled);
    }
    document.querySelectorAll("[data-progress-navigation]").forEach((link) => {
      link.href = `dashboard.html#${enabled ? "adhdProgressSummary" : "progressSummary"}`;
    });

    if (btnAdhd) {
      btnAdhd.setAttribute("aria-pressed", String(enabled));
    }
    if (adhdModeText) {
      adhdModeText.textContent = enabled ? "Aktif" : "Mati";
    }
  };

  const applyReducedMotion = (enabled) => {
    document.body.classList.toggle("motion-reduced", enabled);
    if (btnReduceMotion) {
      btnReduceMotion.setAttribute("aria-pressed", String(enabled));
    }
    if (reduceMotionText) {
      reduceMotionText.textContent = enabled ? "Aktif" : "Mati";
    }
  };

  const refreshModeDependentPage = () => {
    if (
      window.location.pathname.includes("detail.html") &&
      typeof window.loadPage === "function"
    ) {
      window.loadPage();
    }
    if (
      window.location.pathname.includes("dashboard.html") &&
      typeof window.refreshDashboardTasks === "function"
    ) {
      window.refreshDashboardTasks();
    }
  };

  window.toggleAdhdMode = () => {
    const enabled = localStorage.getItem("adhdMode") !== "on";
    localStorage.setItem("adhdMode", enabled ? "on" : "off");
    applyAdhdMode(enabled);
    refreshModeDependentPage();
  };

  window.toggleReducedMotion = () => {
    const enabled = localStorage.getItem("reduceMotion") !== "on";
    localStorage.setItem("reduceMotion", enabled ? "on" : "off");
    applyReducedMotion(enabled);
  };

  const applyDyslexiaLevel = (level) => {
    document.body.classList.remove(...dyslexiaClasses);
    if (level > 0) {
      document.body.classList.add(dyslexiaClasses[level - 1]);
    }

    if (btnDyslexia) {
      btnDyslexia.setAttribute("aria-pressed", String(level > 0));
    }
    if (dyslexiaLevelText) {
      dyslexiaLevelText.textContent = levelLabels[level];
    }
  };

  const getSavedLevel = () => {
    const level = Number.parseInt(
      localStorage.getItem("dyslexiaLevel") || "0",
      10,
    );
    return Number.isInteger(level) && level >= 0 && level <= 3 ? level : 0;
  };

  window.cycleDyslexiaMode = () => {
    const currentLevel = (getSavedLevel() + 1) % 4;
    applyDyslexiaLevel(currentLevel);
    localStorage.setItem("dyslexiaLevel", currentLevel);
  };

  window.resetAccessibility = () => {
    localStorage.removeItem("dyslexiaLevel");
    localStorage.removeItem("dyslexia");
    localStorage.removeItem("adhdMode");
    localStorage.removeItem("reduceMotion");
    applyAdhdMode(false);
    applyReducedMotion(false);
    applyDyslexiaLevel(0);
    refreshModeDependentPage();
    if (typeof window.resetFocusTimer === "function") {
      window.resetFocusTimer();
    }
    showToast("Pengaturan aksesibilitas dikembalikan ke awal.", "success");
  };

  applyAdhdMode(localStorage.getItem("adhdMode") === "on");
  applyReducedMotion(localStorage.getItem("reduceMotion") === "on");
  applyDyslexiaLevel(getSavedLevel());
});
