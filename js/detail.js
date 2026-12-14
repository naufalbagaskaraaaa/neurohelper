const db = window.getAppSupabaseClient();

const urlParams = new URLSearchParams(window.location.search);
const taskId = Number(urlParams.get("id"));
let currentUser = null;
let currentTask = null;
let currentTaskName = "Tugas";
let currentTaskDeadlineLocal = "";
let currentSubtasks = [];
let previewSuggestions = [];
let isSubmittingTask = false;
let isSavingPreview = false;
let isReorderingSubtasks = false;
const pendingSubtaskUpdates = new Set();

const focusDurationOptions = document.getElementById("focusDurationOptions");
const subtaskListContainer = document.getElementById("subtaskListContainer");
const aiPreviewSection = document.getElementById("aiPreviewSection");
const aiPreviewList = document.getElementById("aiPreviewList");
let selectedFocusDuration = 25;

async function checkAuth() {
  try {
    const session = await window.requireAppSession(db);
    if (!session) return;
    currentUser = session.user;
    await loadPage();
  } catch (error) {
    console.error("Gagal memeriksa sesi:", error);
    showToast("Sesi pengguna tidak dapat diperiksa. Silakan coba lagi.", "error");
  }
}
checkAuth();

document.getElementById("logoutBtn").addEventListener("click", async () => {
  const { error } = await db.auth.signOut();
  if (error) {
    console.error("Gagal keluar:", error);
    showToast("Gagal keluar. Silakan coba lagi.", "error");
    return;
  }
  window.location.href = "index.html";
});

document
  .getElementById("editPersonalDeadlineButton")
  .addEventListener("click", editPersonalDeadline);
document
  .getElementById("normalEditDeadlineButton")
  .addEventListener("click", editPersonalDeadline);
document
  .getElementById("editTaskButton")
  .addEventListener("click", openEditTaskModal);
document
  .getElementById("adhdEditTaskButton")
  .addEventListener("click", openEditTaskModal);
document
  .getElementById("reopenSubmittedTaskButton")
  .addEventListener("click", openEditTaskModal);
document
  .getElementById("deleteTaskButton")
  .addEventListener("click", requestDeleteTask);
document
  .getElementById("adhdDeleteTaskButton")
  .addEventListener("click", requestDeleteTask);
document
  .getElementById("submittedDeleteTaskButton")
  .addEventListener("click", requestDeleteTask);
document
  .getElementById("submitTaskButton")
  .addEventListener("click", submitTask);
document
  .getElementById("normalSubmitTaskButton")
  .addEventListener("click", submitTask);
document
  .getElementById("addSubtaskButton")
  .addEventListener("click", addSubtask);
document
  .getElementById("generatePreviewButton")
  .addEventListener("click", openSuggestionPreview);
document
  .getElementById("cancelPreviewButton")
  .addEventListener("click", closeSuggestionPreview);
document
  .getElementById("approvePreviewButton")
  .addEventListener("click", approveSuggestionPreview);
document
  .getElementById("startFocusButton")
  .addEventListener("click", startCurrentFocusTimer);
document
  .getElementById("fabTimer")
  .addEventListener("click", startCurrentFocusTimer);
document
  .getElementById("focusDurationOptions")
  .addEventListener("click", (event) => {
    const button = event.target.closest("[data-focus-duration]");
    if (button) setSelectedFocusDuration(button.dataset.focusDuration);
  });

subtaskListContainer.addEventListener("click", (event) => {
  const button = event.target.closest("[data-subtask-action]");
  if (!button) return;
  const action = button.dataset.subtaskAction;
  const id = Number(button.dataset.subtaskId);
  if (action === "toggle") {
    toggleSubtask(id, button.dataset.subtaskStatus);
  } else if (action === "edit") {
    openEditSubtaskModal(id);
  } else if (action === "delete") {
    requestDeleteSubtask(id);
  } else if (action === "move-up") {
    moveSubtask(id, taskId, -1);
  } else if (action === "move-down") {
    moveSubtask(id, taskId, 1);
  }
});

setSelectedFocusDuration(selectedFocusDuration);

async function loadPage() {
  if (!currentUser) return;
  if (!Number.isSafeInteger(taskId) || taskId <= 0) {
    showToast("Tugas tidak ditemukan.", "error");
    window.location.href = "dashboard.html";
    return;
  }

  let task = null;
  let error = null;
  try {
    const res = await db
      .from("tasks")
      .select("*")
      .eq("task_id", taskId)
      .eq("user_id", currentUser.id)
      .maybeSingle();
    task = res.data;
    error = res.error;
  } catch (err) {
    error = err;
  }

  if (error || !task) {
    if (error) console.error("Gagal memuat tugas:", error);
    showToast("Tugas tidak ditemukan atau tidak dapat diakses.", "error");
    window.location.href = "dashboard.html";
    return;
  }

  currentTask = task;
  renderTaskDetails(task);

  if (window.NH_STATUS.isTaskSubmitted(task.status)) {
    showTaskSubmitted();
    return;
  }

  document.getElementById("taskSubmittedBanner").classList.add("hidden");
  document.getElementById("subtasksWorkspace").classList.remove("hidden");
  const submitButtons = [
    document.getElementById("submitTaskButton"),
    document.getElementById("normalSubmitTaskButton"),
  ];
  submitButtons.forEach((btn) => {
    btn.hidden = false;
    btn.disabled = false;
  });

  const isAdhdMode = localStorage.getItem("adhdMode") === "on";
  document.getElementById("normalDetailView").classList.toggle("hidden", isAdhdMode);
  document.getElementById("adhdDetailView").classList.toggle("hidden", !isAdhdMode);
  document.getElementById("fabTimer").classList.toggle("hidden", !isAdhdMode);

  await renderSubtasksSection();
}

window.loadPage = loadPage;

function toLocalDateTimeInputValue(isoValue) {
  if (!isoValue) return "";
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function renderTaskDetails(task) {
  currentTaskName = task.nama_tugas;
  const statusKey = window.NH_STATUS.normalizeTask(task.status);
  const statusLabel = window.NH_STATUS.getTaskLabel(statusKey);

  document.getElementById("breadcrumbTitle").textContent = task.nama_tugas;
  document.getElementById("taskTitle").textContent = task.nama_tugas;
  document.getElementById("adhdTaskTitle").textContent = task.nama_tugas;
  document.getElementById("taskIdDisplay").textContent = `Tugas #${task.task_id}`;
  document.getElementById("taskDescription").textContent =
    task.deskripsi || "Tidak ada petunjuk pengerjaan.";
  document.getElementById("adhdTaskDescription").textContent =
    task.deskripsi || "";

  ["normalTaskStatusBadge", "adhdTaskStatusBadge"].forEach((badgeId) => {
    const badge = document.getElementById(badgeId);
    if (!badge) return;
    badge.className = `status-badge status-badge--${statusKey}`;
    badge.textContent = statusLabel;
  });

  const personalDeadlineText = document.getElementById("personalDeadlineText");
  if (task.deadline) {
    const date = new Date(task.deadline);
    currentTaskDeadlineLocal = toLocalDateTimeInputValue(task.deadline);
    const formattedDeadline = date.toLocaleString("id-ID", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    document.getElementById("taskDeadline").textContent = `${formattedDeadline} WIB`;
    personalDeadlineText.textContent = `${formattedDeadline} WIB`;
  } else {
    currentTaskDeadlineLocal = "";
    document.getElementById("taskDeadline").textContent = "Belum ditentukan";
    personalDeadlineText.textContent = "Belum ditentukan";
  }
}

function openEditTaskModal() {
  if (!currentTask || !currentUser) return;
  const currentStatus = window.NH_STATUS.normalizeTask(currentTask.status);

  window.showFormModal(
    "Edit tugas",
    [
      {
        name: "nama_tugas",
        label: "Nama tugas",
        type: "text",
        required: true,
        maxLength: 150,
        value: currentTask.nama_tugas,
      },
      {
        name: "deskripsi",
        label: "Petunjuk pengerjaan (opsional)",
        type: "textarea",
        rows: 3,
        maxLength: 1000,
        value: currentTask.deskripsi || "",
      },
      {
        name: "deadline",
        label: "Batas waktu (opsional)",
        type: "datetime-local",
        value: currentTaskDeadlineLocal,
      },
      {
        name: "status",
        label: "Status tugas",
        type: "select",
        value: currentStatus,
        options: [
          { value: "pending", label: "Belum mulai" },
          { value: "in_progress", label: "Sedang dikerjakan" },
          { value: "completed", label: "Selesai" },
          { value: "submitted", label: "Dikumpulkan" },
        ],
      },
    ],
    async (values, showFormError) => {
      let deadlineIso = null;
      if (values.deadline) {
        const parsed = new Date(values.deadline);
        if (Number.isNaN(parsed.getTime())) {
          showFormError("Format tanggal batas waktu tidak valid.");
          return false;
        }
        deadlineIso = parsed.toISOString();
      }

      const { data, error } = await db
        .from("tasks")
        .update({
          nama_tugas: values.nama_tugas,
          deskripsi: values.deskripsi || null,
          deadline: deadlineIso,
          status: window.NH_STATUS.normalizeTask(values.status),
        })
        .eq("task_id", taskId)
        .eq("user_id", currentUser.id)
        .select("task_id")
        .maybeSingle();

      if (error || !data) {
        console.error("Gagal memperbarui tugas:", error);
        showFormError("Tugas tidak dapat diperbarui. Silakan coba lagi.");
        return false;
      }

      showToast("Perubahan tugas berhasil disimpan.", "success");
      await loadPage();
      return true;
    },
    { submitLabel: "Simpan perubahan", savingLabel: "Menyimpan…" },
  );
}

function editPersonalDeadline() {
  if (!currentTask || !currentUser) return;
  window.showFormModal(
    "Ubah batas waktu tugas",
    [
      {
        name: "deadline",
        label: "Tanggal dan jam batas waktu",
        type: "datetime-local",
        value: currentTaskDeadlineLocal,
        hint: "Kosongkan bila ingin menghapus batas waktu.",
      },
    ],
    async (values, showFormError) => {
      let deadlineIso = null;
      if (values.deadline) {
        const parsed = new Date(values.deadline);
        if (Number.isNaN(parsed.getTime())) {
          showFormError("Tanggal batas waktu tidak valid.");
          return false;
        }
        deadlineIso = parsed.toISOString();
      }

      const { data, error } = await db
        .from("tasks")
        .update({ deadline: deadlineIso })
        .eq("task_id", taskId)
        .eq("user_id", currentUser.id)
        .select("task_id")
        .maybeSingle();

      if (error || !data) {
        console.error("Gagal memperbarui batas waktu:", error);
        showFormError("Batas waktu tidak dapat diperbarui.");
        return false;
      }

      showToast("Batas waktu tugas berhasil diperbarui.", "success");
      await loadPage();
      return true;
    },
    { submitLabel: "Simpan batas waktu", savingLabel: "Menyimpan…" },
  );
}

async function requestDeleteTask() {
  if (!currentTask || !currentUser) return;

  try {
    const { count, error } = await db
      .from("subtasks")
      .select("subtask_id", { count: "exact", head: true })
      .eq("task_id", taskId);
    if (error) throw error;

    if ((count || 0) > 0) {
      window.showInfoModal(
        "Tugas tidak dapat dihapus",
        `Tugas "${currentTaskName}" masih memiliki ${count} langkah kecil. Hapus seluruh langkah kecil terlebih dahulu sebelum menghapus tugas ini (aturan RESTRICT).`,
      );
      return;
    }
  } catch (error) {
    console.error("Gagal memeriksa subtugas sebelum hapus:", error);
    showToast("Tidak dapat memeriksa langkah kecil sebelum menghapus.", "error");
    return;
  }

  window.showConfirm(
    "Hapus tugas",
    `Tugas "${currentTaskName}" akan dihapus secara permanen. Lanjutkan?`,
    async () => {
      try {
        const { data, error } = await db
          .from("tasks")
          .delete()
          .eq("task_id", taskId)
          .eq("user_id", currentUser.id)
          .select("task_id")
          .maybeSingle();

        if (error) {
          if (error.code === "23503") {
            window.showInfoModal(
              "Tugas tidak dapat dihapus",
              "Tugas masih memiliki langkah kecil. Hapus semua langkah kecil terlebih dahulu.",
            );
            return;
          }
          throw error;
        }
        if (!data) {
          throw new Error("Tugas tidak ditemukan atau sudah dihapus.");
        }

        showToast("Tugas berhasil dihapus.", "success");
        window.setTimeout(() => {
          window.location.href = "dashboard.html";
        }, 600);
      } catch (error) {
        console.error("Gagal menghapus tugas:", error);
        showToast("Tugas belum dapat dihapus. Silakan coba lagi.", "error");
      }
    },
    { destructive: true, confirmLabel: "Ya, Hapus Tugas" },
  );
}

function submitTask() {
  if (isSubmittingTask) return;
  showConfirm(
    "Tandai tugas dikumpulkan",
    "Status tugas akan berubah menjadi dikumpulkan.",
    submitTaskConfirmed,
  );
}

async function submitTaskConfirmed() {
  if (isSubmittingTask || !currentUser) return;
  isSubmittingTask = true;
  const submitButtons = [
    document.getElementById("submitTaskButton"),
    document.getElementById("normalSubmitTaskButton"),
  ];
  submitButtons.forEach((button) => {
    button.disabled = true;
  });

  try {
    const { data, error } = await db
      .from("tasks")
      .update({ status: "submitted" })
      .eq("task_id", taskId)
      .eq("user_id", currentUser.id)
      .select("task_id, status")
      .maybeSingle();

    if (error) throw error;
    if (!data || data.status !== "submitted") {
      throw new Error("Tugas tidak ditemukan atau status belum diperbarui.");
    }

    showTaskSubmitted();
    localStorage.removeItem("activeTask");
    showToast("Status tugas diperbarui menjadi dikumpulkan.", "success");
    window.setTimeout(() => {
      window.location.href = "dashboard.html";
    }, 900);
  } catch (error) {
    console.error("Gagal mengumpulkan tugas:", error);
    showToast("Tugas belum dapat dikumpulkan. Silakan coba lagi.", "error");
    isSubmittingTask = false;
    submitButtons.forEach((button) => {
      button.disabled = false;
    });
  }
}

function showTaskSubmitted() {
  const uploadButtons = [
    document.getElementById("submitTaskButton"),
    document.getElementById("normalSubmitTaskButton"),
  ];
  uploadButtons.forEach((button) => {
    button.hidden = true;
    button.disabled = true;
  });
  const focusButton = document.getElementById("startFocusButton");
  if (focusButton) {
    focusButton.hidden = true;
    focusButton.disabled = true;
  }

  document.getElementById("normalDetailView").classList.add("hidden");
  document.getElementById("adhdDetailView").classList.add("hidden");
  document.getElementById("subtasksWorkspace").classList.add("hidden");
  document.getElementById("fabTimer").classList.add("hidden");
  document.getElementById("taskSubmittedBanner").classList.remove("hidden");

  document.getElementById("taskSubmittedAt").textContent =
    `Tugas "${currentTaskName}" berstatus dikumpulkan.`;
}

function addSubtask() {
  window.showFormModal(
    "Tambah langkah kecil",
    [
      {
        name: "nama_subtugas",
        label: "Nama langkah kecil",
        type: "text",
        required: true,
        maxLength: 150,
        placeholder: "Contoh: Baca rubrik penilaian tugas",
      },
    ],
    async (values, showFormError) => {
      const lastOrder = currentSubtasks.reduce(
        (maximum, subtask) => Math.max(maximum, subtask.urutan),
        0,
      );
      const { data, error } = await db
        .from("subtasks")
        .insert([
          {
            task_id: taskId,
            nama_subtugas: values.nama_subtugas,
            status: "pending",
            urutan: lastOrder + 1,
          },
        ])
        .select("subtask_id")
        .single();

      if (error || !data) {
        console.error("Gagal menambahkan langkah kecil:", error);
        showFormError("Langkah kecil tidak dapat ditambahkan.");
        return false;
      }

      showToast("Langkah kecil berhasil ditambahkan.", "success");
      await renderSubtasksSection();
      return true;
    },
    { submitLabel: "Tambah langkah", savingLabel: "Menyimpan…" },
  );
}

function openEditSubtaskModal(subtaskId) {
  const target = currentSubtasks.find((item) => item.id === subtaskId);
  if (!target) return;

  window.showFormModal(
    "Edit langkah kecil",
    [
      {
        name: "nama_subtugas",
        label: "Nama langkah kecil",
        type: "text",
        required: true,
        maxLength: 150,
        value: target.text,
      },
      {
        name: "status",
        label: "Status langkah",
        type: "select",
        value: target.status,
        options: [
          { value: "pending", label: "Belum selesai" },
          { value: "completed", label: "Selesai" },
        ],
      },
    ],
    async (values, showFormError) => {
      const { data, error } = await db
        .from("subtasks")
        .update({
          nama_subtugas: values.nama_subtugas,
          status: window.NH_STATUS.normalizeSubtask(values.status),
        })
        .eq("subtask_id", subtaskId)
        .eq("task_id", taskId)
        .select("subtask_id")
        .maybeSingle();

      if (error || !data) {
        console.error("Gagal mengubah langkah kecil:", error);
        showFormError("Langkah kecil tidak dapat diperbarui.");
        return false;
      }

      showToast("Langkah kecil berhasil diperbarui.", "success");
      await renderSubtasksSection();
      return true;
    },
    { submitLabel: "Simpan perubahan", savingLabel: "Menyimpan…" },
  );
}

function requestDeleteSubtask(subtaskId) {
  const target = currentSubtasks.find((item) => item.id === subtaskId);
  if (!target) return;

  window.showConfirm(
    "Hapus langkah kecil",
    `Hapus langkah "${target.text}" dari tugas ini?`,
    async () => {
      try {
        const { data, error } = await db
          .from("subtasks")
          .delete()
          .eq("subtask_id", subtaskId)
          .eq("task_id", taskId)
          .select("subtask_id")
          .maybeSingle();

        if (error) throw error;
        if (!data) {
          throw new Error("Langkah tidak ditemukan.");
        }

        showToast("Langkah kecil berhasil dihapus.", "success");
        await renderSubtasksSection();
      } catch (error) {
        console.error("Gagal menghapus langkah kecil:", error);
        showToast("Langkah kecil belum dapat dihapus.", "error");
      }
    },
    { destructive: true, confirmLabel: "Ya, Hapus" },
  );
}

function buildLocalDraftSuggestions(taskTitle, taskDescription) {
  const shortTitle = (taskTitle || "tugas ini").trim().slice(0, 60);
  const hasDesc = Boolean(taskDescription && taskDescription.trim().length > 0);
  return [
    `Tinjau instruksi dan target untuk ${shortTitle}`,
    hasDesc
      ? "Catat poin penting dari petunjuk pengerjaan"
      : "Tentukan hasil akhir yang ingin dicapai",
    "Kerjakan bagian pertama selama 1 sesi fokus",
    "Periksa kembali kelengkapan hasil sebelum dikumpulkan",
  ];
}

function openSuggestionPreview() {
  const suggestions = buildLocalDraftSuggestions(
    currentTask?.nama_tugas,
    currentTask?.deskripsi,
  );
  previewSuggestions = suggestions.map((text, idx) => ({
    key: idx,
    checked: true,
    text,
  }));
  renderSuggestionPreview();
  aiPreviewSection.classList.remove("hidden");
  aiPreviewList.querySelector("input[type='text']")?.focus();
}

function closeSuggestionPreview() {
  previewSuggestions = [];
  aiPreviewList.textContent = "";
  aiPreviewSection.classList.add("hidden");
}

function renderSuggestionPreview() {
  aiPreviewList.textContent = "";
  previewSuggestions.forEach((item, idx) => {
    const row = document.createElement("div");
    row.className = "subtask-preview__row";

    const check = document.createElement("input");
    check.type = "checkbox";
    check.id = `previewCheck_${idx}`;
    check.checked = item.checked;
    check.setAttribute("aria-label", `Pilih saran langkah ${idx + 1}`);
    check.addEventListener("change", () => {
      item.checked = check.checked;
    });

    const input = document.createElement("input");
    input.type = "text";
    input.value = item.text;
    input.maxLength = 150;
    input.autocomplete = "off";
    input.className = "field-control";
    input.setAttribute("aria-label", `Teks saran langkah ${idx + 1}`);
    input.addEventListener("input", () => {
      item.text = input.value;
    });

    row.append(check, input);
    aiPreviewList.appendChild(row);
  });
}

async function approveSuggestionPreview() {
  if (isSavingPreview) return;
  const approved = previewSuggestions
    .filter((item) => item.checked)
    .map((item) => item.text.trim())
    .filter(Boolean);

  if (approved.length === 0) {
    showToast("Pilih minimal satu langkah yang tidak kosong untuk disimpan.", "error");
    return;
  }

  const approveBtn = document.getElementById("approvePreviewButton");
  isSavingPreview = true;
  approveBtn.disabled = true;
  approveBtn.textContent = "Menyimpan…";

  try {
    let nextOrder = currentSubtasks.reduce(
      (maximum, subtask) => Math.max(maximum, subtask.urutan),
      0,
    );
    const rows = approved.map((nama_subtugas) => {
      nextOrder += 1;
      return {
        task_id: taskId,
        nama_subtugas: nama_subtugas.slice(0, 150),
        status: "pending",
        urutan: nextOrder,
      };
    });

    const { error } = await db.from("subtasks").insert(rows);
    if (error) throw error;

    closeSuggestionPreview();
    await renderSubtasksSection();
    showToast(`${rows.length} langkah yang disetujui berhasil disimpan.`, "success");
  } catch (error) {
    console.error("Gagal menyimpan saran langkah:", error);
    showToast("Saran langkah belum dapat disimpan.", "error");
  } finally {
    isSavingPreview = false;
    approveBtn.disabled = false;
    approveBtn.textContent = "Simpan langkah terpilih";
  }
}

async function renderSubtasksSection() {
  subtaskListContainer.textContent = "Memuat langkah kecil…";
  const subtasks = await fetchSubtasks();
  if (subtasks === null) {
    subtaskListContainer.textContent =
      "Langkah kecil tidak dapat dimuat. Silakan coba lagi.";
    document.getElementById("subtaskProgressText").textContent =
      "Progres belum tersedia";
    document.getElementById("startFocusButton").disabled = true;
    return;
  }

  const normalizedSubtasks = subtasks.map((subtask) => {
    const status = window.NH_STATUS.normalizeSubtask(subtask.status);
    return {
      id: Number(subtask.subtask_id),
      urutan: Number(subtask.urutan) || 0,
      text: String(subtask.nama_subtugas || "Langkah tanpa judul"),
      status,
      is_complete: status === "completed",
    };
  });

  if (
    normalizedSubtasks.some(
      (subtask) => !Number.isSafeInteger(subtask.id) || subtask.id <= 0,
    )
  ) {
    console.error("Data subtugas memiliki subtask_id yang tidak valid.");
    subtaskListContainer.textContent = "Data langkah kecil tidak valid.";
    document.getElementById("subtaskProgressText").textContent =
      "Progres belum tersedia";
    document.getElementById("startFocusButton").disabled = true;
    return;
  }

  renderSubtasks(normalizedSubtasks);
}

async function fetchSubtasks() {
  const { data: subtasks, error } = await db
    .from("subtasks")
    .select("*")
    .eq("task_id", taskId)
    .order("urutan", { ascending: true })
    .order("subtask_id", { ascending: true });

  if (error) {
    console.error("Gagal memuat subtugas:", error);
    return null;
  }

  return subtasks || [];
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function renderSubtasks(subtasks) {
  const progressText = document.getElementById("subtaskProgressText");
  const currentStepNumber = document.getElementById("currentStepNumber");
  const startFocusButton = document.getElementById("startFocusButton");
  currentSubtasks = subtasks;
  subtaskListContainer.textContent = "";

  if (subtasks.length === 0) {
    const emptyBox = document.createElement("div");
    emptyBox.className = "empty-state";
    const emptyTitle = document.createElement("p");
    emptyTitle.className = "empty-state__title";
    emptyTitle.textContent = "Belum ada langkah kecil untuk tugas ini.";
    const emptyHint = document.createElement("p");
    emptyHint.className = "empty-state__text";
    emptyHint.textContent =
      "Tambahkan langkah secara manual atau buat draf saran untuk ditinjau terlebih dahulu.";
    const emptyActions = document.createElement("div");
    emptyActions.className = "empty-state__actions";

    const manualBtn = document.createElement("button");
    manualBtn.type = "button";
    manualBtn.className = "ui-button ui-button--primary";
    manualBtn.textContent = "Tambah langkah manual";
    manualBtn.addEventListener("click", addSubtask);

    const previewBtn = document.createElement("button");
    previewBtn.type = "button";
    previewBtn.className = "ui-button ui-button--secondary";
    previewBtn.textContent = "Buat saran langkah (preview)";
    previewBtn.addEventListener("click", openSuggestionPreview);

    emptyActions.append(manualBtn, previewBtn);
    emptyBox.append(emptyTitle, emptyHint, emptyActions);
    subtaskListContainer.appendChild(emptyBox);

    progressText.textContent = "0 dari 0 selesai (0%)";
    currentStepNumber.textContent = "0";
    startFocusButton.disabled = true;
    return;
  }

  const completedCount = subtasks.filter((subtask) => subtask.is_complete).length;
  const currentSubtask = subtasks.find((subtask) => !subtask.is_complete);
  const progressPercent = Math.round((completedCount / subtasks.length) * 100);
  progressText.textContent =
    `${completedCount} dari ${subtasks.length} selesai (${progressPercent}%)`;
  currentStepNumber.textContent = currentSubtask
    ? String(subtasks.indexOf(currentSubtask) + 1)
    : String(subtasks.length);
  startFocusButton.disabled = !currentSubtask;
  startFocusButton.hidden = false;

  subtasks.forEach((subtask, index) => {
    const safeText = escapeHtml(subtask.text);
    const duration = escapeHtml(getSelectedFocusDuration());
    const isCurrent = currentSubtask && subtask.id === currentSubtask.id;
    const reorderControls = renderReorderControls(subtask, index, subtasks.length);

    const rowClasses = subtask.is_complete
      ? "subtask-row subtask-row--done"
      : isCurrent
        ? "subtask-row subtask-row--current"
        : "subtask-row";

    const toggleButton = subtask.is_complete
      ? `<button type="button" data-subtask-action="toggle" data-subtask-id="${subtask.id}" data-subtask-status="completed" aria-label="Kembalikan ${safeText} ke belum selesai" aria-pressed="true" class="subtask-toggle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></button>`
      : `<button type="button" data-subtask-action="toggle" data-subtask-id="${subtask.id}" data-subtask-status="pending" aria-label="Tandai ${safeText} selesai" aria-pressed="false" class="subtask-toggle"></button>`;

    const bodyMarkup = subtask.is_complete
      ? `<p class="subtask-title">${index + 1}. ${safeText}</p>
         <p class="subtask-meta">Selesai</p>`
      : isCurrent
        ? `<div class="task-row__top" style="margin-bottom: 0.25rem">
             <span class="tag">Fokus sekarang</span>
             <span class="subtask-meta" data-subtask-duration style="margin-top: 0">${duration} menit</span>
           </div>
           <p class="subtask-title">${index + 1}. ${safeText}</p>`
        : `<p class="subtask-title">${index + 1}. ${safeText}</p>
           <p class="subtask-meta"><span data-subtask-duration>${duration} menit</span></p>`;

    const actionControls = `
      <div class="subtask-actions">
        <button type="button" data-subtask-action="edit" data-subtask-id="${subtask.id}" aria-label="Edit langkah ${safeText}" class="ui-button ui-button--secondary ui-button--sm">Edit</button>
        <button type="button" data-subtask-action="delete" data-subtask-id="${subtask.id}" aria-label="Hapus langkah ${safeText}" class="ui-button ui-button--danger ui-button--sm">Hapus</button>
        ${reorderControls}
      </div>`;

    const html = `
      <div class="${rowClasses}" role="listitem">
        ${toggleButton}
        <div class="subtask-body">
          ${bodyMarkup}
        </div>
        ${actionControls}
      </div>`;

    subtaskListContainer.insertAdjacentHTML("beforeend", html);
  });
}

function getSelectedFocusDuration() {
  return selectedFocusDuration;
}

function setSelectedFocusDuration(value) {
  const duration = Number(value);
  if (![10, 15, 25, 45].includes(duration)) return;

  selectedFocusDuration = duration;
  focusDurationOptions
    .querySelectorAll("[data-focus-duration]")
    .forEach((button) => {
      const active = Number(button.dataset.focusDuration) === duration;
      button.setAttribute("aria-pressed", String(active));
    });
  updateSubtaskDurationLabels();
}

function updateSubtaskDurationLabels() {
  const selectedDuration = getSelectedFocusDuration();
  document.querySelectorAll("[data-subtask-duration]").forEach((label) => {
    label.textContent = `${selectedDuration} menit`;
  });
}

function renderReorderControls(subtask, index, total) {
  const upDisabled = index === 0;
  const downDisabled = index === total - 1;
  const safeText = escapeHtml(subtask.text);
  return `
    <div class="reorder-group">
      <button
        type="button"
        data-subtask-action="move-up"
        data-subtask-id="${subtask.id}"
        aria-label="Pindahkan langkah ${safeText} ke atas"
        title="Pindahkan ke atas"
        ${upDisabled ? "disabled" : ""}
        class="reorder-button"
      >↑</button>
      <button
        type="button"
        data-subtask-action="move-down"
        data-subtask-id="${subtask.id}"
        aria-label="Pindahkan langkah ${safeText} ke bawah"
        title="Pindahkan ke bawah"
        ${downDisabled ? "disabled" : ""}
        class="reorder-button"
      >↓</button>
    </div>`;
}

async function moveSubtask(subtask_id, target_task_id, direction) {
  if (
    !Number.isSafeInteger(subtask_id) ||
    subtask_id <= 0 ||
    target_task_id !== taskId ||
    (direction !== -1 && direction !== 1)
  ) {
    showToast("Data langkah untuk mengubah urutan tidak valid.", "error");
    return;
  }
  if (isReorderingSubtasks) return;

  const currentIndex = currentSubtasks.findIndex(
    (subtask) => subtask.id === subtask_id,
  );
  const neighbor = currentSubtasks[currentIndex + direction];
  if (currentIndex < 0 || !neighbor) return;

  const currentSubtask = currentSubtasks[currentIndex];
  const currentOrder = currentSubtask.urutan;
  const neighborOrder = neighbor.urutan;
  const temporaryOrder =
    Math.max(...currentSubtasks.map((subtask) => subtask.urutan)) + 1;

  const updateOrder = async (id, order) => {
    const { data, error } = await db
      .from("subtasks")
      .update({ urutan: order })
      .eq("subtask_id", id)
      .eq("task_id", taskId)
      .select("subtask_id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Langkah tidak ditemukan atau tidak diperbarui.");
  };

  isReorderingSubtasks = true;
  let currentMovedToTemporary = false;
  let neighborMoved = false;
  try {
    await updateOrder(subtask_id, temporaryOrder);
    currentMovedToTemporary = true;
    await updateOrder(neighbor.id, currentOrder);
    neighborMoved = true;
    await updateOrder(subtask_id, neighborOrder);
    await renderSubtasksSection();
    showToast("Urutan langkah berhasil diperbarui.", "success");
  } catch (error) {
    if (neighborMoved) {
      try {
        await updateOrder(neighbor.id, neighborOrder);
      } catch (rollbackError) {
        console.error("Gagal membatalkan perubahan urutan tetangga:", rollbackError);
      }
    }
    if (currentMovedToTemporary) {
      try {
        await updateOrder(subtask_id, currentOrder);
      } catch (rollbackError) {
        console.error("Gagal membatalkan perubahan urutan langkah:", rollbackError);
      }
    }
    console.error("Gagal mengubah urutan subtugas:", error);
    showToast("Urutan langkah tidak dapat diubah.", "error");
  } finally {
    isReorderingSubtasks = false;
  }
}

function startCurrentFocusTimer() {
  const currentSubtask = currentSubtasks.find((subtask) => !subtask.is_complete);
  if (!currentSubtask) {
    showToast("Belum ada langkah kecil yang bisa difokuskan.", "error");
    return;
  }

  const duration = getSelectedFocusDuration();
  const params = new URLSearchParams({
    type: "focus",
    task: currentTaskName,
    subtask: currentSubtask.text,
    task_id: String(taskId),
    subtask_id: String(currentSubtask.id),
    duration: String(duration),
  });
  window.location.href = `timer.html?${params.toString()}`;
}

async function toggleSubtask(id, currentStatus) {
  if (!Number.isSafeInteger(id) || id <= 0) {
    showToast("ID subtugas tidak valid.", "error");
    return;
  }
  const normalizedCurrent = window.NH_STATUS.normalizeSubtask(currentStatus);
  if (pendingSubtaskUpdates.has(id)) return;

  pendingSubtaskUpdates.add(id);
  const newStatus = normalizedCurrent === "completed" ? "pending" : "completed";

  try {
    const { data, error } = await db
      .from("subtasks")
      .update({ status: newStatus })
      .eq("subtask_id", id)
      .eq("task_id", taskId)
      .eq("status", normalizedCurrent)
      .select("subtask_id")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new Error("Langkah tidak ditemukan atau tidak dapat diperbarui.");
    }

    await renderSubtasksSection();
  } catch (error) {
    console.error("Gagal mengubah status subtugas:", error);
    showToast("Langkah tidak dapat diperbarui.", "error");
  } finally {
    pendingSubtaskUpdates.delete(id);
  }
}
