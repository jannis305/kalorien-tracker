// Gemeinsame UI-Helfer für alle Ansichten
import { dayKey, parseKey, shiftKey } from './storage.js';
import { stopScanner } from './scanner.js';

export { parseKey, shiftKey };

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export const r0 = (n) => Math.round(n);
export const r1 = (n) => Math.round(n * 10) / 10;
export const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
export const de = (n, d = 0) => Number(n).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: 0 });

export function dateLabel(key) {
  const today = dayKey();
  if (key === today) return 'Heute';
  if (key === shiftKey(today, -1)) return 'Gestern';
  if (key === shiftKey(today, 1)) return 'Morgen';
  return parseKey(key).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
}
export const shortDate = (k) => parseKey(k).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
export const longDate = (k) => parseKey(k).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), 2200);
}

/* Bottom sheet */
export function openSheet(html, mount) {
  const sheet = $('#sheet');
  sheet.innerHTML = `<div class="grab"></div>${html}`;
  sheet.hidden = false;
  sheet.scrollTop = 0;
  $('#sheet-backdrop').hidden = false;
  mount?.(sheet);
}
export function closeSheet() {
  stopScanner();
  $('#sheet').hidden = true;
  $('#sheet-backdrop').hidden = true;
  $('#sheet').innerHTML = '';
}

/** Einfaches Liniendiagramm. series: [{ points:[{date, v}], cls }] */
export function lineChart(series, { unit = '', digits = 1, height = 180 } = {}) {
  const all = series.flatMap((s) => s.points);
  if (all.length < 2) return '<p class="empty">Ab zwei Einträgen siehst du hier den Verlauf.</p>';
  const W = 340, H = height, L = 38, R = 8, T = 10, B = 22;
  const dates = all.map((p) => parseKey(p.date).getTime());
  const t0 = Math.min(...dates), t1 = Math.max(...dates);
  const vals = all.map((p) => p.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.15, hi * 0.02, 0.5);
  lo -= pad; hi += pad;
  const x = (d) => L + ((parseKey(d).getTime() - t0) / Math.max(t1 - t0, 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const grid = [0, 1, 2, 3].map((i) => lo + ((hi - lo) * i) / 3)
    .map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="axis" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${de(v, digits)}</text>`).join('');
  const paths = series.map((s) => {
    const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
    const dots = s.dots !== false && s.points.length <= 40
      ? s.points.map((p) => `<circle class="dot ${s.cls}" cx="${x(p.date).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3"/>`).join('')
      : '';
    return `<path class="${s.cls}" d="${d}"/>${dots}`;
  }).join('');
  const first = all.reduce((a, b) => (a.date < b.date ? a : b)).date;
  const last = all.reduce((a, b) => (a.date > b.date ? a : b)).date;
  return `
    <svg class="lchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Verlauf${unit ? ' in ' + unit : ''}">
      ${grid}${paths}
      <text class="axis" x="${L}" y="${H - 5}">${shortDate(first)}</text>
      <text class="axis" x="${W - R}" y="${H - 5}" text-anchor="end">${shortDate(last)}</text>
    </svg>`;
}
