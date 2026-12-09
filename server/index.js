// Djuma Factory — один процесс Node.js 22: статика + API.
// RelaxDev: трафик только на 8080, слушаем 0.0.0.0 и PORT из окружения.
import http from 'node:http';
import { config, validateConfig } from './config.js';

validateConfig();

const { pool } = await import('./db.js');
const { migrate } = await import('../db/migrate.js');
const { createRouter, sendJson, HttpError } = await import('./http.js');
const { publicRoutes } = await import('./routes/public.js');
const { adminRoutes } = await import('./routes/admin.js');
const { serveStatic, notFound } = await import('./static.js');
const { getLastGoodCatalog } = await import('./catalog.js');

const route = createRouter([...publicRoutes, ...adminRoutes]);

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://mc.yandex.ru https://yastatic.net",
  "style-src 'self'",
  "img-src 'self' data: blob: https://cdn.relaxdev.ru https://files.relaxdev.ru https://mc.yandex.ru https://mc.yandex.com",
  "font-src 'self'",
  "connect-src 'self' https://mc.yandex.ru https://mc.yandex.com wss://mc.yandex.ru",
  'frame-src https://yandex.ru https://yandex.com',
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(), microphone=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  ...(config.isProd ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
};

const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  let pathname;
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch {
    res.writeHead(400).end();
    return;
  }
  try {
    const handled = route(req, res, pathname);
    if (handled) return await handled;

    if (pathname.startsWith('/api/')) throw new HttpError(404, 'Нет такого метода API');
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Метод не поддерживается');

    // Запасная копия каталога: последняя удачная выборка из БД, иначе файл из репозитория
    if (pathname === '/data/catalog.json' && getLastGoodCatalog()) {
      serveStatic(req, res, pathname, getLastGoodCatalog());
      return;
    }
    if (!serveStatic(req, res, pathname)) notFound(req, res);
  } catch (err) {
    if (res.headersSent) return res.end();
    if (err instanceof HttpError) {
      const headers = err.extra?.retryAfter ? { 'Retry-After': String(err.extra.retryAfter) } : {};
      return sendJson(res, err.status, { error: err.message, ...(err.extra || {}) }, headers);
    }
    console.error(`${req.method} ${pathname}:`, err);
    sendJson(res, 500, { error: 'Ошибка на сервере. Попробуйте ещё раз или позвоните нам.' });
  }
});

server.requestTimeout = 60_000;
server.headersTimeout = 20_000;

try {
  await migrate(pool);
} catch (err) {
  console.error('Не удалось применить миграции:', err.message);
  console.error('Проверьте DATABASE_URL и что база запущена.');
  process.exit(1);
}

server.listen(config.port, config.host, () => {
  console.log(`Djuma Factory: http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port} (${config.isProd ? 'production' : 'development'})`);
});

function shutdown(signal) {
  console.log(`${signal}: останавливаюсь`);
  server.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 8000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
