/* The two calculators in the guides: cells per mL, CFU per mL. */
(() => {
'use strict';
const lang = document.documentElement.lang, sup = n => String(n).replace(/[-\d]/g, c => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
const nf = (v, d) => v.toLocaleString(lang, { maximumFractionDigits: d });
const show = v => { if (!(v >= 0) || !isFinite(v)) return '–'; if (v < 1e4) return nf(v, v < 100 ? 1 : 0); const e = Math.floor(Math.log10(v) + 1e-9); return `${nf(v / 10 ** e, 2)} × 10${sup(e)}`; };
for (const f of document.querySelectorAll('.calc')) {
  const get = k => { let s = f.elements[k].value.trim().replace(/\s/g, ''); const eu = !/^(en|zh)/.test(lang), whole = 'nf'.includes(k) || !eu;     // 1.250 or 1,250: thousands
    if (whole && (eu ? /^\d{1,3}(\.\d{3})+$/ : /^\d{1,3}(,\d{3})+$/).test(s)) s = s.replace(/[.,]/g, ''); const v = Number(s.replace(',', '.')); return s && v >= 0 ? v : NaN; };
  const go = () => { f.querySelector('output').textContent = show(f.dataset.kind === 'cells' ? get('n') / (get('s') * get('d')) * 1000 * get('f') : get('n') / get('v') * get('f')); };
  f.addEventListener('input', go); f.addEventListener('submit', e => e.preventDefault()); go();
}
})();
