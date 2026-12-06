import { useMemo } from 'react';

/**
 * Get the current date/time in Philippine Standard Time (UTC+8).
 * Returns a Date object adjusted to PST.
 */
export function getPhilippineNow() {
  const now = new Date();
  // Get UTC time and add 8 hours for PST (UTC+8)
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utc + 8 * 3600000);
}

/**
 * Parse a time label like "8:00 AM" to minutes since midnight.
 */
export function timeLabelToMinutes(label) {
  const [clock, period] = label.split(' ');
  let [hours, minutes] = clock.split(':').map(Number);
  if (period === 'PM' && hours !== 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

/**
 * Check if a given date is today in Philippine time.
 */
export function isToday(date, philippineNow = getPhilippineNow()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const today = new Date(philippineNow);
  today.setHours(0, 0, 0, 0);
  return d.getTime() === today.getTime();
}

/**
 * Check if a time slot has already passed for the given date.
 * Returns true if the slot is in the past (should be disabled).
 */
export function isTimeSlotPast(date, timeLabel, philippineNow = getPhilippineNow()) {
  // Only check for today - future dates are never "past" at the time-slot level
  if (!isToday(date, philippineNow)) return false;

  const slotMinutes = timeLabelToMinutes(timeLabel);
  const nowMinutes = philippineNow.getHours() * 60 + philippineNow.getMinutes();

  // Slot is past if its start time is before or equal to current time
  // We use <= so that if it's 8:30 AM, the 8:00 AM slot is already past
  return slotMinutes <= nowMinutes;
}

/**
 * Hook version for use in React components - provides stable philippineNow
 * that updates on re-render (e.g., when app comes to foreground).
 */
export function usePhilippineNow() {
  return useMemo(() => getPhilippineNow(), []);
}