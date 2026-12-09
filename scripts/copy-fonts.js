// Копирует нужные woff2 (кириллица + латиница) из @fontsource в public/fonts.
// Файлы коммитятся в репозиторий — на сервере npm-пакеты шрифтов не нужны.
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}public/fonts`;
mkdirSync(out, { recursive: true });

const fonts = {
  unbounded: '@fontsource-variable/unbounded',
  onest: '@fontsource-variable/onest',
};
const subsets = ['cyrillic', 'cyrillic-ext', 'latin'];

for (const [name, pkg] of Object.entries(fonts)) {
  for (const subset of subsets) {
    const file = `${name}-${subset}-wght-normal.woff2`;
    copyFileSync(`${root}node_modules/${pkg}/files/${file}`, `${out}/${file}`);
    console.log('fonts:', file);
  }
}
