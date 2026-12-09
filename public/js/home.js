import { getCatalog, getSettings } from './api.js';
import { productCard, bindAddButtons, $, esc } from './ui.js';
import { artFor } from './placeholder.js';
import { t } from './i18n.js';

async function renderProducts() {
  const hitsEl = $('#hits');
  const kitchenEl = $('#kitchen');
  try {
    const catalog = await getCatalog();
    const sectionOf = (p) => catalog.categoryOf(p)?.section;
    const sweet = catalog.products.filter((p) => sectionOf(p) === 'confectionery');
    const hits = [...sweet.filter((p) => p.is_hit && p.is_available), ...sweet.filter((p) => !p.is_hit && p.is_available)].slice(0, 4);
    hitsEl.innerHTML = hits.map((p) => productCard(p, catalog.categoryOf(p))).join('');

    const kitchen = catalog.products.filter((p) => sectionOf(p) === 'kitchen' && p.is_available);
    const kitchenPick = [...kitchen.filter((p) => p.is_hit), ...kitchen.filter((p) => !p.is_hit)].slice(0, 4);
    kitchenEl.innerHTML = kitchenPick.map((p) => productCard(p, catalog.categoryOf(p))).join('');

    const custom = catalog.products.find((p) => catalog.categoryOf(p)?.slug === 'custom');
    if (custom) {
      $('#custom-art').innerHTML = custom.images?.[0]
        ? `<img src="${esc(custom.images[0].url_sm || custom.images[0].url)}" alt="${esc(custom.name)}" loading="lazy">`
        : artFor(custom, catalog.categoryOf(custom));
    }
    bindAddButtons(document.body, catalog);
  } catch {
    const msg = `<li class="notice is-warn">${t('loadError')}</li>`;
    hitsEl.innerHTML = msg;
    kitchenEl.innerHTML = '';
  }
}

async function renderPoints() {
  const s = await getSettings();
  if (!s.points?.length) return;
  $('#points').innerHTML = s.points.map((p) => `<li><h3>${esc(p.name)}</h3><p>${esc(p.address)}</p>${p.hours ? `<p class="muted">${esc(p.hours)}</p>` : ''}</li>`).join('');
}

// Яндекс Карта грузится только по клику: не тянем чужие скрипты и cookies без спроса
$('#map-btn')?.addEventListener('click', async () => {
  const s = await getSettings();
  const p = s.points?.[0] || {};
  const lon = Number(p.lon) || 37.5874;
  const lat = Number(p.lat) || 55.794;
  const iframe = document.createElement('iframe');
  iframe.title = `Карта: ${p.name || 'чайхана'}`;
  iframe.loading = 'lazy';
  iframe.referrerPolicy = 'no-referrer';
  iframe.src = `https://yandex.ru/map-widget/v1/?ll=${lon},${lat}&z=16&pt=${lon},${lat},pm2rdm`;
  $('#map').replaceChildren(iframe);
});

renderProducts();
renderPoints();
