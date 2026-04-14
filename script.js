const STORAGE_KEY = "seatflow_design_v3";
const HOLD_DURATION_MS = 30 * 1000;
const WEEK_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const TOTAL_SEATS = 50;
const DESIGNATED_SEATS = 40;
const FLOATER_SEAT_START = 41;
const BOOKING_OPEN_HOUR = 15;
const ADMIN_PIN = "admin123";

const BATCH_VISIT = {
  odd: { batch1: ["Mon", "Tue", "Wed"], batch2: ["Thu", "Fri"] },
  even: { batch1: ["Thu", "Fri"], batch2: ["Mon", "Tue", "Wed"] },
};

const state = {
  currentUser: null,
  selectedDateKey: null,
  selectedSeat: null,
  holdExpiresAt: null,
  holdIntervalId: null,
  data: null,
};

const el = {
  loginPanel: document.getElementById("loginPanel"),
  bookingPanel: document.getElementById("bookingPanel"),
  summaryPanel: document.getElementById("summaryPanel"),
  loginForm: document.getElementById("loginForm"),
  usernameInput: document.getElementById("usernameInput"),
  adminPinInput: document.getElementById("adminPinInput"),
  daySelector: document.getElementById("daySelector"),
  calendarStrip: document.getElementById("calendarStrip"),
  seatGrid: document.getElementById("seatGrid"),
  bookingWindowInfo: document.getElementById("bookingWindowInfo"),
  confirmBtn: document.getElementById("confirmBtn"),
  releaseBtn: document.getElementById("releaseBtn"),
  autoAssignBtn: document.getElementById("autoAssignBtn"),
  resetWeekBtn: document.getElementById("resetWeekBtn"),
  holidayBtn: document.getElementById("holidayBtn"),
  dayBlockBtn: document.getElementById("dayBlockBtn"),
  logoutBtn: document.getElementById("logoutBtn"),
  adminSection: document.getElementById("adminSection"),
  modeBadge: document.getElementById("modeBadge"),
  statusMessage: document.getElementById("statusMessage"),
  summaryUser: document.getElementById("summaryUser"),
  summaryAllowedDays: document.getElementById("summaryAllowedDays"),
  summarySquad: document.getElementById("summarySquad"),
  summaryBatch: document.getElementById("summaryBatch"),
  summaryDay: document.getElementById("summaryDay"),
  summarySeat: document.getElementById("summarySeat"),
  summaryTimer: document.getElementById("summaryTimer"),
  myBookingsList: document.getElementById("myBookingsList"),
  weekViewList: document.getElementById("weekViewList"),
  greetingLine: document.getElementById("greetingLine"),
  weekBadge: document.getElementById("weekBadge"),
  rotationBadge: document.getElementById("rotationBadge"),
};

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function fromIso(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function getCurrentWeekId() {
  return Math.floor(Date.now() / WEEK_DURATION_MS);
}

function getWeekParity(weekId) {
  return weekId % 2 === 0 ? "even" : "odd";
}

function getDayLabel(date) {
  const day = date.getDay();
  if (day === 0 || day === 6) return null;
  return DAY_ORDER[day - 1];
}

function nextWorkingDate(fromDate = new Date()) {
  const d = new Date(fromDate);
  d.setDate(d.getDate() + 1);
  while (!getDayLabel(d)) d.setDate(d.getDate() + 1);
  return d;
}

function upcomingWorkingDates(count = 10) {
  const dates = [];
  const start = new Date();
  start.setDate(start.getDate() - 1);
  while (dates.length < count) {
    const n = nextWorkingDate(start);
    dates.push(new Date(n));
    start.setDate(n.getDate());
  }
  return dates;
}

function buildEmployees() {
  const users = [];
  for (let batch = 1; batch <= 2; batch += 1) {
    for (let squad = 1; squad <= 5; squad += 1) {
      for (let member = 1; member <= 8; member += 1) {
        users.push({
          username: `b${batch}s${squad}m${member}`,
          batch: `batch${batch}`,
          squad: `B${batch}-S${squad}`,
          designatedSeat: (batch - 1) * 20 + (squad - 1) * 4 + ((member - 1) % 4) + 1,
          lastFloaterSeat: null,
        });
      }
    }
  }
  return users;
}

function createDefaultState() {
  return {
    weekId: getCurrentWeekId(),
    employees: buildEmployees(),
    currentUser: null,
    isAdmin: false,
    bookings: {},
    holds: {},
    holidays: [],
    blockedDays: [],
    blockedSeatsByDay: {},
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    return { ...createDefaultState(), ...JSON.parse(raw) };
  } catch (_err) {
    return createDefaultState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
}

function setStatus(message, isError = false) {
  el.statusMessage.textContent = message;
  el.statusMessage.style.color = isError ? "#ff9aaa" : "#c8d3fb";
}

function getEmployee(username) {
  let employee = state.data.employees.find((u) => u.username === username);
  if (!employee) {
    employee = { username, batch: "batch1", squad: "B1-S1", designatedSeat: 1, lastFloaterSeat: null };
    state.data.employees.push(employee);
  }
  return employee;
}

function getAllowedDays(employee) {
  return BATCH_VISIT[getWeekParity(state.data.weekId)][employee.batch];
}

function getBookingWindowInfo() {
  const now = new Date();
  const targetDate = nextWorkingDate(now);
  const isOpen = now.getHours() >= BOOKING_OPEN_HOUR;
  return {
    isOpen,
    targetDayKey: isoDate(targetDate),
    targetLabel: getDayLabel(targetDate),
    text: isOpen
      ? `Booking open: only for next working day (${getDayLabel(targetDate)} ${isoDate(targetDate)}).`
      : `Booking locked until 3 PM. Next slot is ${getDayLabel(targetDate)} ${isoDate(targetDate)}.`,
  };
}

function isHoliday(dayKey) {
  return state.data.holidays.includes(dayKey);
}

function isDayBlocked(dayKey) {
  return state.data.blockedDays.includes(dayKey);
}

function isSeatBlocked(dayKey, seatId) {
  return (state.data.blockedSeatsByDay[dayKey] || []).includes(seatId);
}

function getBookingKey(dayKey, seatId) {
  return `${dayKey}:${seatId}`;
}

function getMyBooking(dayKey) {
  return Object.values(state.data.bookings).find((b) => b.username === state.currentUser && b.dayKey === dayKey);
}

function clearExpiredHolds() {
  let changed = false;
  Object.entries(state.data.holds).forEach(([key, hold]) => {
    if (hold.expiresAt <= Date.now()) {
      delete state.data.holds[key];
      changed = true;
    }
  });
  if (changed) saveState();
}

function getSeatState(dayKey, seatId) {
  if (isHoliday(dayKey) || isDayBlocked(dayKey) || isSeatBlocked(dayKey, seatId)) return "holiday";
  const booking = state.data.bookings[getBookingKey(dayKey, seatId)];
  if (booking) return booking.username === state.currentUser ? "mine" : "booked";
  const hold = state.data.holds[getBookingKey(dayKey, seatId)];
  if (hold && hold.expiresAt > Date.now()) return hold.username === state.currentUser ? "selected" : "blocked";
  return seatId <= DESIGNATED_SEATS ? "designated" : "floater";
}

function selectedDateLabel() {
  return getDayLabel(fromIso(state.selectedDateKey));
}

function updateRoleUI() {
  el.modeBadge.classList.remove("hidden");
  if (state.data.isAdmin) {
    el.modeBadge.textContent = "Admin";
    el.modeBadge.classList.add("badge-accent");
    el.adminSection.classList.remove("hidden");
  } else {
    el.modeBadge.textContent = "User";
    el.modeBadge.classList.remove("badge-accent");
    el.adminSection.classList.add("hidden");
  }
}

function buildDaySelector() {
  const employee = getEmployee(state.currentUser);
  const allowed = getAllowedDays(employee);
  el.daySelector.innerHTML = "";
  DAY_ORDER.forEach((day) => {
    const btn = document.createElement("button");
    btn.className = "day-btn";
    const selected = selectedDateLabel() === day;
    if (selected) btn.classList.add("active");
    if (!allowed.includes(day)) btn.classList.add("locked");
    btn.disabled = true;
    btn.textContent = day;
    el.daySelector.appendChild(btn);
  });
}

function buildCalendarStrip() {
  const employee = getEmployee(state.currentUser);
  const allowed = getAllowedDays(employee);
  const dates = upcomingWorkingDates(10);
  if (!state.selectedDateKey) state.selectedDateKey = isoDate(dates[0]);

  el.calendarStrip.innerHTML = "";
  dates.forEach((date) => {
    const dayLabel = getDayLabel(date);
    const dayKey = isoDate(date);
    const chip = document.createElement("button");
    chip.className = "date-chip";
    if (state.selectedDateKey === dayKey) chip.classList.add("active");
    const disabled = !allowed.includes(dayLabel);
    chip.disabled = false;
    chip.innerHTML = `${dayLabel}<small>${dayKey}</small>`;
    chip.addEventListener("click", () => {
      state.selectedDateKey = dayKey;
      clearCurrentHold("", dayKey);
      render();
    });
    if (disabled) {
      chip.style.opacity = "0.45";
    }
    el.calendarStrip.appendChild(chip);
  });
}

function bookingEligibility(dayKey) {
  const date = fromIso(dayKey);
  const dayLabel = getDayLabel(date);
  const employee = getEmployee(state.currentUser);
  if (!dayLabel) return { ok: false, message: "Weekend booking is not allowed." };
  if (!getAllowedDays(employee).includes(dayLabel)) return { ok: false, message: "Your batch cannot attend this day." };
  if (isHoliday(dayKey)) return { ok: false, message: "Selected date is a holiday." };
  if (isDayBlocked(dayKey)) return { ok: false, message: "Selected date is blocked." };
  const windowInfo = getBookingWindowInfo();
  if (!windowInfo.isOpen) return { ok: false, message: "Booking opens after 3 PM." };
  if (windowInfo.targetDayKey !== dayKey) return { ok: false, message: `Only ${windowInfo.targetDayKey} is bookable now.` };
  return { ok: true };
}

function clearCurrentHold(message = "", onlyDayKey = null) {
  Object.entries(state.data.holds).forEach(([key, hold]) => {
    const match = onlyDayKey ? hold.dayKey === onlyDayKey : true;
    if (hold.username === state.currentUser && match) delete state.data.holds[key];
  });
  state.selectedSeat = null;
  state.holdExpiresAt = null;
  stopHoldTimer();
  saveState();
  if (message) setStatus(message);
}

function startHoldTimer() {
  stopHoldTimer();
  state.holdIntervalId = setInterval(() => {
    if (!state.holdExpiresAt) return;
    if (Date.now() >= state.holdExpiresAt) {
      clearCurrentHold("Hold expired.");
      render();
      return;
    }
    updateSummary();
    renderSeatGrid();
  }, 1000);
}

function stopHoldTimer() {
  if (state.holdIntervalId) clearInterval(state.holdIntervalId);
  state.holdIntervalId = null;
}

function holdSeat(dayKey, seatId) {
  clearCurrentHold();
  const key = getBookingKey(dayKey, seatId);
  state.data.holds[key] = { username: state.currentUser, dayKey, seatId, expiresAt: Date.now() + HOLD_DURATION_MS };
  state.selectedSeat = seatId;
  state.holdExpiresAt = state.data.holds[key].expiresAt;
  saveState();
  startHoldTimer();
}

function getFairFloaterSeat(dayKey) {
  const user = getEmployee(state.currentUser);
  const usage = {};
  Object.values(state.data.bookings)
    .filter((b) => b.seatId >= FLOATER_SEAT_START)
    .forEach((b) => {
      usage[b.seatId] = (usage[b.seatId] || 0) + 1;
    });
  return Array.from({ length: 10 }, (_, i) => FLOATER_SEAT_START + i)
    .filter((seatId) => getSeatState(dayKey, seatId) === "floater")
    .sort((a, b) => {
      const diff = (usage[a] || 0) - (usage[b] || 0);
      if (diff !== 0) return diff;
      if (a === user.lastFloaterSeat) return 1;
      if (b === user.lastFloaterSeat) return -1;
      return a - b;
    })[0];
}

function handleSeatClick(seatId, event) {
  const dayKey = state.selectedDateKey;
  if (event.shiftKey && state.data.isAdmin) {
    const list = state.data.blockedSeatsByDay[dayKey] || [];
    state.data.blockedSeatsByDay[dayKey] = list.includes(seatId)
      ? list.filter((id) => id !== seatId)
      : [...list, seatId];
    saveState();
    setStatus(`Seat S-${String(seatId).padStart(2, "0")} block toggled.`);
    return render();
  }

  if (seatId <= DESIGNATED_SEATS) return setStatus("Designated seats are auto assigned.", true);
  if (getSeatState(dayKey, seatId) !== "floater") return setStatus("Seat unavailable.", true);
  const check = bookingEligibility(dayKey);
  if (!check.ok) return setStatus(check.message, true);
  if (getMyBooking(dayKey)) return setStatus("One seat per user per day.", true);

  holdSeat(dayKey, seatId);
  setStatus(`Floater S-${String(seatId).padStart(2, "0")} is on hold for 30s.`);
  render();
}

function confirmBooking() {
  if (!state.selectedSeat) return setStatus("Select a floater seat first.", true);
  const dayKey = state.selectedDateKey;
  const check = bookingEligibility(dayKey);
  if (!check.ok) return setStatus(check.message, true);
  const holdKey = getBookingKey(dayKey, state.selectedSeat);
  const hold = state.data.holds[holdKey];
  if (!hold || hold.username !== state.currentUser || hold.expiresAt <= Date.now()) {
    clearCurrentHold();
    return setStatus("Hold expired/invalid.", true);
  }
  if (getMyBooking(dayKey)) return setStatus("Already booked for this day.", true);

  state.data.bookings[holdKey] = {
    username: state.currentUser,
    dayKey,
    dayLabel: selectedDateLabel(),
    seatId: state.selectedSeat,
    type: "floater",
    bookedAt: Date.now(),
  };
  getEmployee(state.currentUser).lastFloaterSeat = state.selectedSeat;
  delete state.data.holds[holdKey];
  state.selectedSeat = null;
  state.holdExpiresAt = null;
  stopHoldTimer();
  saveState();
  setStatus("Floater booking confirmed.");
  render();
}

function autoAssignDesignatedSeat() {
  const dayKey = state.selectedDateKey;
  const check = bookingEligibility(dayKey);
  if (!check.ok) return setStatus(check.message, true);
  if (getMyBooking(dayKey)) return setStatus("Already booked for this day.", true);
  const employee = getEmployee(state.currentUser);
  const seatId = employee.designatedSeat;
  if (getSeatState(dayKey, seatId) !== "designated") return setStatus("Designated seat unavailable.", true);

  state.data.bookings[getBookingKey(dayKey, seatId)] = {
    username: state.currentUser,
    dayKey,
    dayLabel: selectedDateLabel(),
    seatId,
    type: "designated",
    bookedAt: Date.now(),
  };
  saveState();
  setStatus(`Designated seat S-${String(seatId).padStart(2, "0")} assigned.`);
  render();
}

function renderSeatGrid() {
  clearExpiredHolds();
  el.seatGrid.innerHTML = "";
  for (let seatId = 1; seatId <= TOTAL_SEATS; seatId += 1) {
    const seatState = getSeatState(state.selectedDateKey, seatId);
    const button = document.createElement("button");
    button.className = `seat ${seatState === "selected" ? "floater selected" : seatState}`;
    button.textContent = `S-${String(seatId).padStart(2, "0")}`;
    button.disabled = !["floater", "selected"].includes(seatState);
    if (seatState === "selected") {
      const hold = state.data.holds[getBookingKey(state.selectedDateKey, seatId)];
      if (hold) {
        const timer = document.createElement("span");
        timer.className = "timer-pill";
        timer.textContent = `${Math.ceil((hold.expiresAt - Date.now()) / 1000)}s`;
        button.appendChild(timer);
        state.selectedSeat = seatId;
        state.holdExpiresAt = hold.expiresAt;
      }
    }
    button.addEventListener("click", (event) => handleSeatClick(seatId, event));
    el.seatGrid.appendChild(button);
  }
}

function updateWeekBadges() {
  const parity = getWeekParity(state.data.weekId);
  el.weekBadge.textContent = `Week #${state.data.weekId}`;
  el.rotationBadge.textContent = parity === "odd" ? "Batch1: Mon-Wed" : "Batch1: Thu-Fri";
}

function updateSummary() {
  const employee = getEmployee(state.currentUser);
  const windowInfo = getBookingWindowInfo();

  el.bookingWindowInfo.textContent = windowInfo.text;
  el.summaryUser.textContent = state.currentUser;
  el.summaryBatch.textContent = employee.batch.toUpperCase();
  el.summarySquad.textContent = employee.squad;
  el.summaryAllowedDays.textContent = getAllowedDays(employee).join(", ");
  el.summaryDay.textContent = `${selectedDateLabel()} (${state.selectedDateKey})`;
  el.summarySeat.textContent = state.selectedSeat ? `S-${String(state.selectedSeat).padStart(2, "0")}` : "-";
  el.summaryTimer.textContent = state.holdExpiresAt ? `${Math.ceil((state.holdExpiresAt - Date.now()) / 1000)}s` : "-";
  el.confirmBtn.disabled = !state.selectedSeat;
  el.releaseBtn.disabled = !state.selectedSeat;
  el.greetingLine.textContent = state.data.isAdmin
    ? `Admin mode active. Shift+Click any seat to block/unblock for selected date.`
    : `User mode active. Book designated or floater seats based on availability.`;

  const mine = Object.values(state.data.bookings)
    .filter((b) => b.username === state.currentUser)
    .sort((a, b) => a.dayKey.localeCompare(b.dayKey));
  el.myBookingsList.innerHTML = "";
  if (!mine.length) {
    const li = document.createElement("li");
    li.textContent = "No bookings in this week.";
    el.myBookingsList.appendChild(li);
  } else {
    mine.forEach((b) => {
      const li = document.createElement("li");
      li.textContent = `${b.dayKey}: S-${String(b.seatId).padStart(2, "0")} (${b.type})`;
      el.myBookingsList.appendChild(li);
    });
  }

  el.weekViewList.innerHTML = "";
  upcomingWorkingDates(5).forEach((date) => {
    const dayKey = isoDate(date);
    const taken = Object.values(state.data.bookings).filter((b) => b.dayKey === dayKey);
    const li = document.createElement("li");
    if (isHoliday(dayKey)) li.textContent = `${dayKey}: Holiday`;
    else if (isDayBlocked(dayKey)) li.textContent = `${dayKey}: Day blocked`;
    else li.textContent = `${dayKey}: ${taken.length} seats allocated`;
    el.weekViewList.appendChild(li);
  });
}

function releaseDay(dayKey) {
  Object.entries(state.data.bookings).forEach(([k, booking]) => {
    if (booking.dayKey === dayKey) delete state.data.bookings[k];
  });
  Object.entries(state.data.holds).forEach(([k, hold]) => {
    if (hold.dayKey === dayKey) delete state.data.holds[k];
  });
}

function toggleHoliday() {
  if (!state.data.isAdmin) return setStatus("Admin mode required.", true);
  const dayKey = state.selectedDateKey;
  if (state.data.holidays.includes(dayKey)) {
    state.data.holidays = state.data.holidays.filter((d) => d !== dayKey);
    setStatus("Holiday removed.");
  } else {
    state.data.holidays.push(dayKey);
    releaseDay(dayKey);
    setStatus("Holiday added and bookings released.");
  }
  saveState();
  render();
}

function toggleDayBlock() {
  if (!state.data.isAdmin) return setStatus("Admin mode required.", true);
  const dayKey = state.selectedDateKey;
  if (state.data.blockedDays.includes(dayKey)) {
    state.data.blockedDays = state.data.blockedDays.filter((d) => d !== dayKey);
    setStatus("Day unblocked.");
  } else {
    state.data.blockedDays.push(dayKey);
    releaseDay(dayKey);
    setStatus("Day blocked and bookings released.");
  }
  saveState();
  render();
}

function maybeAdvanceWeek() {
  const week = getCurrentWeekId();
  if (week > state.data.weekId) {
    state.data.weekId = week;
    state.data.bookings = {};
    state.data.holds = {};
    saveState();
  }
}

function loginUser(username, pin) {
  state.currentUser = username.trim().toLowerCase();
  state.data.currentUser = state.currentUser;
  state.data.isAdmin = pin === ADMIN_PIN;
  getEmployee(state.currentUser);
  state.selectedDateKey = getBookingWindowInfo().targetDayKey;
  saveState();

  el.loginPanel.classList.add("hidden");
  el.bookingPanel.classList.remove("hidden");
  el.summaryPanel.classList.remove("hidden");
  updateRoleUI();

  const suggested = getFairFloaterSeat(state.selectedDateKey);
  if (suggested) setStatus(`Suggested floater seat: S-${String(suggested).padStart(2, "0")}`);
  render();
}

function logoutUser() {
  clearCurrentHold();
  state.currentUser = null;
  state.data.currentUser = null;
  state.data.isAdmin = false;
  saveState();
  el.loginPanel.classList.remove("hidden");
  el.bookingPanel.classList.add("hidden");
  el.summaryPanel.classList.add("hidden");
}

function resetWeek() {
  if (!confirm("Reset week allocations and rotate?")) return;
  state.data.weekId = getCurrentWeekId() + 1;
  state.data.bookings = {};
  state.data.holds = {};
  state.data.blockedSeatsByDay = {};
  saveState();
  maybeAdvanceWeek();
  setStatus("Week reset complete.");
  render();
}

function bindEvents() {
  el.loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const username = el.usernameInput.value.trim();
    if (username.length < 2) return setStatus("Enter valid username.", true);
    loginUser(username, el.adminPinInput.value.trim());
  });
  document.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => loginUser(chip.dataset.user, ""));
  });
  el.confirmBtn.addEventListener("click", confirmBooking);
  el.releaseBtn.addEventListener("click", () => {
    clearCurrentHold("Hold released.");
    render();
  });
  el.autoAssignBtn.addEventListener("click", autoAssignDesignatedSeat);
  el.holidayBtn.addEventListener("click", toggleHoliday);
  el.dayBlockBtn.addEventListener("click", toggleDayBlock);
  el.resetWeekBtn.addEventListener("click", resetWeek);
  el.logoutBtn.addEventListener("click", logoutUser);
}

function render() {
  updateWeekBadges();
  buildDaySelector();
  buildCalendarStrip();
  renderSeatGrid();
  updateSummary();
}

function init() {
  state.data = loadState();
  maybeAdvanceWeek();
  bindEvents();
  if (state.data.currentUser) loginUser(state.data.currentUser, state.data.isAdmin ? ADMIN_PIN : "");
  else setStatus("Login using sample IDs like b1s1m1. Use admin PIN admin123 for admin mode.");
}

init();
