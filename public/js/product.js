// Карточка товара: фото, описание, опции (вес, начинка, надпись), количество, «Добавить в корзину».
import { getCatalog } from './api.js';
import { imageMarkup, toast, $, $$, esc } from './ui.js';
import { artFor } from './placeholder.js';
import { cart } from './store.js';
import { rub, unitPrice } from './format.js';
import { t } from './i18n.js';
import { SECTIONS } from './config.js';

const slug = new URLSearchParams(location.search).get('id') || '';
const root = $('#product');

function optionField(o) {
  const id = `opt-${o.key}`;
  if (o.type === 'text') {
    return `<div class="field"><label for="${id}">${esc(o.label)}</label>
      <input id="${id}" name="${esc(o.key)}" maxlength="${o.max || 40}" autocomplete="off" placeholder="Например: С днём рождения, Айпери">
      <span class="hint">До ${o.max || 40} символов. Пишем от руки кремом.</span></div>`;
  }
  return `<fieldset class="field"><legend>${esc(o.label)}</legend>
    <select id="${id}" name="${esc(o.key)}" class="input">${o.choices.map((c, i) => `<option value="${esc(c.label)}" ${i === 0 ? 'selected' : ''}>${esc(c.label)}${c.delta ? ` (${c.delta > 0 ? '+' : '−'}${rub(Math.abs(c.delta))})` : ''}</option>`).join('')}</select></fieldset>`;
}

function setMeta(p) {
  document.title = `${p.name} — ${rub(p.price)} | Djuma Factory`;
  const desc = (p.description || p.name).slice(0, 160);
  $('meta[name="description"]').content = desc;
  $('meta[property="og:title"]').content = p.name;
  $('meta[property="og:description"]').content = desc;
  if (p.images?.[0]) $('meta[property="og:image"]').content = p.images[0].url;
  const ld = document.createElement('script');
  ld.type = 'application/ld+json';
  ld.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.description,
    image: (p.images || []).map((i) => i.url),
    offers: { '@type': 'Offer', priceCurrency: 'RUB', price: (p.price / 100).toFixed(0), availability: p.is_available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' },
  });
  document.head.append(ld);
}

async function init() {
  let catalog;
  try {
    catalog = await getCatalog();
  } catch {
    root.innerHTML = `<p class="notice is-warn">${t('loadError')}</p>`;
    return;
  }
  const p = catalog.bySlug.get(slug);
  if (!p) {
    root.innerHTML = `<div class="empty"><h1>Такого товара нет</h1><p>Возможно, его убрали из меню.</p><a class="btn" href="/catalog.html">Открыть каталог</a></div>`;
    return;
  }
  const cat = catalog.categoryOf(p);
  setMeta(p);
  $('#crumb').textContent = `${SECTIONS[cat.section]} / ${cat.name}`;
  $('#crumb').href = `/catalog.html?cat=${encodeURIComponent(cat.slug)}`;

  const images = p.images || [];
  root.innerHTML = `<div class="product${p.is_available ? '' : ' is-off'}">
    <div class="gallery">
      <div class="frame" id="main-photo">${imageMarkup(p, cat, { sizes: '(min-width: 860px) 45vw, 100vw', eager: true })}</div>
      ${images.length > 1 ? `<div class="thumbs" role="group" aria-label="Фото">${images.map((im, i) => `<button type="button" data-i="${i}" aria-current="${i === 0}" aria-label="Фото ${i + 1}"><img src="${esc(im.url_sm || im.url)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    </div>
    <form class="product-info" id="buy">
      <h1>${esc(p.name)}</h1>
      <p class="price" id="price" aria-live="polite">${rub(unitPrice(p))}</p>
      ${p.is_available
        ? (p.lead_time_hours ? `<p class="lead-time">${t('leadTime', p.lead_time_hours)}</p>` : `<p class="lead-time">${t('readyToday')}</p>`)
        : `<p class="notice is-warn">${t('outToday')}. Позвоните — подскажем, когда будет.</p>`}
      ${p.description ? `<p>${esc(p.description)}</p>` : ''}
      <dl class="facts">
        ${p.weight ? `<dt>Вес</dt><dd>${esc(p.weight)}</dd>` : ''}
        ${p.composition ? `<dt>Состав</dt><dd>${esc(p.composition)}</dd>` : ''}
        <dt>Халяль</dt><dd>Без свинины и алкоголя</dd>
      </dl>
      ${(p.options || []).map(optionField).join('')}
      <div class="buy-row">
        <div class="qty" role="group" aria-label="Количество">
          <button type="button" data-step="-1" aria-label="Меньше">−</button>
          <output id="qty" aria-live="polite">1</output>
          <button type="button" data-step="1" aria-label="Больше">+</button>
        </div>
        <button class="btn" type="submit" ${p.is_available ? '' : 'disabled'}>${t('addToCart')}</button>
      </div>
    </form>
  </div>`;

  const form = $('#buy');
  let qty = 1;
  const chosen = () => Object.fromEntries((p.options || []).map((o) => [o.key, (form.elements[o.key]?.value || '').trim()]));
  const updatePrice = () => ($('#price').textContent = rub(unitPrice(p, chosen()) * qty));

  form.addEventListener('change', updatePrice);
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    qty = Math.max(1, Math.min(99, qty + Number(b.dataset.step)));
    $('#qty').textContent = String(qty);
    updatePrice();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!p.is_available) return;
    cart.add(p.id, qty, chosen());
    toast(`${t('added')}: ${esc(p.name)} × ${qty}. <a href="/cart.html">${t('toCart')}</a>`);
  });

  root.addEventListener('click', (e) => {
    const b = e.target.closest('.thumbs [data-i]');
    if (!b) return;
    const im = images[Number(b.dataset.i)];
    $('#main-photo').innerHTML = imageMarkup({ ...p, images: [im] }, cat, { sizes: '(min-width: 860px) 45vw, 100vw' });
    for (const x of $$('.thumbs [data-i]')) x.setAttribute('aria-current', String(x === b));
  });
  if (!images.length) $('#main-photo').innerHTML = artFor(p, cat);
}

init();
