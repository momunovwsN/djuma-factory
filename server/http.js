// Мелкие помощники для node:http: ответы, тело запроса, IP, rate-limit, ошибки.
import { config } from './config.js';

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function sendJson(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

export async function readBody(req, limit = 256 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'Слишком большой запрос');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function readJson(req, limit) {
  const type = req.headers['content-type'] || '';
  if (!type.startsWith('application/json')) throw new HttpError(415, 'Ожидается JSON');
  const buf = await readBody(req, limit);
  try {
    return buf.length ? JSON.parse(buf.toString('utf8')) : {};
  } catch {
    throw new HttpError(400, 'Неверный JSON');
  }
}

export function clientIp(req) {
  if (config.trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    if (xff) return String(xff).split(',')[0].trim();
    if (req.headers['x-real-ip']) return String(req.headers['x-real-ip']);
  }
  return req.socket.remoteAddress?.replace(/^::ffff:/, '') || '0.0.0.0';
}

// Простой rate-limit в памяти (один процесс). key -> {count, reset}
const buckets = new Map();
export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset < now) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  b.count++;
  if (b.count > max) {
    const retry = Math.ceil((b.reset - now) / 1000);
    throw new HttpError(429, 'Слишком много попыток. Попробуйте через несколько минут.', { retryAfter: retry });
  }
}
export function resetRateLimit(key) {
  buckets.delete(key);
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
}, 60_000).unref();

// Маленький роутер: [method, /regex/, handler]
export function createRouter(routes) {
  return (req, res, pathname) => {
    for (const [method, re, handler] of routes) {
      if (req.method !== method) continue;
      const m = re.exec(pathname);
      if (m) return Promise.resolve(handler(req, res, m.groups || {}));
    }
    return null;
  };
}

export const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const int = (v, { min = 0, max = 2_000_000_000 } = {}) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
};
