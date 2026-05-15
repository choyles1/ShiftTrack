const STORAGE_KEY = "shift-vitals-state-v1";
const WARNING_SECONDS = 60;

const emptyState = {
  shiftStart: "",
  shiftEnd: "",
  roomCount: 0,
  rooms: [],
  entries: [],
  setup: {
    shiftCollapsed: false,
    roomsCollapsed: false
  },
  deletion: {
    nextCheckAt: "",
    snoozeMinutes: 9,
    warningStartedAt: ""
  }
};

let state = loadState();
let warningTimer = null;

const els = {
  enableAlertsBtn: document.querySelector("#enableAlertsBtn"),
  alertStatus: document.querySelector("#alertStatus"),
  shiftStart: document.querySelector("#shiftStart"),
  shiftEnd: document.querySelector("#shiftEnd"),
  pickerModeBtn: document.querySelector("#pickerModeBtn"),
  manualModeBtn: document.querySelector("#manualModeBtn"),
  pickerTimeFields: document.querySelector("#pickerTimeFields"),
  manualTimeFields: document.querySelector("#manualTimeFields"),
  manualStartDate: document.querySelector("#manualStartDate"),
  manualStartTime: document.querySelector("#manualStartTime"),
  manualEndDate: document.querySelector("#manualEndDate"),
  manualEndTime: document.querySelector("#manualEndTime"),
  shiftStatus: document.querySelector("#shiftStatus"),
  editShiftBtn: document.querySelector("#editShiftBtn"),
  clearShiftBtn: document.querySelector("#clearShiftBtn"),
  saveShiftBtn: document.querySelector("#saveShiftBtn"),
  shiftSetup: document.querySelector("#shiftSetup"),
  shiftSummary: document.querySelector("#shiftSummary"),
  roomCountForm: document.querySelector("#roomCountForm"),
  roomCountInput: document.querySelector("#roomCountInput"),
  roomForm: document.querySelector("#roomForm"),
  roomInputs: document.querySelector("#roomInputs"),
  saveRoomsBtn: document.querySelector("#saveRoomsBtn"),
  editRoomsBtn: document.querySelector("#editRoomsBtn"),
  clearRoomsBtn: document.querySelector("#clearRoomsBtn"),
  roomsSetup: document.querySelector("#roomsSetup"),
  roomsSummary: document.querySelector("#roomsSummary"),
  roomList: document.querySelector("#roomList"),
  entryForm: document.querySelector("#entryForm"),
  entryRoom: document.querySelector("#entryRoom"),
  entryTime: document.querySelector("#entryTime"),
  bp: document.querySelector("#bp"),
  hr: document.querySelector("#hr"),
  rr: document.querySelector("#rr"),
  spo2: document.querySelector("#spo2"),
  temp: document.querySelector("#temp"),
  pain: document.querySelector("#pain"),
  note: document.querySelector("#note"),
  emptyState: document.querySelector("#emptyState"),
  entriesByRoom: document.querySelector("#entriesByRoom"),
  printReportBtn: document.querySelector("#printReportBtn"),
  eraseBtn: document.querySelector("#eraseBtn"),
  eraseDialog: document.querySelector("#eraseDialog"),
  confirmEraseBtn: document.querySelector("#confirmEraseBtn"),
  autoEraseDialog: document.querySelector("#autoEraseDialog"),
  autoEraseMessage: document.querySelector("#autoEraseMessage"),
  autoEraseCountdown: document.querySelector("#autoEraseCountdown"),
  snoozeBtn: document.querySelector("#snoozeBtn"),
  eraseNowBtn: document.querySelector("#eraseNowBtn")
};

init();

function init() {
  if (state.deletion.nextCheckAt && Date.now() >= new Date(state.deletion.nextCheckAt).getTime()) {
    eraseAllData();
    return;
  }

  els.shiftStart.value = state.shiftStart;
  els.shiftEnd.value = state.shiftEnd;
  syncManualShiftFields();
  els.entryTime.value = toInputDateTime(new Date());
  bindEvents();
  renderAlertStatus();
  render();
  checkEndOfShift();
  setInterval(checkEndOfShift, 15000);
}

function bindEvents() {
  els.enableAlertsBtn.addEventListener("click", requestAlertPermission);
  els.pickerModeBtn.addEventListener("click", () => setShiftEntryMode("picker"));
  els.manualModeBtn.addEventListener("click", () => {
    syncManualShiftFields();
    setShiftEntryMode("manual");
  });
  els.shiftStart.addEventListener("change", () => updateShiftTime("shiftStart", els.shiftStart.value));
  els.shiftEnd.addEventListener("change", () => updateShiftTime("shiftEnd", els.shiftEnd.value));
  els.saveShiftBtn.addEventListener("click", () => {
    const values = getShiftTimeValues();
    if (!values) return;
    state.shiftStart = values.shiftStart;
    state.shiftEnd = values.shiftEnd;
    els.shiftStart.value = state.shiftStart;
    els.shiftEnd.value = state.shiftEnd;
    syncManualShiftFields();
    if (!state.shiftStart || !state.shiftEnd) return;
    state.setup.shiftCollapsed = true;
    state.deletion = { nextCheckAt: "", snoozeMinutes: 9, warningStartedAt: "" };
    persistAndRender();
  });
  els.editShiftBtn.addEventListener("click", () => {
    state.setup.shiftCollapsed = false;
    persistAndRender();
  });
  els.clearShiftBtn.addEventListener("click", () => {
    state.shiftStart = "";
    state.shiftEnd = "";
    state.setup.shiftCollapsed = false;
    state.deletion = { nextCheckAt: "", snoozeMinutes: 9, warningStartedAt: "" };
    els.shiftStart.value = "";
    els.shiftEnd.value = "";
    syncManualShiftFields();
    persistAndRender();
  });

  els.roomCountForm.addEventListener("submit", event => {
    event.preventDefault();
    const count = Number.parseInt(els.roomCountInput.value, 10);
    if (!Number.isInteger(count) || count < 1) return;
    state.roomCount = Math.min(count, 40);
    state.setup.roomsCollapsed = false;
    persistAndRender();
  });

  els.roomForm.addEventListener("submit", event => {
    event.preventDefault();
    const inputs = [...els.roomInputs.querySelectorAll("input")];
    const rooms = inputs.map(input => input.value.trim());
    const firstBlank = inputs.find(input => !input.value.trim());
    if (firstBlank) {
      firstBlank.focus();
      return;
    }

    const uniqueRooms = [...new Set(rooms)];
    if (uniqueRooms.length !== rooms.length) return;

    state.rooms = rooms;
    state.roomCount = rooms.length;
    state.entries = state.entries.filter(entry => state.rooms.includes(entry.room));
    state.setup.roomsCollapsed = true;
    persistAndRender();
  });

  els.editRoomsBtn.addEventListener("click", () => {
    state.setup.roomsCollapsed = false;
    persistAndRender();
  });
  els.clearRoomsBtn.addEventListener("click", () => {
    state.roomCount = 0;
    state.rooms = [];
    state.entries = [];
    state.setup.roomsCollapsed = false;
    els.roomCountInput.value = "";
    persistAndRender();
  });

  [els.bp, els.hr, els.rr, els.spo2, els.temp].forEach(input => {
    input.addEventListener("input", updateVitalFieldAlerts);
  });

  els.entryForm.addEventListener("submit", event => {
    event.preventDefault();
    const entry = {
      id: makeId(),
      room: els.entryRoom.value,
      time: els.entryTime.value,
      vitals: {
        bp: els.bp.value.trim(),
        hr: els.hr.value.trim(),
        rr: els.rr.value.trim(),
        spo2: normalizeO2Value(els.spo2.value.trim()),
        temp: els.temp.value.trim(),
        pain: els.pain.value.trim()
      },
      note: els.note.value.trim()
    };

    if (!entry.room || !entry.time) return;
    if (!Object.values(entry.vitals).some(Boolean) && !entry.note) return;

    state.entries.push(entry);
    clearEntryForm();
    updateVitalFieldAlerts();
    persistAndRender();
  });

  els.entriesByRoom.addEventListener("click", event => {
    const button = event.target.closest("[data-delete-entry]");
    if (!button) return;
    state.entries = state.entries.filter(entry => entry.id !== button.dataset.deleteEntry);
    persistAndRender();
  });

  els.roomList.addEventListener("click", event => {
    const button = event.target.closest("[data-delete-room]");
    if (!button) return;
    const room = button.dataset.deleteRoom;
    state.rooms = state.rooms.filter(existing => existing !== room);
    state.roomCount = state.rooms.length;
    state.entries = state.entries.filter(entry => entry.room !== room);
    persistAndRender();
  });

  els.eraseBtn.addEventListener("click", () => els.eraseDialog.showModal());
  els.eraseDialog.addEventListener("close", () => {
    if (els.eraseDialog.returnValue === "erase") eraseAllData();
  });

  els.printReportBtn.addEventListener("click", () => window.print());

  els.autoEraseDialog.addEventListener("close", () => {
    if (els.autoEraseDialog.returnValue === "snooze") snoozeDeletion();
    if (els.autoEraseDialog.returnValue === "erase") eraseAllData();
  });
}

function updateShiftTime(key, value) {
  state[key] = value;
  state.deletion = { nextCheckAt: "", snoozeMinutes: 9, warningStartedAt: "" };
  syncManualShiftFields();
  persistAndRender();
}

function setShiftEntryMode(mode) {
  const manual = mode === "manual";
  els.pickerTimeFields.hidden = manual;
  els.manualTimeFields.hidden = !manual;
  els.pickerModeBtn.classList.toggle("segment-active", !manual);
  els.manualModeBtn.classList.toggle("segment-active", manual);
}

function getShiftTimeValues() {
  if (!els.manualTimeFields.hidden) {
    const shiftStart = composeManualDateTime(els.manualStartDate.value, els.manualStartTime.value);
    const shiftEnd = composeManualDateTime(els.manualEndDate.value, els.manualEndTime.value);
    if (!shiftStart || !shiftEnd) {
      window.alert("Enter valid shift dates and times. Examples: 7:00 AM, 7 PM, or 19:30.");
      return null;
    }
    return { shiftStart, shiftEnd };
  }

  return {
    shiftStart: els.shiftStart.value,
    shiftEnd: els.shiftEnd.value
  };
}

function syncManualShiftFields() {
  fillManualDateTime(state.shiftStart || els.shiftStart.value, els.manualStartDate, els.manualStartTime);
  fillManualDateTime(state.shiftEnd || els.shiftEnd.value, els.manualEndDate, els.manualEndTime);
}

function fillManualDateTime(value, dateInput, timeInput) {
  if (!value) {
    dateInput.value = "";
    timeInput.value = "";
    return;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return;
  dateInput.value = toDateInput(date);
  timeInput.value = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
}

function composeManualDateTime(dateValue, timeValue) {
  const parsedTime = parseManualTime(timeValue);
  if (!dateValue || !parsedTime) return "";

  return `${dateValue}T${String(parsedTime.hours).padStart(2, "0")}:${String(parsedTime.minutes).padStart(2, "0")}`;
}

function parseManualTime(value) {
  const cleaned = value.trim().toLowerCase().replace(/\s+/g, "");
  const match = cleaned.match(/^(\d{1,2})(?::?(\d{2}))?(am|pm)?$/);
  if (!match) return null;

  let hours = Number.parseInt(match[1], 10);
  const minutes = match[2] ? Number.parseInt(match[2], 10) : 0;
  const meridiem = match[3];
  if (minutes > 59) return null;

  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === "am" && hours === 12) hours = 0;
    if (meridiem === "pm" && hours !== 12) hours += 12;
  } else if (hours > 23) {
    return null;
  }

  return { hours, minutes };
}

function clearEntryForm() {
  els.bp.value = "";
  els.hr.value = "";
  els.rr.value = "";
  els.spo2.value = "";
  els.temp.value = "";
  els.pain.value = "";
  els.note.value = "";
  els.entryTime.value = toInputDateTime(new Date());
}

function updateVitalFieldAlerts() {
  const fields = {
    bp: els.bp,
    hr: els.hr,
    rr: els.rr,
    spo2: els.spo2,
    temp: els.temp
  };

  Object.entries(fields).forEach(([key, input]) => {
    input.classList.toggle("vital-alert", isVitalAlert(key, input.value));
  });
}

function render() {
  renderShiftStatus();
  renderShiftSetup();
  renderRoomSetup();
  renderRooms();
  renderRoomOptions();
  renderEntries();
}

function renderShiftStatus() {
  const now = Date.now();
  const start = state.shiftStart ? new Date(state.shiftStart).getTime() : null;
  const end = state.shiftEnd ? new Date(state.shiftEnd).getTime() : null;
  let label = "Not set";

  if (start && end) {
    if (now < start) label = "Upcoming";
    else if (now <= end) label = "Active";
    else label = "Ended";
  } else if (start || end) {
    label = "Incomplete";
  }

  els.shiftStatus.textContent = label;
}

function renderShiftSetup() {
  const hasShiftTimes = Boolean(state.shiftStart && state.shiftEnd);
  const collapsed = hasShiftTimes && state.setup.shiftCollapsed;

  els.editShiftBtn.hidden = !collapsed;
  els.clearShiftBtn.hidden = !hasShiftTimes;
  els.shiftSummary.hidden = !collapsed;
  els.shiftSetup.hidden = collapsed;

  if (!collapsed) return;

  els.shiftSummary.innerHTML = `
    <div class="summary-title">Saved shift window</div>
    <div class="summary-value">${formatDateTime(state.shiftStart)} to ${formatDateTime(state.shiftEnd)}</div>
  `;
}

function renderRoomSetup() {
  const hasRooms = state.rooms.length > 0;
  const collapsed = hasRooms && state.setup.roomsCollapsed;

  els.editRoomsBtn.hidden = !collapsed;
  els.clearRoomsBtn.hidden = !hasRooms;
  els.roomsSummary.hidden = !collapsed;
  els.roomsSetup.hidden = collapsed;
  els.roomCountInput.value = state.roomCount || state.rooms.length || "";
  els.saveRoomsBtn.hidden = !state.roomCount;
  els.roomList.hidden = collapsed || !hasRooms;

  if (collapsed) {
    els.roomsSummary.innerHTML = `
      <div class="summary-title">${state.rooms.length} patient room${state.rooms.length === 1 ? "" : "s"}</div>
      <div class="summary-value">${state.rooms.map(room => `Room ${escapeHtml(room)}`).join(", ")}</div>
    `;
  }

  renderRoomInputs();
}

function renderRoomInputs() {
  els.roomInputs.innerHTML = "";
  if (!state.roomCount) return;

  for (let index = 0; index < state.roomCount; index += 1) {
    const label = document.createElement("label");
    label.textContent = `Room ${index + 1}`;
    const input = document.createElement("input");
    input.autocomplete = "off";
    input.inputMode = "text";
    input.required = true;
    input.placeholder = "Room number";
    input.value = state.rooms[index] || "";
    label.appendChild(input);
    els.roomInputs.appendChild(label);
  }
}

function renderRooms() {
  els.roomList.innerHTML = "";
  state.rooms.forEach(room => {
    const pill = document.createElement("div");
    pill.className = "room-pill";
    pill.innerHTML = `<span>Room ${escapeHtml(room)}</span><button type="button" data-delete-room="${escapeAttr(room)}" aria-label="Remove room ${escapeAttr(room)}">x</button>`;
    els.roomList.appendChild(pill);
  });
}

function renderRoomOptions() {
  els.entryRoom.innerHTML = "";
  if (!state.rooms.length) {
    els.entryRoom.innerHTML = `<option value="">Add a room first</option>`;
    return;
  }

  state.rooms.forEach(room => {
    const option = document.createElement("option");
    option.value = room;
    option.textContent = `Room ${room}`;
    els.entryRoom.appendChild(option);
  });
}

function renderEntries() {
  els.entriesByRoom.innerHTML = "";
  els.emptyState.hidden = state.entries.length > 0;

  state.rooms.forEach(room => {
    const roomEntries = state.entries
      .filter(entry => entry.room === room)
      .sort((a, b) => new Date(a.time) - new Date(b.time));
    if (!roomEntries.length) return;

    const section = document.createElement("section");
    section.className = "room-section";
    section.innerHTML = `<h3>Room ${escapeHtml(room)}</h3>`;
    roomEntries.forEach(entry => section.appendChild(createEntryCard(entry)));
    els.entriesByRoom.appendChild(section);
  });
}

function createEntryCard(entry) {
  const card = document.createElement("article");
  card.className = "entry-card";

  const vitalLabels = {
    bp: "BP",
    hr: "HR",
    spo2: "O2",
    temp: "Temp",
    rr: "Resp",
    pain: "Pain"
  };

  const vitalOrder = ["bp", "hr", "spo2", "temp", "rr", "pain"];
  const vitals = vitalOrder
    .map(key => [key, entry.vitals[key]])
    .filter(([, value]) => value)
    .map(([key, value]) => {
      const alertClass = isVitalAlert(key, value) ? " vital-alert" : "";
      return `<span class="vital-chip${alertClass}">${vitalLabels[key]}: ${escapeHtml(formatVitalValue(key, value))}</span>`;
    })
    .join("");

  card.innerHTML = `
    <div class="entry-meta">
      <time datetime="${escapeAttr(entry.time)}">${formatDateTime(entry.time)}</time>
      <button type="button" data-delete-entry="${escapeAttr(entry.id)}" aria-label="Delete entry">×</button>
    </div>
    ${vitals ? `<div class="vital-row">${vitals}</div>` : ""}
    ${entry.note ? `<p class="note-text">${escapeHtml(entry.note)}</p>` : ""}
  `;
  return card;
}

function checkEndOfShift() {
  if (!state.shiftEnd || !hasShiftData()) return;
  const now = Date.now();

  if (state.deletion.nextCheckAt) {
    if (now >= new Date(state.deletion.nextCheckAt).getTime()) {
      state.deletion.nextCheckAt = "";
      saveState();
      startAutoEraseWarning();
    }
    return;
  }

  const end = new Date(state.shiftEnd).getTime();
  if (now < end) return;
  if (els.autoEraseDialog.open) return;
  startAutoEraseWarning();
}

function startAutoEraseWarning() {
  state.deletion.warningStartedAt = new Date().toISOString();
  saveState();
  let secondsLeft = WARNING_SECONDS;
  els.snoozeBtn.textContent = `Snooze ${state.deletion.snoozeMinutes} min`;
  els.autoEraseMessage.textContent = "This shift has ended. Data will be erased automatically unless snoozed.";
  els.autoEraseCountdown.textContent = String(secondsLeft);
  sendDeletionNotification();
  els.autoEraseDialog.showModal();

  clearInterval(warningTimer);
  warningTimer = setInterval(() => {
    secondsLeft -= 1;
    els.autoEraseCountdown.textContent = String(secondsLeft);
    if (secondsLeft <= 0) {
      clearInterval(warningTimer);
      els.autoEraseDialog.close("erase");
    }
  }, 1000);
}

async function requestAlertPermission() {
  if (!("Notification" in window)) {
    renderAlertStatus("This browser does not support outside alerts.");
    return;
  }

  const result = await Notification.requestPermission();
  renderAlertStatus(result === "granted" ? "" : "Outside alerts were not enabled.");
}

function renderAlertStatus(message = "") {
  if (!("Notification" in window)) {
    els.enableAlertsBtn.disabled = true;
    els.alertStatus.textContent = message || "Outside alerts are not supported in this browser.";
    return;
  }

  if (Notification.permission === "granted") {
    els.enableAlertsBtn.textContent = "Alerts Enabled";
    els.enableAlertsBtn.disabled = true;
    els.alertStatus.textContent = message || "A phone alert will appear when data is 1 minute from deletion.";
  } else if (Notification.permission === "denied") {
    els.enableAlertsBtn.disabled = true;
    els.alertStatus.textContent = message || "Alerts are blocked for this browser.";
  } else {
    els.enableAlertsBtn.textContent = "Enable Alerts";
    els.enableAlertsBtn.disabled = false;
    els.alertStatus.textContent = message || "Alerts are off.";
  }
}

function sendDeletionNotification() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;

  const notification = new Notification("Shift Tracker deletion warning", {
    body: "Shift data will be automatically deleted in 1 minute. Open Shift Tracker to snooze or erase now.",
    icon: "./ShiftTrack.png",
    requireInteraction: true,
    tag: "shift-tracker-delete-warning"
  });

  notification.onclick = () => {
    window.focus();
    notification.close();
  };
}

function snoozeDeletion() {
  clearInterval(warningTimer);
  const minutes = Math.max(state.deletion.snoozeMinutes, 0);
  state.deletion.nextCheckAt = new Date(Date.now() + minutes * 60000).toISOString();
  state.deletion.snoozeMinutes = Math.max(minutes - 1, 0);
  state.deletion.warningStartedAt = "";
  persistAndRender();
}

function eraseAllData() {
  clearInterval(warningTimer);
  localStorage.removeItem(STORAGE_KEY);
  state = structuredClone(emptyState);
  els.shiftStart.value = "";
  els.shiftEnd.value = "";
  els.roomCountInput.value = "";
  els.entryTime.value = toInputDateTime(new Date());
  render();
}

function hasShiftData() {
  return Boolean(state.shiftStart || state.shiftEnd || state.rooms.length || state.entries.length);
}

function persistAndRender() {
  saveState();
  render();
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    const loaded = {
      ...structuredClone(emptyState),
      ...saved,
      setup: { ...emptyState.setup, ...saved?.setup },
      deletion: { ...emptyState.deletion, ...saved?.deletion }
    };
    if (!loaded.roomCount && loaded.rooms?.length) loaded.roomCount = loaded.rooms.length;
    return loaded;
  } catch {
    return structuredClone(emptyState);
  }
}

function toInputDateTime(date) {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

function toDateInput(date) {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 10);
}

function formatDateTime(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
}

function isVitalAlert(key, value) {
  const text = String(value || "").trim();
  if (!text) return false;

  if (key === "bp") {
    const match = text.match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
    if (!match) return false;
    const systolic = Number.parseInt(match[1], 10);
    const diastolic = Number.parseInt(match[2], 10);
    return systolic > 179 || diastolic > 120 || systolic < 90 || diastolic < 60;
  }

  const numericValue = parseVitalNumber(text);
  if (numericValue === null) return false;

  if (key === "hr") return numericValue > 100 || numericValue < 60;
  if (key === "spo2") return numericValue < 85;
  if (key === "temp") return numericValue > 100.4 || numericValue < 95;
  if (key === "rr") return numericValue > 24 || numericValue < 12;

  return false;
}

function parseVitalNumber(value) {
  const match = String(value).match(/-?\d+(\.\d+)?/);
  return match ? Number.parseFloat(match[0]) : null;
}

function normalizeO2Value(value) {
  const numericValue = parseVitalNumber(value);
  if (numericValue === null) return value;
  return `${numericValue}%`;
}

function formatVitalValue(key, value) {
  if (key === "spo2") return normalizeO2Value(value);
  return value;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, "&#096;");
}

function makeId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
