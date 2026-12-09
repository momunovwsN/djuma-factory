import { query, tx } from '../db.js';
import { checkPassword, issueCookie, clearCookie, requireAdmin, isAuthed } from '../auth.js';
import { invalidate, getSettings, SETTINGS_DEFAULTS } from '../catalog.js';
import { storage } from '../storage.js';
import { sendJson, readJson, readBody, clientIp, rateLimit, resetRateLimit, HttpError, str, int } from '../http.js';

// ---------- общие проверки ----------

const TRANSLIT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', ң: 'n', ө: 'o', ү: 'u' };
export function slugify(s) {
  return String(s).toLowerCase().split('').map((ch) => TRANSLIT[ch] ?? ch).join('')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';
}

const IMAGE_URL = /^(https:\/\/(cdn|files)\.relaxdev\.ru\/|\/uploads\/|\/img\/)[\w\-./%]+$/;

function cleanImages(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 10).filter((im) => im && IMAGE_URL.test(im.url)).map((im) => ({
    url: im.url,
    path: str(im.path, 300),
    url_sm: IMAGE_URL.test(im.url_sm || '') ? im.url_sm : '',
    path_sm: str(im.path_sm, 300),
    w: int(im.w, { max: 10000 }) || 0,
    h: int(im.h, { max: 10000 }) || 0,
  }));
}

function cleanOptions(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.slice(0, 8).map((o) => {
    const label = str(o.label, 60);
    let key = str(o.key, 30).toLowerCase().replace(/[^a-z0-9_]/g, '') || slugify(label).replace(/-/g, '_');
    while (seen.has(key)) key += '_';
    seen.add(key);
    const type = o.type === 'text' ? 'text' : 'select';
    const opt = { key, label, type, required: Boolean(o.required) };
    if (type === 'text') opt.max = int(o.max, { min: 1, max: 200 }) || 40;
    else opt.choices = (Array.isArray(o.choices) ? o.choices : []).slice(0, 20)
      .map((c) => ({ label: str(c.label, 60), delta: int(c.delta, { min: -10_000_000, max: 100_000_000 }) ?? 0 }))
      .filter((c) => c.label);
    return opt;
  }).filter((o) => o.label && (o.type === 'text' || o.choices.length));
}

function cleanProduct(b) {
  const errors = {};
  const p = {
    name: str(b.name, 120),
    slug: str(b.slug, 60),
    category_id: int(b.category_id, { min: 1 }),
    description: str(b.description, 2000),
    composition: str(b.composition, 1000),
    weight: str(b.weight, 40),
    price: int(b.price, { max: 100_000_000 }),
    images: cleanImages(b.images),
    options: cleanOptions(b.options),
    is_available: b.is_available !== false,
    is_visible: b.is_visible !== false,
    is_hit: Boolean(b.is_hit),
    lead_time_hours: int(b.lead_time_hours, { max: 24 * 60 }) ?? 0,
  };
  if (!p.name) errors.name = 'Название обязательно';
  p.slug = p.slug ? slugify(p.slug) : slugify(p.name);
  if (!p.category_id) errors.category_id = 'Выберите категорию';
  if (p.price === null) errors.price = 'Цена — целое число копеек от 0';
  if (Object.keys(errors).length) throw new HttpError(422, 'Проверьте поля', { errors });
  return p;
}

function cleanCategory(b) {
  const c = {
    name: str(b.name, 80),
    slug: str(b.slug, 60),
    section: b.section === 'kitchen' ? 'kitchen' : 'confectionery',
    description: str(b.description, 300),
    is_visible: b.is_visible !== false,
  };
  if (!c.name) throw new HttpError(422, 'Проверьте поля', { errors: { name: 'Название обязательно' } });
  c.slug = c.slug ? slugify(c.slug) : slugify(c.name);
  return c;
}

function uniqueViolation(err, what) {
  if (err.code === '23505') throw new HttpError(409, `${what} с таким адресом (slug) уже есть — измените его`);
  if (err.code === '23503') throw new HttpError(409, 'Категория не найдена');
  throw err;
}

// ---------- вход ----------

async function login(req, res) {
  const ip = clientIp(req);
  rateLimit(`login:${ip}`, 5, 15 * 60_000);
  const { password } = await readJson(req, 4096);
  if (!(await checkPassword(password))) throw new HttpError(401, 'Неверный пароль');
  resetRateLimit(`login:${ip}`);
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': issueCookie() });
}

function logout(req, res) {
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookie() });
}

function me(req, res) {
  sendJson(res, 200, { authed: isAuthed(req) });
}

// ---------- заявки ----------

const leadRow = `id, items, total, customer, channel, status, message, created_at`;

async function listLeads(req, res) {
  const u = new URL(req.url, 'http://x');
  const status = u.searchParams.get('status');
  const after = int(u.searchParams.get('after')) || 0;
  const params = [after];
  let where = 'id > $1';
  if (status === 'new' || status === 'done') {
    params.push(status);
    where += ` AND status = $${params.length}`;
  }
  const { rows } = await query(`SELECT ${leadRow} FROM leads WHERE ${where} ORDER BY id DESC LIMIT 200`, params);
  const { rows: cnt } = await query(`SELECT count(*)::int AS n, coalesce(max(id),0) AS max_id FROM leads WHERE status = 'new'`);
  sendJson(res, 200, { leads: rows, new_count: cnt[0].n, max_new_id: cnt[0].max_id });
}

async function updateLead(req, res, { id }) {
  const b = await readJson(req);
  const status = b.status === 'done' ? 'done' : 'new';
  const { rows } = await query(`UPDATE leads SET status = $1, updated_at = now() WHERE id = $2 RETURNING ${leadRow}`, [status, Number(id)]);
  if (!rows[0]) throw new HttpError(404, 'Заявка не найдена');
  sendJson(res, 200, rows[0]);
}

// ---------- товары ----------

async function listProducts(req, res) {
  const { rows } = await query(`SELECT p.*, c.name AS category_name, c.section FROM products p
    JOIN categories c ON c.id = p.category_id ORDER BY c.section, c.sort, p.sort, p.id`);
  sendJson(res, 200, { products: rows });
}

const productCols = ['name', 'slug', 'category_id', 'description', 'composition', 'weight', 'price', 'images', 'options', 'is_available', 'is_visible', 'is_hit', 'lead_time_hours'];
const productVals = (p) => productCols.map((k) => (k === 'images' || k === 'options' ? JSON.stringify(p[k]) : p[k]));

async function createProduct(req, res) {
  const p = cleanProduct(await readJson(req));
  try {
    const { rows } = await query(
      `INSERT INTO products (${productCols.join(', ')}, sort)
       VALUES (${productCols.map((_, i) => `$${i + 1}`).join(', ')},
               (SELECT coalesce(max(sort), 0) + 10 FROM products WHERE category_id = $3))
       RETURNING *`, productVals(p));
    invalidate();
    sendJson(res, 201, rows[0]);
  } catch (err) {
    uniqueViolation(err, 'Товар');
  }
}

/** Удаляем из хранилища фото, которые убрали из товара */
async function dropImages(oldImages, newImages = []) {
  const keep = new Set(newImages.flatMap((im) => [im.path, im.path_sm]));
  for (const im of oldImages || []) {
    for (const p of [im.path, im.path_sm]) if (p && !keep.has(p)) await storage.remove(p);
  }
}

async function updateProduct(req, res, { id }) {
  const body = await readJson(req);
  // Быстрые переключатели (стоп-лист, хит, видимость) — частичное обновление
  if (body.patch === true) {
    const sets = [];
    const vals = [];
    for (const k of ['is_available', 'is_visible', 'is_hit']) {
      if (typeof body[k] === 'boolean') {
        vals.push(body[k]);
        sets.push(`${k} = $${vals.length}`);
      }
    }
    if (!sets.length) throw new HttpError(400, 'Нечего менять');
    vals.push(Number(id));
    const { rows } = await query(`UPDATE products SET ${sets.join(', ')}, updated_at = now() WHERE id = $${vals.length} RETURNING *`, vals);
    if (!rows[0]) throw new HttpError(404, 'Товар не найден');
    invalidate();
    return sendJson(res, 200, rows[0]);
  }
  const p = cleanProduct(body);
  const { rows: old } = await query('SELECT images FROM products WHERE id = $1', [Number(id)]);
  if (!old[0]) throw new HttpError(404, 'Товар не найден');
  try {
    const { rows } = await query(
      `UPDATE products SET ${productCols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_at = now()
        WHERE id = $${productCols.length + 1} RETURNING *`, [...productVals(p), Number(id)]);
    invalidate();
    dropImages(old[0].images, p.images);
    sendJson(res, 200, rows[0]);
  } catch (err) {
    uniqueViolation(err, 'Товар');
  }
}

async function duplicateProduct(req, res, { id }) {
  const { rows: src } = await query('SELECT * FROM products WHERE id = $1', [Number(id)]);
  if (!src[0]) throw new HttpError(404, 'Товар не найден');
  const s = src[0];
  let slug = `${s.slug}-kopiya`.slice(0, 55);
  for (let i = 2; (await query('SELECT 1 FROM products WHERE slug = $1', [slug])).rowCount; i++) slug = `${s.slug.slice(0, 50)}-kopiya-${i}`;
  // Фото не копируем: иначе удаление копии удалит файлы оригинала
  const { rows } = await query(
    `INSERT INTO products (name, slug, category_id, description, composition, weight, price, images, options,
                           is_available, is_visible, is_hit, lead_time_hours, sort)
     VALUES ($1, $2, $3, $4, $5, $6, $7, '[]', $8, $9, false, false, $10, $11) RETURNING *`,
    [`${s.name} (копия)`, slug, s.category_id, s.description, s.composition, s.weight, s.price,
      JSON.stringify(s.options), s.is_available, s.lead_time_hours, s.sort + 1]);
  invalidate();
  sendJson(res, 201, rows[0]);
}

async function deleteProduct(req, res, { id }) {
  const { rows } = await query('DELETE FROM products WHERE id = $1 RETURNING images', [Number(id)]);
  if (!rows[0]) throw new HttpError(404, 'Товар не найден');
  invalidate();
  dropImages(rows[0].images);
  sendJson(res, 200, { ok: true });
}

async function reorder(table, req, res) {
  const { ids } = await readJson(req);
  if (!Array.isArray(ids) || ids.length > 1000 || !ids.every((x) => Number.isInteger(x))) throw new HttpError(400, 'Нужен список id');
  await tx(async (c) => {
    for (let i = 0; i < ids.length; i++) await c.query(`UPDATE ${table} SET sort = $1 WHERE id = $2`, [(i + 1) * 10, ids[i]]);
  });
  invalidate();
  sendJson(res, 200, { ok: true });
}

// ---------- категории ----------

async function listCategories(req, res) {
  const { rows } = await query(`SELECT c.*, (SELECT count(*)::int FROM products p WHERE p.category_id = c.id) AS products_count
    FROM categories c ORDER BY section, sort, id`);
  sendJson(res, 200, { categories: rows });
}

async function createCategory(req, res) {
  const c = cleanCategory(await readJson(req));
  try {
    const { rows } = await query(
      `INSERT INTO categories (name, slug, section, description, is_visible, sort)
       VALUES ($1, $2, $3, $4, $5, (SELECT coalesce(max(sort), 0) + 10 FROM categories)) RETURNING *`,
      [c.name, c.slug, c.section, c.description, c.is_visible]);
    invalidate();
    sendJson(res, 201, rows[0]);
  } catch (err) {
    uniqueViolation(err, 'Категория');
  }
}

async function updateCategory(req, res, { id }) {
  const c = cleanCategory(await readJson(req));
  try {
    const { rows } = await query(
      `UPDATE categories SET name = $1, slug = $2, section = $3, description = $4, is_visible = $5, updated_at = now()
        WHERE id = $6 RETURNING *`, [c.name, c.slug, c.section, c.description, c.is_visible, Number(id)]);
    if (!rows[0]) throw new HttpError(404, 'Категория не найдена');
    invalidate();
    sendJson(res, 200, rows[0]);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    uniqueViolation(err, 'Категория');
  }
}

async function deleteCategory(req, res, { id }) {
  const { rows: n } = await query('SELECT count(*)::int AS n FROM products WHERE category_id = $1', [Number(id)]);
  if (n[0].n > 0) throw new HttpError(409, `В категории ${n[0].n} товаров — перенесите или удалите их сначала`);
  const { rowCount } = await query('DELETE FROM categories WHERE id = $1', [Number(id)]);
  if (!rowCount) throw new HttpError(404, 'Категория не найдена');
  invalidate();
  sendJson(res, 200, { ok: true });
}

// ---------- настройки ----------

async function readSettings(req, res) {
  sendJson(res, 200, await getSettings());
}

async function writeSettings(req, res) {
  const b = await readJson(req);
  const errors = {};
  const digits = (v) => String(v || '').replace(/\D/g, '');
  const s = {
    phone: str(b.phone, 30),
    whatsapp: digits(b.whatsapp).slice(0, 15),
    telegram: str(b.telegram, 40).replace(/^@|^https?:\/\/t\.me\//, ''),
    max_url: str(b.max_url, 300),
    channels: {
      whatsapp: Boolean(b.channels?.whatsapp),
      telegram: Boolean(b.channels?.telegram),
      max: Boolean(b.channels?.max),
    },
    primary_channel: ['whatsapp', 'telegram', 'max', 'phone'].includes(b.primary_channel) ? b.primary_channel : 'whatsapp',
    instagram: str(b.instagram, 40).replace(/^@/, ''),
    points: (Array.isArray(b.points) ? b.points : []).slice(0, 10).map((p) => ({
      name: str(p.name, 80), address: str(p.address, 200), hours: str(p.hours, 120),
      lat: Number(p.lat) || null, lon: Number(p.lon) || null,
    })).filter((p) => p.name || p.address),
    hours: str(b.hours, 120),
    min_order: int(b.min_order, { max: 100_000_000 }) ?? 0,
    delivery: { enabled: Boolean(b.delivery?.enabled), note: str(b.delivery?.note, 300) },
    pickup_note: str(b.pickup_note, 300),
  };
  if (s.telegram && !/^[A-Za-z0-9_]{4,32}$/.test(s.telegram)) errors.telegram = 'Username — латиница, цифры и _, от 4 символов';
  if (s.channels.telegram && !s.telegram) errors.telegram = 'Чтобы включить Telegram, впишите username';
  if (s.max_url && !/^https:\/\/(web\.)?max\.ru\//.test(s.max_url)) errors.max_url = 'Ссылка MAX должна начинаться с https://max.ru/';
  if (s.channels.max && !s.max_url) errors.max_url = 'Чтобы включить MAX, вставьте ссылку на чат';
  if (s.channels.whatsapp && !/^\d{11,15}$/.test(s.whatsapp)) errors.whatsapp = 'Номер WhatsApp — только цифры, с кодом страны: 79773518115';
  if (s.primary_channel !== 'phone' && !s.channels[s.primary_channel]) errors.primary_channel = 'Основной канал должен быть включён';
  if (Object.keys(errors).length) throw new HttpError(422, 'Проверьте поля', { errors });
  const data = { ...SETTINGS_DEFAULTS, ...s };
  await query('UPDATE settings SET data = $1, updated_at = now() WHERE id = 1', [JSON.stringify(data)]);
  invalidate();
  sendJson(res, 200, data);
}

// ---------- фото ----------

async function upload(req, res) {
  const mime = String(req.headers['content-type'] || '').split(';')[0];
  if (!storage.isAllowedType(mime)) throw new HttpError(415, 'Подходят фото JPEG, PNG, WebP или AVIF');
  const buf = await readBody(req, 10 * 1024 * 1024);
  if (buf.length < 100) throw new HttpError(400, 'Пустой файл');
  const result = await storage.upload(buf, mime, 'products');
  sendJson(res, 201, result);
}

// ---------- маршруты ----------

const guarded = (fn) => async (req, res, params) => {
  requireAdmin(req);
  return fn(req, res, params);
};

export const adminRoutes = [
  ['POST', /^\/api\/admin\/login$/, login],
  ['POST', /^\/api\/admin\/logout$/, logout],
  ['GET', /^\/api\/admin\/me$/, me],
  ['GET', /^\/api\/admin\/leads$/, guarded(listLeads)],
  ['PUT', /^\/api\/admin\/leads\/(?<id>\d+)$/, guarded(updateLead)],
  ['GET', /^\/api\/admin\/products$/, guarded(listProducts)],
  ['POST', /^\/api\/admin\/products$/, guarded(createProduct)],
  ['PUT', /^\/api\/admin\/products\/order$/, guarded((q, s) => reorder('products', q, s))],
  ['PUT', /^\/api\/admin\/products\/(?<id>\d+)$/, guarded(updateProduct)],
  ['POST', /^\/api\/admin\/products\/(?<id>\d+)\/duplicate$/, guarded(duplicateProduct)],
  ['DELETE', /^\/api\/admin\/products\/(?<id>\d+)$/, guarded(deleteProduct)],
  ['GET', /^\/api\/admin\/categories$/, guarded(listCategories)],
  ['POST', /^\/api\/admin\/categories$/, guarded(createCategory)],
  ['PUT', /^\/api\/admin\/categories\/order$/, guarded((q, s) => reorder('categories', q, s))],
  ['PUT', /^\/api\/admin\/categories\/(?<id>\d+)$/, guarded(updateCategory)],
  ['DELETE', /^\/api\/admin\/categories\/(?<id>\d+)$/, guarded(deleteCategory)],
  ['GET', /^\/api\/admin\/settings$/, guarded(readSettings)],
  ['PUT', /^\/api\/admin\/settings$/, guarded(writeSettings)],
  ['POST', /^\/api\/admin\/upload$/, guarded(upload)],
];
