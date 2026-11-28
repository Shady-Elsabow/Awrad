import { useEffect, useRef, useState } from 'react';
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
const START = Q.pages.reduce((acc, p, i) => [...acc, acc[i] + p.length], [0]);
const DEFAULT = { mode: 'comfort', reciter: 'Alafasy_64kbps', reciterName: 'Alafasy', downloaded: {} };

function Page({ ayahs, n, width, height, fit, cur, onAyah }) {
  const [fs, setFs] = useState(22);
  const [H, setH] = useState(0);
  const [h, seth] = useState(0);
  useEffect(() => { if (fit && H && h > H) setFs((f) => f * Math.sqrt(H / h) * 0.97); }, [H, h]);
  const groups = [];
  ayahs.forEach(([s, a, , t], i) => {
    if (a === 1 || !groups.length) groups.push({ s: a === 1 && s, items: [] });
    groups[groups.length - 1].items.push({ k: START[n - 1] + i, a, t });
  });
  const txt = { fontSize: fs, lineHeight: fs * 2.1 };
  const body = (
    <View onLayout={(e) => seth(e.nativeEvent.layout.height)}>
      {groups.map((g, i) => (
        <View key={i}>
          {g.s && <Text style={[st.surah, { fontSize: fs }]}>{Q.surahs[g.s - 1][0]}</Text>}
          {g.s && g.s !== 1 && g.s !== 9 && <Text style={[st.basmala, txt]}>بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</Text>}
          <Text style={[st.text, txt]}>
            {g.items.map(({ k, a, t }) => (
              <Text key={k} onPress={() => onAyah(k)} style={k === cur && st.hl}>{`${t} ﴿${ar(a)}﴾ `}</Text>
            ))}
          </Text>
        </View>
      ))}
    </View>
  );
  return (
    <View style={[st.page, { width, height }]}>
      <View style={st.head}>
        <Text style={st.headTxt}>{Q.surahs[ayahs[0][0] - 1][0]}</Text>
        <Text style={st.headTxt}>الجزء {ar(ayahs[0][2])}</Text>
      </View>
      {fit
        ? <View style={{ flex: 1, overflow: 'hidden', paddingVertical: 6 }} onLayout={(e) => setH(e.nativeEvent.layout.height - 12)}>{body}</View>
        : <ScrollView contentContainerStyle={{ paddingVertical: 10 }}>{body}</ScrollView>}
      <Text style={st.num}>{ar(n)}</Text>
    </View>
  );
}

const Btn = ({ t, on, style }) => <Pressable onPress={on} style={[st.btn, style]}><Text style={st.btnTxt}>{t}</Text></Pressable>;
const Num = ({ label, v, set }) => (
  <View style={st.field}><Text style={st.rowTxt}>{label}</Text>
    <TextInput style={st.input} keyboardType="numeric" value={String(v)} onChangeText={(x) => set(parseInt(x) || 0)} /></View>
);

export default function App() {
  const [loaded] = useFonts({ AmiriQuran_400Regular });
  const { width } = useWindowDimensions();
  const [modal, setModal] = useState(null); // 'index' | 'settings' | 'repeat'
  const [cfg, setCfg] = useState(() => ({ ...DEFAULT, ...loadSettings() }));
  const [rep, setRep] = useState({ fs: 1, fa: 1, ts: 1, ta: 7, ayah: 1, range: 1 });
  const [dl, setDl] = useState(null); // download progress 0..1
  const [listH, setListH] = useState(0);
  const cancel = useRef(false);
  const tracks = useRef([]);
  const cont = useRef(null); // continuous mode: next ayah index to append
  const list = useRef();
  const page = useRef(0);
  const pl = useAudioPlaylist();
  const status = useAudioPlaylistStatus(pl);
  const cur = status.trackCount ? tracks.current[status.currentIndex]?.k : null;
  const update = (c) => { const n = { ...cfg, ...c }; setCfg(n); saveSettings(n); };

  useEffect(() => {
    if (cur == null) return;
    const p = ALL[cur].page;
    if (p !== page.current) { page.current = p; list.current?.scrollToIndex({ index: p, animated: true }); }
    const { s, a } = ALL[cur];
    pl.updateLockScreenMetadata({ title: `${Q.surahs[s - 1][0]} - آية ${ar(a)}`, artist: cfg.reciterName });
  }, [cur]);

  useEffect(() => { // continuous playback: append the next surah near the end, wrap to Al-Fatiha
    const c = cont.current;
    if (!c || !status.trackCount || status.trackCount - status.currentIndex > 5) return;
    const e = surahEnd(c.next), t = buildTracks(cfg.reciter, c.next, e, c.rep, 1);
    tracks.current.push(...t); t.forEach((x) => pl.add({ uri: x.uri }));
    c.next = (e + 1) % ALL.length;
  }, [status.currentIndex, status.trackCount]);

  if (!loaded) return null;
  const go = (p) => { setModal(null); page.current = p - 1; list.current.scrollToIndex({ index: p - 1, animated: false }); };
  const play = (from, to, ayahRep, rangeRep) => {
    tracks.current = buildTracks(cfg.reciter, from, to, ayahRep, rangeRep);
    const { s } = ALL[from];
    startPlaylist(pl, tracks.current, Q.surahs[s - 1][0]);
  };
  const onAyah = (k) => {
    const { s, a } = ALL[k];
    const end = surahEnd(k);
    setRep((r) => ({ ...r, fs: s, fa: a, ts: s, ta: ALL[end].a }));
    cont.current = { next: (end + 1) % ALL.length, rep: Math.max(1, rep.ayah) };
    play(k, end, cont.current.rep, 1);
  };
  const playRange = () => {
    const from = indexOf(rep.fs, rep.fa), to = indexOf(rep.ts, rep.ta);
    if (from < 0 || to < from) return alert('نطاق الآيات غير صحيح');
    setModal(null); cont.current = null; play(from, to, Math.max(1, rep.ayah), Math.max(1, rep.range));
  };
  const skip = (d) => { // jump to the next/previous different ayah
    let i = status.currentIndex;
    while (tracks.current[i + d] && tracks.current[i + d].k === cur) i += d;
    if (tracks.current[i + d]) pl.skipTo(i + d);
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
        <Pressable onPress={() => setModal('index')}><Text style={st.barTxt}>☰ الفهرس</Text></Pressable>
        <Pressable onPress={() => setModal('settings')}><Text style={st.barTxt}>⚙ الإعدادات</Text></Pressable>
      </View>
      <FlatList ref={list} data={Q.pages} horizontal pagingEnabled inverted key={width + cfg.mode} onLayout={(e) => setListH(e.nativeEvent.layout.height)}
        keyExtractor={(_, i) => String(i)} initialNumToRender={2} windowSize={3} extraData={cur}
        onMomentumScrollEnd={(e) => { page.current = Math.round(e.nativeEvent.contentOffset.x / width); }}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item, index: i }) => <Page ayahs={item} n={i + 1} width={width} height={listH || undefined} fit={cfg.mode === 'normal'} cur={cur} onAyah={onAyah} />} />
      <View style={st.player}>
          <Btn t="⏭" on={() => skip(1)} />
          <Btn t={status.playing ? '⏸' : '▶'} on={() => (status.playing ? pl.pause() : status.trackCount ? pl.play() : onAyah(START[page.current]))} />
          <Btn t="⏮" on={() => skip(-1)} />
          <Pressable onPress={() => setModal('repeat')} style={st.btn}><MaterialIcons name="repeat" size={22} color="#fff" /></Pressable>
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
          <Num label="رقم السورة" v={rep.fs} set={(v) => setRep({ ...rep, fs: v })} />
          <Num label="رقم الآية" v={rep.fa} set={(v) => setRep({ ...rep, fa: v })} />
          <Text style={st.sub}>إلى</Text>
          <Num label="رقم السورة" v={rep.ts} set={(v) => setRep({ ...rep, ts: v })} />
          <Num label="رقم الآية" v={rep.ta} set={(v) => setRep({ ...rep, ta: v })} />
          <Text style={st.sub}>عدد المرات</Text>
          <Num label="تكرار كل آية" v={rep.ayah} set={(v) => setRep({ ...rep, ayah: v })} />
          <Num label="تكرار المقطع كله" v={rep.range} set={(v) => setRep({ ...rep, range: v })} />
          <Btn t="▶ تشغيل" on={playRange} style={{ marginTop: 16 }} />
          <Btn t="إغلاق" on={() => setModal(null)} style={st.btn2} />
        </ScrollView></SafeAreaView></SafeAreaProvider>
      </Modal>

      <Modal visible={modal === 'settings'} onRequestClose={() => setModal(null)}>
        <SafeAreaProvider><SafeAreaView style={st.modal}>
          <View style={{ padding: 16 }}>
            <Text style={st.title}>طريقة العرض</Text>
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              <Btn t="مريح للعين (خط كبير)" on={() => update({ mode: 'comfort' })} style={cfg.mode !== 'comfort' && st.btn2} />
              <Btn t="عادي (الصفحة كاملة)" on={() => update({ mode: 'normal' })} style={cfg.mode !== 'normal' && st.btn2} />
            </View>
            <Text style={st.title}>القارئ: {cfg.reciterName} ({cfg.reciter.split('_').pop()})</Text>
            {cfg.downloaded[cfg.reciter]
              ? <Btn t="✓ محمّل — حذف التحميل" style={st.btn2} on={() => { deleteDownload(cfg.reciter); const d = { ...cfg.downloaded }; delete d[cfg.reciter]; update({ downloaded: d }); }} />
              : dl == null ? <Btn t="⬇ تحميل المصحف كامل بصوت هذا القارئ" on={download} />
                : <Btn t={`جاري التحميل ${ar(Math.floor(dl * 100))}٪ — إلغاء`} style={st.btn2} on={() => { cancel.current = true; }} />}
            <Btn t="إغلاق" on={() => setModal(null)} style={st.btn2} />
          </View>
          <FlatList data={RECITERS} keyExtractor={(r) => r.subfolder}
            renderItem={({ item: r }) => (
              <Pressable onPress={() => dl == null && update({ reciter: r.subfolder, reciterName: r.name })} style={[st.row, r.subfolder === cfg.reciter && { backgroundColor: '#efe0b9' }]}>
                <Text style={st.rowTxt}>{r.name}</Text><Text style={st.rowTxt}>{r.bitrate}{cfg.downloaded[r.subfolder] ? ' ✓' : ''}</Text>
              </Pressable>)} />
        </SafeAreaView></SafeAreaProvider>
      </Modal>
    </SafeAreaView></SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  page: { paddingHorizontal: 24, paddingVertical: 16 },
  head: { flexDirection: 'row-reverse', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: '#c9a85c' },
  headTxt: { fontFamily: F, fontSize: 16, color: '#8b6b2e', paddingTop: 4 },
  surah: { fontFamily: F, textAlign: 'center', color: '#5b3d0a', backgroundColor: '#efe0b9', borderWidth: 2, borderColor: '#8b6b2e', borderRadius: 4, marginVertical: 6 },
  basmala: { fontFamily: F, textAlign: 'center', color: '#222' },
  text: { fontFamily: F, textAlign: 'justify', writingDirection: 'rtl', color: '#222' },
  hl: { backgroundColor: '#cfe3ef' },
  num: { fontFamily: F, fontSize: 16, paddingVertical: 4, textAlign: 'center', color: '#8b6b2e', borderTopWidth: 1, borderColor: '#c9a85c' },
  bar: { flexDirection: 'row-reverse', justifyContent: 'space-between', padding: 10, backgroundColor: '#8b6b2e' },
  barTxt: { color: '#fff', fontSize: 16 },
  player: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 8, backgroundColor: '#8b6b2e' },
  btn: { backgroundColor: '#8b6b2e', borderRadius: 6, paddingVertical: 8, paddingHorizontal: 14, marginTop: 8, alignItems: 'center', borderWidth: 1, borderColor: '#efe0b9' },
  btn2: { backgroundColor: '#b59a63' },
  btnTxt: { color: '#fff', fontSize: 16 },
  modal: { flex: 1, backgroundColor: '#fdf6e3' },
  title: { fontFamily: F, fontSize: 20, color: '#5b3d0a', marginTop: 12, textAlign: 'right' },
  sub: { fontSize: 16, color: '#8b6b2e', marginTop: 12, textAlign: 'right', fontWeight: 'bold' },
  field: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  input: { borderWidth: 1, borderColor: '#c9a85c', borderRadius: 6, width: 90, padding: 6, textAlign: 'center', backgroundColor: '#fff', fontSize: 16 },
  row: { flexDirection: 'row-reverse', justifyContent: 'space-between', padding: 14, borderBottomWidth: 1, borderColor: '#e5d5a8' },
  rowTxt: { fontFamily: F, fontSize: 18, color: '#3b2a0a' },
});
