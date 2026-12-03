// Daily reading reminders at times the user chooses. Opening the mushaf counts as "read today", so every time the
// app opens the rest of today's reminders are dropped: the schedule is rebuilt starting from the next reminder day.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export const DEFAULT_TIMES = [[12, 30], [20, 0], [2, 0]]; // approx. Dhuhr, Isha, late night
const DAY_START = 4; // a reminder "day" runs 04:00 → 04:00, so a 02:00 reminder belongs to the previous day
const DAYS_AHEAD = 30;

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

// Reminder dates for the coming days, skipping what is left of the current reminder day.
export function reminderDates(times, now = new Date()) {
  const start = new Date(now); start.setHours(DAY_START, 0, 0, 0);
  if (now.getHours() >= DAY_START) start.setDate(start.getDate() + 1); // next 04:00
  const out = [];
  for (let d = 0; d < DAYS_AHEAD; d++)
    for (const [h, m] of times) {
      const t = new Date(start); t.setDate(t.getDate() + d + (h < DAY_START ? 1 : 0)); t.setHours(h, m, 0, 0);
      out.push(t);
    }
  return out.sort((a, b) => a - b);
}

// Rebuilds the schedule. Returns true when reminders are scheduled.
export async function setReminders(on, times = DEFAULT_TIMES) {
  if (Platform.OS === 'web') return false;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!on || !times.length) return false;
  await Notifications.setNotificationChannelAsync('reminders', { name: 'تذكير القراءة', importance: Notifications.AndroidImportance.DEFAULT });
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return false;
  for (const date of reminderDates(times))
    await Notifications.scheduleNotificationAsync({
      content: { title: 'وقت وردك من القرآن', body: 'لم تفتح المصحف اليوم بعد، افتحه واقرأ وردك' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: 'reminders' },
    });
  return true;
}
