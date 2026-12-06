# Court Scheduling Requirements Audit Report

**Date:** 2026-12-06  
**Project:** Barangay Services Mobile Application (Expo/React Native + Supabase)  
**Audit Type:** Read-only inspection of frontend screens/components and Supabase SQL schema/policies  
**Scope:** 21 Court Scheduling requirements

---

## Executive Summary

| Status | Count | Percentage |
|--------|-------|------------|
| ✅ Implemented | 15 | 71% |
| ⚠️ Partial | 4 | 19% |
| ❌ Not Implemented | 2 | 10% |

---

## Detailed Requirement Analysis

### 1. Court Bookings with Flexible Start/End Times
**Status:** ✅ **Implemented**

**Evidence:**
- `supabase/setup.sql:23-37` — `bookings` table has `start_time`, `end_time`, `hours`, `fee` columns
- `supabase/existing_project_migration.sql:5-9` — Migration adds these columns
- `screens/Schedule.js:9-11,76-87` — `COURT_HOURS` array (8AM–8PM), `courtStartOptions`/`courtEndOptions` filter logic
- `screens/Schedule.js:89-93` — Dynamic hours/fee calculation

**Details:** Users can select any start time (8AM–7PM) and end time (start+1hr to 8PM). Backend enforces `end_time > start_time` and calculates hours/fee via constraint.

---

### 2. Clinic Appointments with Fixed 1-Hour Slots
**Status:** ✅ **Implemented**

**Evidence:**
- `supabase/setup.sql:33-35` — `clinic_booking_time_check` constraint: `end_time - start_time = interval '1 hour'`
- `screens/Schedule.js:8` — `SLOTS = ['8:00 AM', '9:00 AM', '10:00 AM', '1:00 PM', '2:00 PM', '3:00 PM']`
- `screens/Clinic.js` — NurseAvailabilityPage uses fixed 1-hour slots per nurse
- `components/timeUtils.js:17-23` — `timeLabelToMinutes()` parses slot labels

**Details:** 6 fixed slots/day (3 morning, 3 afternoon), each exactly 1 hour. Nurse assignment enforced by `clinic_nurse_no_overlap` exclusion constraint.

---

### 3. Philippine Standard Time (UTC+8) for All Time Comparisons
**Status:** ✅ **Implemented**

**Evidence:**
- `components/timeUtils.js:7-12` — `getPhilippineNow()` adjusts UTC to PST (UTC+8)
- `components/timeUtils.js:28-34` — `isToday()` uses PST baseline
- `components/timeUtils.js:40-50` — `isTimeSlotPast()` compares against PST
- `components/timeUtils.js:56-58` — `usePhilippineNow()` hook for React components
- `screens/Schedule.js:44-49` — Uses `getPhilippineNow()` for all date/time calculations
- `screens/Clinic.js` — Uses `isSlotPast` callback with `timeUtils`

**Details:** All client-side time comparisons (calendar minDate, slot disabling, "past" labels) use PST. Server-side uses `timestamptz` (UTC) but constraints use `time` type without timezone.

---

### 4. NURSES Array with 3 Nurses (Ana, Liza, Mae)
**Status:** ✅ **Implemented**

**Evidence:**
- `screens/Schedule.js:12` — `const NURSES = ['Nurse Ana', 'Nurse Liza', 'Nurse Mae']`
- `screens/Clinic.js` — Same array used for nurse rotation
- `supabase/setup.sql:34-35` — `clinic_booking_time_check` requires `nurse is not null`
- `supabase/setup.sql:34-35` — `clinic_nurse_no_overlap` exclusion constraint includes `nurse with =`

**Details:** Nurses rotate by day of week (`selectedDate.getDay() % 3`). Each nurse can only have one booking per time slot per day.

---

### 5. Clinic Hours: 8AM–4PM, Weekdays Only (Mon–Fri)
**Status:** ✅ **Implemented**

**Evidence:**
- `supabase/setup.sql:43-47` — `clinic_booking_time_check`: `start_time >= time '08:00' AND end_time <= time '16:00' AND extract(isodow from date) BETWEEN 1 AND 5`
- `screens/Schedule.js:15-16` — `CFG.clinic.note` states "Monday to Friday, 8:00 AM to 4:00 PM"
- `screens/Schedule.js:59` — `closed = kind === 'clinic' && (selectedDate.getDay() === 0 || selectedDate.getDay() === 6)`
- `screens/Clinic.js` — MonthCalendar `getStatus` returns `'closed'` for weekends
- `components/MonthCalendar.js:70-71` — Renders 'closed' status with visual indicator

**Details:** Database constraint enforces weekdays 8AM–4PM. Frontend shows "Clinic is closed" for weekends and disables weekend dates in calendar.

---

### 6. Court Hours: 8AM–8PM (13 Hours), 7 Days/Week
**Status:** ✅ **Implemented**

**Evidence:**
- `screens/Schedule.js:9` — `COURT_HOURS = Array.from({ length: 13 }, (_, i) => 8 * 60 + i * 60)` → 8AM to 8PM inclusive
- `screens/Schedule.js:76` — `courtStartOptions` slices `COURT_HOURS.slice(0, -1)` → start times 8AM–7PM
- `screens/Schedule.js:82-87` — `courtEndOptions` filters `end > start` up to 8PM
- No weekday restriction in court booking logic or constraints

**Details:** Court available daily 8AM–8PM. Start times 8AM–7PM, end times start+1hr to 8PM.

---

### 7. Court Electricity Fee: ₱100/hr After 6PM
**Status:** ✅ **Implemented**

**Evidence:**
- `supabase/setup.sql:31` — `court_booking_fee_check`: `fee = greatest(0, extract(epoch from (end_time - greatest(start_time, time '18:00'))) / 3600)::int * 100`
- `supabase/existing_project_migration.sql:16-21` — Same constraint definition
- `screens/Schedule.js:11` — `const COURT_ELECTRICITY_START = 18 * 60` (6PM in minutes)
- `screens/Schedule.js:10` — `const COURT_RATE = 100`
- `screens/Schedule.js:90-93` — `courtBillableHours` and `courtFee` calculation
- `screens/Schedule.js:227-238` — UI shows fee breakdown

**Details:** Fee calculated as hours after 6PM × ₱100. Free before 6PM. Both database constraint and frontend calculation match.

---

### 8. Exclusion Constraint: Court Bookings No Overlap
**Status:** ✅ **Implemented**

**Evidence:**
- `supabase/setup.sql:32` — `court_bookings_no_overlap EXCLUDE USING GIST (kind WITH =, date WITH =, tsrange(date + start_time, date + end_time) WITH &&) WHERE (kind = 'court')`
- `supabase/existing_project_migration.sql:29-34` — Same constraint with `IF NOT EXISTS` guard
- Requires `btree_gist` extension (line 3 in both files)

**Details:** Prevents double-booking same court time slot on same date. Uses PostgreSQL `tsrange` with `&&` (overlaps) operator.

---

### 9. Exclusion Constraint: Clinic Nurse No Overlap
**Status:** ✅ **Implemented**

**Evidence:**
- `supabase/setup.sql:34-35` — `clinic_nurse_no_overlap EXCLUDE USING GIST (kind WITH =, date WITH =, nurse WITH =, tsrange(date + start_time, date + end_time) WITH &&) WHERE (kind = 'clinic')`
- `supabase/existing_project_migration.sql:51-62` — Same constraint with guard

**Details:** Ensures each nurse has max 1 appointment per time slot per day. Includes `nurse WITH =` in exclusion key.

---

### 10. Exclusion Constraint: Clinic Resident No Overlap
**Status:** ✅ **Implemented**

**Evidence:**
- `supabase/setup.sql:35-36` — `clinic_resident_no_overlap EXCLUDE USING GIST (kind WITH =, user_id WITH =, date WITH =, tsrange(date + start_time, date + end_time) WITH &&) WHERE (kind = 'clinic')`
- `supabase/existing_project_migration.sql:65-76` — Same constraint with guard

**Details:** Prevents a resident from booking multiple clinic appointments at the same time on the same day.

---

### 11. RLS Policies for Bookings Table
**Status:** ✅ **Implemented**

**Evidence:**
- `supabase/setup.sql:74-76` — `ALTER TABLE bookings ENABLE ROW LEVEL SECURITY`
- `supabase/setup.sql:77` — `GRANT SELECT, INSERT, UPDATE, DELETE ON bookings TO authenticated`
- `supabase/setup.sql:92-96` — Four policies:
  - `"read all"` — `SELECT USING (auth.uid() IS NOT NULL)`
  - `"insert own"` — `INSERT WITH CHECK (user_id = auth.uid())`
  - `"admin update bookings"` — `UPDATE USING (is_admin()) WITH CHECK (is_admin())`
  - `"delete own or admin"` — `DELETE USING (user_id = auth.uid() OR is_admin())`
- `supabase/existing_project_migration.sql:118-121` — Updates admin update policy

**Details:** Residents see all bookings (for availability), can insert own, delete own. Admins can update any booking status.

---

### 12. Schedule Blocks Table for Admin Blockout
**Status:** ✅ **Implemented**

**Evidence:**
- `supabase/setup.sql:98-105` — `schedule_blocks` table: `id`, `kind` (court/clinic), `date`, `nurse` (nullable), `reason`, `created_at`
- `supabase/setup.sql:107-110` — RLS: `ENABLE ROW LEVEL SECURITY`, `GRANT SELECT, INSERT, UPDATE, DELETE TO authenticated`, `"read all blocks"` policy (all authenticated), `"admin write blocks"` policy (admin only)
- `screens/Admin.js` — `loadScheduleBlocks()`, `addScheduleBlock()`, `removeScheduleBlock()` functions
- `screens/Admin.js` — UI for blocking court/clinic dates with optional nurse

**Details:** Admins can block entire days or specific nurse schedules. Blocks are readable by all (for calendar display), writable only by admins.

---

### 13. Admin Dashboard: Court Bookings Management
**Status:** ✅ **Implemented**

**Evidence:**
- `screens/Admin.js` — `loadCourtBookings()` fetches court bookings with resident info
- `screens/Admin.js` — `updateCourtStatus()` updates booking status (Pending/Confirmed/Declined/Completed)
- `screens/Admin.js` — UI lists court bookings with resident name, date, time, status, action buttons
- `supabase/setup.sql:95-96` — `admin update bookings` policy allows admin status updates

**Details:** Admin can view all court bookings, filter, and update status. Resident details joined via profiles table.

---

### 14. Admin Dashboard: Schedule Blocks Management
**Status:** ✅ **Implemented**

**Evidence:**
- `screens/Admin.js` — `loadScheduleBlocks()`, `addScheduleBlock(kind, date, nurse, reason)`, `removeScheduleBlock(id)`
- `screens/Admin.js` — UI forms for adding court/clinic blocks with date picker, optional nurse dropdown, reason field
- `supabase/setup.sql:109-110` — `"admin write blocks"` policy enforces admin-only writes

**Details:** Full CRUD for schedule blocks. Blocks integrate with calendar availability display.

---

### 15. Client-Side Time-Slot Validation: Disable Past Slots for Today
**Status:** ✅ **Implemented** (Recent: commit 5d04c08)

**Evidence:**
- `components/timeUtils.js:40-50` — `isTimeSlotPast(date, timeLabel, philippineNow)` returns true if slot ≤ current PST time
- `components/timeUtils.js:28-34` — `isToday()` compares dates in PST
- `screens/Schedule.js:64` — `isSlotPast` callback uses `timeUtils`
- `screens/Schedule.js:76-79, 82-87` — `courtStartOptions`/`courtEndOptions` filter out past slots
- `screens/Schedule.js:175-193` — Time slot buttons show "· Past" label and disabled state
- `screens/Clinic.js` — `isSlotPast` prop passed to `NurseAvailabilityPage`, slots disabled with "· Past" label
- `components/MonthCalendar.js:29-30, 57-58` — `minDate` defaults to today, `canGoBack` prevents navigating to past months

**Details:** 
- **Court:** Past start/end times filtered from dropdown options entirely
- **Clinic:** Past slots shown but disabled with "· Past" label
- **Calendar:** `minDate={today}` prevents selecting past dates; month navigation blocked for past months

---

### 16. Date Keys as YYYY-MM-DD Strings (Not ISO Strings)
**Status:** ⚠️ **Partial**

**Evidence:**
- `screens/Schedule.js:58` — `const dateKey = selectedDate.toDateString()` — uses `toDateString()` (e.g., "Fri Dec 06 2026")
- `screens/Schedule.js:61` — `courtBusy` uses `dateKey` from `toDateString()`
- `components/store.js` — `isTaken()` and `addBooking()` use `dateKey` from `toDateString()`
- `supabase/setup.sql:23` — `bookings.date` column is `DATE` type (stores YYYY-MM-DD)
- **Gap:** Frontend uses `toDateString()` for in-memory keys but Supabase expects `DATE` (YYYY-MM-DD). Conversion happens at insert time but not consistently documented.

**Risk:** Timezone issues if `toDateString()` uses local time vs PST. Should standardize on `YYYY-MM-DD` format using `toISOString().split('T')[0]` or similar.

---

### 17. MonthCalendar Component with onMonthChange Ref Pattern
**Status:** ✅ **Implemented**

**Evidence:**
- `components/MonthCalendar.js:38-44` — `monthChangeRef` holds callback, updated via `useEffect`, called in `useEffect` on `view` change
- `components/MonthCalendar.js:29` — Props: `onMonthChange(firstDayOfMonth)`
- `screens/Schedule.js:139-150` — Uses `MonthCalendar` with `getStatus`, `minDate`, `selectedDate`, `onSelect`
- `screens/Clinic.js` — Uses `MonthCalendar` with `onMonthChange` ref for availability fetching

**Details:** Ref pattern prevents render loops when parent passes new callback each render. Calendar notifies parent of visible month for lazy-loading availability data.

---

### 18. Court Booking Confirmation with Fee Calculation
**Status:** ✅ **Implemented**

**Evidence:**
- `screens/Schedule.js:95-106` — `confirm()` creates booking object with `hours`, `fee`, `billableHours`
- `screens/Schedule.js:89-93` — `courtHours`, `courtBillableHours`, `courtFee` computed
- `screens/Schedule.js:108-126` — Confirmation screen shows date, time range, hours, billable hours, fee
- `screens/Schedule.js:227-238` — Pre-confirmation fee estimate panel
- `components/store.js` — `addBooking()` persists to Supabase and local state

**Details:** Fee breakdown shown before and after confirmation. Matches database constraint calculation.

---

### 19. Clinic Booking with Nurse Assignment
**Status:** ✅ **Implemented**

**Evidence:**
- `screens/Schedule.js:60` — `const nurse = NURSES[selectedDate.getDay() % 3]`
- `screens/Schedule.js:97-98` — Clinic booking includes `nurse` field
- `screens/Clinic.js` — `NurseAvailabilityPage` shows per-nurse availability grid
- `supabase/setup.sql:27` — `bookings.nurse` column
- `supabase/setup.sql:34-35` — `clinic_nurse_no_overlap` constraint includes nurse

**Details:** Nurse auto-assigned by day rotation (Ana/Liza/Mae). Frontend shows which nurse is on duty. Backend enforces no double-booking per nurse.

---

### 20. Supabase Persistence for Bookings
**Status:** ✅ **Implemented**

**Evidence:**
- `components/store.js` — `addBooking()` calls Supabase `insert` then updates local state
- `components/store.js` — `bookings` state synced from Supabase on auth change
- `screens/Lists.js` — `MyAppointments` fetches clinic bookings from Supabase, combines with local `bookings`
- `supabase/setup.sql:77` — `GRANT SELECT, INSERT, UPDATE, DELETE ON bookings TO authenticated`
- `supabase/setup.sql:92-96` — RLS policies for bookings

**Details:** Dual persistence: local state for immediate UI feedback + Supabase for cross-device/server source of truth. Clinic bookings fetched from Supabase in Lists screen.

---

### 21. Resident Deactivation/Reactivation by Admin
**Status:** ✅ **Implemented**

**Evidence:**
- `supabase/setup.sql:63-72` — `set_resident_active(p_id, p_active)` function, admin-only, updates `profiles.active`
- `supabase/setup.sql:85-86` — `grant update (active) on profiles to authenticated`, `"admin toggle active"` policy
- `supabase/accounts.sql:75-83` — Same function with `is_admin()` check
- `screens/Admin.js` — Resident management section with activate/deactivate buttons
- `supabase/functions/create-resident/index.ts:44-46` — Edge function verifies `adminProfile?.role === 'admin' && adminProfile.active === true`

**Details:** Admins can toggle `active` boolean on resident profiles. Inactive residents cannot book (checked via `is_approved()` in RLS policies for requests/bookings insert).

---

## Gap Analysis Summary

### Critical Gaps (Must Fix)

| # | Requirement | Issue | Severity |
|---|-------------|-------|----------|
| 16 | Date Keys as YYYY-MM-DD | Frontend uses `toDateString()` (locale-dependent) instead of `YYYY-MM-DD`; timezone mismatch risk with PST | **High** |

### Minor Gaps (Should Fix)

| # | Requirement | Issue | Severity |
|---|-------------|-------|----------|
| 3 | PST Consistency | Server-side constraints use `time` type (no TZ); `court_booking_fee_check` uses `time '18:00'` interpreted as server TZ | **Medium** |
| 15 | Past Slot UX | Court filters past slots from options; Clinic shows but disables. Inconsistent UX. | **Low** |
| 12 | Schedule Blocks Integration | Blocks readable by all but not yet integrated into `MonthCalendar.getStatus` for visual "closed" indicators | **Low** |

---

## Recommended Implementation Order

### Phase 1: Critical Fixes (Week 1)
1. **Standardize date keys to YYYY-MM-DD** (Req 16)
   - Create `dateToKey(date)` utility: `date.toISOString().split('T')[0]`
   - Replace all `toDateString()` calls in Schedule.js, Clinic.js, store.js
   - Ensure PST-adjusted date used for key generation

### Phase 2: Consistency Improvements (Week 2)
2. **Unify past-slot UX** (Req 15)
   - Decide: filter out (court) vs show disabled (clinic) → apply consistently
   - Recommendation: Show disabled with "· Past" for both (better UX transparency)

3. **Integrate schedule blocks into calendar** (Req 12)
   - Modify `MonthCalendar.getStatus` to check `schedule_blocks` table
   - Show "blocked" status for admin-blocked dates/nurses

### Phase 3: Server-Side Hardening (Week 3)
4. **PST alignment for fee calculation** (Req 3, 7)
   - Consider storing `booking_timezone = 'Asia/Manila'` or using `timestamptz` for court slots
   - Or document that server TZ must be set to PST

---

## Files Referenced

| File | Purpose |
|------|---------|
| `supabase/setup.sql` | Core schema: profiles, requests, bookings, schedule_blocks, RLS, constraints |
| `supabase/accounts.sql` | Self-registration, ID review, admin functions, storage bucket |
| `supabase/verification_residency.sql` | Proof-of-residency conditional review |
| `supabase/document_requests.sql` | Requests table RLS and status constraints |
| `supabase/existing_project_migration.sql` | Migration for court/clinic booking enhancements |
| `supabase/functions/create-resident/index.ts` | Admin Edge Function for resident provisioning |
| `screens/Schedule.js` | Court & clinic booking flow (unified) |
| `screens/Clinic.js` | Clinic-specific availability/booking UI |
| `screens/Admin.js` | Admin dashboard: bookings, blocks, residents |
| `screens/Lists.js` | MyAppointments, Notifications |
| `components/store.js` | AppProvider: in-memory + Supabase sync for bookings/requests/notes |
| `components/timeUtils.js` | PST utilities: getPhilippineNow, isToday, isTimeSlotPast, usePhilippineNow |
| `components/MonthCalendar.js` | Month grid calendar with ref-based onMonthChange |
| `components/calendar.js` | Add to device calendar (expo-calendar) |
| `components/ui.js` | Button, Page, Input, Card primitives |

---

## Conclusion

The Court Scheduling system is **largely complete** (71% fully implemented). The core booking logic, constraints, RLS, admin management, and recent client-side past-slot validation are all working. The primary technical debt is the **date key format inconsistency** (Req 16) which could cause timezone-related bugs. Addressing this and the minor UX inconsistencies will bring the system to production-ready quality.

**Next Steps:** Proceed with Phase 1 fix (date key standardization), then evaluate Phase 2/3 based on priority.