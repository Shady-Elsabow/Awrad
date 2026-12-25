import { Component, memo, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Image, Platform, ImageBackground, Animated, FlatList, Keyboard, Modal, Pressable, ScrollView, PixelRatio, Share, StatusBar, Switch, Linking, Text as RNText, TextInput as RNTextInput, Vibration, View, useWindowDimensions, StyleSheet } from 'react-native';
import { useFonts, AmiriQuran_400Regular } from '@expo-google-fonts/amiri-quran';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useAudioPlaylist, useAudioPlaylistStatus } from 'expo-audio';
import { captureRef } from 'react-native-view-shot';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Q from './quran.json';
import { fontName, fontReady, loadPageFont, downloadAllFonts, setFontSet } from './mushaf-fonts';
import { readCache, writeCache } from './cache';
import { setReminders, DEFAULT_TIMES } from './reminders';
import RECITERS from './reciters.json'; // from everyayah.com/data/recitations.js. Translation/dubbed recordings are parked in reciters-translations.json (removed for now, Dec 2026).
import { searchReciters } from './search';
import { searchAyahs } from './ayah-search';
import { ALL, indexOf, buildSteps, toTracks, hasSurah, startPlaylist, downloadAll, deleteDownload } from './player';
import { loadSettings, saveSettings } from './settings';
import { refreshWidget } from './widget';
import * as MASR from './masr';
import * as Network from 'expo-network';
import { useKeepAwake } from 'expo-keep-awake';

const ar = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const F = 'AmiriQuran_400Regular';
const surahEnd = (k) => { let e = k; while (ALL[e + 1]?.s === ALL[k].s) e++; return e; };
const COUNT = Q.surahs.map((_, i) => ALL.filter((x) => x.s === i + 1).length);
const SURAHS = Q.surahs.map(([name, p], i) => ({ name, p, i, short: '', subfolder: String(i + 1) })); // in the shape the name search takes
const START_MD = Q.pages.map((_, i) => ALL.findIndex((x) => x.page === i)); // first ayah index of each page
// The mushaf edition: Madina (drawn with its page fonts) or «مصحف مصر» (page pictures, see masr.js). Both have 604 pages.
// The Tajweed coloring follows its own print, where 56 ayahs sit on a neighbouring page.
let masr = false, tajweed = false, START = START_MD;
const PAGE_TJ = [], START_TJ = Q.v2.map((p, i) => { const a = p.filter(Array.isArray).flat(); a.forEach(([k]) => { PAGE_TJ[k] = i; }); return a[0][0]; });
const pageOf = (k) => (masr ? MASR.PAGE[k] : tajweed ? PAGE_TJ[k] : ALL[k].page); // page index where ayah k starts
const applyEdition = (e, tj) => { masr = e === 'masr'; tajweed = !masr && !!tj; START = masr ? MASR.START : tajweed ? START_TJ : START_MD; };
const FIRST = Q.surahs.map((_, i) => indexOf(i + 1, 1)); // first ayah of each surah
// The phone's own time picker (on the web, where it does not exist: a prompt), then done([hour, minute]).
// The key of the colored Tajweed fonts (Quran.com's, for QCF V4): [rule, day color, night color] — the fonts' palettes 0 and 1
const TAJWEED = [['مد لازم ٦ حركات', '#B50000', '#E30000'], ['مد واجب ٤ أو ٥ حركات', '#F40000', '#FF5E8E'], ['مد جائز ٢ أو ٤ أو ٦ حركات', '#FF7B00', '#FF8E3B'],
  ['مد طبيعي حركتان', '#CE9E00', '#FFC1E0'], ['غنة وإخفاء', '#09B000', '#26B55D'], ['تفخيم', '#3F48E6', '#3C84D5'], ['قلقلة', '#2FADFF', '#00DEFF'], ['ما لا يُلفظ', '#A5A5A5', '#999999']];
const MARKS = { read: 'قراءة', hifz: 'حفظ', note: 'ملاحظة' }; // bookmark kinds
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const DEFAULT = { theme: 'light', times: DEFAULT_TIMES, tafsir: 16, reminders: true, goal: 2, streak: 0, read: {}, rate: 1, audio: false, mode: 'normal', reciter: 'Husary_64kbps', downloaded: {} };
const reciterOf = (f) => RECITERS.find((r) => r.subfolder === f) || RECITERS[0];
// Errors are swallowed (logged only) so nothing ever closes the app.
const safe = (fn) => (...a) => { try { const r = fn(...a); r?.catch?.((e) => console.warn(e)); return r; } catch (e) { console.warn(e); } };
global.ErrorUtils?.setGlobalHandler((e) => console.warn(e));
class Recover extends Component { // re-mounts the UI after a render error instead of crashing
  state = { k: 0 };
  componentDidCatch(e) { console.warn(e); if (this.state.k < 5) this.setState({ k: this.state.k + 1 }); }
  static getDerivedStateFromError() { return null; }
  render() { return <View key={this.state.k} style={{ flex: 1 }}>{this.props.children}</View>; }
}

// The phone's "font size" setting enlarges the app's text by at most 25%, so bars, tabs and lists keep their shape.
// Reading text (large-text mode, tafsir) passes maxFontSizeMultiplier={0} to follow the setting fully; the lines of the
// full mushaf page are sized to fill the page width and do not follow it at all (allowFontScaling={false}).
const Text = (p) => <RNText maxFontSizeMultiplier={1.25} {...p} />;
const TextInput = (p) => <RNTextInput maxFontSizeMultiplier={1.25} {...p} />;

const BASMALA = 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ';

// Normal mode: the 15 lines of the Madina mushaf, each line stretched to the full width.
const median = (xs) => { const v = xs.filter(Boolean).sort((p, q) => p - q); return v[v.length >> 1]; };
// Full-page mode: the 15 lines of the Madina mushaf, drawn with the page's own font (downloaded on first use, then kept).
// Until the font is there (or when it cannot be fetched) the page falls back to the large-text view.
// The name of a surah where it starts, in a frame with ornaments like the mushaf's. h: the frame's height.
const FRAME = { light: require('./assets/surah-frame-light.png'), dark: require('./assets/surah-frame-dark.png') }; // made by scripts/surah-frame.js
// imageStyle: ImageBackground gives the picture the frame's width again (96%, of the frame itself), which drew it short and off to the left on Android
const HEAD = { light: require('./assets/page-head-light.png'), dark: require('./assets/page-head-dark.png') };
const ORD = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
const juzName = (n) => (n === 20 ? 'العشرون' : n === 30 ? 'الثلاثون' : (n % 10 === 1 && n > 1 ? 'الحادي' : ORD[(n - 1) % 10]) + (n > 20 ? ' والعشرون' : n > 10 ? ' عشر' : ''));
// The page header, as in the printed mushaf: juz and hizb (with the quarter the page starts in) on the right, the surah on the left.
const PageHead = ({ n }) => {
  const [w, setW] = useState(0);
  const a = ALL[START[n - 1]], q = Q.qs.filter((k) => k <= START[n - 1]).length, H = w / 10, part = ['', 'ربع', 'نصف', 'ثلاثة أرباع'][(q - 1) % 4];
  const t = (x) => <Text allowFontScaling={false} style={{ fontFamily: F, fontSize: H * 0.31, lineHeight: H * 0.51, color: C.title, textAlign: 'center', transform: [{ translateY: -H * 0.09 }] }}>{x}</Text>; // Amiri sits low in its line
  return (
    <ImageBackground source={C === THEMES.dark ? HEAD.dark : HEAD.light} resizeMode="stretch" imageStyle={{ width: '100%' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ alignSelf: 'center', width: '96%', height: H || 1, marginBottom: H * 0.44 }}>{/* no padding here: Android sizes the picture to the padded width */}
      {w > 0 && <View style={{ flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: H * 1.1 }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: H * 0.25 }}>
          {t(`الجزء ${juzName(a.juz)}`)}
          <View style={{ width: 1, height: H * 0.45, backgroundColor: C.title }} />{/* centred in the bar */}
          {t(`${part ? part + ' ' : ''}الحزب ${ar(Math.ceil(q / 4))}`)}
        </View>
        <SuraTitle s={a.s} fs={H * 0.49} H={H} />{/* about as tall as the text beside it */}
      </View>}
    </ImageBackground>
  );
};
const SN = require('./sura-names.json'); // [advance, left bearing, k] of each name glyph (1024 units/em); «سورة» (U+E000) is 1209 wide with ~8 to spare on its right
// «سورة» then the name, two glyphs side by side; «سورة» at k x the size so its strokes match the name's (scripts/sura-names.py)
const SuraTitle = ({ s, fs, H }) => (
  <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
    {[[parseInt('e' + String(s).padStart(3, '0'), 16), 1], [0xe000, SN[s - 1][2]]].map(([c, k]) => <Text key={c} allowFontScaling={false} style={{ fontFamily: 'SuraNames', fontSize: fs * k, lineHeight: H, color: C.title }}>{String.fromCharCode(c)}</Text>)}
  </View>);
const SurahName = ({ s, h }) => { // h: the height of the line it takes in the page; without h, the frame's own shape (width / 9)
  const [w, setW] = useState(0);
  const [adv, lsb, k] = SN[s - 1], H = h || w / 9;
  const fs = w && Math.min(H * 0.72, (w * 0.4 * 1024) / (adv + 1209 * k - lsb - 8)); // the name's ink: at most 40% of the frame's width
  return (
    <ImageBackground source={C === THEMES.dark ? FRAME.dark : FRAME.light} resizeMode="stretch" imageStyle={{ width: '100%' }} style={[st.sFrame, { height: H || 1 }]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {fs > 0 && <View style={{ transform: [{ translateX: (-(lsb - 8) / 2048) * fs }, { translateY: (SN[s - 1][3] * fs) / 1024 }] }}>{/* two words side by side, not one string: the order and the centre then do not depend on how the phone lays out the text; the name glyph's blank left side is taken out of the centring; translateY: its ink in the middle (sura-names.py) */}
        <SuraTitle s={s} fs={fs} H={H} />
      </View>}
    </ImageBackground>
  );
};
// Tajweed only (the plain page is the printed one: its glyphs side by side). The gap between words, in em: narrow, so the letters come out bigger, as in the printed page. Drawn as an Amiri space
// (0.292 em), the same on every phone; w4 holds the width of each line's words alone.
const GAP = 0.03, SIGN_GAP = 0.15, spaces = (l) => l.reduce((a, [, t], j) => a + (j ? 1 : 0) + t.split(' ').length - 1, 0);
// The ayah sign of the plain page, in the place of the font's own (w em wide): its shape (the QCF V2 sign without its number,
// scripts/ayah-sign.py) in green, the number in black. SIGN em wide, 1.15 em tall (smaller on pages 1-2, where its place is narrow); an inline view sits on the line.
const SIGN = 0.926, SIGN_PIC = require('./assets/ayah-sign.png');
const Sign = ({ a, w, fs, f = fs * Math.min(1, (0.85 * w) / SIGN), d = a > 99 ? 0.5 : a > 9 ? 0.66 : 0.8 }) => ( // d: the number's size; its digits drawn close together
  <View style={{ width: w * fs, height: 1.15 * f, alignItems: 'center', transform: [{ translateY: 0.575 * f - 0.29 * fs }] }}>
    <Image source={SIGN_PIC} style={{ width: SIGN * f, height: 1.15 * f, tintColor: C.accent }} />
    <View style={{ position: 'absolute', top: 0, bottom: 0, left: -f, right: -f, alignItems: 'center', justifyContent: 'center' }}>{/* wider than the sign: the number never wraps */}
      <View style={{ flexDirection: 'row', direction: 'ltr', transform: [{ translateX: -0.11 * d * f }, { translateY: -0.2 * f }] }}>{/* one digit per box: close together, the same on every phone */}
        {ar(a).split('').map((c, x) => <Text key={x} allowFontScaling={false} style={{ width: 0.4 * d * f, textAlign: 'center', fontFamily: F, fontWeight: 'bold', fontSize: d * f, lineHeight: f, color: C.text, includeFontPadding: false }}>{c}</Text>)}
      </View>
    </View>
  </View>);
function MushafLines({ n, lines: flow, cur, onAyah, onShare, shot, onDrawn }) { // shot: drawn for the shared picture
  const name = fontName(n), tj = name.startsWith('qcf4'), lines = (tj ? Q.v2 : Q.v1)[n - 1];
  const [box, setBox] = useState(null);
  const [ready, setReady] = useState(fontReady(n));
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0); // bumped by the "retry" button
  useEffect(() => { // on failure: 3 automatic retries (after 2, 4 and 8 s), then stop and offer a retry button
    let live = true, t, tries = 0;
    const go = () => loadPageFont(n).then(() => live && setReady(true)).catch((e) => { console.warn(e); if (!live) return; if (tries < 3) t = setTimeout(go, 2000 << tries++); else setFailed(true); });
    if (!ready) { setFailed(false); go(); }
    return () => { live = false; clearTimeout(t); };
  }, [round]);
  const first = n <= 2; // pages 1-2: short centered lines
  const end = {}; lines.forEach((l, i) => Array.isArray(l) && l.forEach(([k], j) => { end[k] = `${i}.${j}`; })); // segment j of line i ends ayah k: its last word is the sign
  const ends = (i, j) => end[lines[i][j][0]] === `${i}.${j}`, pad = {}; // pad: the gaps beside each sign, so that it stands
  Q.g4[n - 1].forEach(([k, r, l]) => { pad[k] = [Math.max(0, SIGN_GAP - r), Math.max(0, SIGN_GAP - l)]; }); // SIGN_GAP em from its words
  const sgap = (i, j, w) => (w ? ends(i, j) && w === lines[i][j][1].split(' ').length - 1 && pad[lines[i][j][0]][0] : j > 0 && ends(i, j - 1) && pad[lines[i][j - 1][0]][1]); // the gap before word w of segment j, if beside a sign
  const widths = !tj ? Q.w1[n - 1] : Q.w4[n - 1].map((w, i) => w && w + spaces(lines[i]) * GAP + lines[i].reduce((a, [k], j) => a + (ends(i, j) ? pad[k][0] - GAP + (j < lines[i].length - 1 ? pad[k][1] - GAP : 0) : 0), 0)), avail = box ? box.w * 0.99 : 0;
  const fs = box ? Math.min(avail / median(widths), box.h / 15 / (first && !tj ? 1.25 : 1.6)) : 0; // lines fill the width; a rare longer line shrinks a little
  const size = (i) => Math.min(fs, avail / widths[i]), gap = (i) => { // a shorter line widens its gaps between words to fill the width, as in
    const l = lines[i], n = spaces(l); // the printed page; the gaps next to an ayah sign stay narrow, the same everywhere
    const free = n - l.reduce((a, [, t], j) => a + (j > 0 && sgap(i, j, 0) !== false) + (t.includes(' ') && sgap(i, j, t.split(' ').length - 1) !== false), 0);
    const short = widths[i] / median(widths); // a much shorter line (the end of a surah) stays in the middle, as printed
    return first || !free || short < (Array.isArray(lines[i + 1]) ? 0.7 : 0.8) ? GAP : Math.max(GAP, GAP + (avail * 0.995 / size(i) - widths[i]) / free);
  };
  useEffect(() => { if (ready && fs > 0) onDrawn?.(); }, [ready, fs > 0]);
  return (
    <View style={{ flex: 1, justifyContent: first && ready ? 'center' : 'space-between' }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {!ready && <Text style={{ textAlign: 'center', fontSize: 12, color: failed ? C.red : C.btn2 }}>{failed ? 'تعذر تحميل خط المصحف لهذه الصفحة، تأكد من الاتصال بالإنترنت' : 'جاري تحميل خط الصفحة…'}</Text>}
      {!ready && failed && <Pressable onPress={() => setRound(round + 1)} style={{ alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 4, borderRadius: 12, backgroundColor: C.accent }}><Text style={{ color: C.onAccent, fontSize: 12, fontWeight: 'bold' }}>إعادة المحاولة</Text></Pressable>}
      {!ready && <FlowText lines={flow} cur={cur} onAyah={onAyah} onShare={onShare} />}
      {ready && fs > 0 && lines.map((l, i) => {
        if (l === 'b') return <Text key={i} allowFontScaling={false} numberOfLines={1} style={[st.qline, { fontSize: fs * 0.85, fontWeight: 'bold', textAlign: 'center' }]}>{BASMALA}</Text>;
        if (typeof l === 'string') return <SurahName key={i} s={+l.slice(1)} h={fs * 1.6} />;
        return (
          <Text key={i} allowFontScaling={false} numberOfLines={1} style={{ fontFamily: name, fontSize: size(i), lineHeight: fs * 1.6, textAlign: 'center', color: C.text, paddingVertical: fs * 0.55, marginVertical: (first ? fs * 0.3 : 0) - fs * 0.55, marginHorizontal: -0.28 * fs, maxWidth: box.w + 0.56 * fs, zIndex: lines.length - i }}>{/* the box is larger than the line, which stays where it is: a mark or letter past the edge of its box is cut off (the tallest is 1.63 em). zIndex: a tap where two boxes overlap goes to the upper line, whose letters are there */}
            {l.map(([k, t, w], j) => <Text key={j} onPress={() => onAyah(k)} onLongPress={() => onShare(k)} style={k === cur && st.hl}>{!tj ? [t, w && <Sign key="m" a={ALL[k].a} w={w} fs={size(i)} />] : ((j ? ' ' : '') + t).split(' ').flatMap((w, x, a) => { if (!x) return [w]; const sg = sgap(i, j, j ? x - 1 : x), em = sg === false ? gap(i) : sg, c = em > 0.19 ? Math.ceil(em / 0.1) : 1; // a wide gap is many small spaces: one big space is taller than the letters and pushes them out of the line
              return [<Text key={x} style={{ fontFamily: F, fontSize: (size(i) * em) / 0.292 / c }}>{'\u00A0'.repeat(c)}</Text>, w]; })}</Text>)}
          </Text>
        );
      })}
    </View>
  );
}

// Comfort mode: large text flowing ayah after ayah, with scrolling.
function FlowText({ lines, cur, onAyah, onShare }) {
  const sv = useRef(), lay = useRef({}), view = useRef({ y: 0, h: 0, c: 0 });
  const [more, setMore] = useState(false); // more text below: show the scroll-down hint
  const [measured, setMeasured] = useState(0);
  const groups = [];
  lines.forEach((l) => {
    if (l === 'b') return;
    if (typeof l === 'string') return groups.push({ s: +l.slice(1), items: [] });
    if (!groups.length) groups.push({ items: [] });
    const items = groups[groups.length - 1].items;
    l.forEach(([k, t]) => (items.length && items[items.length - 1].k === k ? (items[items.length - 1].t += ' ' + t) : items.push({ k, t })));
  });
  const check = () => { const v = view.current; setMore(v.c - v.y - v.h > 20); };
  useEffect(safe(() => { // keep the highlighted ayah fully on screen (its position is estimated from its place in the text)
    const gi = groups.findIndex((g) => g.items.some((x) => x.k === cur)), L = lay.current[gi], v = view.current;
    if (gi < 0 || !L || L.ty == null || !v.h) return;
    const items = groups[gi].items, total = items.reduce((n, x) => n + x.t.length, 0);
    const off = items.slice(0, items.findIndex((x) => x.k === cur)).reduce((n, x) => n + x.t.length, 0);
    const y0 = L.gy + L.ty + (off / total) * L.th, y1 = y0 + (items.find((x) => x.k === cur).t.length / total) * L.th;
    if (y0 - 52 < v.y || y1 + 52 > v.y + v.h) sv.current?.scrollTo({ y: Math.max(0, y0 - 60), animated: true });
  }), [cur, measured]);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={sv} nestedScrollEnabled contentContainerStyle={{ paddingVertical: 10 }} scrollEventThrottle={100}
        onScroll={(e) => { view.current.y = e.nativeEvent.contentOffset.y; check(); }}
        onLayout={(e) => { view.current.h = e.nativeEvent.layout.height; check(); setMeasured((n) => n + 1); }}
        onContentSizeChange={(w, h) => { view.current.c = h; check(); }}>
        {groups.map((g, i) => (
          <View key={i} onLayout={(e) => { lay.current[i] = { ...lay.current[i], gy: e.nativeEvent.layout.y }; setMeasured((n) => n + 1); }}>
            {g.s && <SurahName s={g.s} />}
            {g.s && g.s !== 1 && g.s !== 9 && <Text maxFontSizeMultiplier={0} style={[st.qline, st.flow, { textAlign: 'center' }]}>{BASMALA}</Text>}
            <Text maxFontSizeMultiplier={0} style={[st.qline, st.flow]} onLayout={(e) => { lay.current[i] = { ...lay.current[i], ty: e.nativeEvent.layout.y, th: e.nativeEvent.layout.height }; setMeasured((n) => n + 1); }}>
              {g.items.map(({ k, t }) => { // the ayah number: plain digits between ornate brackets. The Hafs font's own number ornament comes out reversed on Android 9 and older
                const [x, num] = t.split(/ (?=[٠-٩]+$)/);
                return <Text key={k} onPress={() => onAyah(k)} onLongPress={() => onShare(k)} style={k === cur && st.hl}>{x}{num && <Text style={st.anum}>{`\u00A0﴿${num}﴾`}</Text>} </Text>;
              })}
            </Text>
          </View>
        ))}
      </ScrollView>
      {more && (
        <Pressable style={st.more} onPress={() => sv.current?.scrollTo({ y: view.current.y + view.current.h * 0.8, animated: true })}>
          <MaterialIcons name="keyboard-double-arrow-down" size={26} color={C.on} />
        </Pressable>
      )}
    </View>
  );
}

// المداومة: local date key, d days ago
const dayKey = (d = 0) => { const t = new Date(Date.now() - d * 864e5); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
// Khatma plan: finish the mushaf in kh.days days from kh.start; kh.pages = pages marked «تم» since then. The ward is made of
// whole quarters of a hizb (pages past 240 days): 30 days is a juz a day. What is left is shared over the days left
// (a missed day spreads over the days after it); the last day takes the rest.
const khPlan = (kh, todayPages) => {
  const before = kh.pages.filter((p) => !todayPages.includes(p)), day = Math.round((new Date(dayKey()) - new Date(kh.start)) / 864e5) + 1;
  const U = kh.days > Q.qs.length ? START : Q.qs, N = Q.pages.length, end = (u) => (u < U.length ? pageOf(U[u] - 1) : N - 1); // unit u: its first ayah U[u], its last page
  let u = 0; while (u < U.length && Array.from({ length: end(u + 1) - pageOf(U[u]) + 1 }, (_, i) => pageOf(U[u]) + i).every((p) => before.includes(p))) u++;
  const left = U.length - u, daysLeft = kh.days - day + 1, k = Math.min(left, daysLeft > 1 ? Math.max(1, Math.ceil((left - U.length % kh.days) / daysLeft)) : left);
  const from = u < U.length ? pageOf(U[u]) : N - 1, to = end(u + k), juz = U === Q.qs && u % 8 === 0 && k === 8 ? u / 8 + 1 : 0;
  return { day, from, to, k: U[u], juz, goal: Math.max(1, to - from + 1 - before.filter((p) => p >= from && p <= to).length), done: u >= U.length };
};
const DAYS = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
// Last 7 days: percent of the daily page goal that was read (distinct pages opened that day).
function WeekChart({ read, goal }) {
  return (
    <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-end', height: 130, marginTop: 8 }}>
      {[6, 5, 4, 3, 2, 1, 0].map((d) => {
        const pct = Math.round((100 * (read[dayKey(d)] || []).length) / Math.max(1, goal)); // may exceed 100%
        return (
          <View key={d} style={{ alignItems: 'center', flex: 1 }}>
            <Text style={{ fontSize: 11, color: C.text }}>{ar(pct)}٪</Text>
            <View style={{ width: 22, height: 80, justifyContent: 'flex-end', backgroundColor: C.soft, borderRadius: 4, overflow: 'hidden' }}>
              <View style={{ height: `${Math.min(100, pct)}%`, backgroundColor: pct >= 100 ? C.accent : C.line }} />
            </View>
            <Text style={{ fontSize: 13, color: d === 0 ? C.red : C.text, fontWeight: d === 0 ? 'bold' : 'normal' }}>{DAYS[new Date(Date.now() - d * 864e5).getDay()]}</Text>
          </View>
        );
      })}
    </View>
  );
}

const APP_LINK = 'https://play.google.com/store/apps/details?id=com.quran_kareem_daily';
// Text of ayah k with tashkeel (from the mushaf lines), without its end-of-ayah number.
const ayahText = (k, keep) => Q.pages[ALL[k].page].flatMap((l) => (Array.isArray(l) ? l.filter((x) => x[0] === k).map((x) => x[1]) : [])).join(' ').replace(/\s*[٠-٩]+$/, keep ? '$&' : '');
const shareMessage = (from, to) => {
  const parts = []; for (let k = from; k <= to; k++) parts.push(`${ayahText(k)} (${ar(ALL[k].a)})`);
  const { s, a } = ALL[from], ref = from === to ? ar(a) : `${ar(a)}-${ar(ALL[to].a)}`;
  return `﴿${parts.join(' ')}﴾\n[${Q.surahs[s - 1][0]}: ${ref}]\n\nحمّل تطبيق القرآن الكريم يوميًا:\n${APP_LINK}`;
};

// Tafsir: Al-Muyassar is bundled (offline); the others are fetched per page from api.quran.com.
const TAFSIRS = [[16, 'التفسير الميسر'], [91, 'تفسير السعدي'], [14, 'تفسير ابن كثير'], [94, 'تفسير البغوي'], [93, 'التفسير الوسيط (طنطاوي)'], [90, 'تفسير القرطبي'], [15, 'تفسير الطبري']];
const stripHtml = (h) => (h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const tafsirApi = (path) => fetch('https://api.quran.com/api/v4/tafsirs/' + path).then((r) => r.json());
function Tafsir({ n, id, onClose }) {
  const first = START[n - 1], last = (START[n] ?? ALL.length) - 1;
  const [rows, setRows] = useState(null); // [{ ks: [ayah indexes], text }]; an ayah without its own text is explained with the previous one
  const [err, setErr] = useState(false);
  useEffect(() => {
    let live = true;
    const build = (get) => { const g = []; for (let k = first; k <= last; k++) { const t = get(k); if (t || !g.length) g.push({ ks: [k], text: t }); else g[g.length - 1].ks.push(k); } return g; };
    (async () => {
      if (id === 16) {
        const M = require('./tafsir-muyassar.json'); let f = first; while (f > 0 && !M[f]) f--;
        return setRows(build((k) => (k === first ? M[f] : M[k])));
      }
      const ck = `${id}-${masr ? 'm' : tajweed ? '' : 'a'}${n}`, cached = readCache('tafsir', ck); // every tafsir page the user opens is kept on the device
      if (cached) return setRows(cached);
      const by = {};
      for (let mp = ALL[first].page + 1; mp <= ALL[last].page + 1; mp++) for (let pg = 1; pg; ) { const d = await tafsirApi(`${id}/by_page/${mp}?per_page=50&page=${pg}`); d.tafsirs.forEach((t) => { by[t.verse_key] = stripHtml(t.text); }); pg = d.pagination?.next_page; } // by the Madina pages its ayahs are on
      const key = (k) => `${ALL[k].s}:${ALL[k].a}`;
      if (!by[key(first)]) by[key(first)] = stripHtml((await tafsirApi(`${id}/by_ayah/${key(first)}`)).tafsir?.text);
      const built = build((k) => by[key(k)]); writeCache('tafsir', ck, built);
      if (live) setRows(built);
    })().catch((e) => { console.warn(e); if (live) setErr(true); });
    return () => { live = false; };
  }, [n, id]);
  return (
    <SafeAreaProvider><SafeAreaView style={st.modal}>
      <View style={[st.bar, { alignItems: 'center' }]}>
        <Text style={[st.barTxt, { flex: 1, textAlign: 'right' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{TAFSIRS.find((t) => t[0] === id)?.[1]} - صفحة {ar(n)}</Text>
        <Pressable style={st.barBtn} onPress={onClose}><MaterialIcons name="close" size={22} color={C.on} /><Text style={st.barTxt}>إخفاء التفسير</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={st.sheet}>
        {err && <Text style={[st.rowTxt, { textAlign: 'center' }]}>تعذر تحميل التفسير، تأكد من الاتصال بالإنترنت</Text>}
        {!rows && !err && <Text style={[st.rowTxt, { textAlign: 'center' }]}>جاري تحميل التفسير…</Text>}
        {rows?.map((g) => (
          <View key={g.ks[0]} style={{ marginBottom: 18 }}>
            <Text style={[st.qline, { fontSize: 21, lineHeight: 44, textAlign: 'right', color: C.title }]}>{g.ks.map((k) => <Text key={k}>{ayahText(k)}<Text style={st.anum}>{` ﴿${ar(ALL[k].a)}﴾ `}</Text></Text>)}</Text>
            <Text maxFontSizeMultiplier={0} style={{ fontSize: 17, lineHeight: 30, textAlign: 'right', color: C.text, writingDirection: 'rtl' }}>{g.text}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView></SafeAreaProvider>
  );
}

// «مصحف مصر» page: the picture (the lines inside the printed frame, CROP in pixels of the 800 x 1100 page; its paper is
// transparent, so it takes the page colour), as large as fits without stretching, with a tap box over each ayah
// (tap: select, long press: share).
// Dark theme: the picture's colours are inverted (hue kept), so the page is dark with light text.
const CROP = { x: 92, y: 84, w: 614, h: 933 };
function PicPage({ n, cur, onAyah, onShare, onDrawn }) {
  const [uri, setUri] = useState(null), [box, setBox] = useState(null), [failed, setFailed] = useState(false), [round, setRound] = useState(0);
  useEffect(() => { let live = true; setFailed(false); MASR.pagePic(n).then((u) => live && setUri(u)).catch((e) => { console.warn(e); if (live) setFailed(true); }); return () => { live = false; }; }, [n, round]);
  const sc = box && Math.min(box.w / CROP.w, box.h / CROP.h), w = sc * 800, h = sc * 1100, u = (v, d) => (v * d) / 1000;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {!uri && <Text style={{ textAlign: 'center', fontSize: 12, color: failed ? C.red : C.btn2 }}>{failed ? 'تعذر تحميل الصفحة، تأكد من الاتصال بالإنترنت' : 'جاري تحميل الصفحة…'}</Text>}
      {!uri && failed && <Pressable onPress={() => setRound(round + 1)} style={{ marginTop: 6, paddingHorizontal: 14, paddingVertical: 4, borderRadius: 12, backgroundColor: C.accent }}><Text style={{ color: C.onAccent, fontSize: 12, fontWeight: 'bold' }}>إعادة المحاولة</Text></Pressable>}
      {uri && box && <View style={{ width: CROP.w * sc, height: CROP.h * sc, overflow: 'hidden' }}>
        <View style={{ filter: C === THEMES.dark ? 'invert(1) hue-rotate(180deg)' : undefined }}><Image source={{ uri }} style={{ width: CROP.w * sc, height: CROP.h * sc }} onLoad={onDrawn} /></View>
        <View style={{ position: 'absolute', left: -CROP.x * sc, top: -CROP.y * sc, width: w, height: h }}>
        {MASR.BOXES[n - 1].map(([k, x, y, bw, bh], i) => <Pressable key={i} onPress={() => onAyah?.(k)} onLongPress={() => onShare?.(k)}
          style={{ position: 'absolute', left: u(x, w), top: u(y, h), width: u(bw, w), height: u(bh, h), backgroundColor: k === cur ? C.hl + '99' : undefined }} />)}
      </View></View>}
    </View>
  );
}
// Large-text lines of «مصحف مصر» page n, in the shape of the Madina lines: its ayahs, a surah header where one starts.
const flowLines = (n) => { const out = []; for (let k = START[n - 1]; k < (START[n] ?? ALL.length); k++) { if (ALL[k].a === 1) out.push('h' + ALL[k].s); out.push([[k, `${ayahText(k)} ${ar(ALL[k].a)}`]]); } return out; };

function Page({ lines, n, width, height, fit, cur, onAyah, onShare }) {
  return (
    <View style={[st.page, fit && st.pageFit, { width, height }]}>
      <PageHead n={n} />
      {fit && masr ? <PicPage n={n} cur={cur} onAyah={onAyah} onShare={onShare} /> : fit ? <MushafLines n={n} lines={tajweed ? flowLines(n) : lines} cur={cur} onAyah={onAyah} onShare={onShare} /> : <FlowText lines={masr || tajweed ? flowLines(n) : lines} cur={cur} onAyah={onAyah} onShare={onShare} />}
      <Text style={[st.num, fit && st.noLine]}>{ar(n)}</Text>
    </View>
  );
}

// Progress ring without an SVG library: each half of the circle is a half-coloured ring turning inside a half-width window.
function Ring({ p, size = 34, w = 3, color, children }) {
  const half = (left, deg) => (
    <View style={{ position: 'absolute', top: 0, left: left ? 0 : size / 2, width: size / 2, height: size, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', top: 0, left: left ? 0 : -size / 2, width: size, height: size, borderRadius: size / 2, borderWidth: w, borderColor: 'transparent',
        ...(left ? { borderBottomColor: color, borderLeftColor: color } : { borderTopColor: color, borderRightColor: color }), transform: [{ rotate: `${deg}deg` }] }} />
    </View>);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: w, borderColor: C.line }} />
      {half(false, -135 + 360 * Math.min(p, 0.5))}{half(true, -135 + 360 * Math.max(0, p - 0.5))}
      {children}
    </View>);
}

const Card = ({ t, right, children }) => <View style={st.card}><View style={st.field}><Text style={st.cardT}>{t}</Text>{right}</View>{children}</View>; // a settings group
const Btn = ({ t, on, style, sel, one }) => <Pressable onPress={safe(on)} style={[st.btn, style, sel === false && st.btn2]}><Text style={[st.btnTxt, one && { fontSize: 14 }]} {...(one && { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 })}>{t}</Text></Pressable>; // sel: an option of a toggle, chosen (dark) or not; one: kept on one line (shrinks to fit)
// The status bar, drawn again only when the theme changes: every redraw of StatusBar re-sends its style to Android, and the
// app redraws twice a second (audio status), which on some phones makes the bar flicker.
const Bar = memo(function Bar({ dark }) { return <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={C.bg} />; });
const NAMES = { menu: 'الفهرس', search: 'البحث', share: 'مشاركة', counter: 'تم', mark: 'علامة', 'menu-book': 'التفسير', settings: 'الإعدادات', palette: 'التجويد' }; // shown under the top-bar icons
const Lbl = ({ t, children }) => <View style={{ alignItems: 'center' }}>{children}<Text style={st.lbl} maxFontSizeMultiplier={1}>{t}</Text></View>; // a player button with its name under it
const Ico = ({ n, on, style, size = 24, r }) => <Pressable ref={r} onPress={safe(on)} style={[st.btn, style]}><MaterialIcons name={n} size={size} color={C.on} /></Pressable>;
function Num({ label, v, set, max = 999, min = 1, step = 1, fmt }) { // fmt: shows fmt(v) instead of an input, and the arrows wrap around
  const [typed, setTyped] = useState(null); // the text while it is being typed: only a number in range is taken, the rest waits
  const type = (x) => { setTyped(x); const n = parseInt(x.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)), 10); if (n >= min && n <= max) set(n); };
  return (
  <View style={st.field}><Text style={[st.rowTxt, { flex: 1, textAlign: 'right' }]}>{label}</Text>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Ico n="keyboard-arrow-down" style={st.step} on={() => set(fmt ? (v - step + max + step) % (max + step) : Math.max(min, v - step))} />
      {fmt ? <Text style={st.input}>{fmt(v)}</Text> : <TextInput style={st.input} keyboardType="numeric" value={typed ?? ar(v)} onFocus={() => setTyped('')} onChangeText={type} onBlur={() => setTyped(null)} onSubmitEditing={() => setTyped(null)} />}
      <Ico n="keyboard-arrow-up" style={st.step} on={() => set(fmt ? (v + step) % (max + step) : Math.min(max, v + step))} />
    </View></View>
  );
}

// Tutorial on the live app (first launch, and «شرح التطبيق» in the settings): each step points at a button. [button, title, text]
const TOUR = [
  [null, 'مرحبًا بك', 'جولة قصيرة في أزرار التطبيق.'],
  ['menu', 'الفهرس', 'انتقل لأي سورة أو جزء أو صفحة، وفيه علاماتك المرجعية.'],
  ['search', 'البحث', 'ابحث بكلمة من آية أو باسم سورة.'],
  ['counter', 'تم', 'اضغطه بعد قراءة الصفحة لتُحسب من هدف اليوم.'],
  ['mark', 'علامة', 'احفظ الآية علامةَ قراءة أو حفظ أو ملاحظة.'],
  ['palette', 'التجويد', 'تلوين أحكام التجويد في الصفحة. اضغط مطوّلًا لمعاني الألوان.'],
  ['settings', 'الإعدادات', 'شكل المصحف، والهدف اليومي، وخطة الختمة، والتنبيهات.'],
  [null, 'الصفحة', 'اسحب لتقليب الصفحات. اضغط على آية لتحديدها، واضغط مطوّلًا لمشاركتها.'],
  ['player', 'التلاوة', 'اختر القارئ، وشغّل من الآية المحددة، وكرّر للحفظ. ويمكنك إعادة هذا الشرح من «الإعدادات».'],
];
const AUDIO_STEPS = ['player']; // need the audio bar up
function Tour({ step, setStep, spots, onDone }) {
  const root = useRef(), [box, setBox] = useState({ height: 0 }), [hole, setHole] = useState(null);
  const [id, title, text] = TOUR[step], last = step === TOUR.length - 1;
  useEffect(() => { // measured after the audio bar has had time to slide up
    setHole(null);
    const t = setTimeout(() => root.current?.measureInWindow((ox, oy) => spots.current[id]?.measureInWindow((x, y, w, h) => setHole({ x: x - ox - 4, y: y - oy - 4, w: w + 8, h: h + 8 }))), 400);
    return () => clearTimeout(t);
  }, [step]);
  const dim = (style) => <View style={[{ position: 'absolute', backgroundColor: 'rgba(0,0,0,0.65)' }, style]} />;
  const at = !id ? { top: '30%' } : !hole ? { opacity: 0 } : hole.y > box.height / 2 ? { bottom: box.height - hole.y + 12 } : { top: hole.y + hole.h + 12 }; // the note goes on the side with more room
  return (
    <View ref={root} style={StyleSheet.absoluteFill} onLayout={(e) => setBox(e.nativeEvent.layout)}>
      {hole ? <>
        {dim({ left: 0, right: 0, top: 0, height: hole.y })}
        {dim({ left: 0, right: 0, top: hole.y + hole.h, bottom: 0 })}
        {dim({ left: 0, width: hole.x, top: hole.y, height: hole.h })}
        {dim({ left: hole.x + hole.w, right: 0, top: hole.y, height: hole.h })}
        <View style={[st.tourHole, { left: hole.x, top: hole.y, width: hole.w, height: hole.h }]} />
      </> : dim(StyleSheet.absoluteFill)}
      <View style={[st.tour, at]}>
        <Text style={[st.title, { marginTop: 0 }]}>{title}</Text>
        <Text style={{ fontSize: 16, lineHeight: 27, color: C.text, textAlign: 'right', marginTop: 6 }}>{text}</Text>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginTop: 12 }}>
          <Btn t={last ? 'ابدأ القراءة' : 'التالي'} on={() => (last ? onDone() : setStep(step + 1))} style={{ marginTop: 0 }} />
          {step > 0 && <Btn t="السابق" on={() => setStep(step - 1)} style={[st.btn2, { marginTop: 0 }]} />}
          <View style={{ flex: 1 }} />
          {!last && <Text onPress={onDone} style={{ color: C.accent, fontSize: 14, padding: 6 }}>تخطي</Text>}
          <Text style={{ color: C.btn2, fontSize: 13 }}>{ar(step + 1)}/{ar(TOUR.length)}</Text>
        </View>
      </View>
    </View>
  );
}

export default function Root() { return <Recover><App /></Recover>; }

function App() {
  const [loaded] = useFonts({ AmiriQuran_400Regular, Hafs: require('./assets/fonts/UthmanicHafs.ttf'), SuraNames: require('./assets/fonts/sura_names.ttf') }); // SuraNames: calligraphic surah names (King Fahd Complex, via quran.com): U+E000 is «سورة», U+E001 «الفاتحة» … U+E114 «الناس» (the surah number read as hex)
  const { width, height: winH } = useWindowDimensions();
  const k = Math.min(1, width / 412); // narrow screens: the bars' icons, labels and gaps scale down with the width
  const pb = [st.pbtn, { paddingHorizontal: 9 * k }];
  const [modal, setModal] = useState(null); // 'index' | 'settings' | 'repeat'
  const [cfg, setCfg] = useState(() => { const c = { ...DEFAULT, ...loadSettings() }; if (c.bookmark != null) { c.marks = [{ k: (c.ed === 'masr' ? MASR.START : START_MD)[c.bookmark], t: 'read', d: Date.now() }]; delete c.bookmark; } c.times = [...c.times].sort((a, b) => a[0] * 60 + a[1] - b[0] * 60 - b[1]); return RECITERS.some((r) => r.subfolder === c.reciter) ? c : { ...c, reciter: DEFAULT.reciter }; });
  const [rep, setRep] = useState({ fs: 1, fa: 1, ts: 1, ta: 7, ayah: 1, range: 1 });
  // Reciter downloads, one at a time in the order they were asked for. cfg.dlp keeps how far each started one got
  // (it survives a pause or closing the app); cfg.downloaded marks the finished ones.
  const [queue, setQueue] = useState([]); // folders waiting; the first one is downloading
  const [prog, setProg] = useState({}); // live progress 0..1 of the one downloading
  const running = useRef(null);
  const [listH, setListH] = useState(0);
  const vert = cfg.turn === 'v'; // pages turn downwards instead of sideways
  const [rq, setRq] = useState(''); // reciter search text
  const [sq, setSq] = useState(null); // ayah search text; null: the search bar is closed
  const [found, setFound] = useState(null); // ayah search results (ayah indexes)
  const [tp, setTp] = useState(null); // the reminder time being picked: { h, m, done }
  const [khDays, setKhDays] = useState(30), [tfOpen, setTfOpen] = useState(false);
  const [itab, setItab] = useState('s'); // index tab: 's' surah by name | 'p' page by number | 'm' bookmarks
  const [markAt, setMarkAt] = useState(null); // ayah being bookmarked (the bookmark sheet is open)
  const [note, setNote] = useState(null); // note text while «ملاحظة» is being written
  const [iq, setIq] = useState(''); // what is typed in the index
  const [shot, setShot] = useState(null); // page number being drawn off-screen for the share button
  const shotRef = useRef(), shots = useRef([]); // the pictures taken so far
  const spots = useRef({}); // buttons the tutorial points at
  const spot = (id) => (r) => { spots.current[id] = r; };
  const tutAudio = useRef(null); // whether the audio bar was up before the tutorial raised it
  applyTheme(cfg.theme);
  applyEdition(cfg.ed, cfg.tj); setFontSet(tajweed, cfg.theme === 'dark');
  const [tut, setTut] = useState(cfg.tutorial ? null : 0); // tutorial step; shown on the first launch
  const [fdl, setFdl] = useState(null); // whole-mushaf font download progress 0..1
  const fcancel = useRef(false);
  const [mdl, setMdl] = useState(null); // «مصحف مصر» pages download progress 0..1
  const [share, setShare] = useState(null); // { from, to }: ayah range being shared (long press on an ayah)
  const [pick, setPick] = useState(null); // 'fs' | 'ts': which surah the picker sets
  const cancel = useRef(false);
  const tracks = useRef([]);
  const cont = useRef(null); // set while playing surah by surah (not a repeat range)
  const list = useRef();
  const page = useRef(ALL[cfg.at ?? cfg.last] ? pageOf(cfg.at ?? cfg.last) : 0); // opens on the last page seen
  const [gen, setGen] = useState(0);
  const pl = useAudioPlaylist({ updateInterval: 500 + gen % 2 }); // gen: makes a new native player after an error (see failAt)
  const status = useAudioPlaylistStatus(pl);
  // Surah-file reciters (see player.js): the playlist holds whole surahs, so the step being read (seg) is tracked here.
  const [seg, setSeg] = useState(0);
  const segR = useRef(0), hold = useRef(0), timer = useRef(); // hold: status updates are ignored until a seek has settled
  const timed = tracks.current[0]?.t1 != null;
  const pos = timed ? seg : status.currentIndex; // index of the step being read in tracks.current
  const cur = status.trackCount ? tracks.current[pos]?.k : null;
  const barH = useRef(new Animated.Value(cfg.audio ? 74 : 0)).current;
  useEffect(() => { if (vert && listH) list.current?.scrollToIndex({ index: page.current, animated: false }); }, [listH]); // vertical pages: a bar opening or closing changes every page's offset
  useEffect(() => { Animated.timing(barH, { toValue: cfg.audio ? 74 : 0, duration: 300, useNativeDriver: false }).start(); }, [cfg.audio]);
  const update = (c) => setCfg((o) => { const n = { ...o, ...c }; saveSettings(n); return n; });
  // المداومة: opening the mushaf counts the day in the streak; every page opened counts toward the daily goal.
  // المداومة: opening the mushaf counts the day in the streak; a page counts toward the daily goal only when the
  // user taps the green "تم" tab on it (tapping again un-marks it).
  const [pg, setPg] = useState(0); // current page index, for the "تم" tab
  const visit = (p) => { setPg(p); setCfg((o) => {
    const today = dayKey(); // at: first ayah of the page, so the app reopens here (in either edition)
    const n = { ...o, at: START[p], ...(o.streakDay !== today && { streakDay: today, streak: o.streakDay === dayKey(1) ? (o.streak || 0) + 1 : 1 }) };
    saveSettings(n); return n;
  }); };
  const toggleRead = (p) => setCfg((o) => {
    const today = dayKey(), pages = o.read?.[today] || [];
    const read = {}; for (let d = 1; d < 8; d++) if (o.read?.[dayKey(d)]) read[dayKey(d)] = o.read[dayKey(d)];
    read[today] = pages.includes(p) ? pages.filter((x) => x !== p) : [...pages, p];
    const kh = o.kh && { ...o.kh, pages: read[today].includes(p) ? [...new Set([...o.kh.pages, p])] : o.kh.pages.filter((x) => x !== p) };
    const n = { ...o, read, ...(kh && { kh }) }; saveSettings(n); return n;
  });
  const readToday = (cfg.read?.[dayKey()] || []).includes(pg);
  const onDone = safe(() => { // "تم": count the page, a light celebration buzz
    const count = (cfg.read?.[dayKey()] || []).length;
    toggleRead(pg);
    if (readToday) return; // un-marking: nothing else
    Vibration.vibrate(count + 1 === cfg.goal ? [0, 40, 80, 40, 80, 90] : [0, 35, 70, 35]); // longer when the daily goal is reached
  });
  useEffect(() => { visit(page.current); }, []);
  const kp = cfg.kh && khPlan(cfg.kh, cfg.read?.[dayKey()] || []);
  useEffect(() => { if (kp && kp.goal !== cfg.goal) update({ goal: kp.goal }); }, [kp?.goal]); // the khatma sets the daily goal
  const wardTxt = () => (kp.done ? 'تمت الختمة، تقبّل الله منك' : `${kp.juz ? `الجزء ${juzName(kp.juz)}` : `من ${Q.surahs[ALL[kp.k].s - 1][0]} آية ${ar(ALL[kp.k].a)}`}\nمن صفحة ${ar(kp.from + 1)} إلى صفحة ${ar(kp.to + 1)}`);
  const goWard = () => { update({ last: kp.k }); go(kp.from + 1); };
  const khWard = () => Alert.alert('ورد اليوم', wardTxt(), [{ text: 'إغلاق' }, ...(kp.done ? [] : [{ text: 'اذهب', onPress: goWard }])]);
  // Reminders: rebuilt on every app open, on coming back to the app (it may have waited in the background since another
  // day) and when pages are marked «تم»; once today's goal is reached, today's remaining reminders are dropped.
  // The reminder day runs 04:00 → 04:00 (reminders.js), so before 04:00 the pages marked yesterday count too.
  const goalDone = () => [dayKey(), ...(new Date().getHours() < 4 ? [dayKey(1)] : [])].reduce((n, d) => n + (cfg.read?.[d] || []).length, 0) >= cfg.goal;
  const doneToday = goalDone();
  useEffect(() => { // waits for the tutorial to finish, so the notification permission prompt does not cover it
    if (!cfg.tutorial) return;
    const set = (ask) => setReminders(cfg.reminders, cfg.times, goalDone(), ask).catch((e) => console.warn(e));
    const t = setTimeout(() => set(true), 800), sub = AppState.addEventListener('change', (s) => s === 'active' && set(false));
    return () => { clearTimeout(t); sub.remove(); };
  }, [cfg.reminders, cfg.times, cfg.tutorial, doneToday]);
  useEffect(() => { const t = setTimeout(refreshWidget, 500); return () => clearTimeout(t); }, [cfg.read, cfg.goal, cfg.streak, cfg.theme]); // keep the home-screen widget in sync
  const mark = cur ?? cfg.last; // highlighted ayah: the one playing, else the last one tapped/played

  useEffect(safe(() => {
    if (cur == null) return;
    const p = pageOf(cur);
    if (p !== page.current) { page.current = p; visit(p); list.current?.scrollToIndex({ index: p, animated: true }); }
    update({ last: cur });
    const { s, a } = ALL[cur];
    pl.updateLockScreenMetadata({ title: `${Q.surahs[s - 1][0]} - آية ${ar(a)}`, artist: reciterOf(cfg.reciter).name });
  }), [cur]);

  // Feedback while audio is on its way: want = the user asked for audio; wait: 0 nothing to show, 1 loading (spinner on
  // the play button), 2 still no sound after 10 s (message + retry above the bar).
  const [want, setWant] = useState(false);
  const [wait, setWait] = useState(0);
  const [moving, setMoving] = useState(false); // the playback position changed in the last 1.5 s
  useEffect(() => { if (!status.currentTime) return; setMoving(true); const t = setTimeout(() => setMoving(false), 1500); return () => clearTimeout(t); }, [status.currentTime]);
  const going = status.playing && (moving || (status.isLoaded && !status.isBuffering)); // sound is really coming out
  const loading = want && status.trackCount > 0 && !going && (status.isBuffering || !status.isLoaded);
  useEffect(() => { if (!want || going) setWait(0); }, [want, going]);
  useEffect(() => { // short gaps between ayahs show nothing: the spinner comes after 0.5 s (at once on pressing play)
    if (!want || going || !(loading || wait)) return;
    const a = setTimeout(() => setWait((w) => w || 1), 500), b = setTimeout(() => setWait(2), 10000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [want, going, loading, wait]);
  // A file that fails to load (network) leaves the Android player dead: expo-audio never prepares it again, so play
  // did nothing until the app was restarted. On an error a new player is made and the retry message shows at once;
  // failAt = the step to go on from.
  const failAt = useRef(null);
  useEffect(() => {
    const sub = pl.addListener('playlistStatusUpdate', (s) => { if (!s.error) return; failAt.current = tracks.current[0]?.t1 != null ? segR.current : s.currentIndex; setGen((g) => g + 1); setWait(2); });
    return () => sub.remove();
  }, [pl]);
  const ask = () => { setWant(true); setWait(1); };
  const stop = () => { pl.pause(); pl.clear(); tracks.current = []; cont.current = null; setWant(false); };
  const start = (t) => { // load and play the tracks t
    clearTimeout(timer.current);
    if (!t.length) { stop(); return alert('هذه السورة غير متوفرة بصوت هذا القارئ'); }
    tracks.current = t; failAt.current = null; segR.current = 0; setSeg(0); hold.current = Infinity; ask();
    startPlaylist(pl, t, Q.surahs[ALL[t[0].k].s - 1][0]).then(() => { pl.playbackRate = cfg.rate; }).catch((e) => console.warn(e)).finally(() => { hold.current = Date.now() + 400; });
  };
  const play = (from, to, ayahRep, rangeRep) => start(toTracks(cfg.reciter, buildSteps(from, to, ayahRep, rangeRep)));
  const playFrom = safe((k) => { // from ayah k to the end of its surah; the effects below move to the next surah
    const { s, a } = ALL[k];
    const end = surahEnd(k);
    setRep((r) => ({ ...r, fs: s, fa: a, ts: s, ta: ALL[end].a }));
    cont.current = { rep: Math.max(1, rep.ayah) };
    play(k, end, cont.current.rep, 1);
  });
  const jump = (i) => { // surah files: move to step i by seeking
    const t = tracks.current[i];
    hold.current = Infinity; segR.current = i; setSeg(i);
    if (pl.currentIndex !== t.f) pl.skipTo(t.f);
    pl.seekTo(t.t0 / 1000).catch(() => {}).then(() => { hold.current = Date.now() + 400; });
  };
  const next = (k) => { // continuous reading: the surah after ayah k's (after An-Nas: Al-Fatiha), skipping surahs this reciter lacks
    let n = (surahEnd(k) + 1) % ALL.length;
    while (!hasSurah(cfg.reciter, ALL[n].s)) n = (surahEnd(n) + 1) % ALL.length;
    playFrom(n);
  };

  useEffect(safe(() => { // ayah files: when the last ayah finishes, play the next surah (a repeat range just ends)
    const last = tracks.current.length - 1;
    if (!timed && status.didJustFinish && status.currentIndex === last) cont.current ? next(tracks.current[last].k) : stop();
  }), [status.didJustFinish]);

  useEffect(safe(() => { // surah files: at the end of the step's part of the file, go on to the next step
    clearTimeout(timer.current);
    const tr = tracks.current[seg];
    if (!timed || !tr || !status.trackCount || Date.now() < hold.current) return;
    if (status.currentIndex !== tr.f) { // the player moved to another surah by itself (end of the file, lock-screen buttons): follow it
      const i = tracks.current.findIndex((t) => t.f === status.currentIndex);
      return i < 0 ? undefined : jump(i);
    }
    const left = status.didJustFinish ? 0 : tr.t1 - status.currentTime * 1000;
    if (left > 700 || !(status.playing || status.didJustFinish)) return;
    timer.current = setTimeout(safe(() => { // status arrives every 500 ms; the timer makes the step change on time
      if (segR.current !== seg) return;
      const nx = tracks.current[seg + 1];
      if (!nx) return cont.current ? next(tr.k) : stop();
      if (nx.f === tr.f && nx.t0 === tr.t1) { segR.current = seg + 1; setSeg(seg + 1); } // the next ayah follows in the file: just keep playing
      else { jump(seg + 1); pl.play(); }
    }), Math.max(0, left) / cfg.rate);
  }), [status.currentTime, status.currentIndex, status.didJustFinish, status.playing, seg]);

  useEffect(safe(() => { // reciter changed while a playlist is loaded: restart the current ayah right away in the new voice
    const t = tracks.current.slice(pos).filter((x) => !x.b);
    if (status.trackCount && t.length) start(toTracks(cfg.reciter, t));
  }), [cfg.reciter]);

  useEffect(() => {
    const f = queue[0];
    if (!f || running.current) return;
    running.current = f; cancel.current = false;
    let pc = -1, ok = false;
    downloadAll(f, (x) => {
      setProg((o) => ({ ...o, [f]: x }));
      if (Math.floor(x * 100) !== pc) { pc = Math.floor(x * 100); setCfg((o) => { const n = { ...o, dlp: { ...o.dlp, [f]: x } }; saveSettings(n); return n; }); }
    }, () => cancel.current)
      .then((r) => { ok = r; if (r) setCfg((o) => { const dlp = { ...o.dlp }; delete dlp[f]; const n = { ...o, dlp, downloaded: { ...o.downloaded, [f]: true } }; saveSettings(n); return n; }); })
      .catch((e) => { console.warn(e); ok = true; alert('توقف التحميل، تأكد من الاتصال بالإنترنت ثم اضغط «كمّل»'); })
      .finally(() => { running.current = null; setQueue((q) => (ok ? q.filter((x) => x !== f) : [...q])); }); // paused: already out of the queue
  }, [queue]);
  useKeepAwake(); // the screen stays on while the app is open, as with a printed mushaf in hand
  const wifi = Network.useNetworkState().type === Network.NetworkStateType.WIFI, auto = useRef(false), offKey = cfg.tj ? 'offline4' : 'offline1' // the font set on screen is the one kept on the phone
  useEffect(() => { // the whole mushaf downloads by itself on Wi-Fi, and an automatic download stops off it
    if (!loaded) return;
    if (!wifi) { if (auto.current) fcancel.current = true; return; }
    if (fdl == null && mdl == null && !(cfg.ed === 'masr' ? cfg.masr2 : cfg[offKey])) (cfg.ed === 'masr' ? getMasr : downloadMushaf)(true);
  }, [loaded, wifi, cfg.ed, cfg.tj]);
  if (!loaded) return null;
  const go = safe((p) => { setModal(null); page.current = p - 1; visit(p - 1); list.current.scrollToIndex({ index: p - 1, animated: false }); });
  // Tapping an ayah selects it. It never starts audio: while the reciter is reading it moves him to that ayah,
  // otherwise the loaded playlist is dropped so the play button starts from the selected ayah.
  const goPage = () => {
    const p = parseInt(iq.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)), 10);
    if (p >= 1 && p <= Q.pages.length) go(p); else alert(`اكتب رقم صفحة من ١ إلى ${ar(Q.pages.length)}`);
  };
  const find = () => { Keyboard.dismiss(); setFound(searchAyahs(sq)); }; // the results already come while typing; «بحث» only puts the keyboard away
  const endFind = () => { setSq(null); setFound(null); };
  const sname = (sq || '').replace(/سور[ةه]/g, '').trim(); // search by surah name too («سورة» itself is in every name)
  const nm = (x) => x.replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ٰ]/g, '');
  const sfound = found && sname.length > 1 ? SURAHS.filter((x) => nm(x.name).includes(nm(sname))) : []; // part of the name, spelling-tolerant
  const tourStep = (i) => { // the audio steps raise the audio bar; it goes back as it was when the tour ends
    if (tutAudio.current == null) tutAudio.current = cfg.audio;
    if (AUDIO_STEPS.includes(TOUR[i][0]) && !cfg.audio) update({ audio: true });
    setTut(i);
  };
  const endTour = () => { update({ tutorial: true, ...(tutAudio.current != null && { audio: tutAudio.current }) }); tutAudio.current = null; setTut(null); };
  const onAyah = safe((k) => {
    update({ last: k });
    if (status.playing) playFrom(k);
    else if (status.trackCount) stop();
  });
  const reload = () => { // load again from the step being read (retry after the audio failed to come)
    const t = tracks.current.slice(failAt.current ?? pos).filter((x) => !x.b);
    if (t.length) start(toTracks(cfg.reciter, t)); else playFrom(cfg.last ?? START[page.current]);
  };
  const onPlay = safe(() => {
    if (wait === 2 || failAt.current != null) return reload();
    if (status.playing || wait) { pl.pause(); return setWant(false); } // also cancels a loading that takes too long
    if (status.trackCount && cur != null && pageOf(cur) === page.current) { pl.play(); ask(); } else playFrom(cfg.last != null && pageOf(cfg.last) === page.current ? cfg.last : START[page.current]);
  });
  const playRange = safe(() => {
    const from = indexOf(rep.fs, rep.fa), to = indexOf(rep.ts, rep.ta);
    if (from < 0 || to < from) return alert('نطاق الآيات غير صحيح');
    setModal(null); cont.current = null; play(from, to, Math.max(1, rep.ayah), Math.max(1, rep.range));
  });
  const setRate = (r) => { pl.playbackRate = r; update({ rate: r }); }; // playback speed, kept for the next playlists too
  const toggleAudio = () => update({ audio: !cfg.audio }); // shows/hides the audio bar only; playback is not touched
  const skip = (d) => { // next/previous ayah; if it is not in the playlist, start playing from it
    const k = ((cur ?? START[page.current]) + d + ALL.length) % ALL.length;
    const i = tracks.current.findIndex((t, j) => t.k === k && (d > 0 ? j > pos : j < pos));
    if (cur == null || i < 0) playFrom(k); else if (timed) jump(i); else pl.skipTo(i);
  };
  // Share button: pictures of the two facing pages, as in an open mushaf (3 and 4), in one message. Each is the page alone - no
  // bars, buttons or labels - shaped like the phone's screen and at least 1080 px wide. The pages are drawn off-screen one after
  // the other (at the end of this file), captured, then handed together to the share sheet.
  const sharePage = safe(async () => {
    if (shot) return;
    const n = page.current + 1 - (page.current % 2); // the odd page of the pair
    try { await Promise.all([n, n + 1].map((p) => (masr ? MASR.pagePic(p) : loadPageFont(p)))); } catch { return alert('تعذر تجهيز صورة الصفحة، تأكد من الاتصال بالإنترنت'); }
    shots.current = []; setShot(n);
  });
  const onShot = safe(async () => {
    await new Promise((r) => setTimeout(r, 200)); // let the page be painted
    try {
      shots.current.push(await captureRef(shotRef, { format: 'png', quality: 1, result: 'data-uri' }));
      if (shots.current.length < 2) return setShot(shot + 1);
      setShot(null);
      // loaded here: the module does not exist on web. It writes the pictures itself, where other apps may read them
      await require('react-native-share').default.open({ urls: shots.current, filenames: [`page-${shot - 1}.png`, `page-${shot}.png`], type: 'image/png', title: 'مشاركة الصفحتين', useInternalStorage: true, failOnCancel: false });
    } catch (e) { console.warn(e); setShot(null); alert('تعذر إنشاء صورة الصفحة'); }
  });
  const shotScale = Math.max(1, 1080 / (width * PixelRatio.get()));
  const downloadMushaf = async (quiet) => {
    fcancel.current = false; auto.current = quiet === true; setFdl(0);
    try { if (await downloadAllFonts(setFdl, () => fcancel.current)) update({ [offKey]: true }); }
    catch { auto.current || alert('فشل التحميل، تأكد من الاتصال بالإنترنت'); }
    setFdl(null);
  };
  const getMasr = async (quiet) => {
    fcancel.current = false; auto.current = quiet === true; setMdl(0);
    try { if (await MASR.downloadMasr(setMdl, () => fcancel.current)) update({ masr2: true }); }
    catch { auto.current || alert('توقف تحميل صفحات مصحف مصر، تأكد من الاتصال بالإنترنت'); }
    setMdl(null);
  };
  const marks = cfg.marks || [], marked = marks.some((m) => pageOf(m.k) === pg); // bookmarks: [{ k: ayah, t: 'read' | 'hifz' | 'note', note, d: time }], newest first
  const addMark = (t, txt) => { update({ marks: [{ k: markAt, t, ...(txt && { note: txt }), d: Date.now() }, ...marks] }); setMarkAt(null); setNote(null); };
  const setEdition = (e) => { // stays on the same ayahs
    if ((cfg.ed === 'masr') === (e === 'masr')) return;
    const k = START[page.current];
    applyEdition(e, cfg.tj); page.current = pageOf(k); visit(page.current);
    update({ ed: e });
    if (masr && !cfg.masr2 && mdl == null) getMasr();
  };
  const setTj = () => { applyEdition(cfg.ed, !cfg.tj); visit(page.current); update({ tj: !cfg.tj }); }; // stays on the same page number
  const setTimes = (times) => update({ times: [...times].sort((a, b) => a[0] * 60 + a[1] - b[0] * 60 - b[1]) });
  const getReciter = (f) => { if (!queue.includes(f)) { setQueue((q) => [...q, f]); if (cfg.dlp?.[f] == null) update({ dlp: { ...cfg.dlp, [f]: 0 } }); } };
  const pauseReciter = (f) => { setQueue((q) => q.filter((x) => x !== f)); if (running.current === f) cancel.current = true; };
  const clearReciter = (r) => Alert.alert('مسح التحميل', `مسح صوت ${r.name} من الموبايل؟`, [{ text: 'إلغاء', style: 'cancel' }, { text: 'مسح', style: 'destructive', onPress: () => {
    deleteDownload(r.subfolder); const d = { ...cfg.downloaded }; delete d[r.subfolder]; update({ downloaded: d });
  } }]);
  const started = (f) => cfg.downloaded[f] || cfg.dlp?.[f] != null;
  const byName = (a, b) => a.name.localeCompare(b.name, 'ar');
  const reciterList = rq ? searchReciters(RECITERS, rq) : [...RECITERS.filter((r) => started(r.subfolder)).sort(byName), ...RECITERS.filter((r) => !started(r.subfolder))]; // downloaded (or started) first
  const dlControl = (r) => { // download / pause / continue / clear, beside each reciter's name
    const f = r.subfolder, on = queue.includes(f), p = prog[f] ?? cfg.dlp?.[f] ?? 0;
    if (cfg.downloaded[f]) return <Pressable onPress={() => clearReciter(r)} hitSlop={8} style={st.dlClear}><Text style={{ color: C.red, fontSize: 13 }}>مسح</Text></Pressable>;
    if (!on && cfg.dlp?.[f] == null) return <Pressable onPress={() => getReciter(f)} hitSlop={8} style={{ padding: 4 }}><MaterialIcons name="file-download" size={26} color={C.accent} /></Pressable>;
    return (
      <Pressable onPress={() => (on ? pauseReciter(f) : getReciter(f))} hitSlop={8}>
        <Ring p={p} color={on && queue[0] !== f ? C.btn2 : C.accent}><MaterialIcons name={on ? 'pause' : 'play-arrow'} size={18} color={C.accent} /></Ring>
      </Pressable>);
  };

  return (
    <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <Bar dark={cfg.theme === 'dark'} />
      {/* top bar on the page colour: index, search, share on the right; counter, bookmark, tafsir, settings on the left */}
      <View style={st.top}>
        {[[['menu', () => { setIq(''); setModal('index'); }], ['search', () => setSq('')], ['share', sharePage], ...(masr ? [] : [['palette', () => { setTj(); if (!cfg.tj) setModal('tajweed'); }]])],
          [['counter', onDone], ['mark', () => setMarkAt(cfg.last != null && pageOf(cfg.last) === pg ? cfg.last : START[pg])], ['menu-book', () => setModal('tafsir')], ['settings', () => setModal('settings')]]].map((g, gi) => (
          <View key={gi} style={{ flexDirection: 'row-reverse' }}>
            {g.map(([id, on]) => (
              <Pressable key={id} ref={spot(id)} onPress={safe(on)} onLongPress={id === 'counter' && kp ? khWard : id === 'palette' ? () => setModal('tajweed') : undefined} hitSlop={4} style={{ paddingHorizontal: 7 * k, paddingVertical: 4, alignItems: 'center' }}>
                {id === 'mark' ? <MaterialIcons name={marked ? 'bookmark' : 'bookmark-border'} size={24} color={marked ? C.red : C.accent} />
                  : <MaterialIcons name={id === 'counter' ? (readToday ? 'check-circle' : 'task-alt') : id} size={24} color={id === 'palette' && !cfg.tj ? C.btn2 : C.accent} />}
                {id === 'counter' && <View style={st.badge}><Text style={st.badgeTxt} maxFontSizeMultiplier={1}>{ar((cfg.read?.[dayKey()] || []).length)}</Text></View>}
                <Text style={[st.lbl, { color: C.accent }]} maxFontSizeMultiplier={1}>{NAMES[id]}</Text>
              </Pressable>))}
          </View>))}
      </View>
      <View style={{ flex: 1 }}>{/* holds the search panel too: Android scrolls it only inside its parent's bounds */}
        {sq != null && (
          <View style={[st.find, { maxHeight: listH }]}>
            <View style={st.findRow}>
              <TextInput autoFocus style={[st.input, { flex: 1, textAlign: 'right' }]} placeholder="كلمة من آية أو اسم سورة" placeholderTextColor={C.btn2} value={sq} onChangeText={(t) => { setSq(t); setFound(t.trim().length > 1 ? searchAyahs(t) : null); }} returnKeyType="search" onSubmitEditing={find} />
              <Text style={st.findBtn} onPress={find}>بحث</Text>
              <Text style={st.findBtn} onPress={endFind}>إلغاء</Text>
            </View>
            {found && <Text style={st.findCount}>{found.length + sfound.length ? `عدد النتائج: ${ar(found.length + sfound.length)}` : 'لا توجد نتائج'}</Text>}
            {found && <FlatList data={found} keyExtractor={String} keyboardShouldPersistTaps="handled"
              ListHeaderComponent={<>{sfound.map(({ name, i }) => ( // surahs whose name matches, before the ayahs
                <Pressable key={i} style={st.findItem} onPress={() => { endFind(); go(pageOf(FIRST[i]) + 1); }}>
                  <Text style={[st.rowTxt, { textAlign: 'right', fontWeight: 'bold' }]}>{name}</Text>
                  <Text style={st.findRef}>السورة رقم {ar(i + 1)} - صفحة {ar(pageOf(FIRST[i]) + 1)}</Text>
                </Pressable>))}</>}
              renderItem={({ item: i }) => (
              <Pressable style={st.findItem} onPress={() => { endFind(); onAyah(i); go(pageOf(i) + 1); }}>
                <Text style={[st.qline, { fontSize: 19, lineHeight: 36 }]} maxFontSizeMultiplier={0}>{ayahText(i)}</Text>
                <Text style={st.findRef}>{Q.surahs[ALL[i].s - 1][0]} - آية {ar(ALL[i].a)} - صفحة {ar(pageOf(i) + 1)}</Text>
              </Pressable>)} />}
          </View>)}
      {/* pages turn sideways (right to left) or, by a setting, downwards; the vertical list is built again once its height is known */}
      <FlatList ref={list} data={Q.pages} horizontal={!vert} inverted={!vert} pagingEnabled key={width + cfg.mode + cfg.theme + (masr ? 'm' : cfg.tj ? 't' : '') + (vert ? 'v' + (listH > 0) : '')} onLayout={(e) => setListH(e.nativeEvent.layout.height)}
        keyExtractor={(_, i) => String(i)} initialNumToRender={2} windowSize={3} extraData={mark} initialScrollIndex={page.current}
        onMomentumScrollEnd={(e) => { page.current = Math.round(vert ? e.nativeEvent.contentOffset.y / listH : e.nativeEvent.contentOffset.x / width); visit(page.current); }}
        getItemLayout={(_, i) => ({ length: vert ? listH : width, offset: (vert ? listH : width) * i, index: i })}
        renderItem={({ item, index: i }) => <Page lines={item} n={i + 1} width={width} height={listH || undefined} fit={cfg.mode === 'normal'} cur={mark} onAyah={onAyah}
          onShare={(k) => setShare({ from: k, to: k })} />} />
      </View>
      <Animated.View style={{ height: barH }}>{/* the bar sinks when audio is off; the headphones tab stays */}
        <View style={{ flex: 1, overflow: 'hidden' }}><View ref={spot('player')} collapsable={false} style={[st.player, { height: 74 }]}>
        <View style={{ flex: 1, flexDirection: 'row-reverse', justifyContent: 'center', alignItems: 'center', gap: 6 * k }}><>
        <Lbl t=" "><Pressable ref={spot('reciter')} style={[st.rc, { maxWidth: 90 * k }]} onPress={() => { setRq(''); setModal('reciter'); }}>
          <Text style={st.rcTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{reciterOf(cfg.reciter).short}</Text><MaterialIcons name="arrow-drop-up" size={20} color={C.on} />
        </Pressable></Lbl>{/* an empty name line: level with the buttons beside it */}
          <Lbl t="السابقة"><Ico n="skip-next" size={20 * k} style={pb} on={() => skip(-1)} /></Lbl>
          <Lbl t={status.playing ? 'إيقاف' : 'تشغيل'}>{wait === 1 ? <Pressable ref={spot('play')} style={[st.btn, pb]} onPress={onPlay}><ActivityIndicator size="small" color={C.on} /></Pressable>
            : <Ico r={spot('play')} n={status.playing ? "pause" : "play-arrow"} size={20 * k} style={pb} on={onPlay} />}</Lbl>
          <Lbl t="التالية"><Ico n="skip-previous" size={20 * k} style={pb} on={() => skip(1)} /></Lbl>
          <Lbl t="تكرار"><Ico r={spot('repeat')} n="repeat" size={20 * k} style={pb} on={() => setModal("repeat")} /></Lbl>
          <Lbl t="السرعة"><Pressable ref={spot('speed')} style={[st.btn, pb]} onPress={safe(() => setRate(SPEEDS[(SPEEDS.indexOf(cfg.rate) + 1) % SPEEDS.length]))}>
            <View style={{ width: 20 * k, height: Math.round(20 * k), alignItems: 'center', justifyContent: 'center' }}>{/* the size of the icons beside it */}
              <Text style={[st.btnTxt, { fontSize: 15, lineHeight: 20 * k, width: 44 * k, textAlign: 'center' }]} maxFontSizeMultiplier={1}>{ar(cfg.rate).replace('.', '٫')}×</Text></View>
          </Pressable></Lbl>
        </></View>
        </View></View>
        <Pressable ref={spot('hp')} style={st.hp} onPress={toggleAudio}><MaterialIcons name="headset" size={22} color={C.on} /></Pressable>
        {wait === 2 && <View style={st.aerr}>
          <Text style={{ flex: 1, color: C.red, fontSize: 12, textAlign: 'right' }}>تعذر تشغيل الصوت، تأكد من الاتصال بالإنترنت</Text>
          <Pressable onPress={safe(reload)} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: C.accent }}><Text style={{ color: C.onAccent, fontSize: 12, fontWeight: 'bold' }}>إعادة المحاولة</Text></Pressable>
        </View>}
      </Animated.View>

      <Modal visible={modal === 'index'} onRequestClose={() => setModal(null)}>
        <SafeAreaProvider><SafeAreaView style={st.modal}>
          <View style={{ flexDirection: 'row-reverse', gap: 6, paddingHorizontal: 10 }}>
            {[['s', 'السورة'], ['j', 'الجزء'], ['p', 'الصفحة'], ['m', 'العلامات المرجعية']].map(([id, t]) => <Btn key={id} t={t} one on={() => { setItab(id); setIq(''); }} style={{ flexGrow: 1, flexBasis: 'auto', paddingHorizontal: 8 }} sel={itab === id} />)}
          </View>
          {(itab === 's' || itab === 'p') && <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, padding: 12 }}>
            <TextInput key={itab} autoFocus={itab === 'p'} style={[st.input, { flex: 1, textAlign: 'right' }]} keyboardType={itab === 'p' ? 'numeric' : 'default'} placeholderTextColor={C.btn2}
              placeholder={itab === 'p' ? `رقم الصفحة من ١ إلى ${ar(Q.pages.length)}` : 'ابحث باسم السورة'} value={iq} onChangeText={setIq} onSubmitEditing={itab === 'p' ? goPage : undefined} />
            {itab === 'p' && <Btn t="اذهب" on={goPage} style={{ marginTop: 0 }} />}
          </View>}
          {itab === 'm' && <FlatList data={marks} keyExtractor={(m) => String(m.d)} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40 }}
            ListEmptyComponent={<Text style={[st.rowTxt, { textAlign: 'center', marginTop: 24 }]}>لا توجد علامات بعد. اضغط زر العلامة أعلى الصفحة لتحفظ آية.</Text>}
            renderItem={({ item: m }) => { const d = new Date(m.d); return (
              <Pressable onPress={() => { update({ last: m.k }); go(pageOf(m.k) + 1); }} style={[st.findItem, { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[st.rowTxt, { textAlign: 'right', fontWeight: 'bold' }]}>{Q.surahs[ALL[m.k].s - 1][0]} - آية {ar(ALL[m.k].a)} - صفحة {ar(pageOf(m.k) + 1)}</Text>
                  <Text style={st.findRef}>{MARKS[m.t]} - {ar(d.getDate())}/{ar(d.getMonth() + 1)}/{ar(d.getFullYear())}</Text>
                  {m.note ? <Text style={[st.rowTxt, { textAlign: 'right', fontSize: 15, marginTop: 2 }]}>{m.note}</Text> : null}
                </View>
                <Pressable hitSlop={8} onPress={() => update({ marks: marks.filter((x) => x !== m) })}><MaterialIcons name="delete-outline" size={24} color={C.red} /></Pressable>
              </Pressable>); }} />}
          {itab === 'j' && <FlatList data={Q.qs} keyExtractor={(k) => String(k)} contentContainerStyle={{ padding: 12, paddingBottom: 40 }}
            renderItem={({ item: k, index: i }) => (<View>
              {i % 8 === 0 && <View style={st.juzBar}><Text style={st.juzTxt}>الجزء {juzName(i / 8 + 1)}</Text></View>}
              {i % 4 === 0 && <View style={st.hizbRow}><Text style={st.hizbTxt}>الحزب {ar(i / 4 + 1)}</Text><View style={st.hizbLine} /></View>}
              <Pressable onPress={() => { update({ last: k }); go(pageOf(k) + 1); }} style={st.qCard}>
                <MaterialCommunityIcons name={['circle-outline', 'circle-slice-2', 'circle-slice-4', 'circle-slice-6'][i % 4]} size={30} color={C.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={[st.qline, { fontSize: 18, lineHeight: 34, textAlign: 'right' }]} numberOfLines={1}>{ayahText(k)}</Text>
                  <Text style={st.findRef}>{Q.surahs[ALL[k].s - 1][0]} : {ar(ALL[k].a)}  |  الصفحات من {ar(pageOf(k) + 1)} إلى {ar(i < 239 ? pageOf(Q.qs[i + 1]) + 1 : Q.pages.length)}</Text>
                </View>
              </Pressable></View>)} />}
          {itab === 's' && <FlatList key={iq ? 'search' : 'all'} data={searchReciters(SURAHS, iq)} keyExtractor={(x) => String(x.i)} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={[st.rowTxt, { textAlign: 'center', marginTop: 24 }]}>لا توجد سورة بهذا الاسم</Text>}
            renderItem={({ item: { name, i } }) => (
              <Pressable onPress={() => go(pageOf(FIRST[i]) + 1)} style={st.row}>
                <Text style={st.rowTxt}>{ar(i + 1)}. {name}</Text><Text style={st.rowTxt}>{ar(pageOf(FIRST[i]) + 1)}</Text>
              </Pressable>)} />}
        </SafeAreaView></SafeAreaProvider>
      </Modal>

      <Modal visible={modal === 'repeat'} onRequestClose={() => setModal(null)}>
        <SafeAreaProvider><SafeAreaView style={st.modal}><ScrollView contentContainerStyle={st.sheet}>
          <Text style={st.title}>إعدادات التكرار</Text>
          <Text style={st.sub}>من</Text>
          <Pressable style={st.field} onPress={() => setPick('fs')}><Text style={st.rowTxt}>السورة</Text><Text style={st.pickTxt}>{Q.surahs[rep.fs - 1][0]} ▾</Text></Pressable>
          <Num label={`الآية (١ - ${ar(COUNT[rep.fs - 1])})`} v={rep.fa} max={COUNT[rep.fs - 1]} set={(v) => setRep({ ...rep, fa: v })} />
          <Text style={st.sub}>إلى</Text>
          <Pressable style={st.field} onPress={() => setPick('ts')}><Text style={st.rowTxt}>السورة</Text><Text style={st.pickTxt}>{Q.surahs[rep.ts - 1][0]} ▾</Text></Pressable>
          <Num label={`الآية (١ - ${ar(COUNT[rep.ts - 1])})`} v={rep.ta} max={COUNT[rep.ts - 1]} set={(v) => setRep({ ...rep, ta: v })} />
          <Text style={st.sub}>عدد المرات</Text>
          <Num label="تكرار كل آية" v={rep.ayah} set={(v) => setRep({ ...rep, ayah: v })} />
          <Num label="تكرار المقطع كله" v={rep.range} set={(v) => setRep({ ...rep, range: v })} />
          <Btn t="تشغيل" on={playRange} style={{ marginTop: 16 }} />
          <Btn t="إغلاق" on={() => setModal(null)} style={st.btn2} />
        </ScrollView>
        <Modal visible={!!pick} transparent animationType="fade" onRequestClose={() => setPick(null)}>
          <Pressable style={st.dim} onPress={() => setPick(null)}>
            <View style={st.popup}>
              <FlatList data={Q.surahs} keyExtractor={(_, i) => String(i)} initialScrollIndex={Math.max(0, rep[pick] - 3) || 0}
                getItemLayout={(_, i) => ({ length: 52, offset: 52 * i, index: i })}
                renderItem={({ item: [name], index: i }) => (
                  <Pressable style={[st.prow, rep[pick] === i + 1 && { backgroundColor: C.soft }]}
                    onPress={() => { setRep(pick === 'fs' ? { ...rep, fs: i + 1, fa: 1 } : { ...rep, ts: i + 1, ta: COUNT[i] }); setPick(null); }}>
                    <Text style={st.rowTxt}>{ar(i + 1)}. {name}</Text>
                  </Pressable>)} />
            </View>
          </Pressable>
        </Modal></SafeAreaView></SafeAreaProvider>
      </Modal>


      <Modal visible={modal === 'tafsir'} onRequestClose={() => setModal(null)}>
        {modal === 'tafsir' && <Tafsir n={page.current + 1} id={cfg.tafsir} onClose={() => setModal(null)} />}
      </Modal>

      <Modal visible={modal === 'tajweed'} transparent animationType="fade" onRequestClose={() => setModal(null)}>
        <Pressable style={st.dim} onPress={() => setModal(null)}>
          <Pressable style={[st.popup, { height: 'auto', padding: 14 }]} onPress={() => {}}>
            <Text style={[st.title, { marginTop: 0 }]}>معاني ألوان التجويد</Text>
            {TAJWEED.map(([t, day, night]) => <View key={t} style={[st.field, { justifyContent: 'flex-start', gap: 10 }]}>
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: cfg.theme === 'dark' ? night : day }} /><Text style={st.rowTxt}>{t}</Text></View>)}
            <Btn t={cfg.tj ? 'إيقاف التلوين' : 'تشغيل التلوين'} on={setTj} style={st.btn2} />
            <Btn t="تم" on={() => setModal(null)} />
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={markAt != null} transparent animationType="fade" onRequestClose={() => { setMarkAt(null); setNote(null); }}>
        <Pressable style={st.dim} onPress={() => { setMarkAt(null); setNote(null); }}>
          {markAt != null && <Pressable style={[st.popup, { height: undefined, padding: 14 }]} onPress={() => {}}>
            <Text style={[st.title, { marginTop: 0 }]}>علامة على {Q.surahs[ALL[markAt].s - 1][0]} - آية {ar(ALL[markAt].a)}</Text>
            {note == null ? <>
              <Text style={[st.rowTxt, { textAlign: 'right', marginTop: 6 }]}>نوع العلامة:</Text>
              {Object.entries(MARKS).map(([t, name]) => <Btn key={t} t={name} on={() => (t === 'note' ? setNote('') : addMark(t))} />)}
            </> : <>
              <TextInput autoFocus multiline style={[st.input, { width: '100%', minHeight: 80, textAlign: 'right', textAlignVertical: 'top', marginTop: 8 }]} placeholder="اكتب ملاحظتك" placeholderTextColor={C.btn2} value={note} onChangeText={setNote} />
              <Btn t="حفظ" on={() => addMark('note', note.trim())} />
            </>}
            <Btn t="إلغاء" on={() => { setMarkAt(null); setNote(null); }} style={st.btn2} />
          </Pressable>}
        </Pressable>
      </Modal>

      <Modal visible={!!share} transparent animationType="fade" onRequestClose={() => setShare(null)}>
        <Pressable style={st.dim} onPress={() => setShare(null)}>
          {share && <Pressable style={[st.popup, { height: undefined, padding: 14 }]} onPress={() => {}}>
            <Text style={[st.title, { marginTop: 0 }]}>نشر من {Q.surahs[ALL[share.from].s - 1][0]}</Text>
            <Text style={[st.rowTxt, { textAlign: 'right', marginTop: 6 }]}>من الآية {ar(ALL[share.from].a)}</Text>
            <Num label="إلى الآية" v={ALL[share.to].a} min={ALL[share.from].a} max={COUNT[ALL[share.from].s - 1]}
              set={(v) => setShare({ from: share.from, to: share.from + v - ALL[share.from].a })} />
            <ScrollView style={{ maxHeight: 220, marginTop: 8 }}><Text style={[st.qline, { fontSize: 18, lineHeight: 36, textAlign: 'right' }]}>{Array.from({ length: share.to - share.from + 1 }, (_, i) => ayahText(share.from + i, true)).join(' ')}</Text></ScrollView>
            <Btn t="نشر" on={() => Share.share({ message: shareMessage(share.from, share.to) }).then(() => setShare(null))} />
            <Btn t="إلغاء" on={() => setShare(null)} style={st.btn2} />
          </Pressable>}
        </Pressable>
      </Modal>

      <Modal visible={modal === 'about'} onRequestClose={() => setModal('settings')}>
        <SafeAreaProvider><SafeAreaView style={st.modal}>
          <View style={st.head}><Text style={[st.title, { marginTop: 0 }]}>عن التطبيق</Text>
            <Pressable hitSlop={10} onPress={() => setModal('settings')}><MaterialIcons name="close" size={28} color={C.accent} /></Pressable></View>
          <ScrollView contentContainerStyle={[st.sheet, { paddingTop: 0 }]}>
            <Card t="القرآن الكريم يوميًا"><Text style={[st.rowTxt, { textAlign: 'right' }]}>مصحف للقراءة اليومية، مع التفسير والتلاوة وخطة الختمة.</Text></Card>
            <Card t="المصادر">
              {[['نص المصحف وخطوطه والتفسير الميسر', 'مجمع الملك فهد لطباعة المصحف الشريف (عبر quran.com)'], ['خطوط المصحف وتلوين التجويد', 'Quran fonts provided by Quran Foundation'], ['صفحات مصحف مصر', 'تطبيق «مصحف مصر» من وزارة الأوقاف المصرية'],
                ['التلاوات', 'everyayah.com و mp3quran.net'], ['نص البحث في الآيات', 'مشروع Tanzil Project\nالرخصة: Creative Commons Attribution 3.0']].map(([a, b]) => (
                <View key={a} style={{ marginTop: 10 }}><Text style={st.sub}>{a}</Text><Text style={[st.rowTxt, { textAlign: 'right' }]}>{b}</Text></View>))}
              <Pressable onPress={() => Linking.openURL('https://tanzil.net')}><Text style={[st.rowTxt, { textAlign: 'right', color: C.accent, textDecorationLine: 'underline' }]}>tanzil.net</Text></Pressable>
            </Card>
          </ScrollView>
        </SafeAreaView></SafeAreaProvider>
      </Modal>

      <Modal visible={modal === 'settings'} onRequestClose={() => setModal(null)}>
        <SafeAreaProvider><SafeAreaView style={st.modal}>
          <View style={st.head}><Text style={[st.title, { marginTop: 0 }]}>الإعدادات</Text>
            <Pressable hitSlop={10} onPress={() => setModal(null)}><MaterialIcons name="close" size={28} color={C.accent} /></Pressable></View>
          <ScrollView contentContainerStyle={[st.sheet, { paddingTop: 0 }]}>
          <Card t="المصحف والعرض">
            <Text style={st.sub}>المظهر</Text>
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              <Btn t="فاتح" on={() => update({ theme: 'light' })} style={{ flex: 1 }} sel={cfg.theme !== 'dark'} />
              <Btn t="داكن" on={() => update({ theme: 'dark' })} style={{ flex: 1 }} sel={cfg.theme === 'dark'} />
            </View>
            <Text style={st.sub}>طريقة العرض</Text>
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              <Btn t="الصفحة كاملة" on={() => update({ mode: 'normal' })} style={{ flex: 1 }} sel={cfg.mode === 'normal'} />
              <Btn t="خط كبير" on={() => update({ mode: 'comfort' })} style={{ flex: 1 }} sel={cfg.mode === 'comfort'} />
            </View>
            <Text style={st.sub}>اتجاه تقليب الصفحات</Text>
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              <Btn t="يمين ويسار" on={() => update({ turn: 'h' })} style={{ flex: 1 }} sel={!vert} />
              <Btn t="أعلى وأسفل" on={() => update({ turn: 'v' })} style={{ flex: 1 }} sel={vert} />
            </View>
            <Text style={st.sub}>طبعة المصحف</Text>
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              <Btn t="مصحف المدينة" on={() => setEdition('madina')} style={{ flex: 1 }} sel={!masr} />
              <Btn t="مصحف مصر (الشمرلي)" on={() => setEdition('masr')} style={{ flex: 1 }} sel={masr} />
            </View>
            {masr && (cfg.masr2 ? <Text style={[st.rowTxt, { textAlign: 'right' }]}>✓ صفحات مصحف مصر محمّلة على جهازك</Text>
              : mdl == null ? <Btn t="تحميل صفحات مصحف مصر" on={getMasr} />
                : <Btn t={`جاري التحميل ${ar(Math.floor(mdl * 100))}٪ — إلغاء`} style={st.btn2} on={() => { fcancel.current = true; }} />)}
            {masr && <Text style={[st.rowTxt, { textAlign: 'right', fontSize: 13 }]}>مصحف مصر من وزارة الأوقاف المصرية بخط الشمرلي. صفحاته (نحو ٣٥ ميجابايت) تُحمَّل مرة واحدة وتبقى على جهازك.</Text>}
            {!masr && <>
            <Text style={st.sub}>المصحف بدون إنترنت</Text>
            {cfg[offKey] ? <Text style={[st.rowTxt, { textAlign: 'right' }]}>✓ {cfg.tj ? 'مصحف التجويد' : 'المصحف'} كاملًا محمّل على جهازك</Text>
              : fdl == null ? <Btn t="تحميل المصحف كاملًا" on={downloadMushaf} />
                : <Btn t={`جاري التحميل ${ar(Math.floor(fdl * 100))}٪ — إلغاء`} style={st.btn2} on={() => { fcancel.current = true; }} />}
            <Text style={[st.rowTxt, { textAlign: 'right', fontSize: 13 }]}>كل صفحة تفتحها تُحمَّل مرة واحدة وتبقى محفوظة على جهازك. هذا الزر يحمّل الصفحات كلها (نحو {cfg.tj ? '١٦٠' : '٩٠'} ميجابايت) لتقرأ بدون إنترنت.</Text></>}
          </Card>
          <Card t="وردي">
            <Text style={st.sub}>خطة الختمة</Text>
          {!kp ? <>
              <Num label="أختم المصحف في (أيام)" v={khDays} min={1} max={604} set={setKhDays} />
              <Btn t="ابدأ الختمة" on={() => update({ kh: { days: khDays, start: dayKey(), pages: [] } })} />
            </> : <>
              <Text style={[st.rowTxt, { textAlign: 'right' }]}>خطتك: ختمة في {ar(cfg.kh.days)} يوم{kp.done ? '' : ` (اليوم ${ar(Math.min(kp.day, cfg.kh.days))})`}</Text>
              {!kp.done && <Num label="تعديل المدة (أيام)" v={cfg.kh.days} min={1} max={604} set={(v) => update({ kh: { ...cfg.kh, days: v } })} />}
              <Text style={[st.rowTxt, { textAlign: 'right', marginTop: 6 }]}>{kp.done ? '' : 'ورد اليوم: '}{wardTxt()}</Text>
              {!kp.done && <Btn t="اذهب لورد اليوم" on={goWard} />}
              <Btn t={kp.done ? 'ختمة جديدة' : 'إلغاء الختمة'} on={() => update({ kh: null })} style={st.btn2} />
              <Text style={st.findRef}>اضغط مطوّلًا على العداد أعلى الصفحة لترى ورد اليوم.</Text>
            </>}
          {kp ? <Text style={[st.rowTxt, { textAlign: 'right', marginTop: 10 }]}>الهدف اليومي: {ar(cfg.goal)} صفحة (من خطة الختمة)</Text>
              : <Num label="الهدف اليومي (صفحات)" v={cfg.goal} max={604} set={(v) => update({ goal: Math.max(1, v) })} />}
            <Text style={[st.rowTxt, { textAlign: 'right', marginTop: 10 }]}>التزامك بالهدف آخر ٧ أيام</Text>
            <WeekChart read={cfg.read || {}} goal={cfg.goal} />
            <Text style={st.sub}>المداومة</Text>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
              <MaterialCommunityIcons name="palm-tree" size={28} color={C.accent} />
              <Text style={st.rowTxt}>{ar(cfg.streak || 0)} يوم متواصل</Text>
            </View>
          </Card>
          <Card t="تذكير القراءة" right={<Switch value={!!cfg.reminders} onValueChange={(v) => update({ reminders: v })} trackColor={{ true: C.accent, false: C.btn2 }} thumbColor={C.field} />}>
            <Text style={[st.rowTxt, { textAlign: 'right', fontSize: 13 }]}>لو أكملت هدف اليوم (بزر «تم»)، باقي تنبيهات اليوم لا تُرسل</Text>
          {cfg.reminders && <>
              {cfg.times.map(([h, m], i) => ( // tap the time: the phone's clock picks a new one
                <View key={i} style={[st.field, { marginTop: 8 }]}>
                  <Pressable onPress={() => setTp({ h, m, done: (t) => setTimes(cfg.times.map((x, j) => (j === i ? t : x))) })} style={{ flex: 1 }}>
                    <Text style={[st.pickTxt, { fontSize: 20, textAlign: 'right', paddingVertical: 8 }]}>{ar(h % 12 || 12)}:{ar(String(m).padStart(2, '0'))} {h < 12 ? 'ص' : 'م'}</Text>
                  </Pressable>
                  {cfg.times.length > 1 && <Pressable hitSlop={8} onPress={() => setTimes(cfg.times.filter((_, j) => j !== i))} style={{ padding: 8 }}><MaterialIcons name="delete-outline" size={26} color={C.red} /></Pressable>}
                </View>
              ))}
              {cfg.times.length < 5 && <Btn t="+ إضافة تنبيه" on={() => setTp({ h: 18, m: 0, done: (t) => setTimes([...cfg.times, t]) })} style={st.btn2} />}
            </>}
          </Card>
          <Card t="التفسير">
            <Pressable style={st.drop} onPress={() => setTfOpen(!tfOpen)}><Text style={st.rowTxt}>{TAFSIRS.find((x) => x[0] === cfg.tafsir)?.[1]}</Text><MaterialIcons name={tfOpen ? 'arrow-drop-up' : 'arrow-drop-down'} size={26} color={C.accent} /></Pressable>
            {tfOpen && TAFSIRS.map(([id, name]) => <Pressable key={id} onPress={() => { update({ tafsir: id }); setTfOpen(false); }} style={st.row}><Text style={[st.rowTxt, cfg.tafsir === id && { color: C.accent, fontWeight: 'bold' }]}>{name}</Text></Pressable>)}
            <Text style={[st.rowTxt, { textAlign: 'right', fontSize: 13 }]}>الميسر يعمل بدون إنترنت. باقي التفاسير تُحمَّل من الإنترنت، وكل صفحة تفسير تفتحها تبقى محفوظة على جهازك.</Text>
          </Card>
          <Btn t="شرح التطبيق" on={() => { setModal(null); setTut(0); }} style={[st.btn2, { marginTop: 16 }]} />
          <Btn t="عن التطبيق" on={() => setModal('about')} style={st.btn2} />
        </ScrollView></SafeAreaView></SafeAreaProvider>
      </Modal>

      <Modal visible={!!tp} transparent animationType="fade" onRequestClose={() => setTp(null)}>
        <Pressable style={st.dim} onPress={() => setTp(null)}>
          {tp && <Pressable style={[st.popup, { height: 'auto', padding: 14 }]} onPress={() => {}}>
            <Text style={[st.title, { marginTop: 0 }]}>وقت التنبيه</Text>
            <Num label="الساعة" v={tp.h % 12} min={0} max={11} fmt={(x) => ar(x || 12)} set={(v) => setTp({ ...tp, h: v + (tp.h >= 12 ? 12 : 0) })} />
            <Num label="الدقيقة" v={tp.m} min={0} max={55} step={5} fmt={(x) => ar(String(x).padStart(2, '0'))} set={(v) => setTp({ ...tp, m: v })} />
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              <Btn t="صباحًا" on={() => setTp({ ...tp, h: tp.h % 12 })} style={{ flex: 1 }} sel={tp.h < 12} />
              <Btn t="مساءً" on={() => setTp({ ...tp, h: (tp.h % 12) + 12 })} style={{ flex: 1 }} sel={tp.h >= 12} />
            </View>
            <Btn t="حفظ" on={() => { tp.done([tp.h, tp.m]); setTp(null); }} style={{ marginTop: 16 }} />
            <Btn t="إلغاء" on={() => setTp(null)} style={st.btn2} />
          </Pressable>}
        </Pressable>
      </Modal>

      <Modal visible={modal === 'reciter'} transparent animationType="fade" onRequestClose={() => setModal(null)}>
        <Pressable style={st.dim} onPress={() => setModal(null)}>
          <Pressable style={st.popup} onPress={() => {}}>
          <View style={{ padding: 12 }}>
            <Text style={[st.title, { marginTop: 0 }]}>اختيار القارئ</Text>
            <TextInput style={[st.input, { width: '100%', textAlign: 'right', marginTop: 8 }]} placeholder="ابحث باسم القارئ" placeholderTextColor={C.btn2} value={rq} onChangeText={setRq} />
          </View>
          {/* typing ranks the reciters by similarity to the text, best first */}
          <FlatList key={rq ? 'search' : 'all'} data={reciterList} extraData={[queue, prog]} keyExtractor={(r) => r.subfolder} keyboardShouldPersistTaps="handled"
            initialScrollIndex={rq ? 0 : Math.max(0, reciterList.findIndex((r) => r.subfolder === cfg.reciter) - 3)}
            ListEmptyComponent={<Text style={[st.rowTxt, { textAlign: 'center', padding: 16 }]}>لا يوجد قارئ بهذا الاسم</Text>}
            getItemLayout={(_, i) => ({ length: 52, offset: 52 * i, index: i })}
            renderItem={({ item: r }) => (
              <Pressable onPress={() => { update({ reciter: r.subfolder }); setModal(null); }} style={[st.prow, { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, r.subfolder === cfg.reciter && { backgroundColor: C.soft }]}>
                <Text style={[st.rowTxt, { flex: 1, textAlign: 'right' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{r.name}</Text>{dlControl(r)}
              </Pressable>)} />
          </Pressable>
        </Pressable>
      </Modal>
      {shot && <View key={shot} ref={shotRef} collapsable={false} testID="shot" pointerEvents="none"
        style={{ position: 'absolute', top: 0, left: -width * shotScale - 100, width: width * shotScale, height: winH * shotScale, backgroundColor: C.bg, paddingHorizontal: width * shotScale * 0.03, paddingVertical: winH * shotScale * 0.045 }}>
        <PageHead n={shot} />
        <View style={{ flex: 1 }}>{masr ? <PicPage n={shot} cur={null} onDrawn={onShot} /> : <MushafLines n={shot} lines={flowLines(shot)} cur={null} shot onDrawn={onShot} />}</View>
        <Text allowFontScaling={false} style={[st.headTxt, { fontSize: 13 * shotScale, lineHeight: 22 * shotScale, textAlign: 'center', marginTop: 10 * shotScale }]}>{ar(shot)}</Text>
      </View>}
      {tut != null && <Tour step={tut} spots={spots} setStep={tourStep} onDone={endTour} />}
    </SafeAreaView></SafeAreaProvider>
  );
}

const makeStyles = (C) => StyleSheet.create({
  page: { paddingHorizontal: 24, paddingVertical: 16 },
  pageFit: { paddingHorizontal: 6, paddingVertical: 4 },
  noLine: { borderTopWidth: 0, borderBottomWidth: 0 },
  headTxt: { fontFamily: F, fontSize: 12, lineHeight: 20, color: C.title },
  surah: { fontFamily: F, textAlign: 'center', color: C.title },
  sFrame: { alignSelf: 'center', width: '96%', marginVertical: 4, alignItems: 'center', justifyContent: 'center' },
  qline: { fontFamily: 'Hafs', color: C.text, writingDirection: 'rtl' },
  anum: { fontFamily: F, fontSize: 18, color: C.title },
  flow: { fontSize: 24, lineHeight: 52, textAlign: 'center' },
  hl: { backgroundColor: C.hl },
  num: { fontFamily: F, fontSize: 16, paddingVertical: 4, textAlign: 'center', color: C.accent, borderTopWidth: 1, borderColor: C.line },
  more: { position: 'absolute', bottom: 8, alignSelf: 'center', backgroundColor: C.barA, borderRadius: 20, padding: 4 },
  aerr: { position: 'absolute', left: 60, right: 8, top: -44, minHeight: 38, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: C.red, backgroundColor: C.redSoft }, // "audio failed" note above the audio bar
  hp: { position: 'absolute', left: 8, top: -32, width: 44, height: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bar, borderTopLeftRadius: 12, borderTopRightRadius: 12 }, // tab sticking up from the bar
  rc: { flexDirection: 'row-reverse', alignItems: 'center' }, // reciter name, right beside the player buttons: opens the picker
  pbtn: { paddingHorizontal: 9, paddingVertical: 5, marginTop: 0 },
  rcTxt: { color: C.on, fontSize: 13, textAlign: 'right', flexShrink: 1 },
  find: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 4, backgroundColor: C.bg, borderBottomWidth: 1, borderColor: C.line }, // the ayah search: drops from the top bar, over the page
  findRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: C.bar },
  findBtn: { color: C.on, fontSize: 12, paddingVertical: 8 },
  findCount: { fontSize: 13, fontWeight: 'bold', color: C.accent, textAlign: 'right', padding: 10 },
  findItem: { paddingVertical: 8, paddingHorizontal: 14, borderTopWidth: 1, borderColor: C.sep },
  findRef: { fontSize: 12, color: C.accent, textAlign: 'right' },
  juzBar: { backgroundColor: C.bar, borderRadius: 12, paddingVertical: 8, marginTop: 6 },
  juzTxt: { fontFamily: F, fontSize: 20, color: C.on, textAlign: 'center' },
  hizbRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginVertical: 10 },
  hizbTxt: { fontSize: 16, color: C.accent },
  hizbLine: { flex: 1, height: 2, backgroundColor: C.line },
  qCard: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, backgroundColor: C.soft, borderRadius: 10, padding: 12, marginBottom: 10 },
  lbl: { fontSize: 10, color: C.on, marginTop: 1 },
  top: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 2, borderBottomWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  badge: { position: 'absolute', top: 0, left: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 3, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }, // pages read today
  badgeTxt: { color: C.onAccent, fontSize: 11, fontWeight: 'bold', lineHeight: 16 },
  tour: { position: 'absolute', left: 16, right: 16, backgroundColor: C.bg, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: C.line }, // the tutorial note
  tourHole: { position: 'absolute', borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 10 },
  barBtn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  bar: { flexDirection: 'row-reverse', justifyContent: 'space-between', padding: 10, backgroundColor: C.bar },
  barTxt: { color: C.on, fontSize: 14 },
  player: { flexDirection: 'row-reverse', alignItems: 'center', padding: 8, backgroundColor: C.bar },
  btn: { backgroundColor: C.btn, borderRadius: 6, paddingVertical: 8, paddingHorizontal: 14, marginTop: 8, alignItems: 'center', borderWidth: 1, borderColor: C.soft },
  btn2: { backgroundColor: C.btn2 },
  btnTxt: { color: C.on, fontSize: 16 },
  modal: { flex: 1, backgroundColor: C.bg },
  sheet: { padding: 16, paddingBottom: 40 }, // scrolling screens: room below the last button, clear of the phone's navigation bar
  title: { fontSize: 20, fontWeight: 'bold', color: C.title, marginTop: 12, textAlign: 'right' },
  head: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  drop: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: C.line, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, marginTop: 8, backgroundColor: C.bg },
  card: { backgroundColor: C.field, borderWidth: 1, borderColor: C.sep, borderRadius: 14, padding: 14, marginTop: 14 },
  cardT: { fontSize: 19, fontWeight: 'bold', color: C.title, textAlign: 'right' },
  sub: { fontSize: 16, color: C.accent, marginTop: 12, textAlign: 'right', fontWeight: 'bold' },
  field: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  step: { marginTop: 0, paddingHorizontal: 6, paddingVertical: 4 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 6, width: 64, padding: 6, textAlign: 'center', backgroundColor: C.field, color: C.text, fontSize: 16 },
  pickTxt: { fontSize: 17, color: C.title, borderWidth: 1, borderColor: C.line, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: C.field, color: C.text, minWidth: 150, textAlign: 'center' },
  dim: { flex: 1, backgroundColor: C.dim, justifyContent: 'center', alignItems: 'center' },
  popup: { width: '80%', height: '70%', backgroundColor: C.bg, borderRadius: 12, overflow: 'hidden' },
  dlClear: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: C.red },
  prow: { height: 52, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 16, borderBottomWidth: 1, borderColor: C.sep },
  row: { flexDirection: 'row-reverse', justifyContent: 'space-between', padding: 14, borderBottomWidth: 1, borderColor: C.sep },
  rowTxt: { fontSize: 17, color: C.text }, // system font: clear for names and lists
});

// Reading colours. Neither theme uses pure black on pure white: light is a warm sepia page with near-black text,
// dark follows Material's dark surface (#121212) with off-white text and desaturated greens.
const THEMES = {
  light: { bg: '#F4ECD8', text: '#212427', bar: '#2F5D45', btn: '#2F5D45', accent: '#2F5D45', title: '#234834', line: '#A3B79F', soft: '#E6E7CF', btn2: '#7A9A82', sep: '#DED6BE',
    on: '#FFFFFF', onAccent: '#FFFFFF', field: '#FBF7EC', hl: '#CFE1E8', red: '#B3261E', redSoft: '#F3DDD3', barA: 'rgba(47,93,69,0.85)', dim: 'rgba(0,0,0,0.4)' },
  dark: { bg: '#121212', text: '#E0E0E0', bar: '#1F3529', btn: '#2F5D45', accent: '#8FBF9F', title: '#A9D1B5', line: '#3E5446', soft: '#1B2620', btn2: '#2A3A31', sep: '#2A2A2A',
    on: '#E0E0E0', onAccent: '#121212', field: '#1E1E1E', hl: '#264653', red: '#E5857D', redSoft: '#3A2422', barA: 'rgba(47,93,69,0.9)', dim: 'rgba(0,0,0,0.6)' },
};
let C = THEMES.light, st = makeStyles(C); // current theme; swapped by applyTheme() before the app renders
const applyTheme = (name) => { const t = THEMES[name] || THEMES.light; if (t !== C) { C = t; st = makeStyles(C); } };
