/* The page of the online counter: samples, own photo, corrections with the mouse, results, challenge. */
(() => {
'use strict';
const root = document.getElementById('cc'), X = JSON.parse(document.getElementById('cc-text').textContent), Q = window.MetriqaCount;
const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)], lang = document.documentElement.lang;
const cv = $('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
const SAMPLES = {
  chamber: { file: 'chamber', opt: { lines: true, stain: true }, pixel: .25, area: .0675, depth: .1, dilution: 2 },
  colonies: { file: 'colonies', opt: { polarity: 0 }, volume: .1, dilution: 1 },
  nuclei: { file: 'nuclei', opt: {}, pixel: .32 },
  drops: { file: 'drops', opt: {}, pixel: .5 } };
const LIVE = [40, 200, 100], DEAD = [225, 50, 185], MISS = '#ff9d00';
let S = { mode: 'chamber' }, C = null, tool = 'fix', busy = 0, deep = false;      // deep: the tissue in 3-D is open

const nf = (v, d) => v.toLocaleString(lang, { maximumFractionDigits: d, minimumFractionDigits: d });
const sup = n => String(n).replace(/[-\d]/g, c => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
const sci = v => { if (!(v > 0)) return '0'; if (v < 1e5) return nf(v, v < 10 ? 1 : 0); const e = Math.floor(Math.log10(v) + 1e-9); return nf(v / 10 ** e, 2) + ' × 10' + sup(e); };
const num = k => { const v = parseFloat(String($('#cc-' + k).value).replace(',', '.')); return v > 0 ? v : 0; };
const say = (s, bad) => { const h = $('.hint'); h.textContent = s; h.classList.toggle('bad', !!bad); };
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => o[k]);

/* ---------- picture */
function setPicture(src, w, h) {
  const k = Math.min(1, 1300 / Math.max(w, h)); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, 0, 0, cv.width, cv.height);
  S.scale = 1 / k; S.pic = ctx.getImageData(0, 0, cv.width, cv.height); S.prep = null; S.edits = []; S.area = null; S.drag = null;
}
const image = u => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });

async function sample(mode) {
  const me = ++busy, d = SAMPLES[mode]; C = null; S = { mode, sample: true, edits: [] }; panel(); say(X.wait);
  for (const k of ['pixel', 'area', 'volume']) $('#cc-' + k).value = d[k] ? d[k].toLocaleString(lang, { maximumFractionDigits: 4 }) : '';
  $('#cc-dilution').value = d.dilution || 1; $('#cc-depth').value = '0.1'; defaults();
  try { const i = await image(root.dataset.img + d.file + '.webp'); if (me !== busy) return; setPicture(i, i.naturalWidth, i.naturalHeight); run(); }
  catch (e) { if (me === busy) say(X.failed, true); }
}
function defaults() {
  const d = SAMPLES[S.mode].opt; $('#cc-sens').value = 0; $('#cc-min').value = 0;
  $('#cc-touch').checked = true; $('#cc-lines').checked = !!d.lines; $('#cc-stain').checked = !!d.stain; $('#cc-border').checked = false; $('#cc-kind').value = '0'; setTool('fix'); label();
}
async function own(file) {
  if (!file) return; leave(); const me = ++busy, u = URL.createObjectURL(file); C = null; say(X.wait);
  try {
    const i = await image(u); if (me !== busy) return;
    S = { mode: S.mode, sample: false, name: file.name, edits: [] }; for (const k of ['pixel', 'area', 'volume']) $('#cc-' + k).value = '';
    $('#cc-dilution').value = 1; panel(); defaults(); setPicture(i, i.naturalWidth, i.naturalHeight);
    if (S.mode === 'colonies') { const r = .78 * Math.min(cv.width, cv.height); S.area = { round: true, x: (cv.width - r) / 2, y: (cv.height - r) / 2, w: r, h: r }; setTool('area'); }
    run();
  } catch (e) { if (me === busy) { say(X.bad_file, true); if (S.pic) draw(); } }
  finally { URL.revokeObjectURL(u); }
}

/* ---------- count */
function run() {
  if (!S.pic) return;
  say(X.wait); const me = ++busy;
  setTimeout(() => {
    if (me !== busy || !S.pic) return;
    const kind = +$('#cc-kind').value; if (!S.prep || S.kind !== kind) { S.prep = Q.prepare(S.pic.data, cv.width, cv.height, kind); S.kind = kind; }
    const m = +$('#cc-min').value;
    S.res = Q.count(S.prep, { sensitivity: +$('#cc-sens').value / 100, minArea: m ? Math.PI * (m / S.scale / 2) ** 2 : 0, touching: $('#cc-touch').checked, lines: $('#cc-lines').checked,
      stain: S.mode === 'chamber' && $('#cc-stain').checked, border: $('#cc-border').checked, area: S.area });
    autoArea(); apply(); draw(); show(); hint();
  }, 20);
}
/* The corrections are kept as points, so they stay when the settings change. */
function at(list, x, y) {
  const id = S.res.lab[Math.min(cv.height - 1, Math.max(0, Math.round(y))) * cv.width + Math.min(cv.width - 1, Math.max(0, Math.round(x)))];
  let q = id && list.find(o => o.id === id); if (q) return q;
  const near = 9 * cv.width / Math.max(1, cv.clientWidth); let best = null, top = 1e9;
  for (const o of list) { const d = Math.hypot(o.x - x, o.y - y) - o.d / 2; if (d < top) { top = d; best = o; } }
  return top <= (best && best.manual ? 0 : Math.min(near, best ? best.d / 4 : 0)) ? best : null;
}
function apply() {
  let list = S.res.objects.map(o => ({ ...o })); const ds = list.map(o => o.d).sort((a, b) => a - b), mid = ds.length ? ds[ds.length >> 1] : cv.width / 40;
  for (const e of S.edits) {
    if (e.t === 'add') { list.push({ id: 0, manual: true, x: e.x, y: e.y, d: mid, area: Math.PI * mid * mid / 4, dead: false }); continue; }
    const q = at(list, e.x, e.y); if (!q) continue;
    if (e.t === 'del') list = list.filter(o => o !== q); else q.dead = !q.dead;
  }
  S.list = list;
}

/* ---------- drawing */
function draw() {
  ctx.putImageData(S.pic, 0, 0);
  if (S.res && $('#cc-show').checked) {
    const w = cv.width, h = cv.height, L = S.res.lab, im = ctx.getImageData(0, 0, w, h), p = im.data, t = Math.max(1, Math.round(1.3 * w / Math.max(200, cv.clientWidth)));
    const col = new Map(S.list.filter(o => !o.manual).map(o => [o.id, o.dead ? DEAD : LIVE]));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, k = L[i]; if (!k) continue; const c = col.get(k); if (!c) continue;
      const rim = x < t || y < t || x >= w - t || y >= h - t || L[i - t] !== k || L[i + t] !== k || L[i - t * w] !== k || L[i + t * w] !== k, a = rim ? 1 : .22;
      for (let j = 0; j < 3; j++) p[4 * i + j] = p[4 * i + j] * (1 - a) + c[j] * a;
    }
    ctx.putImageData(im, 0, 0); ctx.lineWidth = 1.5 * t;
    for (const o of S.list) if (o.manual) { ctx.strokeStyle = `rgb(${o.dead ? DEAD : LIVE})`; ctx.setLineDash([4 * t, 3 * t]); ring(o.x, o.y, o.d / 2); }
    ctx.setLineDash([]);
  }
  const A = S.drag || S.area; if (A) frame(A);
}
function ring(x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(1, r), 0, 7); ctx.stroke(); }
function frame(A) {
  const u = cv.width / Math.max(200, cv.clientWidth), path = () => { ctx.beginPath(); if (A.round) ctx.ellipse(A.x + A.w / 2, A.y + A.h / 2, A.w / 2, A.h / 2, 0, 0, 7); else ctx.rect(A.x, A.y, A.w, A.h); };
  path(); ctx.rect(cv.width, 0, -cv.width, cv.height); ctx.fillStyle = 'rgba(0,0,0,.42)'; ctx.fill('evenodd');
  path(); ctx.lineWidth = 2 * u; ctx.strokeStyle = '#ffd23f'; ctx.stroke();
}

/* ---------- results */
/* Counted area from the pixel size, unless the reader wrote one. */
function autoArea() {
  const um = num('pixel'); if (S.mode !== 'chamber' || S.typed) return; const A = S.area || { w: cv.width, h: cv.height };
  $('#cc-area').value = um ? (A.w * A.h * (S.scale * um) ** 2 / 1e6).toLocaleString(lang, { maximumSignificantDigits: 4, useGrouping: false }) : '';
}
function row(k, v) { return `<div><dt>${k}</dt><dd>${v}</dd></div>`; }
function show() {
  const L = S.list, n = L.length, dead = L.filter(o => o.dead).length, um = num('pixel'), k = S.scale * (um || 1), unit = um ? 'µm' : 'px';
  $('.big').textContent = nf(n, 0); $('.what').textContent = X['n_' + S.mode]; let r = '';
  const d = L.filter(o => !o.manual).map(o => o.d * k).sort((a, b) => a - b), q = p => d[Math.min(d.length - 1, Math.floor(p * d.length))];
  if (S.mode === 'chamber') {
    if ($('#cc-stain').checked) r += row(X.viability, n ? nf(100 * (n - dead) / n, 1) + ' %' : '–') + row(X.livedead, `${nf(n - dead, 0)} / ${nf(dead, 0)}`);
    const a = num('area'), c = a ? n / (a * parseFloat($('#cc-depth').value)) * 1000 * (num('dilution') || 1) : 0; r += row(X.permL, a ? sci(c) : X.need_area);
  }
  if (S.mode === 'colonies') { const v = num('volume'); r += row(X.cfu, v ? sci(n / v * (num('dilution') || 1)) : X.need_volume); }
  if (d.length) {
    r += row(X.diameter, `${nf(d.reduce((a, b) => a + b, 0) / d.length, 1)} ${unit}`);
    if (S.mode === 'drops') r += row('D10 · D50 · D90', `${nf(q(.1), 1)} · ${nf(q(.5), 1)} · ${nf(q(.9), 1)} ${unit}`);
  }
  $('.rows').innerHTML = r; const H = $('.histo'); H.innerHTML = S.mode !== 'chamber' && d.length > 9 ? histogram(d, unit) : '';
}
function histogram(d, unit) {
  const lo = d[0], hi = d[d.length - 1], nb = Math.max(5, Math.min(16, Math.round(Math.sqrt(d.length)))), b = new Array(nb).fill(0), W = 300, G = 84;
  for (const v of d) b[Math.min(nb - 1, Math.floor((v - lo) / (hi - lo || 1) * nb))]++;
  const top = Math.max(...b), bw = W / nb;
  return `<svg viewBox="0 0 ${W} ${G + 18}" role="img" aria-label="${X.histo}">` + b.map((v, i) =>
    `<rect x="${(i * bw + 1).toFixed(1)}" y="${(G - v / top * (G - 6)).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${(v / top * (G - 6)).toFixed(1)}" rx="1.5"><title>${nf(lo + (hi - lo) * i / nb, 1)}–${nf(lo + (hi - lo) * (i + 1) / nb, 1)} ${unit}: ${v}</title></rect>`).join('') +
    `<line x1="0" x2="${W}" y1="${G}" y2="${G}"/><text x="0" y="${G + 14}">${nf(lo, 1)}</text><text x="${W}" y="${G + 14}" text-anchor="end">${nf(hi, 1)} ${unit}</text></svg><p class="note">${X.histo}</p>`;
}
function hint() {
  if (C) return;
  if (!S.list.length) say(X.nothing, true); else say(tool === 'area' ? (S.mode === 'colonies' ? X.h_plate : X.h_area) : tool === 'flip' ? X.h_flip : X.h_fix);
}
function setTool(t) { tool = t; $$('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t)); cv.classList.toggle('drag', t === 'area'); }
function panel() {
  $$('[data-mode]').forEach(b => b.setAttribute('aria-pressed', !C && b.dataset.mode === (deep ? '3d' : S.mode))); $('#cc-go').setAttribute('aria-pressed', !!C);
  $('.normal').hidden = !!C; $('.challenge').hidden = !C; $$('[data-for]').forEach(e => { e.hidden = !e.dataset.for.split(' ').includes(S.mode); });
  cv.classList.toggle('play', !!C);
}

/* ---------- challenge: a new picture each time, so the true number is known */
function rng(a) { return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function field(seed) {
  const R = rng(seed), w = 960, h = 720, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), cells = [];
  const b = g.createRadialGradient(w * .5, h * .48, 60, w * .5, h * .5, 640); b.addColorStop(0, '#e3d9bf'); b.addColorStop(1, '#a89f8b'); g.fillStyle = b; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#57524a'; const ox = 20 + R() * 120, oy = 20 + R() * 120; for (let k = 0; k < 7; k++) { g.lineWidth = k % 3 ? 2 : 3.5; g.beginPath(); g.moveTo(ox + 160 * k, 0); g.lineTo(ox + 160 * k, h); g.moveTo(0, oy + 160 * k); g.lineTo(w, oy + 160 * k); g.stroke(); }
  const n = 30 + Math.floor(R() * 31), part = .1 + R() * .3;
  for (let t = 0; cells.length < n && t < 4000; t++) { const r = 14 + R() * 7, x = 24 + R() * (w - 48), y = 24 + R() * (h - 48); if (cells.every(q => Math.hypot(q.x - x, q.y - y) > q.r + r + 3)) cells.push({ x, y, r, dead: R() < part }); }
  for (const q of cells) {
    g.beginPath(); g.arc(q.x, q.y, q.r, 0, 7);
    if (q.dead) { g.fillStyle = '#25407c'; g.fill(); } else { g.fillStyle = 'rgba(236,227,202,.75)'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#48443a'; g.beginPath(); g.arc(q.x, q.y, q.r - 2, 0, 7); g.stroke(); }
  }
  const im = g.getImageData(0, 0, w, h); for (let i = 0; i < w * h; i++) { const e = (R() + R() + R() - 1.5) * 17; for (let j = 0; j < 3; j++) im.data[4 * i + j] += e; } g.putImageData(im, 0, 0);
  return { c, cells };
}
function challenge(seed) {
  leave(); ++busy; seed = seed || 1 + Math.floor(Math.random() * 99999); const f = field(seed);
  S = { mode: 'chamber', sample: false, edits: [] }; C = { seed, cells: f.cells, dots: [], t0: 0, done: false }; defaults(); panel(); setPicture(f.c, f.c.width, f.c.height); play(); say(X.c_hint);
}
function play() {
  ctx.putImageData(S.pic, 0, 0); const u = cv.width / Math.max(200, cv.clientWidth);
  if (C.done) { ctx.lineWidth = 3 * u; for (const q of C.cells) { ctx.strokeStyle = q.hit ? 'rgb(' + LIVE + ')' : MISS; ctx.lineWidth = (q.hit ? 1.6 : 4) * u; ring(q.x, q.y, q.r + (q.hit ? 1 : 5 * u)); } }
  for (const d of C.dots) { ctx.beginPath(); ctx.arc(d.x, d.y, 4.5 * u, 0, 7); ctx.fillStyle = '#0a84ff'; ctx.fill(); ctx.lineWidth = 1.5 * u; ctx.strokeStyle = '#fff'; ctx.stroke(); }
  $('.mine').textContent = nf(C.dots.length, 0); $('#cc-done').disabled = C.done || !C.dots.length;
}
function finish() {
  C.done = true; const secs = Math.max(1, Math.round((performance.now() - C.t0) / 1000)), left = [...C.dots]; for (const q of C.cells) {
    let b = -1, top = q.r + 8; left.forEach((d, i) => { const e = Math.hypot(d.x - q.x, d.y - q.y); if (e < top) { top = e; b = i; } }); q.hit = b >= 0; if (b >= 0) left.splice(b, 1); }
  const t = performance.now(), p = Q.prepare(S.pic.data, cv.width, cv.height, 0), r = Q.count(p, { lines: true, stain: true }), ms = (performance.now() - t) / 1000;
  const miss = C.cells.filter(q => !q.hit).length; play();
  $('.verdict').innerHTML = `<dl class="rows">${row(X.c_you, `${nf(C.dots.length, 0)} · ${nf(secs, 0)} s`)}${row(X.c_true, nf(C.cells.length, 0))}${row(X.c_auto, `${nf(r.objects.length, 0)} · ${nf(ms, 1)} s`)}</dl><p>${!miss && !left.length ? X.c_perfect : fill(X.c_miss, { a: miss, b: left.length })}</p>`;
  say(miss ? X.c_orange : X.c_hint_end);
}

/* ---------- mouse and touch */
const point = e => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * cv.width / b.width, y: (e.clientY - b.top) * cv.height / b.height }; };
cv.addEventListener('pointerdown', e => {
  if (C || tool !== 'area' || !S.pic || e.button) return;
  const a = point(e); cv.setPointerCapture(e.pointerId); const round = S.mode === 'colonies'; e.preventDefault();
  const move = v => { const b = point(v); let w = b.x - a.x, h = b.y - a.y; if (round) { const s = Math.max(Math.abs(w), Math.abs(h)); w = s * Math.sign(w || 1); h = s * Math.sign(h || 1); } S.drag = { round, x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), w: Math.abs(w), h: Math.abs(h) }; draw(); };
  const up = () => { cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); const g = S.drag; S.drag = null; S.area = g && g.w > 15 && g.h > 15 ? g : null; if (S.area) setTool('fix'); run(); };
  cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
});
cv.addEventListener('click', e => {
  const p = point(e);
  if (C) { if (C.done) return; if (!C.t0) C.t0 = performance.now(); const u = 9 * cv.width / cv.clientWidth, i = C.dots.findIndex(d => Math.hypot(d.x - p.x, d.y - p.y) < u); if (i >= 0) C.dots.splice(i, 1); else C.dots.push(p); play(); return; }
  if (!S.res || tool === 'area') return; const q = at(S.list, p.x, p.y);
  if (tool === 'flip') { if (!q) return; S.edits.push({ t: 'flip', ...p }); } else S.edits.push({ t: q ? 'del' : 'add', ...p });
  apply(); draw(); show(); hint();
});

/* ---------- save */
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
function savePicture() {
  const c = document.createElement('canvas'), f = Math.round(cv.width / 42), g = c.getContext('2d'); c.width = cv.width; c.height = cv.height + 2.4 * f; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(cv, 0, 0);
  g.fillStyle = '#1c1f22'; g.font = `600 ${f}px "Segoe UI", system-ui, sans-serif`; const n = `${$('.big').textContent} ${$('.what').textContent}`; g.fillText(n, .7 * f, cv.height + 1.55 * f);
  g.font = `${.72 * f}px "Segoe UI", system-ui, sans-serif`; g.textAlign = 'right'; g.fillStyle = '#5b646c'; g.fillText('cammello98.github.io/Metriqa', c.width - .7 * f, cv.height + 1.5 * f); c.toBlob(b => save(b, 'metriqa_count.png'));
}
function saveTable() {
  const eu = !/^(en|zh)/.test(lang), sep = eu ? ';' : ',', z = v => { const s = String(Math.round(v * 100) / 100); return eu ? s.replace('.', ',') : s; }, um = num('pixel'), k = S.scale, st = S.mode === 'chamber' && $('#cc-stain').checked;
  const head = ['n', 'x (px)', 'y (px)', `${X.diameter} (${um ? 'µm' : 'px'})`].concat(st ? [X.cls] : []);
  const rows = S.list.map((o, i) => [i + 1, z(o.x * k), z(o.y * k), o.manual ? '' : z(o.d * k * (um || 1))].concat(st ? [o.dead ? X.dead : X.live] : []));
  save(new Blob(['\ufeff' + [head, ...rows].map(r => r.join(sep)).join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'metriqa_count.csv');
}

/* ---------- controls */
const V = window.MetriqaVolume;
function look(on) { deep = on; $('.flat2').hidden = on; $('.vol').hidden = !on; if (on) { ++busy; C = null; panel(); V.open(); } else V.close(); }
function leave() { if (deep) look(false); }
const pick = m => { if (m === '3d') look(true); else { leave(); sample(m); } };
const go = m => { history.replaceState(null, '', '#' + m); pick(m); };
$$('[data-mode]').forEach(b => b.addEventListener('click', () => go(b.dataset.mode)));
$$('[data-tool]').forEach(b => b.addEventListener('click', () => { setTool(b.dataset.tool); if (S.list) hint(); }));
$('#cc-file').addEventListener('change', e => { own(e.target.files[0]); e.target.value = ''; });
let wait = 0; for (const k of ['sens', 'min']) $('#cc-' + k).addEventListener('input', () => { label(); clearTimeout(wait); wait = setTimeout(run, 90); });
function label() { const s = +$('#cc-sens').value, m = +$('#cc-min').value; $('#cc-sens-v').textContent = (s > 0 ? '+' : '') + s; $('#cc-min-v').textContent = m ? m + ' px' : X.auto; }
for (const k of ['touch', 'lines', 'stain', 'border', 'kind']) $('#cc-' + k).addEventListener('change', run);
$('#cc-show').addEventListener('change', () => S.pic && draw());
$('#cc-area').addEventListener('input', () => { S.typed = !!$('#cc-area').value.trim(); });
$('#cc-pixel').addEventListener('input', () => S.list && autoArea());
for (const k of ['pixel', 'area', 'volume', 'dilution', 'depth']) $('#cc-' + k).addEventListener('input', () => S.list && show());
$('#cc-undo').addEventListener('click', () => { if (S.edits && S.edits.length) { S.edits.pop(); apply(); draw(); show(); hint(); } });
$('#cc-reset').addEventListener('click', () => { S.edits = []; S.area = null; defaults(); label(); run(); });
$('#cc-png').addEventListener('click', () => S.list && savePicture()); $('#cc-csv').addEventListener('click', () => S.list && saveTable());
const start = s => { challenge(s); history.replaceState(null, '', '#challenge-' + C.seed); $('.verdict').innerHTML = ''; };
$('#cc-go').addEventListener('click', () => start()); $('#cc-new').addEventListener('click', () => start()); $('#cc-done').addEventListener('click', finish);
$('#cc-link').addEventListener('click', async e => { const b = e.currentTarget, t = b.textContent; try { await navigator.clipboard.writeText(location.href); b.textContent = X.copied; } catch (x) { window.prompt(X.c_link, location.href); } setTimeout(() => { b.textContent = t; }, 1800); });
const view = $('.view'); for (const t of ['dragenter', 'dragover']) view.addEventListener(t, e => { e.preventDefault(); view.classList.add('over'); });
for (const t of ['dragleave', 'drop']) view.addEventListener(t, e => { e.preventDefault(); view.classList.remove('over'); }); view.addEventListener('drop', e => own(e.dataTransfer.files[0]));
document.addEventListener('paste', e => { const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(q => q.type.startsWith('image/')); if (f) own(f); });
const open = () => { const h = location.hash.slice(1), m = /^challenge(?:-(\d{1,9}))?$/.exec(h); label(); if (m) start(+m[1] || 0); else pick(SAMPLES[h] ? h : '3d'); };
window.addEventListener('hashchange', open); root.classList.add('on'); open();
})();
