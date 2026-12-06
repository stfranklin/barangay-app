import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './auth';
import { getPhilippineNow } from './timeUtils';
import { COURT_ELECTRICITY_RATE } from './constants';

export const STATUSES = ['Pending', 'Under Review', 'Approved', 'Ready for Claiming', 'Completed'];
export const REJECTED = 5; // status 0-4 follow STATUSES, 5 = Rejected
export const statusLabel = (s) => (s === REJECTED ? 'Rejected' : STATUSES[s] || 'Pending');
export const rowToRequest = (r) => ({
  id: r.id,
  ref: 'BRGY-' + String(r.id).padStart(4, '0'),
  doc: r.doc, name: r.full_name, address: r.address, contact: r.contact, purpose: r.purpose,
  status: r.status,
  date: new Date(r.created_at).toLocaleDateString(),
});
const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

// Document requests are saved in Supabase. Bookings and notifications are still in memory.
export function AppProvider({ children }) {
  const [requests, setRequests] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [notes, setNotes] = useState([]);

  const notify = (text) => setNotes((n) => [{ id: Date.now() + Math.random(), text, read: false }, ...n]);
  const markNotificationsRead = useCallback(
    () => setNotes((current) => current.map((note) => ({ ...note, read: true }))),
    [],
  );

  const { session } = useAuth();
  const userId = session?.user?.id;

  const loadRequests = useCallback(async () => {
    if (!userId) return [];
    const { data, error } = await supabase.from('requests').select('*').eq('user_id', userId).order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []).map(rowToRequest);
  }, [userId]);

  useEffect(() => {
    let mounted = true;
    loadRequests().then((requests) => {
      if (mounted) setRequests(requests);
    }).catch(() => {
      if (mounted) setRequests([]);
    });
    return () => { mounted = false; };
  }, [loadRequests]);

  const addRequest = async (r) => {
    const { data, error } = await supabase.from('requests')
      .insert({ user_id: userId, doc: r.doc, full_name: r.name, address: r.address, contact: r.contact, purpose: r.purpose, status: 0 })
      .select().single();
    if (error) return { error: error.message };
    const req = rowToRequest(data);
    setRequests((current) => [req, ...current]);
    notify(`Request ${req.ref} (${req.doc}) was submitted.`);
    return { request: req };
  };

  const toMinutes = (time) => {
    const [clock, period] = time.split(' ');
    let [hours, minutes] = clock.split(':').map(Number);
    if (period === 'PM' && hours !== 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    return hours * 60 + minutes;
  };

  // Check how many active court bookings a resident has for a specific date
  const getResidentCourtBookingsCount = useCallback(async (date) => {
    if (!userId) return 0;
    const { data, error } = await supabase.from('bookings')
      .select('id', { count: 'exact' })
      .eq('user_id', userId)
      .eq('kind', 'court')
      .eq('date', date)
      .in('status', ['Pending', 'Confirmed']);
    if (error) {
      console.error('getResidentCourtBookingsCount error:', error.message);
      return 0;
    }
    return data?.length || 0;
  }, [userId]);

  // Check availability via Supabase RPC (safe, no private data exposure)
  const isTaken = useCallback(async (kind, date, startTime, endTime = startTime) => {
    const { data, error } = await supabase.rpc('get_busy_slots', {
      p_kind: kind,
      p_date: date,
      p_start_time: startTime,
      p_end_time: endTime,
    });
    if (error) {
      console.error('get_busy_slots error:', error.message);
      // Fallback to local check on error
      return bookings.some((b) => {
        if (b.kind !== kind || b.date !== date) return false;
        if (kind !== 'court') return b.time === startTime;
        const bookedStart = toMinutes(b.startTime || b.time);
        const bookedEnd = toMinutes(b.endTime || b.time) + (b.endTime ? 0 : 60);
        return toMinutes(startTime) < bookedEnd && toMinutes(endTime) > bookedStart;
      });
    }
    return (data || []).length > 0;
  }, [bookings]);

  // Conflict detection: refuses a slot that is already reserved.
  const addBooking = async (b) => {
    const taken = await isTaken(b.kind, b.date, b.startTime || b.time, b.endTime || b.time);
    if (taken) return false;

    // Enforce court booking limits
    if (b.kind === 'court' && userId) {
      // Check max hours per booking (2 hours)
      const startMin = toMinutes(b.startTime || b.time);
      const endMin = toMinutes(b.endTime || b.time);
      const hours = (endMin - startMin) / 60;
      if (hours > 2) {
        return { error: 'Maximum court booking duration is 2 hours.' };
      }

      // Check max bookings per resident per day (1 active booking)
      const existingCount = await getResidentCourtBookingsCount(b.date);
      if (existingCount >= 1) {
        return { error: 'You can only have 1 active court booking per day.' };
      }
    }

    const newBooking = { ...b, id: Date.now() };

    // Persist court bookings to Supabase
    if (b.kind === 'court' && userId) {
      const startMin = toMinutes(b.startTime || b.time);
      const endMin = toMinutes(b.endTime || b.time);
      const hours = (endMin - startMin) / 60;
      const billableMin = Math.max(0, endMin - Math.max(startMin, 18 * 60));
      const fee = Math.round(billableMin / 60) * COURT_ELECTRICITY_RATE;

      const insert = {
        user_id: userId,
        kind: 'court',
        date: b.date,
        time: b.startTime || b.time,
        start_time: b.startTime || b.time,
        end_time: b.endTime || b.time,
        hours: hours,
        fee: fee,
        status: 'Pending',
        rules_accepted: b.rulesAccepted === true,
      };
      const { data, error: insertError } = await supabase.from('bookings').insert(insert).select('ref').single();
      if (insertError) {
        console.error('Failed to persist court booking:', insertError.message);
        // Surface the error to the caller so UI can display it
        return { error: insertError.message };
      } else if (data?.ref) {
        newBooking.ref = data.ref;
      }
    }

    setBookings((current) => [newBooking, ...current]);
    notify(b.kind === 'court'
      ? `${b.title} booked for ${b.date}, ${b.startTime}–${b.endTime}. Electricity fee: ₱${b.fee}. Ref: ${newBooking.ref || 'pending'}.`
      : `${b.title} booked for ${b.date}, ${b.time}. Ref: ${newBooking.ref || 'pending'}.`);
    return newBooking;
  };

  // Cancel a court booking (must be at least 2 hours before start time)
  const cancelBooking = async (bookingId) => {
    if (!userId) return { error: 'Not authenticated' };

    // First, get the booking to check time constraint
    const { data: booking, error: fetchError } = await supabase
      .from('bookings')
      .select('id, user_id, date, start_time, status')
      .eq('id', bookingId)
      .single();

    if (fetchError || !booking) {
      return { error: 'Booking not found' };
    }

    if (booking.user_id !== userId) {
      return { error: 'Not authorized' };
    }

    if (booking.status !== 'Pending' && booking.status !== 'Confirmed') {
      return { error: 'Only Pending or Confirmed bookings can be cancelled' };
    }

    // Check 2-hour minimum before start time using Philippine time
    const philippineNow = getPhilippineNow();
    const bookingDateTime = new Date(`${booking.date}T${booking.start_time}`);
    const diffMinutes = (bookingDateTime.getTime() - philippineNow.getTime()) / 60000;

    if (diffMinutes < 120) {
      return { error: 'Cancellation requires at least 2 hours before start time' };
    }

    // Update status to 'Cancelled' in Supabase
    const { error: updateError } = await supabase
      .from('bookings')
      .update({ status: 'Cancelled', modified_by: userId, modified_at: new Date().toISOString() })
      .eq('id', bookingId)
      .eq('user_id', userId);

    if (updateError) {
      console.error('Cancel booking error:', updateError.message);
      return { error: updateError.message };
    }

    // Update local state
    setBookings((current) => current.map((b) => (b.id === bookingId ? { ...b, status: 'Cancelled' } : b)));
    notify(`Court booking ${bookingId} cancelled.`);
    return { success: true };
  };

  // Reschedule a court booking (must be at least 2 hours before start time)
  const rescheduleBooking = async (bookingId, newDate, newStartTime, newEndTime) => {
    if (!userId) return { error: 'Not authenticated' };

    // First, get the booking to check time constraint
    const { data: booking, error: fetchError } = await supabase
      .from('bookings')
      .select('id, user_id, date, start_time, status')
      .eq('id', bookingId)
      .single();

    if (fetchError || !booking) {
      return { error: 'Booking not found' };
    }

    if (booking.user_id !== userId) {
      return { error: 'Not authorized' };
    }

    if (booking.status !== 'Pending' && booking.status !== 'Confirmed') {
      return { error: 'Only Pending or Confirmed bookings can be rescheduled' };
    }

    // Check 2-hour minimum before start time using Philippine time
    const philippineNow = getPhilippineNow();
    const bookingDateTime = new Date(`${booking.date}T${booking.start_time}`);
    const diffMinutes = (bookingDateTime.getTime() - philippineNow.getTime()) / 60000;

    if (diffMinutes < 120) {
      return { error: 'Rescheduling requires at least 2 hours before start time' };
    }

    // Check availability for new date/time
    const taken = await isTaken('court', newDate, newStartTime, newEndTime);
    if (taken) {
      return { error: 'Selected time slot is not available' };
    }

    // Check max hours per booking (2 hours)
    const startMin = toMinutes(newStartTime);
    const endMin = toMinutes(newEndTime);
    const hours = (endMin - startMin) / 60;
    if (hours > 2) {
      return { error: 'Maximum court booking duration is 2 hours.' };
    }

    // Check max bookings per resident per day (1 active booking) - exclude current booking
    const { data: existingCount, error: countError } = await supabase
      .from('bookings')
      .select('id', { count: 'exact' })
      .eq('user_id', userId)
      .eq('kind', 'court')
      .eq('date', newDate)
      .in('status', ['Pending', 'Confirmed'])
      .neq('id', bookingId);

    if (countError) {
      console.error('Reschedule count error:', countError.message);
      return { error: countError.message };
    }

    if ((existingCount?.length || 0) >= 1) {
      return { error: 'You can only have 1 active court booking per day.' };
    }

    // Update booking in Supabase
    const { error: updateError } = await supabase
      .from('bookings')
      .update({
        date: newDate,
        start_time: newStartTime,
        end_time: newEndTime,
        time: newStartTime,
        modified_by: userId,
        modified_at: new Date().toISOString(),
      })
      .eq('id', bookingId)
      .eq('user_id', userId);

    if (updateError) {
      console.error('Reschedule booking error:', updateError.message);
      return { error: updateError.message };
    }

    // Update local state
    setBookings((current) =>
      current.map((b) =>
        b.id === bookingId ? { ...b, date: newDate, startTime: newStartTime, endTime: newEndTime, time: newStartTime } : b
      )
    );
    notify(`Court booking rescheduled to ${newDate}, ${newStartTime}–${newEndTime}.`);
    return { success: true };
  };

  return (
    <Ctx.Provider value={{ requests, bookings, notes, addRequest, loadRequests, isTaken, addBooking, markNotificationsRead, cancelBooking, rescheduleBooking }}>
      {children}
    </Ctx.Provider>
  );
}
