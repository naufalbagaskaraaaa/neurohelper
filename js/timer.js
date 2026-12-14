const urlParams = new URLSearchParams(window.location.search);
const taskParam = urlParams.get("task") || "";
const subtaskParam = urlParams.get("subtask") || "";
const taskIdParam = urlParams.get("task_id");
const taskId = Number(taskIdParam);
const subtaskId = Number(urlParams.get("subtask_id"));
const isStandaloneBreak = urlParams.get("type") === "break";
const requestedDuration = Number(urlParams.get("duration"));
const requestedSeconds = requestedDuration * 60;
const requestedBreakDuration = Number(urlParams.get("break_duration"));
const focusBreakDuration = [5, 10, 15, 30].includes(requestedBreakDuration)
  ? requestedBreakDuration
  : 5;
const breakDurationSeconds = [5, 10, 15, 30].includes(requestedDuration)
  ? requestedSeconds
  : 5 * 60;
const focusDurationSeconds =
  Number.isFinite(requestedSeconds) &&
  requestedSeconds > 0 &&
  Number.isSafeInteger(Math.round(requestedSeconds))
    ? Math.round(requestedSeconds)
    : 25 * 60;
const initialDurationSeconds = isStandaloneBreak
  ? breakDurationSeconds
  : focusDurationSeconds;
const timerDb = window.getAppSupabaseClient();

const timeDisplay = document.getElementById("timeDisplay");
const progressCircle = document.getElementById("progressCircle");
const subtaskTitle = document.getElementById("subtaskTitle");
const parentTaskTitle = document.getElementById("parentTaskTitle");
const taskContextLine = document.getElementById("taskContextLine");
const timerModeLabel = document.getElementById("timerModeLabel");
const sessionTypeLabel = document.getElementById("sessionTypeLabel");
const btnPause = document.getElementById("btnPause");
const pauseIcon = document.getElementById("pauseIcon");
const pauseLabel = document.getElementById("pauseLabel");
const completeButton = document.getElementById("btnCompleteTask");
const btnBreak = document.getElementById("btnBreak");
const btnStopSession = document.getElementById("btnStopSession");
const timerStatus = document.getElementById("timerStatus");
const breakDurationControls = document.getElementById(
  "breakDurationControls",
);
const customBreakDuration = document.getElementById("customBreakDuration");

let currentUser = null;
let taskName = taskParam;
let subtaskName = subtaskParam;
let timeLeft = initialDurationSeconds;
let totalTime = initialDurationSeconds;
let isRunning = true;
let completionInProgress = false;
let timerInterval = null;

const circumference = 2 * Math.PI * 90;
progressCircle.style.strokeDasharray = String(circumference);

function showTimerStatus(message, isError) {
  timerStatus.textContent = message;
  timerStatus.classList.remove(
    "hidden",
    "timer-status--error",
    "timer-status--success",
  );
  timerStatus.classList.add(isError ? "timer-status--error" : "timer-status--success");
}

function clearTimerStatus() {
  timerStatus.textContent = "";
  timerStatus.classList.add("hidden");
}

async function loadTimerContext() {
  try {
    const session = await window.requireAppSession(timerDb);
    if (!session) return;
    currentUser = session.user;

    if (isStandaloneBreak) return;

    if (!taskName && Number.isSafeInteger(taskId) && taskId > 0) {
      const { data, error } = await timerDb
        .from("tasks")
        .select("nama_tugas")
        .eq("task_id", taskId)
        .eq("user_id", currentUser.id)
        .maybeSingle();
      if (error) throw error;
      taskName = data?.nama_tugas || "";
    }

    if (!subtaskName && Number.isSafeInteger(subtaskId) && subtaskId > 0) {
      const { data, error } = await timerDb
        .from("subtasks")
        .select("nama_subtugas")
        .eq("subtask_id", subtaskId)
        .eq("task_id", taskId)
        .maybeSingle();
      if (error) throw error;
      subtaskName = data?.nama_subtugas || "";
    }
  } catch (error) {
    console.error("Gagal memuat informasi timer:", error);
    showTimerStatus("Informasi tugas belum dapat dimuat.", true);
  }

  if (isStandaloneBreak) return;
  taskName = taskName || "Tugas fokus";
  subtaskName = subtaskName || "Subtugas fokus";
  parentTaskTitle.textContent = taskName;
  subtaskTitle.textContent = subtaskName;
}

loadTimerContext();

function updateDisplay() {
  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  timeDisplay.textContent = `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;

  const percentRemaining = totalTime > 0 ? timeLeft / totalTime : 0;
  progressCircle.style.strokeDashoffset = String(
    circumference * (1 - percentRemaining),
  );
}

function setPauseButton(paused) {
  pauseIcon.innerHTML = paused
    ? '<svg viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
  pauseLabel.textContent = paused ? "Lanjut" : "Jeda";
}

function startTimer() {
  if (timerInterval || completionInProgress) return;
  isRunning = true;
  setPauseButton(false);
  timerInterval = setInterval(() => {
    timeLeft = Math.max(0, timeLeft - 1);
    updateDisplay();

    if (timeLeft === 0) {
      clearInterval(timerInterval);
      timerInterval = null;
      isRunning = false;
      window.completeTask();
    }
  }, 1000);
}

window.toggleTimer = () => {
  if (completionInProgress) return;
  clearTimerStatus();

  if (isRunning) {
    clearInterval(timerInterval);
    timerInterval = null;
    isRunning = false;
    setPauseButton(true);
    progressCircle.style.stroke = "var(--line-strong)";
    return;
  }

  progressCircle.style.stroke = "var(--accent)";
  startTimer();
};

window.startBreak = () => {
  if (isStandaloneBreak || completionInProgress) return;

  const params = new URLSearchParams({
    type: "break",
    duration: String(focusBreakDuration),
  });
  window.location.href = `timer.html?${params.toString()}`;
};

window.completeTask = async () => {
  if (isStandaloneBreak) {
    clearInterval(timerInterval);
    timerInterval = null;
    window.location.href = "dashboard.html";
    return;
  }
  if (
    !Number.isSafeInteger(taskId) ||
    taskId <= 0 ||
    !Number.isSafeInteger(subtaskId) ||
    subtaskId <= 0
  ) {
    showTimerStatus(
      "Subtugas tidak terhubung. Mulai timer dari Dashboard atau Detail Tugas.",
      true,
    );
    return;
  }
  if (completionInProgress) return;

  completionInProgress = true;
  completeButton.disabled = true;
  const resumeAfterError = isRunning;
  clearInterval(timerInterval);
  timerInterval = null;
  isRunning = false;

  try {
    if (!currentUser) {
      const session = await window.requireAppSession(timerDb);
      if (!session) return;
      currentUser = session.user;
    }

    const { data: updatedSubtask, error: updateError } = await timerDb
      .from("subtasks")
      .update({ status: "completed" })
      .eq("subtask_id", subtaskId)
      .eq("task_id", taskId)
      .select("subtask_id")
      .maybeSingle();

    if (updateError) throw updateError;
    if (!updatedSubtask) {
      throw new Error("Subtugas tidak ditemukan atau tidak dapat diperbarui.");
    }

    const successParams = new URLSearchParams({
      task_id: String(taskId),
      subtask_id: String(subtaskId),
      duration: String(totalTime / 60),
    });

    window.location.href = `success.html?${successParams.toString()}`;
  } catch (error) {
    console.error("Gagal menyelesaikan subtugas:", error);
    showTimerStatus(`Subtugas belum dapat diselesaikan: ${error.message}`, true);
    completionInProgress = false;
    completeButton.disabled = false;
    if (resumeAfterError && timeLeft > 0) {
      startTimer();
    }
  }
};

window.stopSession = () => {
  showConfirm(
    "Hentikan sesi fokus",
    "Yakin ingin menghentikan sesi fokus ini? Kamu bisa menjadwalkan ulang nanti.",
    () => {
      clearInterval(timerInterval);
      timerInterval = null;
      const elapsedSeconds = Math.max(totalTime - timeLeft, 0);
      sessionStorage.setItem("focusElapsedSeconds", String(elapsedSeconds));

      const rescheduleParams = new URLSearchParams();
      const elapsedMinutes = Math.floor(elapsedSeconds / 60);
      const elapsedRemainderSeconds = elapsedSeconds % 60;
      rescheduleParams.set(
        "elapsed",
        `${elapsedMinutes}m${String(elapsedRemainderSeconds).padStart(2, "0")}s`,
      );
      rescheduleParams.set("duration", String(totalTime / 60));
      if (taskIdParam) {
        rescheduleParams.set("task_id", taskIdParam);
      }
      const query = rescheduleParams.toString();
      window.location.href = `reschedule.html?${query}`;
    },
  );
};

window.changeBreakDuration = () => {
  if (!isStandaloneBreak) return;

  const duration = Number(customBreakDuration.value);
  if (![5, 10, 15, 30].includes(duration)) {
    showTimerStatus("Pilih durasi istirahat yang tersedia.", true);
    return;
  }

  clearInterval(timerInterval);
  timerInterval = null;
  completionInProgress = false;
  timeLeft = duration * 60;
  totalTime = timeLeft;
  isRunning = true;
  progressCircle.style.stroke = "var(--learning-teal)";
  clearTimerStatus();
  updateDisplay();
  startTimer();
  showToast(`Durasi istirahat diubah menjadi ${duration} menit.`, "success");
};

if (isStandaloneBreak) {
  subtaskTitle.textContent = "Waktu istirahat";
  parentTaskTitle.textContent = "";
  taskContextLine.hidden = true;
  timerModeLabel.textContent = "Waktu istirahat";
  sessionTypeLabel.textContent = "Waktu Istirahat";
  progressCircle.style.stroke = "var(--learning-teal)";
  breakDurationControls.classList.remove("hidden");
  customBreakDuration.value = String(initialDurationSeconds / 60);
  btnPause.hidden = true;
  btnPause.classList.add("hidden");
  btnBreak.hidden = true;
  btnBreak.classList.add("hidden");
  btnStopSession.hidden = true;
  btnStopSession.classList.add("hidden");
  completeButton.textContent = "Lewati Istirahat";
} else {
  btnBreak.textContent = `Istirahat ${focusBreakDuration} menit berikutnya`;
}

updateDisplay();
startTimer();
