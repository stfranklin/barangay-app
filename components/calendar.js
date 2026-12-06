import { Platform } from 'react-native';
import { requestCalendarPermissionsAsync, getCalendarsAsync, createEventAsync, EntityTypes } from 'expo-calendar';

export async function addClinicToCalendar(appointment) {
  // Guard against web platform - expo-calendar is not supported on web
  if (Platform.OS === 'web') {
    return { error: 'Calendar integration is not available on web platform.' };
  }

  const { status } = await requestCalendarPermissionsAsync();
  if (status !== 'granted') return { error: 'Permission not granted.' };

  const calendars = await getCalendarsAsync(EntityTypes.EVENT);
  let defaultCalendar = calendars.find(c => c.isPrimary) || calendars[0];

  const eventDetails = {
    title: `Clinic: ${appointment.service}`,
    startDate: new Date(`${appointment.date}T${appointment.start_time}`),
    endDate: new Date(`${appointment.date}T${appointment.end_time}`),
    notes: `Nurse: ${appointment.nurse}`,
  };

  try {
    await createEventAsync(defaultCalendar.id, eventDetails);
    return { success: true };
  } catch (error) {
    return { error: error.message };
  }
}
