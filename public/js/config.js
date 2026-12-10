/**
 * Shared UI metadata for MTECH MA Clinical Lab Scheduler
 */

export const VISIT_REASON_STYLES = {
  "Vital Signs": "reason-teal",
  "Venipuncture / Blood Draw": "reason-crimson",
  "IM / SubQ Injections": "reason-violet",
  "EKG": "reason-blue",
  "Spirometry / PFT": "reason-cyan",
  "Autoclave & Sterilization": "reason-slate",
  "Wound Care": "reason-amber",
  "Urinalysis / Strep Test": "reason-gold",
  "Skills Check-Off": "reason-emerald",
  "Other": "reason-indigo",
  "1-on-1 Check-In": "reason-meeting",
  "Procedure / Skill Review": "reason-teal",
  "Grades / Progress Review": "reason-blue",
  "Make-Up / Attendance Discussion": "reason-amber",
  "Externship / Clinical Prep": "reason-violet",
};

export const PROCEDURE_SUGGESTED_DURATIONS = {
  "Vital Signs": 10,
  "IM / SubQ Injections": 10,
  "Urinalysis / Strep Test": 10,
  "Venipuncture / Blood Draw": 20,
  "EKG": 20,
  "Spirometry / PFT": 20,
  "Autoclave & Sterilization": 20,
  "Wound Care": 20,
  "Skills Check-Off": 20,
  "Other": 10,
  "1-on-1 Check-In": 10,
  "Procedure / Skill Review": 10,
  "Grades / Progress Review": 10,
  "Make-Up / Attendance Discussion": 10,
  "Externship / Clinical Prep": 20,
};

export const ALLOWED_DURATIONS = [10, 20];

export const STATUS_STYLES = {
  "Scheduled": { pillClass: "scheduled", cardClass: "status-scheduled" },
  "Checked In": { pillClass: "checkedin", cardClass: "status-checkedin" },
  "Completed": { pillClass: "completed", cardClass: "status-completed" },
  "No-Show": { pillClass: "noshow", cardClass: "status-noshow" },
};

export const VISIT_REASONS = [
  "Vital Signs",
  "Venipuncture / Blood Draw",
  "IM / SubQ Injections",
  "EKG",
  "Spirometry / PFT",
  "Autoclave & Sterilization",
  "Wound Care",
  "Urinalysis / Strep Test",
  "Skills Check-Off",
  "Other",
];

export const MEETING_TOPICS = [
  "1-on-1 Check-In",
  "Procedure / Skill Review",
  "Grades / Progress Review",
  "Make-Up / Attendance Discussion",
  "Externship / Clinical Prep",
  "Other",
];

export const MEETING_STATION = "Instructor Desk / Office";

export const STATIONS = ["Exam Room 1", "Exam Room 2", "Phlebotomy Chair"];
export const EXTRA_STATIONS = ["First Available", "Exam Room 1", "Exam Room 2", "Phlebotomy Chair"];
export const STATUSES = ["Scheduled", "Checked In", "Completed", "No-Show"];
export const NO_SHOW_QUICK_REASONS = [
  "Student did not arrive for scheduled slot",
  "Not prepared for procedure / skills check-off",
  "Missing required supplies or clinical attire",
  "Procedure not completed within allotted time",
];
export const BLOCK_REASONS = [
  "Lecture Only",
  "Exam Day",
  "Campus Holiday",
  "Skills Testing",
  "Equipment Maintenance",
  "Other",
];

export function getInitials(name, fallback = "MA") {
  const cleaned = String(name || "").replace(/\(.*?\)/g, "").trim();
  if (!cleaned) return fallback;
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const lastPart = parts[parts.length - 1];
  if (/^\d+$/.test(lastPart)) return `${parts[0][0].toUpperCase()}${lastPart}`;
  return `${parts[0][0]}${lastPart[0]}`.toUpperCase();
}

export function getReasonBadgeClass(reason) {
  return VISIT_REASON_STYLES[reason] || "reason-indigo";
}

export function getSuggestedDuration(reason) {
  return PROCEDURE_SUGGESTED_DURATIONS[reason] || 10;
}

export function getStatusMeta(status) {
  return STATUS_STYLES[status] || STATUS_STYLES["Scheduled"];
}
