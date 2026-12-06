import { useEffect, useState } from 'react';
import { View, Text, Pressable, Alert } from 'react-native';
import { Btn, Field, Page } from '../components/ui';
import { useAuth } from '../components/auth';
import { useApp, STATUSES, REJECTED, statusLabel } from '../components/store';
import { clinicBookingError } from '../components/bookingErrors';
import { supabase } from '../lib/supabase';
import { COURT_ELECTRICITY_RATE } from '../components/constants';
import { getPhilippineNow, dateToKey, keyToDate } from '../components/timeUtils';

const Empty = ({ text }) => <Text className='mt-8 text-center text-muted'>{text}</Text>;

export function MyRequests({ onBack }) {
  const { requests, loadRequests } = useApp();
  const [err, setErr] = useState('');
  const refresh = async () => setErr((await loadRequests()) || '');
  return (
    <Page title='My Requests' onBack={onBack}>
      <Pressable onPress={refresh}><Text className='mb-3 text-sm font-semibold text-crimson'>Refresh</Text></Pressable>
      {err ? <Text className='mb-3 text-crimson'>{err}</Text> : null}
      {requests.length === 0 && <Empty text='No document requests yet.' />}
      {requests.map((r) => {
        const rejected = r.status === REJECTED;
        return (
          <View key={r.id} className='mb-3 rounded-2xl border-l-4 border-crimson bg-card p-4'>
            <Text className='font-bold text-ink'>{r.doc}</Text>
            <Text className='text-sm text-muted'>{r.ref} | {r.date}</Text>
            <Text className={`mt-2 font-semibold ${rejected ? 'text-crimson' : r.status >= 3 ? 'text-green-500' : 'text-royal'}`}>{statusLabel(r.status)}</Text>
            {!rejected && (
              <View className='mt-2 flex-row gap-1'>
                {STATUSES.map((st, i) => (
                  <View key={st} className={`h-1 flex-1 rounded-full ${i <= r.status ? 'bg-crimson' : 'bg-line'}`} />
                ))}
              </View>
            )}
            {r.status === 3 && <Text className='mt-2 text-sm text-muted'>Ready for claiming at the Barangay Hall. Bring a valid ID and your reference number.</Text>}
          </View>
        );
      })}
    </Page>
  );
}

export function MyAppointments({ onBack, onSelect, onNavigate }) {
  const { bookings: localBookings, cancelBooking, rescheduleBooking } = useApp();
  const { session } = useAuth();
  const [clinicBookings, setClinicBookings] = useState([]);
  const [courtBookings, setCourtBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reschedulingId, setReschedulingId] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleStartTime, setRescheduleStartTime] = useState('');
  const [rescheduleEndTime, setRescheduleEndTime] = useState('');

  useEffect(() => {
    if (!session?.user?.id) {
      setClinicBookings([]);
      setCourtBookings([]);
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError('');

    // Load clinic bookings
    supabase.from('bookings')
      .select('id,date,time,nurse,service,start_time,end_time,status,ref,declined_reason')
      .eq('kind', 'clinic')
      .eq('user_id', session.user.id)
      .order('date', { ascending: false })
      .then(({ data, error: queryError }) => {
        if (!active) return;
        // Map Supabase snake_case to camelCase expected by rendering
        const mapped = (data || []).map((b) => ({
          ...b,
          ref: b.ref,
          declined_reason: b.declined_reason,
        }));
        setClinicBookings(mapped);
      })
      .catch((queryError) => {
        if (!active) return;
      });

    // Load court bookings
    supabase.from('bookings')
      .select('id,date,time,start_time,end_time,status,title,service,ref,declined_reason')
      .eq('kind', 'court')
      .eq('user_id', session.user.id)
      .order('date', { ascending: false })
      .then(({ data, error: queryError }) => {
        if (!active) return;
        // Map Supabase snake_case to camelCase expected by rendering
        const mapped = (data || []).map((b) => {
          const start = b.start_time?.slice(0, 5) || b.time;
          const end = b.end_time?.slice(0, 5);
          const startMin = start ? (() => {
            const [h, m] = start.split(':').map(Number);
            return h * 60 + m;
          })() : 0;
          const endMin = end ? (() => {
            const [h, m] = end.split(':').map(Number);
            return h * 60 + m;
          })() : 0;
          const hours = startMin && endMin ? (endMin - startMin) / 60 : 0;
          // Electricity fee: ₱100/hour after 6 PM (18:00 = 1080 min)
          const billableMin = startMin && endMin ? Math.max(0, endMin - Math.max(startMin, 18 * 60)) : 0;
          const fee = Math.round(billableMin / 60) * COURT_ELECTRICITY_RATE;
          return { ...b, startTime: start, endTime: end, hours, fee, ref: b.ref, declined_reason: b.declined_reason };
        });
        setCourtBookings(mapped);
        setError(queryError ? clinicBookingError(queryError, 'Could not load your appointments. Check your connection and try again.') : '');
        setLoading(false);
      })
      .catch((queryError) => {
        if (!active) return;
        setError(queryError?.message || 'Could not load your appointments.');
        setLoading(false);
      });

    return () => { active = false; };
  }, [session?.user?.id]);

  // Check if a booking can be cancelled/rescheduled (at least 2 hours before start time, and status is Pending/Confirmed)
  const canModifyBooking = (booking) => {
    if (booking.kind !== 'court') return false;
    if (booking.status !== 'Pending' && booking.status !== 'Confirmed') return false;
    const philippineNow = getPhilippineNow();
    const bookingDateTime = new Date(`${booking.date}T${booking.startTime}`);
    const diffMinutes = (bookingDateTime.getTime() - philippineNow.getTime()) / 60000;
    return diffMinutes >= 120;
  };

  const handleCancel = async (booking) => {
    Alert.alert(
      'Cancel Booking',
      `Are you sure you want to cancel your court booking for ${booking.date} at ${booking.startTime}?`,
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            const result = await cancelBooking(booking.id);
            if (result.error) {
              Alert.alert('Error', result.error);
            } else {
              // Reload bookings
              setLoading(true);
              // Trigger a reload by updating state
              setCourtBookings((prev) => prev.filter((b) => b.id !== booking.id));
            }
          },
        },
      ]
    );
  };

  const handleReschedulePress = (booking) => {
    setReschedulingId(booking.id);
    setRescheduleDate(booking.date);
    setRescheduleStartTime(booking.startTime);
    setRescheduleEndTime(booking.endTime);
  };

  const handleRescheduleConfirm = async () => {
    if (!reschedulingId) return;
    const booking = courtBookings.find((b) => b.id === reschedulingId);
    if (!booking) return;

    const result = await rescheduleBooking(reschedulingId, rescheduleDate, rescheduleStartTime, rescheduleEndTime);
    if (result.error) {
      Alert.alert('Error', result.error);
    } else {
      setReschedulingId(null);
      setRescheduleDate('');
      setRescheduleStartTime('');
      setRescheduleEndTime('');
      // Reload bookings
      setLoading(true);
      // Trigger a reload by updating state - the store will have updated
      setCourtBookings((prev) =>
        prev.map((b) =>
          b.id === reschedulingId ? { ...b, date: rescheduleDate, startTime: rescheduleStartTime, endTime: rescheduleEndTime } : b
        )
      );
    }
  };

  const bookings = [...localBookings.filter((booking) => booking.kind !== 'clinic' && booking.kind !== 'court'), ...clinicBookings, ...courtBookings];
  return (
    <Page title='My Appointments' onBack={onBack}>
      {loading ? <Empty text='Loading appointments...' /> : null}
      {error ? <Text className='mt-4 text-crimson'>{error}</Text> : null}
      {!loading && !error && bookings.length === 0 && <Empty text='No bookings yet.' />}
      {bookings.map((b) => (
        <Pressable
          key={b.id}
          onPress={() => onSelect?.(b)}
          className={`mb-3 rounded-2xl border-l-4 bg-card p-4 ${b.kind === 'court' ? 'border-royal' : 'border-crimson'}`}
        >
          <Text className='font-bold text-ink'>{b.service || b.title || 'Clinic appointment'}</Text>
          {b.ref && <Text className='mt-1 text-sm font-mono text-[#173b70]'>Ref: {b.ref}</Text>}
          <Text className='text-muted'>{b.date} | {b.kind === 'court' ? `${b.startTime} - ${b.endTime}` : `at ${b.time}`}</Text>
          {b.kind === 'court' && <Text className='text-muted'>{b.hours} hour{b.hours === 1 ? '' : 's'} | Electricity fee ₱{b.fee}</Text>}
          {b.nurse && <Text className='text-muted'>{b.nurse}</Text>}
          <Text className={`mt-1 font-semibold ${b.status === 'Confirmed' || b.status === 'Completed' ? 'text-green-500' : b.status === 'Declined' ? 'text-crimson' : 'text-royal'}`}>
            {b.status || 'Pending'}
          </Text>
          {b.declined_reason && <Text className='mt-1 text-sm text-crimson'>Declined: {b.declined_reason}</Text>}

          {/* Cancel/Reschedule actions for court bookings */}
          {b.kind === 'court' && canModifyBooking(b) && (
            <View className='mt-3 flex-row gap-2'>
              <Btn
                outline
                label='Cancel'
                onPress={() => handleCancel(b)}
                style={{ flex: 1 }}
              />
              <Btn
                label='Reschedule'
                onPress={() => handleReschedulePress(b)}
                style={{ flex: 1 }}
              />
            </View>
          )}

          <Text className='mt-2 text-xs font-semibold text-muted'>View details</Text>
        </Pressable>
      ))}

      {/* Reschedule Modal */}
      {reschedulingId && (
        <View className='fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50'>
          <View className='w-full max-w-md rounded-2xl bg-white p-6'>
            <Text className='text-xl font-bold text-ink'>Reschedule Court Booking</Text>
            <Text className='mt-2 text-sm text-muted'>Select new date and time</Text>

            <View className='mt-4 space-y-3'>
              <Field label='Date' value={rescheduleDate} onChangeText={setRescheduleDate} editable={false} />
              <View className='flex-row gap-2'>
                <Field
                  label='Start Time'
                  value={rescheduleStartTime}
                  onChangeText={setRescheduleStartTime}
                  editable={false}
                  style={{ flex: 1 }}
                />
                <Field
                  label='End Time'
                  value={rescheduleEndTime}
                  onChangeText={setRescheduleEndTime}
                  editable={false}
                  style={{ flex: 1 }}
                />
              </View>
            </View>

            <View className='mt-5 flex-row gap-2'>
              <Btn outline label='Cancel' onPress={() => setReschedulingId(null)} style={{ flex: 1 }} />
              <Btn label='Confirm' onPress={handleRescheduleConfirm} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      )}
    </Page>
  );
}

export function Notifications() {
  const { notes, markNotificationsRead } = useApp();
  useEffect(() => { markNotificationsRead(); }, [markNotificationsRead]);
  return (
    <Page title='Notifications'>
      {notes.length === 0 && <Empty text='No notifications yet.' />}
      {notes.map((n) => (
        <View key={n.id} className='mb-2 rounded-xl bg-card p-4'>
          <Text className='text-ink'>{n.text}</Text>
        </View>
      ))}
    </Page>
  );
}

export function Profile({ go }) {
  const { profile, session, updateProfile, updatePassword, signOut } = useAuth();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({});
  const [err, setErr] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const start = () => {
    setF({ full_name: profile?.full_name || '', address: profile?.address || '', contact: profile?.contact || '' });
    setErr('');
    setEdit(true);
  };
  const save = async () => {
    const e = await updateProfile(f);
    if (e) setErr(e); else setEdit(false);
  };
  const savePassword = async () => {
    setErr('');
    setPasswordMessage('');
    if (password.length < 8) return setErr('Password must be at least 8 characters.');
    if (password !== confirmPassword) return setErr('Passwords do not match.');
    const e = await updatePassword(password);
    if (e) setErr(e);
    else {
      setPassword('');
      setConfirmPassword('');
      setPasswordMessage('Password updated.');
    }
  };

  return (
    <Page title='Profile'>
      {edit ? (
        <>
          <Field label='Full name' value={f.full_name} onChangeText={set('full_name')} />
          <Field label='Address' value={f.address} onChangeText={set('address')} />
          <Field label='Contact number' value={f.contact} onChangeText={set('contact')} keyboardType='phone-pad' />
          {err ? <Text className='text-crimson'>{err}</Text> : null}
          <Btn label='Save changes' onPress={save} />
          <Btn outline label='Cancel' onPress={() => setEdit(false)} />
        </>
      ) : (
        <>
          <View className='mb-4 rounded-2xl bg-card p-4'>
            <Text className='text-lg font-bold text-ink'>{profile?.full_name || 'Resident'}</Text>
            <Text className='text-muted'>{profile?.role === 'admin' ? 'Admin' : 'Resident'}</Text>
            <Text className='mt-2 text-muted'>{session?.user?.email}</Text>
            <Text className='text-muted'>{profile?.address}</Text>
            <Text className='text-muted'>{profile?.contact}</Text>
          </View>
          <View className='mb-4 rounded-2xl border border-line bg-card p-4'>
            <Text className='mb-3 font-semibold text-ink'>Change password</Text>
            <Field label='New password' value={password} onChangeText={setPassword} secure />
            <Field label='Confirm new password' value={confirmPassword} onChangeText={setConfirmPassword} secure />
            {err ? <Text className='text-crimson'>{err}</Text> : null}
            {passwordMessage ? <Text className='text-green-500'>{passwordMessage}</Text> : null}
            <Btn label='Update password' onPress={savePassword} disabled={!password || !confirmPassword} />
          </View>
          {[['requests', 'My Requests'], ['appointments', 'My Appointments']].map(([id, label]) => (
            <Pressable key={id} onPress={() => go(id)} className='mb-2 flex-row justify-between rounded-xl bg-card p-4'>
              <Text className='text-ink'>{label}</Text>
              <Text className='text-xs font-semibold text-muted'>Open</Text>
            </Pressable>
          ))}
          <Btn outline label='Edit profile' onPress={start} />
          <Btn label='Log out' onPress={signOut} />
        </>
      )}
    </Page>
  );
}
