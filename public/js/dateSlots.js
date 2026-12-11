/**
 * Date, 10/20-minute slot generation, escaping, and CSV export helpers
 */

const DOW_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function parseIsoDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatIsoDate(dateObj) {
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(iso, deltaDays) {
  const dt = parseIsoDate(iso);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatIsoDate(dt);
}

export function getWeekStartMonday(iso) {
  const dt = parseIsoDate(iso);
  const dow = dt.getUTCDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + diffToMon);
  return formatIsoDate(dt);
}

export function getWeekDates(iso) {
  const mon = getWeekStartMonday(iso);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(mon, i);
    const dt = parseIsoDate(date);
    days.push({
      date,
      dowShort: DOW_SHORT[dt.getUTCDay()],
      dayNum: dt.getUTCDate(),
      monthShort: MONTH_SHORT[dt.getUTCMonth()],
      isWeekend: dt.getUTCDay() === 0 || dt.getUTCDay() === 6,
    });
  }
  return days;
}

export function formatLongDate(iso) {
  const dt = parseIsoDate(iso);
  return `${DOW_SHORT[dt.getUTCDay()]}, ${MONTH_NAMES[dt.getUTCMonth()]} ${dt.getUTCDate()}, ${dt.getUTCFullYear()}`;
}

export function formatWeekRangeLabel(weekDays) {
  if (!weekDays.length) return "";
  const first = parseIsoDate(weekDays[0].date);
  const last = parseIsoDate(weekDays[weekDays.length - 1].date);
  if (first.getUTCMonth() === last.getUTCMonth()) {
    return `${MONTH_SHORT[first.getUTCMonth()]} ${first.getUTCDate()} – ${last.getUTCDate()}, ${last.getUTCFullYear()}`;
  }
  return `${MONTH_SHORT[first.getUTCMonth()]} ${first.getUTCDate()} – ${MONTH_SHORT[last.getUTCMonth()]} ${last.getUTCDate()}, ${last.getUTCFullYear()}`;
}

export function buildMonthGrid(year, monthIndex) {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const startDow = firstOfMonth.getUTCDay();
  const startDate = new Date(Date.UTC(year, monthIndex, 1 - startDow));
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(startDate.getTime());
    dt.setUTCDate(startDate.getUTCDate() + i);
    cells.push({
      date: formatIsoDate(dt),
      dayNum: dt.getUTCDate(),
      inMonth: dt.getUTCMonth() === monthIndex,
    });
  }
  return { title: `${MONTH_NAMES[monthIndex]} ${year}`, year, monthIndex, cells };
}

export function parseTimeToMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function formatMinutesToHHMM(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatTime12h(hhmm) {
  if (!hhmm) return "";
  const [hRaw, m] = hhmm.split(":").map(Number);
  const ampm = hRaw >= 12 ? "PM" : "AM";
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function formatSlotRange(startHHMM, durationMinutes = 10) {
  const startMins = parseTimeToMinutes(startHHMM);
  const endHHMM = formatMinutesToHHMM(startMins + Number(durationMinutes || 10));
  return `${formatTime12h(startHHMM)} – ${formatTime12h(endHHMM)}`;
}

export function getCoveredTicks(timeSlot, durationMinutes = 10) {
  const n = Number(durationMinutes);
  const dur = n === 15 || n === 20 ? n : 10;
  const start = parseTimeToMinutes(timeSlot);
  const ticks = [];
  for (let offset = 0; offset < dur; offset += 5) {
    ticks.push(formatMinutesToHHMM(start + offset));
  }
  return ticks;
}

export function getCoveredSlots(timeSlot, durationMinutes = 10) {
  return getCoveredTicks(timeSlot, durationMinutes);
}

export function canFitDurationInClass(cls, timeSlot, durationMinutes) {
  const start = parseTimeToMinutes(timeSlot);
  const end = parseTimeToMinutes(cls.endTime);
  return start + Number(durationMinutes) <= end;
}

export function generateClassSlots(cls) {
  const start = parseTimeToMinutes(cls.startTime);
  const end = parseTimeToMinutes(cls.endTime);
  const slots = [];
  for (let t = start; t < end; t += 10) {
    const hhmm = formatMinutesToHHMM(t);
    slots.push({
      timeSlot: hhmm,
      label: formatSlotRange(hhmm, 10),
      startLabel: formatTime12h(hhmm),
      canFit15: t + 15 <= end,
      canFit20: t + 20 <= end,
    });
  }
  return slots;
}

export function generateStartTimes(cls, stepMinutes = 5) {
  const start = parseTimeToMinutes(cls.startTime);
  const end = parseTimeToMinutes(cls.endTime);
  const slots = [];
  for (let t = start; t < end; t += stepMinutes) {
    const hhmm = formatMinutesToHHMM(t);
    slots.push({
      timeSlot: hhmm,
      startLabel: formatTime12h(hhmm),
      remainingMinutes: end - t,
    });
  }
  return slots;
}

/**
 * Builds chronological schedule rows supporting mixed 10, 15, and 20-minute procedures
 * without leaving awkward half-occupied slots when 15-minute procedures are booked.
 */
export function buildScheduleRows(cls, regularBookings, dayBlocks, stationsPerSlot = 1) {
  const start = parseTimeToMinutes(cls.startTime);
  const end = parseTimeToMinutes(cls.endTime);
  const fullDayBlock = dayBlocks.find((b) => b.isFullDay) || null;
  const slotBlocks = dayBlocks.filter((b) => !b.isFullDay && b.timeSlot);

  if (stationsPerSlot === 1 && !fullDayBlock) {
    const sortedBookings = [...regularBookings].sort((a, b) =>
      String(a.timeSlot).localeCompare(String(b.timeSlot))
    );
    const blockByStart = new Map(slotBlocks.map((b) => [parseTimeToMinutes(b.timeSlot), b]));
    const bookingByStart = new Map();
    for (const b of sortedBookings) {
      const m = parseTimeToMinutes(b.timeSlot);
      if (!bookingByStart.has(m)) bookingByStart.set(m, []);
      bookingByStart.get(m).push(b);
    }

    const rows = [];
    let t = start;
    while (t < end) {
      const hhmm = formatMinutesToHHMM(t);
      const startingHere = bookingByStart.get(t) || [];
      if (startingHere.length > 0) {
        const dur = Math.max(
          ...startingHere.map((b) => {
            const n = Number(b.durationMinutes);
            return n === 15 || n === 20 ? n : 10;
          })
        );
        const rowEnd = Math.min(end, t + dur);
        // Check if any block overlaps this booked range
        const overlappingBlock = slotBlocks.find((blk) => {
          const bs = parseTimeToMinutes(blk.timeSlot);
          return bs < rowEnd && bs + 10 > t;
        }) || null;
        rows.push({
          timeSlot: hhmm,
          endTime: formatMinutesToHHMM(rowEnd),
          durationMinutes: rowEnd - t,
          label: formatSlotRange(hhmm, rowEnd - t),
          startLabel: formatTime12h(hhmm),
          maxAvailableDuration: 0,
          slotBlock: overlappingBlock,
          isDynamic: true,
        });
        t = rowEnd;
        continue;
      }

      // Check if a 10-min block covers t
      const activeBlock = slotBlocks.find((blk) => {
        const bs = parseTimeToMinutes(blk.timeSlot);
        return t >= bs && t < bs + 10;
      });
      if (activeBlock) {
        const bs = parseTimeToMinutes(activeBlock.timeSlot);
        const be = Math.min(end, bs + 10);
        rows.push({
          timeSlot: activeBlock.timeSlot,
          endTime: formatMinutesToHHMM(be),
          durationMinutes: be - t,
          label: formatSlotRange(hhmm, be - t),
          startLabel: formatTime12h(hhmm),
          maxAvailableDuration: 0,
          slotBlock: activeBlock,
          isDynamic: true,
        });
        t = be;
        continue;
      }

      // Find next event (booking or block) after t
      let nextEvent = end;
      for (const b of sortedBookings) {
        const bs = parseTimeToMinutes(b.timeSlot);
        if (bs > t && bs < nextEvent) nextEvent = bs;
      }
      for (const blk of slotBlocks) {
        const bs = parseTimeToMinutes(blk.timeSlot);
        if (bs > t && bs < nextEvent) nextEvent = bs;
      }

      const gap = nextEvent - t;
      if (gap < 10) {
        // 5-min turnover buffer before next booking/block/end
        t = nextEvent;
        continue;
      }

      const rowDur = 10;
      rows.push({
        timeSlot: hhmm,
        endTime: formatMinutesToHHMM(t + rowDur),
        durationMinutes: rowDur,
        label: formatSlotRange(hhmm, rowDur),
        startLabel: formatTime12h(hhmm),
        maxAvailableDuration: Math.min(20, gap),
        slotBlock: null,
        isDynamic: true,
      });
      t += rowDur;
    }
    return rows;
  }

  // Multi-station mode (2 or 3 stations/slot) or full-day blocked:
  // Show canonical 10-min slots plus any :x5 start times used by existing bookings.
  const baseSlots = generateClassSlots(cls).map((s) => ({
    timeSlot: s.timeSlot,
    endTime: formatMinutesToHHMM(parseTimeToMinutes(s.timeSlot) + 10),
    durationMinutes: 10,
    label: s.label,
    startLabel: s.startLabel,
    maxAvailableDuration: s.canFit20 ? 20 : s.canFit15 ? 15 : 10,
    slotBlock: fullDayBlock || slotBlocks.find((b) => b.timeSlot === s.timeSlot) || null,
    isDynamic: false,
  }));
  const seen = new Set(baseSlots.map((s) => s.timeSlot));
  for (const b of regularBookings) {
    if (!seen.has(b.timeSlot)) {
      seen.add(b.timeSlot);
      const n = Number(b.durationMinutes);
      const dur = n === 15 || n === 20 ? n : 10;
      baseSlots.push({
        timeSlot: b.timeSlot,
        endTime: formatMinutesToHHMM(parseTimeToMinutes(b.timeSlot) + dur),
        durationMinutes: dur,
        label: formatSlotRange(b.timeSlot, dur),
        startLabel: formatTime12h(b.timeSlot),
        maxAvailableDuration: Math.min(20, end - parseTimeToMinutes(b.timeSlot)),
        slotBlock: fullDayBlock || null,
        isDynamic: false,
        isOffGrid: true,
      });
    }
  }
  return baseSlots.sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
}

export function formatLocalClock(date = new Date()) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function csvEscape(val) {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCsvFile(filename, headers, rows) {
  const lines = [headers.map(csvEscape).join(",")];
  for (const row of rows) lines.push(row.map(csvEscape).join(","));
  const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
