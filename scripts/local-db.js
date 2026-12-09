// Локальный PostgreSQL 17 без Docker: отдельный кластер в папке .pgdata на порту 5440.
// Нужен установленный PostgreSQL 17 (бинарники initdb/pg_ctl). Путь — PG_BIN или стандартный.
//   npm run db:local        — создать (при первом запуске) и запустить
//   npm run db:local:stop   — остановить
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const dataDir = path.join(root, '.pgdata');
const port = process.env.LOCAL_PG_PORT || '5440';

function findBin() {
  const candidates = [
    process.env.PG_BIN,
    'C:\\Program Files\\PostgreSQL\\17\\bin',
    '/usr/lib/postgresql/17/bin',
    '/opt/homebrew/opt/postgresql@17/bin',
    '/usr/local/opt/postgresql@17/bin',
  ].filter(Boolean);
  for (const dir of candidates) {
    const exe = process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl';
    if (existsSync(path.join(dir, exe))) return dir;
  }
  console.error('Не нашёл PostgreSQL 17. Установите его или укажите путь к bin в переменной PG_BIN.');
  process.exit(1);
}

const bin = findBin();
const run = (exe, args) => execFileSync(path.join(bin, exe), args, { stdio: 'inherit' });
const cmd = process.argv[2] || 'start';

if (cmd === 'stop') {
  run('pg_ctl', ['-D', dataDir, 'stop', '-m', 'fast']);
  process.exit(0);
}

if (!existsSync(path.join(dataDir, 'PG_VERSION'))) {
  console.log('Создаю локальный кластер в', dataDir);
  run('initdb', ['-D', dataDir, '-U', 'djuma', '--auth=trust', '-E', 'UTF8', '--locale=C']);
}
try {
  // stdio: 'ignore' — иначе postgres наследует наш stdout и npm-скрипт не завершается (Windows).
  execFileSync(path.join(bin, 'pg_ctl'), ['-D', dataDir, '-o', `-p ${port} -c listen_addresses=localhost`, '-l', path.join(dataDir, 'server.log'), '-w', 'start'], { stdio: 'ignore' });
  console.log(`PostgreSQL запущен на порту ${port}`);
} catch {
  console.log('(возможно, уже запущен — см. .pgdata/server.log)');
}
try {
  run('createdb', ['-h', 'localhost', '-p', port, '-U', 'djuma', 'djuma']);
} catch {
  /* база уже есть */
}
console.log(`\nГотово. В .env: DATABASE_URL=postgres://djuma@localhost:${port}/djuma`);
