const successParams = new URLSearchParams(window.location.search);
const taskId = Number(successParams.get("task_id"));
const requestedSubtaskId = Number(successParams.get("subtask_id"));
const requestedDuration = Number(successParams.get("duration"));
const successDb = window.getAppSupabaseClient();
const breakDurationOptions = document.getElementById("breakDurationOptions");
const nextFocusDurationOptions = document.getElementById(
  "nextFocusDurationOptions",
);

const userNameDisplay = document.getElementById("userName");
const successMessage = document.getElementById("successMessage");
const completedStepText = document.getElementById("completedStepText");
const completedStepLabel = document.getElementById("completedStepLabel");
const completedTaskTitle = document.getElementById("completedTaskTitle");
const completedStatusText = document.getElementById("completedStatusText");
const progressText = document.getElementById("progressText");
const progressPercent = document.getElementById("progressPercent");
const progressBar = document.getElementById("progressBar");
const nextTaskTitle = document.getElementById("nextTaskTitle");
const nextTaskDetails = document.getElementById("nextTaskDetails");
const nextStepButton = document.getElementById("nextStepButton");
const nextStepLabel = document.getElementById("nextStepLabel");
const successError = document.getElementById("successError");

let taskName = "";
let nextSubtask = null;
let selectedBreakDuration = 5;
let selectedFocusDuration = [10, 15, 25, 45].includes(requestedDuration)
  ? requestedDuration
  : 25;

function updateBreakDurationPills() {
  breakDurationOptions
    .querySelectorAll("[data-break-duration]")
    .forEach((button) => {
      const active =
        Number(button.dataset.breakDuration) === selectedBreakDuration;
      button.classList.toggle("bg-emerald-600", active);
      button.classList.toggle("border-emerald-600", active);
      button.classList.toggle("text-white", active);
      button.classList.toggle("bg-white", !active);
      button.classList.toggle("border-transparent", !active);
      button.classList.toggle("text-slate-600", !active);
      button.classList.toggle("hover:bg-emerald-100", !active);
      button.classList.toggle("hover:bg-emerald-700", active);
      button.setAttribute("aria-pressed", String(active));
    });
}

function updateFocusDurationPills() {
  nextFocusDurationOptions
    .querySelectorAll("[data-focus-duration]")
    .forEach((button) => {
      const active =
        Number(button.dataset.focusDuration) === selectedFocusDuration;
      button.classList.toggle("bg-blue-600", active);
      button.classList.toggle("border-blue-600", active);
      button.classList.toggle("text-white", active);
      button.classList.toggle("bg-white", !active);
      button.classList.toggle("border-transparent", !active);
      button.classList.toggle("text-slate-600", !active);
      button.classList.toggle("hover:bg-blue-100", !active);
      button.classList.toggle("hover:bg-blue-700", active);
      button.setAttribute("aria-pressed", String(active));
    });
}

breakDurationOptions.addEventListener("click", (event) => {
  const button = event.target.closest("[data-break-duration]");
  if (!button) return;
  const duration = Number(button.dataset.breakDuration);
  if (![5, 10, 15, 30].includes(duration)) return;
  selectedBreakDuration = duration;
  updateBreakDurationPills();
});

nextFocusDurationOptions.addEventListener("click", (event) => {
  const button = event.target.closest("[data-focus-duration]");
  if (!button) return;
  const duration = Number(button.dataset.focusDuration);
  if (![10, 15, 25, 45].includes(duration)) return;
  selectedFocusDuration = duration;
  updateFocusDurationPills();
});

updateBreakDurationPills();
updateFocusDurationPills();

function showSuccessError(message) {
  successError.textContent = message;
  successError.classList.remove("hidden");
  nextStepButton.disabled = true;
}

async function loadSuccessState() {
  try {
    const { data: sessionData, error: sessionError } =
      await successDb.auth.getSession();
    if (sessionError) throw sessionError;
    const email = sessionData.session?.user?.email || "";
    userNameDisplay.textContent = email.split("@")[0] || "Mahasiswa";

    if (!Number.isSafeInteger(taskId) || taskId <= 0) {
      throw new Error("ID tugas tidak tersedia pada alamat halaman.");
    }

    const { data: task, error: taskError } = await successDb
      .from("tasks")
      .select("nama_tugas")
      .eq("task_id", taskId)
      .maybeSingle();
    if (taskError) throw taskError;
    taskName = task?.nama_tugas || "Tugas";

    const { data, error: subtasksError } = await successDb
      .from("subtasks")
      .select("subtask_id, nama_subtugas, status, urutan")
      .eq("task_id", taskId)
      .order("urutan", { ascending: true });
    if (subtasksError) throw subtasksError;

    const subtasks = data || [];
    const completedSubtasks = subtasks.filter(
      (subtask) => subtask.status === "Selesai",
    );
    const completedCount = completedSubtasks.length;
    const totalCount = subtasks.length;
    const percent =
      totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    const requestedCompletedSubtask = subtasks.find(
      (subtask) =>
        Number.isSafeInteger(requestedSubtaskId) &&
        String(subtask.subtask_id) === String(requestedSubtaskId) &&
        subtask.status === "Selesai",
    );
    const completedSubtask =
      requestedCompletedSubtask ||
      completedSubtasks[completedSubtasks.length - 1] ||
      null;
    const completedSubtaskIndex = completedSubtask
      ? subtasks.indexOf(completedSubtask)
      : -1;
    const nextSubtaskIndex = subtasks.findIndex(
      (subtask) => subtask.status !== "Selesai",
    );
    nextSubtask =
      nextSubtaskIndex >= 0 ? subtasks[nextSubtaskIndex] : null;

    completedStepText.textContent =
      completedSubtask
        ? `Langkah ${Number(completedSubtask.urutan) || completedSubtaskIndex + 1}`
        : "Belum ada langkah selesai";
    successMessage.textContent =
      completedSubtask
        ? "Satu langkah kecil selesai—bagus sekali memulainya."
        : "Belum ada langkah yang tercatat selesai.";
    completedStepLabel.textContent =
      completedSubtask
        ? `Langkah ${Number(completedSubtask.urutan) || completedSubtaskIndex + 1}`
        : "Status langkah";
    completedTaskTitle.textContent =
      completedSubtask?.nama_subtugas || "Belum ada subtugas selesai";
    completedStatusText.textContent = completedSubtask
      ? "Tersimpan sebagai selesai"
      : "Belum ada langkah yang selesai pada tugas ini";
    progressText.textContent = `${completedCount} dari ${totalCount} selesai`;
    progressPercent.textContent = `${percent}%`;
    progressBar.style.width = `${percent}%`;

    nextTaskTitle.textContent =
      nextSubtask?.nama_subtugas || "Semua langkah selesai";
    nextTaskDetails.textContent = nextSubtask
      ? `Tugas: ${taskName}`
      : totalCount > 0
        ? "Semua subtugas pada tugas ini sudah selesai."
        : "Belum ada subtugas untuk tugas ini.";

    if (nextSubtask) {
      nextStepLabel.textContent =
        `Langkah ${Number(nextSubtask.urutan) || nextSubtaskIndex + 1}`;
      nextStepButton.disabled = false;
    } else {
      nextStepButton.disabled = true;
      nextStepButton.textContent = "Semua langkah selesai";
    }
  } catch (error) {
    console.error("Gagal memuat progres tugas:", error);
    showSuccessError(`Progres terbaru gagal dimuat: ${error.message}`);
  }
}

window.goToNextStep = () => {
  if (!nextSubtask) {
    window.location.href = "dashboard.html";
    return;
  }

  const params = new URLSearchParams({
    type: "focus",
    task_id: String(taskId),
    subtask_id: String(nextSubtask.subtask_id),
    task: taskName,
    subtask: nextSubtask.nama_subtugas,
    duration: String(selectedFocusDuration),
  });
  window.location.href = `timer.html?${params.toString()}`;
};

window.startBreakTimer = () => {
  const params = new URLSearchParams({
    type: "break",
    duration: String(selectedBreakDuration),
  });
  window.location.href = `timer.html?${params.toString()}`;
};

loadSuccessState();
