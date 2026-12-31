/* The tissue in 3-D: a real z-stack drawn by the graphics card (WebGL 2), turned with the mouse or a finger, its nuclei counted. */
(() => {
'use strict';
const root = document.getElementById('cc'), box = root.querySelector('.vol'), X = JSON.parse(document.getElementById('cc-text').textContent), lang = document.documentElement.lang;
const $ = s => box.querySelector(s), $$ = s => [...box.querySelectorAll(s)], cv = $('canvas'), base = root.dataset.img, js = root.dataset.js;
const W = 400, H = 400, D = 16, UM = 1.24, UMZ = 1.25, FAR = 4.2, still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const nf = (v, d) => v.toLocaleString(lang, { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });
const say = (s, bad) => { const h = $('.hint'); h.textContent = s; h.classList.toggle('bad', !!bad); };

/* ---------- small matrices, by rows: R takes the volume (x right, y down, z deeper) to the screen */
const mul = (a, b) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[3 * i + j] = a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j]; return o; };
const rx = a => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)], ry = a => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)], rz = a => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const spot = (x, y) => [2 * x / W - 1, 2 * y / H - 1, 0];
const TILT = -.82, PLACES = { all: { t: [0, 0, 0], zoom: 1.04, R: mul(rx(TILT), rz(.5)) }, glomerulus: { t: spot(268, 192), zoom: 3.4, R: mul(rx(-.75), rz(-.5)) }, tubules: { t: spot(100, 236), zoom: 2.7, R: mul(rx(-.8), rz(.9)) }, top: { t: [0, 0, 0], zoom: 1.22, R: rx(0) } };
const V = { R: PLACES.all.R, t: [0, 0, 0], zoom: 1.04, depth: 2, cut: 1, on: [1, 1, 1], labels: 0, sweep: 2, dens: 260, sat: 1.6, until: 0, spin: !still, fly: null };
let gl = null, P = null, L = null, texV = null, texL = null, vol = null, res = null, opened = false, visible = true, frame = 0, last = 0, q = 1, slow = [], settle = 0, moving = false;

/* ---------- shaders */
const COMMON = `#version 300 es
precision highp float; precision highp sampler3D;
uniform mat3 R; uniform vec3 T, S; uniform vec2 A; uniform float F, cut;`;
const VERT = COMMON + `
out vec2 p; void main() { vec2 q = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); p = q * A * vec2(1., -1.); gl_Position = vec4(q, 0., 1.); }`;
const FRAG = COMMON + `
uniform sampler3D V, N; uniform vec3 on; uniform float labels, sweep, step0, dens, sat; in vec2 p; out vec4 o;
const vec3 cr = vec3(1., .16, .22), cg = vec3(.12, .95, .32), cb = vec3(.25, .42, 1.);
vec3 tis(vec3 u) { vec3 c = texture(V, u).rgb * on; c = max(c - .07, 0.) * 1.075; return c; }
void main() {
  vec3 ro = T - vec3(0., 0., ${FAR.toFixed(1)}) * R, rd = normalize(vec3(p, F)) * R, inv = 1. / (rd + vec3(equal(rd, vec3(0.))) * 1e-6);
  vec3 lo = -S, hi = vec3(mix(-S.x, S.x, cut), S.y, S.z), a = (lo - ro) * inv, b = (hi - ro) * inv, n = min(a, b), f = max(a, b);
  float t0 = max(max(n.x, n.y), max(n.z, 0.)), t1 = min(min(f.x, f.y), f.z); if (t1 <= t0) { o = vec4(0.); return; }
  float dt = max(step0, (t1 - t0) / 200.), t = t0 + dt * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  vec3 light = normalize(vec3(-.5, -.7, -.9)) * R * .022, c = vec3(0.); float k = 1.;
  for (int i = 0; i < 210 && t < t1 && k > .02; i++, t += dt) {
    vec3 x = ro + rd * t, u = x / S * .5 + .5, ul = (x + light) / S * .5 + .5, v = tis(u); float dim = 1.;
    if (labels > .5 && x.x < sweep) {
      vec4 m = texture(N, u); dim = .05;
      if (m.a > .45) {
        float s = clamp(.62 + 1.1 * (m.a - texture(N, ul).a), .3, 1.35), h = 1. - exp(-smoothstep(.45, .8, m.a) * 60. * dt);
        c += k * h * m.rgb / m.a * s; k *= 1. - h;
      }
    }
    float w = max(v.r, max(v.g, v.b)); if (w > .02) {
      vec3 z = tis(ul); float s = clamp(.72 + 1.5 * (w - max(z.r, max(z.g, z.b))), .35, 1.5), h = 1. - exp(-w * w * dens * dim * dt);
      c += k * h * min((pow(v.r / w, sat) * cr + pow(v.g / w, sat) * cg + pow(v.b / w, sat) * cb) * (.35 + .95 * w), 1.) * s * mix(.75, 1., dim); k *= 1. - h;
    }
    if (labels > .5 && sweep < S.x * 1.01) { float e = abs(x.x - sweep); if (e < .006) { float h = 1. - exp(-24. * dt); c += k * h * vec3(.6, .85, 1.) * 1.7; } }
  }
  o = vec4(pow(min(c, 1.), vec3(.86)), 1. - k);
}`;
const LINE_V = COMMON + `
void main() { int e = gl_VertexID / 2, a = e / 4, j = e % 4; float s = gl_VertexID % 2 == 0 ? -1. : 1., m = j % 2 == 0 ? -1. : 1., n = j / 2 == 0 ? -1. : 1.;
  vec3 x = a == 0 ? vec3(s, m, n) : a == 1 ? vec3(m, s, n) : vec3(m, n, s); x.x = x.x < 0. ? -1. : 2. * cut - 1.; vec3 y = R * (x * S * 1.004 - T); y.z += ${FAR.toFixed(1)};
  gl_Position = vec4(y.xy * F / A * vec2(1., -1.), 0., y.z); }`;
const LINE_F = `#version 300 es
precision highp float; out vec4 o; void main() { o = vec4(.42, .47, .52, 1.); }`;

function program(v, f) {
  const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  return { p, u: new Proxy({}, { get: (o, k) => k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k)) }) };
}
function texture(unit, data) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_3D, t);
  for (const k of ['MIN_FILTER', 'MAG_FILTER']) gl.texParameteri(gl.TEXTURE_3D, gl['TEXTURE_' + k], gl.LINEAR);
  for (const k of ['S', 'T', 'R']) gl.texParameteri(gl.TEXTURE_3D, gl['TEXTURE_WRAP_' + k], gl.CLAMP_TO_EDGE);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, W, H, D, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); return t;
}
function setup() {
  gl = cv.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' }); if (!gl) return false;
  P = program(VERT, FRAG); L = program(LINE_V, LINE_F); gl.bindVertexArray(gl.createVertexArray()); texV = texture(0, vol); texL = texture(1, res ? paint() : null); return true;
}

/* ---------- the stack: one grey picture, 8 x 6 planes (red, green, blue, 16 planes each) */
async function load() {
  const i = await new Promise((ok, no) => { const m = new Image(); m.onload = () => ok(m); m.onerror = no; m.src = base + 'kidney.webp'; });
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), v = new Uint8Array(W * H * D * 4); c.width = 8 * W; c.height = H;
  for (let row = 0; row < 6; row++) {
    g.drawImage(i, 0, -row * H); const p = g.getImageData(0, 0, 8 * W, H).data, ch = row >> 1, z0 = row % 2 * 8;
    for (let y = 0; y < H; y++) for (let x = 0; x < 8 * W; x++) v[4 * (((z0 + Math.floor(x / W)) * H + y) * W + x % W) + ch] = p[4 * (y * 8 * W + x)];
  }
  vol = v;
}

/* ---------- drawing */
function size() { return { w: cv.clientWidth || 600, h: cv.clientHeight || 450 }; }
function draw(fine) {
  if (!gl || gl.isContextLost()) return;
  const s = size(), k = fine ? Math.min(window.devicePixelRatio || 1, 2) * (q < .6 ? .6 : q < 1 ? .85 : 1) : Math.min(window.devicePixelRatio || 1, 1.25) * q, w = Math.max(80, Math.round(s.w * k)), h = Math.max(60, Math.round(s.h * k));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const S = [1, H / W, V.depth * D * UMZ / (W * UM)], fit = .92 * Math.min(1, w / h);
  for (const [o, n] of [[L, 24], [P, 3]]) {
    gl.useProgram(o.p); gl.uniformMatrix3fv(o.u.R, true, V.R); gl.uniform3f(o.u.T, V.t[0], V.t[1], V.t[2]); gl.uniform3f(o.u.S, ...S); gl.uniform2f(o.u.A, w / h, 1); gl.uniform1f(o.u.F, FAR * .84 * fit * V.zoom); gl.uniform1f(o.u.cut, V.cut);
    if (o === P) { gl.uniform1i(P.u.V, 0); gl.uniform1i(P.u.N, 1); gl.uniform3f(P.u.on, ...V.on); gl.uniform1f(P.u.labels, V.labels); gl.uniform1f(P.u.sweep, V.sweep); gl.uniform1f(P.u.dens, V.dens); gl.uniform1f(P.u.sat, V.sat); gl.uniform1f(P.u.step0, fine ? .0055 : .009); }
    gl.drawArrays(o === L ? gl.LINES : gl.TRIANGLES, 0, n);
  }
}
const ease = x => x * x * (3 - 2 * x);
function tick(now) {
  frame = 0; if (!opened || !visible || document.hidden) { last = 0; return; }
  const dt = last ? Math.min(100, now - last) : 16; moving = false;
  if (last) { slow.push(now - last); if (slow.length > 7) { const m = slow.sort((a, b) => a - b)[3]; if (m > 42 && q > .3) q *= .75; else if (m < 18 && q < 1) q = Math.min(1, q * 1.12); slow = []; } }
  if (V.fly) { const f = V.fly, e = ease(Math.min(1, (now - f.t0) / f.ms)); V.R = blend(f.R0, f.R1, e); V.t = f.a.map((v, i) => v + (f.b[i] - v) * e); V.zoom = f.z0 * (f.z1 / f.z0) ** e; moving = true; if (e >= 1) V.fly = null; }
  else if (V.spin && !drag.size && V.until && now > V.until) { V.spin = false; press(); }      // a page left open does not turn for ever
  else if (V.spin && !drag.size) { V.until = V.until || now + 9e4; V.R = mul(V.R, rz(dt * .00022)); moving = true; }
  if (V.sweeping) { const e = Math.min(1, (now - V.sweeping) / 2600); V.sweep = -1 + 2.05 * e; tally(); moving = true; if (e >= 1) { V.sweeping = 0; V.sweep = 2; tally(); done(); } }
  if (drag.size) moving = true;
  draw(!moving); last = moving ? now : 0; if (moving) ask(); else slow = [];
}
function ask() { if (!frame) frame = requestAnimationFrame(tick); }
function soon() { ask(); }
/* From one rotation to another: shortest turn about one axis. */
function blend(A, B, e) {
  const M = mul(B, [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]]), a = Math.acos(Math.max(-1, Math.min(1, (M[0] + M[4] + M[8] - 1) / 2))); if (a < 1e-4 || e >= 1) return B;
  let v = [M[7] - M[5], M[2] - M[6], M[3] - M[1]], n = Math.hypot(...v); if (n < 1e-5) { v = [1, 0, 0]; n = 1; } const [x, y, z] = v.map(t => t / n), c = Math.cos(a * e), s = Math.sin(a * e), t = 1 - c;
  return mul([t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c], A);
}
function fly(to, ms) {
  if (still) { V.R = to.R || V.R; V.t = to.t; V.zoom = to.zoom; soon(); return; }
  V.fly = { t0: performance.now(), ms: ms || 1300, R0: V.R, R1: to.R || V.R, a: [...V.t], b: to.t, z0: V.zoom, z1: to.zoom }; soon();
}

/* ---------- counting */
function paint() {                                                                                  // every nucleus in its own colour
  const n = res.list.length, col = new Uint8Array(3 * (n + 1)), o = new Uint8Array(W * H * D * 4);
  for (let k = 1; k <= n; k++) { const h = k * .61803399 % 1 * 6, l = .55 + .25 * (k * .7548777 % 1), f = j => { const t = (h + j) % 6; return Math.max(0, Math.min(1, Math.abs(t - 3) - 1)); }; [f(0), f(4), f(2)].forEach((v, j) => { col[3 * k + j] = 255 * Math.min(1, l * .5 + v * (1.02 - l * .4)); }); }
  for (let i = 0; i < res.lab.length; i++) { const k = res.lab[i]; if (k) { o[4 * i] = col[3 * k]; o[4 * i + 1] = col[3 * k + 1]; o[4 * i + 2] = col[3 * k + 2]; o[4 * i + 3] = 255; } }
  return o;
}
function tally() { const x = (V.sweep + 1) / 2 * W; let n = 0; for (const o of res.list) if (o.x < x) n++; $('.big').textContent = nf(n); }
function done() {
  const n = res.list.length, sum = res.planes.reduce((a, b) => a + b, 0), d = res.list.map(o => Math.cbrt(6 * o.n * UM * UM * UMZ / Math.PI)).sort((a, b) => a - b);
  const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  $('.big').textContent = nf(n); $('.rows').innerHTML = row(X.v_sum, nf(sum)) + row(X.v_3d, nf(n)) + row(X.v_mid, `${nf(d[d.length >> 1], 1)} µm`);
  $$('.why').forEach(e => { e.hidden = false; }); $('#cv-labels').disabled = false; $('#cv-csv').disabled = false; $('#cv-count').disabled = false; say(gl ? X.v_done : X.v_flat);
}
function count() {
  if (!vol) return; const b = $('#cv-count');
  if (res) { show(); return; }
  b.disabled = true; say(X.v_wait); const v = new Uint8Array(W * H * D); for (let i = 0; i < v.length; i++) v[i] = vol[4 * i + 2];
  const w = new Worker(js + 'count3d.js'), end = () => { w.terminate(); }; w.onerror = () => { end(); b.disabled = false; say(X.failed, true); };
  w.onmessage = e => { end(); res = e.data; if (gl) { gl.activeTexture(gl.TEXTURE1); gl.deleteTexture(texL); texL = texture(1, paint()); } show(); };
  w.postMessage({ v, Z: D, Y: H, X: W }, [v.buffer]);
}
function show() { $('#cv-labels').checked = true; V.labels = 1; if (still || !gl) { V.sweep = 2; done(); soon(); return; } V.sweep = -1; V.sweeping = performance.now(); soon(); }

/* ---------- mouse, fingers, keys */
const drag = new Map(); let pinch = 0, moved = 0;
const stop = () => { V.spin = false; V.fly = null; press(); };
function turn(dx, dy) { const k = 3.2 / size().h; V.R = mul(mul(rx(-dy * k), ry(dx * k)), V.R); }
const zoom = f => { V.zoom = Math.min(9, Math.max(.6, V.zoom * f)); soon(); };
cv.addEventListener('pointerdown', e => { if (e.button) return; cv.setPointerCapture(e.pointerId); drag.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; moved = 0; stop(); soon(); });
cv.addEventListener('pointermove', e => {
  const a = drag.get(e.pointerId); if (!a) return; const dx = e.clientX - a[0], dy = e.clientY - a[1]; drag.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
  if (drag.size === 1) turn(dx, dy); else { const [p, r] = [...drag.values()], s = Math.hypot(p[0] - r[0], p[1] - r[1]); if (pinch) zoom(s / pinch); pinch = s; } soon();
});
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, e => { drag.delete(e.pointerId); pinch = 0; soon(); });
/* A double click brings that point of the sample to the centre, larger. */
cv.addEventListener('dblclick', e => {
  const b = cv.getBoundingClientRect(), s = size(), F = FAR * .84 * .92 * Math.min(1, s.w / s.h) * V.zoom, p = [((e.clientX - b.left) / b.width * 2 - 1) * s.w / s.h, (e.clientY - b.top) / b.height * 2 - 1, F], R = V.R;
  const back = v => [0, 1, 2].map(i => R[i] * v[0] + R[3 + i] * v[1] + R[6 + i] * v[2]), d = back(p), o = back([0, 0, -FAR]).map((v, i) => v + V.t[i]); if (Math.abs(d[2]) < .05 * F) return; const t = -o[2] / d[2];
  fly({ t: [o[0] + d[0] * t, o[1] + d[1] * t].map(v => Math.max(-1, Math.min(1, v))).concat(0), zoom: Math.min(9, V.zoom * 1.8) }, 600);
});
cv.addEventListener('wheel', e => { if (!e.ctrlKey && document.activeElement !== cv) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * .0016)); }, { passive: false });
cv.addEventListener('keydown', e => { const k = { ArrowLeft: [-22, 0], ArrowRight: [22, 0], ArrowUp: [0, -22], ArrowDown: [0, 22] }[e.key]; if (k) { stop(); turn(...k); soon(); } else if (e.key === '+' || e.key === '=') zoom(1.25); else if (e.key === '-') zoom(.8); else return; e.preventDefault(); });

/* ---------- controls */
function press() { $('#cv-spin').setAttribute('aria-pressed', V.spin); }
$('#cv-count').addEventListener('click', count); $('#cv-spin').addEventListener('click', () => { V.spin = !V.spin; V.until = 0; press(); soon(); });
$$('[data-go]').forEach(b => b.addEventListener('click', () => { if (b.dataset.go === 'top') { V.spin = false; press(); } fly(PLACES[b.dataset.go]); }));
$('#cv-in').addEventListener('click', () => zoom(1.35)); $('#cv-out').addEventListener('click', () => zoom(1 / 1.35));
$$('[data-ch]').forEach(b => b.addEventListener('change', () => { V.on[+b.dataset.ch] = b.checked ? 1 : 0; soon(); })); $('#cv-labels').addEventListener('change', e => { V.labels = e.target.checked ? 1 : 0; soon(); });
const slide = (id, f) => { const e = $('#cv-' + id), g = () => { $('#cv-' + id + '-v').textContent = f(+e.value); soon(); }; e.addEventListener('input', g); g(); };
slide('depth', v => { V.depth = v; return '× ' + nf(v); }); slide('cut', v => { V.cut = 1 - v / 100; return nf(v) + ' %'; });
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
$('#cv-png').addEventListener('click', () => {
  if (!vol) return; draw(true); const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = cv.width; c.height = cv.height; g.fillStyle = '#07090b'; g.fillRect(0, 0, c.width, c.height); g.drawImage(cv, 0, 0);
  const f = Math.max(11, c.width / 58); g.font = `${f}px "Segoe UI", system-ui, sans-serif`; g.fillStyle = '#aab4bd'; g.textAlign = 'right'; g.fillText('cammello98.github.io/Metriqa', c.width - f, c.height - f); c.toBlob(b => save(b, 'metriqa_3d.png'));
});
$('#cv-csv').addEventListener('click', () => {
  if (!res) return; const eu = !/^(en|zh)/.test(lang), z = v => { const s = String(Math.round(v * 100) / 100); return eu ? s.replace('.', ',') : s; };
  const rows = res.list.map((o, i) => [i + 1, z((o.x + .5) * UM), z((o.y + .5) * UM), z(o.z * UMZ), z(Math.cbrt(6 * o.n * UM * UM * UMZ / Math.PI))]);
  save(new Blob(['\ufeff' + [['n', 'x (µm)', 'y (µm)', 'z (µm)', 'd (µm)'], ...rows].map(r => r.join(eu ? ';' : ',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'metriqa_nuclei_3d.csv');
});
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); }); cv.addEventListener('webglcontextrestored', () => { if (setup()) soon(); });
if (window.IntersectionObserver) new IntersectionObserver(e => { visible = e[e.length - 1].isIntersecting; if (visible) soon(); }).observe(cv);
if (window.ResizeObserver) new ResizeObserver(soon).observe(cv); document.addEventListener('visibilitychange', soon);

/* Without WebGL 2: the sample seen from above, brightest point of the planes. The count works all the same. */
function flat() {
  const n = document.createElement('canvas'), c = n.getContext('2d'), m = new ImageData(W, H); n.width = W; n.height = H; n.setAttribute('role', 'img'); n.setAttribute('aria-label', cv.getAttribute('aria-label')); cv.hidden = true; cv.after(n);
  for (let i = 0; i < W * H * D * 4; i++) { const j = i % (W * H * 4); m.data[j] = j % 4 === 3 ? 255 : Math.max(m.data[j], vol[i]); } c.putImageData(m, 0, 0);
}
async function open() {
  opened = true; press(); if (vol) { soon(); return; }
  say(X.v_load); $('#cv-count').disabled = true;
  try { await load(); } catch (e) { say(X.failed, true); return; }
  $('#cv-count').disabled = false; let ok = false; try { ok = setup(); } catch (e) { gl = null; console.warn(String(e)); }
  box.classList.toggle('flat', !ok); say(ok ? X.v_hint : X.v_flat); if (ok) soon(); else flat();
}
window.MetriqaVolume = { open, close: () => { opened = false; }, state: V, info: () => ({ q, res, drawn: cv.width }) };
})();
