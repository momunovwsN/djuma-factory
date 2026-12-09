// Хранилище фото. Сейчас — Storage API RelaxDev (https://relaxdev.ru/docs, раздел «Хранилище»):
//   POST   {base}/upload            multipart: file, path        -> { success, url, fallbackUrl, path, webp }
//   DELETE {base}/files?path=<path>                               -> { success, deleted }
//   Authorization: Bearer STORAGE_API_KEY
// Без ключа (локальная разработка) файлы складываются в ./uploads и отдаются сервером по /uploads/...
// Чтобы сменить провайдера — замените реализацию upload/remove, интерфейс остаётся тем же.
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { config } from './config.js';
import { HttpError } from './http.js';

export const UPLOADS_DIR = fileURLToPath(new URL('../uploads/', import.meta.url));

const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/avif': 'avif' };

const relaxdev = {
  async upload(buffer, mime, folder) {
    const form = new FormData();
    const name = `${Date.now()}-${randomBytes(3).toString('hex')}.${EXT[mime]}`;
    form.append('file', new Blob([buffer], { type: mime }), name);
    form.append('path', folder);
    const res = await fetch(`${config.storageApiUrl}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.storageApiKey}` },
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      const msg = res.status === 413 ? 'Закончилось место в хранилище' : `Хранилище ответило ${res.status}`;
      console.error('storage: upload', res.status, data);
      throw new HttpError(502, msg);
    }
    return { url: data.url, fallbackUrl: data.fallbackUrl || '', path: data.path };
  },
  async remove(filePath) {
    const res = await fetch(`${config.storageApiUrl}/files?path=${encodeURIComponent(filePath)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${config.storageApiKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok && res.status !== 404) console.error('storage: delete', res.status, filePath);
  },
};

const local = {
  async upload(buffer, mime, folder) {
    const name = `${Date.now()}-${randomBytes(3).toString('hex')}.${EXT[mime]}`;
    const dir = path.join(UPLOADS_DIR, folder);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, name), buffer);
    const p = `${folder}/${name}`;
    return { url: `/uploads/${p}`, fallbackUrl: '', path: p };
  },
  async remove(filePath) {
    if (filePath.includes('..')) return;
    await unlink(path.join(UPLOADS_DIR, filePath)).catch(() => {});
  },
};

function provider() {
  if (config.storageApiKey) return relaxdev;
  if (config.isProd) throw new HttpError(503, 'Загрузка фото не настроена: создайте ключ во вкладке «Хранилище» RelaxDev');
  return local;
}

export const storage = {
  isAllowedType: (mime) => mime in EXT,
  upload: (buffer, mime, folder = 'products') => provider().upload(buffer, mime, folder),
  async remove(filePath) {
    if (!filePath) return;
    try {
      await provider().remove(filePath);
    } catch (err) {
      console.error('storage: не удалось удалить', filePath, err.message);
    }
  },
};
