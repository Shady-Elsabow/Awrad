import { Component, useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions, StyleSheet } from 'react-native';
import { useFonts, AmiriQuran_400Regular } from '@expo-google-fonts/amiri-quran';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useAudioPlaylist, useAudioPlaylistStatus } from 'expo-audio';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import Q from './quran.json';
import RECITERS from './reciters.json'; // from everyayah.com/data/recitations.js
import { ALL, indexOf, buildTracks, startPlaylist, downloadAll, deleteDownload, loadSettings, saveSettings } from './player';

const ar = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const F = 'AmiriQuran_400Regular';
const surahEnd = (k) => { let e = k; while (ALL[e + 1]?.s === ALL[k].s) e++; return e; };
const COUNT = Q.surahs.map((_, i) => ALL.filter((x) => x.s === i + 1).length);
const START = Q.pages.map((_, i) => ALL.findIndex((x) => x.page === i)); // first ayah index of each page
const DEFAULT = { zoom: 1, audio: false, mode: 'comfort', reciter: 'Alafasy_64kbps', downloaded: {} };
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

const BASMALA = 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ';
const LEN = Q.pages.flatMap((p) => p.filter(Array.isArray).map((l) => l.reduce((n, x) => n + x[1].length, 0))).sort((a, b) => a - b);
const SHORT = LEN[LEN.length >> 1] * 0.5; // lines shorter than half the median are centered, not stretched
const W = Q.w.slice(2).flat().filter(Boolean).sort((a, b) => a - b);
const FIT = W[Math.floor(W.length * 0.95)]; // font size: 95% of lines fit the width at full size

// Normal mode: the 15 lines of the Madina mushaf, each line stretched to the full width.
function MushafLines({ lines, n, cur, onAyah, zoom = 1 }) {
  const widths = Q.w[n - 1]; // natural width of each line in em (scripts/measure-lines.js)
  const [box, setBox] = useState(null);
  const first = n <= 2; // pages 1-2: short centered lines
  const fs = box ? Math.min((box.w / FIT) * zoom, box.h / 15 / 1.7) : 0; // capped so 15 lines fit; long lines shrink below
  return (
    <View style={{ flex: 1, justifyContent: first ? 'center' : 'space-between' }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {fs > 0 && lines.map((l, i) => {
        if (l === 'b') return <Text key={i} style={[st.qline, { fontSize: fs, textAlign: 'center' }]}>{BASMALA}</Text>;
        if (typeof l === 'string') return <Text key={i} style={[st.surah, { fontSize: fs * 0.9, lineHeight: fs * 1.6 }]}>{Q.surahs[+l.slice(1) - 1][0]}</Text>;
        const grow = !first && l.reduce((c, x) => c + x[1].length, 0) >= SHORT;
        const f = Math.min(fs, (box.w * 0.99) / widths[i]);
        return (
          <View key={i} style={{ flexDirection: 'row-reverse', justifyContent: 'center', marginVertical: first ? fs * 0.4 : 0 }}>
            {l.flatMap(([k, t]) => t.split(' ').map((w, j) => (
              <Text key={k + '-' + j} onPress={() => onAyah(k)} numberOfLines={1}
                style={[st.qline, { fontSize: f, lineHeight: fs * 1.7, textAlign: 'center', paddingHorizontal: grow ? 0 : f * 0.12 }, grow && { flexGrow: 1 }, k === cur && st.hl]}>{w}</Text>
            )))}
          </View>
        );
      })}
    </View>
  );
}

// Comfort mode: large text flowing ayah after ayah, with scrolling.
function FlowText({ lines, cur, onAyah }) {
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
      <ScrollView ref={sv} contentContainerStyle={{ paddingVertical: 10 }} scrollEventThrottle={100}
        onScroll={(e) => { view.current.y = e.nativeEvent.contentOffset.y; check(); }}
        onLayout={(e) => { view.current.h = e.nativeEvent.layout.height; check(); setMeasured((n) => n + 1); }}
        onContentSizeChange={(w, h) => { view.current.c = h; check(); }}>
        {groups.map((g, i) => (
          <View key={i} onLayout={(e) => { lay.current[i] = { ...lay.current[i], gy: e.nativeEvent.layout.y }; setMeasured((n) => n + 1); }}>
            {g.s && <Text style={[st.surah, { fontSize: 22 }]}>{Q.surahs[g.s - 1][0]}</Text>}
            {g.s && g.s !== 1 && g.s !== 9 && <Text style={[st.qline, st.flow, { textAlign: 'center' }]}>{BASMALA}</Text>}
            <Text style={[st.qline, st.flow]} onLayout={(e) => { lay.current[i] = { ...lay.current[i], ty: e.nativeEvent.layout.y, th: e.nativeEvent.layout.height }; setMeasured((n) => n + 1); }}>
              {g.items.map(({ k, t }) => <Text key={k} onPress={() => onAyah(k)} style={k === cur && st.hl}>{t.replace(/ (\S+)$/, '\u00A0$1') + ' '}</Text>)}
            </Text>
          </View>
        ))}
      </ScrollView>
      {more && (
        <Pressable style={st.more} onPress={() => sv.current?.scrollTo({ y: view.current.y + view.current.h * 0.8, animated: true })}>
          <MaterialIcons name="keyboard-double-arrow-down" size={26} color="#fff" />
        </Pressable>
      )}
    </View>
  );
}

function Page({ lines, n, width, height, fit, cur, onAyah, zoom }) {
  const a = ALL[START[n - 1]];
  return (
    <View style={[st.page, fit && st.pageFit, { width, height }]}>
      <View style={[st.head, fit && st.noLine]}>
        <Text style={st.headTxt}>{Q.surahs[a.s - 1][0]}</Text>
        <Text style={st.headTxt}>الجزء {ar(a.juz)}</Text>
      </View>
      {fit ? <MushafLines lines={lines} n={n} cur={cur} onAyah={onAyah} zoom={zoom} /> : <FlowText lines={lines} cur={cur} onAyah={onAyah} />}
      <Text style={[st.num, fit && st.noLine]}>{ar(n)}</Text>
    </View>
  );
}

const Btn = ({ t, on, style }) => <Pressable onPress={safe(on)} style={[st.btn, style]}><Text style={st.btnTxt}>{t}</Text></Pressable>;
const Ico = ({ n, on, style }) => <Pressable onPress={safe(on)} style={[st.btn, style]}><MaterialIcons name={n} size={24} color="#fff" /></Pressable>;
const Num = ({ label, v, set, max = 999 }) => (
  <View style={st.field}><Text style={st.rowTxt}>{label}</Text>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Ico n="keyboard-arrow-down" style={st.step} on={() => set(Math.max(1, v - 1))} />
      <TextInput style={st.input} keyboardType="numeric" value={ar(v)} onChangeText={(x) => set(Math.min(max, parseInt(x.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))) || 0))} />
      <Ico n="keyboard-arrow-up" style={st.step} on={() => set(Math.min(max, v + 1))} />
    </View></View>
);

export default function Root() { return <Recover><App /></Recover>; }

function App() {
  const [loaded] = useFonts({ AmiriQuran_400Regular, Hafs: require('./assets/fonts/UthmanicHafs.ttf') });
  const { width } = useWindowDimensions();
  const [modal, setModal] = useState(null); // 'index' | 'settings' | 'repeat'
  const [cfg, setCfg] = useState(() => ({ ...DEFAULT, ...loadSettings() }));
  const [rep, setRep] = useState({ fs: 1, fa: 1, ts: 1, ta: 7, ayah: 1, range: 1 });
  const [dl, setDl] = useState(null); // download progress 0..1
  const [listH, setListH] = useState(0);
  const [pick, setPick] = useState(null); // 'fs' | 'ts': which surah the picker sets
  const cancel = useRef(false);
  const tracks = useRef([]);
  const cont = useRef(null); // set while playing surah by surah (not a repeat range)
  const list = useRef();
  const page = useRef(cfg.last != null ? ALL[cfg.last]?.page ?? 0 : 0); // opens on the last ayah
  const pl = useAudioPlaylist();
  const status = useAudioPlaylistStatus(pl);
  const cur = status.trackCount ? tracks.current[status.currentIndex]?.k : null;
  const update = (c) => setCfg((o) => { const n = { ...o, ...c }; saveSettings(n); return n; });
  const mark = cur ?? cfg.last; // highlighted ayah: the one playing, else the last one tapped/played
  const maxZoom = listH ? Math.max(1, ((listH - 70) / 15 / 1.7) / ((width - 12) / FIT)) : 1; // largest size where 15 lines still fit

  useEffect(safe(() => {
    if (cur == null) return;
    const p = ALL[cur].page;
    if (p !== page.current) { page.current = p; list.current?.scrollToIndex({ index: p, animated: true }); }
    update({ last: cur });
    const { s, a } = ALL[cur];
    pl.updateLockScreenMetadata({ title: `${Q.surahs[s - 1][0]} - آية ${ar(a)}`, artist: reciterOf(cfg.reciter).name });
  }), [cur]);

  useEffect(safe(() => { // when the last ayah of the surah finishes, play the next surah (after An-Nas: Al-Fatiha)
    const last = tracks.current.length - 1;
    if (cont.current && status.didJustFinish && status.currentIndex === last)
      playFrom((surahEnd(tracks.current[last].k) + 1) % ALL.length);
  }), [status.didJustFinish]);

  if (!loaded) return null;
  const go = safe((p) => { setModal(null); page.current = p - 1; list.current.scrollToIndex({ index: p - 1, animated: false }); });
  const play = (from, to, ayahRep, rangeRep) => {
    tracks.current = buildTracks(cfg.reciter, from, to, ayahRep, rangeRep);
    const { s } = ALL[from];
    startPlaylist(pl, tracks.current, Q.surahs[s - 1][0]).catch((e) => console.warn(e));
  };
  const playFrom = safe((k) => { // from ayah k to the end of its surah; the effect above moves to the next surah
    const { s, a } = ALL[k];
    const end = surahEnd(k);
    setRep((r) => ({ ...r, fs: s, fa: a, ts: s, ta: ALL[end].a }));
    cont.current = { rep: Math.max(1, rep.ayah) };
    play(k, end, cont.current.rep, 1);
  });
  const onAyah = (k) => { update({ last: k }); if (cfg.audio) playFrom(k); };
  const playRange = safe(() => {
    const from = indexOf(rep.fs, rep.fa), to = indexOf(rep.ts, rep.ta);
    if (from < 0 || to < from) return alert('نطاق الآيات غير صحيح');
    setModal(null); cont.current = null; play(from, to, Math.max(1, rep.ayah), Math.max(1, rep.range));
  });
  const toggleAudio = safe(() => {
    if (cfg.audio) { pl.pause(); pl.clear(); tracks.current = []; cont.current = null; } // never deactivate lock screen: see player.js
    update({ audio: !cfg.audio });
  });
  const skip = (d) => { // next/previous ayah; if it is not in the playlist, start playing from it
    const k = ((cur ?? START[page.current]) + d + ALL.length) % ALL.length;
    const i = tracks.current.findIndex((t, j) => t.k === k && (d > 0 ? j > status.currentIndex : j < status.currentIndex));
    if (cur != null && i >= 0) pl.skipTo(i); else playFrom(k);
  };
  const download = async () => {
    cancel.current = false; setDl(0);
    try {
      const ok = await downloadAll(cfg.reciter, setDl, () => cancel.current);
      if (ok) update({ downloaded: { ...cfg.downloaded, [cfg.reciter]: true } });
    } catch { alert('فشل التحميل، تأكد من الاتصال بالإنترنت'); }
    setDl(null);
  };

  return (
    <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: '#fdf6e3' }}>
      <View style={st.bar}>
        <Pressable style={st.barBtn} onPress={() => setModal('index')}><MaterialIcons name="menu" size={22} color="#fff" /><Text style={st.barTxt}>الفهرس</Text></Pressable>
        <Pressable style={st.barBtn} onPress={() => update({ mode: cfg.mode === 'normal' ? 'comfort' : 'normal' })}>
          <MaterialIcons name="visibility" size={22} color="#fff" />
          <Text style={st.barTxt}>{cfg.mode === 'normal' ? 'خط كبير' : 'الصفحة كاملة'}</Text>
        </Pressable>
        <Pressable style={st.barBtn} onPress={() => setModal('settings')}><MaterialIcons name="settings" size={22} color="#fff" /><Text style={st.barTxt}>الإعدادات</Text></Pressable>
      </View>
      <FlatList ref={list} data={Q.pages} horizontal pagingEnabled inverted key={width + cfg.mode + cfg.zoom} onLayout={(e) => setListH(e.nativeEvent.layout.height)}
        keyExtractor={(_, i) => String(i)} initialNumToRender={2} windowSize={3} extraData={mark} initialScrollIndex={page.current}
        onMomentumScrollEnd={(e) => { page.current = Math.round(e.nativeEvent.contentOffset.x / width); }}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item, index: i }) => <Page lines={item} n={i + 1} width={width} height={listH || undefined} fit={cfg.mode === 'normal'} cur={mark} onAyah={onAyah} zoom={cfg.zoom} />} />
      <View style={st.player}>
        <Pressable style={st.hp} onPress={toggleAudio}><MaterialIcons name={cfg.audio ? 'headset' : 'headset-off'} size={28} color="#fff" /></Pressable>
        {cfg.audio && <>
          <Ico n="skip-next" on={() => skip(-1)} />
          <Ico n={status.playing ? 'pause' : 'play-arrow'} on={() => (status.playing ? pl.pause() : status.trackCount ? pl.play() : onAyah(ALL[cfg.last]?.page === page.current ? cfg.last : START[page.current]))} />
          <Ico n="skip-previous" on={() => skip(1)} />
          <Ico n="repeat" on={() => setModal('repeat')} />
        </>}
      </View>

      <Modal visible={modal === 'index'} onRequestClose={() => setModal(null)}>
        <SafeAreaProvider><SafeAreaView style={st.modal}>
          <FlatList data={Q.surahs} keyExtractor={(_, i) => String(i)}
            renderItem={({ item: [name, p], index: i }) => (
              <Pressable onPress={() => go(p)} style={st.row}>
                <Text style={st.rowTxt}>{ar(i + 1)}. {name}</Text><Text style={st.rowTxt}>{ar(p)}</Text>
              </Pressable>)} />
        </SafeAreaView></SafeAreaProvider>
      </Modal>

      <Modal visible={modal === 'repeat'} onRequestClose={() => setModal(null)}>
        <SafeAreaProvider><SafeAreaView style={st.modal}><ScrollView contentContainerStyle={{ padding: 16 }}>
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
                  <Pressable style={[st.prow, rep[pick] === i + 1 && { backgroundColor: '#efe0b9' }]}
                    onPress={() => { setRep(pick === 'fs' ? { ...rep, fs: i + 1, fa: 1 } : { ...rep, ts: i + 1, ta: COUNT[i] }); setPick(null); }}>
                    <Text style={st.rowTxt}>{ar(i + 1)}. {name}</Text>
                  </Pressable>)} />
            </View>
          </Pressable>
        </Modal></SafeAreaView></SafeAreaProvider>
      </Modal>

      <Modal visible={modal === 'settings'} onRequestClose={() => setModal(null)}>
        <SafeAreaProvider><SafeAreaView style={st.modal}>
          <View style={{ padding: 16 }}>
            <Text style={st.title}>حجم الخط في الوضع العادي</Text>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
              <Btn t="تكبير" on={() => update({ zoom: Math.min(maxZoom, +(cfg.zoom + 0.05).toFixed(2)) })} />
              <Text style={st.rowTxt}>{ar(Math.round(cfg.zoom * 100))}٪</Text>
              <Btn t="تصغير" on={() => update({ zoom: Math.max(0.8, +(cfg.zoom - 0.05).toFixed(2)) })} />
            </View>
            <Text style={st.title}>القارئ: {reciterOf(cfg.reciter).name} ({reciterOf(cfg.reciter).bitrate})</Text>
            {cfg.downloaded[cfg.reciter]
              ? <Btn t="✓ محمّل — حذف التحميل" style={st.btn2} on={() => { deleteDownload(cfg.reciter); const d = { ...cfg.downloaded }; delete d[cfg.reciter]; update({ downloaded: d }); }} />
              : dl == null ? <Btn t="تحميل المصحف كامل بصوت هذا القارئ" on={download} />
                : <Btn t={`جاري التحميل ${ar(Math.floor(dl * 100))}٪ — إلغاء`} style={st.btn2} on={() => { cancel.current = true; }} />}
            <Btn t="إغلاق" on={() => setModal(null)} style={st.btn2} />
          </View>
          <FlatList data={RECITERS} keyExtractor={(r) => r.subfolder}
            renderItem={({ item: r }) => (
              <Pressable onPress={() => dl == null && update({ reciter: r.subfolder })} style={[st.row, r.subfolder === cfg.reciter && { backgroundColor: '#efe0b9' }]}>
                <Text style={st.rowTxt}>{r.name}</Text><Text style={st.rowTxt}>{r.bitrate}{cfg.downloaded[r.subfolder] ? ' ✓' : ''}</Text>
              </Pressable>)} />
        </SafeAreaView></SafeAreaProvider>
      </Modal>
    </SafeAreaView></SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  page: { paddingHorizontal: 24, paddingVertical: 16 },
  pageFit: { paddingHorizontal: 6, paddingVertical: 4 },
  noLine: { borderTopWidth: 0, borderBottomWidth: 0 },
  head: { flexDirection: 'row-reverse', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: '#c9a85c' },
  headTxt: { fontFamily: F, fontSize: 16, color: '#8b6b2e', paddingTop: 4 },
  surah: { fontFamily: F, textAlign: 'center', color: '#5b3d0a', backgroundColor: '#efe0b9', borderWidth: 2, borderColor: '#8b6b2e', borderRadius: 4, marginVertical: 6 },
  qline: { fontFamily: 'Hafs', color: '#222', writingDirection: 'rtl' },
  flow: { fontSize: 24, lineHeight: 52, textAlign: 'right' },
  hl: { backgroundColor: '#cfe3ef' },
  num: { fontFamily: F, fontSize: 16, paddingVertical: 4, textAlign: 'center', color: '#8b6b2e', borderTopWidth: 1, borderColor: '#c9a85c' },
  more: { position: 'absolute', bottom: 8, alignSelf: 'center', backgroundColor: 'rgba(139,107,46,0.85)', borderRadius: 20, padding: 4 },
  hp: { position: 'absolute', left: 14, padding: 6 },
  barBtn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  bar: { flexDirection: 'row-reverse', justifyContent: 'space-between', padding: 10, backgroundColor: '#8b6b2e' },
  barTxt: { color: '#fff', fontSize: 16 },
  player: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 60, padding: 8, backgroundColor: '#8b6b2e' },
  btn: { backgroundColor: '#8b6b2e', borderRadius: 6, paddingVertical: 8, paddingHorizontal: 14, marginTop: 8, alignItems: 'center', borderWidth: 1, borderColor: '#efe0b9' },
  btn2: { backgroundColor: '#b59a63' },
  btnTxt: { color: '#fff', fontSize: 16 },
  modal: { flex: 1, backgroundColor: '#fdf6e3' },
  title: { fontFamily: F, fontSize: 20, color: '#5b3d0a', marginTop: 12, textAlign: 'right' },
  sub: { fontSize: 16, color: '#8b6b2e', marginTop: 12, textAlign: 'right', fontWeight: 'bold' },
  field: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  step: { marginTop: 0, paddingHorizontal: 6, paddingVertical: 4 },
  input: { borderWidth: 1, borderColor: '#c9a85c', borderRadius: 6, width: 64, padding: 6, textAlign: 'center', backgroundColor: '#fff', fontSize: 16 },
  pickTxt: { fontFamily: F, fontSize: 18, color: '#5b3d0a', borderWidth: 1, borderColor: '#c9a85c', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: '#fff', minWidth: 150, textAlign: 'center' },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  popup: { width: '80%', height: '70%', backgroundColor: '#fdf6e3', borderRadius: 12, overflow: 'hidden' },
  prow: { height: 52, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 16, borderBottomWidth: 1, borderColor: '#e5d5a8' },
  row: { flexDirection: 'row-reverse', justifyContent: 'space-between', padding: 14, borderBottomWidth: 1, borderColor: '#e5d5a8' },
  rowTxt: { fontFamily: F, fontSize: 18, color: '#3b2a0a' },
});
