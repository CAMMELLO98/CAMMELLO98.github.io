/* Object counter for the browser: background, Otsu threshold, distance transform, watershed. Textbook methods, written for
   this page: it is not the code of Metriqa. Everything runs on the device of the reader, no picture is sent anywhere. */
(function (root) {
'use strict';

/* The channel (0 red, 1 green, 2 blue) where the picture has most contrast. */
function pickChannel(px) {
  const n = px.length / 4, step = Math.max(1, Math.floor(n / 80000));
  let best = 0, top = -1;
  for (let c = 0; c < 3; c++) {
    const h = new Uint32Array(256); let m = 0;
    for (let i = 0; i < n; i += step) { h[px[4 * i + c]]++; m++; }
    const q = p => { let s = 0; for (let v = 0; v < 256; v++) { s += h[v]; if (s >= p * m) return v; } return 255; };
    const mid = q(.5), spread = Math.max(q(.99) - mid, mid - q(.01));
    if (spread > top + 3) { top = spread; best = c; }
  }
  return best;
}

/* Background: median of a wide window, on a reduced copy of the picture. */
function background(g, w, h) {
  const f = Math.max(1, Math.ceil(Math.max(w, h) / 150)), sw = Math.ceil(w / f), sh = Math.ceil(h / f);
  const s = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let a = 0, n = 0;
    for (let j = y * f; j < Math.min(h, y * f + f); j++) for (let i = x * f; i < Math.min(w, x * f + f); i++) { a += g[j * w + i]; n++; }
    s[y * sw + x] = Math.round(a / n);
  }
  const r = Math.max(4, Math.round(Math.max(sw, sh) / 8)), b = new Float32Array(sw * sh), hist = new Int32Array(256);
  for (let y = 0; y < sh; y++) {
    hist.fill(0); let n = 0;
    const y0 = Math.max(0, y - r), y1 = Math.min(sh - 1, y + r);
    const col = (x, d) => { if (x < 0 || x >= sw) return; for (let j = y0; j <= y1; j++) hist[s[j * sw + x]] += d; n += d * (y1 - y0 + 1); };
    for (let x = 0; x < r; x++) col(x, 1);
    for (let x = 0; x < sw; x++) {
      col(x + r, 1); if (x > r) col(x - r - 1, -1);
      let a = 0, v = 0; while ((a += hist[v]) * 2 < n) v++;
      b[y * sw + x] = v;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + .5) / f - .5)), j = Math.min(sh - 1, Math.floor(fy)), j2 = Math.min(sh - 1, j + 1), ty = fy - j;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + .5) / f - .5)), i = Math.floor(fx), i2 = Math.min(sw - 1, i + 1), tx = fx - i;
      out[y * w + x] = (b[j * sw + i] * (1 - tx) + b[j * sw + i2] * tx) * (1 - ty) + (b[j2 * sw + i] * (1 - tx) + b[j2 * sw + i2] * tx) * ty;
    }
  }
  return out;
}

/* Light smoothing, 1-2-1 in both directions. */
function smooth(a, w, h) {
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; t[i] = (a[x ? i - 1 : i] + 2 * a[i] + a[x < w - 1 ? i + 1 : i]) / 4;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; o[i] = (t[y ? i - w : i] + 2 * t[i] + t[y < h - 1 ? i + w : i]) / 4;
  }
  return o;
}

/* The slow part, done once for each picture. polarity: 0 automatic, 1 bright objects, -1 dark objects. */
function prepare(px, w, h, polarity) {
  const n = w * h, c = pickChannel(px), difference = c => {
    const g = new Uint8Array(n), d = new Float32Array(n); for (let i = 0; i < n; i++) g[i] = px[4 * i + c];
    const b = background(g, w, h); for (let i = 0; i < n; i++) d[i] = g[i] - b[i];
    return smooth(d, w, h);
  };
  const s = difference(c), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[Math.min(255, Math.round(Math.abs(s[i])))]++;
  let a = 0, mad = 0; while ((a += hist[mad]) * 2 < n) mad++;
  const noise = Math.max(1, mad * 1.48);
  let up = 0, down = 0;
  for (let i = 0; i < n; i++) { const v = s[i]; if (v > 4 * noise) up += v; else if (v < -4 * noise) down -= v; }
  const sign = polarity || (up >= down ? 1 : -1), sig = new Float32Array(n);
  for (let i = 0; i < n; i++) sig[i] = Math.max(0, sign * s[i]);
  let grey = true; for (let i = 0; i < 4 * n && grey; i += 4 * 97) if (Math.abs(px[i] - px[i + 1]) > 12 || Math.abs(px[i] - px[i + 2]) > 12) grey = false;
  if (!grey) for (let k = 0; k < 3; k++) if (k !== c) { const o = difference(k); for (let i = 0; i < n; i++) if (sign * o[i] > sig[i]) sig[i] = sign * o[i]; }   // objects of another colour
  return { w, h, sig, noise, sign, channel: c, otsu: Math.max(otsu(sig), 4 * noise, 6) };
}

function otsu(sig) {
  const h = new Float64Array(256), n = sig.length;
  for (let i = 0; i < n; i++) h[Math.min(255, Math.round(sig[i]))]++;
  let sum = 0; for (let v = 0; v < 256; v++) sum += v * h[v];
  let w0 = 0, s0 = 0, best = -1, lo = 0, hi = 0;
  for (let v = 0; v < 255; v++) {
    w0 += h[v]; s0 += v * h[v]; const w1 = n - w0; if (!w0 || !w1) continue;
    const q = w0 * w1 * (s0 / w0 - (sum - s0) / w1) ** 2;
    if (q > best * (1 + 1e-9)) { best = q; lo = hi = v; } else if (q > best * (1 - 1e-9)) hi = v;
  }
  return (lo + hi) / 2 + .5;
}

/* Exact distance to the nearest pixel outside the mask (Felzenszwalb and Huttenlocher). The edge of the picture counts as outside only if edge. */
function distance(mask, w, h, edge) {
  const INF = 1e12, d = new Float64Array(w * h), m = Math.max(w, h) + 2, f = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  const line = (n, get, set) => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 0; q < n; q++) f[q] = get(q);
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; set(q, (q - v[k]) ** 2 + f[v[k]]); }
  };
  for (let i = 0; i < w * h; i++) d[i] = mask[i] ? 1e9 : 0;
  for (let x = 0; x < w; x++) line(h, y => d[y * w + x], (y, t) => { d[y * w + x] = t; });
  for (let y = 0; y < h; y++) line(w, x => d[y * w + x], (x, t) => { d[y * w + x] = t; });
  const o = new Float32Array(w * h);
  for (let i = 0; i < o.length; i++) o[i] = Math.sqrt(d[i]);
  if (edge) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = Math.min(x, y, w - 1 - x, h - 1 - y) + 1; if (o[y * w + x] > e) o[y * w + x] = e; }
  return o;
}

/* Connected regions of the pixels where mask equals value; fn(list of pixels, touches the edge). */
function regions(mask, w, h, value, eight, fn) {
  const seen = new Uint8Array(w * h), st = new Int32Array(w * h);
  for (let i0 = 0; i0 < w * h; i0++) {
    if (seen[i0] || mask[i0] !== value) continue;
    let n = 1, k = 0, edge = false; st[0] = i0; seen[i0] = 1;
    const go = i => { if (!seen[i] && mask[i] === value) { seen[i] = 1; st[n++] = i; } };
    while (k < n) {
      const i = st[k++], x = i % w, y = (i - x) / w, l = x > 0, r = x < w - 1, u = y > 0, b = y < h - 1;
      if (!(l && r && u && b)) edge = true;
      if (l) go(i - 1); if (r) go(i + 1); if (u) go(i - w); if (b) go(i + w);
      if (eight) { if (l && u) go(i - w - 1); if (r && u) go(i - w + 1); if (l && b) go(i + w - 1); if (r && b) go(i + w + 1); }
    }
    fn(st.subarray(0, n), edge);
  }
}

/* Labels of the mask; touching objects are separated where the neck is narrower than `neck` times the smaller of the two. */
function split(mask, dist, w, h, neck) {
  const n = w * h, lab = new Int32Array(n), lev = 8; let max = 0, m = 0;
  for (let i = 0; i < n; i++) if (mask[i]) { m++; if (dist[i] > max) max = dist[i]; }
  const nb = Math.ceil(max * lev) + 2, start = new Uint32Array(nb + 1), key = i => nb - 1 - Math.floor(dist[i] * lev);
  for (let i = 0; i < n; i++) if (mask[i]) start[key(i) + 1]++;
  for (let k = 0; k < nb; k++) start[k + 1] += start[k];
  const order = new Uint32Array(m); for (let i = 0; i < n; i++) if (mask[i]) order[start[key(i)]++] = i;
  const par = [0], peak = [0], find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const dx = [-1, 1, 0, 0, -1, 1, -1, 1], dy = [0, 0, -1, 1, -1, -1, 1, 1];
  for (let q = 0; q < m; q++) {
    const i = order[q], x = i % w, y = (i - x) / w; let own = 0, far = -1;
    for (let k = 0; k < 8; k++) {
      const X = x + dx[k], Y = y + dy[k]; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X; if (!lab[j]) continue;
      const a = find(lab[j]);
      if (!own) { own = a; far = dist[j]; continue; }
      if (a === own) { if (dist[j] > far) far = dist[j]; continue; }
      const p = Math.min(peak[a], peak[own]);
      if (!neck || dist[i] >= neck * p || p - dist[i] < 1) {
        const keep = peak[a] > peak[own] ? a : own, drop = keep === a ? own : a; par[drop] = keep; own = keep; far = Math.max(far, dist[j]);
      } else if (dist[j] > far) { own = a; far = dist[j]; }
    }
    if (!own) { own = par.length; par.push(own); peak.push(dist[i]); }
    lab[i] = own;
  }
  const num = new Map();
  for (let i = 0; i < n; i++) if (lab[i]) { const a = find(lab[i]); let k = num.get(a); if (!k) { k = num.size + 1; num.set(a, k); } lab[i] = k; }
  return { lab, count: num.size };
}

/* o: sensitivity (-1..1), minArea (pixels, 0 automatic), touching, lines, border, stain, area {round, x, y, w, h} */
function count(p, o) {
  const { w, h, sig } = p, n = w * h, th = Math.max(2.5 * p.noise, p.otsu * Math.pow(2, -1.6 * (o.sensitivity || 0))), mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = sig[i] > th ? 1 : 0;
  const hole = n * .006;                                                      // rings become full; the squares of a grid stay empty
  regions(mask, w, h, 0, false, (s, edge) => { if (!edge && s.length < hole) for (const i of s) mask[i] = 1; });
  let dist = distance(mask, w, h);
  const r = o.lines ? Math.max(3, Math.max(w, h) / 300) : 1;                  // opening: thin lines and single pixels go away
  const inv = new Uint8Array(n); for (let i = 0; i < n; i++) inv[i] = dist[i] > r ? 0 : 1;
  const back = distance(inv, w, h); for (let i = 0; i < n; i++) mask[i] = mask[i] && back[i] <= r ? 1 : 0;
  dist = distance(mask, w, h);
  const { lab, count: m } = split(mask, dist, w, h, o.touching === false ? 0 : o.neck || .8);
  const ob = []; for (let k = 0; k <= m; k++) ob.push({ id: k, area: 0, x: 0, y: 0, edge: false, peak: 0, inner: 0, ni: 0 });
  for (let i = 0; i < n; i++) {
    const k = lab[i]; if (!k) continue; const q = ob[k], x = i % w, y = (i - x) / w;
    q.area++; q.x += x; q.y += y; if (dist[i] > q.peak) q.peak = dist[i];
    if (!x || !y || x === w - 1 || y === h - 1) q.edge = true;
  }
  for (let i = 0; i < n; i++) { const k = lab[i]; if (k && dist[i] > .5 * ob[k].peak) { ob[k].inner += sig[i]; ob[k].ni++; } }
  const A = o.area, inside = q => !A || (A.round ? ((q.x - A.x - A.w / 2) / (A.w / 2)) ** 2 + ((q.y - A.y - A.h / 2) / (A.h / 2)) ** 2 <= 1
    : q.x >= A.x && q.x <= A.x + A.w && q.y >= A.y && q.y <= A.y + A.h);
  let list = ob.slice(1); for (const q of list) { q.x /= q.area; q.y /= q.area; q.d = 2 * Math.sqrt(q.area / Math.PI); }
  list = list.filter(inside);
  const areas = list.map(q => q.area).filter(a => a > 12).sort((a, b) => a - b), med = areas.length ? areas[areas.length >> 1] : 0;
  const low = o.minArea || Math.max(12, (o.dust || .06) * med);
  list = list.filter(q => q.area >= low && !(o.border && q.edge));
  for (const q of list) q.dead = !!o.stain && q.inner / Math.max(1, q.ni) > th;
  const keep = new Uint8Array(m + 1); for (const q of list) keep[q.id] = 1;
  for (let i = 0; i < n; i++) if (lab[i] && !keep[lab[i]]) lab[i] = 0;
  return { objects: list, lab, threshold: th, auto: low, clear: p.otsu > 5 * p.noise || list.length > 0 };
}

const Q = { prepare, count };
if (typeof module !== 'undefined') module.exports = Q; else root.MetriqaCount = Q;
})(typeof window !== 'undefined' ? window : globalThis);
