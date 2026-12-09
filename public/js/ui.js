// Общее для всех страниц витрины: шапка, счётчик корзины, контакты, cookies, Метрика, карточка товара.
import { cart } from './store.js';
import { getSettings } from './api.js';
import { CONSENT_KEY } from './config.js';
import { artFor } from './placeholder.js';
import { rub, unitPrice } from './format.js';
import { t } from './i18n.js';
import { telLink } from './messenger.js';

/** Экранирование пользовательского текста при выводе в HTML */
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- счётчик корзины ----------
function renderCount(bump = false) {
  const n = cart.count();
  for (const el of $$('[data-cart-count]')) {
    el.textContent = n ? String(n) : '';
    if (bump) {
      el.classList.remove('is-bumped');
      void el.offsetWidth;
      el.classList.add('is-bumped');
    }
  }
  for (const el of $$('[data-cart-link]')) el.setAttribute('aria-label', n ? `Корзина, товаров: ${n}` : 'Корзина пуста');
}

let lastCount = cart.count();
cart.subscribe(() => {
  const n = cart.count();
  renderCount(n > lastCount);
  lastCount = n;
});
renderCount();

// ---------- контакты из настроек ----------
export async function bindSettings() {
  const s = await getSettings();
  for (const el of $$('[data-s-phone]')) {
    el.textContent = s.phone;
    if (el.tagName === 'A') el.href = telLink(s.phone);
  }
  for (const el of $$('[data-s-tel]')) el.href = telLink(s.phone);
  for (const el of $$('[data-s-hours]')) el.textContent = s.hours;
  const point = s.points?.[0];
  if (point) for (const el of $$('[data-s-address]')) el.textContent = `${point.name}, ${point.address}`;
  for (const el of $$('[data-s-instagram]')) {
    el.href = `https://instagram.com/${encodeURIComponent(s.instagram)}`;
    el.textContent = `Instagram* @${s.instagram}`;
  }
  initMetrika(s.ym_id);
  return s;
}

// ---------- тост ----------
let toastTimer;
export function toast(html, ms = 3800) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.innerHTML = html;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
}

// ---------- cookies + Яндекс Метрика (только после согласия) ----------
function initCookieBanner() {
  if (localStorage.getItem(CONSENT_KEY)) return;
  const el = document.createElement('section');
  el.className = 'cookie-banner';
  el.setAttribute('aria-label', 'Cookies');
  el.innerHTML = `<p>Мы используем cookies, чтобы корзина работала, и — если вы согласитесь — Яндекс Метрику, чтобы понимать, чем сайт неудобен. <a href="/privacy.html">Подробнее</a></p>
    <div class="actions"><button class="btn btn-kok btn-small" data-consent="all">Согласен</button><button class="btn btn-ghost btn-small" data-consent="necessary">Только нужные</button></div>`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-consent]');
    if (!b) return;
    localStorage.setItem(CONSENT_KEY, b.dataset.consent);
    el.remove();
    if (b.dataset.consent === 'all') getSettings().then((s) => initMetrika(s.ym_id));
  });
  document.body.append(el);
}

let metrikaStarted = false;
function initMetrika(id) {
  if (!id || metrikaStarted || localStorage.getItem(CONSENT_KEY) !== 'all') return;
  metrikaStarted = true;
  window.ym = window.ym || function ym(...args) { (window.ym.a = window.ym.a || []).push(args); };
  window.ym.l = Date.now();
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://mc.yandex.ru/metrika/tag.js';
  document.head.append(s);
  window.ym(Number(id), 'init', { clickmap: true, trackLinks: true, accurateTrackBounce: true });
}

// ---------- карточка товара ----------
export function imageMarkup(p, cat, { sizes = '(min-width: 1240px) 280px, (min-width: 640px) 30vw, 46vw', eager = false } = {}) {
  const im = p.images?.[0];
  if (!im) return artFor(p, cat);
  const srcset = im.url_sm ? `${esc(im.url_sm)} 800w, ${esc(im.url)} 1600w` : '';
  return `<img src="${esc(im.url_sm || im.url)}" ${srcset ? `srcset="${srcset}" sizes="${sizes}"` : ''}
    alt="${esc(p.name)}" width="${im.w || 800}" height="${im.h || 1000}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
}

export function hasRequiredChoice(p) {
  return (p.options || []).some((o) => o.type === 'select' && (o.choices || []).some((c) => c.delta));
}

export function productCard(p, cat, { headingLevel = 3 } = {}) {
  const off = !p.is_available;
  const url = `/product.html?id=${encodeURIComponent(p.slug)}`;
  const from = hasRequiredChoice(p);
  // Если у товара есть опции — кнопка ведёт на карточку, чтобы выбрать вес/начинку
  const needsOptions = (p.options || []).some((o) => o.required);
  const H = `h${headingLevel}`;
  return `<li class="card${off ? ' is-off' : ''}">
    <div class="frame">${imageMarkup(p, cat)}</div>
    ${off ? `<span class="badge">${t('outToday')}</span>` : p.is_hit ? `<span class="badge">${t('hit')}</span>` : ''}
    <${H}><a href="${url}">${esc(p.name)}</a></${H}>
    <p class="card-meta">${esc(p.weight)}</p>
    <div class="card-buy">
      <span class="price">${from ? `<span class="price-from">${t('from')} </span>` : ''}${rub(unitPrice(p))}</span>
      ${off ? '' : needsOptions
        ? `<a class="btn btn-small btn-ghost" href="${url}" aria-label="Выбрать вес и начинку: ${esc(p.name)}">Выбрать</a>`
        : `<button class="btn btn-small" type="button" data-add="${p.id}" aria-label="Добавить в корзину: ${esc(p.name)}">${t('add')}</button>`}
    </div>
  </li>`;
}

/** Делегированный обработчик кнопок «Добавить» */
export function bindAddButtons(root, catalog) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    const p = catalog.byId.get(Number(b.dataset.add));
    if (!p) return;
    cart.add(p.id, 1, {});
    toast(`${esc(p.name)} — в корзине. <a href="/cart.html">${t('toCart')}</a>`);
  });
}

// ---------- запуск на каждой странице ----------
initCookieBanner();
bindSettings();
const year = $('[data-year]');
if (year) year.textContent = String(new Date().getFullYear());
