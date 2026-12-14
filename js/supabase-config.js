(() => {
  const STAGING_CONFIG = {
    environment: "staging",
    projectRef: "vdmcivtzzbicejqmpuld",
    url: "https://vdmcivtzzbicejqmpuld.supabase.co",
    publishableKey: "sb_publishable_xxTeMoZY0uxEOV7xuMpfCw_-Qcz3BcJ",
  };

  let supabaseClient = null;

  window.NEUROHELPER_CONFIG = Object.freeze({ ...STAGING_CONFIG });

  window.getAppSupabaseClient = () => {
    if (!supabaseClient) {
      if (!window.supabase || typeof window.supabase.createClient !== "function") {
        throw new Error("Library Supabase belum dimuat.");
      }
      supabaseClient = window.supabase.createClient(
        STAGING_CONFIG.url,
        STAGING_CONFIG.publishableKey,
      );
    }
    return supabaseClient;
  };

  window.requireAppSession = async (client = window.getAppSupabaseClient()) => {
    const {
      data: { session },
      error,
    } = await client.auth.getSession();
    if (error) throw error;
    if (!session) {
      window.location.href = "index.html";
      return null;
    }
    return session;
  };

  const TASK_LABELS = {
    pending: "Belum mulai",
    in_progress: "Sedang dikerjakan",
    completed: "Selesai",
    submitted: "Dikumpulkan",
  };

  const SUBTASK_LABELS = {
    pending: "Belum selesai",
    completed: "Selesai",
  };

  const LEGACY_TASK_MAP = {
    "Belum Selesai": "pending",
    Selesai: "completed",
    Terkumpul: "submitted",
  };

  const LEGACY_SUBTASK_MAP = {
    "Belum Selesai": "pending",
    Selesai: "completed",
  };

  window.NH_STATUS = Object.freeze({
    TASK_VALUES: Object.freeze(["pending", "in_progress", "completed", "submitted"]),
    SUBTASK_VALUES: Object.freeze(["pending", "completed"]),
    normalizeTask(value) {
      if (TASK_LABELS[value]) return value;
      return LEGACY_TASK_MAP[value] || "pending";
    },
    normalizeSubtask(value) {
      if (SUBTASK_LABELS[value]) return value;
      return LEGACY_SUBTASK_MAP[value] || "pending";
    },
    getTaskLabel(value) {
      const normalized = this.normalizeTask(value);
      return TASK_LABELS[normalized];
    },
    getSubtaskLabel(value) {
      const normalized = this.normalizeSubtask(value);
      return SUBTASK_LABELS[normalized];
    },
    isTaskSubmitted(value) {
      return this.normalizeTask(value) === "submitted";
    },
    isSubtaskCompleted(value) {
      return this.normalizeSubtask(value) === "completed";
    },
  });
})();
