// Каталог: вкладки секций, категории, поиск, «есть сегодня». Состояние — в адресе страницы.
import { getCatalog } from './api.js';
import { productCard, bindAddButtons, $, $$, esc } from './ui.js';
import { t } from './i18n.js';
import { plural } from './i18n.js';
import { SECTIONS } from './config.js';

const params = new URLSearchParams(location.search);
const state = {
  section: params.get('s') === 'kitchen' ? 'kitchen' : 'confectionery',
  cat: params.get('cat') || '',
  q: params.get('q') || '',
  today: params.get('today') === '1',
};

let catalog;

function syncUrl() {
  const p = new URLSearchParams();
  if (state.cat) p.set('cat', state.cat);
  else p.set('s', state.section);
  if (state.q) p.set('q', state.q);
  if (state.today) p.set('today', '1');
  history.replaceState(null, '', `?${p}`);
}

const norm = (s) => s.toLowerCase().replace(/ё/g, 'е');

function render() {
  const cats = catalog.categories.filter((c) => c.section === state.section);
  for (const a of $$('[data-section]')) a.setAttribute('aria-current', String(a.dataset.section === state.section));

  $('#cats').innerHTML = [
    `<a class="chip" href="?s=${state.section}" data-cat="" aria-current="${!state.cat}">Всё</a>`,
    ...cats.map((c) => `<a class="chip" href="?cat=${esc(c.slug)}" data-cat="${esc(c.slug)}" aria-current="${state.cat === c.slug}">${esc(c.name)}</a>`),
  ].join('');

  const q = norm(state.q.trim());
  // Поиск без выбранной категории ищет по обеим секциям
  const visibleCats = state.cat ? cats.filter((c) => c.slug === state.cat) : q ? catalog.categories : cats;
  let total = 0;
  const html = visibleCats.map((c) => {
    const items = catalog.products.filter((p) => p.category_id === c.id
      && (!state.today || p.is_available)
      && (!q || norm(`${p.name} ${p.description} ${p.composition}`).includes(q)));
    // Стоп-лист — в конец категории
    items.sort((a, b) => Number(b.is_available) - Number(a.is_available));
    total += items.length;
    if (!items.length) return '';
    return `<section class="cat-section" aria-labelledby="c-${c.id}">
      <h2 id="c-${c.id}">${esc(c.name)}</h2>${c.description ? `<p>${esc(c.description)}</p>` : ''}
      <ul class="grid">${items.map((p) => productCard(p, c)).join('')}</ul>
    </section>`;
  }).join('');

  $('#results').innerHTML = total
    ? html
    : `<div class="empty"><p>${t('nothingFound')}</p><button class="btn btn-ghost" type="button" id="reset">Сбросить фильтры</button></div>`;
  $('#count').textContent = `${total} ${plural(total, 'позиция', 'позиции', 'позиций')}`;
  document.title = `${state.cat ? cats.find((c) => c.slug === state.cat)?.name || 'Каталог' : SECTIONS[state.section]} | Djuma Factory`;
}

async function init() {
  try {
    catalog = await getCatalog();
  } catch {
    $('#results').innerHTML = `<p class="notice is-warn">${t('loadError')}</p>`;
    return;
  }
  // ?cat= определяет и секцию
  const cat = catalog.categories.find((c) => c.slug === state.cat);
  if (cat) state.section = cat.section;
  else state.cat = '';

  $('#q').value = state.q;
  $('#today').checked = state.today;
  render();
  bindAddButtons($('#results'), catalog);

  $('#sections').addEventListener('click', (e) => {
    const a = e.target.closest('[data-section]');
    if (!a) return;
    e.preventDefault();
    state.section = a.dataset.section;
    state.cat = '';
    syncUrl();
    render();
  });
  $('#cats').addEventListener('click', (e) => {
    const a = e.target.closest('[data-cat]');
    if (!a) return;
    e.preventDefault();
    state.cat = a.dataset.cat;
    syncUrl();
    render();
  });
  let timer;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.q = e.target.value;
      syncUrl();
      render();
    }, 150);
  });
  $('#today').addEventListener('change', (e) => {
    state.today = e.target.checked;
    syncUrl();
    render();
  });
  $('#results').addEventListener('click', (e) => {
    if (e.target.id !== 'reset') return;
    Object.assign(state, { q: '', today: false, cat: '' });
    $('#q').value = '';
    $('#today').checked = false;
    syncUrl();
    render();
  });
}

init();
