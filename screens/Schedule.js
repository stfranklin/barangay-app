import { useState, useMemo, useCallback, useEffect } from 'react';
import { View, Text, Pressable, ScrollView, Platform } from 'react-native';
import { Btn, Page } from '../components/ui';
import { useApp } from '../components/store';
import MonthCalendar from '../components/MonthCalendar';
import { isTimeSlotPast, getPhilippineNow, dateToKey } from '../components/timeUtils';
import { supabase } from '../lib/supabase';
import { COURT_ELECTRICITY_RATE, COURT_OPEN_HOUR, COURT_CLOSE_HOUR, COURT_ELECTRICITY_START, MAX_SLOTS_PER_DAY, COURT_MAX_HOURS_PER_BOOKING, COURT_MAX_BOOKINGS_PER_RESIDENT_PER_DAY } from '../components/constants';

const SLOTS = ['8:00 AM', '9:00 AM', '10:00 AM', '1:00 PM', '2:00 PM', '3:00 PM'];
const COURT_HOURS = Array.from({ length: 13 }, (_, i) => COURT_OPEN_HOUR * 60 + i * 60);
const NURSES = ['Nurse Ana', 'Nurse Liza', 'Nurse Mae'];
const CFG = {
  court: { title: 'Court Scheduling', note: 'Court rental is free before 6:00 PM. Electricity use after 6:00 PM is ₱' + COURT_ELECTRICITY_RATE + ' per hour, paid at the Barangay Hall.' },
  clinic: { title: 'Clinic Appointment', note: 'Clinic hours: Monday to Friday, 8:00 AM to 4:00 PM.' },
};

const toMinutes = (time) => {
  const [clock, period] = time.split(' ');
  let [hours, minutes] = clock.split(':').map(Number);
  if (period === 'PM' && hours !== 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
};

const formatTime = (minutes) => {
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:00 ${hour < 12 ? 'AM' : 'PM'}`;
};

// Check if a given date is in the past
const isPast = (d, today) => {
  const checkDate = new Date(d);
  checkDate.setHours(0, 0, 0, 0);
  return checkDate < today;
};

// Parse time label "8:00 AM" to "HH:MM" format for Supabase time comparison
const timeLabelToSqlTime = (label) => {
  const [clock, period] = label.split(' ');
  let [hours, minutes] = clock.split(':').map(Number);
  if (period === 'PM' && hours !== 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`;
};

// Check if a time slot is blocked by schedule_blocks
const isSlotBlockedByBlocks = (blocks, dateKey, startLabel, endLabel, kind, nurse = null) => {
  if (!blocks || blocks.length === 0) return false;
  const startSql = timeLabelToSqlTime(startLabel).slice(0, 5);
  const endSql = timeLabelToSqlTime(endLabel).slice(0, 5);
  return blocks.some((block) => {
    if (block.kind !== kind) return false;
    if (block.date !== dateKey) return false;
    // Nurse-specific block (clinic only)
    if (block.nurse && nurse && block.nurse !== nurse) return false;
    // Full-day block
    if (!block.start_time && !block.end_time) return true;
    // Partial-day block: check overlap
    const blockStart = block.start_time?.slice(0, 5);
    const blockEnd = block.end_time?.slice(0, 5);
    if (blockStart && blockEnd) {
      return startSql < blockEnd && endSql > blockStart;
    }
    return false;
  });
};

export default function Schedule({ kind, onBack }) {
  const { isTaken, addBooking } = useApp();
  const cfg = CFG[kind];

  // Use Philippine time for all time comparisons
  const philippineNow = getPhilippineNow();
  const today = useMemo(() => {
    const d = new Date(philippineNow);
    d.setHours(0, 0, 0, 0);
    return d;
  }, [philippineNow]);

  const [currentDate, setCurrentDate] = useState(() => new Date(today));
  const [selectedDate, setSelectedDate] = useState(() => new Date(today));
  const [time, setTime] = useState(null);
  const [endTime, setEndTime] = useState(null);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  const [courtBusySlots, setCourtBusySlots] = useState(new Set());
  const [scheduleBlocks, setScheduleBlocks] = useState([]);
  const [visibleMonth, setVisibleMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const dateKey = dateToKey(selectedDate);
  const closed = kind === 'clinic' && (selectedDate.getDay() === 0 || selectedDate.getDay() === 6);
  const nurse = NURSES[selectedDate.getDay() % 3];

  // Check if a time slot is past for the selected date
  const isSlotPast = (timeLabel) => isTimeSlotPast(selectedDate, timeLabel, philippineNow);

  // Load schedule blocks for the visible month
  useEffect(() => {
    if (!visibleMonth) return;
    let active = true;
    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const firstDayStr = dateToKey(firstDay);
    const lastDayStr = dateToKey(lastDay);

    supabase.from('schedule_blocks')
      .select('id,kind,date,nurse,reason,start_time,end_time')
      .eq('kind', kind)
      .gte('date', firstDayStr)
      .lte('date', lastDayStr)
      .then(({ data, error }) => {
        if (!active) return;
        if (!error) setScheduleBlocks(data || []);
      });
    return () => { active = false; };
  }, [visibleMonth, kind]);

  // Load court busy slots when selected date changes
  useEffect(() => {
    if (kind !== 'court') return;
    const loadBusySlots = async () => {
      const { data, error } = await supabase.rpc('get_busy_slots', {
        p_kind: 'court',
        p_date: dateKey,
        p_start_time: '08:00',
        p_end_time: '20:00',
      });
      if (!error && data) {
        const busy = new Set();
        data.forEach((slot) => {
          busy.add(`${slot.start_time}-${slot.end_time}`);
        });
        setCourtBusySlots(busy);
      }
    };
    loadBusySlots();
  }, [dateKey, kind]);

  // Check if a court slot is busy
  const isCourtSlotBusy = (start, end) => courtBusySlots.has(`${start}-${end}`);

  // Get status for calendar day (closed, fully-booked, available, or null)
  const getTimeStatus = useCallback((d) => {
    const dayOfWeek = d.getDay();
    const dateKeyForDay = dateToKey(d);

    // Weekend closure for clinic
    if (kind === 'clinic' && (dayOfWeek === 0 || dayOfWeek === 6)) return 'closed';

    // Check for full-day schedule block
    const fullDayBlock = scheduleBlocks.find((b) =>
      b.kind === kind &&
      b.date === dateKeyForDay &&
      !b.start_time &&
      !b.end_time &&
      (!b.nurse || (kind === 'clinic' && b.nurse === NURSES[dayOfWeek % 3]))
    );
    if (fullDayBlock) return 'closed';

    // For clinic: check if all nurses are fully booked or blocked for this day
    if (kind === 'clinic') {
      const dayNurse = NURSES[dayOfWeek % 3];
      // We'll rely on the time slot checking below; calendar shows available if any slot exists
      // For now, return null to let time slots handle the display
    }

    return null;
  }, [kind, scheduleBlocks]);

  // Filter court start options - remove booked, blocked, AND past time slots
  const courtStartOptions = COURT_HOURS.slice(0, -1).filter((start) => {
    const label = formatTime(start);
    const endLabel = formatTime(start + 60);
    return !isCourtSlotBusy(label, endLabel) && !isSlotPast(label) && !isSlotBlockedByBlocks(scheduleBlocks, dateKey, label, endLabel, 'court');
  });

  // Filter court end options - remove booked, blocked, AND past time slots
  const courtEndOptions = time
    ? COURT_HOURS.filter((end) => {
        const label = formatTime(end);
        return end > toMinutes(time) && !isCourtSlotBusy(time, label) && !isSlotPast(label) && !isSlotBlockedByBlocks(scheduleBlocks, dateKey, time, label, 'court');
      })
    : [];

  const courtHours = time && endTime ? (toMinutes(endTime) - toMinutes(time)) / 60 : 0;
  const courtBillableHours = time && endTime
    ? Math.max(0, toMinutes(endTime) - Math.max(toMinutes(time), COURT_ELECTRICITY_START)) / 60
    : 0;
  const courtFee = Math.round(courtBillableHours) * COURT_ELECTRICITY_RATE;

  // Rules & safety acknowledgment state (court bookings only)
  const [rulesAccepted, setRulesAccepted] = useState(false);

  const confirm = async () => {
    const booking = kind === 'court'
      ? { kind, title: cfg.title, date: dateKey, time, startTime: time, endTime, hours: courtHours, fee: courtFee, rulesAccepted: true }
      : { kind, title: cfg.title, date: dateKey, time, nurse };
    const result = await addBooking(booking);
    if (result && !result.error) {
      setDone({ date: dateKey, time, endTime, fee: courtFee, hours: courtHours, billableHours: courtBillableHours, ref: result.ref });
    } else {
      setErr(result?.error || 'That time was just reserved. Please pick another.');
      if (!result?.error) {
        setTime(null);
        setEndTime(null);
      }
    }
  };

  // Reset rules acceptance when date/time changes
  useEffect(() => {
    setRulesAccepted(false);
  }, [selectedDate, time, endTime]);

  if (done)
    return (
      <Page title='Booking confirmed' onBack={onBack}>
        <View className='rounded-3xl border border-[#dce8f5] bg-white p-6'>
          <View className='mb-4 h-14 w-14 items-center justify-center rounded-2xl bg-[#e7f6ed]'>
            <Text className='text-2xl font-bold text-[#287a4b]'>✓</Text>
          </View>
          <Text className='text-xs font-bold uppercase tracking-[2px] text-[#287a4b]'>Confirmed</Text>
          <Text className='mt-2 text-xl font-bold text-[#173b70]'>{cfg.title}</Text>
          <View className='mt-4 rounded-2xl bg-[#f3f7fc] p-4'>
            <Text className='text-sm font-semibold text-[#173b70]'>{done.date}</Text>
            <Text className='mt-1 text-sm text-muted'>{done.time}{kind === 'court' ? ` – ${done.endTime}` : ''}</Text>
            {done.ref && <Text className='mt-2 text-sm font-mono text-[#173b70]'>Reference: {done.ref}</Text>}
          </View>
          {kind === 'court' && <Text className='mt-4 font-semibold text-ink'>{done.hours} total hour{done.hours === 1 ? '' : 's'} · {done.billableHours} electricity hour{done.billableHours === 1 ? '' : 's'} · ₱{done.fee}</Text>}
          {kind === 'clinic' && <Text className='mt-4 text-muted'>{nurse} will attend to you.</Text>}
          <Text className='mt-3 text-sm leading-5 text-muted'>{cfg.note}</Text>
        </View>
        <Btn label='Back to Home' onPress={onBack} />
      </Page>
    );

  const isSelectedDatePast = isPast(selectedDate, today);
  const bookingDisabled = isSelectedDatePast || (kind === 'court' ? !time || !endTime || !rulesAccepted : !time || closed);

  return (
    <Page title={cfg.title} onBack={onBack}>
      <View className='mb-5 rounded-2xl border border-[#d8e6f8] bg-[#edf4ff] p-4'>
        <Text className='font-semibold text-[#173b70]'>{kind === 'court' ? 'Reserve your court time' : 'Book a clinic visit'}</Text>
        <Text className='mt-1 text-sm leading-5 text-[#526984]'>{cfg.note}</Text>
      </View>

      <MonthCalendar
        selectedDate={selectedDate}
        onSelect={(d) => {
          setSelectedDate(d);
          setTime(null);
          setEndTime(null);
          setErr('');
        }}
        minDate={today}
        getStatus={getTimeStatus}
        legendCount={null}
      />

      {kind === 'clinic' && (
        <View className={`mb-4 rounded-2xl border p-4 ${closed ? 'border-[#f0d6d6] bg-[#fff5f5]' : 'border-[#d8e6f8] bg-[#edf4ff]'}`}>
          <Text className={`text-sm font-semibold ${closed ? 'text-[#a34040]' : 'text-[#173b70]'}`}>
            {closed ? 'Clinic is closed on this day' : `Nurse on duty: ${nurse}`}
          </Text>
          <Text className='mt-1 text-xs text-muted'>
            {closed
              ? 'Please choose a weekday to see available appointments.'
              : 'Clinic appointments are available from 8:00 AM to 4:00 PM.'}
          </Text>
          <Text className='mt-2 text-xs' style={{ color: isSelectedDatePast ? '#98a4b4' : '#287a4b' }}>
            {isSelectedDatePast ? 'Past date selected' : 'Nurses available for booking'}
          </Text>
        </View>
      )}

      <View className='rounded-2xl border border-line bg-white p-4'>
        <View className='mb-3'>
          <Text className='font-bold text-ink'>{kind === 'court' ? 'Choose a start time' : 'Available times'}</Text>
          <Text className='mt-1 text-xs text-muted'>{kind === 'court' ? 'Unavailable hours are hidden.' : 'Reserved times are marked.'}</Text>
        </View>
        <View className='flex-row flex-wrap gap-2'>
          {(kind === 'court' ? courtStartOptions.map(formatTime) : SLOTS).map((t) => {
            const past = isSlotPast(t);
            const reserved = kind === 'court' ? false : isTaken(kind, dateKey, t);
            const blocked = isSlotBlockedByBlocks(scheduleBlocks, dateKey, t, formatTime(toMinutes(t) + 60), 'clinic', nurse);
            const off = closed || isSelectedDatePast || past || reserved || blocked;
            const selected = t === time;
            return (
              <Pressable
                key={t}
                accessibilityRole='button'
                accessibilityState={{ selected, disabled: off }}
                disabled={off}
                onPress={() => { setTime(t); setEndTime(null); setErr(''); }}
                className={`rounded-xl border px-3 py-2.5 ${off ? 'border-[#e8edf3] bg-[#f1f3f6]' : selected ? 'border-[#173b70] bg-[#173b70]' : 'border-[#dce6f2] bg-[#f8fafd]'}`}
              >
                <Text className={`text-sm font-medium ${off ? 'text-[#98a4b4]' : selected ? 'text-white' : 'text-[#314861]'}`}>
                  {t}{reserved ? ' · Reserved' : past ? ' · Past' : blocked ? ' · Blocked' : ''}
                </Text>
              </Pressable>
            );
          })}
          {kind === 'court' && courtStartOptions.length === 0 && <Text className='py-2 text-sm text-muted'>No court times are available on this date.</Text>}
        </View>

        {kind === 'court' && time && (
          <View className='mt-5 border-t border-[#e8edf3] pt-4'>
            <Text className='font-bold text-ink'>Choose an end time</Text>
            <Text className='mb-3 mt-1 text-xs text-muted'>Select when your reservation will end.</Text>
            <View className='flex-row flex-wrap gap-2'>
              {courtEndOptions.map((end) => {
                const label = formatTime(end);
                const selected = label === endTime;
                const past = isSlotPast(label);
                return (
                  <Pressable
                    key={end}
                    accessibilityRole='button'
                    accessibilityState={{ selected, disabled: past }}
                    disabled={past}
                    onPress={() => setEndTime(label)}
                    className={`rounded-xl border px-3 py-2.5 ${past ? 'border-[#e8edf3] bg-[#f1f3f6]' : selected ? 'border-[#173b70] bg-[#173b70]' : 'border-[#dce6f2] bg-[#f8fafd]'}`}
                  >
                    <Text className={`text-sm font-medium ${past ? 'text-[#98a4b4]' : selected ? 'text-white' : 'text-[#314861]'}`}>
                      {label}{past ? ' · Past' : ''}
                    </Text>
                  </Pressable>
                );
              })}
              {courtEndOptions.length === 0 && <Text className='py-2 text-sm text-muted'>No end times are available after this start time.</Text>}
            </View>
          </View>
        )}
      </View>

      {kind === 'court' && endTime && (
        <View className='mt-4 flex-row items-center justify-between rounded-2xl border border-[#d8e6f8] bg-[#edf4ff] p-4'>
          <View>
            <Text className='text-xs font-semibold uppercase tracking-wider text-[#526984]'>Estimated electricity fee</Text>
            <Text className='mt-1 font-semibold text-[#173b70]'>
              {courtBillableHours > 0
                ? `${courtBillableHours} electricity hour${courtBillableHours === 1 ? '' : 's'} after 6:00 PM × ₱100/hour`
                : `${courtHours} rental hour${courtHours === 1 ? '' : 's'} · free before 6:00 PM`}
            </Text>
          </View>
          <Text className='text-xl font-bold text-[#173b70]'>₱{courtFee}</Text>
        </View>
      )}

      {/* Court Rules & Safety Acknowledgment */}
      {kind === 'court' && endTime && (
        <View className='mt-4 rounded-2xl border border-[#ffd6a5] bg-[#fff8ed] p-4'>
          <Text className='font-semibold text-[#a36b00]'>Court Rules & Safety Acknowledgment</Text>
          <Text className='mt-2 text-xs text-[#7c5c1a] leading-5'>
            By checking this box, I acknowledge and agree to the following:
          </Text>
          <View className='mt-2 space-y-1'>
            <Text className='text-xs text-[#7c5c1a]'>- Permitted activities: basketball, volleyball, badminton, and other non-contact sports only</Text>
            <Text className='text-xs text-[#7c5c1a]'>- Proper footwear (rubber shoes) required - no slippers, heels, or cleats on the court</Text>
            <Text className='text-xs text-[#7c5c1a]'>- No food, drinks (except water), smoking, or vaping on the court premises</Text>
            <Text className='text-xs text-[#7c5c1a]'>- Report any damage to facilities/equipment immediately to Barangay staff</Text>
            <Text className='text-xs text-[#7c5c1a]'>- Strict end-time compliance: vacate the court by your reserved end time; overtime charges apply</Text>
            <Text className='text-xs text-[#7c5c1a]'>- Maximum capacity: 20 players per booking for safety</Text>
          </View>
          <Pressable
            className='mt-3 flex-row items-center gap-2'
            onPress={() => setRulesAccepted(!rulesAccepted)}
            accessibilityRole='checkbox'
            accessibilityState={{ checked: rulesAccepted }}
          >
            <View
              className={`h-5 w-5 rounded border-2 items-center justify-center ${
                rulesAccepted ? 'bg-[#173b70] border-[#173b70]' : 'border-[#c4b8a8]'
              }`}
            >
              {rulesAccepted && <Text className='text-white text-xs font-bold'>✓</Text>}
            </View>
            <Text className='text-sm text-ink'>
              I have read, understood, and agree to the court rules and safety guidelines
            </Text>
          </Pressable>
        </View>
      )}

      {err ? <Text accessibilityRole='alert' className='mt-3 rounded-xl border border-[#f0d6d6] bg-[#fff5f5] p-3 text-sm text-[#a34040]'>{err}</Text> : null}
      <Pressable
        accessibilityRole='button'
        onPress={confirm}
        disabled={bookingDisabled}
        className={`mt-5 items-center rounded-2xl py-4 ${bookingDisabled ? 'bg-[#b6c4d7]' : 'bg-[#173b70]'}`}
      >
        <Text className='font-bold text-white'>Confirm booking</Text>
      </Pressable>
    </Page>
  );
}