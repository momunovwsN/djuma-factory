// Вход в админку: bcrypt-хэш из env, подписанный HMAC токен в httpOnly-cookie.
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { HttpError } from './http.js';

const COOKIE = 'df_admin';
const TTL_DAYS = 30; // владельцы на кухне — не заставляем логиниться каждый день

// Смена пароля (хэша) инвалидирует все выданные токены
const passwordVersion = () => createHmac('sha256', config.sessionSecret).update(config.adminPasswordHash).digest('base64url').slice(0, 12);

const sign = (payload) => createHmac('sha256', config.sessionSecret).update(payload).digest('base64url');

export async function checkPassword(password) {
  if (typeof password !== 'string' || password.length === 0 || password.length > 200) return false;
  return bcrypt.compare(password, config.adminPasswordHash);
}

export function issueCookie() {
  const payload = Buffer.from(JSON.stringify({
    exp: Date.now() + TTL_DAYS * 864e5,
    v: passwordVersion(),
    n: randomBytes(8).toString('base64url'),
  })).toString('base64url');
  const token = `${payload}.${sign(payload)}`;
  return cookie(token, TTL_DAYS * 86400);
}

export const clearCookie = () => cookie('', 0);

function cookie(value, maxAge) {
  const parts = [`${COOKIE}=${value}`, 'Path=/api/admin', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAge}`];
  if (config.isProd) parts.push('Secure');
  return parts.join('; ');
}

function readCookie(req) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return '';
}

export function isAuthed(req) {
  const token = readCookie(req);
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.exp > Date.now() && data.v === passwordVersion();
  } catch {
    return false;
  }
}

// Проверка на КАЖДОМ admin-запросе + защита от CSRF для изменяющих запросов
export function requireAdmin(req) {
  if (!isAuthed(req)) throw new HttpError(401, 'Войдите в админку');
  if (req.method !== 'GET') {
    const origin = req.headers.origin;
    if (origin) {
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      let ok = false;
      try {
        ok = new URL(origin).host === host;
      } catch { /* неверный Origin */ }
      if (!ok) throw new HttpError(403, 'Запрос с чужого сайта отклонён');
    }
  }
}
