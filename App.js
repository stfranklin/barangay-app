import './global.css';
import { useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, Image, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppProvider, useApp } from './components/store';
import Icon from './components/Icon';
import { AuthProvider, useAuth } from './components/auth';
import Auth from './screens/Auth';
import Verify from './screens/Verify';
import Home from './screens/Home';
import AdminDashboard from './screens/Admin';
import Reports from './screens/Reports';
import Documents from './screens/Documents';
import Schedule from './screens/Schedule';
import ClinicFlow, { AppointmentDetailsPage } from './screens/Clinic';
import { MyRequests, MyAppointments, Notifications, Profile } from './screens/Lists';

const RESIDENT_MENU = [
  ['home', 'Home', 'home'],
  ['requests', 'My Requests', 'document'],
  ['appointments', 'My Appointments', 'calendar'],
  ['profile', 'Settings', 'settings'],
];
const RESIDENT_TABS = [
  ['home', 'Home', 'home'],
  ['profile', 'Profile', 'profile'],
];

function NotificationBell({ count, onPress }) {
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={count ? `Notifications, ${count} unread` : 'Notifications'}
      onPress={onPress}
      className='mr-3 h-10 w-10 items-center justify-center rounded-xl border border-line'
    >
      <Icon name='bell' color='#173B70' size={20} />
      {count > 0 && (
        <View className='absolute -right-1 -top-1 min-h-4 min-w-4 items-center justify-center rounded-full border-2 border-canvas bg-crimson px-1'>
          <Text className='text-[9px] font-bold text-white'>{count > 9 ? '9+' : count}</Text>
        </View>
      )}
    </Pressable>
  );
}

function Main() {
  const { profile } = useAuth();
  const { notes } = useApp();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const isAdmin = profile?.role === 'admin';
  const sidebar = isAdmin
    ? [['dashboard', 'Admin dashboard', 'settings'], ['reports', 'Analytics', 'document'], ...RESIDENT_MENU]
    : RESIDENT_MENU;
  const tabs = isAdmin
    ? [['home', 'Home', 'home'], ['dashboard', 'Admin', 'settings'], ['reports', 'Analytics', 'document'], ['profile', 'Profile', 'profile']]
    : RESIDENT_TABS;
  const unreadCount = notes.filter((note) => !note.read).length;
  const [tab, setTab] = useState(isAdmin ? 'dashboard' : 'home');
  const [svc, setSvc] = useState(null);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  useEffect(() => { if (isAdmin) setTab('dashboard'); }, [isAdmin]);
  const go = (nextTab) => { setSvc(null); setSelectedAppointment(null); setTab(nextTab); };
  const back = wide ? null : () => go('profile');

  let body;
  if (svc === 'documents') body = <Documents onBack={() => setSvc(null)} />;
  else if (svc === 'clinic') body = <ClinicFlow key={svc} onBack={() => setSvc(null)} />;
  else if (svc) body = <Schedule key={svc} kind={svc} onBack={() => setSvc(null)} />;
  else if (tab === 'dashboard' && isAdmin) body = <AdminDashboard />;
      else if (tab === 'reports' && isAdmin) body = <Reports />;
  else if (tab === 'home') body = (
    <Home
      wide={wide}
      onOpen={setSvc}
      onViewRequests={() => go('requests')}
    />
  );
  else if (tab === 'requests') body = <MyRequests onBack={back} />;
  else if (tab === 'appointments' && selectedAppointment) body = <AppointmentDetailsPage appointment={selectedAppointment} onBack={() => setSelectedAppointment(null)} />;
  else if (tab === 'appointments') body = <MyAppointments onBack={back} onSelect={setSelectedAppointment} />;
  else if (tab === 'notifications') body = <Notifications />;
  else body = <Profile go={go} />;

  if (wide)
    return (
      <View className='flex-1 flex-row bg-canvas'>
        <View className='w-64 border-r border-line bg-crimson p-4'>
          <View className='mb-8 mt-1 flex-row items-center'>
            <Image source={require('./assets/barangay-official-seal.png')} accessibilityLabel='Barangay Halang official seal' resizeMode='contain' className='mr-3' style={{ width: 44, height: 44 }} />
            <View>
              <Text className='text-sm font-bold text-white'>Barangay Halang</Text>
              <Text className='text-xs text-blue-200'>Community Services</Text>
            </View>
          </View>
          {sidebar.map(([id, label, icon]) => (
            <Pressable key={id} onPress={() => go(id)} className={`mb-1 flex-row items-center rounded-xl px-3 py-3 ${!svc && tab === id ? 'bg-royal' : ''}`}>
              <View className='mr-3 h-9 w-9 items-center justify-center rounded-lg'>
                <Icon name={icon} color='#FFFFFF' size={19} />
              </View>
              <Text className='text-white'>{label}</Text>
            </Pressable>
          ))}
        </View>
        <View className='flex-1'>
          <View className='flex-row items-center justify-between border-b border-line px-6 py-4'>
            <Text className='font-semibold text-ink'>{isAdmin ? 'Administrator workspace' : 'Resident services'}</Text>
            <View className='flex-row items-center'>
              <NotificationBell count={unreadCount} onPress={() => go('notifications')} />
              <Text className='text-sm text-muted'>{profile?.full_name || (isAdmin ? 'Administrator' : 'Resident')}</Text>
            </View>
          </View>
          {body}
          <View className='flex-row justify-between border-t border-line px-6 py-4'>
            <Text className='text-xs text-muted'>Copyright 2026 Barangay Services Portal</Text>
            <Text className='text-xs text-muted'>Serving our community</Text>
          </View>
        </View>
      </View>
    );

  const active = tab === 'requests' || tab === 'appointments' ? 'profile' : tab;
  return (
    <View className='flex-1 bg-canvas'>
      <View className='flex-row items-center justify-between border-b border-line px-5 py-4'>
        <View className='flex-row items-center'>
          <Image source={require('./assets/barangay-official-seal.png')} accessibilityLabel='Barangay Halang official seal' resizeMode='contain' className='mr-3' style={{ width: 40, height: 40 }} />
          <View>
            <Text className='text-xs font-semibold tracking-widest text-muted'>BARANGAY SERVICES</Text>
            <Text className='font-semibold text-ink'>{isAdmin ? 'Administrator' : 'Resident portal'}</Text>
          </View>
        </View>
        <View className='flex-row items-center'>
          <NotificationBell count={unreadCount} onPress={() => go('notifications')} />
          <Pressable onPress={() => go('profile')} className='rounded-lg border border-line px-3 py-2'>
            <Text className='text-xs font-semibold text-ink'>{profile?.full_name?.split(' ').map((part) => part[0]).join('').slice(0, 2) || 'ME'}</Text>
          </Pressable>
        </View>
      </View>
      {body}
      <View className='flex-row border-t border-line bg-canvas'>
        {tabs.map(([id, label, icon]) => (
          <Pressable key={id} onPress={() => go(id)} className='flex-1 items-center py-2'>
            <View className={`mb-1 h-9 w-9 items-center justify-center rounded-lg ${!svc && active === id ? 'bg-crimson' : 'bg-line'}`}>
              <Icon name={icon} color={!svc && active === id ? '#FFFFFF' : '#173B70'} size={19} />
            </View>
            <Text className={`text-[10px] ${!svc && active === id ? 'font-bold text-crimson' : 'text-muted'}`}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Gate() {
  const { session, profile, loading } = useAuth();
  if (loading) return <View className='flex-1 items-center justify-center bg-canvas'><ActivityIndicator color='#D91E2A' /></View>;
  if (!session) return <Auth />;
  if (profile?.status && profile.status !== 'approved') return <Verify />;
  return <Main />;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView className='flex-1 bg-canvas'>
        <AuthProvider>
          <AppProvider>
            <Gate />
          </AppProvider>
        </AuthProvider>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
