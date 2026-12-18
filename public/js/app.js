/**
 * MTECH MA Clinical Lab Scheduler — Application Controller
 * Role-scoped access:
 *  - Program Coordinator (Master PIN): All 5 campuses, 3-month all-sign-ups report, Share Links & Codes, settings
 *  - Private Instructor Link (?inst=<token>): Strictly own class(es) only (no other instructors/campuses)
 *  - Student Class Link (?class=<token>) or Class Code: Strictly own single class, same-day booking only
 */

import { api, setAccessTokens } from "./api.js";
import {
  getSuggestedDuration,
  getProcedureDuration,
  getSuggestedPracticeDuration,
  getPracticeDuration,
  normalizeDuration,
  GENERAL_PRACTICE_REASON,
  MEETING_STATION,
  VISIT_REASONS,
  PRACTICE_REASONS,
} from "./config.js";
import {
  addDays,
  getWeekDates,
  parseIsoDate,
  formatLocalClock,
  formatSlotRange,
  downloadCsvFile,
  generateClassSlots,
  canFitDurationInClass,
} from "./dateSlots.js";
import {
  renderGlobalHeader,
  renderWorkspaceStrip,
  renderLeftSidebar,
  renderMainWorkspace,
  renderBottomBar,
  renderCoordinatorReportResults,
  getSelectedCampus,
  getSelectedInstructor,
  getSelectedClass,
} from "./renderers.js";
import {
  renderIntakeDrawer,
  renderProcedureDropdownItems,
  renderProcedureTimesList,
  renderShareLinksCards,
  renderModal,
  renderPrintSheet,
} from "./modals.js";

const state = {
  today: "",
  minBookDate: "",
  maxBookDate: "",
  maxBlockDate: "",
  purgeCutoffDate: "",
  campuses: [],
  instructors: [],
  settings: {
    slotDurationMinutes: 10,
    allowedDurations: [10, 15, 20],
    stationsPerSlot: 1,
    sameDayOnly: true,
    pinConfigured: false,
  },
  procedureDurations: {},
  customProcedureDurationCount: 0,
  practiceDurations: {},
  customPracticeDurationCount: 0,
  auth: {
    role: "guest",
    isCoordinator: false,
    canManageSchedule: false,
    isInstructor: false,
    scopedInstructorId: null,
    scopedCampusId: null,
    scopedClassId: null,
    classCode: null,
    invalidToken: false,
  },
  portalEntry: {
    classCode: "",
    error: "",
    submitting: false,
  },
  coordinatorView: "schedules", // "schedules" | "all-signups"
  coordinatorReport: {
    loading: false,
    presetDays: 90,
    startDate: "",
    endDate: "",
    campusId: "",
    instructorId: "",
    classId: "",
    status: "",
    listType: "",
    studentName: "",
    q: "",
    studentNames: [],
    summary: {
      total: 0,
      uniqueStudents: 0,
      regularCount: 0,
      extrasCount: 0,
      meetingsCount: 0,
      scheduledCount: 0,
      checkedInCount: 0,
      completedCount: 0,
      noShowCount: 0,
    },
    bookings: [],
  },
  selectedCampusId: "lehi",
  selectedInstructorId: null,
  selectedClassId: null,
  selectedDate: "",
  showMonthPicker: false,
  calendarYear: 2026,
  calendarMonth: 0,
  searchQuery: "",
  campusAvailability: {},
  bookings: [],
  blockedTimes: [],
  drawer: null,
  modal: null,
  pendingCoordinatorAction: null,
  isSyncing: false,
  lastSyncClock: "",
};

const els = {
  globalHeader: document.getElementById("globalHeader"),
  workspaceStrip: document.getElementById("workspaceStrip"),
  leftSidebar: document.getElementById("leftSidebar"),
  mainWorkspace: document.getElementById("mainWorkspace"),
  bottomBar: document.getElementById("bottomBar"),
  drawerBackdrop: document.getElementById("drawerBackdrop"),
  intakeDrawer: document.getElementById("intakeDrawer"),
  modalBackdrop: document.getElementById("modalBackdrop"),
  modalContainer: document.getElementById("modalContainer"),
  toastRegion: document.getElementById("toastRegion"),
  printSheet: document.getElementById("printSheet"),
};

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  els.toastRegion.appendChild(toast);
  setTimeout(() => toast.remove(), 3600);
}

async function copyToClipboard(text, label = "Link") {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    showToast(`${label} copied to clipboard.`, "info");
  } catch {
    showToast(`Could not copy automatically — select the text and press Ctrl/Cmd+C.`, "error");
  }
}

function syncAccessTokensFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const instToken = (params.get("inst") || "").trim();
  const studentToken = (params.get("class") || "").trim();
  if (instToken) {
    setAccessTokens({ instructorToken: instToken });
  } else if (studentToken) {
    setAccessTokens({ studentToken });
  } else {
    setAccessTokens({});
  }
}

function renderAll() {
  els.globalHeader.innerHTML = renderGlobalHeader(state);
  els.workspaceStrip.innerHTML = renderWorkspaceStrip(state);
  els.leftSidebar.innerHTML = renderLeftSidebar(state);
  els.mainWorkspace.innerHTML = renderMainWorkspace(state);
  els.bottomBar.innerHTML = renderBottomBar(state);
  els.printSheet.innerHTML = renderPrintSheet(state);

  if (state.drawer) {
    els.drawerBackdrop.classList.remove("hidden");
    els.intakeDrawer.classList.remove("hidden");
    els.intakeDrawer.innerHTML = renderIntakeDrawer(state);
  } else {
    els.drawerBackdrop.classList.add("hidden");
    els.intakeDrawer.classList.add("hidden");
    els.intakeDrawer.innerHTML = "";
  }

  if (state.modal) {
    const { html, sizeClass } = renderModal(state);
    els.modalBackdrop.classList.remove("hidden");
    els.modalContainer.className = "modal-container";
    if (sizeClass) {
      for (const clsName of String(sizeClass).split(/\s+/).filter(Boolean)) {
        els.modalContainer.classList.add(clsName);
      }
    }
    els.modalContainer.innerHTML = html;
  } else {
    els.modalBackdrop.classList.add("hidden");
    els.modalContainer.className = "modal-container hidden";
    els.modalContainer.innerHTML = "";
  }
}

function renderHeaderOnly() {
  els.globalHeader.innerHTML = renderGlobalHeader(state);
}

async function loadBootstrap(preserveSelection = false) {
  state.isSyncing = true;
  renderHeaderOnly();
  try {
    const data = await api.bootstrap();
    state.today = data.today;
    state.minBookDate = data.minBookDate;
    state.maxBookDate = data.maxBookDate;
    state.maxBlockDate = data.maxBlockDate || addDays(data.today, 90);
    state.purgeCutoffDate = data.purgeCutoffDate;
    state.campuses = data.campuses || [];
    state.instructors = data.instructors || [];
    state.settings = data.settings;
    state.auth = data.auth;

    if (!preserveSelection || !state.selectedDate) {
      state.selectedDate = data.today;
      const dt = parseIsoDate(data.today);
      state.calendarYear = dt.getUTCFullYear();
      state.calendarMonth = dt.getUTCMonth();
    }

    if (!state.coordinatorReport.startDate) {
      state.coordinatorReport.startDate = data.purgeCutoffDate;
      state.coordinatorReport.endDate = data.today;
    }

    // Enforce scoped selections for Instructor & Student roles
    if (state.auth.role === "instructor") {
      const inst = state.instructors[0];
      if (inst) {
        state.selectedCampusId = inst.campusId;
        state.selectedInstructorId = inst.id;
        const validClass = inst.classes.find((c) => c.id === state.selectedClassId);
        state.selectedClassId = validClass ? validClass.id : inst.classes[0]?.id || null;
      }
      state.coordinatorView = "schedules";
    } else if (state.auth.role === "student") {
      const inst = state.instructors[0];
      if (inst) {
        state.selectedCampusId = inst.campusId;
        state.selectedInstructorId = inst.id;
        state.selectedClassId = inst.classes[0]?.id || null;
      }
      state.selectedDate = data.today;
      state.showMonthPicker = false;
      state.coordinatorView = "schedules";
    } else if (state.auth.role === "guest") {
      state.selectedInstructorId = null;
      state.selectedClassId = null;
      state.bookings = [];
      state.blockedTimes = [];
      state.campusAvailability = {};
      state.coordinatorView = "schedules";
    } else if (state.auth.role === "coordinator") {
      if (!state.campuses.some((c) => c.id === state.selectedCampusId)) {
        state.selectedCampusId = state.campuses[0]?.id || "lehi";
      }
    }

    state.lastSyncClock = formatLocalClock();
  } finally {
    state.isSyncing = false;
  }
}

async function loadCampusAvailability() {
  if (!state.auth.isCoordinator) {
    renderAll();
    return;
  }
  state.isSyncing = true;
  renderHeaderOnly();
  try {
    const data = await api.getAvailability(state.selectedCampusId, state.today);
    state.campusAvailability = data.byClass || {};
    state.lastSyncClock = formatLocalClock();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    state.isSyncing = false;
    renderAll();
  }
}

async function loadActiveSchedule() {
  const cls = getSelectedClass(state);
  if (!cls) {
    renderAll();
    return;
  }

  let startDate = state.today;
  let endDate = state.today;
  if (state.auth.role !== "student") {
    const weekDays = getWeekDates(state.selectedDate);
    const weekStart = weekDays[0].date;
    const weekEnd = weekDays[weekDays.length - 1].date;
    const monthFirst = `${state.calendarYear}-${String(state.calendarMonth + 1).padStart(2, "0")}-01`;
    const monthEnd = addDays(monthFirst, 42);
    startDate = weekStart < monthFirst ? weekStart : monthFirst;
    endDate = weekEnd > monthEnd ? weekEnd : monthEnd;
  } else {
    state.selectedDate = state.today;
  }

  state.isSyncing = true;
  renderHeaderOnly();
  try {
    const data = await api.getSchedule(cls.id, startDate, endDate);
    state.bookings = data.bookings || [];
    state.blockedTimes = data.blockedTimes || [];
    state.procedureDurations = data.procedureDurations || {};
    state.customProcedureDurationCount = Number(data.customProcedureDurationCount || 0);
    state.practiceDurations = data.practiceDurations || {};
    state.customPracticeDurationCount = Number(data.customPracticeDurationCount || 0);
    if (data.settings) state.settings = { ...state.settings, ...data.settings };
    state.lastSyncClock = formatLocalClock();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    state.isSyncing = false;
    renderAll();
  }
}

let coordReportSeq = 0;

function renderCoordinatorResultsOnly() {
  const resultsEl = document.getElementById("coordReportResults");
  if (resultsEl) {
    resultsEl.innerHTML = renderCoordinatorReportResults(state);
    els.printSheet.innerHTML = renderPrintSheet(state);
    const clearBtn = document.getElementById("coordClearStudentBtn");
    if (clearBtn) {
      clearBtn.classList.toggle("hidden", !state.coordinatorReport.studentName);
    }
    renderHeaderOnly();
  } else {
    renderAll();
  }
}

async function loadCoordinatorReport({ partial = false } = {}) {
  if (!state.auth.isCoordinator) return;
  const r = state.coordinatorReport;
  const seq = ++coordReportSeq;
  r.loading = true;
  state.isSyncing = true;
  if (partial) renderCoordinatorResultsOnly();
  else renderAll();
  try {
    const data = await api.getCoordinatorBookings({
      startDate: r.startDate || state.purgeCutoffDate,
      endDate: r.endDate || state.today,
      campusId: r.campusId,
      instructorId: r.instructorId,
      classId: r.classId,
      status: r.status,
      listType: r.listType,
      studentName: r.studentName,
      q: r.q,
    });
    if (seq !== coordReportSeq) return;
    r.startDate = data.startDate;
    r.endDate = data.endDate;
    r.studentNames = data.studentNames || [];
    r.summary = data.summary || r.summary;
    r.bookings = data.bookings || [];
    state.lastSyncClock = formatLocalClock();
  } catch (err) {
    if (seq === coordReportSeq) showToast(err.message, "error");
  } finally {
    if (seq === coordReportSeq) {
      r.loading = false;
      state.isSyncing = false;
      if (partial) renderCoordinatorResultsOnly();
      else renderAll();
    }
  }
}

async function loadInitialRoleData() {
  if (state.auth.role === "instructor" || state.auth.role === "student") {
    await loadActiveSchedule();
  } else if (state.auth.role === "coordinator") {
    if (state.coordinatorView === "all-signups") {
      await loadCoordinatorReport();
    } else if (state.selectedInstructorId) {
      await loadActiveSchedule();
    } else {
      await loadCampusAvailability();
    }
  } else {
    renderAll();
  }
}

function requireCoordinator(callback) {
  if (state.auth.isCoordinator) {
    callback();
    return;
  }
  state.pendingCoordinatorAction = callback;
  state.modal = {
    type: state.settings.pinConfigured ? "pin-login" : "pin-setup",
    error: "",
    submitting: false,
  };
  renderAll();
  setTimeout(() => document.getElementById("pinInput")?.focus(), 20);
}

function openBookingDrawer(timeSlot = "", isExtra = false, isMeeting = false) {
  const cls = getSelectedClass(state);
  if (!cls) return;
  if (state.selectedDate !== state.today) {
    showToast(`Same-day booking only — switch to today (${state.today}) to sign up.`, "info");
    return;
  }
  const slots = generateClassSlots(cls);
  let defaultSlot = isExtra ? "EXTRA" : (timeSlot || slots[0]?.timeSlot || cls.startTime);
  if (isMeeting && !timeSlot) {
    const dayMeetings = state.bookings.filter(
      (b) => b.classId === cls.id && b.date === state.today && b.isMeeting
    );
    const dayBlocks = state.blockedTimes.filter(
      (bt) => bt.classId === cls.id && bt.date === state.today
    );
    const firstOpen = slots.find((s) => {
      const blocked = dayBlocks.some((bt) => bt.isFullDay || bt.timeSlot === s.timeSlot);
      if (blocked) return false;
      const taken = dayMeetings.some((b) => {
        if (b.timeSlot === s.timeSlot) return true;
        if (Number(b.durationMinutes) === 20) {
          const idx = slots.findIndex((x) => x.timeSlot === b.timeSlot);
          return idx >= 0 && slots[idx + 1]?.timeSlot === s.timeSlot;
        }
        return false;
      });
      return !taken;
    });
    if (firstOpen) defaultSlot = firstOpen.timeSlot;
  }
  state.drawer = {
    editingId: null,
    isExtra: isMeeting ? false : Boolean(isExtra),
    isMeeting: Boolean(isMeeting),
    bookingType: "",
    date: state.today,
    timeSlot: defaultSlot,
    durationMinutes: 10,
    manualDurationChoice: false,
    studentName: "",
    visitReason: isMeeting ? "1-on-1 Check-In" : "",
    reasonQuery: isMeeting ? "1-on-1 Check-In" : "",
    reasonFiltering: false,
    reasonDropdownOpen: false,
    reasonActiveIndex: -1,
    customReason: "",
    station: isMeeting ? MEETING_STATION : isExtra ? "First Available" : "",
    notes: "",
    error: "",
    submitting: false,
  };
  renderAll();
  setTimeout(() => document.getElementById("intakeStudentName")?.focus(), 20);
}

function openRescheduleDrawer(bookingId) {
  const b = state.bookings.find((x) => x.id === bookingId);
  if (!b) return;
  state.drawer = {
    editingId: b.id,
    isExtra: Boolean(b.isExtra),
    isMeeting: Boolean(b.isMeeting),
    bookingType: b.isMeeting ? "" : b.isPractice ? "practice" : "procedure",
    date: state.today,
    timeSlot: b.isExtra ? "EXTRA" : b.timeSlot,
    durationMinutes: b.isMeeting
      ? Number(b.durationMinutes) === 20
        ? 20
        : 10
      : b.isPractice
      ? getPracticeDuration(b.visitReason, state.practiceDurations)
      : getProcedureDuration(b.visitReason, state.procedureDurations),
    manualDurationChoice: true,
    studentName: b.studentName,
    visitReason: b.visitReason,
    reasonQuery: b.visitReason,
    reasonFiltering: false,
    reasonDropdownOpen: false,
    reasonActiveIndex: -1,
    customReason: b.customReason || "",
    station: b.isMeeting ? MEETING_STATION : b.station,
    notes: b.notes || "",
    error: "",
    submitting: false,
  };
  renderAll();
}

function exportDailyRosterCsv() {
  const campus = getSelectedCampus(state);
  const inst = getSelectedInstructor(state);
  const cls = getSelectedClass(state);
  if (!campus || !inst || !cls) return;
  const dayBookings = state.bookings.filter((b) => b.date === state.selectedDate);
  const headers = [
    "Campus",
    "Instructor",
    "Class Session",
    "Date",
    "List Type",
    "Time Slot",
    "Duration (min)",
    "Student Name",
    "Lab Skill / Visit Reason",
    "Station",
    "Status",
    "No-Show / Not Completed Reason",
    "Notes",
  ];
  let extraNum = 0;
  const rows = dayBookings.map((b) => {
    const dur = normalizeDuration(b.durationMinutes);
    const listType = b.isMeeting
      ? "Instructor Meeting (1-on-1)"
      : b.isExtra
      ? `Extras #${++extraNum}${b.isPractice ? " (Practice)" : " (Procedure)"}`
      : b.isPractice
      ? "Regular Slot (Practice)"
      : "Regular Slot (Procedure)";
    const timeLabel = b.isExtra ? "Standby Queue" : formatSlotRange(b.timeSlot, dur);
    const baseReason = b.visitReason === "Other" && b.customReason ? `Other: ${b.customReason}` : b.visitReason;
    const csvReason =
      b.isPractice && !b.isMeeting && b.visitReason !== GENERAL_PRACTICE_REASON
        ? `Practice: ${baseReason}`
        : baseReason;
    return [
      campus.name,
      inst.name,
      cls.label,
      b.date,
      listType,
      timeLabel,
      String(dur),
      b.studentName,
      csvReason,
      b.station,
      b.status,
      state.auth?.canManageSchedule && b.status === "No-Show" ? b.noShowReason || "" : "",
      b.notes || "",
    ];
  });
  const filename = `MTECH-Lab-Roster-${campus.name}-${state.selectedDate}.csv`;
  downloadCsvFile(filename, headers, rows);
  showToast(`Exported ${filename}`, "info");
}

function exportCoordinatorCsv() {
  const r = state.coordinatorReport;
  const headers = [
    "Date",
    "Campus",
    "Instructor",
    "Class Session",
    "List Type",
    "Time Slot",
    "Duration (min)",
    "Student Name",
    "Lab Skill / Visit Reason",
    "Station",
    "Status",
    "No-Show / Not Completed Reason",
    "Notes",
  ];
  const rows = (r.bookings || []).map((b) => {
    const dur = normalizeDuration(b.durationMinutes);
    const baseReason = b.visitReason === "Other" && b.customReason ? `Other: ${b.customReason}` : b.visitReason;
    const csvReason =
      b.isPractice && !b.isMeeting && b.visitReason !== GENERAL_PRACTICE_REASON
        ? `Practice: ${baseReason}`
        : baseReason;
    return [
      b.date,
      b.campusName,
      b.instructorName,
      b.classLabel,
      b.isMeeting
        ? "Instructor Meeting (1-on-1)"
        : b.isExtra
        ? `Extras Queue (${b.isPractice ? "Practice" : "Procedure"})`
        : b.isPractice
        ? "Regular Slot (Practice)"
        : "Regular Slot (Procedure)",
      b.isExtra ? "Standby Queue" : formatSlotRange(b.timeSlot, dur),
      String(dur),
      b.studentName,
      csvReason,
      b.station,
      b.status,
      state.auth?.canManageSchedule && b.status === "No-Show" ? b.noShowReason || "" : "",
      b.notes || "",
    ];
  });
  const studentSlug = (r.studentName || "")
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const filename = studentSlug
    ? `MTECH-Coordinator-SignUps-${studentSlug}-${r.startDate}-to-${r.endDate}.csv`
    : `MTECH-Coordinator-SignUps-${r.startDate}-to-${r.endDate}.csv`;
  downloadCsvFile(filename, headers, rows);
  showToast(`Exported ${filename}`, "info");
}

function syncDrawerFromForm() {
  const form = document.getElementById("intakeForm");
  if (!form || !state.drawer) return;
  const fd = new FormData(form);
  state.drawer.studentName = String(fd.get("studentName") || "");
  if (!state.drawer.isMeeting) {
    const bt = String(fd.get("bookingType") || "");
    if (bt === "procedure" || bt === "practice") state.drawer.bookingType = bt;
  }
  state.drawer.date = state.today;
  state.drawer.timeSlot = String(fd.get("timeSlot") || state.drawer.timeSlot);
  const durVal = Number(fd.get("durationMinutes"));
  if (durVal === 10 || durVal === 15 || durVal === 20) state.drawer.durationMinutes = durVal;
  state.drawer.visitReason = String(fd.get("visitReason") || "");
  state.drawer.customReason = String(fd.get("customReason") || state.drawer.customReason || "");
  state.drawer.station = String(fd.get("station") || state.drawer.station || "");
  state.drawer.notes = String(fd.get("notes") || "");
  state.drawer.error = "";
}

let coordSearchTimer = null;

function updateProcedureDropdownDom() {
  if (!state.drawer || state.drawer.isMeeting) return;
  const combobox = document.getElementById("procedureCombobox");
  const dropdown = document.getElementById("procedureDropdown");
  const searchInput = document.getElementById("intakeProcedureSearch");
  if (!combobox || !dropdown || !searchInput) return;

  const isOpen = Boolean(state.drawer.reasonDropdownOpen);
  combobox.classList.toggle("open", isOpen);
  dropdown.classList.toggle("hidden", !isOpen);
  searchInput.setAttribute("aria-expanded", isOpen ? "true" : "false");
  searchInput.classList.toggle("has-selection", Boolean(state.drawer.visitReason));
  const clearBtn = document.getElementById("procedureClearBtn");
  if (clearBtn) {
    clearBtn.classList.toggle("hidden", !(state.drawer.visitReason || state.drawer.reasonQuery));
  }

  if (isOpen && state.drawer.bookingType) {
    const isPractice = state.drawer.bookingType === "practice";
    dropdown.innerHTML = renderProcedureDropdownItems(
      state.drawer.reasonFiltering ? state.drawer.reasonQuery || "" : "",
      state.drawer.visitReason || "",
      Boolean(state.drawer.reasonFiltering),
      typeof state.drawer.reasonActiveIndex === "number" ? state.drawer.reasonActiveIndex : -1,
      isPractice ? state.practiceDurations : state.procedureDurations,
      isPractice
    );
    const activeOpt = dropdown.querySelector(".procedure-option.active");
    if (activeOpt) activeOpt.scrollIntoView({ block: "nearest" });
  }
}

function updateProcedureTimesModalDom() {
  const m = state.modal;
  if (!m || m.type !== "procedure-times") return;
  const isPracticeTab = m.tab === "practice";
  const listEl = document.getElementById("procTimesList");
  if (listEl) listEl.innerHTML = renderProcedureTimesList(m);

  const procDraft = m.draft || {};
  const pracDraft = m.practiceDraft || {};
  const savedProc = state.procedureDurations || {};
  const savedPrac = state.practiceDurations || {};

  let procCustom = 0;
  let procUnsaved = 0;
  const procCounts = { 10: 0, 15: 0, 20: 0 };
  for (const proc of VISIT_REASONS) {
    const defDur = getSuggestedDuration(proc);
    const cur = normalizeDuration(procDraft[proc] ?? defDur);
    const prev = normalizeDuration(savedProc[proc] ?? defDur);
    procCounts[cur] += 1;
    if (cur !== defDur) procCustom += 1;
    if (cur !== prev) procUnsaved += 1;
  }

  let pracCustom = 0;
  let pracUnsaved = 0;
  const pracCounts = { 10: 0, 15: 0, 20: 0 };
  for (const proc of PRACTICE_REASONS) {
    const defDur = getSuggestedPracticeDuration(proc);
    const cur = normalizeDuration(pracDraft[proc] ?? defDur);
    const prev = normalizeDuration(savedPrac[proc] ?? defDur);
    pracCounts[cur] += 1;
    if (cur !== defDur) pracCustom += 1;
    if (cur !== prev) pracUnsaved += 1;
  }

  const activeCounts = isPracticeTab ? pracCounts : procCounts;
  const activeCustom = isPracticeTab ? pracCustom : procCustom;
  const activeTotal = isPracticeTab ? PRACTICE_REASONS.length : VISIT_REASONS.length;
  const totalUnsaved = procUnsaved + pracUnsaved;
  const totalCustom = procCustom + pracCustom;

  const tabsEl = document.getElementById("procTimesTabs");
  if (tabsEl) {
    tabsEl.innerHTML = `
      <button type="button" role="tab" aria-selected="${!isPracticeTab ? "true" : "false"}" class="proc-times-tab ${!isPracticeTab ? "active" : ""}" data-action="proc-times-tab" data-tab="procedure">
        🩺 Procedure Times (${VISIT_REASONS.length})${procCustom > 0 ? ` · ${procCustom} custom` : ""}
      </button>
      <button type="button" role="tab" aria-selected="${isPracticeTab ? "true" : "false"}" class="proc-times-tab practice-tab ${isPracticeTab ? "active" : ""}" data-action="proc-times-tab" data-tab="practice">
        🎯 Practice Times (${PRACTICE_REASONS.length})${pracCustom > 0 ? ` · ${pracCustom} custom` : ""}
      </button>
    `;
  }

  const searchEl = document.getElementById("procTimesSearch");
  if (searchEl) {
    searchEl.placeholder = isPracticeTab
      ? `Search General Practice + ${VISIT_REASONS.length} practice procedures...`
      : `Search ${VISIT_REASONS.length} procedures (e.g., Blood Pressure, ECG, Injection, Strep)...`;
  }

  const bulkLabelEl = document.getElementById("procTimesBulkLabel");
  if (bulkLabelEl) {
    bulkLabelEl.textContent = `Set all ${isPracticeTab ? "practice" : "procedures"}:`;
  }

  const pillsEl = document.getElementById("procTimesFilterPills");
  if (pillsEl) {
    const f = m.filter || "all";
    pillsEl.innerHTML = `
      <button type="button" class="proc-filter-pill ${f === "all" ? "active" : ""}" data-action="proc-times-filter" data-filter="all">All (${activeTotal})</button>
      <button type="button" class="proc-filter-pill ${f === "10" ? "active" : ""}" data-action="proc-times-filter" data-filter="10">10m (${activeCounts[10]})</button>
      <button type="button" class="proc-filter-pill ${f === "15" ? "active" : ""}" data-action="proc-times-filter" data-filter="15">15m (${activeCounts[15]})</button>
      <button type="button" class="proc-filter-pill ${f === "20" ? "active" : ""}" data-action="proc-times-filter" data-filter="20">20m (${activeCounts[20]})</button>
      <button type="button" class="proc-filter-pill ${f === "custom" ? "active" : ""}" data-action="proc-times-filter" data-filter="custom">Custom (${activeCustom})</button>
    `;
  }

  const statusEl = document.getElementById("procTimesStatusLabel");
  if (statusEl) {
    statusEl.style.color = totalUnsaved > 0 ? "var(--mtech-maroon)" : "var(--text-muted)";
    statusEl.textContent =
      totalUnsaved > 0
        ? `${totalUnsaved} unsaved change${totalUnsaved === 1 ? "" : "s"}`
        : `${totalCustom} customized · All saved`;
  }
}

function updateShareLinksModalDom() {
  const m = state.modal;
  if (!m || m.type !== "share-links") return;
  const listEl = document.getElementById("shareLinksList");
  if (listEl) {
    listEl.innerHTML = `
      <div class="info-banner" style="margin:0;">
        <div>
          <strong>How Links Work:</strong> Send each instructor their <strong>Private Instructor Link</strong> (no PIN needed; sees only their own classes). Share the <strong>Student Direct Link</strong> or <strong>Class Code</strong> with students for same-day sign-up.
        </div>
      </div>
      ${renderShareLinksCards(state, m)}
    `;
  }
  const pillsEl = document.getElementById("shareLinksCampusPills");
  if (pillsEl) {
    const campusFilter = m.campusFilter || "all";
    const totalInstructors = state.instructors.length;
    pillsEl.innerHTML = [
      `<button type="button" class="proc-filter-pill ${campusFilter === "all" ? "active" : ""}" data-action="share-links-campus" data-campus-id="all">All Campuses (${totalInstructors})</button>`,
      ...state.campuses.map((c) => {
        const cnt = state.instructors.filter((i) => i.campusId === c.id).length;
        return `<button type="button" class="proc-filter-pill ${campusFilter === c.id ? "active" : ""}" data-action="share-links-campus" data-campus-id="${c.id}">${c.name} (${cnt})</button>`;
      }),
    ].join("");
  }
}

function applySelectedProcedure(reason, customReason = "") {
  if (!state.drawer) return;
  syncDrawerFromForm();
  state.drawer.visitReason = reason;
  state.drawer.reasonQuery = reason;
  state.drawer.reasonFiltering = false;
  state.drawer.reasonDropdownOpen = false;
  state.drawer.reasonActiveIndex = -1;
  if (reason === "Other" && customReason) {
    state.drawer.customReason = customReason;
  } else if (reason !== "Other") {
    state.drawer.customReason = "";
  }
  if (reason) {
    state.drawer.durationMinutes = state.drawer.isMeeting
      ? getSuggestedDuration(reason)
      : state.drawer.bookingType === "practice"
      ? getPracticeDuration(reason, state.practiceDurations)
      : getProcedureDuration(reason, state.procedureDurations);
  }
  els.intakeDrawer.innerHTML = renderIntakeDrawer(state);
  if (reason === "Other") {
    setTimeout(() => document.getElementById("intakeCustomReason")?.focus(), 20);
  }
}

/* ---------------- Delegated Click Events ---------------- */

document.addEventListener("focusin", (e) => {
  if (e.target?.id === "intakeProcedureSearch" && state.drawer && !state.drawer.isMeeting) {
    if (!state.drawer.reasonDropdownOpen) {
      state.drawer.reasonDropdownOpen = true;
      state.drawer.reasonActiveIndex = -1;
      updateProcedureDropdownDom();
    }
  }
});

document.addEventListener("click", async (e) => {
  if (state.drawer?.reasonDropdownOpen && !e.target.closest("#procedureCombobox")) {
    state.drawer.reasonDropdownOpen = false;
    state.drawer.reasonActiveIndex = -1;
    updateProcedureDropdownDom();
  }
  const target = e.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;

  switch (action) {
    case "select-campus":
      if (!state.auth.isCoordinator) return;
      state.coordinatorView = "schedules";
      state.selectedCampusId = target.dataset.campusId;
      state.selectedInstructorId = null;
      state.selectedClassId = null;
      state.searchQuery = "";
      state.drawer = null;
      await loadCampusAvailability();
      break;

    case "go-providers":
      if (!state.auth.isCoordinator) return;
      state.coordinatorView = "schedules";
      state.selectedInstructorId = null;
      state.selectedClassId = null;
      state.searchQuery = "";
      state.drawer = null;
      await loadCampusAvailability();
      break;

    case "select-instructor": {
      if (!state.auth.isCoordinator) return;
      const inst = state.instructors.find((i) => i.id === target.dataset.instructorId);
      if (!inst) return;
      state.coordinatorView = "schedules";
      state.selectedInstructorId = inst.id;
      state.selectedClassId = target.dataset.classId || inst.classes[0]?.id || null;
      state.selectedDate = state.today;
      const dt = parseIsoDate(state.today);
      state.calendarYear = dt.getUTCFullYear();
      state.calendarMonth = dt.getUTCMonth();
      state.searchQuery = "";
      await loadActiveSchedule();
      break;
    }

    case "select-class": {
      if (state.auth.role === "student") return;
      state.selectedClassId = target.dataset.classId;
      state.drawer = null;
      await loadActiveSchedule();
      break;
    }

    case "leave-student-view":
      window.history.replaceState({}, "", "/");
      setAccessTokens({});
      state.portalEntry = { classCode: "", error: "", submitting: false };
      state.drawer = null;
      state.modal = null;
      await loadBootstrap(false);
      await loadInitialRoleData();
      break;

    case "open-coordinator-report":
      requireCoordinator(async () => {
        state.coordinatorView = "all-signups";
        state.drawer = null;
        await loadCoordinatorReport();
      });
      break;

    case "coord-range-preset": {
      if (!state.auth.isCoordinator) return;
      const days = Number(target.dataset.days);
      state.coordinatorReport.presetDays = days;
      state.coordinatorReport.startDate = days === 0 ? state.today : addDays(state.today, -days);
      state.coordinatorReport.endDate = state.today;
      await loadCoordinatorReport();
      break;
    }

    case "coord-reset-filters":
      if (!state.auth.isCoordinator) return;
      state.coordinatorReport.presetDays = 90;
      state.coordinatorReport.startDate = state.purgeCutoffDate;
      state.coordinatorReport.endDate = state.today;
      state.coordinatorReport.campusId = "";
      state.coordinatorReport.instructorId = "";
      state.coordinatorReport.classId = "";
      state.coordinatorReport.status = "";
      state.coordinatorReport.listType = "";
      state.coordinatorReport.studentName = "";
      state.coordinatorReport.q = "";
      await loadCoordinatorReport();
      break;

    case "coord-clear-student-name": {
      if (!state.auth.isCoordinator) return;
      state.coordinatorReport.studentName = "";
      const studentInput = document.getElementById("coordStudentName");
      if (studentInput) studentInput.value = "";
      await loadCoordinatorReport({ partial: true });
      document.getElementById("coordStudentName")?.focus();
      break;
    }

    case "coord-pick-student": {
      if (!state.auth.isCoordinator) return;
      const picked = target.dataset.studentName || "";
      state.coordinatorReport.studentName = picked;
      const studentInput = document.getElementById("coordStudentName");
      if (studentInput) studentInput.value = picked;
      await loadCoordinatorReport({ partial: true });
      break;
    }

    case "export-coordinator-csv":
      exportCoordinatorCsv();
      break;

    case "print-coordinator-report":
      els.printSheet.innerHTML = renderPrintSheet(state);
      window.print();
      break;

    case "open-share-links":
      requireCoordinator(() => {
        state.modal = { type: "share-links", busyId: "", campusFilter: "all", searchQuery: "" };
        renderAll();
      });
      break;

    case "share-links-campus": {
      if (state.modal?.type !== "share-links") break;
      state.modal.campusFilter = target.dataset.campusId || "all";
      updateShareLinksModalDom();
      break;
    }

    case "copy-all-share-links": {
      if (state.modal?.type !== "share-links") break;
      const origin = window.location.origin;
      const campusFilter = state.modal.campusFilter || "all";
      const q = String(state.modal.searchQuery || "").trim().toLowerCase();
      const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
      const campusesToCopy =
        campusFilter === "all"
          ? state.campuses
          : state.campuses.filter((c) => c.id === campusFilter);
      const lines = [];
      for (const campus of campusesToCopy) {
        const list = state.instructors.filter((inst) => {
          if (inst.campusId !== campus.id) return false;
          if (!tokens.length) return true;
          const hay = [
            campus.name,
            inst.name,
            inst.shiftLabel || "",
            ...(inst.classes || []).flatMap((c) => [c.label, c.classCode || ""]),
          ]
            .join(" ")
            .toLowerCase();
          return tokens.every((t) => hay.includes(t));
        });
        if (!list.length) continue;
        lines.push(`=== ${campus.name} Campus ===`);
        for (const inst of list) {
          lines.push(`${inst.name}`);
          lines.push(`  Instructor: ${origin}/?inst=${encodeURIComponent(inst.accessToken || "")}`);
          for (const cls of inst.classes || []) {
            lines.push(
              `  Students (${cls.label} · Code ${cls.classCode || ""}): ${origin}/?class=${encodeURIComponent(cls.studentToken || "")}`
            );
          }
        }
        lines.push("");
      }
      await copyToClipboard(lines.join("\n").trim(), "Shown Links");
      break;
    }

    case "open-instructor-share":
      if (state.auth.role === "instructor" || state.auth.isCoordinator) {
        state.modal = { type: "instructor-share" };
        renderAll();
      }
      break;

    case "copy-text":
      await copyToClipboard(target.dataset.copyValue || "", target.dataset.copyLabel || "Link");
      break;

    case "regenerate-token": {
      if (!state.auth.isCoordinator) return;
      const tokenType = target.dataset.tokenType;
      const targetId = target.dataset.targetId;
      if (!window.confirm("Regenerate this link/code? The previous link will stop working immediately.")) {
        return;
      }
      if (state.modal) {
        state.modal.busyId = targetId;
        renderAll();
      }
      try {
        await api.regenerateToken(
          tokenType === "instructor"
            ? { type: "instructor", instructorId: targetId }
            : { type: "class", classId: targetId }
        );
        await loadBootstrap(true);
        if (state.modal) state.modal.busyId = "";
        showToast(
          tokenType === "instructor"
            ? "New private instructor link generated (old link revoked)."
            : "New student link and class code generated (old link revoked)."
        );
        renderAll();
      } catch (err) {
        if (state.modal) state.modal.busyId = "";
        showToast(err.message, "error");
        renderAll();
      }
      break;
    }

    case "select-date": {
      if (state.auth.role === "student") return;
      const date = target.dataset.date;
      if (!date) return;
      state.selectedDate = date;
      const dt = parseIsoDate(date);
      state.calendarYear = dt.getUTCFullYear();
      state.calendarMonth = dt.getUTCMonth();
      await loadActiveSchedule();
      break;
    }

    case "prev-week": {
      if (state.auth.role === "student") return;
      const next = addDays(state.selectedDate, -7);
      state.selectedDate = next < state.purgeCutoffDate ? state.purgeCutoffDate : next;
      const dt = parseIsoDate(state.selectedDate);
      state.calendarYear = dt.getUTCFullYear();
      state.calendarMonth = dt.getUTCMonth();
      await loadActiveSchedule();
      break;
    }

    case "next-week": {
      if (state.auth.role === "student") return;
      const maxNav = state.maxBlockDate || state.today;
      const next = addDays(state.selectedDate, 7);
      state.selectedDate = next > maxNav ? maxNav : next;
      const dt = parseIsoDate(state.selectedDate);
      state.calendarYear = dt.getUTCFullYear();
      state.calendarMonth = dt.getUTCMonth();
      await loadActiveSchedule();
      break;
    }

    case "goto-today": {
      state.selectedDate = state.today;
      const dt = parseIsoDate(state.today);
      state.calendarYear = dt.getUTCFullYear();
      state.calendarMonth = dt.getUTCMonth();
      await loadActiveSchedule();
      break;
    }

    case "toggle-month-picker":
      if (state.auth.role === "student") return;
      state.showMonthPicker = !state.showMonthPicker;
      if (state.showMonthPicker) {
        const dt = parseIsoDate(state.selectedDate);
        state.calendarYear = dt.getUTCFullYear();
        state.calendarMonth = dt.getUTCMonth();
        await loadActiveSchedule();
      } else {
        renderAll();
      }
      break;

    case "prev-month":
      if (state.auth.role === "student") return;
      if (state.calendarMonth === 0) {
        state.calendarYear -= 1;
        state.calendarMonth = 11;
      } else {
        state.calendarMonth -= 1;
      }
      await loadActiveSchedule();
      break;

    case "next-month":
      if (state.auth.role === "student") return;
      if (state.calendarMonth === 11) {
        state.calendarYear += 1;
        state.calendarMonth = 0;
      } else {
        state.calendarMonth += 1;
      }
      await loadActiveSchedule();
      break;

    case "refresh-data":
      await loadBootstrap(true);
      await loadInitialRoleData();
      showToast("Schedule synced with MTECH D1", "info");
      break;

    case "open-booking-drawer":
      openBookingDrawer(target.dataset.timeSlot || "", false, false);
      break;

    case "open-extras-drawer":
      openBookingDrawer("", true, false);
      break;

    case "open-meeting-drawer":
      openBookingDrawer(target.dataset.timeSlot || "", false, true);
      break;

    case "scroll-to-extras":
      document.getElementById("extrasQueueSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
      break;

    case "scroll-to-meetings":
      document.getElementById("instructorMeetingsSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
      break;

    case "open-reschedule":
      openRescheduleDrawer(target.dataset.bookingId);
      break;

    case "close-drawer":
      state.drawer = null;
      renderAll();
      break;

    case "close-modal":
      state.modal = null;
      state.pendingCoordinatorAction = null;
      renderAll();
      break;

    case "prompt-cancel":
      state.modal = { type: "confirm-cancel", bookingId: target.dataset.bookingId };
      renderAll();
      break;

    case "confirm-cancel-booking":
      try {
        await api.deleteBooking(target.dataset.bookingId);
        state.modal = null;
        showToast("Lab appointment cancelled.");
        await loadActiveSchedule();
      } catch (err) {
        showToast(err.message, "error");
      }
      break;

    case "open-pin-auth":
      state.pendingCoordinatorAction = null;
      state.modal = {
        type: state.settings.pinConfigured ? "pin-login" : "pin-setup",
        error: "",
        submitting: false,
      };
      renderAll();
      setTimeout(() => document.getElementById("pinInput")?.focus(), 20);
      break;

    case "lock-instructor":
      try {
        await api.logoutPin();
        window.history.replaceState({}, "", "/");
        setAccessTokens({});
        state.modal = null;
        state.drawer = null;
        state.coordinatorView = "schedules";
        await loadBootstrap(false);
        showToast("Signed out of Program Coordinator mode.", "info");
        renderAll();
      } catch (err) {
        showToast(err.message, "error");
      }
      break;

    case "open-edit-instructors":
      requireCoordinator(() => {
        state.modal = { type: "edit-instructors", error: "", submitting: false };
        renderAll();
      });
      break;

    case "reset-instructor-names":
      requireCoordinator(async () => {
        try {
          await api.resetInstructors();
          await loadBootstrap(true);
          state.modal = null;
          showToast("All instructor names reset to defaults.");
          renderAll();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
      break;

    case "open-lab-settings":
      requireCoordinator(() => {
        state.modal = { type: "lab-settings", error: "", success: "", submitting: false };
        renderAll();
      });
      break;

    case "open-block-modal": {
      if (!state.auth.canManageSchedule) return;
      const slot = target.dataset.timeSlot || "";
      state.modal = {
        type: "block-time",
        date: state.selectedDate < state.today ? state.today : state.selectedDate,
        fullDay: !slot,
        preselectedSlot: slot,
        error: "",
        submitting: false,
      };
      renderAll();
      break;
    }

    case "unblock-time":
      if (!state.auth.canManageSchedule) return;
      try {
        await api.deleteBlock(target.dataset.blockId);
        showToast("Lab time unblocked.");
        await loadActiveSchedule();
      } catch (err) {
        showToast(err.message, "error");
      }
      break;

    case "open-roster-modal":
      state.modal = { type: "roster-preview" };
      renderAll();
      break;

    case "export-roster-csv":
      exportDailyRosterCsv();
      break;

    case "print-roster":
      els.printSheet.innerHTML = renderPrintSheet(state);
      window.print();
      break;

    case "open-noshow-reason": {
      if (!state.auth.canManageSchedule) return;
      const bookingId = target.dataset.bookingId;
      const booking =
        state.bookings.find((x) => x.id === bookingId) ||
        state.coordinatorReport.bookings.find((x) => x.id === bookingId);
      if (!booking) return;
      state.modal = {
        type: "no-show-reason",
        bookingId,
        booking,
        reason: booking.noShowReason || "",
        error: "",
        submitting: false,
      };
      renderAll();
      setTimeout(() => document.getElementById("noShowReasonInput")?.focus(), 20);
      break;
    }

    case "fill-noshow-reason": {
      const inp = document.getElementById("noShowReasonInput");
      if (inp) {
        inp.value = target.dataset.reason || "";
        if (state.modal?.type === "no-show-reason") {
          state.modal.reason = inp.value;
          state.modal.error = "";
        }
        inp.focus();
      }
      break;
    }

    case "toggle-procedure-dropdown": {
      if (!state.drawer || state.drawer.isMeeting) break;
      const nextOpen = !state.drawer.reasonDropdownOpen;
      state.drawer.reasonDropdownOpen = nextOpen;
      if (nextOpen) {
        state.drawer.reasonFiltering = false;
        state.drawer.reasonActiveIndex = -1;
      }
      updateProcedureDropdownDom();
      if (nextOpen) {
        document.getElementById("intakeProcedureSearch")?.focus();
      }
      break;
    }

    case "clear-procedure-search": {
      if (!state.drawer || state.drawer.isMeeting) break;
      syncDrawerFromForm();
      state.drawer.visitReason = "";
      state.drawer.reasonQuery = "";
      state.drawer.reasonFiltering = false;
      state.drawer.reasonDropdownOpen = true;
      state.drawer.reasonActiveIndex = -1;
      state.drawer.customReason = "";
      els.intakeDrawer.innerHTML = renderIntakeDrawer(state);
      setTimeout(() => document.getElementById("intakeProcedureSearch")?.focus(), 10);
      break;
    }

    case "select-procedure": {
      applySelectedProcedure(target.dataset.value || "");
      break;
    }

    case "select-procedure-other": {
      applySelectedProcedure("Other", target.dataset.custom || "");
      break;
    }

    case "open-procedure-times": {
      if (!state.auth.canManageSchedule) break;
      const inst = getSelectedInstructor(state);
      if (!inst) break;
      const draft = {};
      for (const proc of VISIT_REASONS) {
        draft[proc] = getProcedureDuration(proc, state.procedureDurations);
      }
      const practiceDraft = {};
      for (const proc of PRACTICE_REASONS) {
        practiceDraft[proc] = getPracticeDuration(proc, state.practiceDurations);
      }
      state.modal = {
        type: "procedure-times",
        instructorId: inst.id,
        tab: "procedure",
        draft,
        practiceDraft,
        searchQuery: "",
        filter: "all",
        error: "",
        submitting: false,
      };
      renderAll();
      setTimeout(() => document.getElementById("procTimesSearch")?.focus(), 20);
      break;
    }

    case "proc-times-tab": {
      if (state.modal?.type !== "procedure-times") break;
      state.modal.tab = target.dataset.tab === "practice" ? "practice" : "procedure";
      state.modal.filter = "all";
      updateProcedureTimesModalDom();
      break;
    }

    case "proc-times-filter": {
      if (state.modal?.type !== "procedure-times") break;
      state.modal.filter = target.dataset.filter || "all";
      updateProcedureTimesModalDom();
      break;
    }

    case "proc-times-set": {
      if (state.modal?.type !== "procedure-times") break;
      const proc = target.dataset.procedure;
      const dur = normalizeDuration(target.dataset.duration);
      const isPracticeTab = state.modal.tab === "practice";
      const validList = isPracticeTab ? PRACTICE_REASONS : VISIT_REASONS;
      const targetDraft = isPracticeTab ? state.modal.practiceDraft : state.modal.draft;
      if (proc && validList.includes(proc)) {
        targetDraft[proc] = dur;
        state.modal.error = "";
        updateProcedureTimesModalDom();
      }
      break;
    }

    case "proc-times-bulk": {
      if (state.modal?.type !== "procedure-times") break;
      const dur = normalizeDuration(target.dataset.duration);
      const isPracticeTab = state.modal.tab === "practice";
      const validList = isPracticeTab ? PRACTICE_REASONS : VISIT_REASONS;
      const targetDraft = isPracticeTab ? state.modal.practiceDraft : state.modal.draft;
      for (const proc of validList) {
        targetDraft[proc] = dur;
      }
      state.modal.error = "";
      updateProcedureTimesModalDom();
      break;
    }

    case "proc-times-reset": {
      if (state.modal?.type !== "procedure-times") break;
      const isPracticeTab = state.modal.tab === "practice";
      if (isPracticeTab) {
        for (const proc of PRACTICE_REASONS) {
          state.modal.practiceDraft[proc] = getSuggestedPracticeDuration(proc);
        }
      } else {
        for (const proc of VISIT_REASONS) {
          state.modal.draft[proc] = getSuggestedDuration(proc);
        }
      }
      state.modal.error = "";
      updateProcedureTimesModalDom();
      break;
    }

    case "save-procedure-times": {
      if (state.modal?.type !== "procedure-times") break;
      const instId = state.modal.instructorId;
      state.modal.submitting = true;
      state.modal.error = "";
      renderAll();
      try {
        const res = await api.updateInstructorProcedureDurations(instId, {
          durations: state.modal.draft,
          practiceDurations: state.modal.practiceDraft,
        });
        state.procedureDurations = res.durations || {};
        state.customProcedureDurationCount = Number(res.customCount || 0);
        state.practiceDurations = res.practiceDurations || {};
        state.customPracticeDurationCount = Number(res.practiceCustomCount || 0);
        state.modal = null;
        const totalCustom = state.customProcedureDurationCount + state.customPracticeDurationCount;
        showToast(
          `Saved procedure & practice times (${totalCustom} customized · locked for students).`
        );
        renderAll();
      } catch (err) {
        if (state.modal?.type === "procedure-times") {
          state.modal.submitting = false;
          state.modal.error = err.message;
          renderAll();
        } else {
          showToast(err.message, "error");
        }
      }
      break;
    }
  }
});

els.drawerBackdrop.addEventListener("click", () => {
  state.drawer = null;
  renderAll();
});

els.modalBackdrop.addEventListener("click", () => {
  state.modal = null;
  state.pendingCoordinatorAction = null;
  renderAll();
});

document.addEventListener("input", (e) => {
  const action = e.target.dataset.action;
  if (action === "search-bookings") {
    state.searchQuery = e.target.value;
    els.mainWorkspace.innerHTML = renderMainWorkspace(state);
  } else if (action === "coord-student-search") {
    state.coordinatorReport.studentName = e.target.value;
    const clearBtn = document.getElementById("coordClearStudentBtn");
    if (clearBtn) clearBtn.classList.toggle("hidden", !e.target.value.trim());
    clearTimeout(coordSearchTimer);
    coordSearchTimer = setTimeout(() => loadCoordinatorReport({ partial: true }), 220);
  } else if (action === "coord-search-input") {
    state.coordinatorReport.q = e.target.value;
    clearTimeout(coordSearchTimer);
    coordSearchTimer = setTimeout(() => loadCoordinatorReport({ partial: true }), 220);
  } else if (action === "procedure-search-input" && state.drawer && !state.drawer.isMeeting) {
    const val = e.target.value;
    const isPractice = state.drawer.bookingType === "practice";
    const list = isPractice ? PRACTICE_REASONS : VISIT_REASONS;
    state.drawer.reasonQuery = val;
    state.drawer.reasonFiltering = true;
    state.drawer.reasonDropdownOpen = true;
    state.drawer.reasonActiveIndex = val.trim() ? 0 : -1;
    const exact = list.find((p) => p.toLowerCase() === val.trim().toLowerCase());
    state.drawer.visitReason = exact || "";
    const hidden = document.getElementById("intakeVisitReason");
    if (hidden) hidden.value = state.drawer.visitReason;
    updateProcedureDropdownDom();
  } else if (action === "proc-times-search" && state.modal?.type === "procedure-times") {
    state.modal.searchQuery = e.target.value;
    updateProcedureTimesModalDom();
  } else if (action === "share-links-search" && state.modal?.type === "share-links") {
    state.modal.searchQuery = e.target.value;
    updateShareLinksModalDom();
  }
});

document.addEventListener("change", async (e) => {
  const target = e.target;
  const action = target.dataset.action;

  if (action === "jump-date" && target.value && state.auth.role !== "student") {
    state.selectedDate = target.value;
    const dt = parseIsoDate(target.value);
    state.calendarYear = dt.getUTCFullYear();
    state.calendarMonth = dt.getUTCMonth();
    await loadActiveSchedule();
    return;
  }

  if (action === "change-status") {
    const bookingId = target.dataset.bookingId;
    const newStatus = target.value;
    const booking =
      state.bookings.find((x) => x.id === bookingId) ||
      state.coordinatorReport.bookings.find((x) => x.id === bookingId);

    if (newStatus === "No-Show") {
      // Revert select display until instructor types and saves the reason
      if (booking) target.value = booking.status;
      state.modal = {
        type: "no-show-reason",
        bookingId,
        booking,
        reason: booking?.noShowReason || "",
        error: "",
        submitting: false,
      };
      renderAll();
      setTimeout(() => document.getElementById("noShowReasonInput")?.focus(), 20);
      return;
    }

    try {
      await api.updateBookingStatus(bookingId, newStatus, "");
      const b = state.bookings.find((x) => x.id === bookingId);
      if (b) {
        b.status = newStatus;
        b.noShowReason = "";
      }
      const cb = state.coordinatorReport.bookings.find((x) => x.id === bookingId);
      if (cb) {
        cb.status = newStatus;
        cb.noShowReason = "";
        const list = state.coordinatorReport.bookings;
        state.coordinatorReport.summary.scheduledCount = list.filter((x) => x.status === "Scheduled").length;
        state.coordinatorReport.summary.checkedInCount = list.filter((x) => x.status === "Checked In").length;
        state.coordinatorReport.summary.completedCount = list.filter((x) => x.status === "Completed").length;
        state.coordinatorReport.summary.noShowCount = list.filter((x) => x.status === "No-Show").length;
      }
      showToast(`Status updated to "${newStatus}".`);
      renderAll();
    } catch (err) {
      showToast(err.message, "error");
      if (state.coordinatorView === "all-signups") await loadCoordinatorReport();
      else await loadActiveSchedule();
    }
    return;
  }

  if (action === "coord-filter-change" && state.auth.isCoordinator) {
    const field = target.dataset.filterField;
    const val = target.value;
    const r = state.coordinatorReport;
    r[field] = val;
    if (field === "campusId") {
      r.instructorId = "";
      r.classId = "";
    } else if (field === "instructorId") {
      r.classId = "";
    } else if (field === "startDate" || field === "endDate") {
      r.presetDays = -1;
    }
    await loadCoordinatorReport();
    return;
  }

  if (action === "drawer-booking-type-change" && state.drawer && !state.drawer.isMeeting) {
    syncDrawerFromForm();
    const nextType = target.value === "practice" ? "practice" : "procedure";
    state.drawer.bookingType = nextType;
    state.drawer.error = "";
    if (nextType === "procedure" && state.drawer.visitReason === GENERAL_PRACTICE_REASON) {
      state.drawer.visitReason = "";
      state.drawer.reasonQuery = "";
      state.drawer.customReason = "";
    }
    if (state.drawer.visitReason) {
      state.drawer.durationMinutes =
        nextType === "practice"
          ? getPracticeDuration(state.drawer.visitReason, state.practiceDurations)
          : getProcedureDuration(state.drawer.visitReason, state.procedureDurations);
      state.drawer.reasonDropdownOpen = false;
    } else {
      state.drawer.reasonDropdownOpen = true;
      state.drawer.reasonFiltering = false;
      state.drawer.reasonActiveIndex = -1;
    }
    els.intakeDrawer.innerHTML = renderIntakeDrawer(state);
    if (!state.drawer.visitReason) {
      setTimeout(() => document.getElementById("intakeProcedureSearch")?.focus(), 15);
    }
    return;
  }

  if (action === "drawer-duration-change" && state.drawer) {
    syncDrawerFromForm();
    state.drawer.manualDurationChoice = true;
    els.intakeDrawer.innerHTML = renderIntakeDrawer(state);
    return;
  }

  if (action === "drawer-reason-change" && state.drawer) {
    syncDrawerFromForm();
    if (!state.drawer.manualDurationChoice && state.drawer.visitReason) {
      const cls = getSelectedClass(state);
      const suggested = getSuggestedDuration(state.drawer.visitReason);
      if (state.drawer.isExtra || (cls && canFitDurationInClass(cls, state.drawer.timeSlot, suggested))) {
        state.drawer.durationMinutes = suggested;
      }
    }
    els.intakeDrawer.innerHTML = renderIntakeDrawer(state);
    return;
  }

  if (action === "drawer-field-change" && state.drawer) {
    syncDrawerFromForm();
    els.intakeDrawer.innerHTML = renderIntakeDrawer(state);
    return;
  }

  if (action === "toggle-block-scope" && state.modal?.type === "block-time") {
    const dateInput = document.getElementById("blockDate");
    if (dateInput?.value) state.modal.date = dateInput.value;
    state.modal.fullDay = target.value === "full";
    renderAll();
  }
});

document.addEventListener("submit", async (e) => {
  const form = e.target;
  const action = form.dataset.action;
  if (!action) return;
  e.preventDefault();
  const fd = new FormData(form);

  if (action === "submit-class-code") {
    const code = String(fd.get("classCode") || "").trim();
    state.portalEntry = { classCode: code, error: "", submitting: true };
    renderAll();
    try {
      const res = await api.lookupClassCode(code);
      window.history.replaceState({}, "", `/?class=${encodeURIComponent(res.studentToken)}`);
      setAccessTokens({ studentToken: res.studentToken });
      state.portalEntry = { classCode: "", error: "", submitting: false };
      await loadBootstrap(false);
      await loadActiveSchedule();
      showToast(`Opened ${res.instructorName} (${res.classLabel})`, "info");
    } catch (err) {
      state.portalEntry = { classCode: code, error: err.message, submitting: false };
      renderAll();
    }
    return;
  }

  if (action === "submit-booking" && state.drawer) {
    const cls = getSelectedClass(state);
    if (!cls) return;
    const isMeeting = Boolean(state.drawer.isMeeting);
    const isExtra = isMeeting ? false : Boolean(state.drawer.isExtra);
    const bookingType = isMeeting ? "" : String(fd.get("bookingType") || state.drawer.bookingType || "").trim();
    if (!isMeeting && bookingType !== "procedure" && bookingType !== "practice") {
      syncDrawerFromForm();
      state.drawer.error = "Please select whether this sign-up is for a Procedure or Practice.";
      els.intakeDrawer.innerHTML = renderIntakeDrawer(state);
      return;
    }
    const isPractice = !isMeeting && bookingType === "practice";
    const validList = isPractice ? PRACTICE_REASONS : VISIT_REASONS;
    let resolvedReason = String(fd.get("visitReason") || "").trim();
    let resolvedCustom = String(fd.get("customReason") || "").trim();
    if (!isMeeting && !resolvedReason && state.drawer.reasonQuery) {
      const exact = validList.find(
        (p) => p.toLowerCase() === state.drawer.reasonQuery.trim().toLowerCase()
      );
      if (exact) resolvedReason = exact;
    }
    if (!isMeeting && !resolvedReason) {
      syncDrawerFromForm();
      state.drawer.error = isPractice
        ? "Please select General Practice or a procedure to practice from the list."
        : "Please search and select a lab skill / procedure from the list.";
      state.drawer.reasonDropdownOpen = true;
      els.intakeDrawer.innerHTML = renderIntakeDrawer(state);
      setTimeout(() => document.getElementById("intakeProcedureSearch")?.focus(), 20);
      return;
    }
    const payload = {
      classId: cls.id,
      date: state.today,
      isExtra,
      isMeeting,
      isPractice,
      timeSlot: isExtra ? "EXTRA" : String(fd.get("timeSlot") || "").trim(),
      durationMinutes: isMeeting
        ? Number(fd.get("durationMinutes")) === 20
          ? 20
          : 10
        : isPractice
        ? getPracticeDuration(resolvedReason, state.practiceDurations)
        : getProcedureDuration(resolvedReason, state.procedureDurations),
      studentName: String(fd.get("studentName") || "").trim(),
      visitReason: resolvedReason,
      customReason: resolvedCustom,
      station: isMeeting
        ? MEETING_STATION
        : String(fd.get("station") || (isExtra ? "First Available" : "")).trim(),
      notes: String(fd.get("notes") || "").trim(),
    };
    state.drawer = { ...state.drawer, ...payload, submitting: true, error: "" };
    els.intakeDrawer.innerHTML = renderIntakeDrawer(state);
    try {
      if (state.drawer.editingId) {
        await api.updateBooking(state.drawer.editingId, payload);
        showToast(
          isMeeting
            ? `Updated instructor meeting for ${payload.studentName} (${payload.durationMinutes} min).`
            : `Updated ${payload.studentName} (${payload.durationMinutes} min).`
        );
      } else {
        await api.createBooking(payload);
        showToast(
          isMeeting
            ? `Scheduled 1-on-1 instructor meeting for ${payload.studentName} (${payload.durationMinutes} min).`
            : isExtra
            ? `Added ${payload.studentName} to Extras Sign-Up Queue (${payload.durationMinutes} min).`
            : `Booked ${payload.studentName} in ${payload.station} (${payload.durationMinutes} min).`
        );
      }
      state.selectedDate = state.today;
      state.drawer = null;
      await loadActiveSchedule();
    } catch (err) {
      if (state.drawer) {
        state.drawer.submitting = false;
        state.drawer.error = err.message;
        els.intakeDrawer.innerHTML = renderIntakeDrawer(state);
      } else {
        showToast(err.message, "error");
      }
    }
    return;
  }

  if (action === "submit-pin-setup" && state.modal) {
    const pin = String(fd.get("pin") || "").trim();
    const confirmPin = String(fd.get("confirmPin") || "").trim();
    if (pin !== confirmPin) {
      state.modal.error = "PIN entries do not match. Please try again.";
      renderAll();
      return;
    }
    state.modal.submitting = true;
    state.modal.error = "";
    renderAll();
    try {
      await api.setupPin(pin);
      window.history.replaceState({}, "", "/");
      setAccessTokens({});
      const nextAction = state.pendingCoordinatorAction;
      state.pendingCoordinatorAction = null;
      state.modal = null;
      await loadBootstrap(false);
      showToast("Program Coordinator PIN configured and unlocked.");
      if (nextAction) nextAction();
      else await loadCampusAvailability();
    } catch (err) {
      state.modal.submitting = false;
      state.modal.error = err.message;
      renderAll();
    }
    return;
  }

  if (action === "submit-pin-login" && state.modal) {
    const pin = String(fd.get("pin") || "").trim();
    state.modal.submitting = true;
    state.modal.error = "";
    renderAll();
    try {
      await api.loginPin(pin);
      window.history.replaceState({}, "", "/");
      setAccessTokens({});
      const nextAction = state.pendingCoordinatorAction;
      state.pendingCoordinatorAction = null;
      state.modal = null;
      await loadBootstrap(false);
      showToast("Program Coordinator mode unlocked.");
      if (nextAction) nextAction();
      else await loadCampusAvailability();
    } catch (err) {
      state.modal.submitting = false;
      state.modal.error = err.message;
      renderAll();
      setTimeout(() => document.getElementById("pinInput")?.focus(), 20);
    }
    return;
  }

  if (action === "submit-edit-instructors" && state.modal) {
    const updates = Array.from(form.querySelectorAll("input[data-instructor-id]")).map((inp) => ({
      id: inp.dataset.instructorId,
      name: inp.value.trim(),
    }));
    state.modal.submitting = true;
    state.modal.error = "";
    renderAll();
    try {
      await api.saveInstructors(updates);
      await loadBootstrap(true);
      state.modal = null;
      showToast("Instructor names saved (all existing bookings preserved).");
      renderAll();
    } catch (err) {
      state.modal.submitting = false;
      state.modal.error = err.message;
      renderAll();
    }
    return;
  }

  if (action === "submit-lab-settings" && state.modal) {
    const stationsPerSlot = Number(fd.get("stationsPerSlot"));
    state.modal.submitting = true;
    state.modal.error = "";
    state.modal.success = "";
    renderAll();
    try {
      await api.updateSettings({ stationsPerSlot });
      state.settings.stationsPerSlot = stationsPerSlot;
      state.modal.submitting = false;
      state.modal.success = `Updated to ${stationsPerSlot} concurrent station(s) per slot (10-min / 20-min booking).`;
      showToast("Lab station settings updated.");
      await loadInitialRoleData();
    } catch (err) {
      state.modal.submitting = false;
      state.modal.error = err.message;
      renderAll();
    }
    return;
  }

  if (action === "submit-change-pin" && state.modal) {
    const currentPin = String(fd.get("currentPin") || "").trim();
    const newPin = String(fd.get("newPin") || "").trim();
    const confirmNewPin = String(fd.get("confirmNewPin") || "").trim();
    if (newPin !== confirmNewPin) {
      state.modal.error = "New PIN and confirmation do not match.";
      state.modal.success = "";
      renderAll();
      return;
    }
    state.modal.submitting = true;
    state.modal.error = "";
    state.modal.success = "";
    renderAll();
    try {
      await api.changePin(currentPin, newPin);
      state.modal.submitting = false;
      state.modal.success = "Program Coordinator PIN updated successfully.";
      showToast("Program Coordinator PIN updated.");
      renderAll();
    } catch (err) {
      state.modal.submitting = false;
      state.modal.error = err.message;
      renderAll();
    }
    return;
  }

  if (action === "submit-clear-schedule" && state.modal) {
    if (!state.auth.isCoordinator) return;
    const confirmText = String(fd.get("confirmText") || "").trim().toUpperCase();
    if (confirmText !== "CLEAR") {
      state.modal.error = 'Please type "CLEAR" in the confirmation box to clear the schedule and sign-ups.';
      state.modal.success = "";
      renderAll();
      return;
    }
    state.modal.submitting = true;
    state.modal.error = "";
    state.modal.success = "";
    renderAll();
    try {
      const res = await api.clearSchedule("CLEAR");
      state.bookings = [];
      state.blockedTimes = [];
      state.coordinatorReport.bookings = [];
      state.coordinatorReport.studentNames = [];
      state.modal.submitting = false;
      const bCount = Number(res.deletedBookings || 0);
      const blkCount = Number(res.deletedBlocks || 0);
      const msg = `Cleared ${bCount} sign-up${bCount === 1 ? "" : "s"} and ${blkCount} blocked time${blkCount === 1 ? "" : "s"} across all campuses.`;
      state.modal.success = msg;
      showToast(msg);
      await loadInitialRoleData();
      renderAll();
    } catch (err) {
      state.modal.submitting = false;
      state.modal.error = err.message;
      renderAll();
    }
    return;
  }

  if (action === "submit-no-show-reason" && state.modal) {
    const bookingId = String(fd.get("bookingId") || state.modal.bookingId || "").trim();
    const reason = String(fd.get("noShowReason") || "").trim();
    if (!reason) {
      state.modal.reason = "";
      state.modal.error = "Please enter the reason why the procedure was not completed.";
      renderAll();
      setTimeout(() => document.getElementById("noShowReasonInput")?.focus(), 20);
      return;
    }
    state.modal.reason = reason;
    state.modal.submitting = true;
    state.modal.error = "";
    renderAll();
    try {
      const res = await api.updateBookingStatus(bookingId, "No-Show", reason);
      const savedReason = res.noShowReason || reason;
      const b = state.bookings.find((x) => x.id === bookingId);
      if (b) {
        b.status = "No-Show";
        b.noShowReason = savedReason;
      }
      const cb = state.coordinatorReport.bookings.find((x) => x.id === bookingId);
      if (cb) {
        cb.status = "No-Show";
        cb.noShowReason = savedReason;
        const list = state.coordinatorReport.bookings;
        state.coordinatorReport.summary.scheduledCount = list.filter((x) => x.status === "Scheduled").length;
        state.coordinatorReport.summary.checkedInCount = list.filter((x) => x.status === "Checked In").length;
        state.coordinatorReport.summary.completedCount = list.filter((x) => x.status === "Completed").length;
        state.coordinatorReport.summary.noShowCount = list.filter((x) => x.status === "No-Show").length;
      }
      state.modal = null;
      showToast('Marked as "No-Show" with reason recorded.');
      renderAll();
    } catch (err) {
      if (state.modal) {
        state.modal.submitting = false;
        state.modal.error = err.message;
        renderAll();
      } else {
        showToast(err.message, "error");
      }
    }
    return;
  }

  if (action === "submit-block-time" && state.modal) {
    const cls = getSelectedClass(state);
    if (!cls) return;
    const date = String(fd.get("date") || "").trim();
    const reason = String(fd.get("reason") || "").trim();
    const notes = String(fd.get("notes") || "").trim();
    const fullDay = fd.get("blockScope") === "full";
    const timeSlots = fd.getAll("timeSlots").map(String);
    state.modal.submitting = true;
    state.modal.error = "";
    renderAll();
    try {
      const res = await api.createBlocks({ classId: cls.id, date, fullDay, timeSlots, reason, notes });
      state.modal.submitting = false;
      state.selectedDate = date;
      const dt = parseIsoDate(date);
      state.calendarYear = dt.getUTCFullYear();
      state.calendarMonth = dt.getUTCMonth();
      const extraMsg =
        res.affectedBookings > 0
          ? ` (${res.affectedBookings} existing booking${res.affectedBookings === 1 ? "" : "s"} overlap this block)`
          : "";
      showToast(`Lab time blocked: ${reason}${extraMsg}`);
      await loadActiveSchedule();
    } catch (err) {
      state.modal.submitting = false;
      state.modal.error = err.message;
      renderAll();
    }
  }
});

document.addEventListener("keydown", (e) => {
  if (e.target?.id === "intakeProcedureSearch" && state.drawer && !state.drawer.isMeeting) {
    const dropdown = document.getElementById("procedureDropdown");
    const options = dropdown ? Array.from(dropdown.querySelectorAll(".procedure-option")) : [];
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!state.drawer.reasonDropdownOpen) {
        state.drawer.reasonDropdownOpen = true;
        state.drawer.reasonActiveIndex = 0;
        updateProcedureDropdownDom();
      } else if (options.length > 0) {
        state.drawer.reasonActiveIndex =
          state.drawer.reasonActiveIndex < options.length - 1 ? state.drawer.reasonActiveIndex + 1 : 0;
        updateProcedureDropdownDom();
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (state.drawer.reasonDropdownOpen && options.length > 0) {
        state.drawer.reasonActiveIndex =
          state.drawer.reasonActiveIndex > 0 ? state.drawer.reasonActiveIndex - 1 : options.length - 1;
        updateProcedureDropdownDom();
      }
      return;
    }
    if (e.key === "Enter" && state.drawer.reasonDropdownOpen && options.length > 0) {
      e.preventDefault();
      const idx = state.drawer.reasonActiveIndex >= 0 ? state.drawer.reasonActiveIndex : 0;
      const chosen = options[idx];
      if (chosen) {
        if (chosen.dataset.action === "select-procedure-other") {
          applySelectedProcedure("Other", chosen.dataset.custom || "");
        } else {
          applySelectedProcedure(chosen.dataset.value || "");
        }
      }
      return;
    }
    if (e.key === "Escape" && state.drawer.reasonDropdownOpen) {
      e.preventDefault();
      state.drawer.reasonDropdownOpen = false;
      state.drawer.reasonActiveIndex = -1;
      updateProcedureDropdownDom();
      return;
    }
  }

  if (e.key === "Escape") {
    if (state.modal) {
      state.modal = null;
      state.pendingCoordinatorAction = null;
      renderAll();
    } else if (state.drawer) {
      state.drawer = null;
      renderAll();
    }
  }
  if ((e.ctrlKey || e.metaKey) && e.code === "Space") {
    const searchEl = document.getElementById("sidebarSearchInput");
    if (searchEl) {
      e.preventDefault();
      searchEl.focus();
    }
  }
});

async function init() {
  try {
    syncAccessTokensFromUrl();
    await loadBootstrap(false);
    await loadInitialRoleData();
  } catch (err) {
    els.mainWorkspace.innerHTML = `
      <div class="info-banner danger">
        <div><strong>Connection Error:</strong> Could not load MTECH Clinical Lab Scheduler (${err.message}).</div>
      </div>
    `;
  }
}

init();
