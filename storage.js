// Lokale Datenhaltung (localStorage) + Ziel-Rechner
// Der Speicherschlüssel bleibt gleich, damit bestehende Daten bei Updates erhalten bleiben.
const KEY = 'kalorien-tracker-v1';

export const ACTIVITY = [
  [1.2, 'Kaum aktiv (Bürojob, kein Sport)'],
  [1.375, 'Leicht aktiv (1–2× Training/Woche)'],
  [1.55, 'Aktiv (3–4× Training/Woche)'],
  [1.725, 'Sehr aktiv (5–6× Training/Woche)'],
  [1.9, 'Extrem aktiv (täglich + körperlicher Job)'],
];

export const GOALS = [
  ['bulk', 'Muskelaufbau (+300 kcal)', 300],
  ['maintain', 'Gewicht halten', 0],
  ['cut', 'Diät / Fett verlieren (−500 kcal)', -500],
];

export const KCAL_PER_KG = 7700; // Energiegehalt von 1 kg Körpergewicht (Näherung)

export function dayKey(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function shiftKey(key, days) {
  const d = parseKey(key);
  d.setDate(d.getDate() + days);
  return dayKey(d);
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** Mifflin-St Jeor Grundumsatz, Gesamtumsatz und Makro-Vorschlag */
export function calcTargets(p) {
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'f' ? -161 : 5);
  const tdee = bmr * p.activity;
  const offset = goalOffset(p.goal);
  const kcal = Math.round(tdee + offset);
  const protein = Math.round(p.weight * 2);
  const fat = Math.round(p.weight * 0.8);
  const carbs = carbsFor(kcal, protein, fat);
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), kcal, protein, fat, carbs };
}
export const goalOffset = (goal) => (GOALS.find((g) => g[0] === goal) || GOALS[1])[2];
export const carbsFor = (kcal, protein, fat) => Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));

/** Ruhetag-Vorschlag: 300 kcal weniger, die komplett aus den Kohlenhydraten kommen */
export function restSuggestion(p) {
  const kcal = Math.round(p.kcal - 300);
  return { kcal, protein: p.protein, fat: p.fat, carbs: carbsFor(kcal, p.protein, p.fat) };
}

function defaults() {
  const profile = {
    setup: false, sex: 'm', age: 25, height: 180, weight: 80, activity: 1.55, goal: 'bulk',
    addWorkouts: false, restDays: false, rest: null, waterGoal: 0,
  };
  const t = calcTargets(profile);
  Object.assign(profile, { kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat });
  return {
    version: 2,
    profile,
    foods: {},
    log: {},
    weights: [],
    exercises: {},
    meta: { lastBackup: 0, backupSnooze: 0, persisted: null },
  };
}

/** Gespeicherte Daten mit Standardwerten zusammenführen (neue Felder bekommen Defaults) */
function merge(data) {
  const d = defaults();
  return {
    ...d,
    ...data,
    profile: { ...d.profile, ...(data.profile || {}) },
    meta: { ...d.meta, ...(data.meta || {}) },
    exercises: data.exercises || {},
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return merge(JSON.parse(raw));
  } catch (e) {
    console.error('Daten konnten nicht geladen werden', e);
  }
  return defaults();
}

export const state = load();

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.error(e);
    alert('Speichern fehlgeschlagen – der Speicher ist evtl. voll. Bitte ein Backup herunterladen.');
  }
}

/** Den Browser bitten, die Daten nicht automatisch zu löschen */
export async function requestPersistence() {
  if (!navigator.storage?.persist) return null;
  try {
    const already = await navigator.storage.persisted();
    const ok = already || (await navigator.storage.persist());
    state.meta.persisted = ok;
    save();
    return ok;
  } catch {
    return null;
  }
}

export function getDay(key) {
  if (!state.log[key]) state.log[key] = { entries: [], workouts: [] };
  const d = state.log[key];
  d.workouts ||= [];
  d.entries ||= [];
  return d;
}

export function dayTotals(day) {
  return (day?.entries || []).reduce(
    (t, e) => ({ kcal: t.kcal + e.kcal, p: t.p + e.p, c: t.c + e.c, f: t.f + e.f }),
    { kcal: 0, p: 0, c: 0, f: 0 }
  );
}

export function isTrainingDay(day) {
  return !!day && ((day.workouts?.length || 0) + (day.lifts?.length || 0)) > 0;
}

/** Ziele für einen Tag: an Ruhetagen ggf. eigene Ziele */
export function goalsFor(key) {
  const p = state.profile;
  const training = isTrainingDay(state.log[key]);
  if (p.restDays && p.rest && !training) {
    return { ...p.rest, type: 'rest' };
  }
  return { kcal: p.kcal, protein: p.protein, carbs: p.carbs, fat: p.fat, type: p.restDays ? 'training' : 'normal' };
}

export function waterGoal() {
  const p = state.profile;
  return p.waterGoal || Math.round((p.weight * 35) / 250) * 250; // ~35 ml pro kg
}

/** Nährwerte für eine Menge (g/ml) eines Lebensmittels */
export function nutrition(food, grams) {
  const k = grams / 100;
  return { kcal: food.kcal * k, p: food.p * k, c: food.c * k, f: food.f * k };
}

/** Speichert ein Lebensmittel (dedupliziert über Barcode bzw. ID) und gibt es zurück */
export function upsertFood(food) {
  if (food.barcode) {
    const existing = Object.values(state.foods).find((f) => f.barcode === food.barcode);
    if (existing) food.id = existing.id;
  }
  if (food.ffId && !food.id) {
    // Fast-Food-Gericht nur einmal unter „Meine“ speichern
    const existing = Object.values(state.foods).find((f) => f.ffId === food.ffId);
    if (existing) food.id = existing.id;
  }
  delete food.portion;
  if (!food.id) food.id = uid();
  const prev = state.foods[food.id] || {};
  state.foods[food.id] = { fav: false, lastUsed: 0, ...prev, ...food };
  save();
  return state.foods[food.id];
}

export function setWeight(date, kg) {
  state.weights = state.weights.filter((w) => w.date !== date);
  state.weights.push({ date, kg });
  state.weights.sort((a, b) => a.date.localeCompare(b.date));
  const latest = state.weights[state.weights.length - 1];
  if (latest) state.profile.weight = latest.kg;
  save();
}

/**
 * Tatsächlicher Kalorienbedarf aus Essen + Gewichtsverlauf der letzten `windowDays` Tage (ohne heute):
 * Bedarf = Ø gegessen − Gewichtstrend (kg/Tag) × 7700 kcal
 */
export function estimateTDEE(windowDays = 28) {
  const today = dayKey();
  const keys = [];
  for (let i = windowDays; i >= 1; i--) keys.push(shiftKey(today, -i));
  const loggedKeys = keys.filter((k) => state.log[k]?.entries?.length);
  const ws = state.weights.filter((w) => w.date >= keys[0] && w.date <= today);
  const spanDays = ws.length >= 2 ? (parseKey(ws[ws.length - 1].date) - parseKey(ws[0].date)) / 864e5 : 0;
  const base = { windowDays, logged: loggedKeys.length, weighIns: ws.length, spanDays: Math.round(spanDays) };
  if (loggedKeys.length < 10 || ws.length < 6 || spanDays < 14) return { ready: false, ...base };

  // Lineare Regression: Gewicht über Zeit → robuster Trend trotz Wasserschwankungen
  const t0 = parseKey(ws[0].date);
  const xs = ws.map((w) => (parseKey(w.date) - t0) / 864e5);
  const ys = ws.map((w) => w.kg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);

  const avgIntake = loggedKeys.reduce((s, k) => s + dayTotals(state.log[k]).kcal, 0) / loggedKeys.length;
  const tdee = avgIntake - slope * KCAL_PER_KG;

  // Ø Tagesbudget (inkl. angerechneter Trainings-kcal) im selben Zeitraum
  const p = state.profile;
  const avgBudget = keys.reduce((s, k) => {
    const g = goalsFor(k);
    const burned = (state.log[k]?.workouts || []).reduce((a, w) => a + w.kcal, 0);
    return s + g.kcal + (p.addWorkouts ? burned : 0);
  }, 0) / keys.length;

  return { ready: true, ...base, tdee, avgIntake, slopeWeek: slope * 7, avgBudget };
}

/** Kalorienziele so verschieben, dass das Ø-Budget `target` entspricht (Protein/Fett bleiben, KH passen sich an) */
export function shiftGoals(delta) {
  const p = state.profile;
  p.kcal = Math.round(p.kcal + delta);
  p.carbs = carbsFor(p.kcal, p.protein, p.fat);
  if (p.rest) {
    p.rest.kcal = Math.round(p.rest.kcal + delta);
    p.rest.carbs = carbsFor(p.rest.kcal, p.rest.protein, p.rest.fat);
  }
  save();
}

export function exportData() {
  return JSON.stringify(state, null, 2);
}
export function markBackup() {
  state.meta.lastBackup = Date.now();
  save();
}

export function importData(json) {
  const data = JSON.parse(json);
  if (!data || typeof data !== 'object' || !data.profile || !data.log) {
    throw new Error('Keine gültige Backup-Datei');
  }
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, merge(data));
  save();
}

export function resetAll() {
  localStorage.removeItem(KEY);
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, defaults());
}
