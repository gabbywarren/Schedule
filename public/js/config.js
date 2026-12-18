/**
 * Shared UI metadata for MTECH MA Clinical Lab Scheduler
 */

export const VISIT_REASON_STYLES = {
  "Vital Signs": "reason-teal",
  "Venipuncture / Blood Draw": "reason-crimson",
  "IM / SubQ Injections": "reason-violet",
  "EKG": "reason-blue",
  "ECG": "reason-blue",
  "Holter Monitor": "reason-blue",
  "Spirometry / PFT": "reason-cyan",
  "Incentive Spirometry": "reason-cyan",
  "Peak Flow": "reason-cyan",
  "Nebulizer": "reason-cyan",
  "Administer Oxygen/Change Tank": "reason-cyan",
  "Collect Sputum": "reason-cyan",
  "Autoclave & Sterilization": "reason-slate",
  "Wound Care": "reason-amber",
  "Urinalysis / Strep Test": "reason-gold",
  "Skills Check-Off": "reason-emerald",
  "General Practice": "reason-practice",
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
  "General Practice": 10,
  "Other": 10,
  "1-on-1 Check-In": 10,
  "Procedure / Skill Review": 10,
  "Grades / Progress Review": 10,
  "Make-Up / Attendance Discussion": 10,
  "Externship / Clinical Prep": 20,
};

export const ALLOWED_DURATIONS = [10, 15, 20];
export const MEETING_DURATIONS = [10, 20];

export const STATUS_STYLES = {
  "Scheduled": { pillClass: "scheduled", cardClass: "status-scheduled" },
  "Checked In": { pillClass: "checkedin", cardClass: "status-checkedin" },
  "Completed": { pillClass: "completed", cardClass: "status-completed" },
  "No-Show": { pillClass: "noshow", cardClass: "status-noshow" },
};

export const GENERAL_PRACTICE_REASON = "General Practice";

export const VISIT_REASONS = [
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
];

export const PRACTICE_REASONS = [GENERAL_PRACTICE_REASON, ...VISIT_REASONS];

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
  if (VISIT_REASON_STYLES[reason]) return VISIT_REASON_STYLES[reason];
  const r = String(reason || "").toLowerCase();
  if (/(temp|pulse|blood pressure|\bbp\b|height\/weight|measurements|vital)/.test(r)) return "reason-teal";
  if (/(butterfly|straight needle|needle to syringe|\biv\b|lancet|hemoglobin|hematocrit|blood glucose|cholesterol|sed rate|mononucleosis|venipuncture)/.test(r)) return "reason-crimson";
  if (/(injection|self shot|ampule|vial|reconstitute|medication|prepare rx)/.test(r)) return "reason-violet";
  if (/(ecg|ekg|holter)/.test(r)) return "reason-blue";
  if (/(spirometry|peak flow|nebulizer|oxygen|sputum)/.test(r)) return "reason-cyan";
  if (/(handwashing|hand washing|glov|ppe|sterile|sanitize|wrap|autoclave|exposure|exam room|safety|equipment|inventory)/.test(r)) return "reason-slate";
  if (/(wound|fracture|bandage|gauze|sling|cane|crutches|walker|wheelchair|position patient|body mechanics|surgery|sutur|diabetic foot)/.test(r)) return "reason-amber";
  if (/(strep|culture|swab|clean catch|pregnancy|urine|stool|microscope|newborn|catheter|gyn|pap)/.test(r)) return "reason-gold";
  if (/(snellen|jaeger|ishihara|ear|eye|auditory|chart|health history|screening|policies|telephone|nonverbal|basic clinical|syncope|dietary|teach)/.test(r)) return "reason-emerald";
  return "reason-indigo";
}

export function normalizeDuration(val) {
  const n = Number(val);
  return ALLOWED_DURATIONS.includes(n) ? n : 10;
}

export function getSuggestedDuration(reason) {
  return PROCEDURE_SUGGESTED_DURATIONS[reason] || 10;
}

export function getProcedureDuration(reason, customMap) {
  if (customMap && Object.prototype.hasOwnProperty.call(customMap, reason)) {
    return normalizeDuration(customMap[reason]);
  }
  return getSuggestedDuration(reason);
}

export function getSuggestedPracticeDuration(reason) {
  if (reason === GENERAL_PRACTICE_REASON) return 10;
  return getSuggestedDuration(reason);
}

export function getPracticeDuration(reason, customPracticeMap) {
  if (customPracticeMap && Object.prototype.hasOwnProperty.call(customPracticeMap, reason)) {
    return normalizeDuration(customPracticeMap[reason]);
  }
  return getSuggestedPracticeDuration(reason);
}

export function getStatusMeta(status) {
  return STATUS_STYLES[status] || STATUS_STYLES["Scheduled"];
}
