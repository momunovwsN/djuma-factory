// Переменные окружения: валидируем при старте и падаем с понятной ошибкой.
// RelaxDev подставляет строку-заглушку в переменные, которых нет в проекте, — считаем её пустой.
const STUB = 'auto-generated-stub-for-build';
const read = (name) => {
  const v = process.env[name];
  return !v || v === STUB ? '' : v.trim();
};

const isProd = process.env.NODE_ENV === 'production';

export const config = {
  isProd,
  port: Number(process.env.PORT) || 8080,
  host: process.env.HOST || '0.0.0.0',
  databaseUrl: read('DATABASE_URL'),
  adminPasswordHash: read('ADMIN_PASSWORD_HASH').replace(/^'|'$/g, ''),
  sessionSecret: read('SESSION_SECRET'),
  storageApiKey: read('STORAGE_API_KEY'),
  storageApiUrl: read('STORAGE_API_URL') || 'https://relaxdev.ru/api/v1/storage',
  siteUrl: (read('SITE_URL') || '').replace(/\/$/, ''),
  ymId: read('YM_ID'),
  // За прокси RelaxDev реальный IP — в X-Forwarded-For
  trustProxy: read('TRUST_PROXY') ? read('TRUST_PROXY') === '1' : isProd,
};

export function validateConfig() {
  const errors = [];
  if (!config.databaseUrl) errors.push('DATABASE_URL — строка подключения к PostgreSQL (на RelaxDev появляется после привязки БД)');
  if (!/^\$2[aby]\$\d{2}\$.{53}$/.test(config.adminPasswordHash))
    errors.push('ADMIN_PASSWORD_HASH — bcrypt-хэш пароля админки (npm run hash-password -- "пароль")');
  if (config.sessionSecret.length < 32) errors.push('SESSION_SECRET — случайная строка не короче 32 символов');
  if (config.ymId && !/^\d+$/.test(config.ymId)) errors.push('YM_ID — номер счётчика Яндекс Метрики (только цифры)');
  if (errors.length) {
    console.error('\nСервер не запущен: не заданы или неверны переменные окружения:\n  - ' + errors.join('\n  - '));
    console.error('\nЛокально — файл .env (см. .env.example), на RelaxDev — вкладка «Переменные», затем редеплой.\n');
    process.exit(1);
  }
  if (!config.storageApiKey) {
    console.warn(isProd
      ? 'Внимание: нет STORAGE_API_KEY — загрузка фото в админке не работает. Создайте ключ во вкладке «Хранилище».'
      : 'storage: STORAGE_API_KEY не задан — фото сохраняются локально в папку uploads/');
  }
  if (isProd && !config.siteUrl) console.warn('Внимание: SITE_URL не задан — sitemap.xml и OpenGraph будут с адресом из запроса');
}
