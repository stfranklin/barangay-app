-- Booking Reference Numbers & Admin Decision Audit History
-- Run this in Supabase SQL Editor after existing migrations

-- 1. Add booking reference column (BRGY-XXXX format)
ALTER TABLE public.bookings
ADD COLUMN IF NOT EXISTS ref TEXT UNIQUE;

-- 2. Add admin decision audit columns
ALTER TABLE public.bookings
ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS declined_reason TEXT,
ADD COLUMN IF NOT EXISTS modified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS modified_at TIMESTAMPTZ;

-- 3. Create helper function to generate booking reference
-- Format: BRGY-XXXX (where XXXX is sequential number)
CREATE OR REPLACE FUNCTION public.generate_booking_ref()
RETURNS TEXT
LANGUAGE SQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 'BRGY-' || LPAD(
    (COALESCE(
      (SELECT MAX(CAST(SUBSTRING(ref FROM 'BRGY-(\d+)') AS INTEGER))
       FROM public.bookings
       WHERE ref LIKE 'BRGY-%'), 0
    ) + 1)::TEXT, 4, '0'
  );
$$;

COMMENT ON FUNCTION public.generate_booking_ref IS 'Generates next booking reference in BRGY-XXXX format';

-- 4. Create trigger function to auto-generate ref on insert
CREATE OR REPLACE FUNCTION public.set_booking_ref()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.ref IS NULL THEN
    NEW.ref := public.generate_booking_ref();
  END IF;
  RETURN NEW;
END;
$$;

-- 5. Create trigger for auto-generating booking reference
DROP TRIGGER IF EXISTS trigger_set_booking_ref ON public.bookings;
CREATE TRIGGER trigger_set_booking_ref
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_booking_ref();

-- 6. Create trigger function to track admin decisions
CREATE OR REPLACE FUNCTION public.track_booking_audit()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Track approval
  IF OLD.status = 'Pending' AND NEW.status = 'Confirmed' THEN
    NEW.approved_by := auth.uid();
    NEW.approved_at := NOW();
    NEW.modified_by := auth.uid();
    NEW.modified_at := NOW();
  -- Track decline
  ELSIF OLD.status = 'Pending' AND NEW.status = 'Declined' THEN
    NEW.declined_reason := NEW.declined_reason; -- Expect reason to be set by admin
    NEW.modified_by := auth.uid();
    NEW.modified_at := NOW();
  -- Track any other admin modification
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    NEW.modified_by := auth.uid();
    NEW.modified_at := NOW();
  END IF;
  RETURN NEW;
END;
$$;

-- 7. Create trigger for audit tracking (admin updates only)
DROP TRIGGER IF EXISTS trigger_track_booking_audit ON public.bookings;
CREATE TRIGGER trigger_track_booking_audit
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.track_booking_audit();

-- 8. Grant execute on helper functions
REVOKE ALL ON FUNCTION public.generate_booking_ref() FROM PUBLIC, ANON;
GRANT EXECUTE ON FUNCTION public.generate_booking_ref() TO AUTHENTICATED;

REVOKE ALL ON FUNCTION public.set_booking_ref() FROM PUBLIC, ANON;
GRANT EXECUTE ON FUNCTION public.set_booking_ref() TO AUTHENTICATED;

REVOKE ALL ON FUNCTION public.track_booking_audit() FROM PUBLIC, ANON;
GRANT EXECUTE ON FUNCTION public.track_booking_audit() TO AUTHENTICATED;

-- 9. Index for faster ref lookups
CREATE INDEX IF NOT EXISTS idx_bookings_ref ON public.bookings(ref);

-- 10. Update RLS policy for bookings to restrict "read all" to own bookings + admin
--    This addresses the security issue where all residents can see all bookings
DROP POLICY IF EXISTS "read all" ON public.bookings;
CREATE POLICY "read own or admin" ON public.bookings
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

-- 11. Update exclusion constraints to filter by status (only Pending/Confirmed block slots)
--    This fixes the slot integrity issue where Declined/Cancelled bookings still block

-- Court bookings: only Pending/Confirmed block
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS court_bookings_no_overlap;
ALTER TABLE public.bookings ADD CONSTRAINT court_bookings_no_overlap
  EXCLUDE USING GIST (
    kind WITH =,
    date WITH =,
    (tsrange(date + start_time, date + end_time)) WITH &&
  ) WHERE (kind = 'court' AND status IN ('Pending', 'Confirmed'));

-- Clinic nurse overlap: only Pending/Confirmed block
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS clinic_nurse_no_overlap;
ALTER TABLE public.bookings ADD CONSTRAINT clinic_nurse_no_overlap
  EXCLUDE USING GIST (
    kind WITH =,
    date WITH =,
    nurse WITH =,
    (tsrange(date + start_time, date + end_time)) WITH &&
  ) WHERE (kind = 'clinic' AND status IN ('Pending', 'Confirmed'));

-- Clinic resident overlap: only Pending/Confirmed block
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS clinic_resident_no_overlap;
ALTER TABLE public.bookings ADD CONSTRAINT clinic_resident_no_overlap
  EXCLUDE USING GIST (
    kind WITH =,
    user_id WITH =,
    date WITH =,
    (tsrange(date + start_time, date + end_time)) WITH &&
  ) WHERE (kind = 'clinic' AND status IN ('Pending', 'Confirmed'));

-- 12. Add comments for documentation
COMMENT ON COLUMN public.bookings.ref IS 'Booking reference number in BRGY-XXXX format';
COMMENT ON COLUMN public.bookings.approved_by IS 'Admin user ID who approved the booking';
COMMENT ON COLUMN public.bookings.approved_at IS 'Timestamp when booking was approved';
COMMENT ON COLUMN public.bookings.declined_reason IS 'Reason provided when admin declines a booking';
COMMENT ON COLUMN public.bookings.modified_by IS 'Admin user ID who last modified the booking';
COMMENT ON COLUMN public.bookings.modified_at IS 'Timestamp of last admin modification';