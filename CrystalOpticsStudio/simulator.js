// Interference figures in the browser: the same calculation as lcoptics/conoscopy.py (checked by check_simulator.py).
// Crystal cut perpendicular to the acute bisectrix (or to the optic axis), polarizer horizontal, analyzer vertical,
// slow axis of the λ plate from lower left to upper right, aperture 0.85, equal-energy white light 400-700 nm.
const Conoscopy = (() => {
  const LAM = Array.from({ length: 61 }, (_, i) => 0.4 + 0.005 * i), NA = 0.85, GMAX = 9000, GSTEP = 5, M = 200, K = M + 1;
  const lobe = (x, m, a, b) => Math.exp(-0.5 * ((x - m) / (x < m ? a : b)) ** 2);
  const RGB = (() => {                                   // linear RGB weight of each wavelength
    const w = LAM.map(l => {
      const n = 1000 * l;
      const x = 1.056 * lobe(n, 599.8, 37.9, 31) + 0.362 * lobe(n, 442, 16, 26.7) - 0.065 * lobe(n, 501.1, 20.4, 26.2);
      const y = 0.821 * lobe(n, 568.8, 46.9, 40.5) + 0.286 * lobe(n, 530.9, 16.3, 31.1);
      const z = 1.217 * lobe(n, 437, 11.8, 36) + 0.681 * lobe(n, 459, 26, 13.8);
      return [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z];
    });
    const t = [0, 1, 2].map(k => w.reduce((s, v) => s + v[k], 0));
    return w.map(v => v.map((c, k) => c / t[k]));
  })();
  const GAMMA = Uint8ClampedArray.from({ length: 4097 }, (_, i) => {
    const c = i / 4096;
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  });
  const cauchy = (k, l) => k[0] + k[1] / l ** 2 + k[2] / l ** 4;

  // Transmission of crystal + plate = sin²2φ·U0 + sin2φ·U1 + U2 + cos²2φ·U3; here U0..U3 as colours for each retardation.
  function tables(dispersion, plate) {
    const n = GMAX / GSTEP + 1, T = new Float32Array(12 * n);
    LAM.forEach((l, i) => {
      const s = cauchy(dispersion, l), p = plate ? 2 * Math.PI * cauchy(plate, l) / 1000 / l : 0, cp = Math.cos(p), sp = Math.sin(p);
      for (let j = 0; j < n; j++) {
        const f = 2 * Math.PI * j * GSTEP / 1000 * s / l, h = f * 0.0025 / l, q = h > 1e-9 ? Math.sin(h) / h : 1;
        const c = Math.cos(f) * q, d = Math.sin(f) * q;
        const u = [(1 - c) * (1 + cp) / 4, d * sp / 2, (1 - cp) * (1 + c) / 4, (1 - c) * (1 - cp) / 4];
        for (let a = 0; a < 4; a++) for (let k = 0; k < 3; k++) T[12 * j + 3 * a + k] += u[a] * RGB[i][k];
      }
    });
    return T;
  }

  // n: the three principal indices in increasing order; the plane of the optic axes is along x with the stage at 0.
  function crystal(n, twoV, positive) {
    const a = n[0] ** -2, g = n[2] ** -2, v = (positive ? twoV / 2 : 90 - twoV / 2) * Math.PI / 180, b = g + (a - g) * Math.cos(v) ** 2;
    const c = positive ? { x: a, y: b, z: g } : { x: g, y: b, z: a };
    c.mid = b ** -0.5;
    c.axis = c.mid * Math.sin(twoV / 2 * Math.PI / 180) / NA;             // distance of the optic axes from the centre (1 = edge)
    return c;
  }

  // Retardation per unit thickness (D) and direction of the slow vibration (C = cos2φ, S = sin2φ) on a quarter of the figure.
  function field(cr) {
    const D = new Float32Array(K * K), C = new Float32Array(K * K), S = new Float32Array(K * K);
    let A = 0, B = 0, Q = 0;
    const section = (kt, n, c, s) => {
      const r = Math.min(kt / n, 0.9999), z2 = 1 - r * r, z = Math.sqrt(z2);
      A = z2 * (c * c * cr.x + s * s * cr.y) + r * r * cr.z; B = z * c * s * (cr.y - cr.x); Q = s * s * cr.x + c * c * cr.y;
      return z;
    };
    const fast = () => ((A + Q) / 2 + Math.hypot((A - Q) / 2, B)) ** -0.5, slow = () => ((A + Q) / 2 - Math.hypot((A - Q) / 2, B)) ** -0.5;
    for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) {
      const x = i / M, y = j / M, r = Math.hypot(x, y), kt = r * NA, c = r ? x / r : 1, s = r ? y / r : 0, o = j * K + i;
      const z = section(kt, cr.mid, c, s), beta = 0.5 * Math.atan2(2 * B, A - Q) + Math.PI / 2, cb = Math.cos(beta), sb = Math.sin(beta);
      const vx = cb * z * c - sb * s, vy = cb * z * s + sb * c, h = vx * vx + vy * vy || 1;
      let f = fast(), w = slow();
      for (let q = 0; q < 3; q++) { section(kt, f, c, s); f = fast(); section(kt, w, c, s); w = slow(); }
      D[o] = Math.sqrt(Math.max(0, w * w - kt * kt)) - Math.sqrt(Math.max(0, f * f - kt * kt));
      C[o] = (vx * vx - vy * vy) / h; S[o] = 2 * vx * vy / h;
    }
    return { D, C, S };
  }

  // Fills the pixels (RGBA, px × px) for a thickness in µm and a stage angle in radians.
  function draw(F, T, um, stage, px, out) {
    const cs = Math.cos(stage), sn = Math.sin(stage), c2 = Math.cos(2 * stage), s2 = Math.sin(2 * stage), last = GMAX / GSTEP - 1e-3;
    const { D, C, S } = F;
    for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
      const o = 4 * (j * px + i), x = (i + 0.5) / px * 2 - 1, y = 1 - (j + 0.5) / px * 2, r = Math.sqrt(x * x + y * y);
      const edge = (1 - r) * px / 2 + 0.5;
      if (edge <= 0) { out[o + 3] = 0; continue; }
      const u = x * cs + y * sn, v = y * cs - x * sn, a = Math.min(Math.abs(u) * M, M - 1e-3), b = Math.min(Math.abs(v) * M, M - 1e-3);
      const ia = a | 0, ib = b | 0, fa = a - ia, fb = b - ib, q = ib * K + ia;
      const w0 = (1 - fa) * (1 - fb), w1 = fa * (1 - fb), w2 = (1 - fa) * fb, w3 = fa * fb;
      const d = w0 * D[q] + w1 * D[q + 1] + w2 * D[q + K] + w3 * D[q + K + 1], c = w0 * C[q] + w1 * C[q + 1] + w2 * C[q + K] + w3 * C[q + K + 1];
      const s = (w0 * S[q] + w1 * S[q + 1] + w2 * S[q + K] + w3 * S[q + K + 1]) * (u * v < 0 ? -1 : 1);
      const g = Math.min(last, d * um * 1000 / GSTEP), k = g | 0, t = g - k, cc = c * c2 - s * s2, ss = s * c2 + c * s2, c4 = cc * cc, s4 = ss * ss;
      for (let m = 0; m < 3; m++) {
        const p = 12 * k + m, n = p + 12;
        const e = s4 * (T[p] + (T[n] - T[p]) * t) + ss * (T[p + 3] + (T[n + 3] - T[p + 3]) * t) + T[p + 6] + (T[n + 6] - T[p + 6]) * t
          + c4 * (T[p + 9] + (T[n + 9] - T[p + 9]) * t);
        out[o + m] = GAMMA[Math.max(0, Math.min(4096, Math.round(4096 * e)))];
      }
      out[o + 3] = edge >= 1 ? 255 : 255 * edge;
    }
  }
  return { tables, crystal, field, draw };
})();

(() => {
  const root = document.getElementById("sim");
  if (!root) return;
  const D = JSON.parse(document.getElementById("sim-data").textContent), T = D.text, $ = s => root.querySelector(s);
  const cv = $("canvas"), ctx = cv.getContext("2d"), stage = $("#s-stage"), thick = $("#s-thick"), twoV = $("#s-2v");
  const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  let now = D.crystals[2], plate = false, axes = false, quiz = null, turning = false, F, C, idle = 0, right = 0, asked = 0, coarse = 340, ms = 12;
  const cache = new Map();

  const table = () => {
    const key = (quiz || now).s + "|" + plate;
    if (!cache.has(key)) cache.set(key, Conoscopy.tables((quiz || now).s, plate ? D.plate : null));
    return cache.get(key);
  };
  const angle = () => (+stage.value + (quiz ? quiz.turn : 0)) * Math.PI / 180;
  const press = (b, on) => b.setAttribute("aria-pressed", on);

  function render(c, px) {
    const im = c.createImageData(px, px);
    Conoscopy.draw(F, table(), +thick.value, angle(), px, im.data);
    c.putImageData(im, 0, 0);
    if (!axes || C.axis > 1) return;
    for (const k of twoV.value > 0 && !quiz ? [1, -1] : [1]) {
      c.beginPath();
      c.arc(px / 2 * (1 + k * C.axis * Math.cos(angle())), px / 2 * (1 - k * C.axis * Math.sin(angle())), px * 0.018, 0, 7);
      c.lineWidth = px * 0.012; c.strokeStyle = "#000"; c.stroke(); c.lineWidth = px * 0.005; c.strokeStyle = "#fff"; c.stroke();
    }
  }
  function paint(px) { if (cv.width !== px) cv.width = cv.height = px; render(ctx, px); }
  function show() {                                       // quick while something moves, then sharp
    table();
    const t = performance.now();
    paint(coarse);
    ms = 0.8 * ms + 0.2 * (performance.now() - t);
    if (ms > 30 && coarse > 180) { coarse -= 40; ms = 12; }                                       // slow phones: fewer pixels while moving
    clearTimeout(idle);
    if (!turning) idle = setTimeout(() => paint(Math.min(720, Math.max(coarse, Math.round(cv.clientWidth * (devicePixelRatio || 1))))), 160);
    $("#s-stage-v").textContent = stage.value + "°"; $("#s-thick-v").textContent = thick.value + " µm"; $("#s-2v-v").textContent = twoV.value + "°";
    root.classList.toggle("plate", plate);
  }
  const kind = (biaxial, positive) => (biaxial ? T.bi : T.uni) + T.comma + (positive ? T.pos : T.neg);
  const name = () => (+twoV.value === now.v ? now.name : T.hypo) + T.colon + kind(+twoV.value > 0, now.pos) + (C.axis > 1 ? T.comma + T.out : "");
  function compute() {
    const q = quiz || { n: now.n, v: +twoV.value, pos: now.pos };
    C = Conoscopy.crystal(q.n, q.v, q.pos); F = Conoscopy.field(C);
    $("#s-info").textContent = quiz ? "" : name();
    cv.setAttribute("aria-label", T.alt + (quiz ? "" : T.colon + name()));
    show();
  }

  function choose(c) { now = c; twoV.value = c.v; buttons.forEach((b, i) => press(b, D.crystals[i] === c)); compute(); }
  const buttons = D.crystals.map(c => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = c.name; b.onclick = () => choose(c);
    $("#s-crystals").append(b);
    return b;
  });
  function setPlate(on) { plate = on; press($("#s-plate"), on); }
  function spin(on) {
    turning = on; $("#s-play").textContent = on ? T.stop : T.play;
    let last = 0, at = +stage.value;
    const step = t => {                                   // 30 degrees per second on any device
      if (!turning) return;
      if (!last) last = t;
      if (t - last >= (still ? 500 : 30)) {
        if (+stage.value !== Math.round(at) % 360) at = +stage.value;                                // moved by hand meanwhile
        at = (at + Math.min(15, 0.03 * (t - last))) % 360; last = t; stage.value = Math.round(at) % 360; show();
      }
      requestAnimationFrame(step);
    };
    if (on) requestAnimationFrame(step); else show();
  }

  // --- exercise: a crystal with hidden data
  const pick = (a, b) => a + Math.random() * (b - a);
  function newCrystal() {
    const biaxial = Math.random() < 0.5, pos = Math.random() < 0.5, low = pick(1.53, 1.6), dn = biaxial ? pick(0.02, 0.045) : pick(0.009, 0.05);
    quiz = { n: [low, low + dn / 2, low + dn], v: biaxial ? pick(28, 48) : 0, pos, s: [0.972, 0.00847, 0], biaxial, turn: Math.floor(pick(0, 90)), tried: false };
    stage.value = 0; thick.value = 30; axes = false; press($("#s-axes"), false);
    root.querySelectorAll(".quiz input").forEach(i => { i.checked = false; });
    $("#s-answer").textContent = "";
    setPlate(false); compute();
  }
  function setQuiz(on) {
    if (turning) spin(false);
    root.classList.toggle("asking", on); press($("#s-free"), !on); press($("#s-quiz"), on);
    $("#s-note").textContent = "";
    if (on) newCrystal(); else { quiz = null; setPlate(false); choose(now); }
  }
  function check() {
    const a = $("input[name=s-type]:checked"), b = $("input[name=s-sign]:checked"), out = $("#s-answer");
    if (!a || !b) { out.textContent = T.choose; return; }
    const ok = (a.value === "bi") === quiz.biaxial && (b.value === "pos") === quiz.pos;
    if (!quiz.tried) { asked++; right += ok; quiz.tried = true; }
    out.textContent = (ok ? T.right + kind(quiz.biaxial, quiz.pos) + T.end : T.wrong + ((a.value === "bi") !== quiz.biaxial ? T.hint_type : quiz.biaxial ? T.hint_bi : T.hint_uni)) + T.gap
      + T.score.replace("{}", right).replace("{}", asked);
  }

  // --- link with the settings, picture
  function link() {
    const p = quiz ? "exercise" : new URLSearchParams({ c: now.id, a: stage.value, d: thick.value, v: twoV.value, l: +plate });
    return location.href.split("#")[0] + "#" + p;
  }
  const address = u => { try { history.replaceState(null, "", u); } catch { /* page opened inside another program */ } };
  function open(hash) {
    const h = hash.slice(1), p = new URLSearchParams(h), num = (k, r) => { if (p.has(k) && isFinite(p.get(k)) && p.get(k) !== "") r.value = p.get(k); };
    if (turning) spin(false);
    if (h === "exercise") { setQuiz(true); return; }
    now = D.crystals.find(c => c.id === p.get("c")) || now;
    if (quiz) setQuiz(false); else choose(now);
    num("a", stage); num("d", thick); num("v", twoV);
    setPlate(p.get("l") === "1"); compute();
  }
  $("#s-copy").onclick = async () => {
    const u = link();
    address(u);
    try { await navigator.clipboard.writeText(u); $("#s-note").textContent = T.copied; } catch { $("#s-note").textContent = T.copy_no; }
  };
  $("#s-save").onclick = () => {
    const c = document.createElement("canvas"), px = 1000, g = c.getContext("2d");
    c.width = px + 80; c.height = px + 170;
    const f = document.createElement("canvas");
    f.width = f.height = px; render(f.getContext("2d"), px);
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(f, 40, 40);
    g.fillStyle = "#111"; g.font = "28px system-ui,sans-serif"; g.textAlign = "center";
    if (plate) { g.fillText("γ", px - 48, 82); g.lineWidth = 3; g.strokeStyle = "#111"; g.beginPath(); g.moveTo(px - 50, 125); g.lineTo(px + 5, 70); g.stroke(); }
    const fit = (t, y) => g.fillText(t, c.width / 2, y, c.width - 40);
    fit([name(), "2V " + twoV.value + "°", thick.value + " µm", T.stage + " " + stage.value + "°", plate ? T.plate : ""].filter(Boolean).join(" · "), px + 95);
    g.fillStyle = "#666"; g.font = "22px system-ui,sans-serif"; fit("Crystal Optics Studio · cammello98.github.io/CrystalOpticsStudio", px + 138);
    c.toBlob(b => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = `${now.id}-${twoV.value}-${thick.value}um-${stage.value}${plate ? "-lambda" : ""}.png`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  };

  stage.oninput = thick.oninput = show; twoV.oninput = compute;
  $("#s-plate").onclick = () => { setPlate(!plate); show(); };
  $("#s-axes").onclick = () => { axes = !axes; press($("#s-axes"), axes); show(); };
  $("#s-play").onclick = () => spin(!turning);
  $("#s-free").onclick = () => quiz && setQuiz(false);
  $("#s-quiz").onclick = () => quiz || setQuiz(true);
  $("#s-check").onclick = check; $("#s-new").onclick = newCrystal;
  root.querySelectorAll(".quiz input").forEach(i => { i.onchange = () => { $("#s-answer").textContent = ""; }; });
  document.querySelectorAll("a.try").forEach(a => {
    a.onclick = e => {
      e.preventDefault(); address(a.getAttribute("href")); open(a.getAttribute("href"));
      root.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    };
  });
  addEventListener("hashchange", () => open(location.hash));
  open(location.hash);
})();
