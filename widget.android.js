// Home-screen widget (2x2): streak days, today's pages vs. the daily goal, and a reminder line. Tap opens the app.
import { FlexWidget, TextWidget, registerWidgetTaskHandler, requestWidgetUpdate } from 'react-native-android-widget';
import { loadSettings } from './settings';

const ar = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const dayKey = (d = 0) => { const t = new Date(Date.now() - d * 864e5); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };

function Widget() {
  const c = loadSettings(), dark = c.theme === 'dark', goal = Math.max(1, c.goal || 2), today = dayKey();
  const pages = (c.read?.[today] || []).length, pct = Math.round((100 * pages) / goal);
  const streak = c.streakDay === today || c.streakDay === dayKey(1) ? c.streak || 0 : 0; // a missed day resets it
  const done = pages >= goal;
  const W = dark ? { bg: '#121212', border: '#8FBF9F', title: '#A9D1B5', text: '#E0E0E0', ok: '#8FBF9F', warn: '#E5857D' } : { bg: '#F4ECD8', border: '#2F5D45', title: '#234834', text: '#212427', ok: '#2F5D45', warn: '#B3261E' }; // same colours as the app themes
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ height: 'match_parent', width: 'match_parent', backgroundColor: W.bg, borderRadius: 20, borderWidth: 2, borderColor: W.border, padding: 10, alignItems: 'center', justifyContent: 'space-between' }}>
      <TextWidget text={`🌴 ${ar(streak)} يوم`} style={{ fontSize: 20, fontWeight: 'bold', color: W.title }} />
      <TextWidget text={`${ar(pct)}٪`} style={{ fontSize: 30, fontWeight: 'bold', color: done ? W.ok : W.warn }} />
      <TextWidget text={`قرأت ${ar(pages)} من ${ar(goal)} صفحة`} style={{ fontSize: 13, color: W.text }} />
      <TextWidget text={done ? 'أتممت ورد اليوم' : pages ? 'أكمل وردك' : 'لم تقرأ وردك اليوم'} style={{ fontSize: 13, color: done ? W.ok : W.warn }} />
    </FlexWidget>
  );
}

export const registerWidget = () => registerWidgetTaskHandler(async ({ widgetAction, renderWidget }) => {
  if (widgetAction !== 'WIDGET_DELETED') renderWidget(<Widget />);
});
export const refreshWidget = () => requestWidgetUpdate({ widgetName: 'Mudawama', renderWidget: () => <Widget />, widgetNotFound: () => {} }).catch(() => {});
