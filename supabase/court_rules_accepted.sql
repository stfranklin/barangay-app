-- Court Rules & Safety Acknowledgment
-- Run this in Supabase SQL Editor after existing migrations

-- 1. Add rules_accepted column to bookings table
ALTER TABLE public.bookings
ADD COLUMN IF NOT EXISTS rules_accepted BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Add comment for documentation
COMMENT ON COLUMN public.bookings.rules_accepted IS 'Whether the user acknowledged court rules and safety guidelines at booking time';

-- 3. Create index for rules_accepted queries (useful for admin audits)
CREATE INDEX IF NOT EXISTS idx_bookings_rules_accepted ON public.bookings(rules_accepted);