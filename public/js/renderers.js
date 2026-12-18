/**
 * Pure HTML renderers matching the MTECHCare EHR visual design system
 * Supports same-day-only student booking & 10-minute / 20-minute procedure slots.
 */

import {
  GENERAL_PRACTICE_REASON,
  STATIONS,
  STATUSES,
  getInitials,
  getReasonBadgeClass,
  getStatusMeta,
  normalizeDuration,
} from "./config.js";
import {
  escapeHtml,
  getWeekDates,
  formatLongDate,
  formatWeekRangeLabel,
  buildMonthGrid,
  generateClassSlots,
  buildScheduleRows,
  formatSlotRange,
  formatTime12h,
  getCoveredTicks,
} from "./dateSlots.js";

/* ---------------- Helper Lookups ---------------- */

export function getSelectedCampus(state) {
  return state.campuses.find((c) => c.id === state.selectedCampusId) || state.campuses[0];
}

export function getCampusInstructors(state, campusId = state.selectedCampusId) {
  return state.instructors.filter((i) => i.campusId === campusId);
}

export function getSelectedInstructor(state) {
  if (!state.selectedInstructorId) return null;
  return state.instructors.find((i) => i.id === state.selectedInstructorId) || null;
}

export function getSelectedClass(state) {
  const inst = getSelectedInstructor(state);
  if (!inst) return null;
  return inst.classes.find((c) => c.id === state.selectedClassId) || inst.classes[0] || null;
}

function getDayBookings(state, date = state.selectedDate) {
  const query = state.searchQuery.trim().toLowerCase();
  const canViewNoShowReason = Boolean(state.auth?.canManageSchedule);
  return state.bookings.filter((b) => {
    if (b.date !== date) return false;
    if (!query) return true;
    return (
      b.studentName.toLowerCase().includes(query) ||
      b.visitReason.toLowerCase().includes(query) ||
      (b.customReason || "").toLowerCase().includes(query) ||
      b.station.toLowerCase().includes(query) ||
      (b.isPractice && "practice".includes(query)) ||
      (canViewNoShowReason && (b.noShowReason || "").toLowerCase().includes(query)) ||
      (b.notes || "").toLowerCase().includes(query)
    );
  });
}

function getAllDayBookingsUnfiltered(state, date = state.selectedDate) {
  return state.bookings.filter((b) => b.date === date);
}

function getDayBlocks(state, date = state.selectedDate) {
  return state.blockedTimes.filter((bt) => bt.date === date);
}

/* ---------------- 1. Global Header Bar ---------------- */

export function renderGlobalHeader(state) {
  const role = state.auth?.role || "guest";
  const campus = getSelectedCampus(state);
  const syncClass = state.isSyncing ? "syncing" : "";
  const syncLabel = state.isSyncing ? "Syncing D1..." : "Live · D1 Cloud Sync";

  let leftNavHtml = "";
  let brandPillHtml = "";
  let roleControlHtml = "";

  if (role === "coordinator") {
    const campusButtons = state.campuses
      .map((c) => {
        const active = state.coordinatorView === "schedules" && c.id === state.selectedCampusId ? "active" : "";
        return `
          <button type="button" class="campus-btn ${active}" data-action="select-campus" data-campus-id="${escapeHtml(c.id)}">
            <span>${escapeHtml(c.name)}</span>
            <span class="campus-count">${c.instructorCount}</span>
          </button>
        `;
      })
      .join("");
    brandPillHtml = `
      <button type="button" class="mtech-pill" data-action="go-providers" title="MTECH MA Clinical Lab Scheduler">
        <span>MTECH</span>
        <span class="mtech-pill-dot"></span>
      </button>
    `;
    leftNavHtml = `<nav class="campus-nav" aria-label="Campus Selector">${campusButtons}</nav>`;
    roleControlHtml = `
      <button type="button" class="role-toggle-btn instructor-active" data-action="lock-instructor" title="Sign out of Program Coordinator mode">
        <span>🔓 Program Coordinator</span>
        <span style="opacity:.85;font-weight:600;">· Sign Out</span>
      </button>
    `;
  } else if (role === "instructor") {
    const inst = getSelectedInstructor(state);
    brandPillHtml = `
      <div class="mtech-pill" title="MTECH MA Clinical Lab Scheduler">
        <span>MTECH</span>
        <span class="mtech-pill-dot"></span>
      </div>
    `;
    leftNavHtml = `
      <span class="role-scope-badge">
        <span>🩺 Private Instructor Schedule</span>
        <span style="opacity:.8;">· ${escapeHtml(campus?.name || "")} Campus · ${escapeHtml(inst?.name || "")}</span>
      </span>
    `;
    roleControlHtml = "";
  } else if (role === "student") {
    const cls = getSelectedClass(state);
    brandPillHtml = `
      <div class="mtech-pill" title="MTECH MA Clinical Lab Scheduler">
        <span>MTECH</span>
        <span class="mtech-pill-dot"></span>
      </div>
    `;
    leftNavHtml = `
      <span class="role-scope-badge">
        <span>📋 Student Lab Sign-Up</span>
        <span style="opacity:.8;">· ${escapeHtml(campus?.name || "")} · ${escapeHtml(cls?.label || "")}</span>
      </span>
    `;
    roleControlHtml = "";
  } else {
    brandPillHtml = `
      <div class="mtech-pill" title="MTECH MA Clinical Lab Scheduler">
        <span>MTECH</span>
        <span class="mtech-pill-dot"></span>
      </div>
    `;
    leftNavHtml = `<span class="role-scope-badge">Medical Assisting Clinical Lab Portal</span>`;
    roleControlHtml = `
      <button type="button" class="role-toggle-btn" data-action="open-pin-auth" title="Sign in as Program Coordinator">
        <span>🔒 ${state.settings.pinConfigured ? "Coordinator Login" : "Set Coordinator PIN"}</span>
      </button>
    `;
  }

  return `
    <div class="header-left">
      ${brandPillHtml}
      ${leftNavHtml}
    </div>
    <div class="header-right">
      <span class="sync-pill" title="Shared Cloudflare D1 database">
        <span class="sync-dot ${syncClass}"></span>
        <span>${syncLabel}</span>
      </span>
      ${roleControlHtml}
      <div class="brand-cap" title="MTECHCare Clinical Lab Portal">MTECHCare</div>
    </div>
  `;
}

/* ---------------- 2. Secondary Workspace Strip ---------------- */

export function renderWorkspaceStrip(state) {
  const role = state.auth?.role || "guest";
  const campus = getSelectedCampus(state);
  const inst = getSelectedInstructor(state);
  const cls = getSelectedClass(state);

  if (role === "guest") {
    return `
      <div class="strip-left">
        <div class="workspace-tab">
          <span>MTECH MA Clinical Lab Portal</span>
          <span class="tab-mini-badge blue">ROLE-SCOPED ACCESS</span>
        </div>
      </div>
      <div class="strip-right">
        <div class="counter-pill">
          <span>Today</span>
          <span class="counter-badge blue tabular">${escapeHtml(state.today || "—")}</span>
        </div>
      </div>
    `;
  }

  if (role === "coordinator") {
    const inReport = state.coordinatorView === "all-signups";
    let tabTitle = inReport
      ? "Program Coordinator · 3-Month All Sign-Ups"
      : `${campus?.name || "Lehi"} Campus · Providers`;
    let tabBadge = inReport
      ? `<span class="tab-mini-badge">90-DAY ARCHIVE</span>`
      : `<span class="tab-mini-badge blue">${campus?.classCount || 0} CLASSES</span>`;

    if (!inReport && inst && cls) {
      tabTitle = `${inst.name}`;
      tabBadge =
        inst.classes.length > 1
          ? `<span class="tab-mini-badge">2 CLASSES</span>`
          : `<span class="tab-mini-badge blue">${escapeHtml(cls.label)}</span>`;
    }

    let bookedCount = 0;
    let checkedInCount = 0;
    let completedCount = 0;

    if (inReport) {
      bookedCount = state.coordinatorReport.summary?.total || 0;
      checkedInCount = state.coordinatorReport.summary?.checkedInCount || 0;
      completedCount = state.coordinatorReport.summary?.completedCount || 0;
    } else if (inst && cls) {
      const dayAll = getAllDayBookingsUnfiltered(state, state.selectedDate);
      bookedCount = dayAll.length;
      checkedInCount = dayAll.filter((b) => b.status === "Checked In").length;
      completedCount = dayAll.filter((b) => b.status === "Completed").length;
    } else {
      for (const entry of Object.values(state.campusAvailability || {})) {
        bookedCount += (entry.bookedCount || 0) + (entry.extraCount || 0);
        checkedInCount += entry.checkedInCount || 0;
        completedCount += entry.completedCount || 0;
      }
    }

    return `
      <div class="strip-left">
        <button type="button" class="strip-icon-btn" data-action="go-providers" title="Campus Schedules">
          🏠
        </button>
        <div class="workspace-tab">
          <span>${escapeHtml(tabTitle)}</span>
          ${tabBadge}
        </div>
        ${
          !inReport && inst
            ? `<button type="button" class="strip-action-btn" data-action="go-providers">← All ${escapeHtml(campus.name)} Instructors</button>`
            : ""
        }
        <button type="button" class="strip-action-btn ${inReport ? "active-view" : ""}" data-action="open-coordinator-report">
          📊 3-Month All Sign-Ups
        </button>
        <button type="button" class="strip-action-btn" data-action="open-share-links">
          🔗 Share Links &amp; Codes
        </button>
        <button type="button" class="strip-action-btn" data-action="open-edit-instructors">
          Edit Instructors
        </button>
        <button type="button" class="strip-action-btn" data-action="open-lab-settings">
          Lab Settings
        </button>
        <button type="button" class="strip-action-btn" data-action="refresh-data" title="Refresh live data from D1">
          ↻ Refresh
        </button>
      </div>
      <div class="strip-right">
        <div class="counter-pill">
          <span>${inReport ? "Filtered Sign-Ups" : inst ? "Day Sign-Ups" : "Campus Today"}</span>
          <span class="counter-badge amber">${bookedCount}</span>
        </div>
        <div class="counter-pill">
          <span>Checked In</span>
          <span class="counter-badge blue">${checkedInCount}</span>
        </div>
        <div class="counter-pill">
          <span>Completed</span>
          <span class="counter-badge green">${completedCount}</span>
        </div>
      </div>
    `;
  }

  // Scoped Instructor or Student workspace strip
  const dayAll = getAllDayBookingsUnfiltered(state, state.selectedDate);
  const bookedCount = dayAll.length;
  const checkedInCount = dayAll.filter((b) => b.status === "Checked In").length;
  const completedCount = dayAll.filter((b) => b.status === "Completed").length;

  return `
    <div class="strip-left">
      <div class="workspace-tab">
        <span>${escapeHtml(inst?.name || "Clinical Lab")}</span>
        ${
          role === "instructor" && inst && inst.classes.length > 1
            ? `<span class="tab-mini-badge">MY 2 CLASSES</span>`
            : `<span class="tab-mini-badge blue">${escapeHtml(cls?.label || "")}</span>`
        }
      </div>
      ${
        role === "instructor"
          ? `<button type="button" class="strip-action-btn" data-action="open-instructor-share">📋 Student Link &amp; Code</button>`
          : `<button type="button" class="strip-action-btn" data-action="leave-student-view">← Switch Class Code</button>`
      }
      <button type="button" class="strip-action-btn" data-action="refresh-data" title="Refresh live schedule from D1">
        ↻ Refresh
      </button>
    </div>
    <div class="strip-right">
      <div class="counter-pill">
        <span>${role === "student" ? "Today Sign-Ups" : "Day Sign-Ups"}</span>
        <span class="counter-badge amber">${bookedCount}</span>
      </div>
      <div class="counter-pill">
        <span>Checked In</span>
        <span class="counter-badge blue">${checkedInCount}</span>
      </div>
      <div class="counter-pill">
        <span>Completed</span>
        <span class="counter-badge green">${completedCount}</span>
      </div>
    </div>
  `;
}

/* ---------------- 3. Left Clinical Sidebar ---------------- */

export function renderLeftSidebar(state) {
  const role = state.auth?.role || "guest";
  const campus = getSelectedCampus(state);
  const inst = getSelectedInstructor(state);
  const cls = getSelectedClass(state);

  // Guest Portal Entry sidebar
  if (role === "guest") {
    return `
      <div class="sidebar-profile">
        <div class="avatar-circle">
          <span>MA</span>
          <span class="avatar-sub">MTECH</span>
        </div>
        <h2 class="sidebar-name">Clinical Lab Portal</h2>
        <p class="sidebar-meta">Mountainland Technical College</p>
        <p class="sidebar-meta">Medical Assisting Program</p>
        <span class="sidebar-pill">PRIVATE CLASS ACCESS</span>
      </div>

      <div class="notice-card">
        <div class="notice-card-title">🔐 Privacy &amp; Access</div>
        <div>Each instructor and class has a <strong>private schedule</strong>. Enter your student <strong>Class Code</strong>, open your instructor link, or sign in as the <strong>Program Coordinator</strong>.</div>
      </div>

      <div class="sidebar-section">
        <h3 class="sidebar-sec-title">PORTAL RULES</h3>
        <div class="kv-list">
          <div class="kv-row"><span>Booking Window</span><strong>Same-Day Only</strong></div>
          <div class="kv-row"><span>Procedure Length</span><strong>10 or 20 min</strong></div>
          <div class="kv-row"><span>Student Limit</span><strong>1 active + Extras</strong></div>
          <div class="kv-row"><span>Coordinator Archive</span><strong>Rolling 3 Months</strong></div>
        </div>
      </div>

      <div class="sidebar-footer">
        <span class="check-ok">✓</span>
        <span>Cloudflare D1 · ${escapeHtml(state.lastSyncClock || "Ready")}</span>
      </div>
    `;
  }

  // Coordinator 3-Month All-Sign-Ups Report sidebar
  if (role === "coordinator" && state.coordinatorView === "all-signups") {
    const s = state.coordinatorReport.summary || {};
    return `
      <div class="sidebar-profile">
        <div class="avatar-circle">
          <span>PC</span>
          <span class="avatar-sub">ADMIN</span>
        </div>
        <h2 class="sidebar-name">Program Coordinator</h2>
        <p class="sidebar-meta">All 5 Campuses · 9 Instructors</p>
        <p class="sidebar-meta">16 Clinical Lab Classes</p>
        <span class="sidebar-pill">3-MONTH ARCHIVE</span>
        <button type="button" class="sidebar-switch-btn" data-action="go-providers">← Campus Schedules</button>
      </div>

      <div class="notice-card">
        <div class="notice-card-title">📊 90-Day Rolling History</div>
        <div>Viewing student sign-ups across <strong>all campuses &amp; classes</strong>. Records older than <strong>${escapeHtml(state.purgeCutoffDate)}</strong> auto-purge daily.</div>
      </div>

      <div class="sidebar-section">
        <h3 class="sidebar-sec-title">FILTERED SUMMARY</h3>
        <div class="kv-list">
          <div class="kv-row"><span>Total Sign-Ups</span><strong>${s.total || 0}</strong></div>
          <div class="kv-row"><span>Unique Students</span><strong>${s.uniqueStudents || 0}</strong></div>
          <div class="kv-row"><span>Regular Slots</span><strong>${s.regularCount || 0}</strong></div>
          <div class="kv-row"><span>Extras Queue</span><strong>${s.extrasCount || 0}</strong></div>
          <div class="kv-row"><span>Completed</span><strong>${s.completedCount || 0}</strong></div>
          <div class="kv-row"><span>No-Show</span><strong>${s.noShowCount || 0}</strong></div>
        </div>
      </div>

      <div class="sidebar-section">
        <h3 class="sidebar-sec-title crimson">COORDINATOR TOOLS</h3>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <button type="button" class="btn btn-purple btn-sm" data-action="open-share-links">🔗 Share Links &amp; Codes</button>
          <button type="button" class="btn btn-white btn-sm" data-action="export-coordinator-csv">⬇ Export Filtered CSV</button>
          <button type="button" class="btn btn-white btn-sm" data-action="print-coordinator-report">🖨 Print / Save PDF</button>
        </div>
      </div>

      <div class="sidebar-footer">
        <span class="check-ok">✓</span>
        <span>Synced with D1 · ${escapeHtml(state.lastSyncClock)}</span>
      </div>
    `;
  }

  if (!inst || !cls) {
    const campusInstructors = getCampusInstructors(state);
    const totalTodayBooked = Object.values(state.campusAvailability || {}).reduce(
      (sum, x) => sum + (x.bookedCount || 0),
      0
    );
    const totalTodayExtras = Object.values(state.campusAvailability || {}).reduce(
      (sum, x) => sum + (x.extraCount || 0),
      0
    );
    const totalTodayOpen = Object.values(state.campusAvailability || {}).reduce(
      (sum, x) => sum + (x.openCount || 0),
      0
    );

    return `
      <div class="sidebar-profile">
        <div class="avatar-circle">
          <span>${escapeHtml((campus?.name || "MT").slice(0, 2).toUpperCase())}</span>
          <span class="avatar-sub">CAMPUS</span>
        </div>
        <h2 class="sidebar-name">${escapeHtml(campus?.name || "")} Campus</h2>
        <p class="sidebar-meta">MTECH Medical Assisting</p>
        <p class="sidebar-meta tabular">${campusInstructors.length} Instructor${campusInstructors.length === 1 ? "" : "s"} · ${campus?.classCount || 0} Classes</p>
        <span class="sidebar-pill blue">COORDINATOR VIEW</span>
      </div>

      <div class="notice-card">
        <div class="notice-card-title">🔗 Private Class Links</div>
        <div>Instructors only see their own schedule via their private link, and students only see their class via their direct link or code.</div>
      </div>

      <div class="sidebar-section">
        <h3 class="sidebar-sec-title">CAMPUS TODAY · ${escapeHtml(state.today)}</h3>
        <div class="kv-list">
          <div class="kv-row"><span>Booked Slots</span><strong>${totalTodayBooked}</strong></div>
          <div class="kv-row"><span>Extras Queue</span><strong>${totalTodayExtras}</strong></div>
          <div class="kv-row"><span>Open 10-Min Blocks</span><strong>${totalTodayOpen}</strong></div>
          <div class="kv-row"><span>Slot Capacity</span><strong>${state.settings.stationsPerSlot} ${state.settings.stationsPerSlot === 1 ? "student/slot" : "stations/slot"}</strong></div>
        </div>
      </div>

      <div class="sidebar-section">
        <h3 class="sidebar-sec-title crimson">COORDINATOR ACTIONS</h3>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <button type="button" class="btn btn-purple btn-sm" data-action="open-coordinator-report">📊 3-Month All Sign-Ups</button>
          <button type="button" class="btn btn-white btn-sm" data-action="open-share-links">🔗 Share Links &amp; Codes</button>
        </div>
      </div>

      <div class="sidebar-footer">
        <span class="check-ok">✓</span>
        <span>Synced with D1 · ${escapeHtml(state.lastSyncClock)}</span>
      </div>
    `;
  }

  const dayAll = getAllDayBookingsUnfiltered(state, state.selectedDate);
  const regularAll = dayAll.filter((b) => !b.isExtra && !b.isMeeting);
  const extrasAll = dayAll.filter((b) => b.isExtra);
  const meetingsAll = dayAll.filter((b) => b.isMeeting);
  const dayBlocks = getDayBlocks(state, state.selectedDate);
  const fullDayBlock = dayBlocks.find((b) => b.isFullDay);
  const slots = generateClassSlots(cls);
  const blockedSlotSet = new Set(dayBlocks.filter((b) => !b.isFullDay).map((b) => b.timeSlot));

  const bookedUnits = regularAll.reduce((sum, b) => sum + normalizeDuration(b.durationMinutes) / 10, 0);
  const totalCap = fullDayBlock
    ? 0
    : Math.max(0, (slots.length - blockedSlotSet.size) * state.settings.stationsPerSlot);
  const openSlots = Math.max(0, Math.floor(totalCap - bookedUnits));

  const stationCounts = {};
  for (const st of STATIONS) stationCounts[st] = 0;
  for (const b of regularAll) {
    stationCounts[b.station] = (stationCounts[b.station] || 0) + 1;
  }

  const upcomingBlocks = state.blockedTimes
    .filter((bt) => bt.date >= state.today)
    .slice(0, 6);

  return `
    <div class="sidebar-profile">
      <div class="avatar-circle">
        <span>${escapeHtml(getInitials(inst.name))}</span>
        <span class="avatar-sub">${escapeHtml(campus.name.slice(0, 4))}</span>
      </div>
      <h2 class="sidebar-name">${escapeHtml(inst.name)}</h2>
      <p class="sidebar-meta">${escapeHtml(campus.name)} Campus · ${escapeHtml(inst.shiftLabel || "Clinical Lab")}</p>
      <p class="sidebar-meta tabular">${escapeHtml(cls.label)}</p>
      ${
        role === "student" && cls.classCode
          ? `<span class="sidebar-pill">CLASS CODE: ${escapeHtml(cls.classCode)}</span>`
          : `<span class="sidebar-pill">${inst.classes.length > 1 ? `CLASS ${inst.classes.findIndex((c) => c.id === cls.id) + 1} OF ${inst.classes.length}` : "SINGLE SCHEDULE"}</span>`
      }
      ${
        role === "coordinator"
          ? `<button type="button" class="sidebar-switch-btn" data-action="go-providers">← Switch Provider</button>`
          : role === "instructor"
          ? `<button type="button" class="sidebar-switch-btn" data-action="open-instructor-share">📋 Student Link &amp; Code</button>`
          : `<button type="button" class="sidebar-switch-btn" data-action="leave-student-view">← Switch Class Code</button>`
      }
    </div>

    <div class="sidebar-search-wrap">
      <span class="sidebar-search-icon">🔍</span>
      <input
        id="sidebarSearchInput"
        type="search"
        class="sidebar-search"
        placeholder="Search student or skill (Ctrl+Space)"
        value="${escapeHtml(state.searchQuery)}"
        data-action="search-bookings"
      />
    </div>

    ${
      fullDayBlock
        ? `
      <div class="notice-card blocked-alert">
        <div class="notice-card-title">⛔ Class Day Blocked</div>
        <div><strong>${escapeHtml(fullDayBlock.reason)}</strong>${fullDayBlock.notes ? ` — ${escapeHtml(fullDayBlock.notes)}` : ""}</div>
      </div>
    `
        : `
      <div class="notice-card">
        <div class="notice-card-title">🩺 1 Slot + Extras &amp; 1-on-1</div>
        <div>Sign up for <strong>1 active lab procedure</strong> (10 or 20 min) for <strong>today</strong> — finish it before booking a 2nd slot or <strong>Extras</strong>. You may also schedule <strong>1 instructor meeting</strong> in the separate section below.</div>
      </div>
    `
    }

    <div class="sidebar-section">
      <h3 class="sidebar-sec-title">SESSION OVERVIEW</h3>
      <div class="kv-list">
        <div class="kv-row"><span>Date</span><strong>${escapeHtml(state.selectedDate)}</strong></div>
        <div class="kv-row"><span>Scheduled Slots</span><strong>${regularAll.length}</strong></div>
        <div class="kv-row"><span>Extras Queue</span><strong>${extrasAll.length}</strong></div>
        <div class="kv-row"><span>Instructor Meetings</span><strong>${meetingsAll.length}</strong></div>
        <div class="kv-row"><span>Open 10-Min Blocks</span><strong>${openSlots}</strong></div>
        <div class="kv-row"><span>Student Limit</span><strong>1 active / student</strong></div>
      </div>
    </div>

    <div class="sidebar-section">
      <h3 class="sidebar-sec-title crimson">STATIONS TODAY</h3>
      <div class="kv-list">
        ${STATIONS.map(
          (st) => `<div class="kv-row"><span>${escapeHtml(st)}</span><strong>${stationCounts[st] || 0}</strong></div>`
        ).join("")}
      </div>
    </div>

    ${
      role !== "student"
        ? `
      <div class="sidebar-section">
        <h3 class="sidebar-sec-title">UPCOMING BLOCKED TIMES</h3>
        ${
          upcomingBlocks.length === 0
            ? `<div style="font-size:11.5px;color:var(--text-muted);">No blocked times in current range.</div>`
            : upcomingBlocks
                .map(
                  (bt) => `
              <div class="sidebar-block-item">
                <div>
                  <div style="font-weight:700;">${escapeHtml(bt.date)} ${bt.isFullDay ? "(Full Day)" : escapeHtml(formatTime12h(bt.timeSlot))}</div>
                  <div style="color:var(--text-muted);">${escapeHtml(bt.reason)}</div>
                </div>
                ${
                  state.auth.canManageSchedule
                    ? `<button type="button" class="btn btn-white btn-sm" data-action="unblock-time" data-block-id="${escapeHtml(bt.id)}" title="Unblock">✕</button>`
                    : ""
                }
              </div>
            `
                )
                .join("")
        }
      </div>
    `
        : ""
    }

    <div class="sidebar-footer">
      <span class="check-ok">✓</span>
      <span>Synced with D1 · ${escapeHtml(state.lastSyncClock)}</span>
    </div>
  `;
}

/* ---------------- 4A. Provider Selection View ---------------- */

function renderProviderSelection(state) {
  const campus = getSelectedCampus(state);
  const instructors = getCampusInstructors(state);
  const lockPrefix = state.auth.isInstructor ? "" : "🔒 ";

  const cardsHtml = instructors
    .map((inst, idx) => {
      const numBadge = String(idx + 1).padStart(2, "0");
      const headerVariant = idx % 2 === 1 ? "purple" : "";
      const classRows = inst.classes
        .map((cls, cIdx) => {
          const avail = state.campusAvailability?.[cls.id];
          let pillHtml = `<span class="provider-avail-pill">Open Today</span>`;
          if (avail) {
            if (avail.isFullDayBlocked) {
              pillHtml = `<span class="provider-avail-pill blocked">Blocked · ${escapeHtml(avail.blockReason || "No Lab")}</span>`;
            } else if (avail.openCount === 0) {
              pillHtml = `<span class="provider-avail-pill full">Full Today</span>`;
            } else {
              pillHtml = `<span class="provider-avail-pill tabular">${avail.openCount} open blocks today</span>`;
            }
          }
          const tabPrefix = inst.classes.length > 1 ? `Tab ${cIdx + 1}: ` : "";
          return `
            <div class="provider-class-row">
              <div>
                <div style="font-size:10.5px;color:var(--text-muted);font-weight:700;text-transform:uppercase;">${tabPrefix}${escapeHtml(cls.tabLabel)}</div>
                <div class="provider-class-time tabular">${escapeHtml(cls.label)}</div>
              </div>
              ${pillHtml}
            </div>
          `;
        })
        .join("");

      const quickButtons =
        inst.classes.length > 1
          ? inst.classes
              .map(
                (cls, cIdx) => `
              <button type="button" class="btn btn-white btn-sm" data-action="select-instructor" data-instructor-id="${escapeHtml(inst.id)}" data-class-id="${escapeHtml(cls.id)}">
                Tab ${cIdx + 1}
              </button>
            `
              )
              .join("")
          : `<span style="font-size:11.5px;color:var(--text-muted);font-weight:600;">Single class schedule</span>`;

      return `
        <article class="ehr-card provider-card">
          <div class="ehr-card-header ${headerVariant}">
            <div class="ehr-card-title-group">
              <span class="sec-num-badge">${numBadge}</span>
              <span class="ehr-card-title">${escapeHtml(inst.name)}</span>
            </div>
            <div class="ehr-card-right">
              <span class="campus-badge">${escapeHtml(campus.name)} Campus</span>
            </div>
          </div>
          <div class="ehr-card-body" style="display:flex;flex-direction:column;flex:1;">
            <div class="provider-top">
              <div class="provider-avatar">${escapeHtml(getInitials(inst.name))}</div>
              <div class="provider-info">
                <h3>${escapeHtml(inst.name)}</h3>
                <div class="provider-badges">
                  <span class="shift-badge">${escapeHtml(inst.shiftLabel)}</span>
                  <span class="shift-badge">${inst.classes.length} ${inst.classes.length === 1 ? "Class" : "Classes"}</span>
                </div>
              </div>
            </div>

            <div class="provider-classes-list">
              ${classRows}
            </div>

            <div class="provider-card-footer">
              <div style="display:flex;gap:5px;align-items:center;">${quickButtons}</div>
              <button type="button" class="btn btn-purple" data-action="select-instructor" data-instructor-id="${escapeHtml(inst.id)}">
                View Schedule →
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  return `
    <div class="page-header-row">
      <div class="page-title-wrap">
        <h1 class="page-title">${escapeHtml(campus.name)} Campus — Instructors &amp; Lab Classes</h1>
        <span class="page-subtitle">${instructors.length} Instructor${instructors.length === 1 ? "" : "s"} · ${campus.classCount} Clinical Lab Class${campus.classCount === 1 ? "" : "es"}</span>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-purple" data-action="open-coordinator-report">📊 3-Month All Sign-Ups</button>
        <button type="button" class="btn btn-white" data-action="open-share-links">🔗 Share Links &amp; Codes</button>
        <button type="button" class="btn btn-white" data-action="open-edit-instructors">Edit Instructors</button>
        <button type="button" class="btn btn-white" data-action="open-lab-settings">Lab Settings</button>
      </div>
    </div>

    <div class="info-banner">
      <div>
        <strong>Program Coordinator View:</strong> You have full access to all 5 campuses and the <strong>3-Month All Sign-Ups</strong> archive. Use <strong>Share Links &amp; Codes</strong> to give each instructor their private link and students their class link/code.
      </div>
      <span class="tabular" style="font-weight:700;color:var(--mtech-maroon);">Today: ${escapeHtml(formatLongDate(state.today))}</span>
    </div>

    <div class="providers-grid">
      ${cardsHtml}
    </div>
  `;
}

/* ---------------- 4A-2. Guest Portal Entry View ---------------- */

function renderPortalEntry(state) {
  const pe = state.portalEntry || { classCode: "", error: "", submitting: false };
  return `
    <div class="page-header-row">
      <div class="page-title-wrap">
        <h1 class="page-title">MTECH MA Clinical Lab Scheduler</h1>
        <span class="page-subtitle">Mountainland Technical College · Medical Assisting</span>
      </div>
      <div class="page-actions">
        <span class="tabular" style="font-size:12.5px;font-weight:700;color:var(--mtech-maroon);">Today: ${escapeHtml(formatLongDate(state.today || ""))}</span>
      </div>
    </div>

    ${
      state.auth.invalidToken
        ? `
      <div class="info-banner danger">
        <div>
          <strong>⛔ Invalid or Expired Schedule Link:</strong> That link is no longer active (it may have been regenerated by the Program Coordinator). Please request your updated class link/code or private instructor link.
        </div>
      </div>
    `
        : ""
    }

    <div class="portal-entry-grid">
      <section class="ehr-card">
        <div class="ehr-card-header">
          <div class="ehr-card-title-group">
            <span class="sec-num-badge">01</span>
            <span class="ehr-card-title">Student Same-Day Lab Sign-Up</span>
          </div>
          <span style="font-size:11.5px;font-weight:700;color:var(--mtech-maroon);">Class Code Required</span>
        </div>
        <div class="ehr-card-body">
          <p style="margin:0 0 12px;color:var(--text-secondary);font-size:13px;">
            Enter the <strong>Class Code</strong> provided by your clinical lab instructor (or open the direct class link from Canvas/syllabus) to sign up for today's lab session.
          </p>
          ${pe.error ? `<div class="form-error" style="margin-bottom:10px;">${escapeHtml(pe.error)}</div>` : ""}
          <form data-action="submit-class-code">
            <div class="form-field">
              <label class="form-label" for="studentClassCodeInput">Class Code <span class="req-star">*</span></label>
              <input
                id="studentClassCodeInput"
                name="classCode"
                type="text"
                class="form-input code-entry-input"
                required
                maxlength="14"
                autocomplete="off"
                placeholder="e.g., LH-7K4M2"
                value="${escapeHtml(pe.classCode || "")}"
              />
              <span class="form-help">Each class has its own private schedule so only your classmates and instructor see your session.</span>
            </div>
            <div style="margin-top:12px;">
              <button type="submit" class="btn btn-green" style="width:100%;padding:9px 14px;" ${pe.submitting ? "disabled" : ""}>
                ${pe.submitting ? "Opening Schedule..." : "✓ Open My Class Schedule →"}
              </button>
            </div>
          </form>
        </div>
      </section>

      <section class="ehr-card">
        <div class="ehr-card-header purple">
          <div class="ehr-card-title-group">
            <span class="sec-num-badge">02</span>
            <span class="ehr-card-title">Program Coordinator &amp; Instructors</span>
          </div>
          <span style="font-size:11.5px;font-weight:600;color:#3f3f46;">Staff Access</span>
        </div>
        <div class="ehr-card-body" style="display:flex;flex-direction:column;gap:12px;">
          <div>
            <h3 style="margin:0 0 5px;font-size:14px;font-weight:800;color:var(--mtech-maroon);">Program Coordinator</h3>
            <p style="margin:0 0 10px;color:var(--text-secondary);font-size:12.5px;">
              Sign in with the <strong>Coordinator Master PIN</strong> to view all student sign-ups from the <strong>last 3 months (90 days)</strong> across all 5 campuses, manage instructor names, and copy or regenerate private instructor &amp; student links.
            </p>
            <button type="button" class="btn btn-purple" style="width:100%;padding:9px 14px;" data-action="open-pin-auth">
              🔒 ${state.settings.pinConfigured ? "Program Coordinator Login" : "Set Program Coordinator PIN"}
            </button>
          </div>

          <div class="info-banner" style="margin:0;">
            <div>
              <strong>Clinical Lab Instructors:</strong> No PIN is needed — open your <strong>unique private instructor link</strong> provided by the Program Coordinator to manage your own class schedule, check-ins, lab blocks, and daily rosters.
            </div>
          </div>
        </div>
      </section>
    </div>
  `;
}

/* ---------------- 4A-3. Program Coordinator 3-Month All Sign-Ups Report ---------------- */

export function renderCoordinatorReportResults(state) {
  const r = state.coordinatorReport;
  const s = r.summary || {};
  const studentFilter = (r.studentName || "").trim();

  const rowsHtml = r.loading
    ? `<tr><td colspan="10" style="text-align:center;padding:24px;color:var(--text-muted);">Loading 3-month student sign-ups from Cloudflare D1...</td></tr>`
    : (r.bookings || []).length === 0
    ? `<tr><td colspan="10" style="text-align:center;padding:24px;color:var(--text-muted);">${
        studentFilter
          ? `No sign-ups found for student "<strong>${escapeHtml(studentFilter)}</strong>" in this date range.`
          : "No student sign-ups match the selected filters in this date range."
      }</td></tr>`
    : r.bookings
        .map((b) => {
          const dur = normalizeDuration(b.durationMinutes);
          const statusMeta = getStatusMeta(b.status);
          const reasonClass = getReasonBadgeClass(b.visitReason);
          const reasonText =
            b.visitReason === "Other" && b.customReason ? `Other: ${b.customReason}` : b.visitReason;
          const slotCell = b.isMeeting
            ? `<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;"><span class="meeting-pos-badge">1-ON-1</span><span class="tabular" style="font-weight:700;white-space:nowrap;">${escapeHtml(formatSlotRange(b.timeSlot, dur))}</span></div>`
            : b.isExtra
            ? `<span class="queue-pos-badge">EXTRAS</span>`
            : `<span class="tabular" style="font-weight:700;white-space:nowrap;">${escapeHtml(formatSlotRange(b.timeSlot, dur))}</span>`;
          return `
            <tr>
              <td class="tabular" style="white-space:nowrap;font-weight:700;">${escapeHtml(b.date)}</td>
              <td style="white-space:nowrap;">${escapeHtml(b.campusName)}</td>
              <td>
                <div style="font-weight:700;">${escapeHtml(b.instructorName)}</div>
                <div class="tabular" style="font-size:11px;color:var(--text-muted);">${escapeHtml(b.classLabel)}</div>
              </td>
              <td>${slotCell}</td>
              <td class="tabular" style="white-space:nowrap;">${dur} min</td>
              <td>
                <button
                  type="button"
                  class="coord-student-link"
                  data-action="coord-pick-student"
                  data-student-name="${escapeHtml(b.studentName)}"
                  title="Filter all 3-month sign-ups for ${escapeHtml(b.studentName)}"
                >${escapeHtml(b.studentName)}</button>
              </td>
              <td>
                ${
                  b.isPractice && b.visitReason !== GENERAL_PRACTICE_REASON
                    ? `<span class="practice-badge" style="margin-right:4px;">🎯 Practice</span>`
                    : ""
                }<span class="reason-badge ${b.isPractice && b.visitReason === GENERAL_PRACTICE_REASON ? "reason-practice" : reasonClass}">${
                  b.isPractice && b.visitReason === GENERAL_PRACTICE_REASON
                    ? `🎯 ${escapeHtml(reasonText)}`
                    : escapeHtml(reasonText)
                }</span>
              </td>
              <td style="white-space:nowrap;">${escapeHtml(b.station)}</td>
              <td>
                <select
                  class="status-select status-pill ${statusMeta.pillClass}"
                  data-action="change-status"
                  data-booking-id="${escapeHtml(b.id)}"
                  aria-label="Update status"
                >
                  ${STATUSES.map(
                    (st) => `<option value="${escapeHtml(st)}" ${st === b.status ? "selected" : ""}>${escapeHtml(st)}</option>`
                  ).join("")}
                </select>
              </td>
              <td style="max-width:240px;font-size:11.5px;color:var(--text-secondary);">
                ${
                  b.status === "No-Show"
                    ? `<div class="coord-noshow-note">
                        <strong>⚠ No-Show:</strong> ${escapeHtml(b.noShowReason || "No reason recorded")}
                        <button type="button" class="noshow-edit-link" data-action="open-noshow-reason" data-booking-id="${escapeHtml(b.id)}">Edit</button>
                      </div>`
                    : ""
                }
                ${b.notes ? `<div>${escapeHtml(b.notes)}</div>` : b.status === "No-Show" ? "" : "—"}
              </td>
            </tr>
          `;
        })
        .join("");

  return `
    <div class="kpi-strip">
      <div class="kpi-card">
        <span class="kpi-label">Total Sign-Ups</span>
        <span class="kpi-value">${s.total || 0}</span>
      </div>
      <div class="kpi-card slate">
        <span class="kpi-label">Unique Students</span>
        <span class="kpi-value">${s.uniqueStudents || 0}</span>
      </div>
      <div class="kpi-card slate">
        <span class="kpi-label">Regular Slots</span>
        <span class="kpi-value">${s.regularCount || 0}</span>
      </div>
      <div class="kpi-card practice">
        <span class="kpi-label">Practice</span>
        <span class="kpi-value">${s.practiceCount || 0}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Extras Queue</span>
        <span class="kpi-value">${s.extrasCount || 0}</span>
      </div>
      <div class="kpi-card meeting">
        <span class="kpi-label">1-on-1 Meetings</span>
        <span class="kpi-value">${s.meetingsCount || 0}</span>
      </div>
      <div class="kpi-card green">
        <span class="kpi-label">Completed</span>
        <span class="kpi-value">${s.completedCount || 0}</span>
      </div>
      <div class="kpi-card amber">
        <span class="kpi-label">Checked In</span>
        <span class="kpi-value">${s.checkedInCount || 0}</span>
      </div>
      <div class="kpi-card red">
        <span class="kpi-label">No-Show</span>
        <span class="kpi-value">${s.noShowCount || 0}</span>
      </div>
    </div>

    ${
      studentFilter
        ? `
      <div class="coord-active-student-banner">
        <span>👤 Filtering by student name: <strong>${escapeHtml(studentFilter)}</strong> (${(r.bookings || []).length} sign-up${(r.bookings || []).length === 1 ? "" : "s"} in range)</span>
        <button type="button" class="btn btn-white btn-sm" data-action="coord-clear-student-name">✕ Show All Students</button>
      </div>
    `
        : ""
    }

    <section class="ehr-card">
      <div class="ehr-card-header purple">
        <div class="ehr-card-title-group">
          <span class="sec-num-badge">02</span>
          <span class="ehr-card-title">Student Sign-Up Log (${(r.bookings || []).length} record${(r.bookings || []).length === 1 ? "" : "s"})</span>
        </div>
        <span style="font-size:11.5px;color:var(--text-muted);">Click any student name to filter · Rolling 90-day retention</span>
      </div>
      <div class="ehr-card-body" style="padding:0;">
        <div class="coord-table-wrap">
          <table class="roster-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Campus</th>
                <th>Instructor &amp; Class</th>
                <th>Slot / Queue</th>
                <th>Length</th>
                <th>Student Name</th>
                <th>Lab Skill</th>
                <th>Station</th>
                <th>Status</th>
                <th>Notes / No-Show Reason</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    </section>
  `;
}

function renderCoordinatorAllSignUps(state) {
  const r = state.coordinatorReport;

  const filteredInstructors = r.campusId
    ? state.instructors.filter((i) => i.campusId === r.campusId)
    : state.instructors;

  const filteredClasses = filteredInstructors
    .filter((i) => !r.instructorId || i.id === r.instructorId)
    .flatMap((i) =>
      i.classes.map((c) => ({
        ...c,
        instructorName: i.name,
      }))
    );

  const studentOptionsHtml = (r.studentNames || [])
    .map((name) => `<option value="${escapeHtml(name)}"></option>`)
    .join("");

  return `
    <div class="page-header-row">
      <div class="page-title-wrap">
        <h1 class="page-title">Program Coordinator — 3-Month All Student Sign-Ups</h1>
        <span class="page-subtitle tabular">${escapeHtml(r.startDate || state.purgeCutoffDate)} to ${escapeHtml(r.endDate || state.today)} · All 5 Campuses</span>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-white" data-action="go-providers">← Campus Schedules</button>
        <button type="button" class="btn btn-white" data-action="open-share-links">🔗 Share Links &amp; Codes</button>
        <button type="button" class="btn btn-white" data-action="export-coordinator-csv">⬇ Export CSV</button>
        <button type="button" class="btn btn-green" data-action="print-coordinator-report">🖨 Print / Save PDF</button>
      </div>
    </div>

    <section class="ehr-card">
      <div class="ehr-card-header">
        <div class="ehr-card-title-group">
          <span class="sec-num-badge">01</span>
          <span class="ehr-card-title">Filter Last 3 Months of Sign-Ups</span>
        </div>
        <div class="ehr-card-right" style="flex-wrap:wrap;">
          <button type="button" class="btn ${r.presetDays === 90 ? "btn-purple" : "btn-white"} btn-sm" data-action="coord-range-preset" data-days="90">Last 3 Months (90d)</button>
          <button type="button" class="btn ${r.presetDays === 30 ? "btn-purple" : "btn-white"} btn-sm" data-action="coord-range-preset" data-days="30">Last 30 Days</button>
          <button type="button" class="btn ${r.presetDays === 7 ? "btn-purple" : "btn-white"} btn-sm" data-action="coord-range-preset" data-days="7">Last 7 Days</button>
          <button type="button" class="btn ${r.presetDays === 0 ? "btn-purple" : "btn-white"} btn-sm" data-action="coord-range-preset" data-days="0">Today</button>
          <button type="button" class="btn btn-white btn-sm" data-action="coord-reset-filters">Reset</button>
        </div>
      </div>
      <div class="ehr-card-body">
        <div class="coord-student-search-bar">
          <div class="form-field" style="margin:0;flex:1;">
            <label class="form-label" for="coordStudentName">Search by Student Name</label>
            <div class="coord-student-input-wrap">
              <span class="coord-student-search-icon" aria-hidden="true">🔍</span>
              <input
                id="coordStudentName"
                type="search"
                class="form-input coord-student-input"
                list="coordStudentNamesList"
                placeholder="Type a student's first or last name to view their sign-ups..."
                autocomplete="off"
                value="${escapeHtml(r.studentName || "")}"
                data-action="coord-student-search"
              />
              <datalist id="coordStudentNamesList">${studentOptionsHtml}</datalist>
              <button
                id="coordClearStudentBtn"
                type="button"
                class="btn btn-white btn-sm ${r.studentName ? "" : "hidden"}"
                data-action="coord-clear-student-name"
              >✕ Clear</button>
            </div>
          </div>
        </div>

        <div class="coord-filters-grid">
          <div class="form-field" style="margin:0;">
            <label class="form-label" for="coordStartDate">From Date</label>
            <input id="coordStartDate" type="date" class="form-input" min="${escapeHtml(state.purgeCutoffDate)}" max="${escapeHtml(state.today)}" value="${escapeHtml(r.startDate || state.purgeCutoffDate)}" data-action="coord-filter-change" data-filter-field="startDate" />
          </div>
          <div class="form-field" style="margin:0;">
            <label class="form-label" for="coordEndDate">To Date</label>
            <input id="coordEndDate" type="date" class="form-input" min="${escapeHtml(state.purgeCutoffDate)}" max="${escapeHtml(state.today)}" value="${escapeHtml(r.endDate || state.today)}" data-action="coord-filter-change" data-filter-field="endDate" />
          </div>
          <div class="form-field" style="margin:0;">
            <label class="form-label" for="coordCampus">Campus</label>
            <select id="coordCampus" class="form-select" data-action="coord-filter-change" data-filter-field="campusId">
              <option value="">All 5 Campuses</option>
              ${state.campuses
                .map(
                  (c) => `<option value="${escapeHtml(c.id)}" ${c.id === r.campusId ? "selected" : ""}>${escapeHtml(c.name)} Campus</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="form-field" style="margin:0;">
            <label class="form-label" for="coordInstructor">Instructor</label>
            <select id="coordInstructor" class="form-select" data-action="coord-filter-change" data-filter-field="instructorId">
              <option value="">All Instructors</option>
              ${filteredInstructors
                .map(
                  (i) => `<option value="${escapeHtml(i.id)}" ${i.id === r.instructorId ? "selected" : ""}>${escapeHtml(i.name)}</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="form-field" style="margin:0;">
            <label class="form-label" for="coordClass">Class Session</label>
            <select id="coordClass" class="form-select" data-action="coord-filter-change" data-filter-field="classId">
              <option value="">All Classes</option>
              ${filteredClasses
                .map(
                  (c) => `<option value="${escapeHtml(c.id)}" ${c.id === r.classId ? "selected" : ""}>${escapeHtml(c.instructorName)} · ${escapeHtml(c.label)}</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="form-field" style="margin:0;">
            <label class="form-label" for="coordStatus">Status</label>
            <select id="coordStatus" class="form-select" data-action="coord-filter-change" data-filter-field="status">
              <option value="">All Statuses</option>
              ${STATUSES.map(
                (st) => `<option value="${escapeHtml(st)}" ${st === r.status ? "selected" : ""}>${escapeHtml(st)}</option>`
              ).join("")}
            </select>
          </div>
          <div class="form-field" style="margin:0;">
            <label class="form-label" for="coordListType">Sign-Up Type</label>
            <select id="coordListType" class="form-select" data-action="coord-filter-change" data-filter-field="listType">
              <option value="" ${r.listType === "" ? "selected" : ""}>All Sign-Up Types</option>
              <option value="regular" ${r.listType === "regular" ? "selected" : ""}>Regular Lab Slots Only</option>
              <option value="procedures" ${r.listType === "procedures" ? "selected" : ""}>Procedures Only</option>
              <option value="practice" ${r.listType === "practice" ? "selected" : ""}>Practice Only</option>
              <option value="extras" ${r.listType === "extras" ? "selected" : ""}>Extras Queue Only</option>
              <option value="meetings" ${r.listType === "meetings" ? "selected" : ""}>Instructor Meetings Only</option>
            </select>
          </div>
          <div class="form-field" style="margin:0;">
            <label class="form-label" for="coordSearch">Skill / Notes Keyword</label>
            <input id="coordSearch" type="search" class="form-input" placeholder="Skill, station, notes..." value="${escapeHtml(r.q || "")}" data-action="coord-search-input" />
          </div>
        </div>
      </div>
    </section>

    <div id="coordReportResults" class="coord-results-stack">
      ${renderCoordinatorReportResults(state)}
    </div>
  `;
}

/* ---------------- 4B. Instructor Schedule View ---------------- */

function renderDatePickerBar(state) {
  const weekDays = getWeekDates(state.selectedDate);
  const weekLabel = formatWeekRangeLabel(weekDays);

  const countByDate = {};
  for (const b of state.bookings) {
    countByDate[b.date] = (countByDate[b.date] || 0) + 1;
  }
  const blockByDate = {};
  for (const bt of state.blockedTimes) {
    if (!blockByDate[bt.date] || bt.isFullDay) {
      blockByDate[bt.date] = bt;
    }
  }

  const weekChips = weekDays
    .map((d) => {
      const selected = d.date === state.selectedDate ? "selected" : "";
      const isToday = d.date === state.today ? "today" : "";
      const notBookable = d.date !== state.today ? "outside-book" : "";
      const cnt = countByDate[d.date] || 0;
      const blk = blockByDate[d.date];
      return `
        <button type="button" class="day-chip ${selected} ${isToday} ${notBookable}" data-action="select-date" data-date="${d.date}">
          <span class="day-chip-dow">${d.dowShort}</span>
          <span class="day-chip-num">${d.dayNum}</span>
          <span class="day-chip-meta">
            ${blk ? `<span class="day-dot amber" title="Blocked: ${escapeHtml(blk.reason)}"></span>` : ""}
            ${cnt > 0 ? `<span class="tabular">${cnt}</span>` : d.date === state.today ? `<span style="font-size:9px;text-transform:uppercase;">Open</span>` : ""}
          </span>
        </button>
      `;
    })
    .join("");

  let monthHtml = "";
  if (state.showMonthPicker) {
    const grid = buildMonthGrid(state.calendarYear, state.calendarMonth);
    const maxCalDate = state.maxBlockDate || state.today;
    const cellsHtml = grid.cells
      .map((cell) => {
        const disabled = cell.date < state.purgeCutoffDate || cell.date > maxCalDate;
        const selected = cell.date === state.selectedDate ? "selected" : "";
        const isToday = cell.date === state.today ? "today" : "";
        const otherMonth = cell.inMonth ? "" : "other-month";
        const cnt = countByDate[cell.date] || 0;
        const blk = blockByDate[cell.date];
        return `
          <button
            type="button"
            class="month-cell ${selected} ${isToday} ${otherMonth} ${disabled ? "disabled" : ""}"
            ${disabled ? "disabled" : `data-action="select-date" data-date="${cell.date}"`}
          >
            <span class="tabular">${cell.dayNum}</span>
            <span class="day-chip-meta">
              ${blk ? `<span class="day-dot amber"></span>` : ""}
              ${cnt > 0 ? `<span class="day-dot"></span>` : ""}
            </span>
          </button>
        `;
      })
      .join("");

    monthHtml = `
      <div class="month-calendar">
        <div class="month-cal-header">
          <button type="button" class="btn btn-white btn-sm" data-action="prev-month">◀ Prev Month</button>
          <span class="month-cal-title">${escapeHtml(grid.title)} <span style="font-weight:500;font-size:11.5px;color:var(--text-muted);">(Same-day booking: ${escapeHtml(state.today)} · 90-day archive)</span></span>
          <button type="button" class="btn btn-white btn-sm" data-action="next-month">Next Month ▶</button>
        </div>
        <div class="month-grid">
          <div class="month-dow-head">Sun</div>
          <div class="month-dow-head">Mon</div>
          <div class="month-dow-head">Tue</div>
          <div class="month-dow-head">Wed</div>
          <div class="month-dow-head">Thu</div>
          <div class="month-dow-head">Fri</div>
          <div class="month-dow-head">Sat</div>
          ${cellsHtml}
        </div>
      </div>
    `;
  }

  return `
    <div class="date-nav-card">
      <div class="date-nav-controls">
        <div class="date-nav-left">
          <button type="button" class="btn btn-white btn-sm" data-action="prev-week">◀ Prev Week</button>
          <button type="button" class="btn ${state.selectedDate === state.today ? "btn-blue" : "btn-white"} btn-sm" data-action="goto-today">Today (${escapeHtml(state.today)})</button>
          <button type="button" class="btn btn-white btn-sm" data-action="next-week">Next Week ▶</button>
          <span class="date-range-label tabular">${escapeHtml(weekLabel)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <input
            type="date"
            class="form-input"
            style="width:auto;padding:4px 8px;font-size:12px;"
            value="${escapeHtml(state.selectedDate)}"
            min="${escapeHtml(state.purgeCutoffDate)}"
            max="${escapeHtml(state.maxBlockDate || state.today)}"
            data-action="jump-date"
            aria-label="Browse date"
          />
          <button type="button" class="btn ${state.showMonthPicker ? "btn-blue" : "btn-white"} btn-sm" data-action="toggle-month-picker">
            📅 ${state.showMonthPicker ? "Hide Calendar" : "Month View"}
          </button>
        </div>
      </div>
      <div class="week-strip">${weekChips}</div>
      ${monthHtml}
    </div>
  `;
}

function renderAppointmentCard(booking, isInstructor, canEditDate) {
  const reasonClass = getReasonBadgeClass(booking.visitReason);
  const statusMeta = getStatusMeta(booking.status);
  const duration = normalizeDuration(booking.durationMinutes);
  const timeRangeLabel = formatSlotRange(booking.timeSlot, duration);
  const reasonDisplay =
    booking.visitReason === "Other" && booking.customReason
      ? `Other: ${booking.customReason}`
      : booking.visitReason;

  const statusHtml = isInstructor
    ? `
      <select
        class="status-select status-pill ${statusMeta.pillClass}"
        data-action="change-status"
        data-booking-id="${escapeHtml(booking.id)}"
        aria-label="Update appointment status"
      >
        ${STATUSES.map(
          (st) => `<option value="${escapeHtml(st)}" ${st === booking.status ? "selected" : ""}>${escapeHtml(st)}</option>`
        ).join("")}
      </select>
    `
    : `
      <span class="status-pill ${statusMeta.pillClass}" title="Unlock Instructor Mode to change check-in status">
        ${escapeHtml(booking.status)}
      </span>
    `;

  return `
    <div class="appt-card ${statusMeta.cardClass}">
      <div class="appt-top-row">
        <h4 class="appt-student-name">${escapeHtml(booking.studentName)}</h4>
        ${statusHtml}
      </div>
      <div class="appt-badges-row">
        <span class="duration-badge ${duration === 20 ? "dur-20" : duration === 15 ? "dur-15" : ""}">⏱ ${duration} min · ${escapeHtml(timeRangeLabel)}</span>
        ${
          booking.isPractice && booking.visitReason !== GENERAL_PRACTICE_REASON
            ? `<span class="practice-badge">🎯 Practice</span>`
            : ""
        }
        <span class="reason-badge ${booking.isPractice && booking.visitReason === GENERAL_PRACTICE_REASON ? "reason-practice" : reasonClass}">${
          booking.isPractice && booking.visitReason === GENERAL_PRACTICE_REASON
            ? `🎯 ${escapeHtml(reasonDisplay)}`
            : escapeHtml(reasonDisplay)
        }</span>
        <span class="station-badge">🏥 ${escapeHtml(booking.station)}</span>
      </div>
      ${
        isInstructor && booking.status === "No-Show"
          ? `<div class="appt-noshow-reason">
              <div>
                <strong>⚠ No-Show / Not Completed:</strong>
                ${escapeHtml(booking.noShowReason || "No reason recorded")}
              </div>
              <button type="button" class="noshow-edit-link" data-action="open-noshow-reason" data-booking-id="${escapeHtml(booking.id)}">Edit Reason</button>
            </div>`
          : ""
      }
      ${
        booking.notes
          ? `<div class="appt-notes"><strong>Note:</strong> ${escapeHtml(booking.notes)}</div>`
          : ""
      }
      <div class="appt-actions">
        ${
          canEditDate
            ? `<button type="button" class="btn btn-white btn-sm" data-action="open-reschedule" data-booking-id="${escapeHtml(booking.id)}">Reschedule</button>`
            : ""
        }
        <button type="button" class="btn btn-danger-outline btn-sm" data-action="prompt-cancel" data-booking-id="${escapeHtml(booking.id)}">
          Cancel
        </button>
      </div>
    </div>
  `;
}

function renderContinuationCard(booking) {
  const dur = normalizeDuration(booking.durationMinutes);
  const timeRange = formatSlotRange(booking.timeSlot, dur);
  return `
    <div class="continuation-card">
      <div class="continuation-card-title">
        <span>↳ ${escapeHtml(booking.studentName)} (${dur}-min appt continued)</span>
        <span class="station-badge">🏥 ${escapeHtml(booking.station)}</span>
      </div>
      <div style="font-size:11.5px;">
        Started at <strong>${escapeHtml(formatTime12h(booking.timeSlot))}</strong> (${escapeHtml(timeRange)}) · ${
          booking.isPractice && booking.visitReason !== GENERAL_PRACTICE_REASON
            ? `🎯 Practice: ${escapeHtml(booking.visitReason)}`
            : escapeHtml(booking.visitReason)
        }
      </div>
    </div>
  `;
}

function renderExtraQueueCard(booking, queuePos, isInstructor, canEditDate) {
  const reasonClass = getReasonBadgeClass(booking.visitReason);
  const statusMeta = getStatusMeta(booking.status);
  const duration = normalizeDuration(booking.durationMinutes);
  const reasonDisplay =
    booking.visitReason === "Other" && booking.customReason
      ? `Other: ${booking.customReason}`
      : booking.visitReason;

  const statusHtml = isInstructor
    ? `
      <select
        class="status-select status-pill ${statusMeta.pillClass}"
        data-action="change-status"
        data-booking-id="${escapeHtml(booking.id)}"
        aria-label="Update extras status"
      >
        ${STATUSES.map(
          (st) => `<option value="${escapeHtml(st)}" ${st === booking.status ? "selected" : ""}>${escapeHtml(st)}</option>`
        ).join("")}
      </select>
    `
    : `
      <span class="status-pill ${statusMeta.pillClass}" title="Unlock Instructor Mode to change status">
        ${escapeHtml(booking.status)}
      </span>
    `;

  return `
    <div class="appt-card ${statusMeta.cardClass}">
      <div class="appt-top-row">
        <div style="display:flex;align-items:center;gap:7px;">
          <span class="queue-pos-badge">#${queuePos}</span>
          <h4 class="appt-student-name">${escapeHtml(booking.studentName)}</h4>
        </div>
        ${statusHtml}
      </div>
      <div class="appt-badges-row">
        <span class="duration-badge ${duration === 20 ? "dur-20" : duration === 15 ? "dur-15" : ""}">⏱ ${duration} min · Standby</span>
        ${
          booking.isPractice && booking.visitReason !== GENERAL_PRACTICE_REASON
            ? `<span class="practice-badge">🎯 Practice</span>`
            : ""
        }
        <span class="reason-badge ${booking.isPractice && booking.visitReason === GENERAL_PRACTICE_REASON ? "reason-practice" : reasonClass}">${
          booking.isPractice && booking.visitReason === GENERAL_PRACTICE_REASON
            ? `🎯 ${escapeHtml(reasonDisplay)}`
            : escapeHtml(reasonDisplay)
        }</span>
        <span class="station-badge">🏥 ${escapeHtml(booking.station)}</span>
      </div>
      ${
        isInstructor && booking.status === "No-Show"
          ? `<div class="appt-noshow-reason">
              <div>
                <strong>⚠ No-Show / Not Completed:</strong>
                ${escapeHtml(booking.noShowReason || "No reason recorded")}
              </div>
              <button type="button" class="noshow-edit-link" data-action="open-noshow-reason" data-booking-id="${escapeHtml(booking.id)}">Edit Reason</button>
            </div>`
          : ""
      }
      ${
        booking.notes
          ? `<div class="appt-notes"><strong>Note:</strong> ${escapeHtml(booking.notes)}</div>`
          : ""
      }
      <div class="appt-actions">
        ${
          canEditDate
            ? `<button type="button" class="btn btn-white btn-sm" data-action="open-reschedule" data-booking-id="${escapeHtml(booking.id)}">Edit</button>`
            : ""
        }
        <button type="button" class="btn btn-danger-outline btn-sm" data-action="prompt-cancel" data-booking-id="${escapeHtml(booking.id)}">
          Cancel
        </button>
      </div>
    </div>
  `;
}

function renderInstructorMeetingCard(booking, isInstructor, canEditDate) {
  const reasonClass = getReasonBadgeClass(booking.visitReason);
  const statusMeta = getStatusMeta(booking.status);
  const duration = normalizeDuration(booking.durationMinutes);
  const timeRangeLabel = formatSlotRange(booking.timeSlot, duration);
  const reasonDisplay =
    booking.visitReason === "Other" && booking.customReason
      ? `Other: ${booking.customReason}`
      : booking.visitReason;

  const statusHtml = isInstructor
    ? `
      <select
        class="status-select status-pill ${statusMeta.pillClass}"
        data-action="change-status"
        data-booking-id="${escapeHtml(booking.id)}"
        aria-label="Update meeting status"
      >
        ${STATUSES.map(
          (st) => `<option value="${escapeHtml(st)}" ${st === booking.status ? "selected" : ""}>${escapeHtml(st)}</option>`
        ).join("")}
      </select>
    `
    : `
      <span class="status-pill ${statusMeta.pillClass}" title="Unlock Instructor Mode to change status">
        ${escapeHtml(booking.status)}
      </span>
    `;

  return `
    <div class="appt-card meeting-card ${statusMeta.cardClass}">
      <div class="appt-top-row">
        <div style="display:flex;align-items:center;gap:7px;">
          <span class="meeting-pos-badge">1-ON-1</span>
          <h4 class="appt-student-name">${escapeHtml(booking.studentName)}</h4>
        </div>
        ${statusHtml}
      </div>
      <div class="appt-badges-row">
        <span class="duration-badge ${duration === 20 ? "dur-20" : duration === 15 ? "dur-15" : ""}">⏱ ${duration} min · ${escapeHtml(timeRangeLabel)}</span>
        <span class="reason-badge ${reasonClass}">${escapeHtml(reasonDisplay)}</span>
        <span class="station-badge">💬 ${escapeHtml(booking.station)}</span>
      </div>
      ${
        isInstructor && booking.status === "No-Show"
          ? `<div class="appt-noshow-reason">
              <div>
                <strong>⚠ No-Show / Not Completed:</strong>
                ${escapeHtml(booking.noShowReason || "No reason recorded")}
              </div>
              <button type="button" class="noshow-edit-link" data-action="open-noshow-reason" data-booking-id="${escapeHtml(booking.id)}">Edit Reason</button>
            </div>`
          : ""
      }
      ${
        booking.notes
          ? `<div class="appt-notes"><strong>Discussion Note:</strong> ${escapeHtml(booking.notes)}</div>`
          : ""
      }
      <div class="appt-actions">
        ${
          canEditDate
            ? `<button type="button" class="btn btn-white btn-sm" data-action="open-reschedule" data-booking-id="${escapeHtml(booking.id)}">Reschedule</button>`
            : ""
        }
        <button type="button" class="btn btn-danger-outline btn-sm" data-action="prompt-cancel" data-booking-id="${escapeHtml(booking.id)}">
          Cancel
        </button>
      </div>
    </div>
  `;
}

function renderInstructorSchedule(state) {
  const role = state.auth?.role || "guest";
  const canManage = Boolean(state.auth?.canManageSchedule);
  const campus = getSelectedCampus(state);
  const inst = getSelectedInstructor(state);
  const cls = getSelectedClass(state);

  const classTabsHtml =
    role !== "student" && inst.classes.length > 1
      ? `
      <div class="subtabs-bar">
        <div class="subtabs-group" role="tablist" aria-label="Instructor Class Tabs">
          ${inst.classes
            .map((c, idx) => {
              const active = c.id === cls.id ? "active" : "";
              const dotClass = idx === 0 ? "" : "amber";
              return `
                <button
                  type="button"
                  role="tab"
                  aria-selected="${c.id === cls.id ? "true" : "false"}"
                  class="subtab-btn ${active}"
                  data-action="select-class"
                  data-class-id="${escapeHtml(c.id)}"
                >
                  <span class="subtab-dot ${dotClass}"></span>
                  <span>Tab ${idx + 1}: <strong class="tabular">${escapeHtml(c.label)}</strong></span>
                </button>
              `;
            })
            .join("")}
        </div>
        <div class="subtabs-group">
          <span style="font-size:11.5px;font-weight:700;color:var(--text-muted);padding:0 6px;">1 active slot/student · 10, 15, or 20 min (set by instructor) · Extras queue below</span>
        </div>
      </div>
    `
      : `
      <div class="subtabs-bar">
        <div class="subtabs-group">
          <span class="subtab-single-badge">
            <span>🩺 ${role === "student" ? "Your Class Session:" : "Single Class Session:"}</span>
            <span class="tabular">${escapeHtml(cls.label)}</span>
          </span>
        </div>
        <div class="subtabs-group">
          <span style="font-size:11.5px;font-weight:600;color:var(--text-muted);padding:0 6px;">${escapeHtml(campus.name)} Campus · ${state.settings.stationsPerSlot} ${state.settings.stationsPerSlot === 1 ? "student/slot" : "stations/slot"} · 10, 15, or 20 min (set by instructor) · Extras queue below</span>
        </div>
      </div>
    `;

  const dayBookings = getDayBookings(state, state.selectedDate);
  const allDayBookings = getAllDayBookingsUnfiltered(state, state.selectedDate);
  const regularAll = allDayBookings.filter((b) => !b.isExtra && !b.isMeeting);
  const regularVisible = dayBookings.filter((b) => !b.isExtra && !b.isMeeting);
  const extrasAll = allDayBookings
    .filter((b) => b.isExtra)
    .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  const extraPositionMap = new Map(extrasAll.map((b, i) => [b.id, i + 1]));
  const extrasVisible = dayBookings
    .filter((b) => b.isExtra)
    .sort((a, b) => (extraPositionMap.get(a.id) || 0) - (extraPositionMap.get(b.id) || 0));
  const meetingsAll = allDayBookings
    .filter((b) => b.isMeeting)
    .sort((a, b) => String(a.timeSlot || "").localeCompare(String(b.timeSlot || "")) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  const meetingsVisible = dayBookings
    .filter((b) => b.isMeeting)
    .sort((a, b) => String(a.timeSlot || "").localeCompare(String(b.timeSlot || "")) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")));

  const dayBlocks = getDayBlocks(state, state.selectedDate);
  const fullDayBlock = dayBlocks.find((b) => b.isFullDay);
  const slotBlockMap = new Map(dayBlocks.filter((b) => !b.isFullDay).map((b) => [b.timeSlot, b]));

  // Same-day only booking rule!
  const isDateBookable = state.selectedDate === state.today;
  const isPastDate = state.selectedDate < state.today;
  const isFutureDate = state.selectedDate > state.today;
  const canBlockDate =
    canManage && state.selectedDate >= state.today && state.selectedDate <= (state.maxBlockDate || state.today);

  const allSlots = buildScheduleRows(cls, regularAll, dayBlocks, state.settings.stationsPerSlot);

  const slotsHtml = allSlots
    .map((slot, index) => {
      // Regular bookings that START at this slot
      const startingAll = regularAll.filter((b) => b.timeSlot === slot.timeSlot);
      const startingVisible = regularVisible.filter((b) => b.timeSlot === slot.timeSlot);

      // Continuing bookings from an earlier slot that overlap this row's start tick (mainly in multi-station mode)
      const rowTicks = getCoveredTicks(slot.timeSlot, slot.durationMinutes || 10);
      const continuingAll = slot.isDynamic
        ? []
        : regularAll.filter(
            (b) =>
              b.timeSlot !== slot.timeSlot &&
              getCoveredTicks(b.timeSlot, b.durationMinutes || 10).some((tk) => rowTicks.includes(tk))
          );
      const continuingVisible = slot.isDynamic
        ? []
        : regularVisible.filter(
            (b) =>
              b.timeSlot !== slot.timeSlot &&
              getCoveredTicks(b.timeSlot, b.durationMinutes || 10).some((tk) => rowTicks.includes(tk))
          );

      const totalOccupiedInSlot = startingAll.length + continuingAll.length;
      const slotBlock = fullDayBlock || slot.slotBlock || slotBlockMap.get(slot.timeSlot) || null;
      const openCount = slotBlock ? 0 : Math.max(0, state.settings.stationsPerSlot - totalOccupiedInSlot);
      const numLabel = String(index + 1).padStart(2, "0");

      const headerVariant = slotBlock ? "blocked" : index % 2 === 1 ? "purple" : "";
      const capLabel = slotBlock
        ? `⛔ Blocked (${slotBlock.reason})`
        : state.settings.stationsPerSlot === 1
        ? openCount === 0
          ? `Booked (${startingAll[0] ? `${normalizeDuration(startingAll[0].durationMinutes)} min` : `${totalOccupiedInSlot}/1`})`
          : "1 slot open"
        : openCount === 0
        ? `Full (${totalOccupiedInSlot}/${state.settings.stationsPerSlot})`
        : `${openCount} of ${state.settings.stationsPerSlot} stations open`;

      const canQuickBlockSlot =
        !fullDayBlock &&
        canBlockDate &&
        generateClassSlots(cls).some((s) => s.timeSlot === slot.timeSlot);
      const quickBlockBtn =
        canQuickBlockSlot
          ? slotBlock
            ? `<button type="button" class="btn btn-white btn-sm" data-action="unblock-time" data-block-id="${escapeHtml(slotBlock.id)}">Unblock</button>`
            : `<button type="button" class="btn btn-white btn-sm" data-action="open-block-modal" data-time-slot="${escapeHtml(slot.timeSlot)}">Block Slot</button>`
          : "";

      let cardsInner = "";

      if (slotBlock && startingVisible.length === 0 && continuingVisible.length === 0) {
        cardsInner = `
          <div class="blocked-slot-box">
            <div>
              <strong>⛔ Lab Unavailable — ${escapeHtml(slotBlock.reason)}</strong>
              ${slotBlock.notes ? `<div style="font-size:12px;margin-top:2px;">${escapeHtml(slotBlock.notes)}</div>` : ""}
            </div>
            ${
              canManage && !fullDayBlock
                ? `<button type="button" class="btn btn-white btn-sm" data-action="unblock-time" data-block-id="${escapeHtml(slotBlock.id)}">Unblock Slot</button>`
                : ""
            }
          </div>
        `;
      } else {
        const contCards = continuingVisible.map((b) => renderContinuationCard(b)).join("");
        const apptCards = startingVisible.map((b) => renderAppointmentCard(b, canManage, isDateBookable)).join("");

        let openCards = "";
        if (!state.searchQuery.trim() && !slotBlock && openCount > 0) {
          const fitHint =
            slot.maxAvailableDuration >= 20
              ? "10, 15, or 20 min"
              : slot.maxAvailableDuration >= 15
              ? "10 or 15 min"
              : "10 min only";
          for (let i = 0; i < openCount; i++) {
            if (isDateBookable) {
              openCards += `
                <button type="button" class="open-slot-card" data-action="open-booking-drawer" data-time-slot="${escapeHtml(slot.timeSlot)}">
                  <span>+ Book Lab Appointment</span>
                  <span class="open-sub">${state.settings.stationsPerSlot === 1 ? "Open Slot" : "Open Station"} · ${escapeHtml(slot.startLabel)} (${fitHint})</span>
                </button>
              `;
            } else {
              openCards += `
                <div class="open-slot-card past-disabled">
                  <span>${isPastDate ? "Past Date (Read-Only)" : `Same-Day Booking Only (Opens ${escapeHtml(state.selectedDate)})`}</span>
                </div>
              `;
            }
          }
        }

        const blockWarning = slotBlock
          ? `
            <div class="blocked-slot-box">
              <strong>⛔ Blocked (${escapeHtml(slotBlock.reason)})</strong> — New bookings are disabled; existing booking(s) shown below.
            </div>
          `
          : "";

        cardsInner =
          blockWarning +
          contCards +
          apptCards +
          openCards +
          (!contCards && !apptCards && !openCards && !blockWarning
            ? `<div style="grid-column:1/-1;color:var(--text-muted);font-size:12px;">No matching bookings in this time slot.</div>`
            : "");
      }

      return `
        <section class="ehr-card">
          <div class="ehr-card-header ${headerVariant}">
            <div class="ehr-card-title-group">
              <span class="sec-num-badge">${numLabel}</span>
              <span class="ehr-card-title tabular">${escapeHtml(slot.label)}</span>
              ${slot.isOffGrid ? `<span class="shift-badge">Legacy slot</span>` : ""}
            </div>
            <div class="ehr-card-right">
              <span style="font-weight:700;">${escapeHtml(capLabel)}</span>
              ${quickBlockBtn}
            </div>
          </div>
          <div class="ehr-card-body">
            <div class="slot-stations-grid">
              ${cardsInner}
            </div>
          </div>
        </section>
      `;
    })
    .join("");

  const extrasCardsHtml =
    extrasVisible.length > 0
      ? extrasVisible
          .map((b) =>
            renderExtraQueueCard(b, extraPositionMap.get(b.id) || 1, canManage, isDateBookable)
          )
          .join("")
      : state.searchQuery.trim()
      ? `<div style="grid-column:1/-1;color:var(--text-muted);font-size:12.5px;">No matching students in the Extras Sign-Up queue.</div>`
      : isDateBookable && !fullDayBlock
      ? `
        <button type="button" class="open-slot-card" style="grid-column:1/-1;" data-action="open-extras-drawer">
          <span>+ Join Extras Sign-Up Queue</span>
          <span class="open-sub">Available once your first procedure today is marked Completed (or if all regular slots are full)</span>
        </button>
      `
      : `<div style="grid-column:1/-1;color:var(--text-muted);font-size:12.5px;">No students signed up for Extras on this date.</div>`;

  const meetingsCardsHtml =
    meetingsVisible.length > 0
      ? meetingsVisible
          .map((b) => renderInstructorMeetingCard(b, canManage, isDateBookable))
          .join("")
      : state.searchQuery.trim()
      ? `<div style="grid-column:1/-1;color:var(--text-muted);font-size:12.5px;">No matching students in the Meet with Instructor list.</div>`
      : isDateBookable && !fullDayBlock
      ? `
        <button type="button" class="open-slot-card meeting-open-card" style="grid-column:1/-1;" data-action="open-meeting-drawer">
          <span>+ Sign Up to Meet with ${escapeHtml(inst.name)}</span>
          <span class="open-sub">Schedule a 10- or 20-minute 1-on-1 check-in today (separate from your clinical lab procedure slot)</span>
        </button>
      `
      : `<div style="grid-column:1/-1;color:var(--text-muted);font-size:12.5px;">No instructor meetings scheduled on this date.</div>`;

  return `
    ${classTabsHtml}

    <div class="page-header-row">
      <div class="page-title-wrap">
        <h1 class="page-title">${escapeHtml(inst.name)} — Clinical Lab Schedule</h1>
        <span class="page-subtitle">${escapeHtml(campus.name)} Campus · ${escapeHtml(formatLongDate(state.selectedDate))}</span>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-white" data-action="scroll-to-meetings">
          💬 Meet Instructor (${meetingsAll.length})
        </button>
        <button type="button" class="btn btn-white" data-action="scroll-to-extras">
          ⚡ Extras Queue (${extrasAll.length})
        </button>
        ${
          canManage
            ? `
          <button type="button" class="btn btn-white" data-action="open-procedure-times">
            ⏱ Procedure &amp; Practice Times${(state.customProcedureDurationCount || 0) + (state.customPracticeDurationCount || 0) > 0 ? ` (${(state.customProcedureDurationCount || 0) + (state.customPracticeDurationCount || 0)})` : ""}
          </button>
          <button type="button" class="btn btn-white" data-action="open-instructor-share">
            📋 Student Link &amp; Code
          </button>
          <button type="button" class="btn btn-purple" data-action="open-block-modal">
            Block Lab Time
          </button>
          <button type="button" class="btn btn-white" data-action="open-roster-modal">
            🖨 Print / Export Roster
          </button>
        `
            : ""
        }
        <button
          type="button"
          class="btn btn-green"
          data-action="open-booking-drawer"
          ${!isDateBookable || fullDayBlock ? "disabled" : ""}
        >
          + Book Lab Slot
        </button>
      </div>
    </div>

    ${role !== "student" ? renderDatePickerBar(state) : ""}

    ${
      fullDayBlock
        ? `
      <div class="info-banner danger">
        <div>
          <strong>⛔ Full Class Day Blocked (${escapeHtml(fullDayBlock.reason)}):</strong>
          ${fullDayBlock.notes ? escapeHtml(fullDayBlock.notes) : "Students cannot book lab appointments on this date."}
        </div>
        ${
          canManage
            ? `<button type="button" class="btn btn-white btn-sm" data-action="unblock-time" data-block-id="${escapeHtml(fullDayBlock.id)}">Unblock Full Day</button>`
            : ""
        }
      </div>
    `
        : isFutureDate
        ? `
      <div class="info-banner">
        <div><strong>Same-Day Booking Only:</strong> Students can only schedule lab appointments on the day of their lab session (<strong>${escapeHtml(formatLongDate(state.today))}</strong>). Instructors may still pre-block future exam or holiday dates.</div>
        <button type="button" class="btn btn-blue btn-sm" data-action="goto-today">Go to Today</button>
      </div>
    `
        : isPastDate
        ? `
      <div class="info-banner">
        <div><strong>Historical Record (Read-Only):</strong> Past dates within the 90-day rolling retention window are viewable for attendance and roster printing.</div>
        <button type="button" class="btn btn-blue btn-sm" data-action="goto-today">Go to Today</button>
      </div>
    `
        : ""
    }

    <div class="slots-stack">
      ${slotsHtml}
    </div>

    <section id="extrasQueueSection" class="ehr-card extras-section">
      <div class="ehr-card-header">
        <div class="ehr-card-title-group">
          <span class="sec-num-badge">EXTRAS</span>
          <span class="ehr-card-title">Extras Sign-Up Queue (Standby / Additional Procedures)</span>
        </div>
        <div class="ehr-card-right">
          <span class="tabular" style="font-weight:700;color:var(--mtech-maroon);">${extrasAll.length} in queue</span>
          <button
            type="button"
            class="btn btn-purple btn-sm"
            data-action="open-extras-drawer"
            ${!isDateBookable || fullDayBlock ? "disabled" : ""}
          >
            + Join Extras Sign-Up
          </button>
        </div>
      </div>
      <div class="ehr-card-body" style="display:flex;flex-direction:column;gap:10px;">
        <div class="info-banner">
          <div>
            <strong>Extras Sign-Up Rule:</strong> If class is moving quickly after everyone has signed up for one slot, students may join this standby queue for an additional procedure. You <strong>cannot</strong> sign up for a second slot or join Extras until your first procedure is marked <strong>Completed</strong>.
          </div>
        </div>
        <div class="extras-queue-grid">
          ${extrasCardsHtml}
        </div>
      </div>
    </section>

    <section id="instructorMeetingsSection" class="ehr-card meetings-section">
      <div class="ehr-card-header purple">
        <div class="ehr-card-title-group">
          <span class="sec-num-badge">1-ON-1</span>
          <span class="ehr-card-title">Meet with Instructor (${escapeHtml(inst.name)})</span>
        </div>
        <div class="ehr-card-right">
          <span class="tabular" style="font-weight:700;color:#1e3a5f;">${meetingsAll.length} scheduled</span>
          <button
            type="button"
            class="btn btn-blue btn-sm"
            data-action="open-meeting-drawer"
            ${!isDateBookable || fullDayBlock ? "disabled" : ""}
          >
            + Meet with Instructor
          </button>
        </div>
      </div>
      <div class="ehr-card-body" style="display:flex;flex-direction:column;gap:10px;">
        <div class="info-banner meeting-banner">
          <div>
            <strong>1-on-1 Instructor Meetings:</strong> Sign up for a 10- or 20-minute time to meet with <strong>${escapeHtml(inst.name)}</strong> today. Kept separate from clinical lab procedure slots — students may schedule <strong>1 instructor meeting in addition to</strong> their scheduled lab procedure.
          </div>
        </div>
        <div class="extras-queue-grid">
          ${meetingsCardsHtml}
        </div>
      </div>
    </section>
  `;
}

export function renderMainWorkspace(state) {
  const role = state.auth?.role || "guest";
  if (role === "guest") {
    return renderPortalEntry(state);
  }
  if (role === "coordinator" && state.coordinatorView === "all-signups") {
    return renderCoordinatorAllSignUps(state);
  }
  const inst = getSelectedInstructor(state);
  if (!inst) {
    return renderProviderSelection(state);
  }
  return renderInstructorSchedule(state);
}

/* ---------------- 5. Sticky Bottom Bar ---------------- */

export function renderBottomBar(state) {
  const role = state.auth?.role || "guest";
  const inst = getSelectedInstructor(state);
  const cls = getSelectedClass(state);
  const fullDayBlock = inst && cls ? getDayBlocks(state, state.selectedDate).find((b) => b.isFullDay) : null;
  const isDateBookable = state.selectedDate === state.today;
  const extrasCount =
    inst && cls
      ? getAllDayBookingsUnfiltered(state, state.selectedDate).filter((b) => b.isExtra).length
      : 0;
  const meetingsCount =
    inst && cls
      ? getAllDayBookingsUnfiltered(state, state.selectedDate).filter((b) => b.isMeeting).length
      : 0;

  if (role === "guest") {
    return `
      <div class="bottom-group">
        <span style="font-size:12px;color:var(--text-muted);font-weight:600;">
          MTECH Medical Assisting · Private Class &amp; Instructor Portal
        </span>
      </div>
      <div class="bottom-group">
        <button type="button" class="btn btn-purple" data-action="open-pin-auth">
          🔒 ${state.settings.pinConfigured ? "Coordinator Login" : "Set Coordinator PIN"}
        </button>
      </div>
    `;
  }

  if (role === "student") {
    return `
      <div class="bottom-group">
        <button type="button" class="btn btn-white" data-action="leave-student-view">
          ← Switch Class Code
        </button>
      </div>
      <div class="bottom-group">
        <button type="button" class="btn btn-white" data-action="open-meeting-drawer" ${!isDateBookable || fullDayBlock ? "disabled" : ""}>
          💬 Meet Instructor (${meetingsCount})
        </button>
        <button type="button" class="btn btn-white" data-action="open-extras-drawer" ${!isDateBookable || fullDayBlock ? "disabled" : ""}>
          ⚡ Extras Sign-Up (${extrasCount})
        </button>
        <button type="button" class="btn btn-green" data-action="open-booking-drawer" ${!isDateBookable || fullDayBlock ? "disabled" : ""}>
          ✓ Book Lab Appointment
        </button>
      </div>
    `;
  }

  if (role === "instructor") {
    return `
      <div class="bottom-group">
        <button type="button" class="btn btn-white" data-action="open-procedure-times">
          ⏱ Procedure &amp; Practice Times
        </button>
        <button type="button" class="btn btn-white" data-action="open-instructor-share">
          📋 Student Link &amp; Code
        </button>
        <button type="button" class="btn btn-purple" data-action="open-block-modal">
          Block Lab Time
        </button>
      </div>
      <div class="bottom-group">
        <button type="button" class="btn btn-white" data-action="open-roster-modal">
          Print / Save as PDF
        </button>
        <button type="button" class="btn btn-white" data-action="open-meeting-drawer" ${!isDateBookable || fullDayBlock ? "disabled" : ""}>
          💬 Meet Instructor (${meetingsCount})
        </button>
        <button type="button" class="btn btn-white" data-action="open-extras-drawer" ${!isDateBookable || fullDayBlock ? "disabled" : ""}>
          ⚡ Extras Sign-Up (${extrasCount})
        </button>
        <button type="button" class="btn btn-green" data-action="open-booking-drawer" ${!isDateBookable || fullDayBlock ? "disabled" : ""}>
          ✓ Book Lab Appointment
        </button>
      </div>
    `;
  }

  // Coordinator bottom bar
  const inReport = state.coordinatorView === "all-signups";
  return `
    <div class="bottom-group">
      <button type="button" class="btn ${inReport ? "btn-purple" : "btn-white"}" data-action="open-coordinator-report">
        📊 3-Month All Sign-Ups
      </button>
      <button type="button" class="btn btn-white" data-action="open-share-links">
        🔗 Share Links &amp; Codes
      </button>
      <button type="button" class="btn btn-white" data-action="open-edit-instructors">
        Edit Instructors
      </button>
      <button type="button" class="btn btn-white" data-action="open-lab-settings">
        Lab Settings
      </button>
      ${
        !inReport && inst
          ? `<button type="button" class="btn btn-white" data-action="open-procedure-times">⏱ Procedure &amp; Practice Times</button><button type="button" class="btn btn-purple" data-action="open-block-modal">Block Lab Time</button>`
          : ""
      }
    </div>
    <div class="bottom-group">
      ${
        inReport
          ? `
        <button type="button" class="btn btn-white" data-action="export-coordinator-csv">⬇ Export 3-Month CSV</button>
        <button type="button" class="btn btn-green" data-action="print-coordinator-report">🖨 Print / Save PDF</button>
      `
          : inst
          ? `
        <button type="button" class="btn btn-white" data-action="open-roster-modal">
          Print / Save as PDF
        </button>
        <button type="button" class="btn btn-white" data-action="open-meeting-drawer" ${!isDateBookable || fullDayBlock ? "disabled" : ""}>
          💬 Meet Instructor (${meetingsCount})
        </button>
        <button type="button" class="btn btn-white" data-action="open-extras-drawer" ${!isDateBookable || fullDayBlock ? "disabled" : ""}>
          ⚡ Extras Sign-Up (${extrasCount})
        </button>
        <button type="button" class="btn btn-green" data-action="open-booking-drawer" ${!isDateBookable || fullDayBlock ? "disabled" : ""}>
          ✓ Book Lab Appointment
        </button>
      `
          : `
        <span style="font-size:12px;color:var(--text-muted);font-weight:600;">
          Select an instructor card above or open 3-Month All Sign-Ups
        </span>
      `
      }
    </div>
  `;
}
