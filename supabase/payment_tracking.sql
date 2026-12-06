-- Payment Tracking for Court Bookings
-- Run this in Supabase SQL Editor after existing migrations

-- 1. Add payment tracking columns to bookings table
ALTER TABLE public.bookings
ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid'
  CHECK (payment_status IN ('unpaid', 'partial', 'paid', 'waived')),
ADD COLUMN IF NOT EXISTS or_number TEXT,
ADD COLUMN IF NOT EXISTS received_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ;

-- 2. Add comment for documentation
COMMENT ON COLUMN public.bookings.payment_status IS 'Payment status: unpaid, partial, paid, waived';
COMMENT ON COLUMN public.bookings.or_number IS 'Official Receipt number for payment';
COMMENT ON COLUMN public.bookings.received_by IS 'Admin user ID who received the payment';
COMMENT ON COLUMN public.bookings.received_at IS 'Timestamp when payment was received';

-- 3. Create index for payment status queries
CREATE INDEX IF NOT EXISTS idx_bookings_payment_status ON public.bookings(payment_status);

-- 4. Create helper function to get the court electricity rate
-- This centralizes the ₱100/hour rate in the database
CREATE OR REPLACE FUNCTION public.get_court_electricity_rate()
RETURNS INTEGER
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 100;
$$;

COMMENT ON FUNCTION public.get_court_electricity_rate IS 'Returns the court electricity rate in PHP per hour (₱100/hour)';

-- 5. Grant execute on the helper function
REVOKE ALL ON FUNCTION public.get_court_electricity_rate() FROM PUBLIC, ANON;
GRANT EXECUTE ON FUNCTION public.get_court_electricity_rate() TO AUTHENTICATED;

-- 6. Create trigger function to track payment receipt
CREATE OR REPLACE FUNCTION public.track_booking_payment()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Track when payment_status changes to paid/partial and or_number is set
  IF OLD.payment_status IS DISTINCT FROM NEW.payment_status
     AND NEW.payment_status IN ('paid', 'partial')
     AND NEW.or_number IS NOT NULL
     AND OLD.received_by IS NULL THEN
    NEW.received_by := auth.uid();
    NEW.received_at := NOW();
  END IF;
  RETURN NEW;
END;
$$;

-- 7. Create trigger for payment tracking
DROP TRIGGER IF EXISTS trigger_track_booking_payment ON public.bookings;
CREATE TRIGGER trigger_track_booking_payment
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  WHEN (OLD.payment_status IS DISTINCT FROM NEW.payment_status)
  EXECUTE FUNCTION public.track_booking_payment();

-- 8. Grant execute on payment tracking function
REVOKE ALL ON FUNCTION public.track_booking_payment() FROM PUBLIC, ANON;
GRANT EXECUTE ON FUNCTION public.track_booking_payment() TO AUTHENTICATED;