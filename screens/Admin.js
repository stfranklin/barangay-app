import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, Linking } from 'react-native';
import { Btn, Field, Page } from '../components/ui';
import { useAuth } from '../components/auth';
import { clinicBookingError } from '../components/bookingErrors';
import { supabase } from '../lib/supabase';
import { REJECTED, rowToRequest, statusLabel } from '../components/store';
import { capitalizeName, formatResidentName } from '../components/residentName';

const DOC_NEXT = ['Start review', 'Approve', 'Mark ready for claiming', 'Mark completed'];

const EMPTY_FORM = { surname: '', firstName: '', middleName: '', email: '', address: '', contact: '', password: '' };

export default function AdminDashboard() {
  const { profile, createResident } = useAuth();
  const [residents, setResidents] = useState([]);
  const [clinicAppointments, setClinicAppointments] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [appointmentsLoading, setAppointmentsLoading] = useState(true);
  const [appointmentsError, setAppointmentsError] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(null);
  const [docRequests, setDocRequests] = useState([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [docsError, setDocsError] = useState('');
  const [docBusy, setDocBusy] = useState(null);
  const [pending, setPending] = useState([]);
  const [pendLoading, setPendLoading] = useState(true);
  const [pendError, setPendError] = useState('');
  const [pendBusy, setPendBusy] = useState(null);
  const [reasons, setReasons] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));
  const setName = (key) => (value) => setForm((current) => ({ ...current, [key]: capitalizeName(value) }));

  const loadResidents = useCallback(async () => {
    setLoading(true);
    const { data, error: queryError } = await supabase
      .from('profiles')
      .select('id, full_name, email, address, contact, created_at')
      .eq('role', 'resident')
      .order('created_at', { ascending: false });
    setResidents(data || []);
    setError(queryError?.message || '');
    setLoading(false);
  }, []);

  const loadClinicAppointments = useCallback(async () => {
    setAppointmentsLoading(true);
    const { data, error: queryError } = await supabase
      .from('bookings')
      .select('id,user_id,date,time,nurse,service,status')
      .eq('kind', 'clinic')
      .order('date', { ascending: true });
    if (queryError) {
      setAppointmentsError(clinicBookingError(queryError, 'Could not load clinic appointments. Check your connection and try again.'));
      setClinicAppointments([]);
      setAppointmentsLoading(false);
      return;
    }
    const userIds = [...new Set((data || []).map((booking) => booking.user_id))];
    const { data: profiles } = userIds.length
      ? await supabase.from('profiles').select('id,full_name').in('id', userIds)
      : { data: [] };
    const names = new Map((profiles || []).map((resident) => [resident.id, resident.full_name]));
    setClinicAppointments((data || []).map((booking) => ({ ...booking, residentName: names.get(booking.user_id) || 'Resident' })));
    setAppointmentsError('');
    setAppointmentsLoading(false);
  }, []);

  const loadDocRequests = useCallback(async () => {
    setDocsLoading(true);
    const { data, error: queryError } = await supabase.from('requests').select('*').order('created_at', { ascending: false });
    setDocsError(queryError?.message || '');
    setDocRequests((data || []).map(rowToRequest));
    setDocsLoading(false);
  }, []);

  const loadPending = useCallback(async () => {
    setPendLoading(true);
    const { data, error: queryError } = await supabase.from('profiles')
      .select('id, full_name, email, address, contact, id_path, proof_path, id_address_matches, created_at')
      .eq('role', 'resident').eq('status', 'pending').order('created_at', { ascending: true });
    setPendError(queryError?.message || '');
    setPending(data || []);
    setPendLoading(false);
  }, []);

  useEffect(() => { loadResidents(); loadClinicAppointments(); loadDocRequests(); loadPending(); }, [loadResidents, loadClinicAppointments, loadDocRequests, loadPending]);

  const viewId = async (p) => {
    const { data, error: urlError } = await supabase.storage.from('ids').createSignedUrl(p.id_path, 120);
    if (urlError) setPendError(urlError.message); else Linking.openURL(data.signedUrl);
  };

  const viewProof = async (p) => {
    const { data, error: urlError } = await supabase.storage.from('ids').createSignedUrl(p.proof_path, 120);
    if (urlError) setPendError(urlError.message); else Linking.openURL(data.signedUrl);
  };

  const reviewAccount = async (p, status) => {
    if (status === 'rejected' && !(reasons[p.id] || '').trim()) { setPendError('Type a reason before rejecting.'); return; }
    setPendBusy(p.id);
    setPendError('');
    const { error: reviewError } = await supabase.rpc('review_account', { p_id: p.id, p_status: status, p_reason: reasons[p.id] || null });
    if (reviewError) setPendError(reviewError.message); else await loadPending();
    setPendBusy(null);
  };

  const setDocStatus = async (req, status) => {
    setDocBusy(req.id);
    setDocsError('');
    const { error: updateError } = await supabase.from('requests').update({ status }).eq('id', req.id);
    if (updateError) setDocsError(updateError.message); else await loadDocRequests();
    setDocBusy(null);
  };

  const updateAppointmentStatus = async (appointment, status) => {
    setStatusBusy(appointment.id);
    setAppointmentsError('');
    const { error: updateError } = await supabase.from('bookings')
      .update({ status })
      .eq('id', appointment.id)
      .eq('kind', 'clinic');
    if (updateError) setAppointmentsError(clinicBookingError(updateError, 'Could not update the appointment. Please try again.'));
    else await loadClinicAppointments();
    setStatusBusy(null);
  };

  const submit = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    const result = await createResident({ ...form, full_name: formatResidentName(form), email: form.email.trim() });
    if (result.error) setError(result.error);
    else {
      setForm(EMPTY_FORM);
      setMessage('Resident account created. Share the initial password privately and ask the resident to change it after signing in.');
      await loadResidents();
    }
    setBusy(false);
  };

  if (profile?.role !== 'admin') {
    return <Page title='Access restricted'><Text className='text-muted'>This page is available to administrators only.</Text></Page>;
  }

  return (
    <Page title='Admin dashboard'>
      <Text className='-mt-3 mb-5 text-muted'>Manage resident access and review service activity.</Text>
      <View className='mb-6 rounded-2xl border border-line bg-card p-5'>
        <Text className='text-xs font-semibold tracking-widest text-muted'>RESIDENT ACCOUNTS</Text>
        <Text className='mt-1 text-3xl font-bold text-ink'>{loading ? '...' : residents.length}</Text>
        <Text className='mt-1 text-sm text-muted'>Accounts managed by the barangay</Text>
      </View>

      <View className='mb-6 rounded-2xl border border-line bg-card p-5'>
        <Text className='text-lg font-bold text-ink'>Create resident account</Text>
        <Text className='mb-4 mt-1 text-sm text-muted'>Add the resident details and set an initial password.</Text>
        <View className='flex-row gap-2'>
          <Field containerClassName='min-w-0 flex-1' labelClassName='h-8 text-xs' labelNumberOfLines={2} label='Surname' value={form.surname} onChangeText={setName('surname')} placeholder='Dela Cruz' />
          <Field containerClassName='min-w-0 flex-1' labelClassName='h-8 text-xs' labelNumberOfLines={2} label='First name' value={form.firstName} onChangeText={setName('firstName')} placeholder='Juan' />
          <Field containerClassName='min-w-0 flex-1' labelClassName='h-8 text-xs' labelNumberOfLines={2} label='Middle name (Optional)' value={form.middleName} onChangeText={setName('middleName')} placeholder='e.g. Santos' />
        </View>
        <Text className='-mt-1 mb-3 text-xs text-muted'>Example: Dela Cruz, Juan.</Text>
        <Field label='Email address' value={form.email} onChangeText={set('email')} placeholder='resident@example.com' keyboardType='email-address' />
        <Field label='Address' value={form.address} onChangeText={set('address')} placeholder='Purok, Barangay' />
        <Field label='Contact number' value={form.contact} onChangeText={set('contact')} placeholder='09XXXXXXXXX' keyboardType='phone-pad' />
        <Field label='Initial password (at least 8 characters)' value={form.password} onChangeText={set('password')} secure />
        {error ? <Text className='mt-2 text-crimson'>{error}</Text> : null}
        {message ? <Text className='mt-2 text-green-500'>{message}</Text> : null}
        <Btn label={busy ? 'Creating account...' : 'Create resident account'} onPress={submit} disabled={busy || !form.surname.trim() || !form.firstName.trim() || !form.email.trim() || !form.address.trim() || !form.contact.trim() || form.password.length < 8} />
      </View>

      <View className='mb-2 flex-row items-center justify-between'>
        <Text className='text-lg font-bold text-ink'>Resident accounts</Text>
        <Pressable onPress={loadResidents} accessibilityRole='button'>
          <Text className='text-sm font-semibold text-crimson'>Refresh</Text>
        </Pressable>
      </View>
      {loading ? <Text className='py-4 text-muted'>Loading residents...</Text> : null}
      {!loading && residents.length === 0 ? <Text className='py-4 text-muted'>No resident accounts yet.</Text> : null}
      {residents.map((resident) => (
        <View key={resident.id} className='mb-2 rounded-xl border border-line bg-card p-4'>
          <Text className='font-semibold text-ink'>{resident.full_name || 'Resident'}</Text>
          {resident.email ? <Text className='mt-1 text-sm text-muted'>{resident.email}</Text> : null}
          <Text className='mt-1 text-sm text-muted'>{resident.address || 'No address on file'}</Text>
          {resident.contact ? <Text className='text-sm text-muted'>{resident.contact}</Text> : null}
        </View>
      ))}

      <View className='mb-2 mt-8 flex-row items-center justify-between'>
        <Text className='text-lg font-bold text-ink'>Account approvals ({pending.length})</Text>
        <Pressable onPress={loadPending} accessibilityRole='button'>
          <Text className='text-sm font-semibold text-crimson'>Refresh</Text>
        </Pressable>
      </View>
      {pendLoading ? <Text className='py-3 text-muted'>Loading accounts...</Text> : null}
      {pendError ? <Text className='py-3 text-crimson'>{pendError}</Text> : null}
      {!pendLoading && !pendError && pending.length === 0 ? <Text className='py-3 text-muted'>No accounts are waiting for approval.</Text> : null}
      {pending.map((p) => (
        <View key={p.id} className='mb-3 rounded-2xl border border-line bg-card p-4'>
          <Text className='font-semibold text-ink'>{p.full_name}</Text>
          <Text className='mt-1 text-sm text-muted'>{p.email} | {p.contact}</Text>
          <Text className='text-sm text-muted'>{p.address}</Text>
          <Text className='mt-1 text-sm text-muted'>Current address shown on ID: {p.id_address_matches === null ? 'Not recorded' : p.id_address_matches ? 'Yes' : 'No'}</Text>
          {p.id_path ? (
            <Btn outline label='View ID' onPress={() => viewId(p)} />
          ) : (
            <Text className='mt-2 text-sm text-royal'>Has not uploaded an ID yet.</Text>
          )}
          {p.proof_path ? <Btn outline label='View proof of address' onPress={() => viewProof(p)} /> : null}
          <Field label='Reason (required to reject)' value={reasons[p.id] || ''} onChangeText={(v) => setReasons((r) => ({ ...r, [p.id]: v }))} />
          <View className='flex-row gap-2'>
            <View className='flex-1'><Btn label={pendBusy === p.id ? 'Saving...' : 'Approve'} disabled={!p.id_path || pendBusy !== null} onPress={() => reviewAccount(p, 'approved')} /></View>
            <View className='flex-1'><Btn outline label='Reject' disabled={pendBusy !== null} onPress={() => reviewAccount(p, 'rejected')} /></View>
          </View>
        </View>
      ))}

      <View className='mb-2 mt-8 flex-row items-center justify-between'>
        <Text className='text-lg font-bold text-ink'>Document requests</Text>
        <Pressable onPress={loadDocRequests} accessibilityRole='button'>
          <Text className='text-sm font-semibold text-crimson'>Refresh</Text>
        </Pressable>
      </View>
      {docsLoading ? <Text className='py-3 text-muted'>Loading document requests...</Text> : null}
      {docsError ? <Text className='py-3 text-crimson'>{docsError}</Text> : null}
      {!docsLoading && !docsError && docRequests.length === 0 ? <Text className='py-3 text-muted'>No document requests.</Text> : null}
      {docRequests.map((r) => (
        <View key={r.id} className='mb-3 rounded-2xl border border-line bg-card p-4'>
          <Text className='font-semibold text-ink'>{r.doc} | {r.ref}</Text>
          <Text className='mt-1 text-sm text-muted'>{r.name} | {r.contact}</Text>
          <Text className='text-sm text-muted'>{r.address}</Text>
          <Text className='text-sm text-muted'>Purpose: {r.purpose} | {r.date}</Text>
          <Text className={`mt-2 font-semibold ${r.status === REJECTED ? 'text-crimson' : r.status >= 3 ? 'text-green-500' : 'text-royal'}`}>{statusLabel(r.status)}</Text>
          {r.status < 4 && (
            <View className='flex-row gap-2'>
              <View className='flex-1'><Btn label={docBusy === r.id ? 'Updating...' : DOC_NEXT[r.status]} disabled={docBusy !== null} onPress={() => setDocStatus(r, r.status + 1)} /></View>
              {r.status <= 2 && <View className='flex-1'><Btn outline label='Reject' disabled={docBusy !== null} onPress={() => setDocStatus(r, REJECTED)} /></View>}
            </View>
          )}
        </View>
      ))}

      <View className='mb-2 mt-8 flex-row items-center justify-between'>
        <Text className='text-lg font-bold text-ink'>Clinic appointment requests</Text>
        <Pressable onPress={loadClinicAppointments} accessibilityRole='button'>
          <Text className='text-sm font-semibold text-crimson'>Refresh</Text>
        </Pressable>
      </View>
      {appointmentsLoading ? <Text className='py-3 text-muted'>Loading clinic appointments...</Text> : null}
      {appointmentsError ? <Text className='py-3 text-crimson'>{appointmentsError}</Text> : null}
      {!appointmentsLoading && !appointmentsError && clinicAppointments.length === 0 ? <Text className='py-3 text-muted'>No clinic appointment requests.</Text> : null}
      {clinicAppointments.map((appointment) => (
        <View key={appointment.id} className='mb-3 rounded-2xl border border-line bg-card p-4'>
          <Text className='font-semibold text-ink'>{appointment.service}</Text>
          <Text className='mt-1 text-sm text-muted'>{appointment.residentName}</Text>
          <Text className='text-sm text-muted'>{appointment.date} | {appointment.time}</Text>
          <Text className='text-sm text-muted'>{appointment.nurse}</Text>
          <Text className={`mt-2 font-semibold ${appointment.status === 'Confirmed' || appointment.status === 'Completed' ? 'text-green-500' : appointment.status === 'Declined' ? 'text-crimson' : 'text-royal'}`}>{appointment.status || 'Pending'}</Text>
          {appointment.status === 'Pending' && <View className='flex-row gap-2'>
            <View className='flex-1'><Btn label={statusBusy === appointment.id ? 'Updating...' : 'Confirm'} disabled={statusBusy !== null} onPress={() => updateAppointmentStatus(appointment, 'Confirmed')} /></View>
            <View className='flex-1'><Btn outline label='Decline' disabled={statusBusy !== null} onPress={() => updateAppointmentStatus(appointment, 'Declined')} /></View>
          </View>}
          {appointment.status === 'Confirmed' && <Btn outline label={statusBusy === appointment.id ? 'Updating...' : 'Mark completed'} disabled={statusBusy !== null} onPress={() => updateAppointmentStatus(appointment, 'Completed')} />}
        </View>
      ))}
    </Page>
  );
}
