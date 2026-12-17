// Open Food Facts – freie Lebensmitteldatenbank (https://openfoodfacts.org)
const BASE = 'https://world.openfoodfacts.org';
const FIELDS = 'code,product_name,product_name_de,brands,nutriments,serving_quantity,quantity';

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function toFood(p) {
  const n = p.nutriments || {};
  let kcal = n['energy-kcal_100g'];
  if (kcal == null && n.energy_100g != null) kcal = n.energy_100g / 4.184; // kJ → kcal
  const name = (p.product_name_de || p.product_name || '').trim();
  if (!name || kcal == null) return null;
  const serving = Number(p.serving_quantity);
  return {
    name,
    brand: (p.brands || '').split(',')[0].trim(),
    barcode: p.code || '',
    kcal: Math.round(kcal),
    p: round1(n.proteins_100g),
    c: round1(n.carbohydrates_100g),
    f: round1(n.fat_100g),
    serving: serving > 0 ? Math.round(serving) : null,
    source: 'off',
  };
}

async function getJson(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

// Neuer Suchdienst liefert Marken als Tags (z. B. "xx:k-classic") – lesbar machen
function cleanBrand(b) {
  const first = Array.isArray(b) ? b[0] : b;
  if (!first) return '';
  const s = String(first).replace(/^[a-z]{2}:/, '').replace(/-/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export async function searchFoods(query) {
  const q = encodeURIComponent(query);
  try {
    // Schneller Suchdienst (search-a-licious)
    const data = await getJson(`https://search.openfoodfacts.org/search?q=${q}&page_size=30&langs=de&fields=${FIELDS}`);
    return (data.hits || []).map((p) => toFood({ ...p, brands: cleanBrand(p.brands) })).filter(Boolean);
  } catch (err) {
    // Ausweichlösung: klassische Suche
    const data = await getJson(
      `${BASE}/cgi/search.pl?search_simple=1&action=process&json=1&page_size=25&lc=de&search_terms=${q}&fields=${FIELDS}`
    );
    return (data.products || []).map(toFood).filter(Boolean);
  }
}

export async function lookupBarcode(code) {
  const data = await getJson(`${BASE}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`);
  if (data.status !== 1 || !data.product) return null;
  return toFood({ ...data.product, code });
}
