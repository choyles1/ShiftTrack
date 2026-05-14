const STORAGE_KEY = "shift-vitals-state-v1";
const WARNING_SECONDS = 60;

const emptyState = {
  shiftStart: "",
  shiftEnd: "",
  rooms: [],
  entries: [],
  deletion: {
    nextCheckAt: "",
    snoozeMinutes: 9,
    warningStartedAt: ""
  }
};

let state = loadState();
let warningTimer = null;

const els = {
  shiftStart: document.querySelector("#shiftStart"),
  shiftEnd: document.querySelector("#shiftEnd"),
  shiftStatus: document.querySelector("#shiftStatus"),
  roomForm: document.querySelector("#roomForm"),
  roomInput: document.querySelector("#roomInput"),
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
  els.entryTime.value = toInputDateTime(new Date());
  bindEvents();
  render();
  checkEndOfShift();
  setInterval(checkEndOfShift, 15000);
}

function bindEvents() {
  els.shiftStart.addEventListener("change", () => updateShiftTime("shiftStart", els.shiftStart.value));
  els.shiftEnd.addEventListener("change", () => updateShiftTime("shiftEnd", els.shiftEnd.value));

  els.roomForm.addEventListener("submit", event => {
    event.preventDefault();
    const room = els.roomInput.value.trim();
    if (!room || state.rooms.includes(room)) return;
    state.rooms.push(room);
    state.rooms.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    els.roomInput.value = "";
    persistAndRender();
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
        spo2: els.spo2.value.trim(),
        temp: els.temp.value.trim(),
        pain: els.pain.value.trim()
      },
      note: els.note.value.trim()
    };

    if (!entry.room || !entry.time) return;
    if (!Object.values(entry.vitals).some(Boolean) && !entry.note) return;

    state.entries.push(entry);
    clearEntryForm();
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
  persistAndRender();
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

function render() {
  renderShiftStatus();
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

function renderRooms() {
  els.roomList.innerHTML = "";
  state.rooms.forEach(room => {
    const pill = document.createElement("div");
    pill.className = "room-pill";
    pill.innerHTML = `<span>Room ${escapeHtml(room)}</span><button type="button" data-delete-room="${escapeAttr(room)}" aria-label="Remove room ${escapeAttr(room)}">×</button>`;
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
    rr: "RR",
    spo2: "SpO2",
    temp: "Temp",
    pain: "Pain"
  };

  const vitals = Object.entries(entry.vitals)
    .filter(([, value]) => value)
    .map(([key, value]) => `<span class="vital-chip">${vitalLabels[key]} ${escapeHtml(value)}</span>`)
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
    return { ...structuredClone(emptyState), ...saved, deletion: { ...emptyState.deletion, ...saved?.deletion } };
  } catch {
    return structuredClone(emptyState);
  }
}

function toInputDateTime(date) {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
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
