import { FALLBACK_SETTINGS } from './config.js';

let catalogPromise;
let settingsPromise;

async function getJson(url, opts) {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, ...opts });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res.json();
}

/** Каталог из API; при ошибке — запасная копия /data/catalog.json */
export function getCatalog({ fresh = false } = {}) {
  if (!catalogPromise || fresh) {
    catalogPromise = getJson(fresh ? `/api/catalog?t=${Date.now()}` : '/api/catalog')
      .catch(() => getJson('/data/catalog.json').then((d) => ({ ...d, fallback: true })))
      .then(indexCatalog);
  }
  return catalogPromise;
}

function indexCatalog(data) {
  const cats = new Map(data.categories.map((c) => [c.id, c]));
  return {
    ...data,
    catById: cats,
    bySlug: new Map(data.products.map((p) => [p.slug, p])),
    byId: new Map(data.products.map((p) => [p.id, p])),
    categoryOf: (p) => cats.get(p.category_id),
  };
}

export function getSettings() {
  settingsPromise ??= getJson('/api/settings').catch(() => FALLBACK_SETTINGS).then((s) => ({ ...FALLBACK_SETTINGS, ...s }));
  return settingsPromise;
}

export async function postLead(payload) {
  const res = await fetch('/api/lead', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Ошибка сети'), { status: res.status, data });
  return data;
}
