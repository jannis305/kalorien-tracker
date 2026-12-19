import {
  state, save, uid, dayKey, getDay, dayTotals, nutrition, upsertFood, setWeight,
  calcTargets, exportData, importData, resetAll, ACTIVITY, GOALS,
  goalsFor, waterGoal, restSuggestion, carbsFor, estimateTDEE, shiftGoals, goalOffset,
  markBackup, requestPersistence,
} from './storage.js';
import { searchFoods, lookupBarcode } from './food-api.js';
import { searchFastFood, FASTFOOD_DATE } from './fastfood.js';
import { startScanner, stopScanner } from './scanner.js';
import {
  $, $$, esc, r0, r1, num, de, parseKey, shiftKey, dateLabel, toast, openSheet, closeSheet,
} from './ui.js';
import { renderStrength, resetStrengthView } from './strength.js';

const view = $('#view');

const MEALS = [
  ['breakfast', 'Frühstück'],
  ['lunch', 'Mittagessen'],
  ['dinner', 'Abendessen'],
  ['snack', 'Snacks'],
];
const WORKOUTS = [
  // [Name, MET-Wert] – Krafttraining inkl. Satzpausen
  ['Push', 4],
  ['Pull', 4],
  ['Beine', 5],
  ['Ganzkörper', 5],
  ['Cardio', 7],
  ['Sonstiges', 4],
];

const ui = {
  tab: 'today',
  date: dayKey(),
  meal: defaultMeal(),
  addTab: 'mine',
  filter: '',
  query: '',
  results: null,
  searching: false,
  weightRange: 30,
  draft: null, // Vorbelegung für "Neues Lebensmittel"
};

function defaultMeal() {
  const h = new Date().getHours();
  return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack';
}

$('#sheet-backdrop').addEventListener('click', closeSheet);

/* ---------- Navigation ---------- */

function go(tab) {
  stopScanner();
  if (tab === 'strength' && ui.tab === 'strength') resetStrengthView(); // erneutes Tippen → Übersicht
  ui.tab = tab;
  $$('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  render();
  window.scrollTo(0, 0);
}
$$('.tabbar button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));

function render() {
  ({
    today: renderToday,
    add: renderAdd,
    strength: () => renderStrength(view, { ui, render }),
    weight: renderWeight,
    settings: renderSettings,
  })[ui.tab]();
}

/* ---------- Backup ---------- */

const DAY_MS = 864e5;

function needsBackupReminder() {
  const m = state.meta;
  const hasData = Object.values(state.log).some((d) => d.entries?.length || d.lifts?.length) || state.weights.length;
  if (!hasData) return false;
  const since = Date.now() - (m.lastBackup || 0);
  return since > 14 * DAY_MS && Date.now() > (m.backupSnooze || 0);
}

function backupAgeText() {
  const t = state.meta.lastBackup;
  if (!t) return 'noch nie';
  const days = Math.floor((Date.now() - t) / DAY_MS);
  return days === 0 ? 'heute' : days === 1 ? 'gestern' : `vor ${days} Tagen`;
}

/** Backup über das Teilen-Menü (iPhone: „In Dateien sichern“) oder als Download */
async function doBackup() {
  const name = `kalorien-backup-${dayKey()}.json`;
  const blob = new Blob([exportData()], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Kalorien-Backup' });
      markBackup();
      toast('Backup gespeichert');
      return true;
    }
  } catch (e) {
    if (e.name === 'AbortError') return false; // abgebrochen
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  markBackup();
  toast('Backup heruntergeladen');
  return true;
}

/* ---------- HEUTE ---------- */

/** Proteinreiche eigene Lebensmittel, die die Lücke füllen (sortiert nach Protein pro kcal) */
function proteinIdeas(missing) {
  return Object.values(state.foods)
    // mind. 8 g Protein/100 g und mind. 25 % der Kalorien aus Protein (Hafer, Nüsse etc. fallen raus)
    .filter((f) => f.p >= 8 && f.kcal > 0 && (f.p * 4) / f.kcal >= 0.25)
    .sort((a, b) => (b.p / b.kcal) - (a.p / a.kcal) || b.lastUsed - a.lastUsed)
    .slice(0, 3)
    .map((f) => {
      let grams;
      if (f.serving) {
        const per = (f.p * f.serving) / 100;
        grams = f.serving * Math.min(Math.max(Math.ceil(missing / per), 1), 3);
      } else {
        grams = Math.min(Math.max(Math.round(((missing / f.p) * 100) / 10) * 10, 30), 400);
      }
      return { food: f, grams, ...nutrition(f, grams) };
    });
}

function renderToday() {
  const day = getDay(ui.date);
  const t = dayTotals(day);
  const p = state.profile;
  const g = goalsFor(ui.date);
  const burned = day.workouts.reduce((s, w) => s + w.kcal, 0);
  const credited = p.addWorkouts ? burned : 0;
  const budget = g.kcal + credited;
  const missingP = g.protein - t.p;
  const ideas = missingP >= 10 ? proteinIdeas(missingP) : [];
  const water = day.water || 0;
  const wGoal = waterGoal();
  const isToday = ui.date === dayKey();
  const left = budget - t.kcal;
  const pct = budget > 0 ? Math.min(t.kcal / budget, 1) : 0;
  const C = 2 * Math.PI * 52;

  const macro = (name, cls, val, goal) => `
    <div class="macro">
      <div class="name">${name}</div>
      <div class="bar"><i class="${cls}" style="width:${goal ? Math.min((val / goal) * 100, 100) : 0}%"></i></div>
      <div class="val">${r0(val)} / ${r0(goal)} g</div>
    </div>`;

  const meals = MEALS.map(([id, label]) => {
    const items = day.entries.filter((e) => e.meal === id);
    const sum = items.reduce((s, e) => s + e.kcal, 0);
    return `
      <div class="card">
        <div class="meal-head">
          <div class="row"><h2>${label}</h2><span class="sum num">${items.length ? `${r0(sum)} kcal` : ''}</span></div>
          <button class="icon-btn" data-add-meal="${id}" aria-label="${label} hinzufügen">+</button>
        </div>
        ${items.length ? `<ul class="list" style="margin-top:6px">${items.map((e) => `
          <li>
            <button class="tap" data-entry="${e.id}">
              <div class="title">${esc(e.name)}</div>
              <div class="sub num">${de(e.grams)} g · P ${r0(e.p)} · K ${r0(e.c)} · F ${r0(e.f)}</div>
            </button>
            <span class="kcal">${r0(e.kcal)}</span>
          </li>`).join('')}</ul>` : ''}
      </div>`;
  }).join('');

  const workouts = `
    <div class="card">
      <div class="meal-head">
        <div class="row"><h2>Training</h2><span class="sum num">${burned ? `−${r0(burned)} kcal` : ''}</span></div>
        <button class="icon-btn" id="add-workout" aria-label="Training hinzufügen">+</button>
      </div>
      ${day.workouts.length ? `<ul class="list" style="margin-top:6px">${day.workouts.map((w) => `
        <li>
          <button class="tap" data-workout="${w.id}">
            <div class="title">${esc(w.type === 'Cardio' && w.kind ? `Cardio · ${w.kind}` : w.type)}</div>
            <div class="sub num">${workoutSub(w)}</div>
          </button>
          <span class="kcal">${r0(w.kcal)}</span>
        </li>`).join('')}</ul>` : ''}
    </div>`;

  view.innerHTML = `
    <div class="datenav">
      <button class="icon-btn" id="prev" aria-label="Vorheriger Tag">‹</button>
      <h1>${dateLabel(ui.date)}</h1>
      <button class="icon-btn" id="next" aria-label="Nächster Tag">›</button>
    </div>

    ${!p.setup ? `
      <div class="card banner">
        <p><b>Willkommen!</b> Trag kurz deine Körperdaten ein, dann berechne ich dein Kalorienziel.</p>
        <button class="btn primary block" id="to-setup">Profil einrichten</button>
      </div>` : ''}

    ${isToday && needsBackupReminder() ? `
      <div class="card banner">
        <p><b>Zeit für ein Backup.</b> Letztes Backup: ${backupAgeText()}. Deine Daten liegen nur auf diesem Handy.</p>
        <div class="row"><button class="btn primary grow" id="bk-now">Backup jetzt</button><button class="btn" id="bk-later">Später</button></div>
      </div>` : ''}

    <div class="card">
      <div class="summary">
        <div class="ring ${left < 0 ? 'over' : ''}">
          <svg viewBox="0 0 120 120">
            <circle class="track" cx="60" cy="60" r="52" fill="none" stroke-width="12"/>
            <circle class="val" cx="60" cy="60" r="52" fill="none" stroke-width="12" stroke-linecap="round"
              stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}"/>
          </svg>
          <div class="center">
            <div class="big num">${de(Math.abs(r0(left)))}</div>
            <div class="lbl">${left < 0 ? 'kcal drüber' : 'kcal übrig'}</div>
          </div>
        </div>
        <div class="kv grow">
          ${g.type !== 'normal' ? `<span class="daytype ${g.type}">${g.type === 'rest' ? 'Ruhetag' : 'Trainingstag'}</span>` : ''}
          <span class="muted">Ziel</span><b>${de(g.kcal)}</b>
          <span class="muted">Gegessen</span><b>${de(r0(t.kcal))}</b>
          <span class="muted">Training</span><b>${p.addWorkouts ? `+${de(r0(burned))}` : `<span class="muted" title="In der Aktivitätsstufe enthalten">${de(r0(burned))}*</span>`}</b>
        </div>
      </div>

      <div class="pfocus ${missingP <= 0 ? 'done' : ''}">
        <div class="row between">
          <div>
            <div class="pbig num">${missingP > 0 ? `Noch ${r0(missingP)} g Protein` : 'Proteinziel erreicht ✓'}</div>
            <div class="small muted num">${r0(t.p)} von ${g.protein} g</div>
          </div>
          <div class="pring" style="--p:${Math.min(t.p / (g.protein || 1), 1) * 100}"></div>
        </div>
        ${ideas.length ? `
          <div class="small muted" style="margin:10px 0 6px">Schnell auffüllen:</div>
          <div class="chips">${ideas.map((x, i) => `<button class="chip idea" data-idea="${i}">${de(x.grams)} g ${esc(x.food.name)} <span class="muted">+${r0(x.p)} g · ${r0(x.kcal)} kcal</span></button>`).join('')}</div>` : ''}
      </div>

      <div class="macros">
        ${macro('Kohlenhydr.', 'c-c', t.c, g.carbs)}
        ${macro('Fett', 'c-f', t.f, g.fat)}
        ${macro('Protein', 'c-p', t.p, g.protein)}
      </div>
      ${burned && !p.addWorkouts ? '<p class="small muted" style="margin:10px 0 0">* Training ist schon in deiner Aktivitätsstufe eingerechnet (änderbar im Profil).</p>' : ''}
      ${g.type === 'rest' ? '<p class="small muted" style="margin:10px 0 0">Ruhetag-Ziele aktiv. Sobald du ein Training oder eine Kraftübung einträgst, gelten die Trainingstag-Ziele.</p>' : ''}
    </div>

    <div class="card">
      <div class="meal-head">
        <div class="row"><h2>Wasser</h2><span class="sum num">${de(water / 1000, 2)} / ${de(wGoal / 1000, 2)} L${water >= wGoal ? ' ✓' : ''}</span></div>
      </div>
      <div class="macro"><div class="bar"><i class="c-w" style="width:${Math.min((water / wGoal) * 100, 100)}%"></i></div></div>
      <div class="row" style="gap:8px;margin-top:8px">
        <button class="btn small" data-water="-250" aria-label="250 ml abziehen" ${water ? '' : 'disabled'}>−</button>
        <button class="btn small grow" data-water="250">+ 250 ml</button>
        <button class="btn small grow" data-water="500">+ 500 ml</button>
        <button class="btn small grow" data-water="750">+ 750 ml</button>
      </div>
    </div>

    ${meals}
    ${workouts}
  `;

  $('#bk-now')?.addEventListener('click', async () => { if (await doBackup()) render(); });
  $('#bk-later')?.addEventListener('click', () => { state.meta.backupSnooze = Date.now() + 3 * DAY_MS; save(); render(); });
  $$('[data-idea]').forEach((b) => (b.onclick = () => {
    const x = ideas[+b.dataset.idea];
    portionSheet(x.food, { grams: x.grams });
  }));
  $$('[data-water]').forEach((b) => (b.onclick = () => {
    day.water = Math.max(0, (day.water || 0) + Number(b.dataset.water));
    save();
    if (navigator.vibrate) navigator.vibrate(20);
    render();
  }));

  $('#prev').onclick = () => { ui.date = shiftKey(ui.date, -1); render(); };
  $('#next').onclick = () => { ui.date = shiftKey(ui.date, 1); render(); };
  $('#to-setup')?.addEventListener('click', () => go('settings'));
  $('#add-workout').onclick = () => workoutSheet();
  $$('[data-add-meal]').forEach((b) => (b.onclick = () => { ui.meal = b.dataset.addMeal; go('add'); }));
  $$('[data-entry]').forEach((b) => (b.onclick = () => entrySheet(b.dataset.entry)));
  $$('[data-workout]').forEach((b) => (b.onclick = () => workoutSheet(b.dataset.workout)));
}

function entrySheet(entryId) {
  const day = getDay(ui.date);
  const e = day.entries.find((x) => x.id === entryId);
  if (!e) return;
  const food = state.foods[e.foodId] || { name: e.name, kcal: (e.kcal / e.grams) * 100, p: (e.p / e.grams) * 100, c: (e.c / e.grams) * 100, f: (e.f / e.grams) * 100, serving: null };
  portionSheet(food, {
    grams: e.grams,
    meal: e.meal,
    title: 'Eintrag bearbeiten',
    submit: 'Speichern',
    onSubmit: (grams, meal) => {
      Object.assign(e, { grams, meal }, nutrition(food, grams));
      save();
    },
    onDelete: () => {
      day.entries = day.entries.filter((x) => x.id !== entryId);
      save();
      toast('Eintrag gelöscht');
    },
  });
}

const CARDIO = [
  // [Art, MET, mit Pace (min/km)?]
  ['Laufen', 9.5, true],
  ['Laufband', 9, true],
  ['Rad', 7.5, false],
  ['Ergometer', 6.5, false],
  ['Crosstrainer', 5.5, false],
  ['Rudern', 7, false],
  ['Gehen', 3.8, true],
  ['Andere', 6, false],
];

/** Minuten (auch mit Nachkommastellen) als "27:16 min" bzw. "1:05 h" */
function fmtDuration(min) {
  const totalSec = Math.round(min * 60);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const sec = totalSec % 60;
  if (h) return `${h}:${String(m).padStart(2, '0')} h`;
  return sec ? `${m}:${String(sec).padStart(2, '0')} min` : `${m} min`;
}
/** Pace min/km – exakt aus Distanz + Dauer, sonst aus dem Tempo */
function fmtPace(kmh, km, min) {
  const exact = km > 0 && min > 0 ? (min * 60) / km : kmh ? 3600 / kmh : 0;
  if (!exact) return '';
  const secPerKm = Math.round(exact);
  return `${Math.floor(secPerKm / 60)}:${String(secPerKm % 60).padStart(2, '0')} /km`;
}
function workoutSub(w) {
  const parts = [fmtDuration(w.minutes)];
  if (w.type === 'Cardio') {
    if (w.distance) parts.push(`${de(w.distance, 2)} km`);
    if (w.speed) parts.push(`Ø ${de(w.speed, 1)} km/h`);
    if (w.speed && CARDIO.find((c) => c[0] === w.kind)?.[2]) parts.push(fmtPace(w.speed, w.distance, w.minutes));
  }
  return parts.join(' · ');
}

function workoutSheet(workoutId) {
  const day = getDay(ui.date);
  const existing = workoutId ? day.workouts.find((w) => w.id === workoutId) : null;
  let type = existing?.type || 'Push';
  let kind = existing?.kind || 'Laufen';
  let kcalTouched = !!existing;

  openSheet(`
    <h2>${existing ? 'Training bearbeiten' : 'Training eintragen'}</h2>
    <p class="muted small">${state.profile.addWorkouts
      ? 'Verbrannte kcal werden zu deinem Tagesbudget addiert.'
      : 'Wird protokolliert; die kcal sind schon in deiner Aktivitätsstufe enthalten.'}</p>
    <div class="stack">
      <div class="chips" id="w-types">
        ${WORKOUTS.map(([n]) => `<button class="chip ${n === type ? 'on' : ''}" data-type="${n}">${n}</button>`).join('')}
      </div>
      <div id="cardio-box" class="stack" ${type === 'Cardio' ? '' : 'hidden'}>
        <div class="chips">
          ${CARDIO.map(([k]) => `<button class="chip ${k === kind ? 'on' : ''}" data-kind="${k}">${k}</button>`).join('')}
        </div>
        <div class="grid2">
          <div><label for="w-dist">Distanz (km)</label><input id="w-dist" type="number" inputmode="decimal" step="0.01" value="${existing?.distance ?? ''}" placeholder="z. B. 5"></div>
          <div><label for="w-speed">Ø Tempo (km/h)</label><input id="w-speed" type="number" inputmode="decimal" step="0.1" value="${existing?.speed ?? ''}" placeholder="z. B. 10"></div>
        </div>
        <p class="muted small" id="w-calc" style="margin:0">Zwei Werte von Distanz, Dauer und Tempo eingeben – der dritte wird berechnet.</p>
      </div>
      <div class="grid2">
        <div><label for="w-min">Dauer (min)</label><input id="w-min" type="number" inputmode="decimal" value="${existing ? r1(existing.minutes) : 60}"></div>
        <div><label for="w-kcal">Verbrannt (kcal)</label><input id="w-kcal" type="number" inputmode="numeric" value="${existing ? r0(existing.kcal) : ''}"></div>
      </div>
      <p class="muted small" id="w-hint"></p>
      <button class="btn primary block" id="w-save">${existing ? 'Speichern' : 'Hinzufügen'}</button>
      ${existing ? '<button class="btn danger block" id="w-del">Löschen</button>' : ''}
    </div>`, (s) => {
    const minEl = $('#w-min', s);
    const kcalEl = $('#w-kcal', s);
    const distEl = $('#w-dist', s);
    const speedEl = $('#w-speed', s);
    const isCardio = () => type === 'Cardio';

    const estimate = () => {
      // Netto-Verbrauch (MET − 1), weil der Grundumsatz schon im Tagesziel steckt
      const met = isCardio() ? CARDIO.find((c) => c[0] === kind)[1] : WORKOUTS.find((w) => w[0] === type)[1];
      const kcal = r0((met - 1) * state.profile.weight * (num(minEl.value) / 60));
      $('#w-hint', s).textContent = `Schätzung: ${kcal} kcal zusätzlich (MET ${met} − 1 Ruhe × ${de(state.profile.weight, 1)} kg × ${de(num(minEl.value), 1)} min)`;
      if (!kcalTouched) kcalEl.value = kcal;
    };

    // Distanz / Dauer / Tempo: die zwei zuletzt bearbeiteten Felder bestimmen das dritte
    let order = existing?.distance && existing?.minutes ? ['dist', 'min'] : [];
    const fields = { dist: distEl, min: minEl, speed: speedEl };
    const showCalc = () => {
      const sp = num(speedEl.value);
      const d = num(distEl.value), m = num(minEl.value);
      const pace = CARDIO.find((c) => c[0] === kind)[2] && sp ? ` · Pace ${fmtPace(sp, d, m)}` : '';
      $('#w-calc', s).textContent = d && m && sp
        ? `${de(d, 2)} km in ${fmtDuration(m)} · Ø ${de(sp, 1)} km/h${pace}`
        : 'Zwei Werte von Distanz, Dauer und Tempo eingeben – der dritte wird berechnet.';
    };
    const solve = (changed) => {
      if (!isCardio()) return;
      order = [changed, ...order.filter((f) => f !== changed)].slice(0, 2);
      const target = ['dist', 'min', 'speed'].find((f) => !order.includes(f));
      const d = num(distEl.value), m = num(minEl.value), sp = num(speedEl.value);
      if (order.length === 2) {
        if (target === 'speed' && d > 0 && m > 0) speedEl.value = r1(d / (m / 60));
        if (target === 'min' && d > 0 && sp > 0) minEl.value = r1((d / sp) * 60);
        if (target === 'dist' && m > 0 && sp > 0) distEl.value = Math.round(sp * (m / 60) * 100) / 100;
      }
      showCalc();
    };
    Object.entries(fields).forEach(([f, el]) => el.addEventListener('input', () => { solve(f); estimate(); }));

    $$('[data-type]', s).forEach((b) => (b.onclick = () => {
      type = b.dataset.type;
      $$('[data-type]', s).forEach((x) => x.classList.toggle('on', x === b));
      $('#cardio-box', s).hidden = !isCardio();
      kcalTouched = false;
      estimate();
    }));
    $$('[data-kind]', s).forEach((b) => (b.onclick = () => {
      kind = b.dataset.kind;
      $$('[data-kind]', s).forEach((x) => x.classList.toggle('on', x === b));
      kcalTouched = false;
      estimate();
      showCalc();
    }));
    kcalEl.oninput = () => (kcalTouched = true);
    estimate();
    if (isCardio()) showCalc();

    $('#w-save', s).onclick = () => {
      const w = { type, minutes: num(minEl.value), kcal: num(kcalEl.value) };
      if (isCardio()) {
        Object.assign(w, { kind, distance: num(distEl.value) || null, speed: num(speedEl.value) || null });
        if (w.distance && w.minutes && !w.speed) w.speed = r1(w.distance / (w.minutes / 60));
      } else {
        Object.assign(w, { kind: null, distance: null, speed: null });
      }
      if (existing) Object.assign(existing, w);
      else day.workouts.push({ id: uid(), ...w });
      save();
      closeSheet();
      render();
      toast('Training gespeichert');
    };
    $('#w-del', s)?.addEventListener('click', () => {
      day.workouts = day.workouts.filter((w) => w.id !== workoutId);
      save();
      closeSheet();
      render();
    });
  });
}

/* ---------- Portion wählen ---------- */

function portionSheet(food, opts = {}) {
  let meal = opts.meal || ui.meal;
  const start = opts.grams ?? food.serving ?? 100;
  const u = food.unit || 'g';
  const drink = food.kind === 'drink';
  const quick = [...new Set([food.serving, ...(drink ? [200, 330, 500] : [50, 100, 150, 200, 250])].filter(Boolean))].slice(0, 5);
  const one = drink ? '1 Glas' : '1 Portion';
  const two = drink ? '2 Gläser' : '2 Portionen';

  openSheet(`
    <h2>${esc(opts.title || food.name)}</h2>
    <p class="muted small">${opts.title ? esc(food.name) + ' · ' : ''}${food.brand && !drink ? esc(food.brand) + ' · ' : ''}${r0(food.kcal)} kcal / 100 ${u}</p>
    <div class="preview" id="pv"></div>
    <div class="stack">
      <div>
        <label for="grams">Menge (g / ml)</label>
        <input id="grams" type="number" inputmode="decimal" value="${start}">
      </div>
      <div class="chips">
        ${food.sizes
          ? food.sizes.map(([l, g]) => `<button class="chip" data-g="${g}">${l} (ca. ${g} ${u})</button>`).join('')
          : quick.map((g) => `<button class="chip" data-g="${g}">${g === food.serving ? `${one} (${g} ${u})` : `${g} ${u}`}</button>`).join('')
            + (food.serving ? `<button class="chip" data-g="${food.serving * 2}">${two}</button>` : '')}
      </div>
      ${food.sizeEstimate ? '<p class="muted small" style="margin:0">Größen geschätzt (Schnitzery nennt keine Gewichte) – Menge bei Bedarf anpassen.</p>' : ''}
      <div>
        <label>Mahlzeit</label>
        <div class="seg" id="meal-seg">
          ${MEALS.map(([id, l]) => `<button data-meal="${id}" class="${id === meal ? 'on' : ''}">${l}</button>`).join('')}
        </div>
      </div>
      <button class="btn primary block" id="p-ok">${opts.submit || 'Hinzufügen'}</button>
      ${opts.onDelete ? '<button class="btn danger block" id="p-del">Eintrag löschen</button>' : ''}
      ${opts.onEditFood ? '<button class="btn block" id="p-edit">Lebensmittel bearbeiten</button>' : ''}
    </div>`, (s) => {
    const gEl = $('#grams', s);
    const update = () => {
      const n = nutrition(food, num(gEl.value));
      $('#pv', s).innerHTML = `
        <div><b>${r0(n.kcal)}</b><span>kcal</span></div>
        <div><b>${r1(n.p)}</b><span>Protein</span></div>
        <div><b>${r1(n.c)}</b><span>Kohlenh.</span></div>
        <div><b>${r1(n.f)}</b><span>Fett</span></div>`;
    };
    gEl.oninput = update;
    update();
    $$('[data-g]', s).forEach((b) => (b.onclick = () => { gEl.value = b.dataset.g; update(); }));
    $$('[data-meal]', s).forEach((b) => (b.onclick = () => {
      meal = b.dataset.meal;
      $$('[data-meal]', s).forEach((x) => x.classList.toggle('on', x === b));
    }));
    $('#p-ok', s).onclick = () => {
      const grams = num(gEl.value);
      if (grams <= 0) return toast('Bitte eine Menge eingeben');
      ui.meal = meal;
      if (opts.onSubmit) opts.onSubmit(grams, meal);
      else addEntry(food, grams, meal);
      closeSheet();
      render();
    };
    $('#p-del', s)?.addEventListener('click', () => { opts.onDelete(); closeSheet(); render(); });
    $('#p-edit', s)?.addEventListener('click', () => { closeSheet(); opts.onEditFood(); });
  });
}

function addEntry(food, grams, meal) {
  const saved = upsertFood({ ...food });
  saved.lastUsed = Date.now();
  saved.lastGrams = grams;
  const day = getDay(ui.date);
  day.entries.push({ id: uid(), foodId: saved.id, name: saved.name, grams, meal, ...nutrition(saved, grams) });
  save();
  const mealName = MEALS.find((m) => m[0] === meal)[1];
  toast(`${saved.name} → ${mealName}`);
}

/* ---------- HINZUFÜGEN ---------- */

function renderAdd() {
  const tabs = [['mine', 'Meine'], ['search', 'Suche'], ['scan', 'Scannen'], ['new', 'Neu']];
  view.innerHTML = `
    <h1>Hinzufügen</h1>
    <p class="muted small" style="margin-top:-10px">zu ${dateLabel(ui.date)} · ${MEALS.find((m) => m[0] === ui.meal)[1]}</p>
    <div class="seg" id="add-tabs">
      ${tabs.map(([id, l]) => `<button data-t="${id}" class="${id === ui.addTab ? 'on' : ''}">${l}</button>`).join('')}
    </div>
    <div id="add-body"></div>`;
  $$('[data-t]').forEach((b) => (b.onclick = () => {
    stopScanner();
    ui.addTab = b.dataset.t;
    if (ui.addTab !== 'new') ui.draft = null;
    renderAdd();
  }));
  ({ mine: addMine, search: addSearch, scan: addScan, new: addNew })[ui.addTab]($('#add-body'));
}

function foodRow(f, i) {
  // Fast Food: Werte pro Portion zeigen (so steht es auch beim Restaurant)
  const per = f.sizes
    ? f.sizes.map(([l, g]) => `${l} ${r0((f.kcal * g) / 100)} kcal · P ${r0((f.p * g) / 100)}`).join(' | ') + ` (ca. ${f.sizes.map((s) => s[1]).join('/')} g)`
    : f.source === 'ff' && f.serving
    ? (() => { const n = nutrition(f, f.serving); return `${r0(n.kcal)} kcal · P ${r1(n.p)} · K ${r1(n.c)} · F ${r1(n.f)} pro ${f.kind === 'drink' ? 'Glas/Flasche' : 'Portion'} (${f.serving} ${f.unit || 'g'})`; })()
    : `${r0(f.kcal)} kcal · P ${r1(f.p)} · K ${r1(f.c)} · F ${r1(f.f)} /100 ${f.unit || 'g'}`;
  const badge = f.source !== 'ff' ? ''
    : f.estimate ? '<span class="badge ff est">Schätzung</span> '
    : f.kind === 'drink' ? '<span class="badge ff drink">Getränk</span> '
    : '<span class="badge ff">Fast Food</span> ';
  const note = !f.estimate ? (f.calc ? 'Berechnet aus Alkoholgehalt und Zutaten.' : '')
    : f.kind === 'drink' ? 'Keine Herstellerangaben – Zuckergehalt geschätzt.'
    : 'Keine offiziellen Werte – Hähnchen-Variante als Näherung.';
  return `
    <li>
      <button class="tap" data-food="${i}">
        <div class="title">${badge}${esc(f.name)}</div>
        <div class="sub num">${f.brand && f.kind !== 'drink' ? esc(f.brand) + ' · ' : ''}${per}</div>
        ${note ? `<div class="sub">${note}</div>` : ''}
      </button>
      ${f.id ? `<button class="star ${f.fav ? 'on' : ''}" data-fav="${f.id}" aria-label="Favorit">★</button>` : ''}
    </li>`;
}

function addMine(el) {
  const all = Object.values(state.foods).sort((a, b) => (b.fav - a.fav) || (b.lastUsed - a.lastUsed) || a.name.localeCompare(b.name));
  const draw = () => {
    const q = ui.filter.toLowerCase();
    const list = q ? all.filter((f) => (f.name + ' ' + (f.brand || '')).toLowerCase().includes(q)) : all;
    $('#mine-list', el).innerHTML = list.length
      ? `<ul class="list">${list.map(foodRow).join('')}</ul>`
      : `<p class="empty">${all.length ? 'Nichts gefunden.' : 'Noch keine Lebensmittel gespeichert. Leg unter „Neu“ eigene an (z. B. Whey-Shake) oder nutz Suche/Scanner – alles, was du einträgst, landet hier.'}</p>`;
    $$('[data-food]', el).forEach((b) => (b.onclick = () => {
      const f = list[+b.dataset.food];
      portionSheet(f, { grams: f.lastGrams, onEditFood: () => { ui.draft = { ...f }; ui.addTab = 'new'; renderAdd(); } });
    }));
    $$('[data-fav]', el).forEach((b) => (b.onclick = () => {
      const f = state.foods[b.dataset.fav];
      f.fav = !f.fav;
      save();
      b.classList.toggle('on', f.fav);
    }));
  };
  el.innerHTML = `
    <input id="filter" type="search" placeholder="Meine Lebensmittel filtern…" value="${esc(ui.filter)}" style="margin-bottom:12px">
    <div class="card" id="mine-list"></div>`;
  $('#filter', el).oninput = (e) => { ui.filter = e.target.value; draw(); };
  draw();
}

function addSearch(el) {
  el.innerHTML = `
    <form id="sform" class="row" style="margin-bottom:12px">
      <input id="q" type="search" enterkeyhint="search" placeholder="z. B. Skyr, Big Mac, Gin Tonic…" value="${esc(ui.query)}" class="grow">
      <button class="btn primary" type="submit">Suchen</button>
    </form>
    <div class="card" id="results"></div>
    <p class="muted small">Supermarkt-Produkte von Open Food Facts – Werte kurz mit der Packung vergleichen. Fast Food: offizielle Angaben von Burger King und McDonald's (pro Portion) sowie Schnitzery (pro 100 g), Stand ${FASTFOOD_DATE}. Getränke: Bier/Cider laut Packung, Wein und Longdrinks berechnet (Alkohol hat Kalorien, aber keine Makros).</p>`;
  const box = $('#results', el);
  const draw = () => {
    const ff = ui.ffResults || [];
    const off = ui.results || [];
    const list = [...ff, ...off];
    const bind = () => $$('[data-food]', box).forEach((b) => (b.onclick = () => portionSheet(list[+b.dataset.food])));
    if (!ui.query && !ui.results) return (box.innerHTML = '<p class="empty">Suche nach Produkten, Marken oder Fast Food (z. B. „long chicken veggie“, „big mac“, „bk pommes“).</p>');
    let html = list.length ? `<ul class="list">${list.map(foodRow).join('')}</ul>` : '';
    if (ui.searching) html += '<div class="spinner"></div>';
    else if (!list.length) html = '<p class="empty">Keine Treffer mit Nährwerten. Versuch einen anderen Begriff oder leg es unter „Neu“ an.</p>';
    box.innerHTML = html;
    bind();
  };
  $('#q', el).oninput = (e) => {
    // Fast Food liegt lokal vor → Treffer schon beim Tippen
    ui.query = e.target.value.trim();
    ui.ffResults = ui.query.length >= 2 ? searchFastFood(ui.query) : [];
    ui.results = null;
    draw();
  };
  $('#sform', el).onsubmit = async (e) => {
    e.preventDefault();
    ui.query = $('#q', el).value.trim();
    if (!ui.query) return;
    $('#q', el).blur();
    ui.ffResults = searchFastFood(ui.query);
    ui.searching = true;
    draw();
    try {
      ui.results = await searchFoods(ui.query);
    } catch (err) {
      ui.results = [];
      if (!ui.ffResults.length) toast(navigator.onLine ? 'Suche fehlgeschlagen – nochmal versuchen' : 'Keine Internetverbindung');
    }
    ui.searching = false;
    if (ui.tab === 'add' && ui.addTab === 'search') draw();
  };
  if (ui.query && !ui.ffResults) ui.ffResults = searchFastFood(ui.query);
  draw();
}

function addScan(el) {
  el.innerHTML = `
    <div class="scanbox"><video id="cam" playsinline muted></video><div class="frame"></div></div>
    <p class="muted small" id="scan-msg" style="margin-top:10px">Barcode in den Rahmen halten.</p>
    <button class="btn block" id="manual">Barcode manuell eingeben</button>`;
  const msg = $('#scan-msg', el);

  const handle = async (code) => {
    if (navigator.vibrate) navigator.vibrate(60);
    msg.textContent = `Gefunden: ${code} – suche Produkt…`;
    const local = Object.values(state.foods).find((f) => f.barcode === code);
    if (local) return portionSheet(local, { grams: local.lastGrams });
    try {
      const food = await lookupBarcode(code);
      if (food) {
        msg.textContent = `${food.name}`;
        portionSheet(food);
      } else {
        toast('Produkt nicht in der Datenbank – bitte selbst anlegen');
        ui.draft = { barcode: code };
        ui.addTab = 'new';
        renderAdd();
      }
    } catch {
      toast('Abfrage fehlgeschlagen (Internet?)');
      msg.textContent = 'Fehler – zum erneuten Scannen Tab neu öffnen.';
    }
  };

  $('#manual', el).onclick = () => {
    const code = prompt('Barcode (EAN) eingeben:');
    if (code && /^\d{6,14}$/.test(code.trim())) { stopScanner(); handle(code.trim()); }
  };

  if (!navigator.mediaDevices?.getUserMedia) {
    msg.textContent = 'Kamera nicht verfügbar. Die App muss über HTTPS geöffnet sein.';
    return;
  }
  startScanner($('#cam', el), handle).catch((err) => {
    console.error(err);
    msg.textContent = err.name === 'NotAllowedError'
      ? 'Kamerazugriff verweigert. Erlaube ihn in den Browser-Einstellungen.'
      : `Kamera konnte nicht gestartet werden: ${err.message}`;
  });
}

function addNew(el) {
  const d = ui.draft || {};
  const editing = !!d.id;
  el.innerHTML = `
    <div class="card stack">
      <h2>${editing ? 'Lebensmittel bearbeiten' : 'Eigenes Lebensmittel'}</h2>
      <div><label for="n-name">Name</label><input id="n-name" value="${esc(d.name)}" placeholder="z. B. Whey Shake Vanille"></div>
      <div><label for="n-brand">Marke (optional)</label><input id="n-brand" value="${esc(d.brand)}"></div>
      <p class="muted small" style="margin:0">Nährwerte pro 100 g / ml</p>
      <div class="grid2">
        <div><label for="n-kcal">Kalorien (kcal)</label><input id="n-kcal" type="number" inputmode="decimal" value="${d.kcal ?? ''}"></div>
        <div><label for="n-p">Protein (g)</label><input id="n-p" type="number" inputmode="decimal" value="${d.p ?? ''}"></div>
        <div><label for="n-c">Kohlenhydrate (g)</label><input id="n-c" type="number" inputmode="decimal" value="${d.c ?? ''}"></div>
        <div><label for="n-f">Fett (g)</label><input id="n-f" type="number" inputmode="decimal" value="${d.f ?? ''}"></div>
      </div>
      <div class="grid2">
        <div><label for="n-serv">Portion (g, optional)</label><input id="n-serv" type="number" inputmode="decimal" value="${d.serving ?? ''}" placeholder="z. B. 30"></div>
        <div><label for="n-code">Barcode (optional)</label><input id="n-code" inputmode="numeric" value="${esc(d.barcode)}"></div>
      </div>
      <label class="row" style="color:var(--text);font-size:15px"><input id="n-fav" type="checkbox" ${d.fav ? 'checked' : ''}> Als Favorit markieren</label>
      <button class="btn primary block" id="n-save">${editing ? 'Speichern' : 'Speichern & hinzufügen'}</button>
      ${editing ? '<button class="btn danger block" id="n-del">Lebensmittel löschen</button>' : ''}
    </div>
    <p class="muted small">Tipp: Für Rezepte/Shakes einfach die Summe als „1 Portion“ anlegen, z. B. 100 g = ganze Portion.</p>`;

  $('#n-kcal', el).addEventListener('focus', () => {
    // kcal aus Makros vorschlagen, wenn leer
    const k = $('#n-kcal', el);
    if (!k.value && ($('#n-p', el).value || $('#n-c', el).value || $('#n-f', el).value)) {
      k.value = r0(num($('#n-p', el).value) * 4 + num($('#n-c', el).value) * 4 + num($('#n-f', el).value) * 9);
    }
  });

  $('#n-save', el).onclick = () => {
    const name = $('#n-name', el).value.trim();
    if (!name) return toast('Bitte einen Namen eingeben');
    const food = upsertFood({
      id: d.id,
      name,
      brand: $('#n-brand', el).value.trim(),
      kcal: num($('#n-kcal', el).value),
      p: num($('#n-p', el).value),
      c: num($('#n-c', el).value),
      f: num($('#n-f', el).value),
      serving: num($('#n-serv', el).value) || null,
      barcode: $('#n-code', el).value.trim(),
      fav: $('#n-fav', el).checked,
      source: d.source || 'custom',
    });
    ui.draft = null;
    if (editing) {
      toast('Gespeichert');
      ui.addTab = 'mine';
      renderAdd();
    } else {
      ui.addTab = 'mine';
      renderAdd();
      portionSheet(food);
    }
  };
  $('#n-del', el)?.addEventListener('click', () => {
    if (!confirm(`„${d.name}“ löschen? Bereits eingetragene Mahlzeiten bleiben erhalten.`)) return;
    delete state.foods[d.id];
    save();
    ui.draft = null;
    ui.addTab = 'mine';
    renderAdd();
  });
}

/* ---------- GEWICHT ---------- */

function movingAvg(points, days = 7) {
  return points.map((p) => {
    const from = shiftKey(p.date, -(days - 1));
    const win = points.filter((q) => q.date >= from && q.date <= p.date);
    return { date: p.date, kg: win.reduce((s, q) => s + q.kg, 0) / win.length };
  });
}

function weightChart(points) {
  if (points.length < 2) return '<p class="empty">Ab zwei Einträgen siehst du hier deinen Verlauf.</p>';
  const W = 340, H = 200, L = 34, R = 8, T = 10, B = 24;
  const t0 = parseKey(points[0].date).getTime();
  const t1 = parseKey(points[points.length - 1].date).getTime();
  const avg = movingAvg(points);
  const all = points.map((p) => p.kg).concat(avg.map((p) => p.kg));
  let lo = Math.floor(Math.min(...all) - 0.5), hi = Math.ceil(Math.max(...all) + 0.5);
  if (hi - lo < 2) { lo -= 1; hi += 1; }
  const x = (d) => L + ((parseKey(d).getTime() - t0) / Math.max(t1 - t0, 1)) * (W - L - R);
  const y = (kg) => T + (1 - (kg - lo) / (hi - lo)) * (H - T - B);
  const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.kg).toFixed(1)}`).join('');
  const steps = 4;
  const grid = Array.from({ length: steps + 1 }, (_, i) => lo + ((hi - lo) * i) / steps)
    .map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${de(v, 1)}</text>`).join('');
  const fmt = (k) => parseKey(k).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
  return `
    <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      ${grid}
      <path class="avg" d="${path(avg)}"/>
      <path class="line" d="${path(points)}"/>
      ${points.length <= 40 ? points.map((p) => `<circle class="dot" cx="${x(p.date)}" cy="${y(p.kg)}" r="3"/>`).join('') : ''}
      <text class="axis" x="${L}" y="${H - 6}">${fmt(points[0].date)}</text>
      <text class="axis" x="${W - R}" y="${H - 6}" text-anchor="end">${fmt(points[points.length - 1].date)}</text>
    </svg>
    <p class="small muted" style="margin-top:6px"><span style="color:var(--accent)">━</span> Gewicht &nbsp; <span style="color:var(--protein)">┅</span> 7-Tage-Schnitt</p>`;
}

/* ---------- Ernährungs-Statistik ---------- */

function dayInfo(key) {
  const p = state.profile;
  const day = state.log[key];
  const goal = goalsFor(key);
  const logged = !!(day && day.entries?.length);
  const burned = day ? (day.workouts || []).reduce((s, w) => s + w.kcal, 0) : 0;
  return { key, logged, goal, water: day?.water || 0, t: logged ? dayTotals(day) : null, budget: goal.kcal + (p.addWorkouts ? burned : 0) };
}

const proteinHit = (d) => d.logged && d.t.p >= d.goal.protein;
const kcalHit = (d) => d.logged && Math.abs(d.t.kcal - d.budget) <= d.budget * 0.1;

/** Tage in Folge mit erreichtem Proteinziel (heute zählt mit, wenn schon erreicht) */
function proteinStreak() {
  let key = dayKey();
  let streak = proteinHit(dayInfo(key)) ? 1 : 0;
  for (let i = 0; i < 3650; i++) {
    key = shiftKey(key, -1);
    if (!proteinHit(dayInfo(key))) break;
    streak++;
  }
  return streak;
}

function barChart(days, field, goal, color, hit) {
  const W = 340, H = 150, L = 34, R = 8, T = 10, B = 20;
  const vals = days.map((d) => (d.logged ? d.t[field] : 0));
  const max = Math.max(goal * 1.25, ...vals) || 1;
  const n = days.length;
  const slot = (W - L - R) / n;
  const bw = Math.max(slot * 0.7, 1);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const bars = days.map((d, i) => {
    if (!d.logged) return '';
    const v = d.t[field];
    return `<rect x="${(L + i * slot + (slot - bw) / 2).toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - B - y(v)).toFixed(1)}" rx="${Math.min(bw / 3, 3).toFixed(1)}" fill="${color}" opacity="${hit(d) ? 1 : 0.35}"/>`;
  }).join('');
  const fmt = (k) => parseKey(k).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
  return `
    <svg class="bars" viewBox="0 0 ${W} ${H}">
      <line class="grid" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>
      <text class="axis" x="${L - 6}" y="${y(goal) + 4}" text-anchor="end">${de(goal)}</text>
      <text class="axis" x="${L - 6}" y="${H - B + 4}" text-anchor="end">0</text>
      ${bars}
      <line class="goal" x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}"/>
      <text class="axis" x="${L}" y="${H - 4}">${fmt(days[0].key)}</text>
      <text class="axis" x="${W - R}" y="${H - 4}" text-anchor="end">${fmt(days[n - 1].key)}</text>
    </svg>`;
}

function nutritionSection(range) {
  const today = dayKey();
  // Abgeschlossene Tage: gestern bis vor `range` Tagen (heute ist noch nicht fertig)
  const days = [];
  for (let i = range; i >= 1; i--) days.push(dayInfo(shiftKey(today, -i)));
  const L = days.filter((d) => d.logged);
  const avg = (k) => (L.length ? L.reduce((s, d) => s + d.t[k], 0) / L.length : 0);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const pHit = L.filter(proteinHit).length;
  const kHit = L.filter(kcalHit).length;
  const avgBudget = L.length ? L.reduce((s, d) => s + d.budget, 0) / L.length : state.profile.kcal;
  const streak = proteinStreak();
  // Ø Ziele der geloggten Tage (mit Ruhetag-Zielen können sie je Tag unterschiedlich sein)
  const gAvg = (k) => r0(L.length ? L.reduce((s, d) => s + d.goal[k], 0) / L.length : state.profile[k]);
  const g = { protein: gAvg('protein'), kcal: gAvg('kcal'), carbs: gAvg('carbs'), fat: gAvg('fat') };

  if (!L.length) {
    return `
      <div class="card">
        <h3>Ernährung</h3>
        <p class="empty">In diesem Zeitraum gibt es noch keine abgeschlossenen Tage mit Einträgen. Heute zählt erst ab morgen mit.</p>
      </div>`;
  }

  return `
    <div class="card">
      <h3>Protein</h3>
      <div class="stats" style="margin-bottom:12px">
        <div><b style="color:var(--protein)">${pHit}/${L.length}</b><span>Tage Ziel erreicht</span></div>
        <div><b>${r0(avg('p'))} g</b><span>Ø pro Tag (${pct(avg('p'), g.protein)} %)</span></div>
        <div><b>${streak}${streak >= 3 ? ' 🔥' : ''}</b><span>Tage in Folge</span></div>
      </div>
      <div class="hitbar"><i style="width:${pct(pHit, L.length)}%"></i></div>
      ${barChart(days, 'p', g.protein, 'var(--protein)', proteinHit)}
      <p class="small muted">Ziel ${g.protein} g · Kräftige Balken = Ziel erreicht${pHit < L.length && L.length ? ` · an Fehltagen Ø ${r0(L.filter((d) => !proteinHit(d)).reduce((s, d) => s + (d.goal.protein - d.t.p), 0) / (L.length - pHit))} g zu wenig` : ''}</p>
    </div>

    <div class="card">
      <h3>Kalorien</h3>
      <div class="stats" style="margin-bottom:12px">
        <div><b>${de(r0(avg('kcal')))}</b><span>Ø kcal / Tag</span></div>
        <div><b>${avg('kcal') - avgBudget >= 0 ? '+' : '−'}${de(Math.abs(r0(avg('kcal') - avgBudget)))}</b><span>Ø zum Ziel</span></div>
        <div><b style="color:var(--accent)">${kHit}/${L.length}</b><span>im Ziel (±10 %)</span></div>
      </div>
      ${barChart(days, 'kcal', g.kcal, 'var(--accent)', kcalHit)}
      <div class="macros" style="margin-top:4px">
        <div class="macro"><div class="name">Ø Protein</div><div class="val">${r0(avg('p'))} / ${g.protein} g</div></div>
        <div class="macro"><div class="name">Ø Kohlenh.</div><div class="val">${r0(avg('c'))} / ${g.carbs} g</div></div>
        <div class="macro"><div class="name">Ø Fett</div><div class="val">${r0(avg('f'))} / ${g.fat} g</div></div>
      </div>
      <p class="small muted" style="margin-top:10px">Gezählt werden ${L.length} von ${range} Tagen mit Einträgen (ohne heute). Gemessen an deinen aktuellen Zielen${state.profile.restDays ? ' (je nach Trainings- oder Ruhetag)' : ''}.</p>
    </div>
    ${waterSection(days)}`;
}

function waterSection(days) {
  const W = days.filter((d) => d.water > 0);
  if (!W.length) return '';
  const goal = waterGoal();
  const avg = W.reduce((s, d) => s + d.water, 0) / W.length;
  const hit = W.filter((d) => d.water >= goal).length;
  return `
    <div class="card">
      <h3>Wasser</h3>
      <div class="stats">
        <div><b>${de(avg / 1000, 1)} L</b><span>Ø pro Tag</span></div>
        <div><b style="color:var(--water)">${hit}/${W.length}</b><span>Tage Ziel erreicht</span></div>
        <div><b>${de(goal / 1000, 1)} L</b><span>Ziel</span></div>
      </div>
    </div>`;
}

/* ---------- Echter Bedarf (adaptiv) ---------- */

function tdeeSection() {
  const e = estimateTDEE(28);
  const p = state.profile;
  if (!e.ready) {
    const need = [];
    if (e.logged < 10) need.push(`${10 - e.logged} weitere Tage Essen eintragen`);
    if (e.weighIns < 6) need.push(`${6 - e.weighIns}× wiegen`);
    if (e.spanDays < 14 && e.weighIns >= 2) need.push('Wiegen über mind. 2 Wochen');
    return `
      <div class="card">
        <h3>Dein echter Kalorienbedarf</h3>
        <p class="small muted">Aus Essen und Gewichtsverlauf der letzten 4 Wochen berechne ich, wie viel du wirklich verbrauchst – genauer als jeder Rechner.</p>
        <p class="small">Noch nötig: ${need.join(' · ') || 'etwas mehr Daten'}.</p>
        <p class="small muted" style="margin:0">Bisher: ${e.logged} Tage mit Essen, ${e.weighIns}× gewogen (letzte 28 Tage).</p>
      </div>`;
  }
  const offset = goalOffset(p.goal);
  const target = Math.round((e.tdee + offset) / 10) * 10;
  const delta = target - e.avgBudget;
  const goalName = (GOALS.find((x) => x[0] === p.goal) || GOALS[1])[1];
  const coverage = e.logged / e.windowDays;
  return `
    <div class="card">
      <h3>Dein echter Kalorienbedarf</h3>
      <div class="stats" style="margin-bottom:10px">
        <div><b>${de(Math.round(e.tdee / 10) * 10)}</b><span>kcal / Tag Bedarf</span></div>
        <div><b>${de(r0(e.avgIntake))}</b><span>Ø gegessen</span></div>
        <div><b class="${e.slopeWeek >= 0 ? 'up' : 'down'}">${e.slopeWeek >= 0 ? '+' : '−'}${de(Math.abs(e.slopeWeek), 2)}</b><span>kg / Woche Trend</span></div>
      </div>
      <p class="small">Für „${esc(goalName)}“ empfehle ich <b>${de(target)} kcal</b> im Schnitt (aktuell Ø ${de(r0(e.avgBudget))} kcal Ziel${Math.abs(delta) >= 50 ? `, also ${delta > 0 ? '+' : '−'}${de(Math.abs(r0(delta)))} kcal` : ''}).</p>
      ${Math.abs(delta) >= 50
        ? `<button class="btn primary block" id="apply-tdee" data-delta="${r0(delta)}">Ziel um ${delta > 0 ? '+' : '−'}${de(Math.abs(r0(delta)))} kcal anpassen</button>`
        : '<p class="small" style="color:var(--accent);margin:0">Dein Ziel passt bereits ✓</p>'}
      <p class="small muted" style="margin:10px 0 0">Basis: ${e.logged} von 28 Tagen geloggt, ${e.weighIns}× gewogen. Bedarf = Ø gegessen − Gewichtstrend × 7.700 kcal/kg.
      ${coverage < 0.8 ? ' <b>Tipp:</b> Je vollständiger du einträgst, desto genauer.' : ''} Protein und Fett bleiben gleich, nur die Kohlenhydrate ändern sich.</p>
    </div>`;
}

/* ---------- Cardio-Statistik ---------- */

function cardioSection(range) {
  const today = dayKey();
  const from = shiftKey(today, -(range - 1));
  const sessions = Object.entries(state.log)
    .filter(([k]) => k >= from && k <= today)
    .flatMap(([k, d]) => d.workouts.filter((w) => w.type === 'Cardio').map((w) => ({ ...w, date: k })));
  if (!sessions.length) return '';

  const groups = {};
  for (const w of sessions) (groups[w.kind || 'Andere'] ||= []).push(w);
  const rows = Object.entries(groups).sort((a, b) => b[1].length - a[1].length).map(([kind, list]) => {
    const withDist = list.filter((w) => w.distance && w.minutes);
    const km = withDist.reduce((s, w) => s + w.distance, 0);
    const h = withDist.reduce((s, w) => s + w.minutes, 0) / 60;
    const speed = h ? km / h : 0;
    const best = withDist.reduce((b, w) => Math.max(b, w.distance / (w.minutes / 60)), 0);
    const longest = withDist.reduce((b, w) => Math.max(b, w.distance), 0);
    const mins = list.reduce((s, w) => s + w.minutes, 0);
    const pace = CARDIO.find((c) => c[0] === kind)?.[2];
    return `
      <li style="display:block">
        <div class="row between"><b>${esc(kind)}</b><span class="muted small">${list.length}× · ${fmtDuration(mins)}</span></div>
        ${withDist.length ? `
        <div class="stats" style="margin-top:8px">
          <div><b>${de(km, 1)}</b><span>km gesamt</span></div>
          <div><b>${de(speed, 1)}</b><span>Ø km/h${pace ? ` · ${fmtPace(speed, km, h * 60)}` : ''}</span></div>
          <div><b>${de(best, 1)}</b><span>beste km/h</span></div>
        </div>
        <p class="small muted" style="margin:6px 0 0">Längste Einheit ${de(longest, 2)} km · Ø ${de(km / withDist.length, 2)} km pro Einheit</p>` : '<p class="small muted" style="margin:6px 0 0">Keine Distanz eingetragen.</p>'}
      </li>`;
  }).join('');

  return `
    <div class="card">
      <h3>Cardio</h3>
      <ul class="list">${rows}</ul>
      <p class="small muted" style="margin-top:8px">Ø km/h = Gesamtdistanz ÷ Gesamtzeit der Einheiten mit Distanz (inkl. heute).</p>
    </div>`;
}

function renderWeight() {
  const today = dayKey();
  const todayEntry = state.weights.find((w) => w.date === today);
  const from = shiftKey(today, -(ui.weightRange - 1));
  const pts = state.weights.filter((w) => w.date >= from);
  const avg = movingAvg(state.weights).filter((w) => w.date >= from);
  const last = state.weights[state.weights.length - 1];
  const change = pts.length >= 2 ? pts[pts.length - 1].kg - pts[0].kg : null;
  const perWeek = pts.length >= 2
    ? change / Math.max((parseKey(pts[pts.length - 1].date) - parseKey(pts[0].date)) / 6048e5, 1)
    : null;

  view.innerHTML = `
    <h1>Statistik</h1>
    <div class="seg">
      ${[7, 30, 90, 365].map((d) => `<button data-range="${d}" class="${d === ui.weightRange ? 'on' : ''}">${d === 365 ? '1 Jahr' : d + ' Tage'}</button>`).join('')}
    </div>

    ${nutritionSection(ui.weightRange)}
    ${tdeeSection()}
    ${cardioSection(ui.weightRange)}

    <h3 style="margin:20px 0 8px">Gewicht</h3>
    <div class="card">
      <div class="row">
        <div class="grow"><label for="w-date">Datum</label><input id="w-date" type="date" value="${today}" max="${today}"></div>
        <div class="grow"><label for="w-kg">Gewicht (kg)</label><input id="w-kg" type="number" inputmode="decimal" step="0.1" value="${todayEntry?.kg ?? ''}" placeholder="${last ? de(last.kg, 1) : '80,0'}"></div>
      </div>
      <button class="btn primary block" id="w-add" style="margin-top:10px">Speichern</button>
    </div>

    <div class="card">
      <div class="stats" style="margin-bottom:12px">
        <div><b>${last ? de(last.kg, 1) : '–'}</b><span>Aktuell (kg)</span></div>
        <div><b>${avg.length ? de(avg[avg.length - 1].kg, 1) : '–'}</b><span>7-Tage-Schnitt</span></div>
        <div><b>${perWeek != null ? (perWeek > 0 ? '+' : '') + de(perWeek, 2) : '–'}</b><span>kg / Woche</span></div>
      </div>
      ${weightChart(pts)}
    </div>

    <div class="card">
      <h3>Einträge</h3>
      ${state.weights.length ? `<ul class="list">${[...state.weights].reverse().slice(0, 30).map((w) => `
        <li>
          <div class="grow">${parseKey(w.date).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</div>
          <span class="kcal">${de(w.kg, 1)} kg</span>
          <button class="icon-btn" data-delw="${w.date}" aria-label="Löschen">×</button>
        </li>`).join('')}</ul>` : '<p class="empty">Noch keine Einträge. Am besten morgens nach dem Aufstehen wiegen.</p>'}
    </div>`;

  $('#w-add').onclick = () => {
    const kg = num($('#w-kg').value);
    const date = $('#w-date').value || today;
    if (kg < 20 || kg > 400) return toast('Bitte ein gültiges Gewicht eingeben');
    setWeight(date, r1(kg));
    toast('Gewicht gespeichert');
    render();
  };
  $$('[data-range]').forEach((b) => (b.onclick = () => { ui.weightRange = +b.dataset.range; render(); }));
  $('#apply-tdee')?.addEventListener('click', (e) => {
    const delta = Number(e.target.dataset.delta);
    if (!confirm(`Kalorienziel um ${delta > 0 ? '+' : ''}${delta} kcal anpassen? Protein und Fett bleiben gleich.`)) return;
    shiftGoals(delta);
    toast('Ziel angepasst');
    render();
  });
  $$('[data-delw]').forEach((b) => (b.onclick = () => {
    state.weights = state.weights.filter((w) => w.date !== b.dataset.delw);
    save();
    render();
  }));
}

/* ---------- PROFIL / EINSTELLUNGEN ---------- */

function renderSettings() {
  const p = state.profile;
  view.innerHTML = `
    <h1>Profil & Ziele</h1>

    <div class="card stack">
      <h3>Körperdaten</h3>
      <div>
        <label>Geschlecht</label>
        <div class="seg" id="sex">
          <button data-sex="m" class="${p.sex === 'm' ? 'on' : ''}">Männlich</button>
          <button data-sex="f" class="${p.sex === 'f' ? 'on' : ''}">Weiblich</button>
        </div>
      </div>
      <div class="grid2">
        <div><label for="s-age">Alter</label><input id="s-age" type="number" inputmode="numeric" value="${p.age}"></div>
        <div><label for="s-height">Größe (cm)</label><input id="s-height" type="number" inputmode="numeric" value="${p.height}"></div>
      </div>
      <div><label for="s-weight">Gewicht (kg)</label><input id="s-weight" type="number" inputmode="decimal" step="0.1" value="${p.weight}"></div>
      <label class="row" style="color:var(--text);font-size:15px;align-items:flex-start">
        <input id="s-addw" type="checkbox" ${p.addWorkouts ? 'checked' : ''} style="flex:none;margin-top:1px">
        <span>Trainings-kcal täglich aufs Ziel addieren<br><span class="small muted">Dann Aktivität ohne Training wählen (meist „Kaum aktiv“), sonst zählt das Training doppelt.</span></span>
      </label>
      <div><label for="s-act">Aktivität</label><select id="s-act">${ACTIVITY.map(([v, l]) => `<option value="${v}" ${v === p.activity ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div><label for="s-goal">Ziel</label><select id="s-goal">${GOALS.map(([v, l]) => `<option value="${v}" ${v === p.goal ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <p class="small muted" id="calc-info"></p>
      <button class="btn block" id="calc">Ziele neu berechnen</button>
    </div>

    <div class="card stack">
      <h3 id="goals-title">${p.restDays ? 'Ziele an Trainingstagen' : 'Tagesziele'}</h3>
      <div><label for="g-kcal">Kalorien (kcal)</label><input id="g-kcal" type="number" inputmode="numeric" value="${p.kcal}"></div>
      <div class="grid2" style="grid-template-columns:1fr 1fr 1fr">
        <div><label for="g-p">Protein (g)</label><input id="g-p" type="number" inputmode="numeric" value="${p.protein}"></div>
        <div><label for="g-c">Kohlenh. (g)</label><input id="g-c" type="number" inputmode="numeric" value="${p.carbs}"></div>
        <div><label for="g-f">Fett (g)</label><input id="g-f" type="number" inputmode="numeric" value="${p.fat}"></div>
      </div>
      <p class="small muted" id="macro-check"></p>

      <label class="row" style="color:var(--text);font-size:15px;align-items:flex-start">
        <input id="s-rest" type="checkbox" ${p.restDays ? 'checked' : ''} style="flex:none;margin-top:1px">
        <span>Andere Ziele an Ruhetagen<br><span class="small muted">Ruhetag = Tag ohne eingetragenes Training oder Kraftübung.</span></span>
      </label>
      <div id="rest-box" class="stack" ${p.restDays ? '' : 'hidden'}>
        <h3 style="margin:6px 0 0">Ziele an Ruhetagen</h3>
        <div><label for="r-kcal">Kalorien (kcal)</label><input id="r-kcal" type="number" inputmode="numeric" value="${p.rest?.kcal ?? ''}"></div>
        <div class="grid2" style="grid-template-columns:1fr 1fr 1fr">
          <div><label for="r-p">Protein (g)</label><input id="r-p" type="number" inputmode="numeric" value="${p.rest?.protein ?? ''}"></div>
          <div><label for="r-c">Kohlenh. (g)</label><input id="r-c" type="number" inputmode="numeric" value="${p.rest?.carbs ?? ''}"></div>
          <div><label for="r-f">Fett (g)</label><input id="r-f" type="number" inputmode="numeric" value="${p.rest?.fat ?? ''}"></div>
        </div>
        <button class="btn small" id="rest-suggest">Vorschlag: −300 kcal aus Kohlenhydraten</button>
      </div>

      <div><label for="s-water">Wasserziel (Liter pro Tag)</label><input id="s-water" type="number" inputmode="decimal" step="0.25" value="${de(waterGoal() / 1000, 2).replace(',', '.')}"></div>
      <button class="btn primary block" id="save-goals">Speichern</button>
    </div>

    <div class="card stack">
      <h3>Daten & Backup</h3>
      <p class="small muted" style="margin:0">Alles wird nur auf diesem Gerät gespeichert.</p>
      <div class="kv small" style="grid-template-columns:auto 1fr">
        <span class="muted">Letztes Backup</span><b style="${needsBackupReminder() || !state.meta.lastBackup ? 'color:var(--carbs)' : ''}">${backupAgeText()}</b>
        <span class="muted">Speicherschutz</span><b>${state.meta.persisted === true ? 'aktiv ✓' : state.meta.persisted === false ? 'nicht gewährt' : 'unbekannt'}</b>
      </div>
      ${state.meta.persisted !== true ? '<p class="small muted" style="margin:0">Tipp: Als App zum Homescreen hinzufügen, dann löscht das iPhone die Daten nicht automatisch.</p>' : ''}
      <button class="btn block" id="export">Backup speichern</button>
      <button class="btn block" id="import">Backup wiederherstellen</button>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
      <button class="btn danger block" id="reset">Alle Daten löschen</button>
    </div>
    <p class="small muted" style="text-align:center">Lebensmitteldaten: Open Food Facts (ODbL)</p>`;

  let sex = p.sex;
  const read = () => ({
    sex,
    age: num($('#s-age').value),
    height: num($('#s-height').value),
    weight: num($('#s-weight').value),
    activity: num($('#s-act').value),
    goal: $('#s-goal').value,
    addWorkouts: $('#s-addw').checked,
  });
  const info = () => {
    const t = calcTargets(read());
    $('#calc-info').textContent = `Grundumsatz ${de(t.bmr)} kcal · Gesamtumsatz ${de(t.tdee)} kcal · Vorschlag ${de(t.kcal)} kcal`;
  };
  const check = () => {
    const sum = num($('#g-p').value) * 4 + num($('#g-c').value) * 4 + num($('#g-f').value) * 9;
    const diff = sum - num($('#g-kcal').value);
    $('#macro-check').textContent = `Makros ergeben ${de(r0(sum))} kcal${Math.abs(diff) > 50 ? ` (${diff > 0 ? '+' : ''}${de(r0(diff))} zum Kalorienziel)` : ' ✓'}`;
  };
  $$('[data-sex]').forEach((b) => (b.onclick = () => {
    sex = b.dataset.sex;
    $$('[data-sex]').forEach((x) => x.classList.toggle('on', x === b));
    info();
  }));
  ['#s-age', '#s-height', '#s-weight', '#s-act', '#s-goal'].forEach((s) => $(s).addEventListener('input', info));
  ['#g-kcal', '#g-p', '#g-c', '#g-f'].forEach((s) => $(s).addEventListener('input', check));
  info();
  check();

  $('#calc').onclick = () => {
    const t = calcTargets(read());
    $('#g-kcal').value = t.kcal;
    $('#g-p').value = t.protein;
    $('#g-c').value = t.carbs;
    $('#g-f').value = t.fat;
    check();
    toast('Ziele berechnet – jetzt speichern');
  };
  const fillRest = () => {
    const sug = restSuggestion({ kcal: num($('#g-kcal').value), protein: num($('#g-p').value), fat: num($('#g-f').value) });
    $('#r-kcal').value = sug.kcal;
    $('#r-p').value = sug.protein;
    $('#r-c').value = sug.carbs;
    $('#r-f').value = sug.fat;
  };
  $('#s-rest').onchange = (e) => {
    $('#rest-box').hidden = !e.target.checked;
    $('#goals-title').textContent = e.target.checked ? 'Ziele an Trainingstagen' : 'Tagesziele';
    if (e.target.checked && !$('#r-kcal').value) fillRest();
  };
  $('#rest-suggest').onclick = fillRest;

  $('#save-goals').onclick = () => {
    const restDays = $('#s-rest').checked;
    const water = num($('#s-water').value);
    Object.assign(state.profile, read(), {
      setup: true,
      kcal: r0(num($('#g-kcal').value)),
      protein: r0(num($('#g-p').value)),
      carbs: r0(num($('#g-c').value)),
      fat: r0(num($('#g-f').value)),
      restDays,
      waterGoal: water > 0 ? Math.round(water * 1000) : 0,
    });
    if (restDays) {
      if (!$('#r-kcal').value) fillRest();
      state.profile.rest = {
        kcal: r0(num($('#r-kcal').value)),
        protein: r0(num($('#r-p').value)),
        carbs: r0(num($('#r-c').value)),
        fat: r0(num($('#r-f').value)),
      };
    }
    save();
    toast('Profil gespeichert');
  };

  $('#export').onclick = async () => { if (await doBackup()) render(); };
  $('#import').onclick = () => $('#import-file').click();
  $('#import-file').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!confirm('Backup wiederherstellen? Die aktuellen Daten werden ersetzt.')) return;
    try {
      importData(await file.text());
      toast('Backup wiederhergestellt');
      render();
    } catch (err) {
      toast(err.message);
    }
  };
  $('#reset').onclick = () => {
    if (!confirm('Wirklich ALLE Daten löschen? Das kann nicht rückgängig gemacht werden.')) return;
    resetAll();
    toast('Alle Daten gelöscht');
    render();
  };
}

/* ---------- Start ---------- */

render();

// Beim Zurückkehren in die App nach Mitternacht auf "Heute" springen
let lastToday = dayKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return stopScanner();
  const now = dayKey();
  if (now !== lastToday) {
    if (ui.date === lastToday) ui.date = now;
    lastToday = now;
    render();
  }
  if (ui.tab === 'add' && ui.addTab === 'scan') render();
});

requestPersistence();

/* ---------- Updates: Hinweis bei neuer Version ---------- */

function showUpdateBanner(worker) {
  const bar = $('#update-bar');
  bar.hidden = false;
  $('#update-btn').onclick = () => {
    $('#update-btn').disabled = true;
    worker.postMessage('skipWaiting');
  };
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return; // erste Installation: nicht neu laden
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) showUpdateBanner(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner(nw);
      });
    });
    // Beim Zurückkehren in die App nach Updates suchen (Homescreen-Apps starten selten neu)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((e) => console.warn('SW', e));
}
