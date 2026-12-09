// Статика без сборщика.
// При первом обращении файл читается, ссылки на css/js/шрифты переписываются на имена
// с хэшем содержимого (/css/base.3f9a1c2b7e.css). Такие URL кэшируются навсегда (immutable),
// HTML — коротко (no-cache + ETag). Сжатие brotli/gzip считается один раз и держится в памяти.
import { readFileSync, existsSync, statSync, watch } from 'node:fs';
import { createHash } from 'node:crypto';
import { brotliCompressSync, gzipSync, constants as zc } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { config } from './config.js';
import { UPLOADS_DIR } from './storage.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.svg', '.txt', '.xml', '.webmanifest']);
const HASHABLE = /^\/(css|js|fonts|img)\//;

const byUrl = new Map(); // url -> entry
const hashedOf = new Map(); // исходный url -> url с хэшем

if (!config.isProd) {
  // В разработке сбрасываем кэш при любом изменении в public/
  try {
    watch(PUBLIC, { recursive: true }, () => {
      byUrl.clear();
      hashedOf.clear();
    });
  } catch { /* recursive watch есть не везде */ }
}

function fileFor(url) {
  const decoded = decodeURIComponent(url);
  const file = path.join(PUBLIC, decoded);
  if (!file.startsWith(PUBLIC)) return null; // ../ за пределы public
  if (!existsSync(file) || !statSync(file).isFile()) return null;
  return file;
}

function makeEntry(url, body, immutable) {
  const ext = path.extname(url);
  return {
    body,
    type: TYPES[ext] || 'application/octet-stream',
    etag: `"${createHash('sha1').update(body).digest('base64url').slice(0, 16)}"`,
    immutable,
    compressible: COMPRESSIBLE.has(ext) && body.length > 1024,
    br: null,
    gz: null,
  };
}

/** Возвращает URL с хэшем для файла из /css, /js, /fonts, /img (рекурсивно переписывая зависимости) */
function hashedUrl(url, stack = new Set()) {
  if (hashedOf.has(url)) return hashedOf.get(url);
  const file = fileFor(url);
  if (!file || stack.has(url)) return url;
  stack.add(url);
  let body = readFileSync(file);
  const ext = path.extname(url);
  if (ext === '.css') body = Buffer.from(rewriteCss(body.toString('utf8'), stack));
  if (ext === '.js') body = Buffer.from(rewriteJs(body.toString('utf8'), url, stack));
  const hash = createHash('sha256').update(body).digest('hex').slice(0, 10);
  const hashed = url.replace(/(\.[a-z0-9]+)$/i, `.${hash}$1`);
  byUrl.set(hashed, makeEntry(url, body, true));
  hashedOf.set(url, hashed);
  stack.delete(url);
  return hashed;
}

function rewriteCss(css, stack) {
  return css.replace(/url\((['"]?)(\/[^)'"?#]+)\1\)/g, (m, q, u) => (HASHABLE.test(u) ? `url(${q}${hashedUrl(u, stack)}${q})` : m));
}

function rewriteJs(js, fromUrl, stack) {
  const dir = path.posix.dirname(fromUrl);
  const fix = (spec) => {
    if (!spec.startsWith('.') && !spec.startsWith('/')) return spec;
    const abs = spec.startsWith('/') ? spec : path.posix.join(dir, spec);
    if (!HASHABLE.test(abs)) return spec;
    return hashedUrl(abs, stack);
  };
  return js
    .replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+\.js)\2/g, (m, pre, q, spec) => `${pre}${q}${fix(spec)}${q}`);
}

function rewriteHtml(html) {
  // OpenGraph и canonical должны быть абсолютными — подставляем SITE_URL
  if (config.siteUrl) {
    html = html
      .replace(/(<meta property="og:image" content=")\//g, `$1${config.siteUrl}/`)
      .replace(/(<link rel="canonical" href=")\//g, `$1${config.siteUrl}/`);
  }
  return html.replace(/(href|src)="(\/(?:css|js|fonts|img)\/[^"?#]+)"/g, (m, attr, u) => `${attr}="${hashedUrl(u)}"`);
}

function getEntry(url) {
  if (byUrl.has(url)) return byUrl.get(url);
  // Хэшированный URL после перезапуска/сброса кэша: восстановим по исходному имени
  const m = /^(.*)\.[0-9a-f]{10}(\.[a-z0-9]+)$/i.exec(url);
  if (m && HASHABLE.test(url)) {
    const h = hashedUrl(m[1] + m[2]);
    return byUrl.get(h) && h === url ? byUrl.get(h) : null; // устаревший хэш -> 404, браузер перезапросит HTML
  }
  const file = fileFor(url);
  if (!file) return null;
  let body = readFileSync(file);
  const ext = path.extname(url);
  if (ext === '.html') body = Buffer.from(rewriteHtml(body.toString('utf8')));
  else if (ext === '.css') body = Buffer.from(rewriteCss(body.toString('utf8'), new Set()));
  else if (ext === '.js') body = Buffer.from(rewriteJs(body.toString('utf8'), url, new Set()));
  const entry = makeEntry(url, body, false);
  byUrl.set(url, entry);
  return entry;
}

export function sendEntry(req, res, entry, extraHeaders = {}) {
  const headers = {
    'Content-Type': entry.type,
    ETag: entry.etag,
    'Cache-Control': entry.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    Vary: 'Accept-Encoding',
    ...extraHeaders,
  };
  if (req.headers['if-none-match'] === entry.etag) {
    res.writeHead(304, headers);
    return res.end();
  }
  let body = entry.body;
  const accept = String(req.headers['accept-encoding'] || '');
  if (entry.compressible) {
    if (/\bbr\b/.test(accept)) {
      entry.br ??= brotliCompressSync(entry.body, { params: { [zc.BROTLI_PARAM_QUALITY]: 11 } });
      body = entry.br;
      headers['Content-Encoding'] = 'br';
    } else if (/\bgzip\b/.test(accept)) {
      entry.gz ??= gzipSync(entry.body, { level: 9 });
      body = entry.gz;
      headers['Content-Encoding'] = 'gzip';
    }
  }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

/** true — ответ отправлен; false — файла нет */
export function serveStatic(req, res, pathname, override) {
  let url = pathname;
  if (url.endsWith('/')) url += 'index.html';
  if (url === '/admin') url = '/admin/index.html';
  if (!path.extname(url)) url += '.html'; // /catalog -> /catalog.html

  // Локальные загрузки (только без STORAGE_API_KEY)
  if (url.startsWith('/uploads/')) {
    const file = path.join(UPLOADS_DIR, decodeURIComponent(url.slice('/uploads/'.length)));
    if (!file.startsWith(UPLOADS_DIR) || !existsSync(file)) return false;
    const entry = makeEntry(url, readFileSync(file), true);
    sendEntry(req, res, entry);
    return true;
  }
  if (override) {
    sendEntry(req, res, makeEntry(url, Buffer.from(override), false));
    return true;
  }
  const entry = getEntry(url);
  if (!entry) return false;
  sendEntry(req, res, entry);
  return true;
}

export function notFound(req, res) {
  const entry = getEntry('/404.html');
  if (entry) {
    res.statusCode = 404;
    const body = entry.body;
    res.writeHead(404, { 'Content-Type': entry.type, 'Cache-Control': 'no-cache', 'Content-Length': body.length });
    return res.end(body);
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Страница не найдена');
}
