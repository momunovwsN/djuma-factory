// "build" для RelaxDev: сборки нет, только проверяем, что всё на месте.
import { existsSync, readdirSync } from 'node:fs';

const required = ['public/index.html', 'public/admin/index.html', 'server/index.js', 'db/schema.sql', 'db/seed.sql'];
const missing = required.filter((f) => !existsSync(f));
const fonts = existsSync('public/fonts') ? readdirSync('public/fonts').filter((f) => f.endsWith('.woff2')) : [];
if (missing.length || fonts.length === 0) {
  console.error('Не хватает файлов:', [...missing, ...(fonts.length ? [] : ['public/fonts/*.woff2'])].join(', '));
  process.exit(1);
}
console.log(`ok: ${required.length} ключевых файлов, ${fonts.length} шрифтов`);
