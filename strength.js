// Kraft-Tab: Übungen, Sätze (kg × Wdh.) und Fortschritt pro Übung
import { state, save, uid, dayKey, getDay } from './storage.js';
import {
  $, $$, esc, r1, num, de, dateLabel, shortDate, longDate, shiftKey, toast, openSheet, closeSheet, lineChart,
} from './ui.js';

export const GROUPS = ['Brust', 'Rücken', 'Schultern', 'Bizeps', 'Trizeps', 'Beine', 'Po', 'Bauch', 'Ganzkörper', 'Andere'];

const PRESETS = [
  ['Bankdrücken', 'Brust'], ['Schrägbankdrücken', 'Brust'], ['Kurzhantel-Bankdrücken', 'Brust'], ['Butterfly', 'Brust'], ['Dips', 'Trizeps'],
  ['Klimmzüge', 'Rücken'], ['Latzug', 'Rücken'], ['Langhantelrudern', 'Rücken'], ['Kabelrudern', 'Rücken'], ['Kreuzheben', 'Rücken'],
  ['Schulterdrücken', 'Schultern'], ['Seitheben', 'Schultern'], ['Face Pulls', 'Schultern'],
  ['Bizepscurls', 'Bizeps'], ['Hammercurls', 'Bizeps'], ['Trizepsdrücken am Kabel', 'Trizeps'], ['French Press', 'Trizeps'],
  ['Kniebeugen', 'Beine'], ['Beinpresse', 'Beine'], ['Rumänisches Kreuzheben', 'Beine'], ['Beinstrecker', 'Beine'], ['Beinbeuger', 'Beine'],
  ['Ausfallschritte', 'Beine'], ['Wadenheben', 'Beine'], ['Hip Thrust', 'Po'], ['Crunches am Kabel', 'Bauch'],
];

const local = { detail: null, range: 90, groupFilter: '' };

/** Geschätztes 1-Wiederholungs-Maximum (Epley) */
export const e1rm = (kg, reps) => (reps <= 1 ? kg : kg * (1 + reps / 30));

function ensureExercises() {
  if (Object.keys(state.exercises).length || state.meta.seededExercises) return;
  for (const [name, group] of PRESETS) {
    const id = uid();
    state.exercises[id] = { id, name, group };
  }
  state.meta.seededExercises = true;
  save();
}

/** Alle Einheiten einer Übung, älteste zuerst */
export function history(exId) {
  const out = [];
  for (const [date, day] of Object.entries(state.log)) {
    for (const l of day.lifts || []) {
      if (l.exerciseId !== exId || !l.sets.length) continue;
      const top = l.sets.reduce((a, s) => (s.kg > a.kg || (s.kg === a.kg && s.reps > a.reps) ? s : a));
      const best = Math.max(...l.sets.map((s) => e1rm(s.kg, s.reps)));
      const volume = l.sets.reduce((v, s) => v + s.kg * s.reps, 0);
      out.push({ date, sets: l.sets, top, best, volume });
    }
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  let record = 0;
  for (const h of out) { h.pr = h.best > record + 1e-9 && record > 0; record = Math.max(record, h.best); }
  return out;
}

const setTxt = (s) => `${de(s.kg, 2)} × ${s.reps}`;

/* ---------------- Ansicht ---------------- */

export function renderStrength(view, ctx) {
  ensureExercises();
  if (local.detail && state.exercises[local.detail]) return renderDetail(view, ctx);
  local.detail = null;

  const { ui } = ctx;
  const day = getDay(ui.date);
  day.lifts ||= [];

  const liftCards = day.lifts.map((l) => {
    const ex = state.exercises[l.exerciseId] || { name: 'Gelöschte Übung' };
    const prev = history(l.exerciseId).filter((h) => h.date < ui.date).pop();
    const prevBest = Math.max(0, ...history(l.exerciseId).filter((h) => h.date < ui.date).map((h) => h.best));
    const isPR = l.sets.some((s) => e1rm(s.kg, s.reps) > prevBest + 1e-9) && prevBest > 0;
    return `
      <div class="card">
        <div class="meal-head">
          <button class="tap grow" data-detail="${l.exerciseId}" style="text-align:left">
            <h2>${esc(ex.name)} ${isPR ? '<span class="badge">PR</span>' : ''}</h2>
          </button>
          <button class="icon-btn accent" data-addset="${l.id}" aria-label="Satz hinzufügen">+</button>
        </div>
        <div class="chips" style="margin-top:8px">
          ${l.sets.map((s, i) => `<button class="chip set" data-edit="${l.id}:${i}"><span class="muted">${i + 1}.</span> ${setTxt(s)}</button>`).join('') || '<span class="empty">Noch keine Sätze</span>'}
        </div>
        ${prev ? `<p class="small muted" style="margin:8px 0 0">Letztes Mal (${shortDate(prev.date)}): ${prev.sets.map(setTxt).join(', ')}</p>` : ''}
      </div>`;
  }).join('');

  // Übersicht: Übungen mit Historie, zuletzt trainierte zuerst
  const overview = Object.values(state.exercises)
    .map((ex) => ({ ex, h: history(ex.id) }))
    .filter((x) => x.h.length)
    .sort((a, b) => b.h[b.h.length - 1].date.localeCompare(a.h[a.h.length - 1].date));

  const since = shiftKey(dayKey(), -30);
  const trend = (h) => {
    const recent = h.filter((x) => x.date >= since);
    const before = h.filter((x) => x.date < since).pop();
    const base = before || recent[0];
    const last = h[h.length - 1];
    if (!base || base === last) return null;
    return last.best - base.best;
  };

  view.innerHTML = `
    <div class="datenav">
      <button class="icon-btn" id="prev" aria-label="Vorheriger Tag">‹</button>
      <h1>Kraft · ${dateLabel(ui.date)}</h1>
      <button class="icon-btn" id="next" aria-label="Nächster Tag">›</button>
    </div>

    ${liftCards || `<div class="card"><p class="empty">Noch keine Übung für ${dateLabel(ui.date) === 'Heute' ? 'heute' : 'diesen Tag'} eingetragen.</p></div>`}
    <button class="btn primary block" id="add-ex" style="margin-bottom:16px">+ Übung hinzufügen</button>

    <h3 style="margin:8px 0">Fortschritt</h3>
    <div class="card">
      ${overview.length ? `<ul class="list">${overview.map(({ ex, h }) => {
        const tr = trend(h);
        const last = h[h.length - 1];
        return `
          <li>
            <button class="tap" data-detail="${ex.id}">
              <div class="title">${esc(ex.name)}</div>
              <div class="sub">${shortDate(last.date)} · ${setTxt(last.top)} · ${h.length}× trainiert</div>
            </button>
            <div style="text-align:right">
              <div class="kcal">${de(Math.max(...h.map((x) => x.best)), 1)} kg</div>
              <div class="small muted">e1RM ${tr == null ? '' : `<span class="${tr > 0 ? 'up' : tr < 0 ? 'down' : ''}">${tr > 0 ? '▲ +' : tr < 0 ? '▼ −' : '± '}${de(Math.abs(tr), 1)}</span>`}</div>
            </div>
          </li>`;
      }).join('')}</ul>` : '<p class="empty">Sobald du Sätze einträgst, siehst du hier pro Übung, wie sich dein Gewicht steigert.</p>'}
      <p class="small muted" style="margin-top:8px">e1RM = geschätztes Maximalgewicht für 1 Wiederholung (Epley-Formel). So lassen sich Sätze mit unterschiedlichen Wiederholungen vergleichen. ▲/▼ = Veränderung in den letzten 30 Tagen. Übung antippen für Diagramm und Verlauf.</p>
    </div>
    <p class="small muted">Tipp: Kalorien fürs Training trägst du unter <b>Heute → Training</b> ein. Tage mit Kraftübungen zählen automatisch als Trainingstag.</p>`;

  $('#prev').onclick = () => { ui.date = shiftKey(ui.date, -1); ctx.render(); };
  $('#next').onclick = () => { ui.date = shiftKey(ui.date, 1); ctx.render(); };
  $('#add-ex').onclick = () => pickExerciseSheet(ctx);
  $$('[data-detail]').forEach((b) => (b.onclick = () => { local.detail = b.dataset.detail; ctx.render(); window.scrollTo(0, 0); }));
  $$('[data-addset]').forEach((b) => (b.onclick = () => setSheet(ctx, b.dataset.addset)));
  $$('[data-edit]').forEach((b) => (b.onclick = () => {
    const [lid, i] = b.dataset.edit.split(':');
    setSheet(ctx, lid, +i);
  }));
}

/* ---------------- Übung wählen / anlegen ---------------- */

function pickExerciseSheet(ctx) {
  let filter = '';
  let newGroup = 'Brust';
  openSheet(`
    <h2>Übung wählen</h2>
    <input id="ex-filter" type="search" placeholder="Suchen…" style="margin:8px 0">
    <div class="chips" id="ex-groups" style="margin-bottom:8px">
      <button class="chip ${!local.groupFilter ? 'on' : ''}" data-g="">Alle</button>
      ${GROUPS.map((g) => `<button class="chip ${local.groupFilter === g ? 'on' : ''}" data-g="${g}">${g}</button>`).join('')}
    </div>
    <ul class="list" id="ex-list"></ul>
    <details class="newex">
      <summary class="btn block">Neue Übung anlegen</summary>
      <div class="stack" style="margin-top:10px">
        <input id="ex-name" placeholder="Name, z. B. Maschinen-Brustpresse">
        <div class="chips">${GROUPS.map((g) => `<button class="chip ${g === newGroup ? 'on' : ''}" data-ng="${g}">${g}</button>`).join('')}</div>
        <button class="btn primary block" id="ex-create">Anlegen & hinzufügen</button>
      </div>
    </details>`, (s) => {
    const draw = () => {
      const q = filter.toLowerCase();
      const lastDone = (id) => history(id).pop()?.date || '';
      const list = Object.values(state.exercises)
        .filter((e) => (!local.groupFilter || e.group === local.groupFilter) && e.name.toLowerCase().includes(q))
        .sort((a, b) => lastDone(b.id).localeCompare(lastDone(a.id)) || a.name.localeCompare(b.name));
      $('#ex-list', s).innerHTML = list.map((e) => `
        <li><button class="tap" data-pick="${e.id}"><div class="title">${esc(e.name)}</div><div class="sub">${esc(e.group)}${lastDone(e.id) ? ' · zuletzt ' + shortDate(lastDone(e.id)) : ''}</div></button></li>`).join('')
        || '<li class="empty">Keine Übung gefunden – leg sie unten neu an.</li>';
      $$('[data-pick]', s).forEach((b) => (b.onclick = () => addLift(ctx, b.dataset.pick)));
    };
    $('#ex-filter', s).oninput = (e) => { filter = e.target.value; draw(); };
    $$('[data-g]', s).forEach((b) => (b.onclick = () => {
      local.groupFilter = b.dataset.g;
      $$('[data-g]', s).forEach((x) => x.classList.toggle('on', x === b));
      draw();
    }));
    $$('[data-ng]', s).forEach((b) => (b.onclick = () => {
      newGroup = b.dataset.ng;
      $$('[data-ng]', s).forEach((x) => x.classList.toggle('on', x === b));
    }));
    $('#ex-create', s).onclick = () => {
      const name = $('#ex-name', s).value.trim();
      if (!name) return toast('Bitte einen Namen eingeben');
      const id = uid();
      state.exercises[id] = { id, name, group: newGroup };
      save();
      addLift(ctx, id);
    };
    draw();
  });
}

function addLift(ctx, exerciseId) {
  const day = getDay(ctx.ui.date);
  day.lifts ||= [];
  let lift = day.lifts.find((l) => l.exerciseId === exerciseId);
  if (!lift) {
    lift = { id: uid(), exerciseId, sets: [] };
    day.lifts.push(lift);
    save();
  }
  closeSheet();
  ctx.render();
  setSheet(ctx, lift.id);
}

/* ---------------- Satz eintragen ---------------- */

function setSheet(ctx, liftId, editIndex = null) {
  const day = getDay(ctx.ui.date);
  const lift = (day.lifts || []).find((l) => l.id === liftId);
  if (!lift) return;
  const ex = state.exercises[lift.exerciseId] || { name: 'Übung' };
  const prev = history(lift.exerciseId).filter((h) => h.date < ctx.ui.date).pop();
  const editing = editIndex != null;
  const start = editing
    ? lift.sets[editIndex]
    : lift.sets[lift.sets.length - 1] || prev?.sets[0] || { kg: '', reps: '' };

  openSheet(`
    <h2>${esc(ex.name)}</h2>
    ${prev ? `<p class="small muted">Letztes Mal (${shortDate(prev.date)}): ${prev.sets.map(setTxt).join(', ')}</p>` : '<p class="small muted">Erste Einheit dieser Übung 💪</p>'}
    <div class="stack" style="margin-top:10px">
      <div>
        <label for="s-kg">Gewicht (kg)</label>
        <div class="stepper">
          <button data-step="kg:-2.5">−2,5</button>
          <input id="s-kg" type="number" inputmode="decimal" step="0.5" value="${start.kg}">
          <button data-step="kg:2.5">+2,5</button>
        </div>
      </div>
      <div>
        <label for="s-reps">Wiederholungen</label>
        <div class="stepper">
          <button data-step="reps:-1">−1</button>
          <input id="s-reps" type="number" inputmode="numeric" value="${start.reps}">
          <button data-step="reps:1">+1</button>
        </div>
      </div>
      <p class="small muted" id="s-info" style="margin:0"></p>
      ${editing
        ? '<button class="btn primary block" id="s-save">Speichern</button><button class="btn danger block" id="s-del">Satz löschen</button>'
        : `<button class="btn primary block" id="s-save">Satz ${lift.sets.length + 1} speichern</button>
           <div class="chips" id="s-done-list">${lift.sets.map((x, i) => `<span class="chip set"><span class="muted">${i + 1}.</span> ${setTxt(x)}</span>`).join('')}</div>
           <button class="btn block" id="s-close">Fertig</button>`}
      <details style="margin-top:4px">
        <summary class="small muted">Übung entfernen</summary>
        <button class="btn danger block" id="s-remove" style="margin-top:8px">${esc(ex.name)} von diesem Tag entfernen</button>
      </details>
    </div>`, (s) => {
    const kgEl = $('#s-kg', s), repsEl = $('#s-reps', s);
    const info = () => {
      const kg = num(kgEl.value), reps = num(repsEl.value);
      const prevBest = Math.max(0, ...history(lift.exerciseId).filter((h) => h.date < ctx.ui.date).map((h) => h.best));
      const est = kg && reps ? e1rm(kg, reps) : 0;
      $('#s-info', s).innerHTML = est
        ? `e1RM ${de(est, 1)} kg${prevBest && est > prevBest + 1e-9 ? ' · <b style="color:var(--accent)">Neuer Rekord!</b>' : prevBest ? ` · Bestwert ${de(prevBest, 1)} kg` : ''}`
        : '';
    };
    $$('[data-step]', s).forEach((b) => (b.onclick = () => {
      const [f, d] = b.dataset.step.split(':');
      const el = f === 'kg' ? kgEl : repsEl;
      el.value = Math.max(0, Math.round((num(el.value) + Number(d)) * 100) / 100); // 2 Nachkommastellen (z. B. 83,75)
      info();
    }));
    kgEl.oninput = info;
    repsEl.oninput = info;
    info();

    $('#s-save', s).onclick = () => {
      const set = { kg: Math.round(num(kgEl.value) * 100) / 100, reps: Math.round(num(repsEl.value)) };
      if (set.reps <= 0) return toast('Bitte Wiederholungen eingeben');
      if (editing) {
        lift.sets[editIndex] = set;
        save();
        closeSheet();
        ctx.render();
        return;
      }
      lift.sets.push(set);
      save();
      ctx.render();
      if (navigator.vibrate) navigator.vibrate(30);
      setSheet(ctx, liftId); // offen lassen für den nächsten Satz
    };
    $('#s-del', s)?.addEventListener('click', () => {
      lift.sets.splice(editIndex, 1);
      save();
      closeSheet();
      ctx.render();
    });
    $('#s-close', s)?.addEventListener('click', () => { closeSheet(); ctx.render(); });
    $('#s-remove', s).onclick = () => {
      if (lift.sets.length && !confirm(`${ex.name} mit ${lift.sets.length} Sätzen von diesem Tag entfernen?`)) return;
      day.lifts = day.lifts.filter((l) => l.id !== liftId);
      save();
      closeSheet();
      ctx.render();
    };
  });
}

/* ---------------- Detail einer Übung ---------------- */

function renderDetail(view, ctx) {
  const ex = state.exercises[local.detail];
  const all = history(ex.id);
  const from = local.range ? shiftKey(dayKey(), -(local.range - 1)) : '0000';
  const h = all.filter((x) => x.date >= from);
  const bestSet = all.reduce((a, x) => (!a || x.top.kg > a.kg || (x.top.kg === a.kg && x.top.reps > a.reps) ? x.top : a), null);
  const best1rm = Math.max(0, ...all.map((x) => x.best));
  const first = h[0], last = h[h.length - 1];
  const diff = (a, b) => `${b - a >= 0 ? '+' : '−'}${de(Math.abs(b - a), 1)} kg`;
  const pct = (a, b) => (a ? ` (${b - a >= 0 ? '+' : '−'}${de(Math.abs(((b - a) / a) * 100), 0)} %)` : '');

  view.innerHTML = `
    <div class="row" style="margin-bottom:8px">
      <button class="icon-btn" id="back" aria-label="Zurück">‹</button>
      <h1 class="grow" style="margin:0;font-size:22px">${esc(ex.name)}</h1>
    </div>
    <p class="muted small" style="margin:-2px 0 12px 50px">${esc(ex.group)}</p>

    <div class="card">
      <div class="stats">
        <div><b>${bestSet ? setTxt(bestSet) : '–'}</b><span>Schwerster Satz</span></div>
        <div><b>${best1rm ? de(best1rm, 1) : '–'}</b><span>Bestes e1RM (kg)</span></div>
        <div><b>${all.length}</b><span>Einheiten</span></div>
      </div>
    </div>

    <div class="seg">
      ${[[30, '30 Tage'], [90, '90 Tage'], [365, '1 Jahr'], [0, 'Alles']].map(([d, l]) => `<button data-r="${d}" class="${d === local.range ? 'on' : ''}">${l}</button>`).join('')}
    </div>

    <div class="card">
      <h3>Gewichtssteigerung</h3>
      ${h.length >= 2 ? `
        <div class="stats" style="margin-bottom:10px">
          <div><b class="${last.top.kg >= first.top.kg ? 'up' : 'down'}">${diff(first.top.kg, last.top.kg)}</b><span>Top-Satz${pct(first.top.kg, last.top.kg)}</span></div>
          <div><b class="${last.best >= first.best ? 'up' : 'down'}">${diff(first.best, last.best)}</b><span>e1RM${pct(first.best, last.best)}</span></div>
          <div><b>${h.filter((x) => x.pr).length}</b><span>Rekorde</span></div>
        </div>` : ''}
      ${lineChart([
        { points: h.map((x) => ({ date: x.date, v: x.best })), cls: 'l-sec' },
        { points: h.map((x) => ({ date: x.date, v: x.top.kg })), cls: 'l-main' },
      ], { unit: 'kg' })}
      ${h.length >= 2 ? '<p class="small muted" style="margin-top:6px"><span style="color:var(--accent)">━</span> Top-Satz (kg) &nbsp; <span style="color:var(--protein)">┅</span> e1RM</p>' : ''}
    </div>

    <div class="card">
      <h3>Volumen pro Einheit</h3>
      ${lineChart([{ points: h.map((x) => ({ date: x.date, v: x.volume })), cls: 'l-main' }], { unit: 'kg', digits: 0, height: 140 })}
      <p class="small muted" style="margin-top:6px">Volumen = Summe aus Gewicht × Wiederholungen aller Sätze.</p>
    </div>

    <div class="card">
      <h3>Verlauf</h3>
      ${all.length ? `<ul class="list">${[...all].reverse().map((x) => `
        <li style="display:block">
          <div class="row between"><b>${longDate(x.date)} ${x.pr ? '<span class="badge">PR</span>' : ''}</b><span class="small muted">${de(x.volume)} kg Vol.</span></div>
          <div class="small muted num">${x.sets.map(setTxt).join(' · ')} · e1RM ${de(x.best, 1)}</div>
        </li>`).join('')}</ul>` : '<p class="empty">Noch keine Sätze.</p>'}
    </div>

    <div class="card stack">
      <h3>Übung bearbeiten</h3>
      <input id="ex-rename" value="${esc(ex.name)}">
      <select id="ex-group">${GROUPS.map((g) => `<option ${g === ex.group ? 'selected' : ''}>${g}</option>`).join('')}</select>
      <button class="btn block" id="ex-save">Speichern</button>
      <button class="btn danger block" id="ex-del">Übung löschen</button>
    </div>`;

  $('#back').onclick = () => { local.detail = null; ctx.render(); };
  $$('[data-r]').forEach((b) => (b.onclick = () => { local.range = +b.dataset.r; ctx.render(); }));
  $('#ex-save').onclick = () => {
    const name = $('#ex-rename').value.trim();
    if (!name) return toast('Name fehlt');
    Object.assign(ex, { name, group: $('#ex-group').value });
    save();
    toast('Gespeichert');
    ctx.render();
  };
  $('#ex-del').onclick = () => {
    const n = all.length;
    if (!confirm(n ? `„${ex.name}“ und alle ${n} Einheiten löschen? Das kann nicht rückgängig gemacht werden.` : `„${ex.name}“ löschen?`)) return;
    for (const day of Object.values(state.log)) if (day.lifts) day.lifts = day.lifts.filter((l) => l.exerciseId !== ex.id);
    delete state.exercises[ex.id];
    save();
    local.detail = null;
    ctx.render();
  };
}

/** Beim Tab-Wechsel zur Übersicht zurück */
export function resetStrengthView() {
  local.detail = null;
}
