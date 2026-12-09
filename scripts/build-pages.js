// Статическая сборка для GitHub Pages: копирует public/ в _site/ без админки,
// переписывает корневые пути «/…» на BASE (например /djuma-factory/).
// Каталог берётся из public/data/catalog.json, заказ уходит сразу в мессенджер.
// Запуск: BASE=/djuma-factory/ node scripts/build-pages.js
import { cpSync, rmSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const BASE = (process.env.BASE || '/').replace(/\/?$/, '/');
const OUT = '_site';
rmSync(OUT, { recursive: true, force: true });
cpSync('public', OUT, { recursive: true, filter: (src) => !/[\\/]admin([\\/]|$)|admin[^\\/]*\.(js|css)$/.test(src) });

// Одна замена за проход (без двойного префикса): url(/x), '/x', "/x", `/x` → BASE + x.
// После «/» требуем путь (слово + / . ? # или кавычку), чтобы не трогать регулярки вроде /'/g.
const ROOT_PATH = /(url\(\s*['"]?|['"`])\/(?=['"`#?]|[\w-]+[/.?#'"`])/g;
const rewrite = (text) => text.replace(ROOT_PATH, (_, pre) => pre + BASE);

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!['.html', '.css', '.js', '.json', '.svg', '.webmanifest'].includes(extname(p))) continue;
    const src = readFileSync(p, 'utf8');
    const out = rewrite(src);
    if (out !== src) writeFileSync(p, out);
  }
}
if (BASE !== '/') walk(OUT);
writeFileSync(join(OUT, '.nojekyll'), '');
console.log(`pages: собрано в ${OUT}/ с BASE=${BASE}`);
