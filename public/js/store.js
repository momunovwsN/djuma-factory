// Корзина в localStorage. Другие вкладки узнают об изменениях через событие `storage`.
import { CART_KEY } from './config.js';

const listeners = new Set();

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    return Array.isArray(v) ? v.filter((l) => l && Number.isInteger(l.id) && l.qty > 0) : [];
  } catch {
    return [];
  }
}

function write(lines) {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(lines));
  } catch { /* приватный режим — корзина живёт до перезагрузки */ }
  emit(lines);
}

function emit(lines = read()) {
  for (const fn of listeners) fn(lines);
}

window.addEventListener('storage', (e) => {
  if (e.key === CART_KEY || e.key === null) emit();
});

const lineKey = (id, options = {}) => `${id}:${JSON.stringify(Object.entries(options).filter(([, v]) => v).sort())}`;

export const cart = {
  lines: read,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  count: () => read().reduce((s, l) => s + l.qty, 0),
  add(id, qty = 1, options = {}) {
    const lines = read();
    const key = lineKey(id, options);
    const found = lines.find((l) => l.key === key);
    if (found) found.qty = Math.min(99, found.qty + qty);
    else lines.push({ key, id, qty, options });
    write(lines);
  },
  setQty(key, qty) {
    const lines = read();
    const l = lines.find((x) => x.key === key);
    if (!l) return;
    l.qty = Math.max(1, Math.min(99, qty));
    write(lines);
  },
  remove(key) {
    write(read().filter((l) => l.key !== key));
  },
  removeIds(ids) {
    const set = new Set(ids);
    write(read().filter((l) => !set.has(l.id)));
  },
  clear() {
    write([]);
  },
};
