import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable } from 'react-native';

/**
 * Month grid calendar (Su-Sa), styled like a date picker.
 * Props:
 * - selectedDate: Date or null
 * - onSelect(date): called when an enabled day is pressed
 * - onMonthChange(firstDayOfMonth): called once on mount and when the visible month changes
 * - minDate: earliest selectable Date (defaults to today)
 * - getStatus(date): 'available' | 'fully-booked' | 'closed' | null  (null = no marker)
 * - legendCount: number of open days to show in the legend. Leave out (or null) to hide the legend.
 * - availableLabel: legend text for available days (default 'Nurse Available', used by the clinic)
 */
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const sameDay = (a, b) => !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

function LegendItem({ dot, text }) {
  return (
    <View className='mr-4 flex-row items-center'>
      <View className={`mr-1.5 h-2 w-2 rounded-full ${dot}`} />
      <Text className='text-xs text-ink'>{text}</Text>
    </View>
  );
}

export default function MonthCalendar({ selectedDate, onSelect, onMonthChange, minDate, getStatus, legendCount, availableLabel = 'Nurse Available' }) {
  const today = useMemo(() => startOfDay(new Date()), []);
  const earliest = minDate ? startOfDay(minDate) : today;
  const [view, setView] = useState(() => {
    const start = selectedDate || today;
    return new Date(start.getFullYear(), start.getMonth(), 1);
  });

  // Tell the parent which month is showing. The callback is kept in a ref, so a new function
  // on every parent render does not retrigger this (no render loops).
  const monthChangeRef = useRef(onMonthChange);
  useEffect(() => {
    monthChangeRef.current = onMonthChange;
  }, [onMonthChange]);
  useEffect(() => {
    monthChangeRef.current?.(new Date(view.getFullYear(), view.getMonth(), 1));
  }, [view]);

  const year = view.getFullYear();
  const month = view.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const weeks = useMemo(() => {
    const rows = [];
    for (let w = 0; w < 6; w += 1) {
      rows.push(Array.from({ length: 7 }, (_, i) => new Date(year, month, 1 - firstWeekday + w * 7 + i)));
    }
    return rows;
  }, [year, month, firstWeekday]);

  const earliestMonth = new Date(earliest.getFullYear(), earliest.getMonth(), 1);
  const canGoBack = view > earliestMonth;
  const label = view.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const move = (step) => setView((v) => new Date(v.getFullYear(), v.getMonth() + step, 1));

  const dayInfo = (date) => {
    const inMonth = date.getMonth() === month;
    const status = inMonth ? getStatus?.(date) : null;
    const past = date < earliest;
    const closed = status === 'closed';
    const full = status === 'fully-booked';
    return { inMonth, status, past, closed, full, disabled: !inMonth || past || closed || full };
  };

  const goToday = () => {
    setView(new Date(today.getFullYear(), today.getMonth(), 1));
    const status = getStatus?.(today);
    if (today >= earliest && status !== 'closed' && status !== 'fully-booked') onSelect?.(today);
  };

  return (
    <View className='mb-4 rounded-2xl border border-line bg-card p-4'>
      <View className='mb-3 flex-row items-center justify-between'>
        <Text className='text-base font-bold text-ink'>{label}</Text>
        <View className='flex-row items-center'>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel='Previous month'
            accessibilityState={{ disabled: !canGoBack }}
            disabled={!canGoBack}
            onPress={() => move(-1)}
            className='h-9 w-9 items-center justify-center rounded-lg active:bg-canvas'
          >
            <Text className={`text-xl ${canGoBack ? 'text-ink' : 'text-line'}`}>↑</Text>
          </Pressable>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel='Next month'
            onPress={() => move(1)}
            className='h-9 w-9 items-center justify-center rounded-lg active:bg-canvas'
          >
            <Text className='text-xl text-ink'>↓</Text>
          </Pressable>
        </View>
      </View>

      <View className='mb-1 flex-row'>
        {WEEKDAYS.map((w) => (
          <View key={w} className='flex-1 items-center py-1'>
            <Text className='text-xs font-semibold text-muted'>{w}</Text>
          </View>
        ))}
      </View>

      {weeks.map((row, r) => (
        <View key={r} className='flex-row'>
          {row.map((date) => {
            const { inMonth, status, closed, full, disabled } = dayInfo(date);
            const selected = inMonth && sameDay(date, selectedDate);
            const isToday = sameDay(date, today);
            const dot = status === 'available' ? 'bg-available' : full ? 'bg-unavailable' : 'bg-transparent';
            const suffix = full ? ', fully booked' : closed ? ', closed' : '';
            return (
              <Pressable
                key={date.toDateString()}
                accessibilityRole='button'
                accessibilityState={{ selected, disabled }}
                accessibilityLabel={date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) + suffix}
                disabled={disabled}
                onPress={() => onSelect?.(date)}
                className='flex-1 items-center py-0.5'
              >
                <View className={`h-10 w-10 items-center justify-center rounded-lg ${selected ? 'bg-crimson' : isToday && inMonth ? 'border border-crimson' : ''}`}>
                  <Text
                    className={`text-base ${
                      selected ? 'font-bold text-white'
                      : !inMonth ? 'text-unavailable opacity-50'
                      : disabled ? 'text-unavailable'
                      : 'text-ink'
                    } ${full ? 'line-through' : ''}`}
                  >
                    {date.getDate()}
                  </Text>
                </View>
                <View className={`mt-0.5 h-1.5 w-1.5 rounded-full ${dot}`} />
              </Pressable>
            );
          })}
        </View>
      ))}

      <View className='mt-2 flex-row justify-end'>
        <Pressable accessibilityRole='button' accessibilityLabel='Go to today' onPress={goToday} className='px-1 py-1'>
          <Text className='text-sm font-semibold text-crimson'>Today</Text>
        </Pressable>
      </View>

      {typeof legendCount === 'number' && (
        <View className='mt-3 rounded-xl border border-line bg-canvas p-3'>
          <View className='flex-row flex-wrap items-center'>
            <LegendItem dot='bg-available' text={availableLabel} />
            <LegendItem dot='bg-unavailable' text='Fully booked' />
            <LegendItem dot='bg-line' text='Closed' />
          </View>
          <Text className='mt-2 text-xs text-muted'>{legendCount} open {legendCount === 1 ? 'day' : 'days'} this month</Text>
        </View>
      )}
    </View>
  );
}
