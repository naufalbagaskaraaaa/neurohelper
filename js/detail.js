const SUPABASE_URL = "https://pnvrlmchkhkymxmpxqac.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable__S5YPgh-lZlC4vN52wPWIQ_965A595u";

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const urlParams = new URLSearchParams(window.location.search);
const taskId = Number(urlParams.get("id"));
let currentTaskName = "Tugas";
let currentTaskDeadline = "";
let currentSubtasks = [];
let hasAttemptedSubtaskSeed = false;
let isSubmittingTask = false;
const pendingSubtaskUpdates = new Set();
const focusDurationOptions = document.getElementById("focusDurationOptions");
let selectedFocusDuration = 25;

async function checkAuth() {
  const {
    data: { session },
    error,
  } = await db.auth.getSession();

  if (error) {
    console.error("Gagal memeriksa sesi:", error);
    showToast("Sesi pengguna tidak dapat diperiksa. Silakan coba lagi.", "error");
    return;
  }

  if (!session) {
    window.location.href = "index.html";
    return;
  }

  await loadPage();
}

checkAuth();

document.getElementById("logoutBtn").addEventListener("click", async () => {
  const { error } = await db.auth.signOut();
  if (error) {
    console.error("Gagal keluar:", error);
    showToast("Gagal keluar: " + error.message, "error");
    return;
  }
  window.location.href = "index.html";
});

document
  .getElementById("editPersonalDeadlineButton")
  .addEventListener("click", editPersonalDeadline);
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
  .getElementById("focusDurationOptions")
  .addEventListener("click", (event) => {
    const button = event.target.closest("[data-focus-duration]");
    if (button) setSelectedFocusDuration(button.dataset.focusDuration);
  });
setSelectedFocusDuration(selectedFocusDuration);

async function loadPage() {
  if (!Number.isSafeInteger(taskId) || taskId <= 0) {
    showToast("Tugas tidak ditemukan.", "error");
    window.location.href = "dashboard.html";
    return;
  }

  const { data: task, error } = await db
    .from("tasks")
    .select("*")
    .eq("task_id", taskId)
    .single();

  if (error || !task) {
    if (error) console.error("Gagal memuat tugas:", error);
    showToast("Tugas tidak ditemukan atau tidak dapat diakses.", "error");
    window.location.href = "dashboard.html";
    return;
  }

  renderTaskDetails(task);
  if (task.status === "Terkumpul") {
    showTaskSubmitted(task.updated_at ? new Date(task.updated_at) : null);
    return;
  }

  document.getElementById("taskSubmittedBanner").classList.add("hidden");
  await renderAdhdView();

  const isAdhdMode = localStorage.getItem("adhdMode") === "on";
  if (isAdhdMode) {
    document.getElementById("normalDetailView").classList.add("hidden");
    document.getElementById("adhdDetailView").classList.remove("hidden");
  } else {
    document.getElementById("normalDetailView").classList.remove("hidden");
    document.getElementById("adhdDetailView").classList.add("hidden");
  }
}

window.loadPage = loadPage;

function renderTaskDetails(task) {
  currentTaskName = task.nama_tugas;
  document.getElementById("breadcrumbTitle").textContent = task.nama_tugas;
  document.getElementById("taskTitle").textContent = task.nama_tugas;
  document.getElementById("adhdTaskTitle").textContent = task.nama_tugas;
  document.getElementById("taskIdDisplay").textContent =
    `Tugas #${task.task_id}`;
  document.getElementById("taskDescription").textContent =
    task.deskripsi || "Tidak ada petunjuk pengerjaan.";

  const personalDeadlineText =
    document.getElementById("personalDeadlineText");
  if (task.deadline) {
    const date = new Date(task.deadline);
    currentTaskDeadline = date.toISOString().slice(0, 10);
    const formattedDeadline = date.toLocaleDateString("id-ID", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    document.getElementById("taskDeadline").textContent =
      formattedDeadline + " WIB";
    personalDeadlineText.textContent = date.toLocaleDateString("id-ID", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } else {
    currentTaskDeadline = "";
    document.getElementById("taskDeadline").textContent = "-";
    personalDeadlineText.textContent = "Belum ditentukan";
  }
}

function editPersonalDeadline() {
  showPrompt(
    "Ubah target pribadi",
    currentTaskDeadline || "YYYY-MM-DD",
    async (value) => {
      const dateInput = value.trim();
      if (!dateInput) return;

      const dateParts = dateInput.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!dateParts) {
        showToast("Gunakan format tanggal YYYY-MM-DD.", "error");
        return;
      }
      const [, yearText, monthText, dayText] = dateParts;
      const year = Number(yearText);
      const month = Number(monthText);
      const day = Number(dayText);
      const parsedDate = new Date(year, month - 1, day);
      if (
        parsedDate.getFullYear() !== year ||
        parsedDate.getMonth() !== month - 1 ||
        parsedDate.getDate() !== day
      ) {
        showToast("Tanggal yang dimasukkan tidak valid.", "error");
        return;
      }

      try {
        const { data, error } = await db
          .from("tasks")
          .update({ deadline: dateInput })
          .eq("task_id", taskId)
          .select("task_id")
          .maybeSingle();
        if (error) throw error;
        if (!data) {
          throw new Error("Tugas tidak ditemukan atau tidak dapat diperbarui.");
        }

        showToast("Target pribadi berhasil diperbarui.", "success");
        await loadPage();
      } catch (error) {
        console.error("Gagal memperbarui target pribadi:", error);
        showToast("Target pribadi tidak dapat diperbarui: " + error.message, "error");
      }
    },
  );
}

function submitTask() {
  if (isSubmittingTask) return;
  showConfirm(
    "Kumpulkan tugas",
    "Apakah Anda yakin ingin mengunggah dan mengumpulkan tugas ini?",
    submitTaskConfirmed,
  );
}

async function submitTaskConfirmed() {
  if (isSubmittingTask) return;
  isSubmittingTask = true;
  const submitButtons = [
    document.getElementById("submitTaskButton"),
    document.getElementById("normalSubmitTaskButton"),
  ];
  submitButtons.forEach((button) => {
    button.disabled = true;
  });

  let result;
  try {
    result = await db
      .from("tasks")
      .update({ status: "Terkumpul" })
      .eq("task_id", taskId)
      .select("task_id, status")
      .maybeSingle();
  } catch (error) {
    console.error("Gagal mengumpulkan tugas:", error);
    showToast("Tugas belum dapat dikumpulkan: " + error.message, "error");
    isSubmittingTask = false;
    submitButtons.forEach((button) => {
      button.disabled = false;
    });
    return;
  }

  const { data, error } = result;
  if (error) {
    console.error("Gagal mengumpulkan tugas:", error);
    showToast("Tugas belum dapat dikumpulkan: " + error.message, "error");
    isSubmittingTask = false;
    submitButtons.forEach((button) => {
      button.disabled = false;
    });
    return;
  }
  if (!data || data.status !== "Terkumpul") {
    showToast("Tugas tidak ditemukan atau statusnya belum berhasil diperbarui.", "error");
    isSubmittingTask = false;
    submitButtons.forEach((button) => {
      button.disabled = false;
    });
    return;
  }

  showTaskSubmitted(new Date());
  localStorage.removeItem("activeTask");
  showToast("Tugas berhasil dikumpulkan!", "success");
  window.setTimeout(() => {
    window.location.href = "dashboard.html";
  }, 1000);
}

function showTaskSubmitted(submittedAt) {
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
  document.getElementById("fabTimer").classList.add("hidden");
  document.getElementById("taskSubmittedBanner").classList.remove("hidden");

  const submittedAtText = document.getElementById("taskSubmittedAt");
  const hasValidTimestamp =
    submittedAt instanceof Date && !Number.isNaN(submittedAt.getTime());
  submittedAtText.textContent = hasValidTimestamp
    ? `Tugas telah dikumpulkan pada ${submittedAt.toLocaleString("id-ID", {
        dateStyle: "long",
        timeStyle: "short",
      })}.`
    : "Tugas telah dikumpulkan.";
}

function addSubtask() {
  showPrompt("Tambah langkah", "Nama langkah kecil baru...", insertSubtask);
}

async function insertSubtask(value) {
  const title = value.trim();
  if (!title) return;
  const lastOrder = currentSubtasks.reduce(
    (maximum, subtask) => Math.max(maximum, subtask.urutan),
    0,
  );
  let result;
  try {
    result = await db.from("subtasks").insert([
      {
        task_id: taskId,
        nama_subtugas: title,
        status: "Belum Selesai",
        urutan: lastOrder + 1,
      },
    ]);
  } catch (error) {
    console.error("Gagal menambahkan langkah kecil:", error);
    showToast("Langkah kecil tidak dapat ditambahkan: " + error.message, "error");
    return;
  }

  const { error } = result;
  if (error) {
    console.error("Gagal menambahkan langkah kecil:", error);
    showToast("Langkah kecil tidak dapat ditambahkan: " + error.message, "error");
    return;
  }

  await renderAdhdView();
  showToast("Langkah kecil berhasil ditambahkan.", "success");
}

async function renderAdhdView() {
  const container = document.getElementById("subtaskListContainer");
  const subtasks = await fetchSubtasks();
  if (subtasks === null) {
    container.textContent =
      "Langkah kecil tidak dapat dimuat. Silakan coba lagi.";
    document.getElementById("subtaskProgressText").textContent =
      "Progres belum tersedia";
    document.getElementById("startFocusButton").disabled = true;
    return;
  }

  const normalizedSubtasks = subtasks.map((subtask) => {
    return {
      id: Number(subtask.subtask_id ?? subtask.id),
      urutan: Number(subtask.urutan) || 0,
      text: String(subtask.nama_subtugas ?? subtask.text ?? "Langkah tanpa judul"),
      desc: String(subtask.deskripsi ?? subtask.desc ?? ""),
      is_complete:
        subtask.status === "Selesai" ||
        subtask.is_complete === true ||
        subtask.completed === true,
    };
  });

  if (
    normalizedSubtasks.some(
      (subtask) => !Number.isSafeInteger(subtask.id) || subtask.id <= 0,
    )
  ) {
    console.error("Data subtugas memiliki subtask_id yang tidak valid.");
    container.textContent = "Data langkah kecil tidak valid.";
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
    .order("urutan", { ascending: true });

  if (error) {
    console.error("Gagal memuat subtugas:", error);
    return null;
  }

  if (subtasks.length === 0 && !hasAttemptedSubtaskSeed) {
    hasAttemptedSubtaskSeed = true;
    const seedSubtasks = [
      "Baca instruksi",
      "Eksplorasi data",
      "Bangun model",
      "Evaluasi",
      "Tulis laporan",
    ].map((nama_subtugas, index) => ({
      task_id: taskId,
      nama_subtugas,
      status: "Belum Selesai",
      urutan: index + 1,
    }));
    const { error: insertError } = await db
      .from("subtasks")
      .insert(seedSubtasks);

    if (insertError) {
      hasAttemptedSubtaskSeed = false;
      console.error("Gagal membuat subtugas awal:", insertError);
      return null;
    }

    return fetchSubtasks();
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
  const container = document.getElementById("subtaskListContainer");
  const progressText = document.getElementById("subtaskProgressText");
  const currentStepNumber = document.getElementById("currentStepNumber");
  const startFocusButton = document.getElementById("startFocusButton");
  currentSubtasks = subtasks;
  container.innerHTML = "";

  if (subtasks.length === 0) {
    container.textContent = "Belum ada langkah kecil.";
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

  subtasks.forEach((subtask, index) => {
    const safeText = escapeHtml(subtask.text);
    const safeDescription = escapeHtml(subtask.desc);
    const duration = escapeHtml(getSelectedFocusDuration());
    const isCurrent = currentSubtask && subtask.id === currentSubtask.id;
    const reorderControls = renderReorderControls(subtask, index, subtasks.length);

    let html;
    if (subtask.is_complete) {
      html = `
        <div class="flex items-start gap-4 p-4 rounded-xl opacity-60">
          <button type="button" aria-label="Kembalikan langkah ke belum selesai" aria-pressed="true" class="w-6 h-6 rounded-full bg-green-500 text-white mt-1 flex-shrink-0 hover:bg-green-600" onclick="toggleSubtask(${subtask.id}, 'Selesai')">✔</button>
          <div class="flex-grow min-w-0">
            <p class="font-bold text-slate-700 line-through">${index + 1}. ${safeText}</p>
            <p class="text-xs text-slate-500 mt-1">Selesai</p>
          </div>
          <div class="flex items-center gap-3">
            <div data-subtask-duration class="text-sm font-medium text-slate-500">${duration} menit</div>
            ${reorderControls}
          </div>
        </div>`;
    } else if (isCurrent) {
      html = `
        <div class="flex items-start gap-4 p-6 rounded-xl bg-white border-2 border-slate-100 shadow-lg relative overflow-hidden">
          <button type="button" aria-label="Tandai langkah selesai" aria-pressed="false" class="w-6 h-6 rounded-full border-2 border-slate-300 mt-1 flex-shrink-0 hover:border-blue-500" onclick="toggleSubtask(${subtask.id}, 'Belum Selesai')"></button>
          <div class="flex-grow min-w-0">
            <div class="flex items-center gap-2 mb-1">
              <span class="text-xs font-bold text-blue-600 tracking-widest uppercase">Fokus Sekarang</span>
              <span data-subtask-duration data-focus-duration-prefix="true" class="text-xs text-slate-400">⏱ ${duration} menit</span>
            </div>
            <p class="font-bold text-slate-800 text-lg">${index + 1}. ${safeText}</p>
            <p class="text-sm text-slate-600 mt-2">${safeDescription}</p>
          </div>
          ${reorderControls}
        </div>`;
    } else {
      html = `
        <div class="flex items-start gap-4 p-4 rounded-xl opacity-70">
          <button type="button" aria-label="Tandai langkah selesai" aria-pressed="false" class="w-6 h-6 rounded-full border-2 border-slate-300 mt-1 flex-shrink-0 hover:border-blue-500" onclick="toggleSubtask(${subtask.id}, 'Belum Selesai')"></button>
          <div class="flex-grow min-w-0">
            <p class="font-bold text-slate-700">${index + 1}. ${safeText}</p>
            <p class="text-sm text-slate-500 mt-1">${safeDescription}</p>
          </div>
          <div class="flex items-center gap-3">
            <div data-subtask-duration class="text-sm font-medium text-slate-500">${duration} menit</div>
            ${reorderControls}
          </div>
        </div>`;
    }

    container.insertAdjacentHTML("beforeend", html);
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
      button.classList.toggle("bg-blue-600", active);
      button.classList.toggle("text-white", active);
      button.classList.toggle("border-blue-600", active);
      button.classList.toggle("hover:bg-blue-700", active);
      button.classList.toggle("bg-slate-100", !active);
      button.classList.toggle("text-slate-600", !active);
      button.classList.toggle("border-transparent", !active);
      button.classList.toggle("hover:bg-slate-200", !active);
      button.setAttribute("aria-pressed", String(active));
    });
  updateSubtaskDurationLabels();
}

function updateSubtaskDurationLabels() {
  const selectedDuration = getSelectedFocusDuration();
  document.querySelectorAll("[data-subtask-duration]").forEach((label) => {
    const prefix = label.dataset.focusDurationPrefix === "true" ? "⏱ " : "";
    label.textContent = `${prefix}${selectedDuration} menit`;
  });
}

function renderReorderControls(subtask, index, total) {
  const upDisabled = index === 0;
  const downDisabled = index === total - 1;
  return `
    <div class="flex flex-col gap-1 shrink-0">
      <button
        type="button"
        aria-label="Pindahkan langkah ke atas"
        title="Pindahkan ke atas"
        ${upDisabled ? "disabled" : ""}
        class="rounded-md px-1 text-sm hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
        onclick="moveSubtask(${subtask.id}, ${taskId}, -1)"
      >⬆️</button>
      <button
        type="button"
        aria-label="Pindahkan langkah ke bawah"
        title="Pindahkan ke bawah"
        ${downDisabled ? "disabled" : ""}
        class="rounded-md px-1 text-sm hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
        onclick="moveSubtask(${subtask.id}, ${taskId}, 1)"
      >⬇️</button>
    </div>`;
}

let isReorderingSubtasks = false;
window.moveSubtask = async (subtask_id, target_task_id, direction) => {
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
    await renderAdhdView();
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
    showToast("Urutan langkah tidak dapat diubah: " + error.message, "error");
  } finally {
    isReorderingSubtasks = false;
  }
};

window.startCurrentFocusTimer = () => {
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
};

window.toggleSubtask = async (id, currentStatus) => {
  if (!Number.isSafeInteger(id) || id <= 0) {
    showToast("ID subtugas tidak valid.", "error");
    return;
  }
  if (currentStatus !== "Selesai" && currentStatus !== "Belum Selesai") {
    showToast("Status subtugas tidak valid.", "error");
    return;
  }
  if (pendingSubtaskUpdates.has(id)) return;

  pendingSubtaskUpdates.add(id);
  const newStatus =
    currentStatus === "Selesai" ? "Belum Selesai" : "Selesai";

  try {
    const { data, error } = await db
      .from("subtasks")
      .update({ status: newStatus })
      .eq("subtask_id", id)
      .eq("task_id", taskId)
      .eq("status", currentStatus)
      .select("subtask_id")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new Error("Langkah tidak ditemukan atau tidak dapat diperbarui.");
    }

    await renderAdhdView();
  } catch (error) {
    console.error("Gagal mengubah status subtugas:", error);
    showToast("Langkah tidak dapat diperbarui: " + error.message, "error");
  } finally {
    pendingSubtaskUpdates.delete(id);
  }
};
