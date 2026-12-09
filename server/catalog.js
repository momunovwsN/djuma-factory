// Каталог и публичные настройки с кэшем в памяти на 60 секунд.
// Админка вызывает invalidate() после любого изменения.
import { query } from './db.js';
import { config } from './config.js';

const TTL = 60_000;
let catalogCache = null;
let settingsCache = null;
let lastGoodCatalog = null; // отдаём как /data/catalog.json, пока процесс жив

export function invalidate() {
  catalogCache = null;
  settingsCache = null;
}

export async function getCatalog() {
  if (catalogCache && catalogCache.until > Date.now()) return catalogCache.data;
  const [cats, prods] = await Promise.all([
    query(`SELECT id, slug, section, name, description FROM categories WHERE is_visible ORDER BY section, sort, id`),
    query(`SELECT p.id, p.slug, p.category_id, p.name, p.description, p.composition, p.weight, p.price,
                  p.images, p.options, p.is_available, p.is_hit, p.lead_time_hours
             FROM products p JOIN categories c ON c.id = p.category_id
            WHERE p.is_visible AND c.is_visible
            ORDER BY c.section, c.sort, p.sort, p.id`),
  ]);
  const data = { categories: cats.rows, products: prods.rows, generated_at: new Date().toISOString() };
  catalogCache = { data, body: JSON.stringify(data), until: Date.now() + TTL };
  lastGoodCatalog = catalogCache.body;
  return data;
}

export async function getCatalogBody() {
  await getCatalog();
  return catalogCache.body;
}

export const getLastGoodCatalog = () => lastGoodCatalog;

export const SETTINGS_DEFAULTS = {
  phone: '+7 977 351-81-15',
  whatsapp: '79773518115',
  telegram: '',
  max_url: '',
  channels: { whatsapp: true, telegram: false, max: false },
  primary_channel: 'whatsapp',
  instagram: 'djuma_factory',
  points: [],
  hours: '',
  min_order: 0,
  delivery: { enabled: true, note: '' },
  pickup_note: '',
};

export async function getSettings() {
  if (settingsCache && settingsCache.until > Date.now()) return settingsCache.data;
  const { rows } = await query('SELECT data FROM settings WHERE id = 1');
  const data = { ...SETTINGS_DEFAULTS, ...(rows[0]?.data || {}) };
  settingsCache = { data, until: Date.now() + TTL };
  return data;
}

export async function getPublicSettings() {
  const s = await getSettings();
  return { ...s, ym_id: config.ymId || '' };
}
