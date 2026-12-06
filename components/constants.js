// Centralized constants for the Barangay App

// Court electricity rate: ₱100 per hour after 6:00 PM
export const COURT_ELECTRICITY_RATE = 100;

// Court operating hours
export const COURT_OPEN_HOUR = 8;  // 8:00 AM
export const COURT_CLOSE_HOUR = 20; // 8:00 PM
export const COURT_ELECTRICITY_START = 18 * 60; // 6:00 PM in minutes (electricity billing starts)

// Clinic operating hours
export const CLINIC_OPEN_HOUR = 8;  // 8:00 AM
export const CLINIC_CLOSE_HOUR = 16; // 4:00 PM

// Booking statuses
export const BOOKING_STATUSES = ['Pending', 'Confirmed', 'Declined', 'Completed'];
export const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid', 'waived'];

// Maximum slots per day for clinic (per nurse)
export const MAX_SLOTS_PER_DAY = 6;

// Court booking limits
export const COURT_MAX_HOURS_PER_BOOKING = 2;  // Max 2 hours per court booking
export const COURT_MAX_BOOKINGS_PER_RESIDENT_PER_DAY = 1;  // Max 1 active court booking per resident per day