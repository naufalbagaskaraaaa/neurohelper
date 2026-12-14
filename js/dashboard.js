const SUPABASE_URL = "https://pnvrlmchkhkymxmpxqac.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable__S5YPgh-lZlC4vN52wPWIQ_965A595u";
const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
let currentUser = null;
let currentFocus = null;
let latestTaskFetch = 0;

async function checkAuth() {
  try {
    const { data, error } = await db.auth.getSession();
    if (error) {
      throw error;
    }
    if (!data.session) {
      window.location.href = "index.html";
      return;
    }

    currentUser = data.session.user;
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
    showToast("Gagal keluar: " + error.message, "error");
    return;
  }
  window.location.href = "index.html";
});

document
  .getElementById("completeFocusSubtaskBtn")
  .addEventListener("click", completeFocusSubtask);

async function completeFocusSubtask() {
  if (!currentFocus) return;

  const button = document.getElementById("completeFocusSubtaskBtn");
  if (button.disabled) return;
  button.disabled = true;

  try {
    const { data, error } = await db
      .from("subtasks")
      .update({ status: "Selesai" })
      .eq("subtask_id", currentFocus.subtaskId)
      .eq("task_id", currentFocus.taskId)
      .select("subtask_id")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new Error("Subtugas tidak ditemukan atau tidak dapat diperbarui.");
    }

    await fetchTasks();
  } catch (error) {
    console.error("Gagal menyelesaikan subtugas fokus:", error);
    showToast("Subtugas belum dapat diselesaikan: " + error.message, "error");
  } finally {
    button.disabled = !currentFocus;
  }
}

async function fetchTasks() {
  if (!currentUser) return;
  const fetchId = ++latestTaskFetch;

  const { data, error } = await db
    .from("tasks")
    .select("*")
    .eq("user_id", currentUser.id)
    .or("status.neq.Terkumpul,status.is.null")
    .order("deadline", { ascending: true, nullsFirst: false });

  if (fetchId !== latestTaskFetch) return;
  if (error) {
    console.error("Gagal memuat tugas:", error);
    renderTaskMessage("Tugas tidak dapat dimuat. Silakan coba lagi.");
    renderAdhdDataError("Tugas tidak dapat dimuat.");
    renderCalendar([]);
    return;
  }

  const tasks = sortTasksByDeadline(data || []);
  const { data: calendarTasks, error: calendarError } = await db
    .from("tasks")
    .select("deadline")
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
      renderTasks(tasks);
      renderAdhdDataError("Progres subtugas tidak dapat dimuat.");
      return;
    }
    subtasks = subtaskData || [];
  }

  renderTasks(tasks);
  updateAdhdDashboard(tasks, subtasks);
}

window.refreshDashboardTasks = fetchTasks;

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
    const day = document.createElement("div");
    day.className = isCurrentMonth
      ? "p-1 text-slate-600 rounded-full"
      : "p-1 text-slate-300 rounded-full";
    day.textContent = String(date.getDate());
    day.setAttribute("aria-label", date.toLocaleDateString("id-ID"));

    if (deadlineKeys.has(dateKey)) {
      day.classList.add(
        "bg-red-100",
        "text-red-600",
        "rounded-full",
        "font-bold",
      );
      day.setAttribute("title", "Ada deadline tugas");
    } else if (dateKey === todayKey && isCurrentMonth) {
      day.classList.add("bg-blue-100", "text-blue-800", "font-bold");
    }

    calendarDays.appendChild(day);
  }
}

function updateAdhdDashboard(tasks, subtasks) {
  const progressCount = document.getElementById("adhdProgressCount");
  const progressText = document.getElementById("adhdProgressText");
  const progressCircle = document.getElementById("adhdProgressCircle");
  const taskSubtasks = new Map(
    tasks.map((task) => [String(task.task_id), []]),
  );
  subtasks.forEach((subtask) => {
    const taskSteps = taskSubtasks.get(String(subtask.task_id));
    if (taskSteps) taskSteps.push(subtask);
  });
  taskSubtasks.forEach((taskSteps) =>
    taskSteps.sort((first, second) => Number(first.urutan) - Number(second.urutan)),
  );

  const allTasksComplete =
    tasks.length > 0 &&
    tasks.every((task) => {
      const taskSteps = taskSubtasks.get(String(task.task_id)) || [];
      return (
        taskSteps.length > 0 &&
        taskSteps.every((subtask) => subtask.status === "Selesai")
      );
    });
  setAllTasksComplete(allTasksComplete);

  const focusIndex = tasks.findIndex((task) =>
    (taskSubtasks.get(String(task.task_id)) || []).some(
      (subtask) => subtask.status !== "Selesai",
    ),
  );
  const focusTask = focusIndex >= 0 ? tasks[focusIndex] : null;
  const focusSubtasks = focusTask
    ? taskSubtasks.get(String(focusTask.task_id))
    : [];
  const focusSubtask = focusSubtasks.find(
    (subtask) => subtask.status !== "Selesai",
  );
  const focusCompletedCount = focusSubtasks.filter(
    (subtask) => subtask.status === "Selesai",
  ).length;
  const focusTotalCount = focusSubtasks.length;
  const focusProgressPercent =
    focusTotalCount > 0
      ? Math.round((focusCompletedCount / focusTotalCount) * 100)
      : 0;

  progressCount.textContent = `${focusCompletedCount}/${focusTotalCount}`;
  progressText.textContent =
    `${focusCompletedCount} dari ${focusTotalCount} subtugas selesai`;
  progressCircle.style.strokeDashoffset =
    282 * (1 - focusProgressPercent / 100);

  currentFocus =
    focusTask && focusSubtask
      ? {
          taskId: focusTask.task_id,
          taskName: focusTask.nama_tugas,
          subtaskId: focusSubtask.subtask_id,
          subtaskName: focusSubtask.nama_subtugas,
        }
      : null;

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
  document.getElementById("adhdProgressCount").textContent = "—";
  document.getElementById("adhdProgressText").textContent = message;
  document.getElementById("adhdProgressCircle").style.strokeDashoffset = "282";
  renderFocusTask(null, []);
  renderUpcomingTasks([], new Map(), message);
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
    (step) => step.status !== "Selesai",
  );
  const subtask = subtaskIndex >= 0 ? subtasks[subtaskIndex] : null;

  if (!task || !subtask) {
    stepTitle.textContent = "Belum ada langkah fokus.";
    taskContext.textContent = "Belum ada subtugas yang bisa difokuskan.";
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
    container.textContent = errorMessage;
    container.classList.add("text-sm", "text-slate-500");
    return;
  }

  container.classList.remove("text-sm", "text-slate-500");
  heading.textContent =
    tasks.length > 0
      ? `Berikutnya: ${tasks.length} tugas terdekat`
      : "Tidak ada tugas lain";

  if (tasks.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "text-sm text-slate-500";
    emptyMessage.textContent = "Tidak ada tugas lain.";
    container.appendChild(emptyMessage);
    return;
  }

  tasks.forEach((task) => {
    const subtasks = taskSubtasks.get(String(task.task_id)) || [];
    const completedCount = subtasks.filter(
      (subtask) => subtask.status === "Selesai",
    ).length;
    const totalCount = subtasks.length;
    const currentIndex = subtasks.findIndex(
      (subtask) => subtask.status !== "Selesai",
    );
    const progressPercent =
      totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    const deadlineText = task.deadline
      ? `Batas: ${new Date(task.deadline).toLocaleDateString("id-ID", {
          weekday: "short",
          day: "numeric",
          month: "short",
        })}`
      : "Tanpa deadline";

    const card = document.createElement("article");
    card.className =
      "bg-white p-5 rounded-2xl border border-slate-200 shadow-sm";

    const header = document.createElement("div");
    header.className = "flex justify-between items-start gap-4 mb-2";
    const details = document.createElement("div");
    const taskName = document.createElement("h4");
    taskName.className = "font-bold text-slate-800";
    taskName.textContent = task.nama_tugas;
    const subtaskName = document.createElement("p");
    subtaskName.className = "text-sm text-slate-500";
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
    deadline.className =
      "text-xs font-bold text-slate-400 text-right shrink-0";
    deadline.textContent = deadlineText;
    details.append(taskName, subtaskName);
    header.append(details, deadline);

    const footer = document.createElement("div");
    footer.className = "flex justify-between items-center mt-4 gap-4";
    const progressLabel = document.createElement("p");
    progressLabel.className = "text-sm text-slate-600";
    progressLabel.textContent =
      totalCount > 0
        ? `Langkah mikro (${currentIndex >= 0 ? currentIndex + 1 : totalCount} dari ${totalCount})`
        : "Belum ada subtugas";
    const detailLink = document.createElement("a");
    detailLink.className = "text-sm font-bold text-blue-600 hover:underline";
    detailLink.href = `detail.html?id=${encodeURIComponent(task.task_id)}`;
    detailLink.textContent = "Lihat langkah";
    footer.append(progressLabel, detailLink);

    const progressTrack = document.createElement("div");
    progressTrack.className = "w-full bg-slate-100 rounded-full h-2 mt-3";
    const progressBar = document.createElement("div");
    progressBar.className = "bg-blue-500 h-2 rounded-full";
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

function renderTaskMessage(message) {
  const taskList = document.getElementById("taskList");
  taskList.textContent = message;
  taskList.classList.add("text-center", "text-slate-500", "py-10");
}

function renderTasks(tasks) {
  const taskList = document.getElementById("taskList");
  taskList.textContent = "";
  taskList.classList.remove("text-center", "text-slate-500", "py-10");

  if (tasks.length === 0) {
    const emptyState = document.createElement("div");
    emptyState.className =
      "text-center text-slate-500 py-10 bg-white rounded-lg border";
    emptyState.textContent = "Belum ada tugas.";
    taskList.appendChild(emptyState);
    return;
  }

  tasks.forEach((task) => {
    const div = document.createElement("div");
    div.className =
      "bg-white p-4 rounded-xl shadow-sm border hover:shadow-md transition cursor-pointer flex justify-between items-center mb-2";
    div.setAttribute("role", "link");
    div.setAttribute("tabindex", "0");
    div.setAttribute("aria-label", `Buka detail tugas: ${task.nama_tugas}`);

    const openDetails = () => {
      window.location.href = `detail.html?id=${encodeURIComponent(task.task_id)}`;
    };
    div.addEventListener("click", openDetails);
    div.addEventListener("keydown", (event) => {
      if (event.target === div && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        openDetails();
      }
    });

    const leftDiv = document.createElement("div");
    const title = document.createElement("h3");
    title.className = "font-bold text-slate-800 text-lg";
    title.textContent = task.nama_tugas;
    leftDiv.appendChild(title);

    div.appendChild(leftDiv);
    taskList.appendChild(div);
  });
}
