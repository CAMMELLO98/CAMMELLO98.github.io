/* Nuclei of a z-stack counted in three dimensions: local contrast, flood from the brightest voxels, shape test. Textbook
   methods, written for this page: it is not the code of Metriqa. Runs in a worker, on the device of the reader. */
(function (root) {
'use strict';

function blur(a, Z, Y, X, sz, sxy) {
  const pass = (src, n, step, sigma) => {                                    // along the axis with n voxels, step apart
    const r = Math.ceil(3 * sigma), k = new Float32Array(2 * r + 1), out = new Float32Array(src.length), line = new Float32Array(n + 2 * r); let s = 0;
    for (let i = -r; i <= r; i++) s += k[i + r] = Math.exp(-i * i / (2 * sigma * sigma));
    for (let i = 0; i <= 2 * r; i++) k[i] /= s;
    for (let i0 = 0; i0 < src.length; i0++) {
      if (Math.floor(i0 / step) % n) continue;
      for (let i = 0; i < n + 2 * r; i++) line[i] = src[i0 + step * Math.min(n - 1, Math.max(0, i - r))];
      for (let i = 0; i < n; i++) { let v = 0; for (let j = 0; j <= 2 * r; j++) v += k[j] * line[i + j]; out[i0 + step * i] = v; }
    }
    return out;
  };
  return pass(pass(pass(a, X, 1, sxy), Y, X, sxy), Z, X * Y, sz);
}

/* v: Uint8Array (Z, Y, X). Returns the labels (0 = nothing), the nuclei and how many are seen in each plane. */
function count3d(v, Z, Y, X) {
  const N = X * Y, T = 14, LOW = .45, NECK = .85, SMALL = 12;
  const g = blur(v, Z, Y, X, .8, 1), bg = blur(v, Z, Y, X, 2, 4), d = new Float32Array(v.length);
  let m = 0; const bins = 4096, start = new Uint32Array(bins + 1), key = x => bins - 1 - Math.min(bins - 1, Math.floor(x * 16));
  for (let i = 0; i < d.length; i++) { d[i] = g[i] - bg[i]; if (d[i] > T * LOW) { m++; start[key(d[i]) + 1]++; } }
  for (let k = 0; k < bins; k++) start[k + 1] += start[k];
  const order = new Uint32Array(m); for (let i = 0; i < d.length; i++) if (d[i] > T * LOW) order[start[key(d[i])]++] = i;
  const lab = new Uint16Array(v.length), par = [0], peak = [0], top = [0], find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let q = 0; q < m; q++) {
    const i = order[q], z = Math.floor(i / N), y = Math.floor((i - z * N) / X), x = i - z * N - y * X, w = d[i]; let own = 0;
    for (let c = Math.max(0, z - 1); c <= Math.min(Z - 1, z + 1); c++) for (let b = Math.max(0, y - 1); b <= Math.min(Y - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(X - 1, x + 1); a++) {
      const o = lab[c * N + b * X + a]; if (!o) continue; const f = find(o);
      if (!own) { own = f; continue; }
      if (f !== own && w >= NECK * Math.min(peak[f], peak[own])) { const keep = peak[f] > peak[own] ? f : own, drop = keep === f ? own : f; par[drop] = keep; own = keep; }
    }
    if (own) { if (w < LOW * peak[own]) continue; } else { if (w < T || par.length > 65000) continue; own = par.length; par.push(own); peak.push(w); top.push(i); }
    lab[i] = own;
  }
  /* the edge of a tissue is bright on one side only: a nucleus stands out in every direction */
  const at = (z, y, x) => g[z * N + Math.min(Y - 1, Math.max(0, y)) * X + Math.min(X - 1, Math.max(0, x))], s = Math.SQRT1_2;
  const round = k => {
    const i = top[k], z = Math.floor(i / N), y = Math.floor((i - z * N) / X), x = i - z * N - y * X; let least = 1e9;
    for (const [a, b] of [[1, 0], [0, 1], [s, s], [-s, s]]) {
      let best = -1e9; for (const r of [3, 4, 5]) { const p = Math.round(r * a), q = Math.round(r * b); best = Math.max(best, g[i] - (at(z, y + q, x + p) + at(z, y - q, x - p)) / 2); }
      least = Math.min(least, best);
    }
    return least > Math.max(6, .45 * peak[k]);
  };
  const size = new Uint32Array(par.length), num = new Uint16Array(par.length), list = [];
  for (let i = 0; i < lab.length; i++) if (lab[i]) size[lab[i] = find(lab[i])]++;
  for (let k = 1; k < par.length; k++) if (par[k] === k && size[k] >= SMALL && round(k)) { num[k] = list.length + 1; list.push({ x: 0, y: 0, z: 0, n: size[k] }); }
  const planes = new Array(Z).fill(0), seen = new Int16Array(list.length + 1).fill(-1);
  for (let i = 0; i < lab.length; i++) {
    const k = lab[i] = num[lab[i]]; if (!k) continue; const z = Math.floor(i / N), y = Math.floor((i - z * N) / X), q = list[k - 1];
    q.x += i - z * N - y * X; q.y += y; q.z += z; if (seen[k] !== z) { seen[k] = z; planes[z]++; }
  }
  for (const q of list) { q.x /= q.n; q.y /= q.n; q.z /= q.n; }
  return { lab, list, planes };
}

if (typeof importScripts === 'function') root.onmessage = e => { const { v, Z, Y, X } = e.data, r = count3d(v, Z, Y, X); root.postMessage(r, [r.lab.buffer]); };
else root.MetriqaCount3d = count3d;
})(typeof self !== 'undefined' ? self : globalThis);
