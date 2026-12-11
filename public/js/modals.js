/**
 * Patient-style intake drawer (same-day + 10/20-min procedure length),
 * Instructor modals, and Print Roster renderers
 */

import {
  VISIT_REASONS,
  MEETING_TOPICS,
  MEETING_STATION,
  STATIONS,
  EXTRA_STATIONS,
  BLOCK_REASONS,
  NO_SHOW_QUICK_REASONS,
  getSuggestedDuration,
} from "./config.js";
import {
  escapeHtml,
  formatLongDate,
  generateClassSlots,
  formatSlotRange,
  formatTime12h,
  getCoveredSlots,
  canFitDurationInClass,
} from "./dateSlots.js";
import { getSelectedCampus, getSelectedInstructor, getSelectedClass } from "./renderers.js";

function getAllDayBookingsUnfiltered(state, date = state.selectedDate) {
  return state.bookings.filter((b) => b.date === date);
}

function getDayBlocks(state, date = state.selectedDate) {
  return state.blockedTimes.filter((bt) => bt.date === date);
}

export function filterProcedures(query) {
  const tokens = String(query || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return VISIT_REASONS;
  return VISIT_REASONS.filter((proc) => {
    const lower = proc.toLowerCase();
    return tokens.every((t) => lower.includes(t));
  });
}

export function renderProcedureDropdownItems(query, selectedReason, filtering = false, activeIndex = -1) {
  const trimmed = String(query || "").trim();
  const effectiveQuery = filtering ? trimmed : "";
  const matches = filterProcedures(effectiveQuery);
  const countLabel = effectiveQuery
    ? `${matches.length} matching procedure${matches.length === 1 ? "" : "s"}`
    : `All ${VISIT_REASONS.length} procedures · Type to search or scroll`;

  const optionHtml = matches
    .map((proc, idx) => {
      const typ = getSuggestedDuration(proc);
      const isSelected = proc === selectedReason;
      const isActive = idx === activeIndex;
      return `
        <button
          type="button"
          class="procedure-option ${isSelected ? "selected" : ""} ${isActive ? "active" : ""}"
          role="option"
          aria-selected="${isSelected ? "true" : "false"}"
          data-action="select-procedure"
          data-value="${escapeHtml(proc)}"
          data-index="${idx}"
        >
          <span class="procedure-option-name">${escapeHtml(proc)}</span>
          <span class="procedure-option-meta">
            <span class="procedure-dur-chip">${typ}m</span>
            ${isSelected ? `<span class="procedure-check">✓</span>` : ""}
          </span>
        </button>
      `;
    })
    .join("");

  const exactMatch = trimmed
    ? VISIT_REASONS.some((p) => p.toLowerCase() === trimmed.toLowerCase())
    : true;
  const customFallbackHtml =
    effectiveQuery && !exactMatch
      ? `
        <button
          type="button"
          class="procedure-option procedure-option-custom ${activeIndex === matches.length ? "active" : ""}"
          role="option"
          data-action="select-procedure-other"
          data-custom="${escapeHtml(trimmed)}"
          data-index="${matches.length}"
        >
          <span class="procedure-option-name">+ Use "<strong>${escapeHtml(trimmed)}</strong>" under Other</span>
          <span class="procedure-option-meta"><span class="procedure-dur-chip">Custom</span></span>
        </button>
      `
      : "";

  const emptyNote =
    matches.length === 0
      ? `<div class="procedure-empty-hint">No listed procedure matches "${escapeHtml(trimmed)}".</div>`
      : "";

  return `
    <div class="procedure-dropdown-header">${escapeHtml(countLabel)}</div>
    <div class="procedure-dropdown-list" role="listbox">
      ${emptyNote}
      ${optionHtml}
      ${customFallbackHtml}
    </div>
  `;
}

/* ---------------- 6. Patient-Style Intake Slide-Over Drawer ---------------- */

export function renderIntakeDrawer(state) {
  const d = state.drawer;
  if (!d) return "";

  const inst = getSelectedInstructor(state);
  const cls = getSelectedClass(state);
  if (!inst || !cls) return "";
  const campus = getSelectedCampus(state);

  const isMeeting = Boolean(d.isMeeting);
  const isExtra = isMeeting ? false : Boolean(d.isExtra);
  const slots = generateClassSlots(cls);
  const selectedSlot = isExtra ? "EXTRA" : (d.timeSlot || slots[0]?.timeSlot || cls.startTime);
  const selectedDate = state.today; // Strictly same-day booking!

  const dayBookings = state.bookings.filter(
    (b) =>
      b.classId === cls.id &&
      b.date === selectedDate &&
      (isMeeting ? Boolean(b.isMeeting) : !b.isExtra && !b.isMeeting) &&
      b.id !== d.editingId
  );
  const dayExtrasCount = state.bookings.filter(
    (b) => b.classId === cls.id && b.date === selectedDate && b.isExtra
  ).length;
  const dayBlocks = state.blockedTimes.filter(
    (bt) => bt.classId === cls.id && bt.date === selectedDate
  );

  function getSlotOccupancy(slotHHMM) {
    const isBlocked = dayBlocks.some((bt) => bt.isFullDay || bt.timeSlot === slotHHMM);
    const overlapping = dayBookings.filter((b) =>
      getCoveredSlots(b.timeSlot, b.durationMinutes || 10).includes(slotHHMM)
    );
    const takenStations = new Set(overlapping.map((b) => b.station));
    const slotCap = isMeeting ? 1 : state.settings.stationsPerSlot;
    return {
      isBlocked,
      count: overlapping.length,
      takenStations,
      isFull: overlapping.length >= slotCap,
    };
  }

  let canBook20 = true;
  let durationDisabledReason = "";
  let durationMinutes = Number(d.durationMinutes) === 20 ? 20 : 10;
  let occupiedStations = new Set();
  let slotOptions = "";
  let previewRange = "";

  if (!isExtra) {
    // Check if 20 minutes can fit starting at selectedSlot
    const fits20InClass = canFitDurationInClass(cls, selectedSlot, 20);
    const covered20 = getCoveredSlots(selectedSlot, 20);
    const secondSlotOcc = fits20InClass ? getSlotOccupancy(covered20[1]) : null;
    canBook20 =
      fits20InClass && secondSlotOcc && !secondSlotOcc.isBlocked && !secondSlotOcc.isFull;

    if (!fits20InClass) durationDisabledReason = `Class ends at ${formatTime12h(cls.endTime)}`;
    else if (secondSlotOcc?.isBlocked) durationDisabledReason = `${formatTime12h(covered20[1])} is blocked`;
    else if (secondSlotOcc?.isFull) durationDisabledReason = `${formatTime12h(covered20[1])} is full`;

    if (durationMinutes === 20 && !canBook20) {
      durationMinutes = 10;
    }

    // Occupied stations across ALL covered 10-minute slots for the chosen duration
    const activeCovered = getCoveredSlots(selectedSlot, durationMinutes);
    for (const s of activeCovered) {
      const occ = getSlotOccupancy(s);
      for (const st of occ.takenStations) occupiedStations.add(st);
    }

    slotOptions = slots
      .map((s) => {
        const occ = getSlotOccupancy(s.timeSlot);
        const slotCap = isMeeting ? 1 : state.settings.stationsPerSlot;
        const suffix = occ.isBlocked
          ? " — BLOCKED"
          : occ.isFull
          ? isMeeting
            ? " — BOOKED"
            : " — FULL"
          : isMeeting
          ? " (Open)"
          : ` (${slotCap - occ.count} open)`;
        return `<option value="${escapeHtml(s.timeSlot)}" ${s.timeSlot === selectedSlot ? "selected" : ""} ${occ.isBlocked || (isMeeting && occ.isFull) ? "disabled" : ""}>${escapeHtml(s.startLabel)}${suffix}</option>`;
      })
      .join("");

    previewRange = formatSlotRange(selectedSlot, durationMinutes);
  }

  const stationList = isMeeting ? [MEETING_STATION] : isExtra ? EXTRA_STATIONS : STATIONS;
  let chosenStation = isMeeting ? MEETING_STATION : d.station;
  if (!isMeeting && (!chosenStation || !stationList.includes(chosenStation) || (!isExtra && occupiedStations.has(chosenStation)))) {
    chosenStation = stationList.find((st) => isExtra || !occupiedStations.has(st)) || stationList[0];
  }

  const reasonList = isMeeting ? MEETING_TOPICS : VISIT_REASONS;
  const suggested = d.visitReason ? getSuggestedDuration(d.visitReason) : null;
  const isEditing = Boolean(d.editingId);
  const nextQueuePos = dayExtrasCount + 1;

  const drawerTitle = isMeeting
    ? isEditing
      ? "Reschedule Instructor Meeting"
      : "Schedule Meeting with Instructor"
    : isExtra
    ? isEditing
      ? "Edit Extras Sign-Up"
      : "Join Extras Sign-Up Queue"
    : isEditing
    ? "Reschedule Lab Appointment"
    : "Book Lab Appointment";

  const submitLabel = d.submitting
    ? "Saving..."
    : isMeeting
    ? isEditing
      ? "✓ Save Meeting Time"
      : `✓ Schedule Meeting (${durationMinutes} min)`
    : isExtra
    ? isEditing
      ? "✓ Save Extras Entry"
      : `✓ Join Extras Queue (${durationMinutes} min)`
    : isEditing
    ? "✓ Save Reschedule"
    : `✓ Confirm (${durationMinutes} min)`;

  return `
    <div class="drawer-header">
      <div>
        <h2 id="drawerTitle">${drawerTitle}</h2>
        <div class="drawer-header-sub">${escapeHtml(campus.name)} Campus · ${escapeHtml(inst.name)} · ${escapeHtml(cls.label)}</div>
      </div>
      <button type="button" class="close-icon-btn" data-action="close-drawer" aria-label="Close drawer">✕</button>
    </div>

    <form id="intakeForm" class="drawer-body" data-action="submit-booking">
      ${d.error ? `<div class="form-error">${escapeHtml(d.error)}</div>` : ""}

      <div class="ehr-card">
        <div class="ehr-card-header">
          <div class="ehr-card-title-group">
            <span class="sec-num-badge">01</span>
            <span class="ehr-card-title">${isMeeting ? "Student &amp; 1-on-1 Meeting Time" : isExtra ? "Student &amp; Extras Standby Details" : "Student &amp; Same-Day Slot Details"}</span>
          </div>
          <span style="font-size:11.5px;color:#dc2626;font-weight:700;">* Required fields</span>
        </div>
        <div class="ehr-card-body">
          ${
            isMeeting
              ? `
            <div class="info-banner meeting-banner" style="margin-bottom:10px;">
              <div>
                <strong>Separate from Lab Slots:</strong> Students may sign up for <strong>1 instructor meeting</strong> today in addition to their scheduled clinical lab procedure.
              </div>
            </div>
          `
              : isExtra
              ? `
            <div class="info-banner" style="margin-bottom:10px;">
              <div>
                <strong>Completion Gate:</strong> Students may only join the Extras queue after their first procedure today is marked <strong>Completed</strong> (or if all regular time slots are full).
              </div>
            </div>
          `
              : ""
          }

          <div class="form-field">
            <label class="form-label" for="intakeStudentName">Student Full Name <span class="req-star">*</span></label>
            <input
              id="intakeStudentName"
              name="studentName"
              type="text"
              class="form-input"
              required
              maxlength="120"
              placeholder="e.g., Jordan Example"
              value="${escapeHtml(d.studentName || "")}"
            />
            ${
              isMeeting
                ? `<span class="form-help">1 active instructor meeting per student (does not block your lab procedure slot).</span>`
                : !isExtra
                ? `<span class="form-help">1 active procedure per student — first procedure must be Completed before booking another or joining Extras.</span>`
                : `<span class="form-help">Enter the same full name used on your completed first procedure.</span>`
            }
          </div>

          <div class="form-grid-2">
            <div class="form-field">
              <label class="form-label">Appointment Date</label>
              <input type="hidden" name="date" value="${escapeHtml(selectedDate)}" />
              <div class="same-day-readonly-box tabular">📅 Today · ${escapeHtml(selectedDate)}</div>
              <span class="form-help">Same-day booking only</span>
            </div>

            ${
              isExtra
                ? `
              <div class="form-field">
                <label class="form-label">Standby Queue Position</label>
                <input type="hidden" name="timeSlot" value="EXTRA" />
                <div class="same-day-readonly-box tabular">⚡ ${isEditing ? "Extras Standby Queue" : `Next Standby Position (#${nextQueuePos})`}</div>
                <span class="form-help">Called in order as time allows</span>
              </div>
            `
                : `
              <div class="form-field">
                <label class="form-label" for="intakeTimeSlot">Start Time <span class="req-star">*</span></label>
                <select
                  id="intakeTimeSlot"
                  name="timeSlot"
                  class="form-select"
                  required
                  data-action="drawer-field-change"
                >
                  ${slotOptions}
                </select>
                <span class="form-help tabular">Reserved: ${escapeHtml(previewRange)}</span>
              </div>
            `
            }
          </div>

          <div class="form-field">
            <label class="form-label">
              Appointment Duration <span class="req-star">*</span>
              ${suggested ? `<span style="font-weight:500;color:var(--mtech-maroon);margin-left:6px;">(Typical for ${escapeHtml(d.visitReason)}: ${suggested} min)</span>` : ""}
            </label>
            <div class="duration-radio-grid">
              <label class="station-option ${durationMinutes === 10 ? "selected" : ""}">
                <input
                  type="radio"
                  name="durationMinutes"
                  value="10"
                  ${durationMinutes === 10 ? "checked" : ""}
                  data-action="drawer-duration-change"
                />
                <span>⏱ 10 Minutes</span>
                <span style="font-size:10.5px;font-weight:500;color:var(--text-muted);">${isMeeting ? "Quick check-in (1 block)" : "Quick procedure (1 block)"}</span>
              </label>

              <label class="station-option ${durationMinutes === 20 ? "selected" : ""} ${!canBook20 ? "occupied" : ""}">
                <input
                  type="radio"
                  name="durationMinutes"
                  value="20"
                  ${durationMinutes === 20 ? "checked" : ""}
                  ${!canBook20 ? "disabled" : ""}
                  data-action="drawer-duration-change"
                />
                <span>⏱ 20 Minutes</span>
                <span style="font-size:10.5px;font-weight:500;color:${!canBook20 ? "#b91c1c" : "var(--text-muted)"};">
                  ${!canBook20 ? escapeHtml(durationDisabledReason) : isMeeting ? "Extended advising (2 blocks)" : "Extended procedure (2 blocks)"}
                </span>
              </label>
            </div>
          </div>

          ${
            isMeeting
              ? `
            <div class="form-field">
              <label class="form-label">Meeting Location</label>
              <input type="hidden" name="station" value="${escapeHtml(MEETING_STATION)}" />
              <div class="same-day-readonly-box">💬 ${escapeHtml(MEETING_STATION)} · ${escapeHtml(inst.name)}</div>
              <span class="form-help">Does not occupy clinical exam rooms or phlebotomy stations</span>
            </div>
          `
              : `
            <div class="form-field">
              <label class="form-label">${isExtra ? "Preferred Station / Exam Room" : "Station / Exam Room"} <span class="req-star">*</span></label>
              <div class="station-radio-grid ${isExtra ? "four-col" : ""}">
                ${stationList.map((st) => {
                  const occ = !isExtra && occupiedStations.has(st);
                  const sel = !occ && st === chosenStation;
                  return `
                    <label class="station-option ${sel ? "selected" : ""} ${occ ? "occupied" : ""}">
                      <input
                        type="radio"
                        name="station"
                        value="${escapeHtml(st)}"
                        ${sel ? "checked" : ""}
                        ${occ ? "disabled" : ""}
                        data-action="drawer-field-change"
                      />
                      <span>${escapeHtml(st)}</span>
                      <span style="font-size:10.5px;font-weight:600;color:${occ ? "#b91c1c" : "#15803d"};">
                        ${isExtra ? "Standby" : occ ? "Occupied" : "Available"}
                      </span>
                    </label>
                  `;
                }).join("")}
              </div>
            </div>
          `
          }
        </div>
      </div>

      <div class="ehr-card">
        <div class="ehr-card-header purple">
          <div class="ehr-card-title-group">
            <span class="sec-num-badge">02</span>
            <span class="ehr-card-title">${isMeeting ? "Meeting Topic &amp; Discussion Notes" : "Lab Skill &amp; Clinical Notes"}</span>
          </div>
          <span style="font-size:11.5px;color:#3f3f46;font-weight:600;">${isMeeting ? "1-on-1 Topic" : "Intake Reason"}</span>
        </div>
        <div class="ehr-card-body">
          <div class="form-field">
            <label class="form-label" for="${isMeeting ? "intakeVisitReason" : "intakeProcedureSearch"}">${isMeeting ? "Meeting Topic" : "Lab Skill / Procedure"} <span class="req-star">*</span></label>
            ${
              isMeeting
                ? `
              <select
                id="intakeVisitReason"
                name="visitReason"
                class="form-select"
                required
                data-action="drawer-reason-change"
              >
                <option value="">— Select meeting topic —</option>
                ${reasonList.map((r) => {
                  const typ = getSuggestedDuration(r);
                  return `<option value="${escapeHtml(r)}" ${r === d.visitReason ? "selected" : ""}>${escapeHtml(r)} (${typ} min typical)</option>`;
                }).join("")}
              </select>
            `
                : `
              <div class="procedure-combobox ${d.reasonDropdownOpen ? "open" : ""}" id="procedureCombobox">
                <input type="hidden" id="intakeVisitReason" name="visitReason" value="${escapeHtml(d.visitReason || "")}" />
                <div class="procedure-input-wrap">
                  <span class="procedure-search-icon" aria-hidden="true">🔍</span>
                  <input
                    id="intakeProcedureSearch"
                    type="text"
                    class="form-input procedure-search-input ${d.visitReason ? "has-selection" : ""}"
                    autocomplete="off"
                    role="combobox"
                    aria-expanded="${d.reasonDropdownOpen ? "true" : "false"}"
                    aria-controls="procedureDropdown"
                    aria-autocomplete="list"
                    placeholder="Search or select a procedure (e.g., Blood Pressure, ECG, Butterfly)..."
                    value="${escapeHtml(d.reasonFiltering ? (d.reasonQuery || "") : (d.visitReason || d.reasonQuery || ""))}"
                    data-action="procedure-search-input"
                  />
                  <button type="button" id="procedureClearBtn" class="procedure-clear-btn ${d.visitReason || d.reasonQuery ? "" : "hidden"}" data-action="clear-procedure-search" title="Clear selection" aria-label="Clear procedure">✕</button>
                  <button type="button" class="procedure-toggle-btn" data-action="toggle-procedure-dropdown" title="Browse all procedures" aria-label="Toggle procedure list">▾</button>
                </div>
                <div id="procedureDropdown" class="procedure-dropdown ${d.reasonDropdownOpen ? "" : "hidden"}">
                  ${renderProcedureDropdownItems(
                    d.reasonFiltering ? (d.reasonQuery || "") : "",
                    d.visitReason || "",
                    Boolean(d.reasonFiltering),
                    typeof d.reasonActiveIndex === "number" ? d.reasonActiveIndex : -1
                  )}
                </div>
              </div>
              <span class="form-help">
                ${
                  d.visitReason
                    ? `Selected: <strong>${escapeHtml(d.visitReason)}</strong> · Type to search another procedure or click ▾ to browse all ${VISIT_REASONS.length}.`
                    : `Start typing any keyword (e.g., <em>strep</em>, <em>temp</em>, <em>injection</em>, <em>bandage</em>) or click to browse all ${VISIT_REASONS.length} procedures.`
                }
              </span>
            `
            }
          </div>

          ${
            d.visitReason === "Other"
              ? `
            <div class="form-field">
              <label class="form-label" for="intakeCustomReason">${isMeeting ? "Specify Meeting Topic" : "Specify Other Lab Skill"}</label>
              <input
                id="intakeCustomReason"
                name="customReason"
                type="text"
                class="form-input"
                maxlength="120"
                placeholder="${isMeeting ? "e.g., Clinical rotation questions or exam review" : "e.g., Ear Lavage / Snellen Vision Screening"}"
                value="${escapeHtml(d.customReason || "")}"
              />
            </div>
          `
              : ""
          }

          <div class="form-field">
            <label class="form-label" for="intakeNotes">${isMeeting ? "Optional Notes — What would you like to discuss?" : "Optional Notes for Instructor or Lab Assistant"}</label>
            <textarea
              id="intakeNotes"
              name="notes"
              class="form-textarea"
              maxlength="500"
              placeholder="${isMeeting ? "e.g., Questions on venipuncture checklist, reviewing quiz score, or externship hours..." : "e.g., Need partner for blood draw practice, or ready for final skills check-off..."}"
            >${escapeHtml(d.notes || "")}</textarea>
          </div>
        </div>
      </div>
    </form>

    <div class="drawer-footer">
      <button type="button" class="btn btn-white" data-action="close-drawer">Cancel</button>
      <button type="submit" form="intakeForm" class="btn btn-green" ${d.submitting ? "disabled" : ""}>
        ${submitLabel}
      </button>
    </div>
  `;
}

/* ---------------- 7. Centered Modals ---------------- */

export function renderModal(state) {
  const m = state.modal;
  if (!m) return { html: "", sizeClass: "" };

  // A. Program Coordinator Master PIN Setup / Login
  if (m.type === "pin-setup" || m.type === "pin-login") {
    const isSetup = m.type === "pin-setup";
    return {
      sizeClass: "narrow",
      html: `
        <div class="drawer-header">
          <div>
            <h2>${isSetup ? "Set Program Coordinator PIN" : "Program Coordinator Login"}</h2>
            <div class="drawer-header-sub">${isSetup ? "First-time Program Coordinator Master PIN setup" : "Enter Master PIN for all-campus access & 3-month archive"}</div>
          </div>
          <button type="button" class="close-icon-btn" data-action="close-modal">✕</button>
        </div>
        <form id="pinForm" class="modal-body" data-action="${isSetup ? "submit-pin-setup" : "submit-pin-login"}">
          ${m.error ? `<div class="form-error">${escapeHtml(m.error)}</div>` : ""}
          <div class="info-banner">
            <div>
              ${
                isSetup
                  ? "Create a <strong>4 to 8 digit Program Coordinator Master PIN</strong>. It is hashed securely with PBKDF2-SHA256 in Cloudflare D1 and unlocks all 5 campuses, the <strong>3-Month All Sign-Ups</strong> archive, and private link management."
                  : "Program Coordinator access unlocks the <strong>3-Month All Student Sign-Ups</strong> report, <strong>Share Links &amp; Codes</strong>, <strong>Edit Instructors</strong>, and <strong>Lab Settings</strong>."
              }
            </div>
          </div>
          <div class="ehr-card">
            <div class="ehr-card-body">
              <div class="form-field">
                <label class="form-label" for="pinInput">${isSetup ? "Choose Coordinator PIN (4–8 digits)" : "Coordinator Master PIN"} <span class="req-star">*</span></label>
                <input id="pinInput" name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required autocomplete="off" class="form-input tabular" placeholder="Enter 4–8 digit PIN" />
              </div>
              ${
                isSetup
                  ? `
                <div class="form-field">
                  <label class="form-label" for="pinConfirmInput">Confirm Coordinator PIN <span class="req-star">*</span></label>
                  <input id="pinConfirmInput" name="confirmPin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required autocomplete="off" class="form-input tabular" placeholder="Re-enter PIN" />
                </div>
              `
                  : ""
              }
            </div>
          </div>
        </form>
        <div class="drawer-footer">
          <button type="button" class="btn btn-white" data-action="close-modal">Cancel</button>
          <button type="submit" form="pinForm" class="btn btn-purple" ${m.submitting ? "disabled" : ""}>
            ${m.submitting ? "Verifying..." : isSetup ? "✓ Save Master PIN & Unlock" : "🔓 Sign In as Coordinator"}
          </button>
        </div>
      `,
    };
  }

  // B. Edit Instructors Modal
  if (m.type === "edit-instructors") {
    const campusBlocks = state.campuses
      .map((campus, idx) => {
        const list = state.instructors.filter((i) => i.campusId === campus.id);
        return `
          <div class="ehr-card">
            <div class="ehr-card-header ${idx % 2 === 1 ? "purple" : ""}">
              <div class="ehr-card-title-group">
                <span class="sec-num-badge">${String(idx + 1).padStart(2, "0")}</span>
                <span class="ehr-card-title">${escapeHtml(campus.name)} Campus</span>
              </div>
              <span style="font-size:11.5px;color:var(--text-muted);">${list.length} Instructor${list.length === 1 ? "" : "s"}</span>
            </div>
            <div class="ehr-card-body">
              ${list
                .map(
                  (inst) => `
                <div class="form-field">
                  <label class="form-label" for="inst-${escapeHtml(inst.id)}">
                    ${escapeHtml(inst.defaultName)}
                    <span style="font-weight:500;color:var(--text-muted);margin-left:6px;">(${inst.classes.map((c) => c.label).join(" · ")})</span>
                  </label>
                  <input id="inst-${escapeHtml(inst.id)}" name="inst_${escapeHtml(inst.id)}" data-instructor-id="${escapeHtml(inst.id)}" type="text" class="form-input" required maxlength="80" value="${escapeHtml(inst.name)}" />
                </div>
              `
                )
                .join("")}
            </div>
          </div>
        `;
      })
      .join("");

    return {
      sizeClass: "",
      html: `
        <div class="drawer-header">
          <div>
            <h2>Edit Instructors</h2>
            <div class="drawer-header-sub">Rename any instructor across all 5 campuses without losing existing bookings</div>
          </div>
          <button type="button" class="close-icon-btn" data-action="close-modal">✕</button>
        </div>
        <form id="editInstructorsForm" class="modal-body" data-action="submit-edit-instructors">
          ${m.error ? `<div class="form-error">${escapeHtml(m.error)}</div>` : ""}
          ${campusBlocks}
        </form>
        <div class="drawer-footer">
          <button type="button" class="btn btn-white" data-action="reset-instructor-names">Reset Default Names</button>
          <div style="display:flex;gap:7px;">
            <button type="button" class="btn btn-white" data-action="close-modal">Cancel</button>
            <button type="submit" form="editInstructorsForm" class="btn btn-green" ${m.submitting ? "disabled" : ""}>
              ${m.submitting ? "Saving..." : "✓ Save Instructor Names"}
            </button>
          </div>
        </div>
      `,
    };
  }

  // C. Lab Settings Modal
  if (m.type === "lab-settings") {
    return {
      sizeClass: "",
      html: `
        <div class="drawer-header">
          <div>
            <h2>Clinical Lab Settings &amp; PIN Security</h2>
            <div class="drawer-header-sub">Configure station capacity and Instructor PIN</div>
          </div>
          <button type="button" class="close-icon-btn" data-action="close-modal">✕</button>
        </div>
        <div class="modal-body">
          ${m.error ? `<div class="form-error">${escapeHtml(m.error)}</div>` : ""}
          ${m.success ? `<div class="info-banner"><strong>✓ ${escapeHtml(m.success)}</strong></div>` : ""}

          <form id="labSettingsForm" class="ehr-card" data-action="submit-lab-settings">
            <div class="ehr-card-header">
              <div class="ehr-card-title-group">
                <span class="sec-num-badge">01</span>
                <span class="ehr-card-title">Station Capacity &amp; Procedure Slot Rules</span>
              </div>
            </div>
            <div class="ehr-card-body">
              <div class="form-grid-2">
                <div class="form-field">
                  <label class="form-label">Student Slot Options</label>
                  <div class="same-day-readonly-box">⏱ 10 min or 20 min (Same-Day Only)</div>
                  <span class="form-help">Students pick 10 or 20 min per procedure length</span>
                </div>
                <div class="form-field">
                  <label class="form-label" for="settingStationsPerSlot">Concurrent Stations per Time Slot</label>
                  <select id="settingStationsPerSlot" name="stationsPerSlot" class="form-select">
                    <option value="1" ${state.settings.stationsPerSlot === 1 ? "selected" : ""}>1 student per slot (Default)</option>
                    <option value="2" ${state.settings.stationsPerSlot === 2 ? "selected" : ""}>2 stations per slot</option>
                    <option value="3" ${state.settings.stationsPerSlot === 3 ? "selected" : ""}>3 stations per slot (All Rooms)</option>
                  </select>
                </div>
              </div>
              <div style="display:flex;justify-content:flex-end;margin-top:8px;">
                <button type="submit" class="btn btn-green" ${m.submitting ? "disabled" : ""}>✓ Save Station Settings</button>
              </div>
            </div>
          </form>

          <form id="changePinForm" class="ehr-card" data-action="submit-change-pin">
            <div class="ehr-card-header purple">
              <div class="ehr-card-title-group">
                <span class="sec-num-badge">02</span>
                <span class="ehr-card-title">Change Program Coordinator Master PIN</span>
              </div>
            </div>
            <div class="ehr-card-body">
              <div class="form-field">
                <label class="form-label" for="currentPin">Current PIN <span class="req-star">*</span></label>
                <input id="currentPin" name="currentPin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" required class="form-input tabular" placeholder="Enter current PIN" />
              </div>
              <div class="form-grid-2">
                <div class="form-field">
                  <label class="form-label" for="newPin">New PIN (4–8 digits) <span class="req-star">*</span></label>
                  <input id="newPin" name="newPin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required class="form-input tabular" placeholder="New 4–8 digit PIN" />
                </div>
                <div class="form-field">
                  <label class="form-label" for="confirmNewPin">Confirm New PIN <span class="req-star">*</span></label>
                  <input id="confirmNewPin" name="confirmNewPin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required class="form-input tabular" placeholder="Confirm new PIN" />
                </div>
              </div>
              <div style="display:flex;justify-content:flex-end;margin-top:8px;">
                <button type="submit" class="btn btn-purple" ${m.submitting ? "disabled" : ""}>🔒 Update Coordinator PIN</button>
              </div>
            </div>
          </form>

          <div class="ehr-card">
            <div class="ehr-card-header">
              <div class="ehr-card-title-group">
                <span class="sec-num-badge">03</span>
                <span class="ehr-card-title">Same-Day Booking &amp; 90-Day D1 Archive</span>
              </div>
            </div>
            <div class="ehr-card-body" style="font-size:12.5px;color:var(--text-secondary);">
              Students can only book <strong>1 active procedure</strong> for <strong>today (${escapeHtml(state.today)})</strong>, and must be marked <strong>Completed</strong> before signing up again or joining the <strong>Extras</strong> queue. Past rosters remain archived in <strong>Cloudflare D1</strong> for 90 days (auto-purging records older than <strong>${escapeHtml(state.purgeCutoffDate)}</strong>).
            </div>
          </div>
        </div>
        <div class="drawer-footer">
          <button type="button" class="btn btn-white" data-action="lock-instructor">🔒 Sign Out Coordinator</button>
          <button type="button" class="btn btn-white" data-action="close-modal">Close</button>
        </div>
      `,
    };
  }

  // D. Block Lab Time Modal
  if (m.type === "block-time") {
    const inst = getSelectedInstructor(state);
    const cls = getSelectedClass(state);
    const slots = cls ? generateClassSlots(cls) : [];
    const blockDate = m.date || state.selectedDate;
    const isFullDay = m.fullDay !== false;
    const preselectedSlot = m.preselectedSlot || "";
    const activeBlocks = state.blockedTimes.filter((bt) => bt.classId === cls?.id);

    return {
      sizeClass: "",
      html: `
        <div class="drawer-header">
          <div>
            <h2>Block Lab Time</h2>
            <div class="drawer-header-sub">${escapeHtml(inst?.name || "")} · ${escapeHtml(cls?.label || "")}</div>
          </div>
          <button type="button" class="close-icon-btn" data-action="close-modal">✕</button>
        </div>
        <div class="modal-body">
          ${m.error ? `<div class="form-error">${escapeHtml(m.error)}</div>` : ""}

          <form id="blockTimeForm" class="ehr-card" data-action="submit-block-time">
            <div class="ehr-card-header">
              <div class="ehr-card-title-group">
                <span class="sec-num-badge">01</span>
                <span class="ehr-card-title">Create Non-Lab Block</span>
              </div>
            </div>
            <div class="ehr-card-body">
              <div class="form-grid-2">
                <div class="form-field">
                  <label class="form-label" for="blockDate">Date <span class="req-star">*</span></label>
                  <input id="blockDate" name="date" type="date" class="form-input" required min="${escapeHtml(state.today)}" max="${escapeHtml(state.maxBlockDate || state.today)}" value="${escapeHtml(blockDate)}" />
                </div>
                <div class="form-field">
                  <label class="form-label" for="blockReason">Block Reason <span class="req-star">*</span></label>
                  <select id="blockReason" name="reason" class="form-select" required>
                    ${BLOCK_REASONS.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join("")}
                  </select>
                </div>
              </div>

              <div class="form-field">
                <label class="form-label">Block Scope</label>
                <div style="display:flex;gap:14px;align-items:center;">
                  <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:600;">
                    <input type="radio" name="blockScope" value="full" ${isFullDay ? "checked" : ""} data-action="toggle-block-scope" />
                    Full Class Day
                  </label>
                  <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:600;">
                    <input type="radio" name="blockScope" value="slots" ${!isFullDay ? "checked" : ""} data-action="toggle-block-scope" />
                    Specific 10-Min Slot(s)
                  </label>
                </div>
              </div>

              ${
                !isFullDay
                  ? `
                <div class="form-field">
                  <label class="form-label">Select Time Slot(s) to Block <span class="req-star">*</span></label>
                  <div class="slot-checkbox-grid">
                    ${slots
                      .map(
                        (s) => `
                      <label class="slot-check-pill">
                        <input type="checkbox" name="timeSlots" value="${escapeHtml(s.timeSlot)}" ${s.timeSlot === preselectedSlot ? "checked" : ""} />
                        <span class="tabular">${escapeHtml(s.startLabel)}</span>
                      </label>
                    `
                      )
                      .join("")}
                  </div>
                </div>
              `
                  : ""
              }

              <div class="form-field">
                <label class="form-label" for="blockNotes">Optional Note to Students</label>
                <input id="blockNotes" name="notes" type="text" class="form-input" maxlength="300" placeholder="e.g., Written Midterm Exam in Classroom B" />
              </div>

              <div style="display:flex;justify-content:flex-end;">
                <button type="submit" class="btn btn-purple" ${m.submitting ? "disabled" : ""}>
                  ${m.submitting ? "Blocking..." : "⛔ Apply Block"}
                </button>
              </div>
            </div>
          </form>

          <div class="ehr-card">
            <div class="ehr-card-header purple">
              <div class="ehr-card-title-group">
                <span class="sec-num-badge">02</span>
                <span class="ehr-card-title">Active Blocked Times (${activeBlocks.length})</span>
              </div>
            </div>
            <div class="ehr-card-body">
              ${
                activeBlocks.length === 0
                  ? `<div style="color:var(--text-muted);font-size:12.5px;">No blocked days or time slots currently scheduled for this class in the loaded date range.</div>`
                  : activeBlocks
                      .map(
                        (bt) => `
                    <div class="sidebar-block-item">
                      <div>
                        <strong>${escapeHtml(bt.date)}</strong> · ${bt.isFullDay ? "<strong>Full Class Day</strong>" : escapeHtml(formatTime12h(bt.timeSlot))}
                        — ${escapeHtml(bt.reason)}
                        ${bt.notes ? `<span style="color:var(--text-muted);"> (${escapeHtml(bt.notes)})</span>` : ""}
                      </div>
                      <button type="button" class="btn btn-danger-outline btn-sm" data-action="unblock-time" data-block-id="${escapeHtml(bt.id)}">
                        Unblock
                      </button>
                    </div>
                  `
                      )
                      .join("")
              }
            </div>
          </div>
        </div>
        <div class="drawer-footer">
          <span style="font-size:12px;color:var(--text-muted);">Blocked slots prevent new student sign-ups immediately.</span>
          <button type="button" class="btn btn-white" data-action="close-modal">Done</button>
        </div>
      `,
    };
  }

  // E. Print / Export Daily Roster Preview Modal
  if (m.type === "roster-preview") {
    const campus = getSelectedCampus(state);
    const inst = getSelectedInstructor(state);
    const cls = getSelectedClass(state);
    const dayAll = getAllDayBookingsUnfiltered(state, state.selectedDate);
    const regularAll = dayAll.filter((b) => !b.isExtra && !b.isMeeting);
    const extrasAll = dayAll
      .filter((b) => b.isExtra)
      .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
    const meetingsAll = dayAll
      .filter((b) => b.isMeeting)
      .sort((a, b) => String(a.timeSlot || "").localeCompare(String(b.timeSlot || "")));
    const dayBlocks = getDayBlocks(state, state.selectedDate);

    const rowsHtml =
      regularAll.length === 0
        ? `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:18px;">No regular student lab appointments scheduled for this session.</td></tr>`
        : regularAll
            .map((b) => {
              const dur = Number(b.durationMinutes) === 20 ? 20 : 10;
              const reasonText =
                b.visitReason === "Other" && b.customReason ? `Other: ${b.customReason}` : b.visitReason;
              return `
                <tr>
                  <td class="tabular" style="white-space:nowrap;font-weight:700;">${escapeHtml(formatSlotRange(b.timeSlot, dur))}</td>
                  <td class="tabular" style="white-space:nowrap;">${dur} min</td>
                  <td style="font-weight:700;">${escapeHtml(b.studentName)}</td>
                  <td>${escapeHtml(reasonText)}</td>
                  <td>${escapeHtml(b.station)}</td>
                  <td>${escapeHtml(b.status)}</td>
                  <td>
                    ${b.status === "No-Show" && b.noShowReason ? `<div style="color:#991b1b;font-weight:700;">No-Show: ${escapeHtml(b.noShowReason)}</div>` : ""}
                    ${b.notes ? escapeHtml(b.notes) : b.status === "No-Show" && b.noShowReason ? "" : "—"}
                  </td>
                </tr>
              `;
            })
            .join("");

    const extrasTableHtml =
      extrasAll.length > 0
        ? `
        <div style="margin-top:6px;">
          <h3 style="margin:0 0 6px;font-size:13.5px;font-weight:800;color:var(--mtech-maroon);">⚡ Extras Sign-Up Queue (${extrasAll.length})</h3>
          <table class="roster-table">
            <thead>
              <tr>
                <th>Queue #</th>
                <th>Length</th>
                <th>Student Name</th>
                <th>Lab Skill / Visit Reason</th>
                <th>Preferred Station</th>
                <th>Status</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              ${extrasAll
                .map((b, idx) => {
                  const dur = Number(b.durationMinutes) === 20 ? 20 : 10;
                  const reasonText =
                    b.visitReason === "Other" && b.customReason ? `Other: ${b.customReason}` : b.visitReason;
                  return `
                    <tr>
                      <td class="tabular" style="white-space:nowrap;font-weight:800;color:var(--mtech-maroon);">#${idx + 1}</td>
                      <td class="tabular" style="white-space:nowrap;">${dur} min</td>
                      <td style="font-weight:700;">${escapeHtml(b.studentName)}</td>
                      <td>${escapeHtml(reasonText)}</td>
                      <td>${escapeHtml(b.station)}</td>
                      <td>${escapeHtml(b.status)}</td>
                      <td>
                        ${b.status === "No-Show" && b.noShowReason ? `<div style="color:#991b1b;font-weight:700;">No-Show: ${escapeHtml(b.noShowReason)}</div>` : ""}
                        ${b.notes ? escapeHtml(b.notes) : b.status === "No-Show" && b.noShowReason ? "" : "—"}
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `
        : "";

    const meetingsTableHtml =
      meetingsAll.length > 0
        ? `
        <div style="margin-top:6px;">
          <h3 style="margin:0 0 6px;font-size:13.5px;font-weight:800;color:#1e3a5f;">💬 Meet with Instructor — 1-on-1 (${meetingsAll.length})</h3>
          <table class="roster-table">
            <thead>
              <tr>
                <th>Meeting Time</th>
                <th>Length</th>
                <th>Student Name</th>
                <th>Topic</th>
                <th>Location</th>
                <th>Status</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              ${meetingsAll
                .map((b) => {
                  const dur = Number(b.durationMinutes) === 20 ? 20 : 10;
                  const reasonText =
                    b.visitReason === "Other" && b.customReason ? `Other: ${b.customReason}` : b.visitReason;
                  return `
                    <tr>
                      <td class="tabular" style="white-space:nowrap;font-weight:700;">${escapeHtml(formatSlotRange(b.timeSlot, dur))}</td>
                      <td class="tabular" style="white-space:nowrap;">${dur} min</td>
                      <td style="font-weight:700;">${escapeHtml(b.studentName)}</td>
                      <td>${escapeHtml(reasonText)}</td>
                      <td>${escapeHtml(b.station)}</td>
                      <td>${escapeHtml(b.status)}</td>
                      <td>
                        ${b.status === "No-Show" && b.noShowReason ? `<div style="color:#991b1b;font-weight:700;">No-Show: ${escapeHtml(b.noShowReason)}</div>` : ""}
                        ${b.notes ? escapeHtml(b.notes) : b.status === "No-Show" && b.noShowReason ? "" : "—"}
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `
        : "";

    return {
      sizeClass: "wide",
      html: `
        <div class="drawer-header">
          <div>
            <h2>Daily Clinical Lab Roster</h2>
            <div class="drawer-header-sub">${escapeHtml(campus.name)} Campus · ${escapeHtml(inst.name)} · ${escapeHtml(cls.label)} · ${escapeHtml(formatLongDate(state.selectedDate))}</div>
          </div>
          <button type="button" class="close-icon-btn" data-action="close-modal">✕</button>
        </div>
        <div class="modal-body">
          ${
            dayBlocks.length > 0
              ? `<div class="info-banner danger"><div><strong>Blocked Lab Notices:</strong> ${dayBlocks.map((bt) => `${bt.isFullDay ? "Full Day" : formatTime12h(bt.timeSlot)} (${escapeHtml(bt.reason)})`).join(" · ")}</div></div>`
              : ""
          }
          <table class="roster-table">
            <thead>
              <tr>
                <th>Time Slot</th>
                <th>Length</th>
                <th>Student Name</th>
                <th>Lab Skill / Visit Reason</th>
                <th>Station</th>
                <th>Status</th>
                <th>Notes / No-Show Reason</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          ${extrasTableHtml}
          ${meetingsTableHtml}
        </div>
        <div class="drawer-footer">
          <button type="button" class="btn btn-white" data-action="close-modal">Close</button>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-white" data-action="export-roster-csv">⬇ Export CSV</button>
            <button type="button" class="btn btn-green" data-action="print-roster">🖨 Print / Save as PDF</button>
          </div>
        </div>
      `,
    };
  }

  // F. Confirm Cancel Appointment Modal
  if (m.type === "confirm-cancel") {
    const b = state.bookings.find((x) => x.id === m.bookingId);
    if (!b) return { html: "", sizeClass: "narrow" };
    const dur = Number(b.durationMinutes) === 20 ? 20 : 10;
    const slotDesc = b.isMeeting
      ? `1-on-1 Instructor Meeting · ${formatSlotRange(b.timeSlot, dur)} (${dur} min)`
      : b.isExtra
      ? `Extras Standby Queue (${dur} min)`
      : `${formatSlotRange(b.timeSlot, dur)} (${dur} min)`;
    return {
      sizeClass: "narrow",
      html: `
        <div class="drawer-header">
          <div>
            <h2>${b.isMeeting ? "Cancel Instructor Meeting?" : b.isExtra ? "Remove from Extras Queue?" : "Cancel Lab Appointment?"}</h2>
            <div class="drawer-header-sub">${b.isMeeting ? "Frees this 1-on-1 meeting time with the instructor" : b.isExtra ? "Removes this standby entry from the Extras list" : "This immediately frees the slot for other students"}</div>
          </div>
          <button type="button" class="close-icon-btn" data-action="close-modal">✕</button>
        </div>
        <div class="modal-body">
          <div class="ehr-card">
            <div class="ehr-card-body">
              <p style="margin:0 0 8px;">Are you sure you want to cancel this ${b.isMeeting ? "instructor meeting" : b.isExtra ? "lab Extras sign-up" : "lab appointment"}?</p>
              <div class="kv-list">
                <div class="kv-row"><span>Student</span><strong>${escapeHtml(b.studentName)}</strong></div>
                <div class="kv-row"><span>Date &amp; Slot</span><strong class="tabular">${escapeHtml(b.date)} · ${escapeHtml(slotDesc)}</strong></div>
                <div class="kv-row"><span>Station</span><strong>${escapeHtml(b.station)}</strong></div>
                <div class="kv-row"><span>Lab Skill</span><strong>${escapeHtml(b.visitReason)}</strong></div>
              </div>
            </div>
          </div>
        </div>
        <div class="drawer-footer">
          <button type="button" class="btn btn-white" data-action="close-modal">Keep Entry</button>
          <button type="button" class="btn btn-danger-outline" data-action="confirm-cancel-booking" data-booking-id="${escapeHtml(b.id)}">
            ✕ Confirm Cancellation
          </button>
        </div>
      `,
    };
  }

  // G. Coordinator Share Links & Codes Manager (All 5 Campuses / 9 Instructors / 16 Classes)
  if (m.type === "share-links") {
    const origin = window.location.origin;
    const campusCards = state.campuses
      .map((campus, idx) => {
        const list = state.instructors.filter((i) => i.campusId === campus.id);
        const instHtml = list
          .map((inst) => {
            const instUrl = `${origin}/?inst=${encodeURIComponent(inst.accessToken || "")}`;
            const classRows = (inst.classes || [])
              .map((cls) => {
                const studentUrl = `${origin}/?class=${encodeURIComponent(cls.studentToken || "")}`;
                const busy = m.busyId === cls.id;
                return `
                  <div style="padding-top:6px;border-top:1px dashed #d4d4d8;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                      <span style="font-size:12px;font-weight:700;color:var(--text-primary);">Student Sign-Up · <span class="tabular">${escapeHtml(cls.label)}</span></span>
                      <div style="display:flex;align-items:center;gap:6px;">
                        <span style="font-size:11px;color:var(--text-muted);font-weight:600;">Class Code:</span>
                        <span class="campus-badge tabular" style="font-size:12px;letter-spacing:0.05em;">${escapeHtml(cls.classCode || "")}</span>
                        <button type="button" class="btn btn-white btn-sm" data-action="copy-text" data-copy-value="${escapeHtml(cls.classCode || "")}" data-copy-label="Class Code">Copy Code</button>
                      </div>
                    </div>
                    <div class="share-link-row">
                      <input type="text" class="link-input-readonly" readonly value="${escapeHtml(studentUrl)}" aria-label="Student direct link" />
                      <button type="button" class="btn btn-white btn-sm" data-action="copy-text" data-copy-value="${escapeHtml(studentUrl)}" data-copy-label="Student Link">Copy Link</button>
                      <button type="button" class="btn btn-danger-outline btn-sm" data-action="regenerate-token" data-token-type="class" data-target-id="${escapeHtml(cls.id)}" ${busy ? "disabled" : ""}>
                        ${busy ? "..." : "↻ New Code"}
                      </button>
                    </div>
                  </div>
                `;
              })
              .join("");

            const instBusy = m.busyId === inst.id;
            return `
              <div class="share-link-block">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                  <strong style="font-size:13.5px;color:var(--mtech-maroon);">${escapeHtml(inst.name)}</strong>
                  <span class="shift-badge">${escapeHtml(inst.shiftLabel)} · ${inst.classes.length} ${inst.classes.length === 1 ? "Class" : "Classes"}</span>
                </div>
                <div>
                  <div style="font-size:11.5px;font-weight:700;color:var(--text-secondary);margin-bottom:3px;">🔐 Private Instructor Link (No PIN required — scoped strictly to this instructor):</div>
                  <div class="share-link-row">
                    <input type="text" class="link-input-readonly" readonly value="${escapeHtml(instUrl)}" aria-label="Private instructor link" />
                    <button type="button" class="btn btn-purple btn-sm" data-action="copy-text" data-copy-value="${escapeHtml(instUrl)}" data-copy-label="Instructor Link">Copy Instructor Link</button>
                    <button type="button" class="btn btn-danger-outline btn-sm" data-action="regenerate-token" data-token-type="instructor" data-target-id="${escapeHtml(inst.id)}" ${instBusy ? "disabled" : ""}>
                      ${instBusy ? "..." : "↻ Regenerate"}
                    </button>
                  </div>
                </div>
                ${classRows}
              </div>
            `;
          })
          .join("");

        return `
          <div class="ehr-card">
            <div class="ehr-card-header ${idx % 2 === 1 ? "purple" : ""}">
              <div class="ehr-card-title-group">
                <span class="sec-num-badge">${String(idx + 1).padStart(2, "0")}</span>
                <span class="ehr-card-title">${escapeHtml(campus.name)} Campus</span>
              </div>
              <span style="font-size:11.5px;color:var(--text-muted);">${list.length} Instructor${list.length === 1 ? "" : "s"}</span>
            </div>
            <div class="ehr-card-body">${instHtml}</div>
          </div>
        `;
      })
      .join("");

    return {
      sizeClass: "wide",
      html: `
        <div class="drawer-header">
          <div>
            <h2>Private Instructor Links &amp; Student Class Codes</h2>
            <div class="drawer-header-sub">Each instructor and class is isolated — share only their assigned link or code</div>
          </div>
          <button type="button" class="close-icon-btn" data-action="close-modal">✕</button>
        </div>
        <div class="modal-body">
          <div class="info-banner">
            <div>
              <strong>How Links Work:</strong> Send each instructor their <strong>Private Instructor Link</strong> (bookmarkable; sees only their own classes). Share the <strong>Student Direct Link</strong> or <strong>Class Code</strong> with students for same-day sign-up. Regenerating any link immediately revokes the old one.
            </div>
          </div>
          ${campusCards}
        </div>
        <div class="drawer-footer">
          <span style="font-size:12px;color:var(--text-muted);">Keep Private Instructor Links confidential — do not post them to students.</span>
          <button type="button" class="btn btn-white" data-action="close-modal">Done</button>
        </div>
      `,
    };
  }

  // H. Instructor's Own Student Link & Class Code Modal (Strictly scoped to own classes)
  if (m.type === "instructor-share") {
    const inst = getSelectedInstructor(state);
    if (!inst) return { html: "", sizeClass: "" };
    const origin = window.location.origin;
    const cardsHtml = (inst.classes || [])
      .map((cls, idx) => {
        const studentUrl = `${origin}/?class=${encodeURIComponent(cls.studentToken || "")}`;
        return `
          <div class="ehr-card">
            <div class="ehr-card-header ${idx % 2 === 1 ? "purple" : ""}">
              <div class="ehr-card-title-group">
                <span class="sec-num-badge">0${idx + 1}</span>
                <span class="ehr-card-title tabular">${escapeHtml(cls.label)}</span>
              </div>
              <span class="shift-badge">${escapeHtml(cls.tabLabel)}</span>
            </div>
            <div class="ehr-card-body" style="display:flex;flex-direction:column;gap:10px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                <div>
                  <div style="font-size:11.5px;font-weight:700;color:var(--text-muted);text-transform:uppercase;">Student Class Code (Project on Screen)</div>
                  <div style="margin-top:4px;"><span class="code-pill-lg">${escapeHtml(cls.classCode || "")}</span></div>
                </div>
                <button type="button" class="btn btn-purple" data-action="copy-text" data-copy-value="${escapeHtml(cls.classCode || "")}" data-copy-label="Class Code">
                  📋 Copy Code
                </button>
              </div>
              <div>
                <div style="font-size:11.5px;font-weight:700;color:var(--text-secondary);margin-bottom:4px;">Direct Student Sign-Up Link (for Canvas / QR Code):</div>
                <div class="share-link-row">
                  <input type="text" class="link-input-readonly" readonly value="${escapeHtml(studentUrl)}" aria-label="Student direct link" />
                  <button type="button" class="btn btn-white btn-sm" data-action="copy-text" data-copy-value="${escapeHtml(studentUrl)}" data-copy-label="Student Link">
                    Copy Link
                  </button>
                </div>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    return {
      sizeClass: "",
      html: `
        <div class="drawer-header">
          <div>
            <h2>Share Student Sign-Up Link &amp; Code</h2>
            <div class="drawer-header-sub">${escapeHtml(inst.name)} · Share with students in your class only</div>
          </div>
          <button type="button" class="close-icon-btn" data-action="close-modal">✕</button>
        </div>
        <div class="modal-body">
          <div class="info-banner">
            <div>
              Students can visit <strong>${escapeHtml(origin)}</strong> and enter the <strong>Class Code</strong> below, or open the <strong>Direct Student Link</strong> directly. They will only see today's schedule for your class.
            </div>
          </div>
          ${cardsHtml}
        </div>
        <div class="drawer-footer">
          <span style="font-size:12px;color:var(--text-muted);">Need a code reset? Ask your Program Coordinator.</span>
          <button type="button" class="btn btn-white" data-action="close-modal">Close</button>
        </div>
      `,
    };
  }

  // I. No-Show / Procedure Not Completed Reason Modal
  if (m.type === "no-show-reason") {
    const b =
      m.booking ||
      state.bookings.find((x) => x.id === m.bookingId) ||
      state.coordinatorReport.bookings.find((x) => x.id === m.bookingId);
    if (!b) return { html: "", sizeClass: "narrow" };
    const dur = Number(b.durationMinutes) === 20 ? 20 : 10;
    const slotDesc = b.isMeeting
      ? `1-on-1 Meeting · ${formatSlotRange(b.timeSlot, dur)} (${dur} min)`
      : b.isExtra
      ? `Extras Standby Queue (${dur} min)`
      : `${formatSlotRange(b.timeSlot, dur)} (${dur} min)`;
    const reasonDisplay =
      b.visitReason === "Other" && b.customReason ? `Other: ${b.customReason}` : b.visitReason;

    return {
      sizeClass: "narrow",
      html: `
        <div class="drawer-header">
          <div>
            <h2>No-Show — ${b.isMeeting ? "Meeting" : "Procedure"} Not Completed</h2>
            <div class="drawer-header-sub">Record why this clinical lab procedure was not completed</div>
          </div>
          <button type="button" class="close-icon-btn" data-action="close-modal">✕</button>
        </div>
        <form id="noShowReasonForm" class="modal-body" data-action="submit-no-show-reason">
          <input type="hidden" name="bookingId" value="${escapeHtml(b.id)}" />
          ${m.error ? `<div class="form-error">${escapeHtml(m.error)}</div>` : ""}

          <div class="ehr-card">
            <div class="ehr-card-body">
              <div class="kv-list">
                <div class="kv-row"><span>Student</span><strong>${escapeHtml(b.studentName)}</strong></div>
                <div class="kv-row"><span>Date &amp; Slot</span><strong class="tabular">${escapeHtml(b.date)} · ${escapeHtml(slotDesc)}</strong></div>
                <div class="kv-row"><span>Lab Skill</span><strong>${escapeHtml(reasonDisplay)}</strong></div>
              </div>
            </div>
          </div>

          <div class="ehr-card">
            <div class="ehr-card-header">
              <div class="ehr-card-title-group">
                <span class="sec-num-badge">NS</span>
                <span class="ehr-card-title">Reason Procedure Was Not Completed</span>
              </div>
              <span style="font-size:11px;font-weight:700;color:#b91c1c;">* Required</span>
            </div>
            <div class="ehr-card-body">
              <div style="margin-bottom:10px;">
                <div style="font-size:11px;font-weight:700;color:var(--text-muted);margin-bottom:6px;">Quick-fill common reasons (optional):</div>
                <div class="quick-reason-chips">
                  ${NO_SHOW_QUICK_REASONS.map(
                    (qr) => `
                    <button type="button" class="quick-reason-chip" data-action="fill-noshow-reason" data-reason="${escapeHtml(qr)}">
                      ${escapeHtml(qr)}
                    </button>
                  `
                  ).join("")}
                </div>
              </div>

              <div class="form-field" style="margin-bottom:0;">
                <label class="form-label" for="noShowReasonInput">Reason <span class="req-star">*</span></label>
                <textarea
                  id="noShowReasonInput"
                  name="noShowReason"
                  class="form-textarea"
                  required
                  maxlength="300"
                  placeholder="Type why the procedure was not completed (e.g., student absent, unprepared for check-off, missing supplies, ran out of time)..."
                >${escapeHtml(m.reason || "")}</textarea>
                <span class="form-help">Saved to this student's clinical record and visible to the Program Coordinator in the 3-month archive.</span>
              </div>
            </div>
          </div>
        </form>
        <div class="drawer-footer">
          <button type="button" class="btn btn-white" data-action="close-modal">Cancel</button>
          <button type="submit" form="noShowReasonForm" class="btn btn-purple" ${m.submitting ? "disabled" : ""}>
            ${m.submitting ? "Saving..." : "✓ Save No-Show Reason"}
          </button>
        </div>
      `,
    };
  }

  return { html: "", sizeClass: "" };
}

/* ---------------- 8. Dedicated Print-Only Roster Sheet ---------------- */

export function renderPrintSheet(state) {
  // Program Coordinator 3-Month All-Sign-Ups Print Report
  if (state.auth?.isCoordinator && state.coordinatorView === "all-signups") {
    const r = state.coordinatorReport;
    const s = r.summary || {};
    const rows = (r.bookings || [])
      .map((b) => {
        const dur = Number(b.durationMinutes) === 20 ? 20 : 10;
        const reasonText =
          b.visitReason === "Other" && b.customReason ? `Other: ${b.customReason}` : b.visitReason;
        const slotText = b.isMeeting
          ? `1-on-1 · ${formatSlotRange(b.timeSlot, dur)}`
          : b.isExtra
          ? "Extras Queue"
          : formatSlotRange(b.timeSlot, dur);
        return `
          <tr>
            <td>${escapeHtml(b.date)}</td>
            <td>${escapeHtml(b.campusName)}</td>
            <td>${escapeHtml(b.instructorName)}<br /><span style="font-size:8pt;color:#555;">${escapeHtml(b.classLabel)}</span></td>
            <td>${escapeHtml(slotText)} (${dur}m)</td>
            <td><strong>${escapeHtml(b.studentName)}</strong></td>
            <td>${escapeHtml(reasonText)}</td>
            <td>${escapeHtml(b.station)}</td>
            <td>${escapeHtml(b.status)}</td>
            <td>${
              b.status === "No-Show" && b.noShowReason
                ? `<strong>No-Show:</strong> ${escapeHtml(b.noShowReason)}${b.notes ? `<br />${escapeHtml(b.notes)}` : ""}`
                : escapeHtml(b.notes || "")
            }</td>
          </tr>
        `;
      })
      .join("");

    return `
      <div class="print-header">
        <div>
          <p class="print-brand">MTECH · Medical Assisting · Program Coordinator</p>
          <p class="print-title">3-Month Student Clinical Lab Sign-Up Report</p>
        </div>
        <div style="text-align:right;font-size:9pt;">
          <div><strong>MTECHCare Clinical Scheduler</strong></div>
          <div>Printed: ${escapeHtml(new Date().toLocaleString())}</div>
        </div>
      </div>

      <div class="print-meta-grid">
        <div><span class="print-meta-label">Date Range</span><strong>${escapeHtml(r.startDate)} – ${escapeHtml(r.endDate)}</strong></div>
        <div><span class="print-meta-label">${r.studentName ? "Student Filter" : "Total Sign-Ups"}</span><strong>${
          r.studentName ? escapeHtml(r.studentName) : `${s.total || 0} (${s.uniqueStudents || 0} students)`
        }</strong></div>
        <div><span class="print-meta-label">Completed</span><strong>${s.completedCount || 0} / ${s.total || 0}</strong></div>
        <div><span class="print-meta-label">Extras Queue</span><strong>${s.extrasCount || 0}</strong></div>
      </div>

      <table class="print-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Campus</th>
            <th>Instructor &amp; Class</th>
            <th>Slot / Queue</th>
            <th>Student Name</th>
            <th>Lab Skill</th>
            <th>Station</th>
            <th>Status</th>
            <th>Notes / No-Show Reason</th>
          </tr>
        </thead>
        <tbody>
          ${
            rows ||
            `<tr><td colspan="9" style="text-align:center;padding:14px;">No student sign-ups match the selected filters.</td></tr>`
          }
        </tbody>
      </table>
    `;
  }

  const campus = getSelectedCampus(state);
  const inst = getSelectedInstructor(state);
  const cls = getSelectedClass(state);
  if (!campus || !inst || !cls) return "";

  const dayAll = getAllDayBookingsUnfiltered(state, state.selectedDate);
  const regularAll = dayAll.filter((b) => !b.isExtra && !b.isMeeting);
  const extrasAll = dayAll
    .filter((b) => b.isExtra)
    .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  const meetingsAll = dayAll
    .filter((b) => b.isMeeting)
    .sort((a, b) => String(a.timeSlot || "").localeCompare(String(b.timeSlot || "")));
  const dayBlocks = getDayBlocks(state, state.selectedDate);

  const blockRows = dayBlocks
    .map(
      (bt) => `
      <tr class="print-blocked-row">
        <td>${bt.isFullDay ? "Full Class Day" : escapeHtml(formatTime12h(bt.timeSlot))}</td>
        <td colspan="6"><strong>BLOCKED — ${escapeHtml(bt.reason)}</strong>${bt.notes ? `: ${escapeHtml(bt.notes)}` : ""}</td>
      </tr>
    `
    )
    .join("");

  const apptRows = regularAll
    .map((b) => {
      const dur = Number(b.durationMinutes) === 20 ? 20 : 10;
      const reasonText =
        b.visitReason === "Other" && b.customReason ? `Other: ${b.customReason}` : b.visitReason;
      return `
        <tr>
          <td>${escapeHtml(formatSlotRange(b.timeSlot, dur))}</td>
          <td>${dur} min</td>
          <td><strong>${escapeHtml(b.studentName)}</strong></td>
          <td>${escapeHtml(reasonText)}</td>
          <td>${escapeHtml(b.station)}</td>
          <td>${escapeHtml(b.status)}</td>
          <td>${
            b.status === "No-Show" && b.noShowReason
              ? `<strong>No-Show:</strong> ${escapeHtml(b.noShowReason)}${b.notes ? `<br />${escapeHtml(b.notes)}` : ""}`
              : escapeHtml(b.notes || "")
          }</td>
        </tr>
      `;
    })
    .join("");

  const extraRows = extrasAll
    .map((b, idx) => {
      const dur = Number(b.durationMinutes) === 20 ? 20 : 10;
      const reasonText =
        b.visitReason === "Other" && b.customReason ? `Other: ${b.customReason}` : b.visitReason;
      return `
        <tr>
          <td><strong>Extras #${idx + 1}</strong></td>
          <td>${dur} min</td>
          <td><strong>${escapeHtml(b.studentName)}</strong></td>
          <td>${escapeHtml(reasonText)}</td>
          <td>${escapeHtml(b.station)}</td>
          <td>${escapeHtml(b.status)}</td>
          <td>${
            b.status === "No-Show" && b.noShowReason
              ? `<strong>No-Show:</strong> ${escapeHtml(b.noShowReason)}${b.notes ? `<br />${escapeHtml(b.notes)}` : ""}`
              : escapeHtml(b.notes || "")
          }</td>
        </tr>
      `;
    })
    .join("");

  const meetingRows = meetingsAll
    .map((b) => {
      const dur = Number(b.durationMinutes) === 20 ? 20 : 10;
      const reasonText =
        b.visitReason === "Other" && b.customReason ? `Other: ${b.customReason}` : b.visitReason;
      return `
        <tr>
          <td><strong>1-on-1 · ${escapeHtml(formatSlotRange(b.timeSlot, dur))}</strong></td>
          <td>${dur} min</td>
          <td><strong>${escapeHtml(b.studentName)}</strong></td>
          <td>${escapeHtml(reasonText)}</td>
          <td>${escapeHtml(b.station)}</td>
          <td>${escapeHtml(b.status)}</td>
          <td>${
            b.status === "No-Show" && b.noShowReason
              ? `<strong>No-Show:</strong> ${escapeHtml(b.noShowReason)}${b.notes ? `<br />${escapeHtml(b.notes)}` : ""}`
              : escapeHtml(b.notes || "")
          }</td>
        </tr>
      `;
    })
    .join("");

  const emptyRow =
    !blockRows && !apptRows && !extraRows && !meetingRows
      ? `<tr><td colspan="7" style="text-align:center;padding:14px;">No appointments scheduled for this class session.</td></tr>`
      : "";

  return `
    <div class="print-header">
      <div>
        <p class="print-brand">MTECH · Medical Assisting</p>
        <p class="print-title">Clinical Lab Daily Appointment Roster</p>
      </div>
      <div style="text-align:right;font-size:9pt;">
        <div><strong>MTECHCare Clinical Scheduler</strong></div>
        <div>Printed: ${escapeHtml(new Date().toLocaleString())}</div>
      </div>
    </div>

    <div class="print-meta-grid">
      <div><span class="print-meta-label">Campus</span><strong>${escapeHtml(campus.name)}</strong></div>
      <div><span class="print-meta-label">Instructor</span><strong>${escapeHtml(inst.name)}</strong></div>
      <div><span class="print-meta-label">Class Session</span><strong>${escapeHtml(cls.label)}</strong></div>
      <div><span class="print-meta-label">Date</span><strong>${escapeHtml(formatLongDate(state.selectedDate))}</strong></div>
    </div>

    <table class="print-table">
      <thead>
        <tr>
          <th style="width:17%;">Time Slot</th>
          <th style="width:8%;">Length</th>
          <th style="width:19%;">Student Name</th>
          <th style="width:21%;">Lab Skill / Visit Reason</th>
          <th style="width:13%;">Station</th>
          <th style="width:10%;">Status</th>
          <th style="width:12%;">Notes / Sign-Off</th>
        </tr>
      </thead>
      <tbody>
        ${blockRows}
        ${apptRows}
        ${
          extraRows
            ? `<tr class="print-blocked-row"><td colspan="7"><strong>EXTRAS SIGN-UP QUEUE (STANDBY / ADDITIONAL PROCEDURES)</strong></td></tr>${extraRows}`
            : ""
        }
        ${
          meetingRows
            ? `<tr class="print-blocked-row"><td colspan="7"><strong>MEET WITH INSTRUCTOR (1-ON-1 APPOINTMENTS)</strong></td></tr>${meetingRows}`
            : ""
        }
        ${emptyRow}
      </tbody>
    </table>

    <div class="print-signoff">
      <div>
        <div class="print-sig-line">Instructor / Lab Assistant Signature</div>
      </div>
      <div>
        <div class="print-sig-line">Date Verified</div>
      </div>
    </div>
  `;
}
