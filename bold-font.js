// Thickens every glyph of a TrueType font by 1/32 em (each contour is moved outward by half of it). Not the phone's own bold: the
// page fonts hold thousands of contours drawn the wrong way round, which it hollows out. The advances are left as they are, so no
// word moves.
const winding = (x, y, cs) => { // of the outlines cs around a point
  let w = 0;
  for (const { X, Y, box } of cs) if (y >= box[0] && y <= box[1] && x >= box[2] && x <= box[3]) for (let i = 0, j = X.length - 1; i < X.length; j = i++) if ((Y[j] <= y) !== (Y[i] <= y) && X[j] + (y - Y[j]) * (X[i] - X[j]) / (Y[i] - Y[j]) > x) w += Y[i] > Y[j] ? 1 : -1;
  return w;
};
const outward = (c, cs) => { // 1: the outside is on the left of the contour, -1: on its right
  const n = c.X.length, step = Math.max(1, n >> 3); let vote = 0; // of about 8 edges, as strokes overlap
  for (let i = 0; i < n && Math.abs(vote) < 5; i += step) {
    const j = (i + 1) % n, dx = c.X[j] - c.X[i], dy = c.Y[j] - c.Y[i], len = Math.hypot(dx, dy); if (len < 3) continue;
    const x = (c.X[i] + c.X[j]) / 2 + 0.013, y = (c.Y[i] + c.Y[j]) / 2 + 0.017, l = winding(x - dy / len, y + dx / len, cs);
    if (!l) vote++; else if (!winding(x + dy / len, y - dx / len, cs)) vote--;
  }
  return vote < 0 ? -1 : 1;
};
const grow = ({ X, Y }, side, s) => { // each point moves s along the bisector of its corner, less where a neighbour is too close (as FreeType does)
  const n = X.length, nx = X.slice(), ny = Y.slice();
  for (let i = 0; i < n; i++) {
    let a = i, b = i;
    do a = (a + n - 1) % n; while (a !== i && X[a] === X[i] && Y[a] === Y[i]);
    do b = (b + 1) % n; while (b !== i && X[b] === X[i] && Y[b] === Y[i]);
    if (a === i || b === i) continue;
    const li = Math.hypot(X[i] - X[a], Y[i] - Y[a]), lo = Math.hypot(X[b] - X[i], Y[b] - Y[i]);
    const ix = (X[i] - X[a]) / li, iy = (Y[i] - Y[a]) / li, ox = (X[b] - X[i]) / lo, oy = (Y[b] - Y[i]) / lo, d = ix * ox + iy * oy + 1;
    if (d < 0.0625) continue;
    const q = side * (ox * iy - oy * ix), l = Math.min(li, lo), k = side * Math.min(s * q <= l * d ? s / d : l / q, 2 * s / Math.sqrt(2 * d)); // no spikes at sharp corners
    nx[i] = Math.round(X[i] - (iy + oy) * k); ny[i] = Math.round(Y[i] + (ix + ox) * k);
  }
  return { X: nx, Y: ny };
};

const glyphOf = (u, s) => (c) => { const z = u(s + 6); for (let i = 0; i < z; i += 2) if (c <= u(s + 14 + i)) { const f = u(s + 16 + z + i), r = s + 16 + 3 * z + i, d = u(s + 16 + 2 * z + i); return ((u(r) ? u(r + u(r) + 2 * (c - f)) : c) + d) & 65535; } }; // from the character map at s

// k: how much of the 1/32 em (below 0: thinner); h: how many times taller the letters become; fit: { character: [em added before it, how many
// times wider, how many times taller than that] }.
export function bolden(b, k = 1, h = 1, fit = {}) { // Uint8Array -> Uint8Array
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), T = {}, count = v.getUint16(4);
  for (let i = 0; i < count; i++) { const r = 12 + 16 * i; T[String.fromCharCode(...b.subarray(r, r + 4))] = { r, o: v.getUint32(r + 8), n: v.getUint32(r + 12) }; }
  const G = T.glyf.o, long = v.getInt16(T.head.o + 50), glyphs = v.getUint16(T.maxp.o + 4), metrics = v.getUint16(T.hhea.o + 34), s = (k * v.getUint16(T.head.o + 18)) / 64, m = Math.max(0, Math.ceil(s));
  const loc = (i) => (long ? v.getUint32(T.loca.o + 4 * i) : 2 * v.getUint16(T.loca.o + 2 * i)), loca = new Uint8Array(4 * (glyphs + 1)), lv = new DataView(loca.buffer);
  const out = new Uint8Array(T.glyf.n * 2 + 1024), w = new DataView(out.buffer), side = b.slice(T.hmtx.o, T.hmtx.o + T.hmtx.n), sv = new DataView(side.buffer);
  const gid = glyphOf((o) => v.getUint16(o), T.cmap.o + v.getUint32(T.cmap.o + 8)), size = {}; for (const c in fit) size[gid(c.charCodeAt(0))] = fit[c];
  let p = 0;
  for (let g = 0; g < glyphs; g++) {
    const [, wide = 1, high = 1] = size[g] || [], by = [wide, h * high];
    lv.setUint32(4 * g, p);
    let o = G + loc(g); const stop = G + loc(g + 1); if (o === stop) continue;
    const nc = v.getInt16(o);
    if (nc < 0) { out.set(b.subarray(o, stop), p); p += (stop - o + 3) & ~3; continue; } // made of other glyphs
    const ends = Array.from({ length: nc }, (_, i) => v.getUint16(o + 10 + 2 * i)), n = nc ? ends[nc - 1] + 1 : 0, flags = [], XY = [[], []];
    [-m, -m, m, m].forEach((e, i) => w.setInt16(p + 2 + 2 * i, Math.round(v.getInt16(o + 2 + 2 * i) * by[i % 2]) + e)); w.setInt16(p, nc);
    const lsb = g < metrics ? 4 * g + 2 : 4 * metrics + 2 * (g - metrics); sv.setInt16(lsb, Math.round(sv.getInt16(lsb) * wide) - m); // the box grew: same place
    ends.forEach((e, i) => w.setUint16(p + 10 + 2 * i, e)); p += 10 + 2 * nc; w.setUint16(p, 0); p += 2; // no hinting code
    o += 10 + 2 * nc; o += 2 + v.getUint16(o);
    while (flags.length < n) { const f = b[o++]; flags.push(f); if (f & 8) for (let r = b[o++]; r; r--) flags.push(f); }
    XY.forEach((A, k) => { let z = 0; for (const f of flags) { if (f & (2 << k)) z += f & (16 << k) ? b[o++] : -b[o++]; else if (!(f & (16 << k))) { z += v.getInt16(o); o += 2; } A.push(Math.round(z * by[k])); } });
    const cs = ends.map((e, i) => { const a = i ? ends[i - 1] + 1 : 0; const X = XY[0].slice(a, e + 1), Y = XY[1].slice(a, e + 1); return { X, Y, box: [Math.min(...Y), Math.max(...Y), Math.min(...X), Math.max(...X)] }; });
    const N = cs.map((c) => (c.X.length > 2 ? grow(c, outward(c, cs), s) : c)), D = ['X', 'Y'].map((k) => { let z = 0; return N.flatMap((c) => c[k]).map((q) => { const e = q - z; z = q; return e; }); });
    flags.forEach((f, i) => { let h = f & 0x41; D.forEach((A, k) => { const e = A[i]; if (!e) h |= 16 << k; else if (e > -256 && e < 256) h |= (2 << k) | (e > 0 ? 16 << k : 0); }); out[p++] = h; });
    D.forEach((A) => { for (const e of A) if (e > -256 && e < 256) { if (e) out[p++] = Math.abs(e); } else { w.setInt16(p, e); p += 2; } });
    p = (p + 3) & ~3;
  }
  lv.setUint32(4 * glyphs, p);
  const em = v.getUint16(T.head.o + 18);
  for (const [g, [x, wide]] of Object.entries(size)) { const a = sv.getUint16(4 * g); sv.setUint16(4 * g, Math.round(a * wide + (a >= 0.3 * em && x * em))); } // the narrower ones are pause marks, over the word before
  const N = { glyf: out.subarray(0, p), loca, hmtx: side }, all = Object.entries(T).map(([k, t]) => [t.r, N[k] || b.slice(t.o, t.o + t.n), k]); // the file again, table by table
  const file = new Uint8Array(all.reduce((a, [, d]) => a + ((d.length + 3) & ~3), 12 + 16 * count)), fv = new DataView(file.buffer); file.set(b.subarray(0, 12 + 16 * count));
  let z = 12 + 16 * count;
  for (const [r, d, k] of all) { file.set(d, z); fv.setUint32(r + 8, z); fv.setUint32(r + 12, d.length); if (k === 'head') fv.setInt16(z + 50, 1); if (k === 'hhea') { const e = v.getUint16(T.head.o + 18); fv.setInt16(z + 4, 1.24 * e); fv.setInt16(z + 6, -0.67 * e); } z += (d.length + 3) & ~3; }
  return file;
}

// The style of the mushaf pages: the letters a little taller and as bold as page 6's (scripts/weight.py), the same size on every line (scripts/letter-size.py), the words of page n set apart (scripts/spread.py).
export const restyle = (b, n, Q) => {
  const fit = {}; Q.v1[n - 1].forEach((l, i) => Array.isArray(l) && l.forEach(([, t]) => [...t].forEach((c, j) => { fit[c] = [j && Q.g1[n - 1][i], Q.x1[n - 1][i], Q.z1[n - 1][i]]; })));
  return bolden(b, Q.k1[n - 1] / 100, 1.1, fit);
};

// Tajweed colors: a font out of bolden with some of its letters painted. words: quran.json's c1, made once from the QCF V4 Tajweed fonts and checked
// by eye (no script makes it again: keep it when quran.json is rebuilt), a string for each
// colored word, its character then one mark per contour: a digit, its color (0: that of the text, not left to the phone: Android draws it black, also at night), or (...) for a contour that joins letters of
// several colors: the points where it is cut, in order, each two characters (its segment and 1/64 of it) and one for the piece that starts there
// (8 x its number + its color). colors: 10 hex colors. Every color of a word becomes a glyph, stacked by a COLR table.
const at = ([a, c, b], t) => [0, 1].map((k) => (c ? (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t * t * b[k] : a[k] + (b[k] - a[k]) * t));
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const sub = (s, t, u) => { const p = at(s, t), q = at(s, u), c = s[1]; return [p, c && [0, 1].map((k) => (1 - t) * (1 - u) * s[0][k] + (t + u - 2 * t * u) * c[k] + t * u * s[2][k]), q]; }; // from t to u of a segment
export function tint(b, words, colors) { // Uint8Array -> Uint8Array
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u = (o) => v.getUint16(o), T = {};
  for (let i = 0; i < u(4); i++) { const r = 12 + 16 * i, o = v.getUint32(r + 8); T[String.fromCharCode(...b.subarray(r, r + 4))] = b.subarray(o, o + v.getUint32(r + 12)); }
  const G = T.glyf.byteOffset - b.byteOffset, L = T.loca.byteOffset - b.byteOffset, M = T.hmtx.byteOffset - b.byteOffset, n = u(T.maxp.byteOffset - b.byteOffset + 4), s = T.cmap.byteOffset - b.byteOffset + v.getUint32(T.cmap.byteOffset - b.byteOffset + 8);
  const m = u(T.hhea.byteOffset - b.byteOffset + 34); T.hmtx = new Uint8Array(Array.from({ length: n }, (_, i) => [...b.subarray(M + 4 * Math.min(i, m - 1), M + 4 * Math.min(i, m - 1) + 2), ...b.subarray(i < m ? M + 4 * i + 2 : M + 2 * m + 2 * i, (i < m ? M + 4 * i + 2 : M + 2 * m + 2 * i) + 2)]).flat()); // each glyph its own
  const gid = glyphOf(u, s);
  const base = [], layers = [], extra = [], w16 = (...a) => a.flatMap((x) => [(x >> 8) & 255, x & 255]), w32 = (x) => w16(x >>> 16, x & 65535);
  for (const w of words) {
    const g = gid(w.charCodeAt(0)); let o = G + v.getUint32(L + 4 * g), q = 1, first = 0; const nc = u(o), ends = Array.from({ length: nc }, (_, i) => u(o + 10 + 2 * i)), N = ends[nc - 1] + 1, on = [], XY = [[], []], by = {};
    o += 10 + 2 * nc; o += 2 + u(o);
    while (on.length < N) { const f = b[o++]; on.push(f); if (f & 8) for (let r = b[o++]; r; r--) on.push(f); }
    XY.forEach((A, k) => { let c = 0; for (const f of on) { if (f & (2 << k)) c += f & (16 << k) ? b[o++] : -b[o++]; else if (!(f & (16 << k))) { c += v.getInt16(o); o += 2; } A.push(c); } });
    for (const end of ends) {
      const P = []; for (let i = first; i <= end; i++) P.push([XY[0][i], XY[1][i], on[i] & 1]); first = end + 1;
      if (w[q] !== '(') { (by[w[q++]] ||= []).push(P); continue; }
      const cuts = []; for (q++; w[q] !== ')'; q += 3) { const [i, t, p] = [0, 1, 2].map((k) => w.charCodeAt(q + k) - 48); cuts.push([i, t / 64, p]); } q++;
      const S = [], k = P.findIndex((p) => p[2]); let a = P[k], c = null; // the contour as segments: from, control point, to
      for (let i = 1; i <= P.length; i++) { const p = P[(k + i) % P.length]; if (p[2]) { S.push([a, c, p]); a = p; c = null; } else { if (c) { const m = mid(c, p); S.push([a, c, m]); a = m; } c = p; } }
      const pieces = {};
      cuts.forEach(([i, t, p], j) => { // from this cut to the next one
        const [e, f] = cuts[(j + 1) % cuts.length], out = (pieces[p] ||= []), add = ([x, y, r]) => { out.push([...x, 1]); if (y) out.push([...y, 0]); out.push([...r, 1]); };
        if (i === e && t < f) return add(sub(S[i], t, f));
        add(sub(S[i], t, 1)); for (let x = (i + 1) % S.length; x !== e; x = (x + 1) % S.length) add(S[x].map((r) => r && [r[0], r[1]])); if (f) add(sub(S[e], 0, f));
      });
      for (const [p, out] of Object.entries(pieces)) (by[p & 7 ? (p & 7) + 2 : 0] ||= []).push(out.map(([x, y, r]) => [Math.round(x), Math.round(y), r]).filter((r, i, A) => !i || r[0] !== A[i - 1][0] || r[1] !== A[i - 1][1]));
    }
    const list = Object.entries(by); base.push([g, layers.length, list.length]);
    for (const [color, cs] of list) {
      const all = cs.flat(), X = all.map((p) => p[0]), Y = all.map((p) => p[1]), x0 = Math.min(...X); let e = -1;
      const d = [w16(cs.length, x0, Math.min(...Y), Math.max(...X), Math.max(...Y)), ...cs.map((c) => w16(e += c.length)), [0, 0], all.map((p) => p[2]), ...[X, Y].map((A) => A.flatMap((x, i) => w16(x - (i ? A[i - 1] : 0))))].flat(); while (d.length & 3) d.push(0);
      layers.push([n + extra.length, +color]); extra.push([d, u(M + 4 * Math.min(g, m - 1)), x0]);
    }
  }
  base.sort((a, c) => a[0] - c[0]);
  const join = (a, d) => { const r = new Uint8Array(a.length + d.length); r.set(a); r.set(d, a.length); return r; }, put = (t, o, x) => { T[t] = T[t].slice(); T[t].set(w16(x), o); };
  let end = v.getUint32(L + 4 * n); T.loca = join(T.loca, extra.flatMap(([d]) => w32(end += d.length))); T.glyf = join(T.glyf, extra.flatMap((x) => x[0])); T.hmtx = join(T.hmtx, extra.flatMap(([, a, l]) => w16(a, l)));
  put('maxp', 4, n + extra.length); put('hhea', 34, n + extra.length); T.post = T.post.slice(0, 32); T.post.set([0, 3, 0, 0]); // without names
  T.COLR = new Uint8Array([w16(0, base.length), w32(14), w32(14 + 6 * base.length), w16(layers.length), ...base.map((x) => w16(...x)), ...layers.map((x) => w16(...x))].flat());
  T.CPAL = new Uint8Array([w16(0, colors.length, 1, colors.length), w32(14), w16(0), ...colors.map((c) => [5, 3, 1].map((k) => parseInt(c.slice(k, k + 2), 16)).concat(255))].flat());
  const tags = Object.keys(T).sort(), pad = (x) => (x + 3) & ~3, file = new Uint8Array(tags.reduce((a, t) => a + pad(T[t].length), 12 + 16 * tags.length)), p2 = 2 ** Math.floor(Math.log2(tags.length)); let o = 12 + 16 * tags.length;
  file.set([...b.subarray(0, 4), ...w16(tags.length, 16 * p2, Math.log2(p2), 16 * (tags.length - p2))]);
  tags.forEach((t, i) => { file.set([...[...t].map((c) => c.charCodeAt(0)), 0, 0, 0, 0, ...w32(o), ...w32(T[t].length)], 12 + 16 * i); file.set(T[t], o); o += pad(T[t].length); });
  return file;
}
