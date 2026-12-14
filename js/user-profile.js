(() => {
  const updateUserNames = async () => {
    const targets = document.querySelectorAll("[data-user-name]");
    if (targets.length === 0) return;

    try {
      const client = window.getAppSupabaseClient();
      const { data, error } = await client.auth.getSession();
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
