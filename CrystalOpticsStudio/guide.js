(() => {
  const lang = document.documentElement.lang;
  const fmt = (v, d) => v.toLocaleString(lang, { minimumFractionDigits: d, maximumFractionDigits: d });

  document.querySelectorAll(".stage").forEach(f => {
    const r = f.querySelector("input"), i = f.querySelector(".frame"), o = f.querySelector("output");
    const go = () => { i.style.backgroundPosition = 100 * r.value / r.max + "% 0"; o.textContent = 10 * r.value + "°"; };
    r.oninput = go; go();
  });

  const root = document.getElementById("levy");
  if (!root) return;
  const D = JSON.parse(document.getElementById("levy-data").textContent), N = D.table.length / 6;
  const hex = g => "#" + D.table.substr(6 * Math.max(0, Math.min(N - 1, Math.round(g / D.step))), 6);
  const q = s => root.querySelector(s), G = q("#lg"), H = q("#ld"), cv = q("canvas"), c = cv.getContext("2d");
  const GM = +G.max, DM = +H.max, P = { l: 44, r: 44, t: 24, b: 42 };
  let w = 0, h = 0;
  const X = g => P.l + (w - P.l - P.r) * g / GM, Y = d => h - P.b - (h - P.t - P.b) * d / DM;

  function line(x0, y0, x1, y1, a, b) {
    for (const [col, wd] of [["rgba(0,0,0,.6)", b], ["#fff", a]]) {
      c.strokeStyle = col; c.lineWidth = wd; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    }
  }
  function end(dn) { return 1000 * dn * DM <= GM ? [1000 * dn * DM, DM] : [GM, GM / 1000 / dn]; }

  function draw() {
    const k = window.devicePixelRatio || 1, fg = getComputedStyle(root).color, g = +G.value, d = +H.value;
    w = cv.clientWidth; h = cv.clientHeight; cv.width = w * k; cv.height = h * k; c.setTransform(k, 0, 0, k, 0, 0);
    for (let x = P.l; x < w - P.r; x++) { c.fillStyle = hex((x - P.l) / (w - P.l - P.r) * GM); c.fillRect(x, P.t, 1.5, h - P.t - P.b); }
    c.font = "12px system-ui,sans-serif"; c.fillStyle = fg; c.textBaseline = "top"; c.textAlign = "center";
    for (let v = 0; v <= GM; v += w < 560 ? 800 : 400) c.fillText(v, X(v), h - P.b + 6);
    c.fillText(D.x, (P.l + w - P.r) / 2, h - 16);
    c.textAlign = "right"; c.textBaseline = "middle";
    for (let v = 0; v <= DM; v += 10) c.fillText(v, P.l - 6, Y(v));
    c.save(); c.translate(9, (P.t + h - P.b) / 2); c.rotate(-Math.PI / 2); c.textAlign = "center"; c.fillText(D.y, 0, 0); c.restore();
    D.lines.forEach((dn, j) => {
      const [ge, de] = end(dn); line(X(0), Y(0), X(ge), Y(de), 1, 2.4);
      if (w < 560 && j % 2) return;
      c.fillStyle = fg;
      if (de === DM) { c.textAlign = "center"; c.textBaseline = "bottom"; c.fillText(fmt(dn, 3), X(ge), P.t - 5); }
      else { c.textAlign = "left"; c.textBaseline = "middle"; c.fillText(fmt(dn, 3), X(ge) + 5, Y(de)); }
    });
    const dn = g / 1000 / d, [ge, de] = end(dn);
    if (g > 0) line(X(0), Y(0), X(ge), Y(de), 2.5, 5);
    c.setLineDash([5, 4]); line(X(g), Y(0), X(g), Y(d), 1.5, 3); line(X(0), Y(d), X(g), Y(d), 1.5, 3); c.setLineDash([]);
    c.beginPath(); c.arc(X(g), Y(d), 7, 0, 7); c.fillStyle = hex(g); c.fill(); c.lineWidth = 4; c.strokeStyle = "#000"; c.stroke();
    c.lineWidth = 2; c.strokeStyle = "#fff"; c.stroke();

    q("#lsw").style.background = hex(g);
    const near = Object.keys(D.names).map(Number).reduce((a, b) => Math.abs(b - g) < Math.abs(a - g) ? b : a);
    q("#lname").textContent = D.names[near];
    q("#lgv").textContent = Math.round(g) + " nm"; q("#ldv").textContent = Math.round(d) + " µm";
    q("#lord").textContent = Math.floor(g / 550) + 1; q("#ldn").textContent = fmt(dn, 3);
    const ok = D.minerals.filter(m => dn >= m[1] * .93 - .0005 && dn <= m[2] * 1.07 + .0005).map(m => m[0]);
    q("#lmin").textContent = ok.length ? ok.join(D.sep) : D.none;
  }
  function pick(e) {
    const b = cv.getBoundingClientRect(), px = (e.clientX - b.left - P.l) / (w - P.l - P.r), py = (h - P.b - (e.clientY - b.top)) / (h - P.t - P.b);
    G.value = Math.max(0, Math.min(1, px)) * GM; H.value = Math.max(0, Math.min(1, py)) * DM; draw();
  }
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); pick(e); };
  cv.onpointermove = e => { if (cv.hasPointerCapture(e.pointerId)) pick(e); };
  G.oninput = H.oninput = draw;
  new ResizeObserver(draw).observe(cv);
  matchMedia("(prefers-color-scheme:dark)").addEventListener("change", draw);
})();
