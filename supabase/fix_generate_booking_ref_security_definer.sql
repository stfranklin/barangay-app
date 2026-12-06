-- Fix: Ensure generate_booking_ref() has SECURITY DEFINER and proper grants
-- Run this in Supabase SQL Editor to fix 403/RLS error on court booking

-- 1. Recreate generate_booking_ref() with SECURITY DEFINER (idempotent)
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

-- 2. Recreate set_booking_ref() trigger function with SECURITY DEFINER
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

-- 3. Ensure trigger exists
DROP TRIGGER IF EXISTS trigger_set_booking_ref ON public.bookings;
CREATE TRIGGER trigger_set_booking_ref
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_booking_ref();

-- 4. Grant EXECUTE to authenticated users (critical for RLS)
REVOKE ALL ON FUNCTION public.generate_booking_ref() FROM PUBLIC, ANON;
GRANT EXECUTE ON FUNCTION public.generate_booking_ref() TO AUTHENTICATED;

REVOKE ALL ON FUNCTION public.set_booking_ref() FROM PUBLIC, ANON;
GRANT EXECUTE ON FUNCTION public.set_booking_ref() TO AUTHENTICATED;

-- 5. Also grant on track_booking_audit if it exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'track_booking_audit') THEN
    REVOKE ALL ON FUNCTION public.track_booking_audit() FROM PUBLIC, ANON;
    GRANT EXECUTE ON FUNCTION public.track_booking_audit() TO AUTHENTICATED;
  END IF;
END $$;

-- 6. Verify the booking insert policy allows residents to insert their own bookings
-- The bookings table should have an INSERT policy for authenticated users
DROP POLICY IF EXISTS "resident insert own booking" ON public.bookings;
CREATE POLICY "resident insert own booking"
ON public.bookings
FOR INSERT
WITH CHECK (user_id = auth.uid());