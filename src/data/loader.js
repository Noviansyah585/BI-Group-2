const CORE_FILES = {
  meta: 'meta.json',
  cube: 'cube_listings.json',
  geo: 'neighbourhoods.geojson',
};

const TAB_FILES = {
  ringkasan: { monthly: 'monthly_reviews.json' },
  komersial: { priceOcc: 'price_occupancy_grid.json' },
  ekonomi: { availability: 'hist_availability.json' },
  lisensi: {
    license: 'license_summary.json',
    property: 'property_composition.json',
  },
};

const cache = new Map();

async function fetchJson(file) {
  if (cache.has(file)) return cache.get(file);
  const base = import.meta.env.BASE_URL || './';
  const url = `${base}data/${file}`;
  const req = fetch(url).then((res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status} saat memuat ${url}`);
    return res.json();
  });
  cache.set(file, req);
  try {
    return await req;
  } catch (err) {
    cache.delete(file);
    throw err;
  }
}

/** Muat berkas inti (meta, kubus, geojson) agar tampilan awal cepat. */
export async function loadInitial() {
  const entries = await Promise.all(
    Object.entries(CORE_FILES).map(async ([key, file]) => [key, await fetchJson(file)]),
  );
  return Object.fromEntries(entries);
}

/** Muat berkas khusus tab secara malas (lazy) dengan cache. */
export async function loadTabData(tab) {
  const files = TAB_FILES[tab] || {};
  const entries = await Promise.all(
    Object.entries(files).map(async ([key, file]) => [key, await fetchJson(file)]),
  );
  return Object.fromEntries(entries);
}

/** Cek apakah seluruh berkas untuk tab sudah selesai dimuat ke objek data. */
export function hasTabData(data, tab) {
  const files = TAB_FILES[tab] || {};
  return Object.keys(files).every((k) => data[k] != null);
}
