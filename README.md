# MTECH MA Clinical Lab Scheduler (MTECHCare)

A shared medical-clinic-style clinical lab scheduling portal built on **Cloudflare Workers + D1 (SQLite)** for Mountainland Technical College (MTECH) Medical Assisting programs across **Lehi, Orem, Provo, Payson, and Heber** campuses, styled in official MTECH brand colors (MTECH Maroon `#6D0020`, Silver Lining `#C2C2C2`, Charcoal `#18181B`, and Crisp White).

## Live Architecture
- **Worker & API:** `src/worker.js`
- **Database (D1):** `mtech-lab-scheduler-db` (`df111bfa-e1d2-42a2-a724-42f7e8071f2c`), migrations in `migrations/0001_init.sql` through `migrations/0004_role_scoping_and_access_links.sql`
- **Frontend Static Assets:** `public/` (`index.html`, `styles/theme.css`, `styles/print.css`, `js/*.js`)
- **Configuration:** `wrangler.jsonc` (D1 binding `DB`, Static Assets `ASSETS`, daily Cron Trigger `0 8 * * *` for rolling 90-day auto-purge, and Workers Logs + Traces enabled)

## Key Scheduling & Access Features
- **Same-Day Student Sign-Up (`America/Denver`):** Students book appointments for today only and choose a **10-minute** or **20-minute** block depending on the clinical procedure.
- **1-Procedure Limit & Extras Sign-Up Queue:** Each student may hold only 1 active procedure at a time. Once an instructor marks that first procedure `Completed`, the student can sign up for another open slot or join the **Extras Sign-Up Queue** if the class finishes early.
- **Role-Based Access Isolation:**
  - **Program Coordinator (Master PIN):** Full access to all 5 campuses, 9 instructors, and 16 classes; **3-Month All Student Sign-Ups** dashboard (filterable by date range, campus, instructor, class, status, sign-up type, and search, with CSV & PDF export); instructor renaming; lab settings; and **Share Links & Codes** management (copy or regenerate links/codes).
  - **Instructors (Private Link `/?inst=<token>`):** Opens directly into only their own 1 or 2 class schedules with no PIN required. Can update appointment statuses (`Scheduled`, `Checked In`, `Completed`, `No-Show`), block lab time, print/export daily rosters, and display their own Student Link & Class Code. Cannot view other instructors or campuses.
  - **Students (Direct Class Link `/?class=<token>` or Class Code):** Opens directly into today's schedule for their assigned class only.

## Campus, Instructor & Class Hierarchy
- **Lehi (3 Instructors, 4 Classes):**
  - Lehi Instructor 1: `7:30 AM – 10:30 AM` (single schedule view)
  - Lehi Instructor 2: `11:30 AM – 2:30 PM` (single schedule view)
  - Lehi Instructor 3: Tab 1 `2:45 PM – 5:45 PM` · Tab 2 `6:00 PM – 9:00 PM`
- **Orem (1 Instructor, 2 Classes):**
  - Orem Instructor 1: Tab 1 `7:30 AM – 10:30 AM` · Tab 2 `11:30 AM – 2:30 PM`
- **Provo (2 Instructors, 4 Classes):**
  - Provo Instructor 1 (Day): Tab 1 `7:30 AM – 10:30 AM` · Tab 2 `11:30 AM – 2:30 PM`
  - Provo Instructor 2 (Evening): Tab 1 `2:45 PM – 5:45 PM` · Tab 2 `6:00 PM – 9:00 PM`
- **Payson (2 Instructors, 4 Classes):**
  - Payson Instructor 1 (Day): Tab 1 `7:30 AM – 10:30 AM` · Tab 2 `11:30 AM – 2:30 PM`
  - Payson Instructor 2 (Evening): Tab 1 `2:45 PM – 5:45 PM` · Tab 2 `6:00 PM – 9:00 PM`
- **Heber (1 Instructor, 2 Classes):**
  - Heber Instructor 1: Tab 1 `7:30 AM – 10:30 AM` · Tab 2 `11:30 AM – 2:30 PM`

## Program Coordinator Master PIN
- On first launch, click **Set Program Coordinator PIN** to configure a 4–8 digit numeric Master PIN.
- The PIN is hashed using **Web Crypto PBKDF2-SHA256** with a random salt and verified in constant time (`crypto.subtle.timingSafeEqual`).
- Signing in issues an HMAC-SHA256 signed `HttpOnly; Secure; SameSite=Strict` session cookie valid for 8 hours.
- You can update the Master PIN anytime in **Lab Settings → Change Program Coordinator Master PIN**.

### Resetting a Forgotten Master PIN
If a Program Coordinator forgets the Master PIN, run the following SQL against `mtech-lab-scheduler-db` (via Cloudflare Dashboard → D1 → Console, or Wrangler/cf CLI) to re-enable first-time PIN setup:
```sql
DELETE FROM settings WHERE key IN ('instructor_pin_salt', 'instructor_pin_hash');
UPDATE settings SET value = 'false', updated_at = datetime('now') WHERE key = 'pin_configured';
```

## Deploying with Wrangler / Cloudflare CLI
```bash
# Apply D1 migrations
npx wrangler d1 migrations apply mtech-lab-scheduler-db --remote

# Deploy Worker + Static Assets
npx wrangler deploy
```
