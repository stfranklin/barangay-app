-- Cancel & Reschedule Policy for Residents (Item #10)
-- Run this in Supabase SQL Editor after existing migrations

-- 1. Add policy allowing residents to update their own upcoming bookings (cancel/reschedule)
-- Only allows updating status to 'Cancelled' or changing date/time for 'Pending'/'Confirmed' bookings
-- App logic enforces the 2-hour minimum before start time
DROP POLICY IF EXISTS "resident update own booking" ON public.bookings;

CREATE POLICY "resident update own booking"
ON public.bookings
FOR UPDATE
USING (
  user_id = auth.uid()
  AND status IN ('Pending', 'Confirmed')
  AND kind = 'court'
)
WITH CHECK (
  user_id = auth.uid()
  AND (
    -- Allow cancelling (status -> 'Cancelled')
    status = 'Cancelled'
    OR
    -- Allow rescheduling (change date/time but keep same user)
    (status IN ('Pending', 'Confirmed') AND user_id = auth.uid())
  )
);

-- 2. Add comment for documentation
COMMENT ON POLICY "resident update own booking" ON public.bookings IS 'Allows residents to cancel or reschedule their own upcoming court bookings (Pending/Confirmed). App enforces 2-hour minimum before start time.';