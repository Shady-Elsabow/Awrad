// Home-screen widget (2x2): streak days, today's pages vs. the daily goal, and a reminder line. Tap opens the app.
import { FlexWidget, TextWidget, registerWidgetTaskHandler, requestWidgetUpdate } from 'react-native-android-widget';
import { loadSettings } from './settings';

const ar = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const dayKey = (d = 0) => { const t = new Date(Date.now() - d * 864e5); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };

function Widget() {
  const c = loadSettings(), goal = Math.max(1, c.goal || 2), today = dayKey();
  const pages = (c.read?.[today] || []).length, pct = Math.round((100 * pages) / goal);
  const streak = c.streakDay === today || c.streakDay === dayKey(1) ? c.streak || 0 : 0; // a missed day resets it
  const done = pages >= goal;
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ height: 'match_parent', width: 'match_parent', backgroundColor: '#fffdf7', borderRadius: 20, borderWidth: 2, borderColor: '#1b6e3c', padding: 10, alignItems: 'center', justifyContent: 'space-between' }}>
      <TextWidget text={`🌴 ${ar(streak)} يوم`} style={{ fontSize: 20, fontWeight: 'bold', color: '#0f4f2a' }} />
      <TextWidget text={`${ar(pct)}٪`} style={{ fontSize: 30, fontWeight: 'bold', color: done ? '#1b6e3c' : '#b3261e' }} />
      <TextWidget text={`قرأت ${ar(pages)} من ${ar(goal)} صفحة`} style={{ fontSize: 13, color: '#1d2b22' }} />
      <TextWidget text={done ? 'أتممت ورد اليوم' : pages ? 'أكمل وردك' : 'لم تقرأ وردك اليوم'} style={{ fontSize: 13, color: done ? '#1b6e3c' : '#b3261e' }} />
    </FlexWidget>
  );
}

export const registerWidget = () => registerWidgetTaskHandler(async ({ widgetAction, renderWidget }) => {
  if (widgetAction !== 'WIDGET_DELETED') renderWidget(<Widget />);
});
export const refreshWidget = () => requestWidgetUpdate({ widgetName: 'Mudawama', renderWidget: () => <Widget />, widgetNotFound: () => {} }).catch(() => {});
