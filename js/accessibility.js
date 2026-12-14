document.addEventListener("DOMContentLoaded", () => {
  // Suntikkan CSS untuk 3 Level Disleksia
  const style = document.createElement("style");
  style.innerHTML = `
    @import url('https://fonts.cdnfonts.com/css/open-dyslexic');

    /* LEVEL 1: OpenDyslexic Font + Spasi Normal */
    body.dyslexia-level-1,
    body.dyslexia-level-1 * {
      font-family: 'Open-Dyslexic', 'Comic Sans MS', 'Arial', sans-serif !important;
      letter-spacing: 0.05em !important;
      word-spacing: 0.1em !important;
      line-height: 1.6 !important;
    }

    /* LEVEL 2: Sans-Serif Bersih + Rata Kiri */
    body.dyslexia-level-2,
    body.dyslexia-level-2 * {
      font-family: 'Trebuchet MS', 'Arial', sans-serif !important;
      letter-spacing: 0.08em !important;
      word-spacing: 0.15em !important;
      line-height: 1.8 !important;
      text-align: left !important;
    }

    /* LEVEL 3: Spasi Ekstra Lebar + Penebalan */
    body.dyslexia-level-3,
    body.dyslexia-level-3 * {
      font-family: 'Arial', sans-serif !important;
      letter-spacing: 0.15em !important;
      word-spacing: 0.3em !important;
      line-height: 2.2 !important;
      font-weight: 500 !important;
      text-align: left !important;
    }

    /* Penyesuaian khusus agar judul/heading tetap rapi di semua level */
    body[class*="dyslexia-level"] h1,
    body[class*="dyslexia-level"] h2,
    body[class*="dyslexia-level"] h3 {
      letter-spacing: 0.1em !important;
    }
  `;
  document.head.appendChild(style);

  const fabAccess = document.getElementById("fabAccess");
  const accessSidebar = document.getElementById("accessSidebar");
  const accessOverlay = document.getElementById("accessOverlay");
  const closeAccess = document.getElementById("closeAccess");
  const btnDyslexia = document.getElementById("btnDyslexia");
  const btnAdhd = document.getElementById("btnAdhd");
  const fabTimer = document.getElementById("fabTimer");
  const normalView = document.getElementById("normalView");
  const adhdView = document.getElementById("adhdView");
  const dyslexiaLevelText = document.getElementById("dyslexiaLevelText");
  const dyslexiaClasses = [
    "dyslexia-level-1",
    "dyslexia-level-2",
    "dyslexia-level-3",
  ];
  const levelLabels = [
    "Default (Mati)",
    "Level 1 (Font Khusus)",
    "Level 2 (Spasi Lebar)",
    "Level 3 (Ekstra Jelas)",
  ];

  // Buka & Tutup Menu
  fabAccess?.addEventListener("click", () => {
    accessSidebar.classList.remove("translate-x-full");
    accessOverlay.classList.remove("hidden");
  });

  const closeMenu = () => {
    accessSidebar.classList.add("translate-x-full");
    accessOverlay.classList.add("hidden");
  };

  closeAccess?.addEventListener("click", closeMenu);
  accessOverlay?.addEventListener("click", closeMenu);

  const setViewVisibility = (element, visible, displayMode) => {
    if (!element) return;
    element.classList.toggle("hidden", !visible);
    element.style.display = visible ? displayMode : "none";
  };

  const applyAdhdMode = (enabled) => {
    if (normalView && adhdView) {
      setViewVisibility(normalView, !enabled, "grid");
      setViewVisibility(adhdView, enabled, "block");
    }
    if (fabTimer) {
      fabTimer.classList.toggle("hidden", !enabled);
    }

    if (btnAdhd) {
      btnAdhd.setAttribute("aria-pressed", String(enabled));
      if (enabled) {
        btnAdhd.classList.add("bg-blue-600", "text-white");
        btnAdhd.classList.remove("bg-white/10");
      } else {
        btnAdhd.classList.remove("bg-blue-600", "text-white");
        btnAdhd.classList.add("bg-white/10");
      }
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

  const applyDyslexiaLevel = (level) => {
    document.body.classList.remove(...dyslexiaClasses);
    if (level > 0) {
      document.body.classList.add(dyslexiaClasses[level - 1]);
      if (btnDyslexia) {
        btnDyslexia.classList.add("bg-yellow-500", "text-black");
        btnDyslexia.classList.remove("bg-white/10");
      }
    } else if (btnDyslexia) {
      btnDyslexia.classList.remove("bg-yellow-500", "text-black");
      btnDyslexia.classList.add("bg-white/10");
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

  // LOGIKA CYCLE MODE DISLEKSIA (0 -> 1 -> 2 -> 3 -> 0)
  window.cycleDyslexiaMode = () => {
    const currentLevel = (getSavedLevel() + 1) % 4;
    applyDyslexiaLevel(currentLevel);
    localStorage.setItem("dyslexiaLevel", currentLevel);
  };

  // Reset Pengaturan
  window.resetAccessibility = () => {
    localStorage.removeItem("dyslexiaLevel");
    localStorage.removeItem("dyslexia");
    localStorage.removeItem("adhdMode");
    applyAdhdMode(false);
    applyDyslexiaLevel(0);
    refreshModeDependentPage();
    if (typeof window.resetFocusTimer === "function") {
      window.resetFocusTimer();
    }
    showToast("Pengaturan aksesibilitas dikembalikan ke awal.", "success");
  };

  applyAdhdMode(localStorage.getItem("adhdMode") === "on");
  applyDyslexiaLevel(getSavedLevel());
});
