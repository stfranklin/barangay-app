-- Court Booking Limits Enforcement (Item #9)
-- Run this in Supabase SQL Editor after existing migrations

-- 1. Add CHECK constraint to enforce maximum 2 hours per court booking
ALTER TABLE public.bookings
ADD CONSTRAINT chk_court_max_hours
CHECK (
  kind <> 'court'
  OR (end_time IS NOT NULL AND start_time IS NOT NULL AND EXTRACT(EPOCH FROM (end_time - start_time)) / 3600 <= 2)
);

-- 2. Add comment for documentation
COMMENT ON CONSTRAINT chk_court_max_hours ON public.bookings IS 'Ensures court bookings do not exceed 2 hours';

-- 3. Create partial unique index to enforce max 1 active court booking per resident per day
-- Only applies to 'Pending' and 'Confirmed' status bookings
CREATE UNIQUE INDEX IF NOT EXISTS uq_court_one_booking_per_resident_per_day
ON public.bookings (user_id, date)
WHERE kind = 'court' AND status IN ('Pending', 'Confirmed');

-- 4. Add comment for documentation
COMMENT ON INDEX uq_court_one_booking_per_resident_per_day IS 'Ensures a resident can have at most 1 active (Pending/Confirmed) court booking per day';