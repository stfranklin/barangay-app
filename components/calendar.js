import * as Calendar from 'expo-calendar';

export async function addClinicToCalendar(appointment) {
  const { status } = await Calendar.requestCalendarPermissionsAsync();
  if (status !== 'granted') return { error: 'Permission not granted.' };

  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  let defaultCalendar = calendars.find(c => c.isPrimary) || calendars[0];

  const eventDetails = {
    title: `Clinic: ${appointment.service}`,
    startDate: new Date(`${appointment.date}T${appointment.start_time}`),
    endDate: new Date(`${appointment.date}T${appointment.end_time}`),
    notes: `Nurse: ${appointment.nurse}`,
  };

  try {
    await Calendar.createEventAsync(defaultCalendar.id, eventDetails);
    return { success: true };
  } catch (error) {
    return { error: error.message };
  }
}
