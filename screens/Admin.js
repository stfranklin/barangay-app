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
  const [clinicDeclineReasons, setClinicDeclineReasons] = useState({});
  const [courtDeclineReasons, setCourtDeclineReasons] = useState({});
  const [clinicPaymentStatus, setClinicPaymentStatus] = useState({});
  const [clinicOrNumber, setClinicOrNumber] = useState({});
  const [courtPaymentStatus, setCourtPaymentStatus] = useState({});
  const [courtOrNumber, setCourtOrNumber] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [residentError, setResidentError] = useState('');
  const [residentBusy, setResidentBusy] = useState(null);
  const [courtBookings, setCourtBookings] = useState([]);
  const [courtLoading, setCourtLoading] = useState(true);
  const [courtError, setCourtError] = useState('');
  const [courtBusy, setCourtBusy] = useState(null);
  const [scheduleBlocks, setScheduleBlocks] = useState([]);
  const [blocksLoading, setBlocksLoading] = useState(true);
  const [blocksError, setBlocksError] = useState('');
  const [blockBusy, setBlockBusy] = useState(false);
  const [blockForm, setBlockForm] = useState({ kind: 'clinic', date: '', nurse: 'All nurses', reason: '' });
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));
  const setName = (key) => (value) => setForm((current) => ({ ...current, [key]: capitalizeName(value) }));

  const loadResidents = useCallback(async () => {
    setLoading(true);
    const { data, error: queryError } = await supabase
      .from('profiles')
      .select('id, full_name, email, address, contact, active, created_at')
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
      .select('id,user_id,date,time,nurse,service,status,ref,declined_reason,approved_by,approved_at,modified_by,modified_at,payment_status,or_number,received_by,received_at')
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

  const loadCourtBookings = useCallback(async () => {
    setCourtLoading(true);
    const { data, error: queryError } = await supabase
      .from('bookings')
      .select('id,user_id,date,time,start_time,end_time,hours,fee,status,ref,declined_reason,approved_by,approved_at,modified_by,modified_at,payment_status,or_number,received_by,received_at')
      .eq('kind', 'court')
      .order('date', { ascending: true });
    if (queryError) {
      setCourtError(queryError.message);
      setCourtBookings([]);
      setCourtLoading(false);
      return;
    }
    const userIds = [...new Set((data || []).map((booking) => booking.user_id))];
    const { data: profiles } = userIds.length
      ? await supabase.from('profiles').select('id,full_name').in('id', userIds)
      : { data: [] };
    const names = new Map((profiles || []).map((resident) => [resident.id, resident.full_name]));
    setCourtBookings((data || []).map((booking) => ({ ...booking, residentName: names.get(booking.user_id) || 'Resident' })));
    setCourtError('');
    setCourtLoading(false);
  }, []);

  const loadScheduleBlocks = useCallback(async () => {
    setBlocksLoading(true);
    const { data, error: queryError } = await supabase
      .from('schedule_blocks')
      .select('*')
      .order('date', { ascending: true });
    setBlocksError(queryError?.message || '');
    setScheduleBlocks(data || []);
    setBlocksLoading(false);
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

  useEffect(() => { loadResidents(); loadClinicAppointments(); loadDocRequests(); loadPending(); loadCourtBookings(); loadScheduleBlocks(); }, [loadResidents, loadClinicAppointments, loadDocRequests, loadPending, loadCourtBookings, loadScheduleBlocks]);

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

  const toggleResidentActive = async (resident) => {
    if (residentBusy === resident.id) return;
    setResidentBusy(resident.id);
    setResidentError('');
    const { error: updateError } = await supabase.rpc('set_resident_active', { p_id: resident.id, p_active: !resident.active });
    if (updateError) setResidentError(updateError.message); else await loadResidents();
    setResidentBusy(null);
  };

  const updateAppointmentStatus = async (appointment, status, declineReason = null) => {
    setStatusBusy(appointment.id);
    setAppointmentsError('');
    const updateData = { status };
    if (status === 'Declined' && declineReason) {
      updateData.declined_reason = declineReason;
    }
    const { error: updateError } = await supabase.from('bookings')
      .update(updateData)
      .eq('id', appointment.id)
      .eq('kind', 'clinic');
    if (updateError) setAppointmentsError(clinicBookingError(updateError, 'Could not update the appointment. Please try again.'));
    else await loadClinicAppointments();
    setStatusBusy(null);
    setClinicDeclineReasons((r) => { const next = { ...r }; delete next[appointment.id]; return next; });
  };

  const updateCourtStatus = async (booking, status, declineReason = null) => {
    setCourtBusy(booking.id);
    setCourtError('');
    const updateData = { status };
    if (status === 'Declined' && declineReason) {
      updateData.declined_reason = declineReason;
    }
    const { error: updateError } = await supabase.from('bookings')
      .update(updateData)
      .eq('id', booking.id)
      .eq('kind', 'court');
    if (updateError) setCourtError(updateError.message);
    else await loadCourtBookings();
    setCourtBusy(null);
    setCourtDeclineReasons((r) => { const next = { ...r }; delete next[booking.id]; return next; });
  };

  const updateAppointmentPayment = async (appointment, paymentStatus, orNumber) => {
    setStatusBusy(appointment.id);
    setAppointmentsError('');
    const updateData = { payment_status: paymentStatus };
    if (orNumber) updateData.or_number = orNumber;
    const { error: updateError } = await supabase.from('bookings')
      .update(updateData)
      .eq('id', appointment.id)
      .eq('kind', 'clinic');
    if (updateError) setAppointmentsError(clinicBookingError(updateError, 'Could not update payment. Please try again.'));
    else await loadClinicAppointments();
    setStatusBusy(null);
    setClinicPaymentStatus((r) => { const next = { ...r }; delete next[appointment.id]; return next; });
    setClinicOrNumber((r) => { const next = { ...r }; delete next[appointment.id]; return next; });
  };

  const updateCourtPayment = async (booking, paymentStatus, orNumber) => {
    setCourtBusy(booking.id);
    setCourtError('');
    const updateData = { payment_status: paymentStatus };
    if (orNumber) updateData.or_number = orNumber;
    const { error: updateError } = await supabase.from('bookings')
      .update(updateData)
      .eq('id', booking.id)
      .eq('kind', 'court');
    if (updateError) setCourtError(updateError.message);
    else await loadCourtBookings();
    setCourtBusy(null);
    setCourtPaymentStatus((r) => { const next = { ...r }; delete next[booking.id]; return next; });
    setCourtOrNumber((r) => { const next = { ...r }; delete next[booking.id]; return next; });
  };

  const addScheduleBlock = async () => {
    const date = (blockForm.date || '').trim();
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setBlocksError('Please enter a date in YYYY-MM-DD format.');
      return;
    }
    setBlockBusy(true);
    setBlocksError('');
    const payload = {
      kind: blockForm.kind,
      date,
      nurse: blockForm.kind === 'clinic' ? blockForm.nurse : null,
      reason: (blockForm.reason || '').trim() || null,
    };
    const { error: insertError } = await supabase.from('schedule_blocks').insert(payload);
    if (insertError) setBlocksError(insertError.message);
    else {
      setBlockForm({ kind: 'clinic', date: '', nurse: 'All nurses', reason: '' });
      await loadScheduleBlocks();
    }
    setBlockBusy(false);
  };

  const removeScheduleBlock = async (blockId) => {
    setBlockBusy(true);
    setBlocksError('');
    const { error: deleteError } = await supabase.from('schedule_blocks').delete().eq('id', blockId);
    if (deleteError) setBlocksError(deleteError.message);
    else await loadScheduleBlocks();
    setBlockBusy(false);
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
      {residentError ? <Text className='py-3 text-crimson'>{residentError}</Text> : null}
      {!loading && residents.length === 0 ? <Text className='py-4 text-muted'>No resident accounts yet.</Text> : null}
      {residents.map((resident) => (
        <View key={resident.id} className='mb-2 rounded-xl border border-line bg-card p-4'>
          <View className='flex-row items-center justify-between'>
            <Text className='font-semibold text-ink'>{resident.full_name || 'Resident'}</Text>
            <Pressable
              accessibilityRole='button'
              disabled={residentBusy === resident.id}
              onPress={() => toggleResidentActive(resident)}
            >
              <Text className={`text-sm font-semibold ${resident.active ? 'text-crimson' : 'text-green-500'}`}>
                {residentBusy === resident.id ? 'Saving...' : (resident.active ? 'Deactivate' : 'Reactivate')}
              </Text>
            </Pressable>
          </View>
          <Text className='mt-1 text-sm text-muted'>{resident.email ? resident.email : 'No email on file'}</Text>
          <Text className='mt-1 text-sm text-muted'>{resident.address || 'No address on file'}</Text>
          <Text className='mt-1 text-sm text-muted'>{resident.contact || 'No contact on file'}</Text>
          {resident.active ? <Text className='mt-1 text-xs text-muted'>Active</Text> : null}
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
          {appointment.ref && <Text className='mt-1 text-sm font-mono text-[#173b70]'>Ref: {appointment.ref}</Text>}
          <Text className='mt-1 text-sm text-muted'>{appointment.residentName}</Text>
          <Text className='text-sm text-muted'>{appointment.date} | {appointment.time}</Text>
          <Text className='text-sm text-muted'>{appointment.nurse}</Text>
          <Text className={`mt-2 font-semibold ${appointment.status === 'Confirmed' || appointment.status === 'Completed' ? 'text-green-500' : appointment.status === 'Declined' ? 'text-crimson' : 'text-royal'}`}>{appointment.status || 'Pending'}</Text>
          {appointment.declined_reason && <Text className='mt-1 text-sm text-crimson'>Declined: {appointment.declined_reason}</Text>}
          {appointment.status === 'Pending' && (
            <View className='mt-2'>
              <Field
                label='Decline reason (required)'
                value={clinicDeclineReasons[appointment.id] || ''}
                onChangeText={(v) => setClinicDeclineReasons((r) => ({ ...r, [appointment.id]: v }))}
              />
              <View className='flex-row gap-2'>
                <View className='flex-1'><Btn label={statusBusy === appointment.id ? 'Updating...' : 'Confirm'} disabled={statusBusy !== null} onPress={() => updateAppointmentStatus(appointment, 'Confirmed')} /></View>
                <View className='flex-1'><Btn outline label='Decline' disabled={statusBusy !== null} onPress={() => updateAppointmentStatus(appointment, 'Declined', clinicDeclineReasons[appointment.id])} /></View>
              </View>
            </View>
          )}
          {appointment.status === 'Confirmed' && (
            <View className='mt-2'>
              <Btn outline label={statusBusy === appointment.id ? 'Updating...' : 'Mark completed'} disabled={statusBusy !== null} onPress={() => updateAppointmentStatus(appointment, 'Completed')} />
              <View className='mt-2'>
                <Field label='Payment status' value={clinicPaymentStatus[appointment.id] || appointment.payment_status || 'unpaid'} onChangeText={(v) => setClinicPaymentStatus((r) => ({ ...r, [appointment.id]: v }))} />
                <Field label='OR Number' value={clinicOrNumber[appointment.id] || appointment.or_number || ''} onChangeText={(v) => setClinicOrNumber((r) => ({ ...r, [appointment.id]: v }))} />
                <View className='flex-row gap-2 mt-2'>
                  <View className='flex-1'><Btn outline label={statusBusy === appointment.id ? 'Updating...' : 'Save Payment'} disabled={statusBusy !== null} onPress={() => updateAppointmentPayment(appointment, clinicPaymentStatus[appointment.id] || appointment.payment_status || 'unpaid', clinicOrNumber[appointment.id] || appointment.or_number || '')} /></View>
                </View>
              </View>
            </View>
          )}
          {(appointment.payment_status && appointment.payment_status !== 'unpaid') && (
            <View className='mt-2 pt-2 border-t border-line'>
              <Text className='text-xs font-semibold text-muted'>Payment</Text>
              <Text className='text-xs text-muted'>Status: {appointment.payment_status}</Text>
              {appointment.or_number && <Text className='text-xs text-muted'>OR: {appointment.or_number}</Text>}
              {appointment.received_by && <Text className='text-xs text-muted'>Received by: {appointment.received_by} at {appointment.received_at}</Text>}
            </View>
          )}
          {(appointment.approved_by || appointment.modified_by) && (
            <View className='mt-3 pt-3 border-t border-line'>
              <Text className='text-xs font-semibold text-muted'>Audit Trail</Text>
              {appointment.approved_by && <Text className='text-xs text-muted'>Approved by: {appointment.approved_by} at {appointment.approved_at}</Text>}
              {appointment.modified_by && <Text className='text-xs text-muted'>Modified by: {appointment.modified_by} at {appointment.modified_at}</Text>}
            </View>
          )}
        </View>
      ))}

      <View className='mb-2 mt-8 flex-row items-center justify-between'>
        <Text className='text-lg font-bold text-ink'>Court bookings</Text>
        <Pressable onPress={loadCourtBookings} accessibilityRole='button'>
          <Text className='text-sm font-semibold text-crimson'>Refresh</Text>
        </Pressable>
      </View>
      {courtLoading ? <Text className='py-3 text-muted'>Loading court bookings...</Text> : null}
      {courtError ? <Text className='py-3 text-crimson'>{courtError}</Text> : null}
      {!courtLoading && !courtError && courtBookings.length === 0 ? <Text className='py-3 text-muted'>No court bookings.</Text> : null}
      {courtBookings.map((b) => (
        <View key={b.id} className='mb-3 rounded-2xl border border-line bg-card p-4'>
          <Text className='font-semibold text-ink'>{b.residentName}</Text>
          {b.ref && <Text className='mt-1 text-sm font-mono text-[#173b70]'>Ref: {b.ref}</Text>}
          <Text className='text-sm text-muted'>{b.date} | {b.start_time} - {b.end_time} ({b.hours} hrs)</Text>
          <Text className='text-sm text-muted'>Fee: P{b.fee}</Text>
          <Text className={`mt-2 font-semibold ${b.status === 'Confirmed' ? 'text-green-500' : b.status === 'Declined' ? 'text-crimson' : 'text-royal'}`}>{b.status}</Text>
          {b.declined_reason && <Text className='mt-1 text-sm text-crimson'>Declined: {b.declined_reason}</Text>}
          {b.status === 'Pending' && (
            <View className='mt-2'>
              <Field
                label='Decline reason (required)'
                value={courtDeclineReasons[b.id] || ''}
                onChangeText={(v) => setCourtDeclineReasons((r) => ({ ...r, [b.id]: v }))}
              />
              <View className='flex-row gap-2'>
                <View className='flex-1'><Btn label={courtBusy === b.id ? 'Updating...' : 'Confirm'} disabled={courtBusy !== null} onPress={() => updateCourtStatus(b, 'Confirmed')} /></View>
                <View className='flex-1'><Btn outline label='Decline' disabled={courtBusy !== null} onPress={() => updateCourtStatus(b, 'Declined', courtDeclineReasons[b.id])} /></View>
              </View>
            </View>
          )}
          {b.status === 'Confirmed' && (
            <View className='mt-2'>
              <Btn outline label={courtBusy === b.id ? 'Updating...' : 'Mark completed'} disabled={courtBusy !== null} onPress={() => updateCourtStatus(b, 'Completed')} />
              <View className='mt-2'>
                <Field label='Payment status' value={courtPaymentStatus[b.id] || b.payment_status || 'unpaid'} onChangeText={(v) => setCourtPaymentStatus((r) => ({ ...r, [b.id]: v }))} />
                <Field label='OR Number' value={courtOrNumber[b.id] || b.or_number || ''} onChangeText={(v) => setCourtOrNumber((r) => ({ ...r, [b.id]: v }))} />
                <View className='flex-row gap-2 mt-2'>
                  <View className='flex-1'><Btn outline label={courtBusy === b.id ? 'Updating...' : 'Save Payment'} disabled={courtBusy !== null} onPress={() => updateCourtPayment(b, courtPaymentStatus[b.id] || b.payment_status || 'unpaid', courtOrNumber[b.id] || b.or_number || '')} /></View>
                </View>
              </View>
            </View>
          )}
          {(b.payment_status && b.payment_status !== 'unpaid') && (
            <View className='mt-2 pt-2 border-t border-line'>
              <Text className='text-xs font-semibold text-muted'>Payment</Text>
              <Text className='text-xs text-muted'>Status: {b.payment_status}</Text>
              {b.or_number && <Text className='text-xs text-muted'>OR: {b.or_number}</Text>}
              {b.received_by && <Text className='text-xs text-muted'>Received by: {b.received_by} at {b.received_at}</Text>}
            </View>
          )}
          {(b.approved_by || b.modified_by) && (
            <View className='mt-3 pt-3 border-t border-line'>
              <Text className='text-xs font-semibold text-muted'>Audit Trail</Text>
              {b.approved_by && <Text className='text-xs text-muted'>Approved by: {b.approved_by} at {b.approved_at}</Text>}
              {b.modified_by && <Text className='text-xs text-muted'>Modified by: {b.modified_by} at {b.modified_at}</Text>}
            </View>
          )}
        </View>
      ))}

      <View className='mb-2 mt-8 flex-row items-center justify-between'>
        <Text className='text-lg font-bold text-ink'>Schedule blockouts</Text>
        <Pressable onPress={loadScheduleBlocks} accessibilityRole='button'>
          <Text className='text-sm font-semibold text-crimson'>Refresh</Text>
        </Pressable>
      </View>
      <View className='mb-6 rounded-2xl border border-line bg-card p-5'>
        <Field label='Kind' value={blockForm.kind} onChangeText={(v) => setBlockForm({...blockForm, kind: v})} />
        <Field label='Date (YYYY-MM-DD)' value={blockForm.date} onChangeText={(v) => setBlockForm({...blockForm, date: v})} />
        {blockForm.kind === 'clinic' && <Field label='Nurse' value={blockForm.nurse} onChangeText={(v) => setBlockForm({...blockForm, nurse: v})} />}
        <Field label='Reason' value={blockForm.reason} onChangeText={(v) => setBlockForm({...blockForm, reason: v})} />
        {blocksError ? <Text className='mt-2 text-crimson'>{blocksError}</Text> : null}
        <Btn label={blockBusy ? 'Saving...' : 'Add block'} onPress={addScheduleBlock} disabled={blockBusy} />
      </View>
      {!blocksLoading && scheduleBlocks.map((b) => (
        <View key={b.id} className='mb-2 flex-row items-center justify-between rounded-xl border border-line bg-card p-4'>
          <View>
            <Text className='font-semibold text-ink'>{b.kind.toUpperCase()} | {b.date}</Text>
            {b.nurse && <Text className='text-xs text-muted'>{b.nurse}</Text>}
            <Text className='text-sm text-muted'>{b.reason}</Text>
          </View>
          <Pressable onPress={() => removeScheduleBlock(b.id)} disabled={blockBusy}>
            <Text className='text-sm font-semibold text-crimson'>Remove</Text>
          </Pressable>
        </View>
      ))}
    </Page>
  );
}
