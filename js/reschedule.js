const rescheduleDb = window.getAppSupabaseClient();
const rescheduleParams = new URLSearchParams(window.location.search);
const requestedTaskId = Number(rescheduleParams.get("task_id"));
const taskSelector = document.getElementById("taskIdSelect");
const scheduleOptionsContainer = document.getElementById(
  "scheduleOptionsContainer",
);
const saveScheduleButton = document.getElementById("saveScheduleButton");
const saveScheduleButtonLabel = document.getElementById(
  "saveScheduleButtonLabel",
);
const scheduleStatus = document.getElementById("scheduleStatus");
const customTime = document.getElementById("customTime");

let currentUser = null;
let availableTasks = [];
let isSavingSchedule = false;
let scheduleSaved = false;

function setScheduleStatus(message, isError) {
  scheduleStatus.textContent = message;
  scheduleStatus.classList.remove("hidden", "text-red-600", "text-green-700");
  scheduleStatus.classList.add(isError ? "text-red-600" : "text-green-700");
}

function clearScheduleStatus() {
  scheduleStatus.textContent = "";
  scheduleStatus.classList.add("hidden");
}

function getElapsedSeconds() {
  const elapsedParam = rescheduleParams.get("elapsed") || "";
  const formattedElapsed = elapsedParam.match(/^(\d+)m(\d{1,2})s$/);
  if (formattedElapsed) {
    return Number(formattedElapsed[1]) * 60 + Number(formattedElapsed[2]);
  }

  if (/^\d+$/.test(elapsedParam)) {
    return Number(elapsedParam);
  }

  const storedSeconds = Number(
    sessionStorage.getItem("focusElapsedSeconds") || "0",
  );
  return Number.isSafeInteger(storedSeconds) && storedSeconds > 0
    ? storedSeconds
    : 0;
}

function renderElapsedTime() {
  const elapsedSeconds = getElapsedSeconds();
  const requestedDuration = Number(rescheduleParams.get("duration")) * 60;
  const focusDuration =
    Number.isFinite(requestedDuration) && requestedDuration > 0
      ? requestedDuration
      : 25 * 60;
  const minutes = Math.floor(elapsedSeconds / 60);
  const seconds = elapsedSeconds % 60;

  document.getElementById("focusTimeRecorded").textContent =
    `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

  const progressCircle = document.getElementById("progressCircle");
  const circumference = 2 * Math.PI * 45;
  const progress = Math.min(elapsedSeconds / focusDuration, 1);
  progressCircle.style.strokeDasharray = String(circumference);
  progressCircle.style.strokeDashoffset = String(
    circumference * (1 - progress),
  );
}

function parseDeadlineDate(deadline) {
  const match = String(deadline || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;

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
    return null;
  }
  return date;
}

function formatScheduleDate(date) {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function updateSaveButton() {
  const selectedTask = availableTasks.find(
    (task) => String(task.task_id) === taskSelector.value,
  );
  const selectedSchedule = document.querySelector(
    'input[name="schedule"]:checked',
  );
  saveScheduleButton.disabled =
    isSavingSchedule ||
    scheduleSaved ||
    !selectedTask ||
    !selectedSchedule ||
    selectedSchedule.disabled ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(customTime.value);
}

function appendScheduleMessage(message) {
  scheduleOptionsContainer.textContent = "";
  const text = document.createElement("p");
  text.className = "text-sm text-slate-500";
  text.textContent = message;
  scheduleOptionsContainer.appendChild(text);
  updateSaveButton();
}

function renderScheduleOptions(task, preferredOffset = null) {
  const existingSelection = document.querySelector(
    'input[name="schedule"]:checked',
  );
  const selectedOffset =
    preferredOffset ??
    (existingSelection
      ? Number(existingSelection.dataset.daysBeforeDeadline)
      : null);
  scheduleOptionsContainer.textContent = "";
  clearScheduleStatus();

  const deadlineDate = parseDeadlineDate(task?.deadline);
  if (!deadlineDate) {
    appendScheduleMessage("Tugas ini belum memiliki deadline yang valid.");
    setScheduleStatus(
      "Tidak dapat membuat opsi jadwal karena deadline tugas belum tersedia.",
      true,
    );
    return;
  }

  const timeParts = customTime.value.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!timeParts) {
    appendScheduleMessage("Masukkan jam penjadwalan yang valid.");
    setScheduleStatus("Pilih jam penjadwalan yang valid.", true);
    return;
  }

  const offsets = [4, 3, 2, 1];
  const now = new Date();
  const preferredOffsetIsAvailable =
    selectedOffset !== null &&
    offsets.some((daysBeforeDeadline) => {
      const optionDate = new Date(deadlineDate);
      optionDate.setDate(optionDate.getDate() - daysBeforeDeadline);
      optionDate.setHours(Number(timeParts[1]), Number(timeParts[2]), 0, 0);
      return daysBeforeDeadline === selectedOffset && optionDate > now;
    });
  let firstAvailableOption = true;

  offsets.forEach((daysBeforeDeadline) => {
    const optionDate = new Date(deadlineDate);
    optionDate.setDate(optionDate.getDate() - daysBeforeDeadline);
    optionDate.setHours(Number(timeParts[1]), Number(timeParts[2]), 0, 0);
    const isAvailable = optionDate > now;

    const label = document.createElement("label");
    label.className = `block relative cursor-pointer ${
      isAvailable ? "" : "opacity-50 cursor-not-allowed"
    }`;

    const input = document.createElement("input");
    input.type = "radio";
    input.name = "schedule";
    input.value = [
      optionDate.getFullYear(),
      String(optionDate.getMonth() + 1).padStart(2, "0"),
      String(optionDate.getDate()).padStart(2, "0"),
    ].join("-");
    input.dataset.daysBeforeDeadline = String(daysBeforeDeadline);
    input.disabled = !isAvailable;
    input.checked =
      isAvailable &&
      (!preferredOffsetIsAvailable
        ? firstAvailableOption
        : selectedOffset === daysBeforeDeadline);
    if (input.checked) firstAvailableOption = false;
    input.className = "peer sr-only";
    input.addEventListener("change", () => {
      clearScheduleStatus();
      updateSaveButton();
    });

    const card = document.createElement("div");
    card.className =
      "p-4 rounded-xl border-2 border-slate-200 bg-white peer-checked:border-blue-600 peer-checked:bg-blue-50 flex justify-between items-center transition-all";

    const choiceText = document.createElement("div");
    const offsetText = document.createElement("p");
    offsetText.className = "font-bold text-slate-800";
    offsetText.textContent = `H-${daysBeforeDeadline}`;
    const dateText = document.createElement("p");
    dateText.className = "text-xs text-slate-500";
    dateText.textContent = formatScheduleDate(optionDate);
    choiceText.append(offsetText, dateText);
    card.appendChild(choiceText);

    if (daysBeforeDeadline === 4) {
      const recommended = document.createElement("span");
      recommended.className =
        "text-xs font-bold text-blue-800 bg-blue-200 px-2 py-1 rounded";
      recommended.textContent = "Disarankan";
      card.appendChild(recommended);
    }

    label.append(input, card);
    scheduleOptionsContainer.appendChild(label);
  });

  if (firstAvailableOption) {
    setScheduleStatus(
      "Semua opsi H-4 sampai H-1 sudah lewat. Periksa deadline tugas.",
      true,
    );
  }
  updateSaveButton();
}

function renderTaskOptions() {
  taskSelector.textContent = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Pilih tugas";
  taskSelector.appendChild(placeholder);

  availableTasks.forEach((task) => {
    const option = document.createElement("option");
    option.value = String(task.task_id);
    option.textContent = task.nama_tugas;
    taskSelector.appendChild(option);
  });
  taskSelector.disabled = availableTasks.length === 0;

  const requestedTask = availableTasks.find(
    (task) => String(task.task_id) === String(requestedTaskId),
  );
  if (requestedTask) {
    taskSelector.value = String(requestedTask.task_id);
    renderScheduleOptions(requestedTask);
  } else {
    appendScheduleMessage("Pilih tugas untuk melihat opsi jadwal.");
  }
}

async function loadTaskChoices() {
  try {
    const { data: sessionData, error: sessionError } =
      await rescheduleDb.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      window.location.href = "index.html";
      return;
    }
    currentUser = sessionData.session.user;

    const { data, error } = await rescheduleDb
      .from("tasks")
      .select("task_id, nama_tugas, deadline")
      .eq("user_id", currentUser.id)
      .or("status.is.null,status.neq.Terkumpul")
      .order("deadline", { ascending: true, nullsFirst: false });
    if (error) throw error;

    availableTasks = data || [];
    renderTaskOptions();
    taskSelector.addEventListener("change", () => {
      const selectedTask = availableTasks.find(
        (task) => String(task.task_id) === taskSelector.value,
      );
      if (selectedTask) {
        renderScheduleOptions(selectedTask);
      } else {
        appendScheduleMessage("Pilih tugas untuk melihat opsi jadwal.");
      }
    });
    customTime.addEventListener("input", () => {
      const selectedTask = availableTasks.find(
        (task) => String(task.task_id) === taskSelector.value,
      );
      if (selectedTask) {
        const selectedSchedule = document.querySelector(
          'input[name="schedule"]:checked',
        );
        const selectedOffset = selectedSchedule
          ? Number(selectedSchedule.dataset.daysBeforeDeadline)
          : null;
        renderScheduleOptions(selectedTask, selectedOffset);
      }
    });

    if (availableTasks.length === 0) {
      setScheduleStatus(
        "Tidak ada tugas yang dapat dijadwalkan ulang.",
        true,
      );
    }
  } catch (error) {
    console.error("Gagal memuat daftar tugas:", error);
    setScheduleStatus(`Daftar tugas tidak dapat dimuat: ${error.message}`, true);
    appendScheduleMessage("Daftar tugas tidak dapat dimuat.");
  }
}

window.saveSchedule = async () => {
  const selectedTask = availableTasks.find(
    (task) => String(task.task_id) === taskSelector.value,
  );
  const selectedSchedule = document.querySelector(
    'input[name="schedule"]:checked',
  );
  const dateParts = selectedSchedule?.value.match(
    /^(\d{4})-(\d{2})-(\d{2})$/,
  );
  const timeParts = customTime.value.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  const scheduleDate =
    dateParts && timeParts
      ? new Date(
          Number(dateParts[1]),
          Number(dateParts[2]) - 1,
          Number(dateParts[3]),
          Number(timeParts[1]),
          Number(timeParts[2]),
        )
      : null;

  if (!selectedTask) {
    setScheduleStatus("Pilih tugas yang akan dijadwalkan ulang.", true);
    return;
  }
  if (!scheduleDate || !Number.isFinite(scheduleDate.getTime())) {
    setScheduleStatus("Pilih waktu jadwal yang valid.", true);
    return;
  }
  if (scheduleDate <= new Date()) {
    setScheduleStatus("Waktu jadwal harus berada di masa depan.", true);
    return;
  }

  isSavingSchedule = true;
  saveScheduleButton.disabled = true;
  saveScheduleButtonLabel.textContent = "Menyimpan jadwal...";
  clearScheduleStatus();

  try {
    const { data, error } = await rescheduleDb
      .from("tasks")
      .update({ deadline: scheduleDate.toISOString() })
      .eq("task_id", selectedTask.task_id)
      .eq("user_id", currentUser.id)
      .or("status.is.null,status.neq.Terkumpul")
      .select("task_id")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new Error("Tugas tidak ditemukan atau tidak dapat diperbarui.");
    }

    scheduleSaved = true;
    setScheduleStatus("Jadwal berhasil disimpan.", false);
    window.setTimeout(() => {
      window.location.href = "dashboard.html";
    }, 800);
  } catch (error) {
    console.error("Gagal menyimpan jadwal:", error);
    setScheduleStatus(`Jadwal gagal disimpan: ${error.message}`, true);
  } finally {
    isSavingSchedule = false;
    saveScheduleButtonLabel.textContent = "Jadwalkan ulang";
    updateSaveButton();
  }
};

renderElapsedTime();
loadTaskChoices();
