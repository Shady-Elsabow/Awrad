// Daily reading reminders at times the user chooses. They keep coming until the day's goal is done (pages marked
// «تم»); then the rest of today's are dropped. The schedule is rebuilt on every app open and return to the app.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export const DEFAULT_TIMES = [[8, 0], [21, 0]]; // morning and evening, when reminder apps usually send
const DAY_START = 4; // a reminder "day" runs 04:00 → 04:00, so a 02:00 reminder belongs to the previous day
const DAYS_AHEAD = 30;

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

// Reminder dates for the coming days from now; done: today's goal is reached, so the rest of the current reminder day is skipped.
export function reminderDates(times, now = new Date(), done = true) {
  const start = new Date(now); start.setHours(DAY_START, 0, 0, 0);
  if (now.getHours() < DAY_START) start.setDate(start.getDate() - 1); // the current reminder day began at the last 04:00
  if (done) start.setDate(start.getDate() + 1);
  const out = [];
  for (let d = 0; d < DAYS_AHEAD; d++)
    for (const [h, m] of times) {
      const t = new Date(start); t.setDate(t.getDate() + d + (h < DAY_START ? 1 : 0)); t.setHours(h, m, 0, 0);
      out.push(t);
    }
  return out.filter((t) => t > now).sort((a, b) => a - b);
}

// Rebuilds the schedule. Returns true when reminders are scheduled. ask: may show the permission request. Not on a return
// to the app: the request itself takes the app out of the foreground for a moment, and with permission refused the next
// return asked again, over and over (the status bar flickered twice a second).
export async function setReminders(on, times = DEFAULT_TIMES, done = false, ask = true) {
  if (Platform.OS === 'web') return false;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!on || !times.length) return false;
  await Notifications.setNotificationChannelAsync('reminders', { name: 'تذكير القراءة', importance: Notifications.AndroidImportance.DEFAULT });
  let { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && ask && canAskAgain) ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== 'granted') return false;
  for (const date of reminderDates(times, new Date(), done))
    await Notifications.scheduleNotificationAsync({ // one id per time: two rebuilds at once (open and return to the app) replace, not double
      identifier: `reminder-${date.getTime()}`,
      content: { title: 'وقت وردك من القرآن', body: 'لم تُكمل وردك اليوم بعد، افتح المصحف واقرأ وردك' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: 'reminders' },
    });
  return true;
}
