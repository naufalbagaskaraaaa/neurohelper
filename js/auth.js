// ==========================================
// GANTI DENGAN ANON KEY KAMU
// ==========================================
const SUPABASE_URL = "https://pnvrlmchkhkymxmpxqac.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable__S5YPgh-lZlC4vN52wPWIQ_965A595u";

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Elemen DOM
const authForm = document.getElementById("authForm");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const errorMsg = document.getElementById("errorMsg");
const loginModal = document.getElementById("loginModal");
const btnShowLogin = document.getElementById("btnShowLogin");
const btnCloseModal = document.getElementById("btnCloseModal");

// ==========================================
// LOGIKA MODAL (Buka/Tutup)
// ==========================================
btnShowLogin.addEventListener("click", () => {
  loginModal.classList.remove("hidden");
});

btnCloseModal.addEventListener("click", () => {
  loginModal.classList.add("hidden");
  errorMsg.classList.add("hidden");
});

// Menutup modal jika klik di luar kotak form
loginModal.addEventListener("click", (e) => {
  if (e.target === loginModal) {
    loginModal.classList.add("hidden");
    errorMsg.classList.add("hidden");
  }
});

// ==========================================
// CEK SESI (Jika sudah login, langsung ke Dashboard)
// ==========================================
async function checkSession() {
  const {
    data: { session },
  } = await db.auth.getSession();
  if (session) {
    window.location.href = "dashboard.html";
  }
}
checkSession();

// ==========================================
// FUNGSI LOGIN
// ==========================================
authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorMsg.classList.add("hidden");

  const { data, error } = await db.auth.signInWithPassword({
    email: emailInput.value,
    password: passwordInput.value,
  });

  if (error) {
    errorMsg.textContent = error.message;
    errorMsg.classList.remove("hidden");
  } else {
    window.location.href = "dashboard.html"; // Sukses login
  }
});

// ==========================================
// FUNGSI DAFTAR (REGISTER)
// ==========================================
document.getElementById("registerBtn").addEventListener("click", async () => {
  errorMsg.classList.add("hidden");

  if (!emailInput.value || !passwordInput.value) {
    errorMsg.textContent = "Isi email dan password terlebih dahulu!";
    errorMsg.classList.remove("hidden");
    return;
  }

  const { data, error } = await db.auth.signUp({
    email: emailInput.value,
    password: passwordInput.value,
  });

  if (error) {
    errorMsg.textContent = error.message;
    errorMsg.classList.remove("hidden");
  } else {
    if (data.session) {
      showToast("Pendaftaran berhasil! Mengalihkan ke Dashboard.", "success");
      window.setTimeout(() => {
        window.location.href = "dashboard.html";
      }, 1200);
    } else {
      showToast("Pendaftaran berhasil! Silakan klik Login.", "success");
    }
  }
});
