(() => {
  const SUPABASE_URL = "https://pnvrlmchkhkymxmpxqac.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable__S5YPgh-lZlC4vN52wPWIQ_965A595u";
  let supabaseClient;

  window.getAppSupabaseClient = () => {
    if (!supabaseClient) {
      supabaseClient = window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_ANON_KEY,
      );
    }
    return supabaseClient;
  };

  const updateUserNames = async () => {
    const targets = document.querySelectorAll("[data-user-name]");
    if (targets.length === 0) return;

    try {
      const { data, error } = await window
        .getAppSupabaseClient()
        .auth.getSession();
      if (error) throw error;

      const email = data.session?.user?.email || "";
      const username = email.split("@")[0] || "Mahasiswa";
      targets.forEach((element) => {
        element.textContent = username;
      });
    } catch (error) {
      console.error("Gagal memuat nama pengguna:", error);
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", updateUserNames, {
      once: true,
    });
  } else {
    updateUserNames();
  }
})();
