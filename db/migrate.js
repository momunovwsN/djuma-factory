// Простые SQL-миграции с таблицей версий.
// Версия 1 — db/schema.sql, дальше db/migrations/NNN_название.sql (NNN >= 002).
// Сервер вызывает migrate() при старте; CLI: npm run db:migrate / npm run db:seed
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const dir = path.dirname(fileURLToPath(import.meta.url));

function migrationFiles() {
  const list = [{ version: 1, name: 'schema.sql', file: path.join(dir, 'schema.sql') }];
  const extra = path.join(dir, 'migrations');
  if (existsSync(extra)) {
    for (const f of readdirSync(extra).sort()) {
      const m = /^(\d+)_.+\.sql$/.exec(f);
      if (m && Number(m[1]) > 1) list.push({ version: Number(m[1]), name: f, file: path.join(extra, f) });
    }
  }
  return list;
}

export async function migrate(pool, log = console.log) {
  const client = await pool.connect();
  try {
    // Блокировка — на случай, если две копии стартуют одновременно (zero-downtime деплой).
    await client.query('SELECT pg_advisory_lock(727274)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const { rows } = await client.query('SELECT version FROM schema_migrations');
    const done = new Set(rows.map((r) => r.version));
    for (const m of migrationFiles()) {
      if (done.has(m.version)) continue;
      log(`migrate: ${m.name}`);
      await client.query('BEGIN');
      try {
        await client.query(readFileSync(m.file, 'utf8'));
        await client.query('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [m.version, m.name]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Миграция ${m.name} не применилась: ${err.message}`);
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(727274)').catch(() => {});
    client.release();
  }
}

export async function seed(pool) {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM products');
  if (rows[0].n > 0 && !process.argv.includes('--force')) {
    console.log(`seed: в базе уже ${rows[0].n} товаров — пропускаю (добавьте --force, чтобы перезаписать каталог)`);
    return;
  }
  await pool.query(readFileSync(path.join(dir, 'seed.sql'), 'utf8'));
  console.log('seed: демо-каталог загружен');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Нет DATABASE_URL. Скопируйте .env.example в .env и заполните.');
    process.exit(1);
  }
  const pool = new pg.Pool({ connectionString: url });
  try {
    await migrate(pool);
    if (process.argv.includes('--seed')) await seed(pool);
    console.log('migrate: готово');
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
