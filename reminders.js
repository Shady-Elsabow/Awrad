// Daily reading reminders at fixed approximate times: Dhuhr (12:30), Isha (20:00) and 2:00 at night.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const TIMES = [[12, 30, 'وقت وردك بعد الظهر'], [20, 0, 'وقت وردك بعد العشاء'], [2, 0, 'ورد الليل']];

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

// Turns the three daily reminders on or off. Returns true when they are scheduled.
export async function setReminders(on) {
  if (Platform.OS === 'web') return false;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!on) return false;
  await Notifications.setNotificationChannelAsync('reminders', { name: 'تذكير القراءة', importance: Notifications.AndroidImportance.DEFAULT });
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return false;
  for (const [hour, minute, title] of TIMES)
    await Notifications.scheduleNotificationAsync({
      content: { title, body: 'افتح المصحف واقرأ وردك من القرآن الكريم' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: 'reminders' },
    });
  return true;
}
