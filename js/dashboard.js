const db = window.getAppSupabaseClient();
let currentUser = null;
let currentFocus = null;
let latestTaskFetch = 0;
let activeFilter = "active";

const addTaskBtn = document.getElementById("addTaskBtn");
const taskFilterGroup = document.getElementById("taskFilterGroup");

async function checkAuth() {
  try {
    const session = await window.requireAppSession(db);
    if (!session) return;
    currentUser = session.user;
    await fetchTasks();
  } catch (error) {
    console.error("Gagal memeriksa sesi pengguna:", error);
    window.location.href = "index.html";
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

addTaskBtn?.addEventListener("click", openCreateTaskModal);

taskFilterGroup?.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-task-filter]");
  if (!btn) return;
  const nextFilter = btn.dataset.taskFilter;
  if (!["active", "submitted", "all"].includes(nextFilter) || nextFilter === activeFilter) {
    return;
  }
  activeFilter = nextFilter;
  taskFilterGroup.querySelectorAll("[data-task-filter]").forEach((pill) => {
    pill.setAttribute("aria-pressed", String(pill.dataset.taskFilter === activeFilter));
  });
  fetchTasks();
});

document
  .getElementById("completeFocusSubtaskBtn")
  .addEventListener("click", completeFocusSubtask);

function openCreateTaskModal() {
  if (!currentUser) return;
  window.showFormModal(
    "Tambah tugas baru",
    [
      {
        name: "nama_tugas",
        label: "Nama tugas",
        type: "text",
        required: true,
        maxLength: 150,
        placeholder: "Contoh: Laporan Praktikum Basis Data",
      },
      {
        name: "deskripsi",
        label: "Petunjuk atau catatan (opsional)",
        type: "textarea",
        rows: 3,
        maxLength: 1000,
        placeholder: "Tulis ringkasan atau instruksi singkat…",
      },
      {
        name: "deadline",
        label: "Batas waktu (opsional)",
        type: "datetime-local",
      },
      {
        name: "status",
        label: "Status awal",
        type: "select",
        value: "pending",
        options: [
          { value: "pending", label: "Belum mulai" },
          { value: "in_progress", label: "Sedang dikerjakan" },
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

      const payload = {
        user_id: currentUser.id,
        nama_tugas: values.nama_tugas,
        deskripsi: values.deskripsi || null,
        deadline: deadlineIso,
        status: window.NH_STATUS.normalizeTask(values.status),
      };

      const { data, error } = await db
        .from("tasks")
        .insert([payload])
        .select("task_id")
        .single();

      if (error || !data) {
        console.error("Gagal membuat tugas:", error);
        showFormError("Tugas belum dapat disimpan. Periksa koneksi lalu coba lagi.");
        return false;
      }

      showToast("Tugas baru berhasil ditambahkan.", "success");
      await fetchTasks();
      return true;
    },
    { submitLabel: "Simpan tugas", savingLabel: "Menyimpan tugas…" },
  );
}

async function completeFocusSubtask() {
  if (!currentFocus) return;

  const button = document.getElementById("completeFocusSubtaskBtn");
  if (button.disabled) return;
  button.disabled = true;

  try {
    const { data, error } = await db
      .from("subtasks")
      .update({ status: "completed" })
      .eq("subtask_id", currentFocus.subtaskId)
      .eq("task_id", currentFocus.taskId)
      .select("subtask_id")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new Error("Subtugas tidak ditemukan atau tidak dapat diperbarui.");
    }

    showToast("Langkah fokus ditandai selesai.", "success");
    await fetchTasks();
  } catch (error) {
    console.error("Gagal menyelesaikan subtugas fokus:", error);
    showToast("Subtugas belum dapat diselesaikan.", "error");
  } finally {
    button.disabled = !currentFocus;
  }
}

async function fetchTasks() {
  if (!currentUser) return;
  const fetchId = ++latestTaskFetch;
  renderTaskLoading();

  let listQuery = db
    .from("tasks")
    .select("*")
    .eq("user_id", currentUser.id)
    .order("deadline", { ascending: true, nullsFirst: false });

  if (activeFilter === "active") {
    listQuery = listQuery.neq("status", "submitted");
  } else if (activeFilter === "submitted") {
    listQuery = listQuery.eq("status", "submitted");
  }

  const { data, error } = await listQuery;

  if (fetchId !== latestTaskFetch) return;
  if (error) {
    console.error("Gagal memuat tugas:", error);
    renderTaskError("Tugas tidak dapat dimuat. Silakan coba lagi.");
    renderAdhdDataError("Tugas tidak dapat dimuat.");
    renderCalendar([]);
    return;
  }

  const tasks = sortTasksByDeadline(data || []);
  const { data: calendarTasks, error: calendarError } = await db
    .from("tasks")
    .select("deadline, status")
    .eq("user_id", currentUser.id);
  if (fetchId !== latestTaskFetch) return;
  if (calendarError) {
    console.error("Gagal memuat deadline kalender:", calendarError);
    renderCalendar([]);
  } else {
    renderCalendar(calendarTasks || []);
  }

  const taskIds = tasks.map((task) => task.task_id);
  let subtasks = [];
  if (taskIds.length > 0) {
    const { data: subtaskData, error: subtaskError } = await db
      .from("subtasks")
      .select("subtask_id, task_id, nama_subtugas, status, urutan")
      .in("task_id", taskIds)
      .order("urutan", { ascending: true });

    if (fetchId !== latestTaskFetch) return;
    if (subtaskError) {
      console.error("Gagal memuat progres subtugas:", subtaskError);
      renderTasks(tasks, new Map());
      renderAdhdDataError("Progres subtugas tidak dapat dimuat.");
      return;
    }
    subtasks = subtaskData || [];
  }

  const taskSubtasks = groupSubtasksByTask(tasks, subtasks);
  renderTasks(tasks, taskSubtasks);
  if (activeFilter === "active") {
    updateAdhdDashboard(tasks, taskSubtasks);
  } else {
    const activeTasks = sortTasksByDeadline(
      tasks.filter((t) => !window.NH_STATUS.isTaskSubmitted(t.status)),
    );
    updateAdhdDashboard(activeTasks, taskSubtasks);
  }
}

window.refreshDashboardTasks = fetchTasks;

function groupSubtasksByTask(tasks, subtasks) {
  const map = new Map(tasks.map((task) => [String(task.task_id), []]));
  subtasks.forEach((subtask) => {
    const list = map.get(String(subtask.task_id));
    if (list) list.push(subtask);
  });
  map.forEach((list) =>
    list.sort((first, second) => Number(first.urutan) - Number(second.urutan)),
  );
  return map;
}

function sortTasksByDeadline(tasks) {
  return [...tasks].sort((first, second) => {
    const firstDeadline = first.deadline
      ? new Date(first.deadline).getTime()
      : Number.POSITIVE_INFINITY;
    const secondDeadline = second.deadline
      ? new Date(second.deadline).getTime()
      : Number.POSITIVE_INFINITY;
    return firstDeadline - secondDeadline;
  });
}

function getCalendarDateKey(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return "";

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return "";
  }
  return `${yearText}-${monthText}-${dayText}`;
}

function getLocalDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDashboardDeadline(value) {
  if (!value) return "Tanpa deadline";

  const dateKey = getCalendarDateKey(value);
  if (!dateKey) return "Tanggal deadline tidak valid";

  const [year, month, day] = dateKey.split("-").map(Number);
  const formattedDate = new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(year, month - 1, day, 12));
  return `Deadline: ${formattedDate}`;
}

function renderCalendar(tasks) {
  const monthTitle = document.getElementById("calendarMonthTitle");
  const calendarDays = document.getElementById("calendarDays");
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const firstDay = new Date(year, month, 1);
  const leadingDays = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dayCount = Math.ceil((leadingDays + daysInMonth) / 7) * 7;
  const deadlineKeys = new Set(
    tasks.map((task) => getCalendarDateKey(task.deadline)).filter(Boolean),
  );
  const todayKey = getLocalDateKey(today);

  monthTitle.textContent = new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
  }).format(today);
  calendarDays.textContent = "";

  for (let index = 0; index < dayCount; index += 1) {
    const date = new Date(year, month, index - leadingDays + 1);
    const dateKey = getLocalDateKey(date);
    const isCurrentMonth = date.getMonth() === month;
    const isDeadline = deadlineKeys.has(dateKey);
    const isToday = dateKey === todayKey && isCurrentMonth;
    const day = document.createElement("div");
    day.className = "calendar__day";
    if (!isCurrentMonth) day.classList.add("calendar__day--outside");

    const dayNumber = document.createElement("span");
    dayNumber.textContent = String(date.getDate());
    day.appendChild(dayNumber);
    day.setAttribute("role", "listitem");

    if (isDeadline) {
      day.classList.add("calendar__day--deadline");
      const marker = document.createElement("span");
      marker.className = "calendar__marker";
      marker.setAttribute("aria-hidden", "true");
      day.appendChild(marker);
    }

    if (isToday) {
      day.classList.add("calendar__day--today");
      day.setAttribute("aria-current", "date");
    }

    const dateLabel = new Intl.DateTimeFormat("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date);
    const stateLabels = [];
    if (isToday) stateLabels.push("hari ini");
    if (isDeadline) stateLabels.push("deadline tugas");
    day.setAttribute(
      "aria-label",
      stateLabels.length > 0
        ? `${dateLabel}, ${stateLabels.join(", ")}`
        : dateLabel,
    );
    calendarDays.appendChild(day);
  }
}

function updateAdhdDashboard(tasks, taskSubtasks) {
  const progressCount = document.getElementById("adhdProgressCount");
  const progressText = document.getElementById("adhdProgressText");
  const progressCircle = document.getElementById("adhdProgressCircle");

  const allTasksComplete =
    tasks.length > 0 &&
    tasks.every((task) => {
      const taskSteps = taskSubtasks.get(String(task.task_id)) || [];
      return (
        taskSteps.length > 0 &&
        taskSteps.every((subtask) => window.NH_STATUS.isSubtaskCompleted(subtask.status))
      );
    });
  setAllTasksComplete(allTasksComplete);

  const focusIndex = tasks.findIndex((task) =>
    (taskSubtasks.get(String(task.task_id)) || []).some(
      (subtask) => !window.NH_STATUS.isSubtaskCompleted(subtask.status),
    ),
  );
  const focusTask = focusIndex >= 0 ? tasks[focusIndex] : null;
  const focusSubtasks = focusTask
    ? taskSubtasks.get(String(focusTask.task_id))
    : [];
  const focusSubtaskIndex = focusSubtasks.findIndex(
    (subtask) => !window.NH_STATUS.isSubtaskCompleted(subtask.status),
  );
  const focusSubtask =
    focusSubtaskIndex >= 0 ? focusSubtasks[focusSubtaskIndex] : null;
  const focusCompletedCount = focusSubtasks.filter((subtask) =>
    window.NH_STATUS.isSubtaskCompleted(subtask.status),
  ).length;
  const focusTotalCount = focusSubtasks.length;
  const focusProgressPercent =
    focusTotalCount > 0
      ? Math.round((focusCompletedCount / focusTotalCount) * 100)
      : 0;
  const normalProgressCount = document.getElementById("normalProgressCount");
  const normalProgressText = document.getElementById("normalProgressText");
  const normalProgressTrack = document.getElementById("normalProgressTrack");
  const normalProgressBar = document.getElementById("normalProgressBar");

  progressCount.textContent = `${focusCompletedCount}/${focusTotalCount}`;
  progressText.textContent = focusTask
    ? `${focusCompletedCount} dari ${focusTotalCount} langkah untuk ${focusTask.nama_tugas} selesai`
    : "Belum ada langkah fokus untuk ditampilkan.";
  progressCircle.style.strokeDashoffset =
    282 * (1 - focusProgressPercent / 100);
  if (focusTask && focusTotalCount > 0) {
    normalProgressCount.textContent = `${focusCompletedCount}/${focusTotalCount}`;
    normalProgressText.textContent =
      `${focusCompletedCount} dari ${focusTotalCount} langkah untuk ${focusTask.nama_tugas} selesai`;
    normalProgressTrack.setAttribute(
      "aria-valuenow",
      String(focusProgressPercent),
    );
    normalProgressBar.style.width = `${focusProgressPercent}%`;
  } else {
    normalProgressCount.textContent = "—";
    normalProgressText.textContent = "Belum ada subtugas pada tugas fokus.";
    normalProgressTrack.setAttribute("aria-valuenow", "0");
    normalProgressBar.style.width = "0%";
  }

  currentFocus =
    focusTask && focusSubtask
      ? {
          taskId: focusTask.task_id,
          taskName: focusTask.nama_tugas,
          subtaskId: focusSubtask.subtask_id,
          subtaskName: focusSubtask.nama_subtugas,
        }
      : null;

  renderNormalNextStep(focusTask, focusSubtask, "", focusSubtaskIndex);
  renderFocusTask(focusTask, focusSubtasks);
  const upcomingStart = focusIndex >= 0 ? focusIndex + 1 : 0;
  renderUpcomingTasks(
    allTasksComplete ? [] : tasks.slice(upcomingStart, upcomingStart + 2),
    taskSubtasks,
  );
}

function renderAdhdDataError(message) {
  setAllTasksComplete(false);
  currentFocus = null;
  renderNormalNextStep(null, null, message);
  document.getElementById("normalProgressCount").textContent = "—";
  document.getElementById("normalProgressText").textContent = message;
  document.getElementById("normalProgressTrack").setAttribute(
    "aria-valuenow",
    "0",
  );
  document.getElementById("normalProgressBar").style.width = "0%";
  document.getElementById("adhdProgressCount").textContent = "—";
  document.getElementById("adhdProgressText").textContent = message;
  document.getElementById("adhdProgressCircle").style.strokeDashoffset = "282";
  renderFocusTask(null, []);
  renderUpcomingTasks([], new Map(), message);
}

function renderNormalNextStep(
  task,
  subtask,
  errorMessage = "",
  subtaskIndex = -1,
) {
  const title = document.getElementById("normalNextStepTitle");
  const context = document.getElementById("normalNextStepContext");
  const link = document.getElementById("normalNextStepLink");

  if (errorMessage) {
    title.textContent = "Langkah fokus tidak tersedia";
    context.textContent = errorMessage;
    link.hidden = true;
    return;
  }

  if (!task || !subtask) {
    title.textContent = "Belum ada langkah fokus";
    context.textContent = "Pilih atau tambah subtugas pada salah satu tugas untuk memulai.";
    link.hidden = true;
    return;
  }

  const stepNumber =
    Number(subtask.urutan) || (subtaskIndex >= 0 ? subtaskIndex + 1 : 1);
  title.textContent = `Langkah ${stepNumber}: ${subtask.nama_subtugas}`;
  context.textContent = task.nama_tugas;
  link.href = `detail.html?id=${encodeURIComponent(task.task_id)}`;
  link.hidden = false;
}

function setAllTasksComplete(isComplete) {
  document
    .getElementById("allTasksCompleteState")
    .classList.toggle("hidden", !isComplete);
  document
    .getElementById("adhdDashboardContent")
    .classList.toggle("hidden", isComplete);
}

function renderFocusTask(task, subtasks) {
  const stepTitle = document.getElementById("focusStepTitle");
  const taskContext = document.getElementById("focusTaskContext");
  const detailLink = document.getElementById("focusDetailLink");
  const timerButton = document.getElementById("focusTimerBtn");
  const completeButton = document.getElementById("completeFocusSubtaskBtn");
  const subtaskIndex = subtasks.findIndex(
    (step) => !window.NH_STATUS.isSubtaskCompleted(step.status),
  );
  const subtask = subtaskIndex >= 0 ? subtasks[subtaskIndex] : null;

  if (!task || !subtask) {
    stepTitle.textContent = "Belum ada langkah fokus.";
    taskContext.textContent = "Tambahkan tugas atau langkah kecil untuk mulai fokus.";
    detailLink.href = "dashboard.html";
    detailLink.setAttribute("aria-disabled", "true");
    detailLink.classList.add("pointer-events-none", "opacity-50");
    timerButton.disabled = true;
    completeButton.disabled = true;
    return;
  }

  const stepNumber = Number(subtask.urutan) || subtaskIndex + 1;
  stepTitle.textContent = `Langkah ${stepNumber} — ${subtask.nama_subtugas}`;
  taskContext.textContent = task.nama_tugas;
  detailLink.href = `detail.html?id=${encodeURIComponent(task.task_id)}`;
  detailLink.removeAttribute("aria-disabled");
  detailLink.classList.remove("pointer-events-none", "opacity-50");
  timerButton.disabled = false;
  completeButton.disabled = false;
}

function renderUpcomingTasks(tasks, taskSubtasks, errorMessage = "") {
  const heading = document.getElementById("upcomingTasksHeadingText");
  const container = document.getElementById("upcomingTasksList");
  container.textContent = "";

  if (errorMessage) {
    heading.textContent = "Tugas berikutnya";
    const note = document.createElement("p");
    note.className = "loading-state";
    note.textContent = errorMessage;
    container.appendChild(note);
    return;
  }

  heading.textContent =
    tasks.length > 0
      ? `Berikutnya: ${tasks.length} tugas terdekat`
      : "Tidak ada tugas lain";

  if (tasks.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "empty-state__text";
    emptyMessage.style.margin = "0";
    emptyMessage.style.textAlign = "left";
    emptyMessage.textContent = "Tidak ada tugas lain.";
    container.appendChild(emptyMessage);
    return;
  }

  tasks.forEach((task) => {
    const subtasks = taskSubtasks.get(String(task.task_id)) || [];
    const completedCount = subtasks.filter((subtask) =>
      window.NH_STATUS.isSubtaskCompleted(subtask.status),
    ).length;
    const totalCount = subtasks.length;
    const currentIndex = subtasks.findIndex(
      (subtask) => !window.NH_STATUS.isSubtaskCompleted(subtask.status),
    );
    const progressPercent =
      totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    const deadlineText = formatDashboardDeadline(task.deadline);

    const card = document.createElement("article");
    card.className = "task-card";

    const header = document.createElement("div");
    header.className = "task-card__head";
    const details = document.createElement("div");
    details.className = "task-row__content";
    const taskName = document.createElement("h4");
    taskName.className = "task-card__title";
    taskName.textContent = task.nama_tugas;
    const subtaskName = document.createElement("p");
    subtaskName.className = "task-card__step";
    if (currentIndex >= 0) {
      const currentSubtask = subtasks[currentIndex];
      const stepNumber = Number(currentSubtask.urutan) || currentIndex + 1;
      subtaskName.textContent =
        `Langkah ${stepNumber} — ${currentSubtask.nama_subtugas}`;
    } else {
      subtaskName.textContent =
        totalCount > 0 ? "Semua langkah selesai" : "Belum ada subtugas";
    }
    const deadline = document.createElement("span");
    deadline.className = "task-row__aside";
    deadline.textContent = deadlineText;
    details.append(taskName, subtaskName);
    header.append(details, deadline);

    const footer = document.createElement("div");
    footer.className = "task-card__foot";
    const progressLabel = document.createElement("p");
    progressLabel.className = "toolbar__meta";
    progressLabel.textContent =
      totalCount > 0
        ? `${completedCount} dari ${totalCount} langkah selesai`
        : "Belum ada subtugas";
    const detailLink = document.createElement("a");
    detailLink.className = "link-inline";
    detailLink.style.fontSize = "0.8125rem";
    detailLink.href = `detail.html?id=${encodeURIComponent(task.task_id)}`;
    detailLink.textContent = "Lihat langkah";
    footer.append(progressLabel, detailLink);

    const progressTrack = document.createElement("div");
    progressTrack.className = "progress progress--sm";
    progressTrack.style.marginTop = "0.5rem";
    progressTrack.setAttribute("role", "progressbar");
    progressTrack.setAttribute("aria-label", `Progres langkah untuk ${task.nama_tugas}`);
    progressTrack.setAttribute("aria-valuemin", "0");
    progressTrack.setAttribute("aria-valuemax", "100");
    progressTrack.setAttribute("aria-valuenow", String(progressPercent));
    const progressBar = document.createElement("div");
    progressBar.className = "progress__fill";
    progressBar.style.width = `${progressPercent}%`;
    progressTrack.appendChild(progressBar);

    card.append(header, footer, progressTrack);
    container.appendChild(card);
  });
}

window.startTimer = () => {
  if (!currentFocus) {
    showToast("Belum ada subtugas yang bisa difokuskan.", "error");
    return;
  }

  const selectedDuration = Number(
    document.getElementById("focusDuration").value,
  );
  const duration = [10, 15, 25, 45].includes(selectedDuration)
    ? selectedDuration
    : 25;
  const params = new URLSearchParams({
    type: "focus",
    task: currentFocus.taskName,
    subtask: currentFocus.subtaskName,
    task_id: String(currentFocus.taskId),
    subtask_id: String(currentFocus.subtaskId),
    duration: String(duration),
  });
  window.location.href = `timer.html?${params.toString()}`;
};

function renderTaskLoading() {
  const taskList = document.getElementById("taskList");
  taskList.textContent = "";
  const loading = document.createElement("div");
  loading.className = "loading-state";
  loading.textContent = "Memuat daftar tugas…";
  taskList.appendChild(loading);
}

function renderTaskError(message) {
  const taskList = document.getElementById("taskList");
  taskList.textContent = "";
  const box = document.createElement("div");
  box.className = "panel";
  const inner = document.createElement("div");
  inner.className = "panel__body stack";
  const text = document.createElement("p");
  text.className = "alert alert--error";
  text.textContent = message;
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "ui-button ui-button--secondary";
  retry.textContent = "Coba lagi";
  retry.addEventListener("click", fetchTasks);
  inner.append(text, retry);
  box.appendChild(inner);
  taskList.appendChild(box);
}

function renderTasks(tasks, taskSubtasks) {
  const taskList = document.getElementById("taskList");
  taskList.textContent = "";

  if (tasks.length === 0) {
    const emptyState = document.createElement("div");
    emptyState.className = "empty-state";
    const emptyTitle = document.createElement("p");
    emptyTitle.className = "empty-state__title";
    emptyTitle.textContent =
      activeFilter === "submitted"
        ? "Belum ada tugas yang dikumpulkan."
        : "Belum ada tugas pada daftar ini.";
    emptyState.appendChild(emptyTitle);

    if (activeFilter !== "submitted") {
      const hint = document.createElement("p");
      hint.className = "empty-state__text";
      hint.textContent =
        "Mulai dari satu tugas kecil. Langkahnya bisa ditambahkan setelah itu.";
      const emptyActions = document.createElement("div");
      emptyActions.className = "empty-state__actions";
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "ui-button ui-button--primary";
      addBtn.textContent = "Tambah tugas";
      addBtn.addEventListener("click", openCreateTaskModal);
      emptyActions.appendChild(addBtn);
      emptyState.append(hint, emptyActions);
    }
    taskList.appendChild(emptyState);
    return;
  }

  tasks.forEach((task) => {
    const statusKey = window.NH_STATUS.normalizeTask(task.status);
    const subtasks = taskSubtasks.get(String(task.task_id)) || [];
    const completedCount = subtasks.filter((s) =>
      window.NH_STATUS.isSubtaskCompleted(s.status),
    ).length;

    const link = document.createElement("a");
    link.className = "task-row";
    link.href = `detail.html?id=${encodeURIComponent(task.task_id)}`;

    const leftDiv = document.createElement("div");
    leftDiv.className = "task-row__content";

    const titleRow = document.createElement("div");
    titleRow.className = "task-row__top";
    const title = document.createElement("h3");
    title.className = "task-row__title";
    title.textContent = task.nama_tugas;

    const badge = document.createElement("span");
    badge.className = `status-badge status-badge--${statusKey}`;
    badge.textContent = window.NH_STATUS.getTaskLabel(statusKey);
    titleRow.append(title, badge);

    const meta = document.createElement("p");
    meta.className = "task-row__meta";
    meta.textContent =
      subtasks.length > 0
        ? `${completedCount} dari ${subtasks.length} langkah kecil selesai`
        : "Belum ada langkah kecil";

    leftDiv.append(titleRow, meta);

    const deadline = document.createElement("span");
    deadline.className = "task-row__aside";
    deadline.textContent = formatDashboardDeadline(task.deadline);
    link.setAttribute(
      "aria-label",
      `Buka detail tugas: ${task.nama_tugas}. Status ${badge.textContent}. ${deadline.textContent}`,
    );

    link.append(leftDiv, deadline);
    taskList.appendChild(link);
  });
}
