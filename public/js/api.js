/**
 * API client for MTECH MA Clinical Lab Scheduler Cloudflare Worker backend
 * Supports Program Coordinator session cookie, Private Instructor Link tokens,
 * and Direct Student Class Link / Class Code tokens.
 */

let activeInstructorToken = "";
let activeStudentToken = "";

export function setAccessTokens({ instructorToken = "", studentToken = "" } = {}) {
  activeInstructorToken = String(instructorToken || "").trim();
  activeStudentToken = String(studentToken || "").trim();
}

export function getAccessTokens() {
  return {
    instructorToken: activeInstructorToken,
    studentToken: activeStudentToken,
  };
}

async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (activeInstructorToken) {
    headers["X-Instructor-Token"] = activeInstructorToken;
  } else if (activeStudentToken) {
    headers["X-Student-Token"] = activeStudentToken;
  }

  let body = options.body;
  if (body !== undefined && typeof body !== "string") {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }

  const res = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers,
    body,
  });

  let data = null;
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await res.json();
  } else {
    data = { error: await res.text() };
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  bootstrap() {
    return request("/api/bootstrap");
  },

  lookupClassCode(classCode) {
    return request("/api/access/code", { method: "POST", body: { classCode } });
  },

  getAvailability(campusId, date) {
    const q = new URLSearchParams({ campusId, date });
    return request(`/api/availability?${q.toString()}`);
  },

  getSchedule(classId, startDate, endDate) {
    const q = new URLSearchParams({ classId, startDate, endDate });
    return request(`/api/schedule?${q.toString()}`);
  },

  getCoordinatorBookings(params = {}) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        q.set(k, String(v));
      }
    }
    return request(`/api/coordinator/bookings?${q.toString()}`);
  },

  regenerateToken(payload) {
    return request("/api/coordinator/tokens/regenerate", {
      method: "POST",
      body: payload,
    });
  },

  createBooking(payload) {
    return request("/api/bookings", { method: "POST", body: payload });
  },

  updateBooking(bookingId, payload) {
    return request(`/api/bookings/${encodeURIComponent(bookingId)}`, {
      method: "PUT",
      body: payload,
    });
  },

  updateBookingStatus(bookingId, status, noShowReason = "") {
    return request(`/api/bookings/${encodeURIComponent(bookingId)}/status`, {
      method: "PATCH",
      body: { status, noShowReason },
    });
  },

  deleteBooking(bookingId) {
    return request(`/api/bookings/${encodeURIComponent(bookingId)}`, {
      method: "DELETE",
    });
  },

  setupPin(pin) {
    return request("/api/auth/setup-pin", { method: "POST", body: { pin } });
  },

  loginPin(pin) {
    return request("/api/auth/login", { method: "POST", body: { pin } });
  },

  logoutPin() {
    return request("/api/auth/logout", { method: "POST" });
  },

  changePin(currentPin, newPin) {
    return request("/api/auth/pin", {
      method: "PUT",
      body: { currentPin, newPin },
    });
  },

  saveInstructors(instructors) {
    return request("/api/instructors", {
      method: "PUT",
      body: { instructors },
    });
  },

  resetInstructors() {
    return request("/api/instructors/reset", { method: "POST" });
  },

  getInstructorProcedureDurations(instructorId) {
    return request(`/api/instructors/${encodeURIComponent(instructorId)}/procedure-durations`);
  },

  updateInstructorProcedureDurations(instructorId, payload) {
    return request(`/api/instructors/${encodeURIComponent(instructorId)}/procedure-durations`, {
      method: "PUT",
      body: payload,
    });
  },

  updateSettings(settings) {
    return request("/api/settings", { method: "PUT", body: settings });
  },

  clearSchedule(confirm = "CLEAR") {
    return request("/api/coordinator/clear-schedule", {
      method: "POST",
      body: { confirm },
    });
  },

  createBlocks(payload) {
    return request("/api/blocks", { method: "POST", body: payload });
  },

  deleteBlock(blockId) {
    return request(`/api/blocks/${encodeURIComponent(blockId)}`, {
      method: "DELETE",
    });
  },
};
