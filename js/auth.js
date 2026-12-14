const db = window.getAppSupabaseClient();

const authForm = document.getElementById("authForm");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const errorMsg = document.getElementById("errorMsg");
const loginModal = document.getElementById("loginModal");
const btnShowLogin = document.getElementById("btnShowLogin");
const btnCloseModal = document.getElementById("btnCloseModal");
const loginBtn = document.getElementById("loginBtn");
const registerBtn = document.getElementById("registerBtn");

let authPending = false;

function showAuthError(message) {
  errorMsg.textContent = message;
  errorMsg.classList.remove("hidden");
}

function clearAuthError() {
  errorMsg.textContent = "";
  errorMsg.classList.add("hidden");
}

function setAuthLoading(loading, activeAction = "") {
  authPending = loading;
  loginBtn.disabled = loading;
  registerBtn.disabled = loading;
  loginBtn.textContent = loading && activeAction === "login" ? "Memproses…" : "Login";
  registerBtn.textContent =
    loading && activeAction === "register" ? "Mendaftarkan…" : "Daftar Akun Baru";
}

function getSafeAuthErrorMessage(error, fallback) {
  const message = String(error?.message || "").toLowerCase();
  if (message.includes("invalid login credentials")) {
    return "Email atau password tidak sesuai.";
  }
  if (message.includes("email not confirmed")) {
    return "Email belum dikonfirmasi. Periksa kotak masuk email Anda.";
  }
  if (message.includes("already registered") || message.includes("already been registered")) {
    return "Email ini sudah terdaftar. Silakan Login.";
  }
  if (message.includes("rate limit")) {
    return "Terlalu banyak percobaan. Silakan tunggu beberapa saat lagi.";
  }
  return fallback;
}

btnShowLogin.addEventListener("click", () => {
  loginModal.removeAttribute("inert");
  loginModal.setAttribute("aria-hidden", "false");
  loginModal.classList.remove("hidden");
  clearAuthError();
  emailInput.focus();
});

function closeLoginModal() {
  if (authPending) return;
  loginModal.classList.add("hidden");
  loginModal.setAttribute("aria-hidden", "true");
  loginModal.setAttribute("inert", "");
  clearAuthError();
  btnShowLogin.focus();
}

btnCloseModal.addEventListener("click", closeLoginModal);

loginModal.addEventListener("click", (e) => {
  if (e.target === loginModal) {
    closeLoginModal();
  }
});

document.addEventListener("keydown", (event) => {
  if (loginModal.classList.contains("hidden")) return;

  if (event.key === "Escape") {
    closeLoginModal();
    return;
  }
  if (event.key !== "Tab") return;

  const focusable = Array.from(
    loginModal.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => element instanceof HTMLElement && element.offsetParent);
  if (focusable.length === 0) {
    event.preventDefault();
    loginModal.focus();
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

async function checkSession() {
  try {
    const {
      data: { session },
      error,
    } = await db.auth.getSession();
    if (error) throw error;
    if (session) {
      window.location.href = "dashboard.html";
    }
  } catch (error) {
    console.error("Gagal memeriksa sesi aktif:", error);
  }
}
checkSession();

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (authPending) return;
  clearAuthError();

  const email = emailInput.value.trim();
  const password = passwordInput.value;
  if (!email || !password) {
    showAuthError("Isi email dan password terlebih dahulu.");
    return;
  }

  setAuthLoading(true, "login");
  try {
    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) {
      showAuthError(getSafeAuthErrorMessage(error, "Login gagal. Periksa kembali data Anda."));
      return;
    }
    window.location.href = "dashboard.html";
  } catch (error) {
    console.error("Gagal login:", error);
    showAuthError("Layanan autentikasi tidak dapat dihubungi. Silakan coba lagi.");
  } finally {
    setAuthLoading(false);
  }
});

registerBtn.addEventListener("click", async () => {
  if (authPending) return;
  clearAuthError();

  const email = emailInput.value.trim();
  const password = passwordInput.value;
  if (!email || !password) {
    showAuthError("Isi email dan password terlebih dahulu.");
    return;
  }
  if (password.length < 6) {
    showAuthError("Password minimal 6 karakter.");
    passwordInput.focus();
    return;
  }

  setAuthLoading(true, "register");
  try {
    const { data, error } = await db.auth.signUp({ email, password });
    if (error) {
      showAuthError(getSafeAuthErrorMessage(error, "Pendaftaran gagal. Silakan coba lagi."));
      return;
    }

    if (data.session) {
      showToast("Pendaftaran berhasil. Mengalihkan ke Dashboard.", "success");
      window.setTimeout(() => {
        window.location.href = "dashboard.html";
      }, 1000);
    } else {
      showToast("Pendaftaran berhasil. Periksa email untuk konfirmasi lalu Login.", "success");
    }
  } catch (error) {
    console.error("Gagal mendaftar:", error);
    showAuthError("Layanan pendaftaran tidak dapat dihubungi. Silakan coba lagi.");
  } finally {
    setAuthLoading(false);
  }
});
