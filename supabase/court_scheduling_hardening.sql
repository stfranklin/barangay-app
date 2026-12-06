-- Court Scheduling Hardening: Server-side CHECK constraints
-- Run this in Supabase SQL Editor after the existing migrations

-- 1. Add CHECK constraint for court hours: 8:00 AM - 8:00 PM (inclusive)
--    start_time >= 08:00 AND end_time <= 20:00
ALTER TABLE public.bookings
DROP CONSTRAINT IF EXISTS court_booking_hours_check;

ALTER TABLE public.bookings
ADD CONSTRAINT court_booking_hours_check
CHECK (
  kind <> 'court' OR (
    start_time IS NOT NULL
    AND end_time > start_time
    AND start_time >= TIME '08:00'
    AND end_time <= TIME '20:00'
  )
) NOT VALID;

-- Validate the constraint (will fail if existing data violates it)
-- ALTER TABLE public.bookings VALIDATE CONSTRAINT court_booking_hours_check;

-- 2. Add CHECK constraint for booking date: must be >= current date in Asia/Manila (PST)
--    This prevents booking past dates at the database level
ALTER TABLE public.bookings
DROP CONSTRAINT IF EXISTS booking_date_not_past;

ALTER TABLE public.bookings
ADD CONSTRAINT booking_date_not_past
CHECK (
  date >= (NOW() AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Manila')::DATE
) NOT VALID;

-- Validate the constraint (will fail if existing data violates it)
-- ALTER TABLE public.bookings VALIDATE CONSTRAINT booking_date_not_past;

-- 3. Optional: Add CHECK to ensure clinic bookings also can't be in the past
--    (clinic already restricted to weekdays 8AM-4PM, but date check adds another layer)
--    This is redundant with booking_date_not_past but explicit for clarity
-- ALTER TABLE public.bookings
-- ADD CONSTRAINT clinic_booking_date_not_past
-- CHECK (
--   kind <> 'clinic' OR date >= (NOW() AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Manila')::DATE
-- ) NOT VALID;

-- 4. Create a helper function to get current date in PST for application use
--    Can be used by Edge Functions or application logic
CREATE OR REPLACE FUNCTION public.current_date_pst()
RETURNS DATE
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (NOW() AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Manila')::DATE;
$$;

COMMENT ON FUNCTION public.current_date_pst IS 'Returns current date in Philippine Standard Time (Asia/Manila)';

-- 5. Grant execute on the helper function
REVOKE ALL ON FUNCTION public.current_date_pst() FROM PUBLIC, ANON;
GRANT EXECUTE ON FUNCTION public.current_date_pst() TO AUTHENTICATED;

-- 6. Note: The exclusion constraints (court_bookings_no_overlap, clinic_nurse_no_overlap,
--    clinic_resident_no_overlap) currently DO NOT filter by status.
--    This means Declined/Cancelled bookings still block slots.
--    To fix this, we would need to drop and recreate the constraints with status filtering:
--
--    ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS court_bookings_no_overlap;
--    ALTER TABLE public.bookings ADD CONSTRAINT court_bookings_no_overlap
--      EXCLUDE USING GIST (
--        kind WITH =,
--        date WITH =,
--        (tsrange(date + start_time, date + end_time)) WITH &&
--      ) WHERE (kind = 'court' AND status IN ('Pending', 'Confirmed'));
--
--    However, this requires the btree_gist extension and may have implications.
--    For now, the application handles this via BLOCKING_STATUSES in Clinic.js.
--    Consider this for a future migration if slot reuse is needed.