import { query } from '../db.js';
import { config } from '../config.js';
import { getCatalogBody, getPublicSettings, getSettings } from '../catalog.js';
import { sendJson, readJson, clientIp, rateLimit, HttpError, str, int } from '../http.js';
import { unitPrice, orderNumber } from '../../public/js/format.js';
import { buildOrderText } from '../../public/js/order-text.js';

const CHANNELS = ['whatsapp', 'telegram', 'max', 'phone'];

async function catalog(req, res) {
  const body = await getCatalogBody();
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=30',
  });
  res.end(body);
}

async function settings(req, res) {
  sendJson(res, 200, await getPublicSettings(), { 'Cache-Control': 'public, max-age=30' });
}

async function health(req, res) {
  try {
    await query('SELECT 1');
    sendJson(res, 200, { ok: true, db: 'ok' });
  } catch (err) {
    sendJson(res, 503, { ok: false, db: 'error' });
  }
}

/** Дата 'YYYY-MM-DD' по Москве для момента t */
const moscowDate = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(t);

async function lead(req, res) {
  const ip = clientIp(req);
  rateLimit(`lead:${ip}`, 6, 10 * 60_000);
  const body = await readJson(req, 64 * 1024);

  // Honeypot: живой человек это поле не видит и не заполняет
  if (str(body.website)) {
    return sendJson(res, 200, { ok: true, id: 0, number: '0000', message: '' });
  }

  const errors = {};
  const c = body.customer || {};
  const customer = {
    name: str(c.name, 80),
    phone: String(c.phone || '').replace(/\D/g, '').replace(/^8/, '7'),
    delivery: c.delivery === 'delivery' ? 'delivery' : 'pickup',
    address: str(c.address, 300),
    point: int(c.point, { max: 20 }) ?? 0,
    date: /^\d{4}-\d{2}-\d{2}$/.test(c.date || '') ? c.date : '',
    time: /^\d{2}:\d{2}$/.test(c.time || '') ? c.time : '',
    comment: str(c.comment, 1000),
  };
  if (customer.name.length < 2) errors.name = 'Напишите, как к вам обращаться';
  if (!/^7\d{10}$/.test(customer.phone)) errors.phone = 'Проверьте номер: нужно 10 цифр после +7';
  if (customer.delivery === 'delivery' && customer.address.length < 5) errors.address = 'Укажите адрес доставки';
  if (!customer.date) errors.date = 'Выберите дату';
  if (body.consent !== true) errors.consent = 'Нужно согласие на обработку данных — без него мы не сможем перезвонить';
  const channel = CHANNELS.includes(body.channel) ? body.channel : null;
  if (!channel) errors.channel = 'Выберите, куда отправить заказ';

  const raw = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
  if (raw.length === 0) errors.items = 'Корзина пуста';

  const settings = await getSettings();
  if (channel && channel !== 'phone' && !settings.channels?.[channel]) errors.channel = 'Этот способ сейчас недоступен, выберите другой';
  if (customer.delivery === 'delivery' && settings.delivery?.enabled === false) errors.address = 'Сейчас работаем только на самовывоз';

  // Цены и наличие — только из базы
  const ids = [...new Set(raw.map((r) => int(r.id, { min: 1 })).filter(Boolean))];
  const { rows: products } = ids.length
    ? await query(`SELECT p.id, p.slug, p.name, p.price, p.options, p.is_available, p.lead_time_hours
                     FROM products p JOIN categories c ON c.id = p.category_id
                    WHERE p.id = ANY($1) AND p.is_visible AND c.is_visible`, [ids])
    : { rows: [] };
  const byId = new Map(products.map((p) => [p.id, p]));

  const items = [];
  const unavailable = [];
  let maxLead = 0;
  for (const r of raw) {
    const p = byId.get(Number(r.id));
    const qty = int(r.qty, { min: 1, max: 99 });
    if (!p || !p.is_available) {
      unavailable.push(Number(r.id));
      continue;
    }
    if (!qty) continue;
    const chosen = typeof r.options === 'object' && r.options ? r.options : {};
    const options = [];
    const clean = {};
    for (const opt of p.options || []) {
      let value = '';
      if (opt.type === 'select') {
        const choice = (opt.choices || []).find((ch) => ch.label === chosen[opt.key]);
        value = choice ? choice.label : (opt.required ? opt.choices?.[0]?.label || '' : '');
      } else {
        value = str(chosen[opt.key], opt.max || 60).replace(/[\r\n]+/g, ' ');
      }
      if (value) {
        clean[opt.key] = value;
        options.push({ label: opt.label, value, type: opt.type });
      }
    }
    const price = unitPrice(p, clean);
    items.push({ id: p.id, slug: p.slug, name: p.name, qty, unit_price: price, options });
    maxLead = Math.max(maxLead, p.lead_time_hours);
  }
  if (unavailable.length) {
    throw new HttpError(409, 'Некоторых позиций сегодня нет — мы убрали их из корзины', { unavailable });
  }
  const total = items.reduce((s, it) => s + it.unit_price * it.qty, 0);
  if (settings.min_order && total < settings.min_order) errors.items = 'Сумма меньше минимального заказа';

  if (customer.date) {
    const today = moscowDate(new Date());
    const earliest = moscowDate(new Date(Date.now() + maxLead * 3600_000));
    if (customer.date < today) errors.date = 'Эта дата уже прошла';
    else if (customer.date < earliest) errors.date = `Часть заказа готовим за ${maxLead} ч — выберите дату не раньше ${earliest.split('-').reverse().join('.')}`;
  }

  if (Object.keys(errors).length) throw new HttpError(422, 'Проверьте форму', { errors });

  const point = settings.points?.[customer.point] || settings.points?.[0];
  const pickupLabel = point ? `${point.name}, ${point.address}` : 'чайхана';

  const { rows } = await query(
    `INSERT INTO leads (items, total, customer, channel, ip) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [JSON.stringify(items), total, JSON.stringify(customer), channel, ip],
  );
  const id = rows[0].id;
  const message = buildOrderText({ id, items, total, customer, pickupLabel });
  await query('UPDATE leads SET message = $1 WHERE id = $2', [message, id]);

  sendJson(res, 201, { ok: true, id, number: orderNumber(id), items, total, customer, pickupLabel });
}

async function sitemap(req, res) {
  const base = config.siteUrl || `https://${req.headers.host}`;
  const { rows: cats } = await query('SELECT slug FROM categories WHERE is_visible ORDER BY sort');
  const { rows: prods } = await query(
    `SELECT p.slug, p.updated_at FROM products p JOIN categories c ON c.id = p.category_id
      WHERE p.is_visible AND c.is_visible ORDER BY p.id`);
  const urls = [
    `${base}/`, `${base}/catalog.html`,
    ...cats.map((c) => `${base}/catalog.html?cat=${c.slug}`),
    ...prods.map((p) => `${base}/product.html?id=${p.slug}`),
    `${base}/privacy.html`,
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    urls.map((u) => `  <url><loc>${u.replace(/&/g, '&amp;')}</loc></url>`).join('\n')}\n</urlset>\n`;
  res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
  res.end(xml);
}

function robots(req, res) {
  const base = config.siteUrl || `https://${req.headers.host}`;
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
  res.end(`User-agent: *\nDisallow: /admin/\nDisallow: /api/\nDisallow: /cart.html\n\nSitemap: ${base}/sitemap.xml\n`);
}

export const publicRoutes = [
  ['GET', /^\/api\/catalog$/, catalog],
  ['GET', /^\/api\/settings$/, settings],
  ['GET', /^\/api\/health$/, health],
  ['POST', /^\/api\/lead$/, lead],
  ['GET', /^\/sitemap\.xml$/, sitemap],
  ['GET', /^\/robots\.txt$/, robots],
];
