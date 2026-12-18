/**
 * MTECH MA Clinical Lab Scheduler — Cloudflare Worker Backend + D1
 * Same-day student booking, 10-min / 20-min procedure slots, single-slot default,
 * strict 1-active-procedure completion gate, Extras Sign-Up standby queue,
 * PBKDF2 + timingSafeEqual configurable Instructor PIN auth, and 90-day auto-purge.
 */

const CAMPUSES = Object.freeze([
  { id: "lehi", name: "Lehi", instructorCount: 3, classCount: 4 },
  { id: "orem", name: "Orem", instructorCount: 1, classCount: 2 },
  { id: "provo", name: "Provo", instructorCount: 2, classCount: 4 },
  { id: "payson", name: "Payson", instructorCount: 2, classCount: 4 },
  { id: "heber", name: "Heber", instructorCount: 1, classCount: 2 },
]);

const INSTRUCTOR_CLASSES = Object.freeze({
  "lehi-inst-1": [
    { id: "lehi-inst-1-c1", campusId: "lehi", instructorId: "lehi-inst-1", startTime: "07:30", endTime: "10:30", label: "7:30 AM – 10:30 AM", tabLabel: "Morning Class" },
  ],
  "lehi-inst-2": [
    { id: "lehi-inst-2-c1", campusId: "lehi", instructorId: "lehi-inst-2", startTime: "11:30", endTime: "14:30", label: "11:30 AM – 2:30 PM", tabLabel: "Midday Class" },
  ],
  "lehi-inst-3": [
    { id: "lehi-inst-3-c1", campusId: "lehi", instructorId: "lehi-inst-3", startTime: "14:45", endTime: "17:45", label: "2:45 PM – 5:45 PM", tabLabel: "Class 1 · Afternoon" },
    { id: "lehi-inst-3-c2", campusId: "lehi", instructorId: "lehi-inst-3", startTime: "18:00", endTime: "21:00", label: "6:00 PM – 9:00 PM", tabLabel: "Class 2 · Evening" },
  ],
  "orem-inst-1": [
    { id: "orem-inst-1-c1", campusId: "orem", instructorId: "orem-inst-1", startTime: "07:30", endTime: "10:30", label: "7:30 AM – 10:30 AM", tabLabel: "Class 1 · Morning" },
    { id: "orem-inst-1-c2", campusId: "orem", instructorId: "orem-inst-1", startTime: "11:30", endTime: "14:30", label: "11:30 AM – 2:30 PM", tabLabel: "Class 2 · Midday" },
  ],
  "provo-inst-1": [
    { id: "provo-inst-1-c1", campusId: "provo", instructorId: "provo-inst-1", startTime: "07:30", endTime: "10:30", label: "7:30 AM – 10:30 AM", tabLabel: "Class 1 · Morning" },
    { id: "provo-inst-1-c2", campusId: "provo", instructorId: "provo-inst-1", startTime: "11:30", endTime: "14:30", label: "11:30 AM – 2:30 PM", tabLabel: "Class 2 · Midday" },
  ],
  "provo-inst-2": [
    { id: "provo-inst-2-c1", campusId: "provo", instructorId: "provo-inst-2", startTime: "14:45", endTime: "17:45", label: "2:45 PM – 5:45 PM", tabLabel: "Class 1 · Afternoon" },
    { id: "provo-inst-2-c2", campusId: "provo", instructorId: "provo-inst-2", startTime: "18:00", endTime: "21:00", label: "6:00 PM – 9:00 PM", tabLabel: "Class 2 · Evening" },
  ],
  "payson-inst-1": [
    { id: "payson-inst-1-c1", campusId: "payson", instructorId: "payson-inst-1", startTime: "07:30", endTime: "10:30", label: "7:30 AM – 10:30 AM", tabLabel: "Class 1 · Morning" },
    { id: "payson-inst-1-c2", campusId: "payson", instructorId: "payson-inst-1", startTime: "11:30", endTime: "14:30", label: "11:30 AM – 2:30 PM", tabLabel: "Class 2 · Midday" },
  ],
  "payson-inst-2": [
    { id: "payson-inst-2-c1", campusId: "payson", instructorId: "payson-inst-2", startTime: "14:45", endTime: "17:45", label: "2:45 PM – 5:45 PM", tabLabel: "Class 1 · Afternoon" },
    { id: "payson-inst-2-c2", campusId: "payson", instructorId: "payson-inst-2", startTime: "18:00", endTime: "21:00", label: "6:00 PM – 9:00 PM", tabLabel: "Class 2 · Evening" },
  ],
  "heber-inst-1": [
    { id: "heber-inst-1-c1", campusId: "heber", instructorId: "heber-inst-1", startTime: "07:30", endTime: "10:30", label: "7:30 AM – 10:30 AM", tabLabel: "Class 1 · Morning" },
    { id: "heber-inst-1-c2", campusId: "heber", instructorId: "heber-inst-1", startTime: "11:30", endTime: "14:30", label: "11:30 AM – 2:30 PM", tabLabel: "Class 2 · Midday" },
  ],
});

const CLASS_BY_ID = Object.freeze(
  Object.values(INSTRUCTOR_CLASSES)
    .flat()
    .reduce((acc, cls) => {
      acc[cls.id] = cls;
      return acc;
    }, {})
);

const VISIT_REASONS = Object.freeze([
  "Administer Ear Drops",
  "Administer Eye Drops",
  "Administer Oral Medication",
  "Administer Oxygen/Change Tank",
  "Administer Rectal Medication",
  "Apical Pulse",
  "Apply & Remove PPE",
  "Apply Cravat Bandage",
  "Apply Figure Eight Bandage",
  "Apply Spiral Bandage",
  "Apply Tube Gauze",
  "Arm Sling",
  "Assist with Surgery/Suturing",
  "Auditory Screening",
  "Autoclave & Sterilization",
  "Autoclave Instruments",
  "Axillary Temp",
  "Basic Clinical",
  "Blood Glucose",
  "Blood Pressure",
  "Body Mechanics - Verbal",
  "Butterfly Method",
  "Cholesterol",
  "Collect Sputum",
  "Diabetic Foot Exam",
  "Dietary Instruction",
  "ECG",
  "EKG",
  "Explain Office Policies",
  "Female Catheterization",
  "Fracture Care",
  "GYN Exam/Pap Test",
  "Handwashing",
  "Health History",
  "Height/Weight",
  "Hematocrit",
  "Hemoglobin",
  "Hemoglobin A1C",
  "Holter Monitor",
  "IM / SubQ Injections",
  "In Person Screening",
  "Incentive Spirometry",
  "Infant Rectal Temperature",
  "Instruct Clean Catch",
  "Intradermal Injection",
  "Intramuscular Injection",
  "Inventory",
  "Irrigate the Ear",
  "Irrigate the Eye",
  "Ishihara Color Vision",
  "IV",
  "Jaeger System",
  "Maintain Equipment",
  "Male Catheterization",
  "Medication from Ampule",
  "Mock Exposure Event",
  "Mononucleosis",
  "Multi-Dose Vial",
  "Nasal Swab",
  "Nebulizer",
  "Needle to Syringe",
  "Newborn Screening",
  "Nonverbal Communication",
  "Oral Temp",
  "Organize Chart",
  "Orthostatic BP",
  "Peak Flow",
  "Pediatric Measurements",
  "Pediatric Snellen Chart",
  "Perform Pregnancy Test",
  "Position Patient",
  "Prepare RX",
  "Prepare Skin for Surgery",
  "Prepare Sterile Field",
  "Prepare/Maintain Exam Room",
  "Pulse & Resp",
  "Pulse Ox",
  "Puncture Skin w/ Lancet",
  "Rapid Strep Test",
  "Reconstitute Powder",
  "Record Medication in Chart",
  "Rectal Temp",
  "Remove Non-Sterile Gloves",
  "Remove Sutures/Staples",
  "Safety",
  "Sanitize Instruments",
  "Sed Rate",
  "Self Shot",
  "Skills Check-Off",
  "Snellen Chart",
  "Spirometry / PFT",
  "Sterile Gloving",
  "Stool Specimen Collection",
  "Straight Needle Method",
  "Subcutaneous Injection",
  "Surgical Hand Washing",
  "Syncope",
  "Teach Breast Self Exam",
  "Teach Testicular Exam",
  "Telephone PT Test Results",
  "Temporal Temperature",
  "Throat Culture",
  "Tympanic Temperature",
  "Urinalysis / Strep Test",
  "Urine Reagent Strip Test",
  "Use a Cane",
  "Use a Microscope",
  "Use a Walker",
  "Use Crutches",
  "Vastus Lateralis Injection",
  "Venipuncture / Blood Draw",
  "Ventrogluteal Injection",
  "Vital Signs",
  "Wheelchair to Exam Table",
  "Wound Care",
  "Wound Culture",
  "Wrap Instruments",
  "Z-Track Injection",
  "Other",
]);

const GENERAL_PRACTICE_REASON = "General Practice";
const PRACTICE_REASONS = Object.freeze([GENERAL_PRACTICE_REASON, ...VISIT_REASONS]);

const MEETING_TOPICS = Object.freeze([
  "1-on-1 Check-In",
  "Procedure / Skill Review",
  "Grades / Progress Review",
  "Make-Up / Attendance Discussion",
  "Externship / Clinical Prep",
  "Other",
]);

const MEETING_STATION = "Instructor Desk / Office";

const STATIONS = Object.freeze(["Exam Room 1", "Exam Room 2", "Phlebotomy Chair"]);
const EXTRA_STATIONS = Object.freeze(["First Available", "Exam Room 1", "Exam Room 2", "Phlebotomy Chair"]);
const STATUSES = Object.freeze(["Scheduled", "Checked In", "Completed", "No-Show"]);
const BLOCK_REASONS = Object.freeze([
  "Lecture Only",
  "Exam Day",
  "Campus Holiday",
  "Skills Testing",
  "Equipment Maintenance",
  "Other",
]);

const BASE_SLOT_MINUTES = 10;
const TICK_MINUTES = 5;
const ALLOWED_DURATIONS = Object.freeze([10, 15, 20]);
const MEETING_DURATIONS = Object.freeze([10, 20]);

const DEFAULT_PROCEDURE_DURATIONS = Object.freeze({
  "Vital Signs": 10,
  "IM / SubQ Injections": 10,
  "Urinalysis / Strep Test": 10,
  "Venipuncture / Blood Draw": 20,
  "Butterfly Method": 20,
  "Straight Needle Method": 20,
  "Needle to Syringe": 20,
  "IV": 20,
  "EKG": 20,
  "ECG": 20,
  "Holter Monitor": 20,
  "Spirometry / PFT": 20,
  "Incentive Spirometry": 20,
  "Nebulizer": 20,
  "Administer Oxygen/Change Tank": 20,
  "Autoclave & Sterilization": 20,
  "Autoclave Instruments": 20,
  "Wrap Instruments": 20,
  "Prepare Sterile Field": 20,
  "Assist with Surgery/Suturing": 20,
  "Prepare Skin for Surgery": 20,
  "Remove Sutures/Staples": 20,
  "Wound Care": 20,
  "Wound Culture": 20,
  "Fracture Care": 20,
  "Irrigate the Ear": 20,
  "Irrigate the Eye": 20,
  "GYN Exam/Pap Test": 20,
  "Male Catheterization": 20,
  "Female Catheterization": 20,
  "Diabetic Foot Exam": 20,
  "Health History": 20,
  "Newborn Screening": 20,
  "Skills Check-Off": 20,
  "Other": 10,
});

const SESSION_COOKIE_NAME = "mtech_inst_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const PIN_RE = /^\d{4,8}$/;

/* ---------------- Date, Name & Slot Utilities ---------------- */

function normalizeStudentName(name) {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function getDenverToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Denver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDays(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function parseTimeToMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function formatMinutesToHHMM(totalMinutes) {
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`;
}

function formatTime12h(hhmm) {
  if (!hhmm || !TIME_RE.test(hhmm)) return hhmm || "";
  const [hRaw, m] = hhmm.split(":").map(Number);
  const ampm = hRaw >= 12 ? "PM" : "AM";
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

function generateClassSlots(cls) {
  const start = parseTimeToMinutes(cls.startTime);
  const end = parseTimeToMinutes(cls.endTime);
  const slots = [];
  for (let t = start; t < end; t += BASE_SLOT_MINUTES) {
    slots.push(formatMinutesToHHMM(t));
  }
  return slots;
}

function normalizeDuration(val) {
  const n = Number(val);
  return ALLOWED_DURATIONS.includes(n) ? n : 10;
}

function getDefaultProcedureDuration(visitReason) {
  return DEFAULT_PROCEDURE_DURATIONS[visitReason] || 10;
}

function getDefaultPracticeDuration(visitReason) {
  if (visitReason === GENERAL_PRACTICE_REASON) return 10;
  return getDefaultProcedureDuration(visitReason);
}

function getCoveredTicks(timeSlot, durationMinutes) {
  if (!TIME_RE.test(timeSlot)) return [];
  const dur = normalizeDuration(durationMinutes);
  const start = parseTimeToMinutes(timeSlot);
  const ticks = [];
  for (let offset = 0; offset < dur; offset += TICK_MINUTES) {
    ticks.push(formatMinutesToHHMM(start + offset));
  }
  return ticks;
}

function isValidSlotForClass(cls, timeSlot, durationMinutes = 10, stepMinutes = TICK_MINUTES) {
  if (!TIME_RE.test(timeSlot)) return false;
  const start = parseTimeToMinutes(cls.startTime);
  const end = parseTimeToMinutes(cls.endTime);
  const val = parseTimeToMinutes(timeSlot);
  if (val < start || val + durationMinutes > end) return false;
  return (val - start) % stepMinutes === 0;
}

/* ---------------- Crypto & Auth Utilities ---------------- */

function bytesToHex(bytes) {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function base64UrlEncode(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecodeToBytes(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function generateRandomHex(numBytes = 16) {
  const bytes = new Uint8Array(numBytes);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function hashPinPBKDF2(pin, saltHex) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: hexToBytes(saltHex), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMaterial,
    256
  );
  return new Uint8Array(derived);
}

async function verifyPinHash(candidatePin, saltHex, storedHashHex) {
  if (!saltHex || !storedHashHex) return false;
  const candidateBytes = await hashPinPBKDF2(candidatePin, saltHex);
  const storedBytes = hexToBytes(storedHashHex);
  if (candidateBytes.byteLength !== storedBytes.byteLength) return false;
  return crypto.subtle.timingSafeEqual(candidateBytes, storedBytes);
}

async function getOrCreateSigningSecret(env) {
  if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 16) return env.SESSION_SECRET;
  const existing = await env.DB.prepare("SELECT value FROM settings WHERE key = ?")
    .bind("session_signing_secret")
    .first();
  if (existing?.value) return existing.value;
  const fresh = generateRandomHex(32);
  await env.DB.prepare(
    "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))"
  )
    .bind("session_signing_secret", fresh)
    .run();
  const confirmed = await env.DB.prepare("SELECT value FROM settings WHERE key = ?")
    .bind("session_signing_secret")
    .first();
  return confirmed?.value || fresh;
}

const CAMPUS_CODE_PREFIX = Object.freeze({
  lehi: "LH",
  orem: "OR",
  provo: "PR",
  payson: "PY",
  heber: "HB",
});
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function generateClassCode(campusId) {
  const prefix = CAMPUS_CODE_PREFIX[campusId] || "MT";
  const arr = new Uint8Array(5);
  crypto.getRandomValues(arr);
  let suffix = "";
  for (let i = 0; i < 5; i++) suffix += CODE_ALPHABET[arr[i] % CODE_ALPHABET.length];
  return `${prefix}-${suffix}`;
}

function normalizeClassCode(input) {
  const cleaned = String(input || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (cleaned.length < 4 || cleaned.length > 12) return "";
  if (cleaned.length === 7) return `${cleaned.slice(0, 2)}-${cleaned.slice(2)}`;
  return cleaned;
}

async function ensureAccessTokens(env) {
  const { results: missingInst } = await env.DB.prepare(
    "SELECT id FROM instructors WHERE access_token = '' OR access_token IS NULL"
  ).all();
  for (const row of missingInst || []) {
    await env.DB.prepare(
      "UPDATE instructors SET access_token = ?, updated_at = datetime('now') WHERE id = ? AND (access_token = '' OR access_token IS NULL)"
    )
      .bind(generateRandomHex(16), row.id)
      .run();
  }

  const { results: existingClasses } = await env.DB.prepare("SELECT class_id FROM class_access").all();
  const existingSet = new Set((existingClasses || []).map((r) => r.class_id));
  for (const cls of Object.values(CLASS_BY_ID)) {
    if (existingSet.has(cls.id)) continue;
    await env.DB.prepare(
      "INSERT OR IGNORE INTO class_access (class_id, instructor_id, campus_id, student_token, class_code, updated_at) VALUES (?, ?, ?, ?, ?, datetime('now'))"
    )
      .bind(cls.id, cls.instructorId, cls.campusId, generateRandomHex(16), generateClassCode(cls.campusId))
      .run();
  }
}

async function signSessionToken(secretHex) {
  const payload = {
    role: "coordinator",
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
    jti: crypto.randomUUID(),
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secretHex),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  return `${payloadB64}.${base64UrlEncode(sig)}`;
}

async function verifySessionToken(token, secretHex) {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secretHex),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const expectedSig = new Uint8Array(
      await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64))
    );
    const providedSig = base64UrlDecodeToBytes(sigB64);
    if (expectedSig.byteLength !== providedSig.byteLength) return false;
    if (!crypto.subtle.timingSafeEqual(expectedSig, providedSig)) return false;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecodeToBytes(payloadB64)));
    return (
      (payload.role === "coordinator" || payload.role === "instructor") &&
      typeof payload.exp === "number" &&
      payload.exp > Date.now()
    );
  } catch {
    return false;
  }
}

function getCookie(request, name) {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return null;
}

function buildSessionCookie(token, isHttps, clear = false) {
  const secureFlag = isHttps ? "; Secure" : "";
  if (clear) {
    return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureFlag}`;
  }
  return `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secureFlag}`;
}

async function isCoordinatorAuthenticated(request, env) {
  const token = getCookie(request, SESSION_COOKIE_NAME);
  if (!token) return false;
  const secret = await getOrCreateSigningSecret(env);
  return verifySessionToken(token, secret);
}

/**
 * Resolves strict role & scope for every request:
 *  - Explicit X-Instructor-Token header -> role: "instructor" scoped to 1 instructorId
 *  - Explicit X-Student-Token header    -> role: "student" scoped to 1 classId (today only)
 *  - Valid Coordinator session cookie   -> role: "coordinator" (full access + 3-month all-sign-ups)
 *  - Otherwise                          -> role: "guest" (portal entry screen only)
 */
async function resolveAccessContext(request, env) {
  const instToken = (request.headers.get("X-Instructor-Token") || "").trim();
  const studentToken = (request.headers.get("X-Student-Token") || "").trim();

  if (instToken) {
    if (!/^[a-f0-9]{16,64}$/i.test(instToken)) {
      return { role: "guest", isCoordinator: false, canManageSchedule: false, invalidToken: true, allowedClassIds: [] };
    }
    const row = await env.DB.prepare(
      "SELECT id, campus_id, name FROM instructors WHERE access_token = ? AND access_token != ''"
    )
      .bind(instToken)
      .first();
    if (!row) {
      return { role: "guest", isCoordinator: false, canManageSchedule: false, invalidToken: true, allowedClassIds: [] };
    }
    const allowedClassIds = (INSTRUCTOR_CLASSES[row.id] || []).map((c) => c.id);
    return {
      role: "instructor",
      isCoordinator: false,
      canManageSchedule: true,
      instructorId: row.id,
      instructorName: row.name,
      campusId: row.campus_id,
      classId: null,
      allowedClassIds,
      invalidToken: false,
    };
  }

  if (studentToken) {
    if (!/^[a-f0-9]{16,64}$/i.test(studentToken)) {
      return { role: "guest", isCoordinator: false, canManageSchedule: false, invalidToken: true, allowedClassIds: [] };
    }
    const row = await env.DB.prepare(
      "SELECT class_id, instructor_id, campus_id, class_code FROM class_access WHERE student_token = ?"
    )
      .bind(studentToken)
      .first();
    if (!row || !CLASS_BY_ID[row.class_id]) {
      return { role: "guest", isCoordinator: false, canManageSchedule: false, invalidToken: true, allowedClassIds: [] };
    }
    return {
      role: "student",
      isCoordinator: false,
      canManageSchedule: false,
      instructorId: row.instructor_id,
      campusId: row.campus_id,
      classId: row.class_id,
      classCode: row.class_code,
      allowedClassIds: [row.class_id],
      invalidToken: false,
    };
  }

  if (await isCoordinatorAuthenticated(request, env)) {
    return {
      role: "coordinator",
      isCoordinator: true,
      canManageSchedule: true,
      instructorId: null,
      campusId: null,
      classId: null,
      allowedClassIds: Object.keys(CLASS_BY_ID),
      invalidToken: false,
    };
  }

  return {
    role: "guest",
    isCoordinator: false,
    canManageSchedule: false,
    instructorId: null,
    campusId: null,
    classId: null,
    allowedClassIds: [],
    invalidToken: false,
  };
}

function canAccessClass(access, classId) {
  if (access.isCoordinator) return Boolean(CLASS_BY_ID[classId]);
  return access.allowedClassIds.includes(classId);
}

function canManageClass(access, classId) {
  if (access.isCoordinator) return Boolean(CLASS_BY_ID[classId]);
  return access.role === "instructor" && access.allowedClassIds.includes(classId);
}

/* ---------------- Settings & Retention Helpers ---------------- */

async function loadSettingsMap(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
  const map = {};
  for (const row of results || []) map[row.key] = row.value;
  return map;
}

async function loadInstructorProcedureDurations(env, instructorId) {
  const { results } = await env.DB.prepare(
    "SELECT visit_reason, duration_minutes FROM instructor_procedure_durations WHERE instructor_id = ?"
  )
    .bind(instructorId)
    .all();

  const customOverrides = {};
  for (const row of results || []) {
    if (VISIT_REASONS.includes(row.visit_reason)) {
      customOverrides[row.visit_reason] = normalizeDuration(row.duration_minutes);
    }
  }

  const durations = {};
  let customCount = 0;
  for (const reason of VISIT_REASONS) {
    const defDur = getDefaultProcedureDuration(reason);
    const actual = customOverrides[reason] ?? defDur;
    durations[reason] = actual;
    if (actual !== defDur) customCount += 1;
  }

  return { durations, customOverrides, customCount };
}

async function getInstructorProcedureDuration(env, instructorId, visitReason) {
  const row = await env.DB.prepare(
    "SELECT duration_minutes FROM instructor_procedure_durations WHERE instructor_id = ? AND visit_reason = ?"
  )
    .bind(instructorId, visitReason)
    .first();
  if (row) return normalizeDuration(row.duration_minutes);
  return getDefaultProcedureDuration(visitReason);
}

async function loadInstructorPracticeDurations(env, instructorId) {
  const { results } = await env.DB.prepare(
    "SELECT visit_reason, duration_minutes FROM instructor_practice_durations WHERE instructor_id = ?"
  )
    .bind(instructorId)
    .all();

  const customOverrides = {};
  for (const row of results || []) {
    if (PRACTICE_REASONS.includes(row.visit_reason)) {
      customOverrides[row.visit_reason] = normalizeDuration(row.duration_minutes);
    }
  }

  const durations = {};
  let customCount = 0;
  for (const reason of PRACTICE_REASONS) {
    const defDur = getDefaultPracticeDuration(reason);
    const actual = customOverrides[reason] ?? defDur;
    durations[reason] = actual;
    if (actual !== defDur) customCount += 1;
  }

  return { durations, customOverrides, customCount };
}

async function getInstructorPracticeDuration(env, instructorId, visitReason) {
  const row = await env.DB.prepare(
    "SELECT duration_minutes FROM instructor_practice_durations WHERE instructor_id = ? AND visit_reason = ?"
  )
    .bind(instructorId, visitReason)
    .first();
  if (row) return normalizeDuration(row.duration_minutes);
  return getDefaultPracticeDuration(visitReason);
}

function getPublicSettings(settingsMap) {
  const rawStations = Number(settingsMap.stations_per_slot);
  const stationsPerSlot = [1, 2, 3].includes(rawStations) ? rawStations : 1;
  const pinConfigured = settingsMap.pin_configured === "true" && Boolean(settingsMap.instructor_pin_hash);
  return {
    slotDurationMinutes: BASE_SLOT_MINUTES,
    allowedDurations: ALLOWED_DURATIONS,
    stationsPerSlot,
    sameDayOnly: true,
    pinConfigured,
  };
}

async function runRetentionPurge(env, today) {
  const cutoffDate = addDays(today, -90);
  const deletedBookings = await env.DB.prepare("DELETE FROM bookings WHERE date < ?").bind(cutoffDate).run();
  const deletedBlocks = await env.DB.prepare("DELETE FROM blocked_times WHERE date < ?").bind(cutoffDate).run();
  await env.DB.prepare(
    "INSERT INTO settings (key, value, updated_at) VALUES ('last_purge_date', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
  )
    .bind(today)
    .run();
  console.log(
    JSON.stringify({
      message: "retention_purge_completed",
      cutoffDate,
      deletedBookings: deletedBookings.meta?.changes ?? 0,
      deletedBlocks: deletedBlocks.meta?.changes ?? 0,
    })
  );
}

async function maybeTriggerDailyPurge(env, today) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'last_purge_date'").first();
  if (row?.value === today) return;
  await runRetentionPurge(env, today);
}

/* ---------------- Eligibility, Overlap & Conflict Validation ---------------- */

async function validateBookingRules(
  env,
  { cls, date, timeSlot, durationMinutes, station, studentName, isExtra, isMeeting = false, excludeBookingId = null }
) {
  const [blocksRes, bookingsRes, settingsMap] = await Promise.all([
    env.DB.prepare("SELECT id, time_slot, reason FROM blocked_times WHERE class_id = ? AND date = ?")
      .bind(cls.id, date)
      .all(),
    env.DB.prepare(
      "SELECT id, time_slot, duration_minutes, station, student_name, visit_reason, status, is_extra, is_meeting, is_practice FROM bookings WHERE class_id = ? AND date = ?"
    )
      .bind(cls.id, date)
      .all(),
    loadSettingsMap(env),
  ]);

  const blocks = blocksRes.results || [];
  const fullDayBlock = blocks.find((b) => b.time_slot === "");
  if (fullDayBlock) {
    return {
      ok: false,
      status: 409,
      error: `This class day is blocked (${fullDayBlock.reason}) and unavailable for sign-ups.`,
    };
  }

  const allExisting = (bookingsRes.results || []).filter((b) => b.id !== excludeBookingId);
  const { stationsPerSlot } = getPublicSettings(settingsMap);
  const normTarget = normalizeStudentName(studentName);

  // Build map of 5-min ticks covered by any 10-min slot block
  const blockByTick = new Map();
  for (const b of blocks) {
    if (!b.time_slot) continue;
    for (const tick of getCoveredTicks(b.time_slot, BASE_SLOT_MINUTES)) {
      blockByTick.set(tick, b);
    }
  }

  // Separate rules for Meet with Instructor (1-on-1) — kept completely separate from lab procedures
  if (isMeeting) {
    const meetingBookings = allExisting.filter((b) => Boolean(b.is_meeting));
    const activeMeeting = meetingBookings.find(
      (b) => normalizeStudentName(b.student_name) === normTarget && b.status !== "Completed"
    );
    if (activeMeeting) {
      return {
        ok: false,
        status: 409,
        error: `${studentName} already has an active instructor meeting at ${formatTime12h(activeMeeting.time_slot)} (${activeMeeting.visit_reason} — ${activeMeeting.status}). Complete, reschedule, or cancel that meeting before scheduling another.`,
      };
    }

    const coveredTicks = getCoveredTicks(timeSlot, durationMinutes);
    for (const tick of coveredTicks) {
      const slotBlock = blockByTick.get(tick);
      if (slotBlock) {
        return {
          ok: false,
          status: 409,
          error: `The ${formatTime12h(slotBlock.time_slot)} time slot is blocked (${slotBlock.reason}).`,
        };
      }
      const overlappingMeeting = meetingBookings.find((b) =>
        getCoveredTicks(b.time_slot, b.duration_minutes || 10).includes(tick)
      );
      if (overlappingMeeting) {
        return {
          ok: false,
          status: 409,
          error: `The instructor already has a 1-on-1 meeting scheduled during ${formatTime12h(tick)}. Please select another open meeting time.`,
        };
      }
    }

    return { ok: true };
  }

  // Lab procedure bookings only (exclude instructor meetings so meetings never block lab slots or the 1-procedure gate)
  const labBookings = allExisting.filter((b) => !b.is_meeting);

  // 1. Strict single-active-procedure completion gate per student per class day
  const studentBookings = labBookings.filter(
    (b) => normalizeStudentName(b.student_name) === normTarget
  );
  const activeIncomplete = studentBookings.find((b) => b.status !== "Completed");

  if (activeIncomplete) {
    const activeLabel = activeIncomplete.is_practice
      ? activeIncomplete.visit_reason === GENERAL_PRACTICE_REASON
        ? GENERAL_PRACTICE_REASON
        : `Practice: ${activeIncomplete.visit_reason}`
      : activeIncomplete.visit_reason;
    if (activeIncomplete.is_extra) {
      return {
        ok: false,
        status: 409,
        error: `${studentName} already has an active Extras Sign-Up (${activeLabel} — ${activeIncomplete.status}). Complete or cancel that entry before signing up again.`,
      };
    }
    return {
      ok: false,
      status: 409,
      error: `${studentName} already has an active ${activeIncomplete.is_practice ? "practice" : "procedure"} slot at ${formatTime12h(activeIncomplete.time_slot)} (${activeLabel} — ${activeIncomplete.status}). You cannot sign up for a second slot or join the Extras list until your first slot is marked Completed.`,
    };
  }

  // 2. Extras Queue specific rule
  const regularBookings = labBookings.filter((b) => !b.is_extra);
  if (isExtra) {
    const hasCompletedFirst = studentBookings.some((b) => b.status === "Completed");
    if (!hasCompletedFirst) {
      // Check if any unblocked regular window of durationMinutes still has open capacity today
      const startMin = parseTimeToMinutes(cls.startTime);
      const endMin = parseTimeToMinutes(cls.endTime);
      const checkDur = normalizeDuration(durationMinutes);
      let hasOpenRegularSlot = false;
      for (let t = startMin; t + checkDur <= endMin; t += TICK_MINUTES) {
        const candidateTicks = getCoveredTicks(formatMinutesToHHMM(t), checkDur);
        const fits = candidateTicks.every((tick) => {
          if (blockByTick.has(tick)) return false;
          const occCount = regularBookings.filter((b) =>
            getCoveredTicks(b.time_slot, b.duration_minutes || 10).includes(tick)
          ).length;
          return occCount < stationsPerSlot;
        });
        if (fits) {
          hasOpenRegularSlot = true;
          break;
        }
      }
      if (hasOpenRegularSlot) {
        return {
          ok: false,
          status: 409,
          error: `Regular time slots are still open today. Please sign up for a regular slot for your first procedure — you can join the Extras Sign-Up list once your first procedure is marked Completed (or if all regular slots fill up).`,
        };
      }
    }
    return { ok: true };
  }

  // 3. Regular time slot block + exact 5-minute tick overlap + capacity checks
  const coveredTicks = getCoveredTicks(timeSlot, durationMinutes);
  for (const tick of coveredTicks) {
    const slotBlock = blockByTick.get(tick);
    if (slotBlock) {
      return {
        ok: false,
        status: 409,
        error: `The ${formatTime12h(slotBlock.time_slot)} time slot is blocked (${slotBlock.reason}).`,
      };
    }
  }

  for (const tick of coveredTicks) {
    const overlapping = regularBookings.filter((b) =>
      getCoveredTicks(b.time_slot, b.duration_minutes || 10).includes(tick)
    );
    if (overlapping.some((b) => b.station === station)) {
      return {
        ok: false,
        status: 409,
        error: `${station} is already booked during ${formatTime12h(tick)}. Choose another station or time.`,
      };
    }
    if (overlapping.length >= stationsPerSlot) {
      return {
        ok: false,
        status: 409,
        error: `The ${formatTime12h(tick)} time block is already taken (${stationsPerSlot} of ${stationsPerSlot} booked).`,
      };
    }
  }

  return { ok: true };
}

/* ---------------- JSON Helpers ---------------- */

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function errorResponse(message, status = 400, extra = {}) {
  return jsonResponse({ error: message, ...extra }, status);
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/* ---------------- API Route Handlers ---------------- */

async function handleBootstrap(request, env) {
  const today = getDenverToday();
  await ensureAccessTokens(env);
  const [settingsMap, access] = await Promise.all([
    loadSettingsMap(env),
    resolveAccessContext(request, env),
  ]);

  const basePayload = {
    today,
    minBookDate: today,
    maxBookDate: today,
    maxBlockDate: addDays(today, 90),
    purgeCutoffDate: addDays(today, -90),
    settings: getPublicSettings(settingsMap),
    auth: {
      role: access.role,
      isCoordinator: access.isCoordinator,
      canManageSchedule: access.canManageSchedule,
      isInstructor: access.canManageSchedule,
      scopedInstructorId: access.instructorId || null,
      scopedCampusId: access.campusId || null,
      scopedClassId: access.classId || null,
      classCode: access.classCode || null,
      invalidToken: Boolean(access.invalidToken),
    },
    meta: {
      visitReasons: VISIT_REASONS,
      generalPracticeReason: GENERAL_PRACTICE_REASON,
      practiceReasons: PRACTICE_REASONS,
      meetingTopics: MEETING_TOPICS,
      meetingStation: MEETING_STATION,
      stations: STATIONS,
      extraStations: EXTRA_STATIONS,
      statuses: STATUSES,
      blockReasons: BLOCK_REASONS,
      allowedDurations: ALLOWED_DURATIONS,
    },
    serverTime: new Date().toISOString(),
  };

  // Unauthenticated guests see ONLY the portal entry screen — zero campuses or instructor names
  if (access.role === "guest") {
    return jsonResponse({
      ...basePayload,
      campuses: [],
      instructors: [],
    });
  }

  if (access.role === "coordinator") {
    const [instructorsRes, accessRes] = await Promise.all([
      env.DB.prepare(
        "SELECT id, campus_id, name, default_name, shift_label, sort_order, access_token FROM instructors ORDER BY campus_id, sort_order"
      ).all(),
      env.DB.prepare("SELECT class_id, student_token, class_code FROM class_access").all(),
    ]);
    const classAccessMap = {};
    for (const r of accessRes.results || []) {
      classAccessMap[r.class_id] = { studentToken: r.student_token, classCode: r.class_code };
    }
    const instructors = (instructorsRes.results || []).map((row) => ({
      id: row.id,
      campusId: row.campus_id,
      name: row.name,
      defaultName: row.default_name,
      shiftLabel: row.shift_label,
      sortOrder: row.sort_order,
      accessToken: row.access_token,
      classes: (INSTRUCTOR_CLASSES[row.id] || []).map((c) => ({
        ...c,
        studentToken: classAccessMap[c.id]?.studentToken || "",
        classCode: classAccessMap[c.id]?.classCode || "",
      })),
    }));
    return jsonResponse({
      ...basePayload,
      campuses: CAMPUSES,
      instructors,
    });
  }

  if (access.role === "instructor") {
    const [instRow, accessRes] = await Promise.all([
      env.DB.prepare(
        "SELECT id, campus_id, name, default_name, shift_label, sort_order FROM instructors WHERE id = ?"
      )
        .bind(access.instructorId)
        .first(),
      env.DB.prepare("SELECT class_id, student_token, class_code FROM class_access WHERE instructor_id = ?")
        .bind(access.instructorId)
        .all(),
    ]);
    if (!instRow) return errorResponse("Instructor record not found.", 404);
    const classAccessMap = {};
    for (const r of accessRes.results || []) {
      classAccessMap[r.class_id] = { studentToken: r.student_token, classCode: r.class_code };
    }
    const campus = CAMPUSES.find((c) => c.id === instRow.campus_id);
    const ownClasses = (INSTRUCTOR_CLASSES[instRow.id] || []).map((c) => ({
      ...c,
      studentToken: classAccessMap[c.id]?.studentToken || "",
      classCode: classAccessMap[c.id]?.classCode || "",
    }));
    return jsonResponse({
      ...basePayload,
      campuses: campus ? [{ ...campus, instructorCount: 1, classCount: ownClasses.length }] : [],
      instructors: [
        {
          id: instRow.id,
          campusId: instRow.campus_id,
          name: instRow.name,
          defaultName: instRow.default_name,
          shiftLabel: instRow.shift_label,
          sortOrder: instRow.sort_order,
          classes: ownClasses,
        },
      ],
    });
  }

  // role === "student": strictly scoped to 1 class only (no tokens of any other class/instructor)
  const instRow = await env.DB.prepare(
    "SELECT id, campus_id, name, default_name, shift_label, sort_order FROM instructors WHERE id = ?"
  )
    .bind(access.instructorId)
    .first();
  if (!instRow) return errorResponse("Class instructor not found.", 404);
  const campus = CAMPUSES.find((c) => c.id === instRow.campus_id);
  const ownClass = CLASS_BY_ID[access.classId];
  return jsonResponse({
    ...basePayload,
    campuses: campus ? [{ ...campus, instructorCount: 1, classCount: 1 }] : [],
    instructors: [
      {
        id: instRow.id,
        campusId: instRow.campus_id,
        name: instRow.name,
        defaultName: instRow.default_name,
        shiftLabel: instRow.shift_label,
        sortOrder: instRow.sort_order,
        classes: ownClass ? [{ ...ownClass, classCode: access.classCode }] : [],
      },
    ],
  });
}

async function handleLookupClassCode(request, env) {
  await ensureAccessTokens(env);
  const body = await readJsonBody(request);
  const normalized = normalizeClassCode(body?.classCode);
  if (!normalized) {
    return errorResponse("Please enter a valid Class Code (for example, LH-7K4M2).");
  }
  const row = await env.DB.prepare(
    `SELECT ca.class_id, ca.instructor_id, ca.campus_id, ca.student_token, ca.class_code, i.name AS instructor_name
     FROM class_access ca
     JOIN instructors i ON i.id = ca.instructor_id
     WHERE UPPER(REPLACE(ca.class_code, '-', '')) = UPPER(REPLACE(?, '-', ''))`
  )
    .bind(normalized)
    .first();
  if (!row || !CLASS_BY_ID[row.class_id]) {
    return errorResponse("Class Code not recognized. Please check the code provided by your instructor.", 404);
  }
  return jsonResponse({
    studentToken: row.student_token,
    classId: row.class_id,
    classCode: row.class_code,
    instructorName: row.instructor_name,
    classLabel: CLASS_BY_ID[row.class_id].label,
  });
}

async function handleAvailability(url, request, env) {
  const access = await resolveAccessContext(request, env);
  if (access.role !== "coordinator" && access.role !== "instructor") {
    return errorResponse("Access restricted. Use your class link or Coordinator login.", 403);
  }

  const campusId = url.searchParams.get("campusId") || access.campusId || "lehi";
  if (access.role === "instructor" && campusId !== access.campusId) {
    return errorResponse("Instructors can only view availability for their own classes.", 403);
  }

  const date = url.searchParams.get("date") || getDenverToday();
  if (!DATE_RE.test(date)) return errorResponse("Invalid date format.");

  const [bookingsRes, blocksRes, settingsMap] = await Promise.all([
    access.role === "instructor"
      ? env.DB.prepare(
          "SELECT class_id, time_slot, duration_minutes, status, is_extra, is_meeting FROM bookings WHERE instructor_id = ? AND date = ?"
        )
          .bind(access.instructorId, date)
          .all()
      : env.DB.prepare(
          "SELECT class_id, time_slot, duration_minutes, status, is_extra, is_meeting FROM bookings WHERE campus_id = ? AND date = ?"
        )
          .bind(campusId, date)
          .all(),
    access.role === "instructor"
      ? env.DB.prepare(
          "SELECT class_id, time_slot, reason FROM blocked_times WHERE instructor_id = ? AND date = ?"
        )
          .bind(access.instructorId, date)
          .all()
      : env.DB.prepare(
          "SELECT class_id, time_slot, reason FROM blocked_times WHERE campus_id = ? AND date = ?"
        )
          .bind(campusId, date)
          .all(),
    loadSettingsMap(env),
  ]);

  const settings = getPublicSettings(settingsMap);
  const byClass = {};

  for (const cls of Object.values(CLASS_BY_ID)) {
    if (cls.campusId !== campusId) continue;
    if (access.role === "instructor" && cls.instructorId !== access.instructorId) continue;
    const totalSlots = generateClassSlots(cls);
    byClass[cls.id] = {
      classId: cls.id,
      instructorId: cls.instructorId,
      bookedCount: 0,
      extraCount: 0,
      meetingCount: 0,
      bookedUnitCount: 0,
      checkedInCount: 0,
      completedCount: 0,
      totalCapacity: totalSlots.length * settings.stationsPerSlot,
      blockedSlotCount: 0,
      isFullDayBlocked: false,
      blockReason: null,
    };
  }

  for (const row of bookingsRes.results || []) {
    const entry = byClass[row.class_id];
    if (!entry) continue;
    if (row.is_meeting) {
      entry.meetingCount += 1;
    } else if (row.is_extra) {
      entry.extraCount += 1;
    } else {
      entry.bookedCount += 1;
      entry.bookedUnitCount += normalizeDuration(row.duration_minutes) / BASE_SLOT_MINUTES;
    }
    if (row.status === "Checked In") entry.checkedInCount += 1;
    if (row.status === "Completed") entry.completedCount += 1;
  }

  for (const block of blocksRes.results || []) {
    const entry = byClass[block.class_id];
    if (!entry) continue;
    if (block.time_slot === "") {
      entry.isFullDayBlocked = true;
      entry.blockReason = block.reason;
    } else {
      entry.blockedSlotCount += 1;
    }
  }

  for (const entry of Object.values(byClass)) {
    entry.openCount = entry.isFullDayBlocked
      ? 0
      : Math.max(0, Math.floor(entry.totalCapacity - entry.blockedSlotCount * settings.stationsPerSlot - entry.bookedUnitCount));
  }

  return jsonResponse({ campusId, date, byClass });
}

async function handleGetSchedule(url, request, env) {
  const access = await resolveAccessContext(request, env);
  const classId = url.searchParams.get("classId");
  const cls = classId ? CLASS_BY_ID[classId] : null;
  if (!cls) return errorResponse("Invalid or missing classId.");

  if (!canAccessClass(access, classId)) {
    return errorResponse("Access denied: you can only view your own assigned class schedule.", 403);
  }

  const today = getDenverToday();
  let startDate = url.searchParams.get("startDate") || today;
  let endDate = url.searchParams.get("endDate") || startDate;
  if (!DATE_RE.test(startDate) || !DATE_RE.test(endDate)) return errorResponse("Invalid date range.");

  // Students can only view today's schedule for their assigned class (no 90-day archive browsing)
  if (access.role === "student") {
    startDate = today;
    endDate = today;
  }

  const [bookingsRes, blocksRes, settingsMap, procDurInfo, practiceDurInfo] = await Promise.all([
    env.DB.prepare(
      `SELECT id, campus_id, instructor_id, class_id, date, time_slot, duration_minutes, is_extra, is_meeting, is_practice,
              student_name, visit_reason, custom_reason, station, status, no_show_reason, notes, created_at, updated_at
       FROM bookings
       WHERE class_id = ? AND date >= ? AND date <= ?
       ORDER BY date ASC, is_meeting ASC, is_extra ASC, time_slot ASC, created_at ASC`
    )
      .bind(classId, startDate, endDate)
      .all(),
    env.DB.prepare(
      `SELECT id, campus_id, instructor_id, class_id, date, time_slot, reason, notes, created_at
       FROM blocked_times
       WHERE class_id = ? AND date >= ? AND date <= ?
       ORDER BY date ASC, time_slot ASC`
    )
      .bind(classId, startDate, endDate)
      .all(),
    loadSettingsMap(env),
    loadInstructorProcedureDurations(env, cls.instructorId),
    loadInstructorPracticeDurations(env, cls.instructorId),
  ]);

  const bookings = (bookingsRes.results || []).map((b) => ({
    id: b.id,
    campusId: b.campus_id,
    instructorId: b.instructor_id,
    classId: b.class_id,
    date: b.date,
    timeSlot: b.time_slot,
    durationMinutes: normalizeDuration(b.duration_minutes),
    isExtra: Boolean(b.is_extra),
    isMeeting: Boolean(b.is_meeting),
    isPractice: Boolean(b.is_practice),
    studentName: b.student_name,
    visitReason: b.visit_reason,
    customReason: b.custom_reason,
    station: b.station,
    status: b.status,
    noShowReason: access.canManageSchedule ? b.no_show_reason || "" : "",
    notes: b.notes,
    createdAt: b.created_at,
    updatedAt: b.updated_at,
  }));

  const blockedTimes = (blocksRes.results || []).map((bt) => ({
    id: bt.id,
    campusId: bt.campus_id,
    instructorId: bt.instructor_id,
    classId: bt.class_id,
    date: bt.date,
    timeSlot: bt.time_slot,
    isFullDay: bt.time_slot === "",
    reason: bt.reason,
    notes: bt.notes,
    createdAt: bt.created_at,
  }));

  return jsonResponse({
    classInfo: cls,
    startDate,
    endDate,
    settings: getPublicSettings(settingsMap),
    procedureDurations: procDurInfo.durations,
    customProcedureDurationCount: procDurInfo.customCount,
    practiceDurations: practiceDurInfo.durations,
    customPracticeDurationCount: practiceDurInfo.customCount,
    bookings,
    blockedTimes,
  });
}

async function handleCreateBooking(request, env) {
  const access = await resolveAccessContext(request, env);
  const body = await readJsonBody(request);
  if (!body) return errorResponse("Invalid JSON body.");

  const {
    classId,
    date,
    timeSlot: rawTimeSlot = "",
    durationMinutes: rawDuration = 10,
    isExtra: rawIsExtra = false,
    isMeeting: rawIsMeeting = false,
    isPractice: rawIsPractice = false,
    studentName,
    visitReason,
    customReason = "",
    station: rawStation = "",
    notes = "",
  } = body;

  const cls = CLASS_BY_ID[classId];
  if (!cls) return errorResponse("Invalid classId.");
  if (!canAccessClass(access, classId)) {
    return errorResponse("Access denied: you can only sign up within your assigned class.", 403);
  }

  const today = getDenverToday();
  if (!DATE_RE.test(date) || date !== today) {
    return errorResponse(
      `Same-day booking only: students can only schedule lab appointments for today (${today}).`
    );
  }

  const isMeeting = Boolean(rawIsMeeting);
  const isExtra = isMeeting ? false : Boolean(rawIsExtra);
  const isPractice = isMeeting ? false : Boolean(rawIsPractice);

  const trimmedName = String(studentName || "").trim().replace(/\s+/g, " ");
  if (!trimmedName || trimmedName.length > 120) {
    return errorResponse("Please enter the student's full name.");
  }
  const allowedReasons = isMeeting ? MEETING_TOPICS : isPractice ? PRACTICE_REASONS : VISIT_REASONS;
  if (!allowedReasons.includes(visitReason)) {
    return errorResponse(
      isMeeting
        ? "Please select a valid Meeting Topic."
        : isPractice
        ? "Please select a valid Practice option (General Practice or a listed procedure)."
        : "Please select a valid Lab Skill / Procedure."
    );
  }

  // Strictly lock lab procedure/practice duration to the instructor's configured setting (10, 15, or 20 min)
  let durationMinutes;
  if (isMeeting) {
    durationMinutes = Number(rawDuration);
    if (!MEETING_DURATIONS.includes(durationMinutes)) {
      return errorResponse("Instructor meeting duration must be 10 minutes or 20 minutes.");
    }
  } else if (isPractice) {
    durationMinutes = await getInstructorPracticeDuration(env, cls.instructorId, visitReason);
  } else {
    durationMinutes = await getInstructorProcedureDuration(env, cls.instructorId, visitReason);
  }

  const timeSlot = isExtra ? "EXTRA" : String(rawTimeSlot || "").trim();
  const slotStep = isMeeting ? BASE_SLOT_MINUTES : TICK_MINUTES;
  if (!isExtra && !isValidSlotForClass(cls, timeSlot, durationMinutes, slotStep)) {
    if (isValidSlotForClass(cls, timeSlot, 10, slotStep)) {
      return errorResponse(
        `A ${durationMinutes}-minute ${isMeeting ? "meeting" : `appointment (${visitReason})`} starting at ${formatTime12h(timeSlot)} extends past class end (${formatTime12h(cls.endTime)}). Please select an earlier start time.`
      );
    }
    return errorResponse("Selected time slot is outside this class session.");
  }

  const station = isMeeting
    ? MEETING_STATION
    : isExtra
    ? rawStation || "First Available"
    : rawStation;
  const allowedStationList = isMeeting ? [MEETING_STATION] : isExtra ? EXTRA_STATIONS : STATIONS;
  if (!allowedStationList.includes(station)) {
    return errorResponse("Please select a valid Station / Exam Room.");
  }

  const trimmedCustom = visitReason === "Other" ? String(customReason || "").trim().slice(0, 120) : "";
  const trimmedNotes = String(notes || "").trim().slice(0, 500);

  const check = await validateBookingRules(env, {
    cls,
    date,
    timeSlot,
    durationMinutes,
    station,
    studentName: trimmedName,
    isExtra,
    isMeeting,
  });
  if (!check.ok) {
    return errorResponse(check.error, check.status);
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  try {
    await env.DB.prepare(
      `INSERT INTO bookings (
        id, campus_id, instructor_id, class_id, date, time_slot, duration_minutes, is_extra, is_meeting, is_practice,
        student_name, visit_reason, custom_reason, station, status, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Scheduled', ?, ?, ?)`
    )
      .bind(
        id,
        cls.campusId,
        cls.instructorId,
        cls.id,
        date,
        timeSlot,
        durationMinutes,
        isExtra ? 1 : 0,
        isMeeting ? 1 : 0,
        isPractice ? 1 : 0,
        trimmedName,
        visitReason,
        trimmedCustom,
        station,
        trimmedNotes,
        nowIso,
        nowIso
      )
      .run();
  } catch (err) {
    if (String(err).includes("UNIQUE")) {
      return errorResponse("This slot was just taken by another student. Please choose another open time.", 409);
    }
    throw err;
  }

  console.log(
    JSON.stringify({
      message: isMeeting ? "instructor_meeting_created" : isExtra ? "extra_signup_created" : "booking_created",
      bookingId: id,
      campusId: cls.campusId,
      classId: cls.id,
      date,
      timeSlot,
      durationMinutes,
      isExtra,
      isMeeting,
      station,
    })
  );

  return jsonResponse(
    {
      booking: {
        id,
        campusId: cls.campusId,
        instructorId: cls.instructorId,
        classId: cls.id,
        date,
        timeSlot,
        durationMinutes,
        isExtra,
        isMeeting,
        isPractice,
        studentName: trimmedName,
        visitReason,
        customReason: trimmedCustom,
        station,
        status: "Scheduled",
        noShowReason: "",
        notes: trimmedNotes,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    },
    201
  );
}

async function handleUpdateBooking(bookingId, request, env) {
  const access = await resolveAccessContext(request, env);
  const existing = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(bookingId).first();
  if (!existing) return errorResponse("Appointment not found.", 404);
  if (!canAccessClass(access, existing.class_id)) {
    return errorResponse("Access denied: you cannot modify appointments in another class.", 403);
  }

  const body = await readJsonBody(request);
  if (!body) return errorResponse("Invalid JSON body.");

  const targetClassId = body.classId || existing.class_id;
  const cls = CLASS_BY_ID[targetClassId];
  if (!cls) return errorResponse("Invalid classId.");
  if (!canAccessClass(access, targetClassId)) {
    return errorResponse("Access denied: target class is outside your scope.", 403);
  }

  const isMeeting = body.isMeeting !== undefined ? Boolean(body.isMeeting) : Boolean(existing.is_meeting);
  const isExtra = isMeeting ? false : body.isExtra !== undefined ? Boolean(body.isExtra) : Boolean(existing.is_extra);
  const isPractice = isMeeting ? false : body.isPractice !== undefined ? Boolean(body.isPractice) : Boolean(existing.is_practice);
  const date = body.date || existing.date;
  const timeSlot = isExtra ? "EXTRA" : (body.timeSlot || existing.time_slot);
  const studentName = String(body.studentName ?? existing.student_name).trim().replace(/\s+/g, " ");
  const visitReason = body.visitReason || existing.visit_reason;
  const customReason =
    visitReason === "Other" ? String(body.customReason ?? existing.custom_reason).trim().slice(0, 120) : "";
  const station = isMeeting ? MEETING_STATION : body.station || existing.station;
  const notes = String(body.notes ?? existing.notes).trim().slice(0, 500);

  const today = getDenverToday();
  if (!DATE_RE.test(date) || date !== today) {
    return errorResponse(
      `Same-day booking only: appointments can only be updated within today (${today}).`
    );
  }
  if (!studentName || studentName.length > 120) return errorResponse("Student full name is required.");
  const allowedReasons = isMeeting ? MEETING_TOPICS : isPractice ? PRACTICE_REASONS : VISIT_REASONS;
  if (!allowedReasons.includes(visitReason)) {
    return errorResponse(
      isMeeting
        ? "Invalid Meeting Topic."
        : isPractice
        ? "Invalid Practice option."
        : "Invalid Lab Skill / Procedure."
    );
  }

  let durationMinutes;
  if (isMeeting) {
    durationMinutes = Number(body.durationMinutes ?? existing.duration_minutes ?? 10);
    if (!MEETING_DURATIONS.includes(durationMinutes)) {
      return errorResponse("Instructor meeting duration must be 10 minutes or 20 minutes.");
    }
  } else if (isPractice) {
    durationMinutes = await getInstructorPracticeDuration(env, cls.instructorId, visitReason);
  } else {
    durationMinutes = await getInstructorProcedureDuration(env, cls.instructorId, visitReason);
  }

  const slotStep = isMeeting ? BASE_SLOT_MINUTES : TICK_MINUTES;
  if (!isExtra && !isValidSlotForClass(cls, timeSlot, durationMinutes, slotStep)) {
    if (isValidSlotForClass(cls, timeSlot, 10, slotStep)) {
      return errorResponse(
        `A ${durationMinutes}-minute ${isMeeting ? "meeting" : `appointment (${visitReason})`} starting at ${formatTime12h(timeSlot)} extends past class end (${formatTime12h(cls.endTime)}).`
      );
    }
    return errorResponse("Selected time slot is outside this class session.");
  }
  const allowedStationList = isMeeting ? [MEETING_STATION] : isExtra ? EXTRA_STATIONS : STATIONS;
  if (!allowedStationList.includes(station)) return errorResponse("Invalid Station / Exam Room.");

  const check = await validateBookingRules(env, {
    cls,
    date,
    timeSlot,
    durationMinutes,
    station,
    studentName,
    isExtra,
    isMeeting,
    excludeBookingId: bookingId,
  });
  if (!check.ok) {
    return errorResponse(check.error, check.status);
  }

  const nowIso = new Date().toISOString();
  try {
    await env.DB.prepare(
      `UPDATE bookings
       SET campus_id = ?, instructor_id = ?, class_id = ?, date = ?, time_slot = ?, duration_minutes = ?, is_extra = ?, is_meeting = ?, is_practice = ?,
           student_name = ?, visit_reason = ?, custom_reason = ?, station = ?, notes = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        cls.campusId,
        cls.instructorId,
        cls.id,
        date,
        timeSlot,
        durationMinutes,
        isExtra ? 1 : 0,
        isMeeting ? 1 : 0,
        isPractice ? 1 : 0,
        studentName,
        visitReason,
        customReason,
        station,
        notes,
        nowIso,
        bookingId
      )
      .run();
  } catch (err) {
    if (String(err).includes("UNIQUE")) {
      return errorResponse(`${station} is already booked in that time slot.`, 409);
    }
    throw err;
  }

  return jsonResponse({
    booking: {
      id: bookingId,
      campusId: cls.campusId,
      instructorId: cls.instructorId,
      classId: cls.id,
      date,
      timeSlot,
      durationMinutes,
      isExtra,
      isMeeting,
      isPractice,
      studentName,
      visitReason,
      customReason,
      station,
      status: existing.status,
      noShowReason: access.canManageSchedule ? existing.no_show_reason || "" : "",
      notes,
      createdAt: existing.created_at,
      updatedAt: nowIso,
    },
  });
}

async function handleUpdateBookingStatus(bookingId, request, env) {
  const access = await resolveAccessContext(request, env);
  if (!access.canManageSchedule) {
    return errorResponse("Instructor or Program Coordinator access required.", access.role === "guest" ? 401 : 403);
  }
  const existing = await env.DB.prepare("SELECT id, class_id FROM bookings WHERE id = ?").bind(bookingId).first();
  if (!existing) return errorResponse("Appointment not found.", 404);
  if (!canManageClass(access, existing.class_id)) {
    return errorResponse("Access denied: you can only update statuses in your own classes.", 403);
  }
  const body = await readJsonBody(request);
  const status = body?.status;
  if (!STATUSES.includes(status)) return errorResponse("Invalid status value.");
  const rawReason = String(body?.noShowReason ?? "").trim().slice(0, 300);
  if (status === "No-Show" && !rawReason) {
    return errorResponse("Please enter the reason why the procedure was not completed.", 400);
  }
  const savedReason = status === "No-Show" ? rawReason : "";
  const nowIso = new Date().toISOString();
  await env.DB.prepare("UPDATE bookings SET status = ?, no_show_reason = ?, updated_at = ? WHERE id = ?")
    .bind(status, savedReason, nowIso, bookingId)
    .run();
  return jsonResponse({ id: bookingId, status, noShowReason: savedReason, updatedAt: nowIso });
}

async function handleDeleteBooking(bookingId, request, env) {
  const access = await resolveAccessContext(request, env);
  const existing = await env.DB.prepare("SELECT id, class_id, date FROM bookings WHERE id = ?").bind(bookingId).first();
  if (!existing) return errorResponse("Appointment not found.", 404);
  if (!canAccessClass(access, existing.class_id)) {
    return errorResponse("Access denied: you cannot cancel appointments in another class.", 403);
  }
  if (access.role === "student" && existing.date !== getDenverToday()) {
    return errorResponse("Students can only cancel same-day appointments.", 403);
  }
  await env.DB.prepare("DELETE FROM bookings WHERE id = ?").bind(bookingId).run();
  return jsonResponse({ deleted: true, id: bookingId });
}

/* ---------------- Program Coordinator Master PIN Auth Endpoints ---------------- */

async function handleSetupPin(request, env, isHttps) {
  const settingsMap = await loadSettingsMap(env);
  if (settingsMap.pin_configured === "true" && settingsMap.instructor_pin_hash) {
    return errorResponse("A Program Coordinator PIN is already configured.", 409);
  }
  const body = await readJsonBody(request);
  const pin = String(body?.pin || "").trim();
  if (!PIN_RE.test(pin)) return errorResponse("PIN must be 4 to 8 digits (numbers only).");

  const saltHex = generateRandomHex(16);
  const hashHex = bytesToHex(await hashPinPBKDF2(pin, saltHex));
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('instructor_pin_salt', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
    ).bind(saltHex),
    env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('instructor_pin_hash', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
    ).bind(hashHex),
    env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('pin_configured', 'true', datetime('now')) ON CONFLICT(key) DO UPDATE SET value = 'true', updated_at = datetime('now')"
    ),
  ]);

  const token = await signSessionToken(await getOrCreateSigningSecret(env));
  return jsonResponse({ ok: true, isCoordinator: true, isInstructor: true, pinConfigured: true }, 200, {
    "Set-Cookie": buildSessionCookie(token, isHttps),
  });
}

async function handleLoginPin(request, env, isHttps) {
  const settingsMap = await loadSettingsMap(env);
  if (settingsMap.pin_configured !== "true" || !settingsMap.instructor_pin_hash) {
    return errorResponse("No Program Coordinator PIN has been configured yet.", 400, { pinConfigured: false });
  }
  const body = await readJsonBody(request);
  const pin = String(body?.pin || "").trim();
  if (!PIN_RE.test(pin) || !(await verifyPinHash(pin, settingsMap.instructor_pin_salt, settingsMap.instructor_pin_hash))) {
    return errorResponse("Incorrect Coordinator PIN. Please try again.", 401);
  }
  const token = await signSessionToken(await getOrCreateSigningSecret(env));
  return jsonResponse({ ok: true, isCoordinator: true, isInstructor: true }, 200, {
    "Set-Cookie": buildSessionCookie(token, isHttps),
  });
}

async function handleLogoutPin(isHttps) {
  return jsonResponse({ ok: true, isCoordinator: false, isInstructor: false }, 200, {
    "Set-Cookie": buildSessionCookie("", isHttps, true),
  });
}

async function handleChangePin(request, env, isHttps) {
  if (!(await isCoordinatorAuthenticated(request, env))) {
    return errorResponse("Program Coordinator Master PIN authentication required.", 401);
  }
  const body = await readJsonBody(request);
  const currentPin = String(body?.currentPin || "").trim();
  const newPin = String(body?.newPin || "").trim();
  if (!PIN_RE.test(newPin)) return errorResponse("New PIN must be 4 to 8 digits (numbers only).");

  const settingsMap = await loadSettingsMap(env);
  if (!(await verifyPinHash(currentPin, settingsMap.instructor_pin_salt, settingsMap.instructor_pin_hash))) {
    return errorResponse("Current PIN is incorrect.", 401);
  }

  const saltHex = generateRandomHex(16);
  const hashHex = bytesToHex(await hashPinPBKDF2(newPin, saltHex));
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('instructor_pin_salt', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
    ).bind(saltHex),
    env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('instructor_pin_hash', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
    ).bind(hashHex),
  ]);

  const token = await signSessionToken(await getOrCreateSigningSecret(env));
  return jsonResponse({ ok: true, message: "Program Coordinator PIN updated successfully." }, 200, {
    "Set-Cookie": buildSessionCookie(token, isHttps),
  });
}

/* ---------------- Program Coordinator 3-Month All-Sign-Ups & Token Management ---------------- */

async function handleCoordinatorBookings(url, request, env) {
  const access = await resolveAccessContext(request, env);
  if (!access.isCoordinator) {
    return errorResponse("Program Coordinator Master PIN authentication required.", access.role === "guest" ? 401 : 403);
  }

  const today = getDenverToday();
  const minDate = addDays(today, -90);
  const startDate = url.searchParams.get("startDate") || minDate;
  const endDate = url.searchParams.get("endDate") || today;
  const campusId = url.searchParams.get("campusId") || "";
  const instructorId = url.searchParams.get("instructorId") || "";
  const classId = url.searchParams.get("classId") || "";
  const status = url.searchParams.get("status") || "";
  const listType = url.searchParams.get("listType") || ""; // "", "regular", "extras"
  const studentNameQuery = (url.searchParams.get("studentName") || "").trim().toLowerCase();
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();

  if (!DATE_RE.test(startDate) || !DATE_RE.test(endDate)) {
    return errorResponse("Invalid date range.");
  }

  const clampedStart = startDate < minDate ? minDate : startDate;
  const whereParts = ["b.date >= ?", "b.date <= ?"];
  const params = [clampedStart, endDate];

  if (campusId) {
    whereParts.push("b.campus_id = ?");
    params.push(campusId);
  }
  if (instructorId) {
    whereParts.push("b.instructor_id = ?");
    params.push(instructorId);
  }
  if (classId) {
    whereParts.push("b.class_id = ?");
    params.push(classId);
  }
  if (status && STATUSES.includes(status)) {
    whereParts.push("b.status = ?");
    params.push(status);
  }
  if (listType === "regular") {
    whereParts.push("b.is_extra = 0 AND b.is_meeting = 0");
  } else if (listType === "extras") {
    whereParts.push("b.is_extra = 1");
  } else if (listType === "meetings") {
    whereParts.push("b.is_meeting = 1");
  } else if (listType === "practice") {
    whereParts.push("b.is_practice = 1 AND b.is_meeting = 0");
  } else if (listType === "procedures") {
    whereParts.push("b.is_practice = 0 AND b.is_meeting = 0");
  }

  const sql = `
    SELECT b.id, b.campus_id, b.instructor_id, b.class_id, b.date, b.time_slot, b.duration_minutes, b.is_extra, b.is_meeting, b.is_practice,
           b.student_name, b.visit_reason, b.custom_reason, b.station, b.status, b.no_show_reason, b.notes, b.created_at, b.updated_at,
           i.name AS instructor_name
    FROM bookings b
    LEFT JOIN instructors i ON i.id = b.instructor_id
    WHERE ${whereParts.join(" AND ")}
    ORDER BY b.date DESC, b.campus_id ASC, b.instructor_id ASC, b.is_meeting ASC, b.is_extra ASC, b.time_slot ASC, b.created_at ASC
    LIMIT 5000
  `;

  const { results } = await env.DB.prepare(sql).bind(...params).all();
  const campusNameMap = Object.fromEntries(CAMPUSES.map((c) => [c.id, c.name]));

  let bookings = (results || []).map((b) => {
    const cls = CLASS_BY_ID[b.class_id];
    return {
      id: b.id,
      campusId: b.campus_id,
      campusName: campusNameMap[b.campus_id] || b.campus_id,
      instructorId: b.instructor_id,
      instructorName: b.instructor_name || b.instructor_id,
      classId: b.class_id,
      classLabel: cls?.label || b.class_id,
      date: b.date,
      timeSlot: b.time_slot,
      durationMinutes: normalizeDuration(b.duration_minutes),
      isExtra: Boolean(b.is_extra),
      isMeeting: Boolean(b.is_meeting),
      isPractice: Boolean(b.is_practice),
      studentName: b.student_name,
      visitReason: b.visit_reason,
      customReason: b.custom_reason,
      station: b.station,
      status: b.status,
      noShowReason: b.no_show_reason || "",
      notes: b.notes,
      createdAt: b.created_at,
      updatedAt: b.updated_at,
    };
  });

  // Distinct student names in the current date/campus/instructor/class/status scope (for search autocomplete)
  const studentNameMap = new Map();
  for (const b of bookings) {
    const key = normalizeStudentName(b.studentName);
    if (key && !studentNameMap.has(key)) {
      studentNameMap.set(key, b.studentName);
    }
  }
  const studentNames = Array.from(studentNameMap.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  );

  if (studentNameQuery) {
    const nameTokens = studentNameQuery.split(/\s+/).filter(Boolean);
    bookings = bookings.filter((b) => {
      const lowerName = b.studentName.toLowerCase();
      return nameTokens.every((tok) => lowerName.includes(tok));
    });
  }

  if (q) {
    bookings = bookings.filter(
      (b) =>
        b.studentName.toLowerCase().includes(q) ||
        b.visitReason.toLowerCase().includes(q) ||
        (b.customReason || "").toLowerCase().includes(q) ||
        b.instructorName.toLowerCase().includes(q) ||
        b.campusName.toLowerCase().includes(q) ||
        b.station.toLowerCase().includes(q) ||
        (b.isPractice && "practice".includes(q)) ||
        (b.noShowReason || "").toLowerCase().includes(q) ||
        (b.notes || "").toLowerCase().includes(q)
    );
  }

  const uniqueStudents = new Set(bookings.map((b) => normalizeStudentName(b.studentName))).size;
  const summary = {
    total: bookings.length,
    uniqueStudents,
    regularCount: bookings.filter((b) => !b.isExtra && !b.isMeeting).length,
    practiceCount: bookings.filter((b) => b.isPractice && !b.isMeeting).length,
    extrasCount: bookings.filter((b) => b.isExtra).length,
    meetingsCount: bookings.filter((b) => b.isMeeting).length,
    scheduledCount: bookings.filter((b) => b.status === "Scheduled").length,
    checkedInCount: bookings.filter((b) => b.status === "Checked In").length,
    completedCount: bookings.filter((b) => b.status === "Completed").length,
    noShowCount: bookings.filter((b) => b.status === "No-Show").length,
  };

  return jsonResponse({
    startDate: clampedStart,
    endDate,
    minDate,
    today,
    studentNames,
    summary,
    bookings,
  });
}

async function handleRegenerateToken(request, env) {
  const access = await resolveAccessContext(request, env);
  if (!access.isCoordinator) {
    return errorResponse("Program Coordinator Master PIN authentication required.", access.role === "guest" ? 401 : 403);
  }
  const body = await readJsonBody(request);
  const type = body?.type;

  if (type === "instructor") {
    const instructorId = body?.instructorId;
    if (!INSTRUCTOR_CLASSES[instructorId]) return errorResponse("Invalid instructorId.", 404);
    const newToken = generateRandomHex(16);
    await env.DB.prepare("UPDATE instructors SET access_token = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(newToken, instructorId)
      .run();
    return jsonResponse({ ok: true, type: "instructor", instructorId, accessToken: newToken });
  }

  if (type === "class") {
    const classId = body?.classId;
    const cls = CLASS_BY_ID[classId];
    if (!cls) return errorResponse("Invalid classId.", 404);
    const newStudentToken = generateRandomHex(16);
    const newClassCode = generateClassCode(cls.campusId);
    await env.DB.prepare(
      `INSERT INTO class_access (class_id, instructor_id, campus_id, student_token, class_code, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(class_id)
       DO UPDATE SET student_token = excluded.student_token, class_code = excluded.class_code, updated_at = datetime('now')`
    )
      .bind(cls.id, cls.instructorId, cls.campusId, newStudentToken, newClassCode)
      .run();
    return jsonResponse({
      ok: true,
      type: "class",
      classId: cls.id,
      studentToken: newStudentToken,
      classCode: newClassCode,
    });
  }

  return errorResponse("Specify type: 'instructor' or 'class'.");
}

/* ---------------- Program Coordinator Admin Endpoints ---------------- */

async function handleUpdateInstructor(instructorId, request, env) {
  const access = await resolveAccessContext(request, env);
  if (!access.isCoordinator) {
    return errorResponse("Program Coordinator Master PIN authentication required.", access.role === "guest" ? 401 : 403);
  }
  if (!INSTRUCTOR_CLASSES[instructorId]) return errorResponse("Instructor not found.", 404);
  const body = await readJsonBody(request);
  const name = String(body?.name || "").trim();
  if (!name || name.length > 80) return errorResponse("Instructor name must be 1–80 characters.");
  await env.DB.prepare("UPDATE instructors SET name = ?, updated_at = datetime('now') WHERE id = ?")
    .bind(name, instructorId)
    .run();
  return jsonResponse({ id: instructorId, name });
}

async function handleBulkUpdateInstructors(request, env) {
  const access = await resolveAccessContext(request, env);
  if (!access.isCoordinator) {
    return errorResponse("Program Coordinator Master PIN authentication required.", access.role === "guest" ? 401 : 403);
  }
  const body = await readJsonBody(request);
  const updates = Array.isArray(body?.instructors) ? body.instructors : null;
  if (!updates || updates.length === 0) return errorResponse("Provide an array of instructor updates.");
  const stmts = [];
  for (const item of updates) {
    if (!INSTRUCTOR_CLASSES[item.id]) continue;
    const name = String(item.name || "").trim();
    if (!name || name.length > 80) return errorResponse(`Invalid name for instructor ${item.id}.`);
    stmts.push(
      env.DB.prepare("UPDATE instructors SET name = ?, updated_at = datetime('now') WHERE id = ?").bind(
        name,
        item.id
      )
    );
  }
  if (stmts.length > 0) await env.DB.batch(stmts);
  return jsonResponse({ ok: true, updatedCount: stmts.length });
}

async function handleResetInstructors(request, env) {
  const access = await resolveAccessContext(request, env);
  if (!access.isCoordinator) {
    return errorResponse("Program Coordinator Master PIN authentication required.", access.role === "guest" ? 401 : 403);
  }
  await env.DB.prepare("UPDATE instructors SET name = default_name, updated_at = datetime('now')").run();
  return jsonResponse({ ok: true });
}

async function handleUpdateSettings(request, env) {
  const access = await resolveAccessContext(request, env);
  if (!access.isCoordinator) {
    return errorResponse("Program Coordinator Master PIN authentication required.", access.role === "guest" ? 401 : 403);
  }
  const body = await readJsonBody(request);
  const stationsPerSlot = Number(body?.stationsPerSlot);
  if (![1, 2, 3].includes(stationsPerSlot)) {
    return errorResponse("Stations per time slot must be 1, 2, or 3.");
  }

  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('slot_duration_minutes', '10', datetime('now')) ON CONFLICT(key) DO UPDATE SET value = '10', updated_at = datetime('now')"
    ),
    env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('stations_per_slot', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
    ).bind(String(stationsPerSlot)),
  ]);

  return jsonResponse({
    settings: {
      slotDurationMinutes: BASE_SLOT_MINUTES,
      allowedDurations: ALLOWED_DURATIONS,
      stationsPerSlot,
      sameDayOnly: true,
    },
  });
}

async function handleCreateBlocks(request, env) {
  const access = await resolveAccessContext(request, env);
  if (!access.canManageSchedule) {
    return errorResponse("Instructor or Program Coordinator access required.", access.role === "guest" ? 401 : 403);
  }
  const body = await readJsonBody(request);
  if (!body) return errorResponse("Invalid JSON body.");

  const { classId, date, fullDay = false, timeSlots = [], reason, notes = "" } = body;
  const cls = CLASS_BY_ID[classId];
  if (!cls) return errorResponse("Invalid classId.");
  if (!canManageClass(access, classId)) {
    return errorResponse("Access denied: you can only block lab time in your own classes.", 403);
  }

  const today = getDenverToday();
  const maxBlockDate = addDays(today, 90);
  if (!DATE_RE.test(date) || date < today || date > maxBlockDate) {
    return errorResponse(`Blocked dates must be between ${today} and ${maxBlockDate}.`);
  }

  const trimmedReason = String(reason || "").trim();
  if (!trimmedReason || trimmedReason.length > 80) return errorResponse("Please provide a block reason.");
  const trimmedNotes = String(notes || "").trim().slice(0, 300);

  const slotsToBlock = fullDay
    ? [""]
    : Array.from(new Set(timeSlots)).filter((s) => isValidSlotForClass(cls, s, 10));
  if (slotsToBlock.length === 0) {
    return errorResponse("Select Full Class Day or at least one valid 10-minute time slot.");
  }

  const nowIso = new Date().toISOString();
  const created = [];
  for (const slot of slotsToBlock) {
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO blocked_times (id, campus_id, instructor_id, class_id, date, time_slot, reason, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(class_id, date, time_slot)
       DO UPDATE SET reason = excluded.reason, notes = excluded.notes`
    )
      .bind(id, cls.campusId, cls.instructorId, cls.id, date, slot, trimmedReason, trimmedNotes, nowIso)
      .run();
    created.push({
      id,
      campusId: cls.campusId,
      instructorId: cls.instructorId,
      classId: cls.id,
      date,
      timeSlot: slot,
      isFullDay: slot === "",
      reason: trimmedReason,
      notes: trimmedNotes,
    });
  }

  const dayBookingsRes = await env.DB.prepare(
    "SELECT id, time_slot, duration_minutes FROM bookings WHERE class_id = ? AND date = ? AND is_extra = 0"
  )
    .bind(classId, date)
    .all();
  const dayBookings = dayBookingsRes.results || [];
  const blockedTicks = new Set();
  for (const s of slotsToBlock) {
    if (!s) continue;
    for (const tick of getCoveredTicks(s, BASE_SLOT_MINUTES)) blockedTicks.add(tick);
  }
  const affectedCount = fullDay
    ? dayBookings.length
    : dayBookings.filter((b) =>
        getCoveredTicks(b.time_slot, b.duration_minutes || 10).some((t) => blockedTicks.has(t))
      ).length;

  return jsonResponse({ ok: true, blocked: created, affectedBookings: affectedCount }, 201);
}

async function handleDeleteBlock(blockId, request, env) {
  const access = await resolveAccessContext(request, env);
  if (!access.canManageSchedule) {
    return errorResponse("Instructor or Program Coordinator access required.", access.role === "guest" ? 401 : 403);
  }
  const existing = await env.DB.prepare("SELECT id, class_id FROM blocked_times WHERE id = ?").bind(blockId).first();
  if (!existing) return errorResponse("Block entry not found.", 404);
  if (!canManageClass(access, existing.class_id)) {
    return errorResponse("Access denied: you can only unblock lab time in your own classes.", 403);
  }
  await env.DB.prepare("DELETE FROM blocked_times WHERE id = ?").bind(blockId).run();
  return jsonResponse({ deleted: true, id: blockId });
}

async function handleGetInstructorProcedureDurations(instructorId, request, env) {
  const access = await resolveAccessContext(request, env);
  if (!INSTRUCTOR_CLASSES[instructorId]) {
    return errorResponse("Instructor not found.", 404);
  }
  const allowed =
    access.isCoordinator ||
    (access.role === "instructor" && access.instructorId === instructorId) ||
    (access.role === "student" && access.instructorId === instructorId);
  if (!allowed) {
    return errorResponse("Access denied: you can only view procedure times for your assigned schedule.", 403);
  }
  const [info, practiceInfo] = await Promise.all([
    loadInstructorProcedureDurations(env, instructorId),
    loadInstructorPracticeDurations(env, instructorId),
  ]);
  return jsonResponse({
    instructorId,
    durations: info.durations,
    customCount: info.customCount,
    practiceDurations: practiceInfo.durations,
    practiceCustomCount: practiceInfo.customCount,
    allowedDurations: ALLOWED_DURATIONS,
  });
}

async function handleUpdateInstructorProcedureDurations(instructorId, request, env) {
  const access = await resolveAccessContext(request, env);
  if (!INSTRUCTOR_CLASSES[instructorId]) {
    return errorResponse("Instructor not found.", 404);
  }
  const canEdit =
    access.isCoordinator || (access.role === "instructor" && access.instructorId === instructorId);
  if (!canEdit) {
    return errorResponse(
      "Access denied: only this instructor or the Program Coordinator can customize procedure times.",
      access.role === "guest" ? 401 : 403
    );
  }

  const body = await readJsonBody(request);
  if (!body) return errorResponse("Invalid JSON body.");

  const target = body.target === "practice" ? "practice" : body.target === "both" ? "both" : "procedure";

  if (body.resetDefaults === true) {
    const stmts = [];
    if (target === "procedure" || target === "both") {
      stmts.push(env.DB.prepare("DELETE FROM instructor_procedure_durations WHERE instructor_id = ?").bind(instructorId));
    }
    if (target === "practice" || target === "both") {
      stmts.push(env.DB.prepare("DELETE FROM instructor_practice_durations WHERE instructor_id = ?").bind(instructorId));
    }
    if (stmts.length > 0) await env.DB.batch(stmts);
    const [info, practiceInfo] = await Promise.all([
      loadInstructorProcedureDurations(env, instructorId),
      loadInstructorPracticeDurations(env, instructorId),
    ]);
    return jsonResponse({
      ok: true,
      instructorId,
      durations: info.durations,
      customCount: info.customCount,
      practiceDurations: practiceInfo.durations,
      practiceCustomCount: practiceInfo.customCount,
    });
  }

  const nowIso = new Date().toISOString();

  if (body.setAll !== undefined) {
    const dur = Number(body.setAll);
    if (!ALLOWED_DURATIONS.includes(dur)) {
      return errorResponse("Duration must be 10, 15, or 20 minutes.");
    }
    const stmts = [];
    if (target === "procedure" || target === "both") {
      stmts.push(env.DB.prepare("DELETE FROM instructor_procedure_durations WHERE instructor_id = ?").bind(instructorId));
      for (const reason of VISIT_REASONS) {
        if (dur !== getDefaultProcedureDuration(reason)) {
          stmts.push(
            env.DB.prepare(
              `INSERT INTO instructor_procedure_durations (instructor_id, visit_reason, duration_minutes, updated_at)
               VALUES (?, ?, ?, ?)`
            ).bind(instructorId, reason, dur, nowIso)
          );
        }
      }
    }
    if (target === "practice" || target === "both") {
      stmts.push(env.DB.prepare("DELETE FROM instructor_practice_durations WHERE instructor_id = ?").bind(instructorId));
      for (const reason of PRACTICE_REASONS) {
        if (dur !== getDefaultPracticeDuration(reason)) {
          stmts.push(
            env.DB.prepare(
              `INSERT INTO instructor_practice_durations (instructor_id, visit_reason, duration_minutes, updated_at)
               VALUES (?, ?, ?, ?)`
            ).bind(instructorId, reason, dur, nowIso)
          );
        }
      }
    }
    if (stmts.length > 0) await env.DB.batch(stmts);
    const [info, practiceInfo] = await Promise.all([
      loadInstructorProcedureDurations(env, instructorId),
      loadInstructorPracticeDurations(env, instructorId),
    ]);
    return jsonResponse({
      ok: true,
      instructorId,
      durations: info.durations,
      customCount: info.customCount,
      practiceDurations: practiceInfo.durations,
      practiceCustomCount: practiceInfo.customCount,
    });
  }

  const hasDurations = body.durations && typeof body.durations === "object";
  const hasPracticeDurations = body.practiceDurations && typeof body.practiceDurations === "object";
  if (!hasDurations && !hasPracticeDurations) {
    return errorResponse("Provide a durations map, practiceDurations map, setAll value, or resetDefaults flag.");
  }

  const stmts = [];
  if (hasDurations) {
    for (const [reason, rawDur] of Object.entries(body.durations)) {
      if (!VISIT_REASONS.includes(reason)) {
        return errorResponse(`Unknown procedure: ${reason}`);
      }
      const dur = Number(rawDur);
      if (!ALLOWED_DURATIONS.includes(dur)) {
        return errorResponse(`Duration for "${reason}" must be 10, 15, or 20 minutes.`);
      }
      if (dur === getDefaultProcedureDuration(reason)) {
        stmts.push(
          env.DB.prepare(
            "DELETE FROM instructor_procedure_durations WHERE instructor_id = ? AND visit_reason = ?"
          ).bind(instructorId, reason)
        );
      } else {
        stmts.push(
          env.DB.prepare(
            `INSERT INTO instructor_procedure_durations (instructor_id, visit_reason, duration_minutes, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(instructor_id, visit_reason)
             DO UPDATE SET duration_minutes = excluded.duration_minutes, updated_at = excluded.updated_at`
          ).bind(instructorId, reason, dur, nowIso)
        );
      }
    }
  }

  if (hasPracticeDurations) {
    for (const [reason, rawDur] of Object.entries(body.practiceDurations)) {
      if (!PRACTICE_REASONS.includes(reason)) {
        return errorResponse(`Unknown practice option: ${reason}`);
      }
      const dur = Number(rawDur);
      if (!ALLOWED_DURATIONS.includes(dur)) {
        return errorResponse(`Practice duration for "${reason}" must be 10, 15, or 20 minutes.`);
      }
      if (dur === getDefaultPracticeDuration(reason)) {
        stmts.push(
          env.DB.prepare(
            "DELETE FROM instructor_practice_durations WHERE instructor_id = ? AND visit_reason = ?"
          ).bind(instructorId, reason)
        );
      } else {
        stmts.push(
          env.DB.prepare(
            `INSERT INTO instructor_practice_durations (instructor_id, visit_reason, duration_minutes, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(instructor_id, visit_reason)
             DO UPDATE SET duration_minutes = excluded.duration_minutes, updated_at = excluded.updated_at`
          ).bind(instructorId, reason, dur, nowIso)
        );
      }
    }
  }

  if (stmts.length > 0) {
    await env.DB.batch(stmts);
  }
  const [info, practiceInfo] = await Promise.all([
    loadInstructorProcedureDurations(env, instructorId),
    loadInstructorPracticeDurations(env, instructorId),
  ]);
  return jsonResponse({
    ok: true,
    instructorId,
    durations: info.durations,
    customCount: info.customCount,
    practiceDurations: practiceInfo.durations,
    practiceCustomCount: practiceInfo.customCount,
  });
}

async function handleClearSchedule(request, env) {
  const access = await resolveAccessContext(request, env);
  if (!access.isCoordinator) {
    return errorResponse(
      "Program Coordinator Master PIN authentication required.",
      access.role === "guest" ? 401 : 403
    );
  }

  const body = await readJsonBody(request);
  if (String(body?.confirm || "").trim().toUpperCase() !== "CLEAR") {
    return errorResponse('Confirmation required: type "CLEAR" to wipe all sign-ups and blocked times.', 400);
  }

  const [deletedBookings, deletedBlocks] = await env.DB.batch([
    env.DB.prepare("DELETE FROM bookings"),
    env.DB.prepare("DELETE FROM blocked_times"),
  ]);

  const bookingsRemoved = deletedBookings.meta?.changes ?? 0;
  const blocksRemoved = deletedBlocks.meta?.changes ?? 0;

  console.log(
    JSON.stringify({
      message: "schedule_cleared_by_coordinator",
      bookingsRemoved,
      blocksRemoved,
    })
  );

  return jsonResponse({
    ok: true,
    deletedBookings: bookingsRemoved,
    deletedBlocks: blocksRemoved,
  });
}

/* ---------------- Main Worker Export ---------------- */

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith("/api/")) {
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not Found", { status: 404 });
    }

    const isHttps = url.protocol === "https:";
    const method = request.method.toUpperCase();
    const today = getDenverToday();

    ctx.waitUntil(
      maybeTriggerDailyPurge(env, today).catch((err) =>
        console.error(JSON.stringify({ message: "retention_purge_error", error: String(err) }))
      )
    );

    try {
      if (method === "GET" && pathname === "/api/health") return jsonResponse({ ok: true, today });
      if (method === "GET" && pathname === "/api/bootstrap") return await handleBootstrap(request, env);
      if (method === "POST" && pathname === "/api/access/code") return await handleLookupClassCode(request, env);
      if (method === "GET" && pathname === "/api/availability") return await handleAvailability(url, request, env);
      if (method === "GET" && pathname === "/api/schedule") return await handleGetSchedule(url, request, env);
      if (method === "POST" && pathname === "/api/bookings") return await handleCreateBooking(request, env);

      const bookingStatusMatch = pathname.match(/^\/api\/bookings\/([^/]+)\/status$/);
      if (method === "PATCH" && bookingStatusMatch) {
        return await handleUpdateBookingStatus(decodeURIComponent(bookingStatusMatch[1]), request, env);
      }

      const bookingIdMatch = pathname.match(/^\/api\/bookings\/([^/]+)$/);
      if (bookingIdMatch) {
        const bookingId = decodeURIComponent(bookingIdMatch[1]);
        if (method === "PUT") return await handleUpdateBooking(bookingId, request, env);
        if (method === "DELETE") return await handleDeleteBooking(bookingId, request, env);
      }

      if (method === "GET" && pathname === "/api/coordinator/bookings") {
        return await handleCoordinatorBookings(url, request, env);
      }
      if (method === "POST" && pathname === "/api/coordinator/tokens/regenerate") {
        return await handleRegenerateToken(request, env);
      }
      if (method === "POST" && pathname === "/api/coordinator/clear-schedule") {
        return await handleClearSchedule(request, env);
      }

      if (method === "POST" && pathname === "/api/auth/setup-pin") return await handleSetupPin(request, env, isHttps);
      if (method === "POST" && pathname === "/api/auth/login") return await handleLoginPin(request, env, isHttps);
      if (method === "POST" && pathname === "/api/auth/logout") return await handleLogoutPin(isHttps);
      if (method === "PUT" && pathname === "/api/auth/pin") return await handleChangePin(request, env, isHttps);

      if (method === "PUT" && pathname === "/api/instructors") return await handleBulkUpdateInstructors(request, env);
      if (method === "POST" && pathname === "/api/instructors/reset") return await handleResetInstructors(request, env);
      const instProcDurMatch = pathname.match(/^\/api\/instructors\/([^/]+)\/procedure-durations$/);
      if (instProcDurMatch) {
        const instId = decodeURIComponent(instProcDurMatch[1]);
        if (method === "GET") return await handleGetInstructorProcedureDurations(instId, request, env);
        if (method === "PUT") return await handleUpdateInstructorProcedureDurations(instId, request, env);
      }
      const instructorMatch = pathname.match(/^\/api\/instructors\/([^/]+)$/);
      if (method === "PUT" && instructorMatch) {
        return await handleUpdateInstructor(decodeURIComponent(instructorMatch[1]), request, env);
      }

      if (method === "PUT" && pathname === "/api/settings") return await handleUpdateSettings(request, env);
      if (method === "POST" && pathname === "/api/blocks") return await handleCreateBlocks(request, env);
      const blockMatch = pathname.match(/^\/api\/blocks\/([^/]+)$/);
      if (method === "DELETE" && blockMatch) {
        return await handleDeleteBlock(decodeURIComponent(blockMatch[1]), request, env);
      }

      return errorResponse("API endpoint not found.", 404);
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "unhandled_api_error",
          method,
          path: pathname,
          error: error instanceof Error ? error.message : String(error),
        })
      );
      return errorResponse("Internal server error. Please try again.", 500);
    }
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runRetentionPurge(env, getDenverToday()));
  },
};
