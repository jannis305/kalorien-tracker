// Lokale Datenhaltung (localStorage) + Ziel-Rechner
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

export function dayKey(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** Mifflin-St Jeor Grundumsatz, Gesamtumsatz und Makro-Vorschlag */
export function calcTargets(p) {
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'f' ? -161 : 5);
  const tdee = bmr * p.activity;
  const offset = (GOALS.find((g) => g[0] === p.goal) || GOALS[1])[2];
  const kcal = Math.round(tdee + offset);
  const protein = Math.round(p.weight * 2);
  const fat = Math.round(p.weight * 0.8);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), kcal, protein, fat, carbs };
}

function defaults() {
  const profile = { setup: false, sex: 'm', age: 25, height: 180, weight: 80, activity: 1.55, goal: 'bulk', addWorkouts: false };
  const t = calcTargets(profile);
  Object.assign(profile, { kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat });
  return { version: 1, profile, foods: {}, log: {}, weights: [] };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaults(), ...JSON.parse(raw) };
  } catch (e) {
    console.error('Daten konnten nicht geladen werden', e);
  }
  return defaults();
}

export const state = load();

export function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function getDay(key) {
  if (!state.log[key]) state.log[key] = { entries: [], workouts: [] };
  return state.log[key];
}

export function dayTotals(day) {
  return day.entries.reduce(
    (t, e) => ({ kcal: t.kcal + e.kcal, p: t.p + e.p, c: t.c + e.c, f: t.f + e.f }),
    { kcal: 0, p: 0, c: 0, f: 0 }
  );
}

/** Nährwerte für eine Menge (g/ml) eines Lebensmittels */
export function nutrition(food, grams) {
  const k = grams / 100;
  return {
    kcal: food.kcal * k,
    p: food.p * k,
    c: food.c * k,
    f: food.f * k,
  };
}

/** Speichert ein Lebensmittel (dedupliziert über Barcode bzw. ID) und gibt es zurück */
export function upsertFood(food) {
  if (food.barcode) {
    const existing = Object.values(state.foods).find((f) => f.barcode === food.barcode);
    if (existing) food.id = existing.id;
  }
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

export function exportData() {
  return JSON.stringify(state, null, 2);
}

export function importData(json) {
  const data = JSON.parse(json);
  if (!data || typeof data !== 'object' || !data.profile || !data.log) {
    throw new Error('Keine gültige Backup-Datei');
  }
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, defaults(), data);
  save();
}

export function resetAll() {
  localStorage.removeItem(KEY);
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, defaults());
}
