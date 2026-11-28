import { useRef, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, Text, View, useWindowDimensions, StyleSheet } from 'react-native';
import { useFonts, AmiriQuran_400Regular } from '@expo-google-fonts/amiri-quran';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Q from './quran.json';

const ar = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const F = 'AmiriQuran_400Regular';

function Page({ ayahs, n, width }) {
  const groups = [];
  ayahs.forEach(([s, a, , t]) => {
    if (a === 1) groups.push({ s, items: [] });
    if (!groups.length) groups.push({ items: [] });
    groups[groups.length - 1].items.push(`${t} ﴿${ar(a)}﴾ `);
  });
  return (
    <View style={[st.page, { width }]}>
      <View style={st.frame}>
        <View style={st.head}>
          <Text style={st.headTxt}>{Q.surahs[ayahs[0][0] - 1][0]}</Text>
          <Text style={st.headTxt}>الجزء {ar(ayahs[0][2])}</Text>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 32, paddingVertical: 16 }}>
          {groups.map((g, i) => (
            <View key={i}>
              {g.s && <Text style={st.surah}>{Q.surahs[g.s - 1][0]}</Text>}
              {g.s && g.s !== 1 && g.s !== 9 && <Text style={st.basmala}>بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</Text>}
              <Text style={st.text}>{g.items.join('')}</Text>
            </View>
          ))}
        </ScrollView>
        <Text style={st.num}>{ar(n)}</Text>
      </View>
    </View>
  );
}

export default function App() {
  const [loaded] = useFonts({ AmiriQuran_400Regular });
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(false);
  const list = useRef();
  if (!loaded) return null;
  const go = (p) => { setIndex(false); list.current.scrollToIndex({ index: p - 1, animated: false }); };
  return (
    <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: '#fdf6e3' }}>
      <Pressable onPress={() => setIndex(true)} style={st.bar}><Text style={st.barTxt}>☰ فهرس السور</Text></Pressable>
      <FlatList ref={list} data={Q.pages} horizontal pagingEnabled inverted key={width}
        keyExtractor={(_, i) => String(i)} initialNumToRender={2} windowSize={3}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item, index: i }) => <Page ayahs={item} n={i + 1} width={width} />} />
      <Modal visible={index} onRequestClose={() => setIndex(false)}>
        <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: '#fdf6e3' }}>
        <FlatList data={Q.surahs} keyExtractor={(_, i) => String(i)}
          renderItem={({ item: [name, p], index: i }) => (
            <Pressable onPress={() => go(p)} style={st.row}>
              <Text style={st.rowTxt}>{ar(i + 1)}. {name}</Text><Text style={st.rowTxt}>{ar(p)}</Text>
            </Pressable>)} />
        </SafeAreaView></SafeAreaProvider>
      </Modal>
    </SafeAreaView></SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  page: { paddingHorizontal: 24, paddingVertical: 24 },
  frame: { flex: 1, borderWidth: 3, borderColor: '#8b6b2e', borderRadius: 6, backgroundColor: '#fffaf0', padding: 10, outlineColor: '#c9a85c' },
  head: { flexDirection: 'row-reverse', justifyContent: 'space-between', paddingHorizontal: 10, borderBottomWidth: 1, borderColor: '#c9a85c' },
  headTxt: { fontFamily: F, fontSize: 16, color: '#8b6b2e', paddingTop: 4 },
  surah: { fontFamily: F, fontSize: 22, textAlign: 'center', color: '#5b3d0a', backgroundColor: '#efe0b9', borderWidth: 2, borderColor: '#8b6b2e', borderRadius: 4, marginVertical: 8 },
  basmala: { fontFamily: F, fontSize: 22, textAlign: 'center', color: '#222' },
  text: { fontFamily: F, fontSize: 22, lineHeight: 50, textAlign: 'justify', writingDirection: 'rtl', color: '#222' },
  num: { fontFamily: F, fontSize: 16, paddingVertical: 4, textAlign: 'center', color: '#8b6b2e', borderTopWidth: 1, borderColor: '#c9a85c' },
  bar: { padding: 8, alignItems: 'flex-end', backgroundColor: '#8b6b2e' },
  barTxt: { color: '#fff', fontSize: 16 },
  row: { flexDirection: 'row-reverse', justifyContent: 'space-between', padding: 14, borderBottomWidth: 1, borderColor: '#e5d5a8' },
  rowTxt: { fontFamily: F, fontSize: 20, color: '#3b2a0a' },
});
