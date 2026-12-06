-- Schedule Blocks: Add partial-day closure support
-- Run this in Supabase SQL Editor after existing migrations

-- 1. Add start_time and end_time columns to schedule_blocks
--    If null, the block applies to the entire day (backward compatible)
ALTER TABLE public.schedule_blocks
ADD COLUMN IF NOT EXISTS start_time TIME,
ADD COLUMN IF NOT EXISTS end_time TIME;

-- 2. Add CHECK constraint for valid time ranges
ALTER TABLE public.schedule_blocks
DROP CONSTRAINT IF EXISTS schedule_blocks_time_check;

ALTER TABLE public.schedule_blocks
ADD CONSTRAINT schedule_blocks_time_check
CHECK (
  (start_time IS NULL AND end_time IS NULL) OR
  (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)
);

-- 3. Update RLS policies remain the same (read all blocks, admin write blocks)

-- 4. Create helper function to check if a date/time is blocked
--    Returns true if the slot is blocked by a schedule_block
CREATE OR REPLACE FUNCTION public.is_slot_blocked(
  p_kind TEXT,
  p_date DATE,
  p_start_time TIME,
  p_end_time TIME,
  p_nurse TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.schedule_blocks sb
    WHERE sb.kind = p_kind
      AND sb.date = p_date
      AND (sb.nurse IS NULL OR sb.nurse = p_nurse OR p_nurse IS NULL)
      AND (
        -- Full-day block
        (sb.start_time IS NULL AND sb.end_time IS NULL)
        OR
        -- Partial-day block: check overlap
        (sb.start_time IS NOT NULL AND sb.end_time IS NOT NULL
         AND p_start_time < sb.end_time AND p_end_time > sb.start_time)
      )
  );
$$;

-- 5. Grant execute on helper function
REVOKE ALL ON FUNCTION public.is_slot_blocked(TEXT, DATE, TIME, TIME, TEXT) FROM PUBLIC, ANON;
GRANT EXECUTE ON FUNCTION public.is_slot_blocked(TEXT, DATE, TIME, TIME, TEXT) TO AUTHENTICATED;

COMMENT ON FUNCTION public.is_slot_blocked IS 'Returns true if a time slot is blocked by a schedule_block';