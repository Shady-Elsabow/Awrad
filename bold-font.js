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

// The colored Tajweed font made to stand where the plain one does: x[i] is the width, in percent, of the glyph of U+FC41 + i and of its
// color layers (its fraction: blank to add on the right, in em). Returns the factor of each glyph, and in thin the small frames around some marks (color 14), which stay as they are.
const factors = (v, T, x) => {
  const F = { thin: {} }, u = (o) => v.getUint16(o), s = T.cmap.o + v.getUint32(T.cmap.o + 8), z = u(s + 6), C = T.COLR.o, B = C + v.getUint32(C + 4), L = C + v.getUint32(C + 8);
  for (let i = 0; i < z; i += 2) for (let c = u(s + 16 + z + i), r = s + 16 + 3 * z + i; c <= u(s + 14 + i); c++) if (x[c - 0xfc41]) F[((u(r) ? u(r + u(r) + 2 * (c - u(s + 16 + z + i))) : c) + u(s + 16 + 2 * z + i)) & 65535] = x[c - 0xfc41];
  for (let i = B; i < B + 6 * u(C + 2); i += 6) if (F[u(i)]) for (let j = 0; j < u(i + 4); j++) { const l = L + 4 * (u(i + 2) + j); F[u(l)] = F[u(i)]; if (u(l + 2) === 14) F.thin[u(l)] = 1; }
  return F;
};

// k: how much of the 1/32 em; h: how many times taller the letters become; for a Tajweed font also x (see factors) and em, its new units per em.
export function bolden(b, k = 1, h = 1, x, em) { // Uint8Array -> Uint8Array
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), T = {}, count = v.getUint16(4);
  for (let i = 0; i < count; i++) { const r = 12 + 16 * i; T[String.fromCharCode(...b.subarray(r, r + 4))] = { r, o: v.getUint32(r + 8), n: v.getUint32(r + 12) }; }
  const G = T.glyf.o, long = v.getInt16(T.head.o + 50), glyphs = v.getUint16(T.maxp.o + 4), metrics = v.getUint16(T.hhea.o + 34), s = (k * (em || v.getUint16(T.head.o + 18))) / 64, m = Math.ceil(s);
  const loc = (i) => (long ? v.getUint32(T.loca.o + 4 * i) : 2 * v.getUint16(T.loca.o + 2 * i)), loca = new Uint8Array(4 * (glyphs + 1)), lv = new DataView(loca.buffer);
  const out = new Uint8Array(T.glyf.n * 2 + 1024), w = new DataView(out.buffer), side = b.slice(T.hmtx.o, T.hmtx.o + T.hmtx.n), sv = new DataView(side.buffer);
  const F = x ? factors(v, T, x) : {};
  let p = 0;
  for (let g = 0; g < glyphs; g++) {
    lv.setUint32(4 * g, p); const f1 = F[g] ? Math.floor(F[g]) / 100 : 1; if (F[g]) sv.setUint16(4 * g, Math.round(sv.getUint16(4 * g) * f1 + (F[g] % 1) * em));
    let o = G + loc(g); const stop = G + loc(g + 1); if (o === stop) continue;
    const nc = v.getInt16(o);
    if (nc < 0) { out.set(b.subarray(o, stop), p); p += (stop - o + 3) & ~3; continue; } // made of other glyphs
    const ends = Array.from({ length: nc }, (_, i) => v.getUint16(o + 10 + 2 * i)), n = nc ? ends[nc - 1] + 1 : 0, flags = [], XY = [[], []];
    [-m, -m, m, m].forEach((e, i) => w.setInt16(p + 2 + 2 * i, Math.round(v.getInt16(o + 2 + 2 * i) * (i % 2 ? h : f1)) + e)); w.setInt16(p, nc);
    const lsb = g < metrics ? 4 * g + 2 : 4 * metrics + 2 * (g - metrics); sv.setInt16(lsb, Math.round(sv.getInt16(lsb) * f1) - m); // the box grew: same place
    ends.forEach((e, i) => w.setUint16(p + 10 + 2 * i, e)); p += 10 + 2 * nc; w.setUint16(p, 0); p += 2; // no hinting code
    o += 10 + 2 * nc; o += 2 + v.getUint16(o);
    while (flags.length < n) { const f = b[o++]; flags.push(f); if (f & 8) for (let r = b[o++]; r; r--) flags.push(f); }
    XY.forEach((A, k) => { let z = 0; for (const f of flags) { if (f & (2 << k)) z += f & (16 << k) ? b[o++] : -b[o++]; else if (!(f & (16 << k))) { z += v.getInt16(o); o += 2; } A.push(Math.round(z * (k ? h : f1))); } });
    const cs = ends.map((e, i) => { const a = i ? ends[i - 1] + 1 : 0; const X = XY[0].slice(a, e + 1), Y = XY[1].slice(a, e + 1); return { X, Y, box: [Math.min(...Y), Math.max(...Y), Math.min(...X), Math.max(...X)] }; });
    const N = cs.map((c) => (c.X.length > 2 && !F.thin?.[g] ? grow(c, outward(c, cs), s) : c)), D = ['X', 'Y'].map((k) => { let z = 0; return N.flatMap((c) => c[k]).map((q) => { const e = q - z; z = q; return e; }); });
    flags.forEach((f, i) => { let h = f & 0x41; D.forEach((A, k) => { const e = A[i]; if (!e) h |= 16 << k; else if (e > -256 && e < 256) h |= (2 << k) | (e > 0 ? 16 << k : 0); }); out[p++] = h; });
    D.forEach((A) => { for (const e of A) if (e > -256 && e < 256) { if (e) out[p++] = Math.abs(e); } else { w.setInt16(p, e); p += 2; } });
    p = (p + 3) & ~3;
  }
  lv.setUint32(4 * glyphs, p);
  const N = { glyf: out.subarray(0, p), loca, hmtx: side, ...(x && { GPOS: new Uint8Array([0, 1, 0, 0, 0, 10, 0, 12, 0, 14, 0, 0, 0, 0, 0, 0]) }) }, all = Object.entries(T).map(([k, t]) => [t.r, N[k] || b.slice(t.o, t.o + t.n), k]); // the file again, table by table
  const file = new Uint8Array(all.reduce((a, [, d]) => a + ((d.length + 3) & ~3), 12 + 16 * count)), fv = new DataView(file.buffer); file.set(b.subarray(0, 12 + 16 * count));
  let z = 12 + 16 * count;
  for (const [r, d, k] of all) { file.set(d, z); fv.setUint32(r + 8, z); fv.setUint32(r + 12, d.length); if (k === 'head') { fv.setInt16(z + 50, 1); if (em) fv.setUint16(z + 18, em); } if (k === 'hhea') { const e = em || v.getUint16(T.head.o + 18); fv.setInt16(z + 4, 1.24 * e); fv.setInt16(z + 6, -0.67 * e); } if (k === 'OS/2') file[z + 63] &= 127; /* these heights, not the ones in OS/2 */ z += (d.length + 3) & ~3; }
  return file;
}
