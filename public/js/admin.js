// Админка Djuma Factory: заявки, товары, категории, настройки. Рассчитана на телефон на кухне.
import { rub, humanPhone, orderNumber } from './format.js';
import { artFor } from './placeholder.js';
import { compressImage } from './admin-images.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const CHANNELS = { whatsapp: 'WhatsApp', telegram: 'Telegram', max: 'MAX', phone: 'Звонок' };
const SECTIONS = { confectionery: 'Кондитерская', kitchen: 'Кухня чайханы' };

const state = { categories: [], products: [], leads: [], leadFilter: 'new', maxNewId: 0, settings: null, view: 'leads' };

// ---------- API ----------
async function api(method, url, body, { type } = {}) {
  const opts = { method, headers: { Accept: 'application/json' }, credentials: 'same-origin' };
  if (body instanceof Blob) {
    opts.body = body;
    opts.headers['Content-Type'] = type || body.type;
  } else if (body !== undefined) {
    opts.body = JSON.stringify(body);
    opts.headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`/api/admin${url}`, opts);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/login') {
    showLogin();
    throw Object.assign(new Error('Войдите заново'), { status: 401 });
  }
  if (!res.ok) throw Object.assign(new Error(data.error || `Ошибка ${res.status}`), { status: res.status, data });
  return data;
}

// ---------- тост и подтверждение ----------
let toastTimer;
function toast(text, ms = 3000) {
  let el = $('#toast');
  if (!el) {
    el = Object.assign(document.createElement('div'), { id: 'toast', className: 'toast' });
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
}

function confirmAction(text, okLabel = 'Удалить') {
  const dlg = $('#confirm-dialog');
  $('#confirm-text').textContent = text;
  $('#confirm-ok').textContent = okLabel;
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true }));
}

// ---------- вход ----------
function showLogin() {
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#password').focus();
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#login-error');
  err.textContent = '';
  try {
    await api('POST', '/login', { password: $('#password').value });
    $('#password').value = '';
    start();
  } catch (ex) {
    err.textContent = ex.status === 401 ? 'Неверный пароль. Проверьте раскладку и Caps Lock.' : ex.message;
  }
});

$('#logout').addEventListener('click', async () => {
  await api('POST', '/logout').catch(() => {});
  showLogin();
});

// ---------- навигация ----------
function route() {
  const view = (location.hash.slice(1) || 'leads').split('/')[0];
  state.view = ['leads', 'products', 'categories', 'settings'].includes(view) ? view : 'leads';
  for (const p of $$('[data-panel]')) p.hidden = p.dataset.panel !== state.view;
  for (const a of $$('[data-view]')) {
    if (a.dataset.view === state.view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (state.view === 'leads') loadLeads();
  if (state.view === 'products') loadProducts();
  if (state.view === 'categories') loadCategories();
  if (state.view === 'settings') loadSettings();
}
window.addEventListener('hashchange', route);

// ================= ЗАЯВКИ =================
const fmtDate = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

async function loadLeads() {
  const data = await api('GET', `/leads${state.leadFilter === 'new' ? '?status=new' : ''}`);
  state.leads = data.leads;
  updateNewCount(data.new_count, data.max_new_id);
  renderLeads();
}

function renderLeads() {
  const el = $('#leads');
  if (!state.leads.length) {
    el.innerHTML = `<li class="empty"><p>${state.leadFilter === 'new' ? 'Новых заявок нет. Страница проверяет их каждые 20 секунд.' : 'Заявок пока не было.'}</p></li>`;
    return;
  }
  el.innerHTML = state.leads.map((l) => {
    const c = l.customer;
    const tel = `+${c.phone}`;
    return `<li class="lead${l.status === 'new' ? ' is-new' : ''}">
      <div class="lead-top">
        <span class="num">№ ${orderNumber(l.id)}</span>
        <span class="when">${fmtDate.format(new Date(l.created_at))}</span>
        <span class="tag">${CHANNELS[l.channel] || l.channel}</span>
        ${l.status === 'done' ? '<span class="tag">обработана</span>' : ''}
        <span class="sum">${rub(l.total)}</span>
      </div>
      <div><b>${esc(c.name)}</b>, ${esc(humanPhone(c.phone))}</div>
      <div class="muted">${c.delivery === 'delivery' ? `Доставка: ${esc(c.address)}` : 'Самовывоз'}, ${esc(c.date.split('-').reverse().join('.'))} ${esc(c.time)}</div>
      <details><summary>Состав и текст заказа</summary><pre>${esc(l.message)}</pre></details>
      <div class="row">
        <a class="btn btn-kok btn-small" href="tel:${esc(tel)}">Позвонить</a>
        <button class="btn btn-ghost btn-small" type="button" data-lead="${l.id}" data-status="${l.status === 'new' ? 'done' : 'new'}">${l.status === 'new' ? 'Отметить обработанной' : 'Вернуть в новые'}</button>
      </div>
    </li>`;
  }).join('');
}

$('#leads').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-lead]');
  if (!b) return;
  b.disabled = true;
  await api('PUT', `/leads/${b.dataset.lead}`, { status: b.dataset.status });
  toast(b.dataset.status === 'done' ? 'Отмечено как обработанная' : 'Вернули в новые');
  loadLeads();
});

for (const b of $$('[data-lead-filter]')) {
  b.addEventListener('click', () => {
    state.leadFilter = b.dataset.leadFilter;
    for (const x of $$('[data-lead-filter]')) x.setAttribute('aria-pressed', String(x === b));
    loadLeads();
  });
}

function updateNewCount(n, maxId) {
  $('#new-count').textContent = n ? String(n) : '';
  document.title = n ? `(${n}) Заявки — Djuma Factory` : 'Админка — Djuma Factory';
  if (state.maxNewId && maxId > state.maxNewId) {
    beep();
    toast('Новая заявка!', 5000);
    if (state.view === 'leads') loadLeads();
  }
  state.maxNewId = Math.max(state.maxNewId, maxId);
}

// Звук: браузер разрешает его только после действия пользователя — поэтому тумблер
let audio;
const soundToggle = $('#sound');
soundToggle.checked = localStorage.getItem('df_admin_sound') === '1';
soundToggle.addEventListener('change', () => {
  localStorage.setItem('df_admin_sound', soundToggle.checked ? '1' : '0');
  if (soundToggle.checked) beep();
});
document.addEventListener('pointerdown', () => {
  if (soundToggle.checked && !audio) audio = new AudioContext();
}, { once: true });

function beep() {
  if (!soundToggle.checked) return;
  try {
    audio ??= new AudioContext();
    const t = audio.currentTime;
    for (const [i, f] of [[0, 880], [1, 1320]]) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.3, t + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.16);
      o.connect(g).connect(audio.destination);
      o.start(t + i * 0.18);
      o.stop(t + i * 0.18 + 0.17);
    }
  } catch { /* без звука */ }
}

async function poll() {
  try {
    const data = await api('GET', `/leads?status=new&after=${state.maxNewId}`);
    updateNewCount(data.new_count, data.max_new_id);
  } catch { /* сеть пропала — попробуем через 20 с */ }
}

// ================= ТОВАРЫ =================
async function loadCategoriesData() {
  state.categories = (await api('GET', '/categories')).categories;
  const sel = $('#p-cat');
  const cur = sel.value;
  sel.innerHTML = `<option value="">Все категории</option>${state.categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}`;
  sel.value = cur;
}

async function loadProducts() {
  await loadCategoriesData();
  state.products = (await api('GET', '/products')).products;
  renderProducts();
}

function thumb(p) {
  const cat = state.categories.find((c) => c.id === p.category_id);
  const im = p.images?.[0];
  return im ? `<img src="${esc(im.url_sm || im.url)}" alt="" loading="lazy">` : artFor(p, cat);
}

function renderProducts() {
  const q = $('#p-search').value.trim().toLowerCase();
  const catId = Number($('#p-cat').value) || 0;
  const onlyOff = $('#p-off').checked;
  const filtered = Boolean(q || onlyOff);
  const groups = state.categories.filter((c) => !catId || c.id === catId).map((c) => {
    const items = state.products.filter((p) => p.category_id === c.id
      && (!q || p.name.toLowerCase().includes(q)) && (!onlyOff || !p.is_available));
    if (!items.length) return '';
    return `<h2 class="group-title">${esc(c.name)} <span class="muted">${SECTIONS[c.section]}</span></h2>
      <ul class="rows" data-sortable="products">${items.map((p) => `<li class="item-row${p.is_available ? '' : ' is-off'}" data-id="${p.id}">
        ${filtered ? '<span></span>' : `<button class="handle" type="button" data-handle aria-label="Переместить: ${esc(p.name)}">⠿</button>`}
        <div class="thumb">${thumb(p)}</div>
        <div><div class="row-name">${esc(p.name)}${p.is_visible ? '' : ' <span class="tag">скрыт</span>'}${p.is_hit ? ' <span class="tag">хит</span>' : ''}</div>
          <div class="row-meta">${rub(p.price)}${p.weight ? `, ${esc(p.weight)}` : ''}</div></div>
        <div class="row-actions">
          <label class="switch" title="Есть сегодня"><input type="checkbox" data-avail ${p.is_available ? 'checked' : ''}><span class="visually-hidden">Есть сегодня: ${esc(p.name)}</span></label>
          <button class="btn btn-ghost btn-small" type="button" data-edit>Изменить</button>
          <a class="btn btn-ghost btn-small" href="/product.html?id=${encodeURIComponent(p.slug)}" target="_blank">На сайте</a>
          <button class="btn btn-ghost btn-small" type="button" data-dup>Копия</button>
          <button class="btn btn-ghost btn-small" type="button" data-del aria-label="Удалить: ${esc(p.name)}">Удалить</button>
        </div>
      </li>`).join('')}</ul>`;
  }).join('');
  $('#products').innerHTML = groups || '<div class="empty"><p>Ничего не нашлось.</p></div>';
}

for (const id of ['#p-search', '#p-cat', '#p-off']) $(id).addEventListener('input', renderProducts);

$('#products').addEventListener('click', async (e) => {
  const row = e.target.closest('[data-id]');
  if (!row) return;
  const p = state.products.find((x) => x.id === Number(row.dataset.id));
  if (e.target.closest('[data-edit]')) openProduct(p);
  if (e.target.closest('[data-dup]')) {
    const copy = await api('POST', `/products/${p.id}/duplicate`);
    toast('Создали копию — она скрыта с сайта, пока вы её не отредактируете');
    await loadProducts();
    openProduct(state.products.find((x) => x.id === copy.id));
  }
  if (e.target.closest('[data-del]')) {
    if (!(await confirmAction(`Удалить «${p.name}»? Фото тоже удалятся. Это нельзя отменить.`))) return;
    await api('DELETE', `/products/${p.id}`);
    toast('Товар удалён');
    loadProducts();
  }
});

// Стоп-лист одним касанием
$('#products').addEventListener('change', async (e) => {
  if (!e.target.matches('[data-avail]')) return;
  const row = e.target.closest('[data-id]');
  const id = Number(row.dataset.id);
  const on = e.target.checked;
  try {
    await api('PUT', `/products/${id}`, { patch: true, is_available: on });
    const p = state.products.find((x) => x.id === id);
    p.is_available = on;
    row.classList.toggle('is-off', !on);
    toast(on ? `«${p.name}» снова в продаже` : `«${p.name}» в стоп-листе: на сайте «Сегодня нет»`);
  } catch (ex) {
    e.target.checked = !on;
    toast(ex.message);
  }
});

// ---------- сортировка перетаскиванием (мышь, палец, клавиатура) ----------
function enableSorting(container, onSave) {
  let dragging = null;
  container.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('[data-handle]');
    if (!h) return;
    e.preventDefault();
    dragging = h.closest('li');
    dragging.classList.add('is-dragging');
    h.setPointerCapture(e.pointerId);
  });
  container.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const list = dragging.parentElement;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('li[data-id]');
    if (!over || over === dragging || over.parentElement !== list) return;
    const r = over.getBoundingClientRect();
    list.insertBefore(dragging, e.clientY < r.top + r.height / 2 ? over : over.nextSibling);
  });
  const end = () => {
    if (!dragging) return;
    const list = dragging.parentElement;
    dragging.classList.remove('is-dragging');
    dragging = null;
    onSave(list);
  };
  container.addEventListener('pointerup', end);
  container.addEventListener('pointercancel', end);
  container.addEventListener('keydown', (e) => {
    const h = e.target.closest('[data-handle]');
    if (!h || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const li = h.closest('li');
    const sib = e.key === 'ArrowUp' ? li.previousElementSibling : li.nextElementSibling;
    if (!sib) return;
    li.parentElement.insertBefore(li, e.key === 'ArrowUp' ? sib : sib.nextSibling);
    h.focus();
    onSave(li.parentElement);
  });
}

enableSorting($('#products'), async (list) => {
  const ids = $$('li[data-id]', list).map((li) => Number(li.dataset.id));
  await api('PUT', '/products/order', { ids });
  toast('Порядок сохранён');
});

// ---------- редактор товара ----------
let editing = null; // { product, images }

function optionCard(o = { label: '', type: 'select', required: true, choices: [] }) {
  const choices = (o.choices || []).map((c) => `${c.label}${c.delta ? ` = ${c.delta / 100}` : ''}`).join('\n');
  return `<div class="opt-card" data-opt data-key="${esc(o.key || '')}">
    <div class="grid-2">
      <div class="field"><label>Название опции</label><input name="o-label" value="${esc(o.label)}" placeholder="Вес, Начинка, Надпись"></div>
      <div class="field"><label>Тип</label><select class="input" name="o-type">
        <option value="select" ${o.type !== 'text' ? 'selected' : ''}>Выбор из вариантов</option>
        <option value="text" ${o.type === 'text' ? 'selected' : ''}>Текст от покупателя</option></select></div>
    </div>
    <div class="field" data-for="select" ${o.type === 'text' ? 'hidden' : ''}><label>Варианты — каждый с новой строки</label>
      <textarea name="o-choices" rows="4" placeholder="1,5 кг&#10;2 кг = 1500&#10;3 кг = 4500">${esc(choices)}</textarea>
      <span class="hint">«= 1500» — доплата в рублях к базовой цене. Первый вариант выбран по умолчанию.</span></div>
    <div class="field" data-for="text" ${o.type === 'text' ? '' : 'hidden'}><label>Максимум символов</label><input name="o-max" type="number" min="1" max="200" value="${o.max || 40}"></div>
    <div class="row"><label class="check"><input type="checkbox" name="o-required" ${o.required ? 'checked' : ''}> Обязательно выбрать</label>
      <button class="link-btn" type="button" data-opt-remove>Убрать опцию</button></div>
  </div>`;
}

function readOptions(form) {
  return $$('[data-opt]', form).map((card) => {
    const type = $('[name=o-type]', card).value;
    const o = { key: card.dataset.key, label: $('[name=o-label]', card).value.trim(), type, required: $('[name=o-required]', card).checked };
    if (type === 'text') o.max = Number($('[name=o-max]', card).value) || 40;
    else o.choices = $('[name=o-choices]', card).value.split('\n').map((line) => {
      const [label, delta] = line.split(/=|\+(?=\s*\d)/);
      return { label: (label || '').trim(), delta: Math.round((parseFloat(String(delta || '0').replace(',', '.').replace(/\s/g, '')) || 0) * 100) };
    }).filter((c) => c.label);
    return o;
  }).filter((o) => o.label);
}

function renderPhotos() {
  const list = $('#photos');
  list.innerHTML = editing.images.map((im, i) => im.uploading
    ? `<li class="uploading">Загрузка…</li>`
    : `<li class="${i === 0 ? 'first' : ''}"><img src="${esc(im.url_sm || im.url)}" alt="Фото ${i + 1}">
        <div class="photo-actions">${i > 0 ? `<button type="button" data-photo-first="${i}" aria-label="Сделать главным">★</button>` : '<span></span>'}
        <button type="button" data-photo-del="${i}" aria-label="Убрать фото ${i + 1}">✕</button></div></li>`).join('');
}

async function uploadFiles(files) {
  for (const file of files) {
    const slot = { uploading: true };
    editing.images.push(slot);
    renderPhotos();
    try {
      const { large, small } = await compressImage(file);
      const big = await api('POST', '/upload', large.blob);
      const sm = await api('POST', '/upload', small.blob);
      Object.assign(slot, { uploading: false, url: big.url, path: big.path, url_sm: sm.url, path_sm: sm.path, w: large.w, h: large.h });
    } catch (ex) {
      editing.images.splice(editing.images.indexOf(slot), 1);
      toast(`Фото не загрузилось: ${ex.message}`, 5000);
    }
    renderPhotos();
  }
}

function openProduct(p) {
  const isNew = !p;
  p ??= { name: '', slug: '', category_id: Number($('#p-cat').value) || state.categories[0]?.id, description: '', composition: '', weight: '', price: 0, images: [], options: [], is_available: true, is_visible: true, is_hit: false, lead_time_hours: 0 };
  editing = { product: p, images: (p.images || []).map((im) => ({ ...im })) };
  const form = $('#product-form');
  form.innerHTML = `<div class="drawer-head"><h2 id="pd-title">${isNew ? 'Новый товар' : 'Товар'}</h2>
      <button class="icon-btn" type="button" data-close aria-label="Закрыть">✕</button></div>
    <div class="drawer-body">
      <div class="field"><label for="pf-name">Название</label><input id="pf-name" name="name" required value="${esc(p.name)}"><span class="error-text" id="pe-name"></span></div>
      <div class="grid-2">
        <div class="field"><label for="pf-cat">Категория</label><select class="input" id="pf-cat" name="category_id">${state.categories.map((c) => `<option value="${c.id}" ${c.id === p.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="pf-price">Цена, ₽</label><input id="pf-price" name="price" type="number" min="0" step="1" inputmode="numeric" value="${p.price / 100}"><span class="error-text" id="pe-price"></span></div>
        <div class="field"><label for="pf-weight">Вес / размер</label><input id="pf-weight" name="weight" value="${esc(p.weight)}" placeholder="1 кг, 5 шт., 30 см"></div>
        <div class="field"><label for="pf-lead">Предзаказ, часов</label><input id="pf-lead" name="lead_time_hours" type="number" min="0" step="1" value="${p.lead_time_hours}"><span class="hint">0 — есть сразу, 72 — за 3 дня</span></div>
      </div>
      <div class="toggles">
        <label class="switch"><input type="checkbox" name="is_available" ${p.is_available ? 'checked' : ''}> Есть сегодня</label>
        <label class="switch"><input type="checkbox" name="is_visible" ${p.is_visible ? 'checked' : ''}> Показывать на сайте</label>
        <label class="switch"><input type="checkbox" name="is_hit" ${p.is_hit ? 'checked' : ''}> Хит</label>
      </div>
      <div class="field"><span class="label">Фото</span>
        <div class="dropzone" id="dropzone">
          <p>Перетащите фото сюда или</p>
          <div class="row"><button class="btn btn-kok btn-small" type="button" data-pick="cam">Снять на камеру</button>
            <button class="btn btn-ghost btn-small" type="button" data-pick="files">Выбрать файлы</button></div>
          <span class="hint">Сожмём до 1600 px перед отправкой. Лучше вертикальные 4:5.</span>
          <input type="file" accept="image/*" capture="environment" id="pick-cam" hidden>
          <input type="file" accept="image/*" multiple id="pick-files" hidden>
        </div>
        <ul class="photos" id="photos"></ul>
      </div>
      <div class="field"><label for="pf-desc">Описание</label><textarea id="pf-desc" name="description" rows="3">${esc(p.description)}</textarea></div>
      <div class="field"><label for="pf-comp">Состав</label><textarea id="pf-comp" name="composition" rows="2">${esc(p.composition)}</textarea></div>
      <div class="field"><span class="label">Опции (вес торта, начинка, надпись)</span>
        <div class="stack" id="options">${(p.options || []).map(optionCard).join('')}</div>
        <button class="btn btn-ghost btn-small" type="button" id="add-option">Добавить опцию</button></div>
      <details><summary class="link-btn">Адрес страницы (slug)</summary>
        <div class="field"><input name="slug" value="${esc(p.slug)}" placeholder="Заполнится из названия"><span class="hint">Латиница и дефисы. Если поменять — старая ссылка перестанет работать.</span><span class="error-text" id="pe-slug"></span></div></details>
      <p class="error-text" id="pe-form" role="alert"></p>
    </div>
    <div class="drawer-foot">
      <button class="btn btn-kok" type="submit" value="save">Сохранить</button>
      <button class="btn btn-ghost" type="button" data-close>Отмена</button>
    </div>`;
  renderPhotos();
  $('#product-dialog').showModal();
}

const productDialog = $('#product-dialog');
productDialog.addEventListener('click', (e) => {
  const form = $('#product-form');
  if (e.target.closest('[data-close]')) productDialog.close();
  const pick = e.target.closest('[data-pick]');
  if (pick) $(`#pick-${pick.dataset.pick}`).click();
  if (e.target.id === 'add-option') $('#options').insertAdjacentHTML('beforeend', optionCard());
  if (e.target.closest('[data-opt-remove]')) e.target.closest('[data-opt]').remove();
  const first = e.target.closest('[data-photo-first]');
  if (first) {
    const [im] = editing.images.splice(Number(first.dataset.photoFirst), 1);
    editing.images.unshift(im);
    renderPhotos();
  }
  const del = e.target.closest('[data-photo-del]');
  if (del) {
    editing.images.splice(Number(del.dataset.photoDel), 1);
    renderPhotos();
  }
  void form;
});
productDialog.addEventListener('change', (e) => {
  if (e.target.matches('#pick-cam, #pick-files')) {
    uploadFiles([...e.target.files]);
    e.target.value = '';
  }
  if (e.target.name === 'o-type') {
    const card = e.target.closest('[data-opt]');
    $('[data-for=select]', card).hidden = e.target.value === 'text';
    $('[data-for=text]', card).hidden = e.target.value !== 'text';
  }
});
productDialog.addEventListener('dragover', (e) => {
  if (!e.target.closest('#dropzone')) return;
  e.preventDefault();
  $('#dropzone').classList.add('is-over');
});
productDialog.addEventListener('dragleave', (e) => e.target.closest('#dropzone')?.classList.remove('is-over'));
productDialog.addEventListener('drop', (e) => {
  if (!e.target.closest('#dropzone')) return;
  e.preventDefault();
  $('#dropzone').classList.remove('is-over');
  uploadFiles([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/')));
});

$('#product-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  if (editing.images.some((im) => im.uploading)) return toast('Подождите, фото ещё загружаются');
  const fd = new FormData(form);
  const body = {
    name: fd.get('name'),
    slug: fd.get('slug'),
    category_id: Number(fd.get('category_id')),
    price: Math.round(Number(fd.get('price')) * 100),
    weight: fd.get('weight'),
    lead_time_hours: Number(fd.get('lead_time_hours')) || 0,
    description: fd.get('description'),
    composition: fd.get('composition'),
    is_available: fd.get('is_available') === 'on',
    is_visible: fd.get('is_visible') === 'on',
    is_hit: fd.get('is_hit') === 'on',
    images: editing.images,
    options: readOptions(form),
  };
  for (const el of $$('.error-text', form)) el.textContent = '';
  try {
    if (editing.product.id) await api('PUT', `/products/${editing.product.id}`, body);
    else await api('POST', '/products', body);
    productDialog.close();
    toast('Сохранено. На сайте — в течение минуты');
    loadProducts();
  } catch (ex) {
    const errors = ex.data?.errors || {};
    for (const [k, v] of Object.entries(errors)) ($(`#pe-${k}`) || $('#pe-form')).textContent = v;
    if (!Object.keys(errors).length) $('#pe-form').textContent = ex.message;
  }
});

$('#add-product').addEventListener('click', () => openProduct(null));

// ================= КАТЕГОРИИ =================
async function loadCategories() {
  await loadCategoriesData();
  renderCategories();
}

function renderCategories() {
  $('#categories').innerHTML = Object.entries(SECTIONS).map(([sec, name]) => {
    const cats = state.categories.filter((c) => c.section === sec);
    return `<h2 class="group-title">${name}</h2><ul class="rows" data-sortable="categories">${cats.map((c) => `<li class="item-row cat-row${c.is_visible ? '' : ' is-off'}" data-id="${c.id}">
      <button class="handle" type="button" data-handle aria-label="Переместить: ${esc(c.name)}">⠿</button>
      <div><div class="row-name">${esc(c.name)}</div><div class="row-meta">${c.products_count} товаров${c.is_visible ? '' : ', скрыта'}</div></div>
      <div class="row-actions">
        <a class="btn btn-ghost btn-small" href="/catalog.html?cat=${encodeURIComponent(c.slug)}" target="_blank">На сайте</a>
        <button class="btn btn-ghost btn-small" type="button" data-cedit>Изменить</button>
        <button class="btn btn-ghost btn-small" type="button" data-cdel>Удалить</button>
      </div></li>`).join('')}</ul>`;
  }).join('');
}

enableSorting($('#categories'), async (list) => {
  // Порядок общий: собираем обе секции подряд
  const ids = $$('#categories li[data-id]').map((li) => Number(li.dataset.id));
  await api('PUT', '/categories/order', { ids });
  toast('Порядок сохранён');
  void list;
});

$('#categories').addEventListener('click', async (e) => {
  const row = e.target.closest('[data-id]');
  if (!row) return;
  const c = state.categories.find((x) => x.id === Number(row.dataset.id));
  if (e.target.closest('[data-cedit]')) openCategory(c);
  if (e.target.closest('[data-cdel]')) {
    if (!(await confirmAction(`Удалить категорию «${c.name}»?`))) return;
    try {
      await api('DELETE', `/categories/${c.id}`);
      toast('Категория удалена');
      loadCategories();
    } catch (ex) {
      toast(ex.message, 5000);
    }
  }
});

function openCategory(c) {
  const isNew = !c;
  c ??= { name: '', slug: '', section: 'confectionery', description: '', is_visible: true };
  const form = $('#category-form');
  form.dataset.id = c.id || '';
  form.innerHTML = `<div class="drawer-head"><h2 id="cd-title">${isNew ? 'Новая категория' : 'Категория'}</h2><button class="icon-btn" type="button" data-close aria-label="Закрыть">✕</button></div>
    <div class="drawer-body">
      <div class="field"><label for="cf-name">Название</label><input id="cf-name" name="name" value="${esc(c.name)}" required><span class="error-text" id="ce-name"></span></div>
      <fieldset class="field"><legend>Раздел</legend><div class="segmented">
        <label><input type="radio" name="section" value="confectionery" ${c.section !== 'kitchen' ? 'checked' : ''}>Кондитерская</label>
        <label><input type="radio" name="section" value="kitchen" ${c.section === 'kitchen' ? 'checked' : ''}>Кухня чайханы</label></div></fieldset>
      <div class="field"><label for="cf-desc">Подзаголовок</label><input id="cf-desc" name="description" value="${esc(c.description)}"></div>
      <label class="switch"><input type="checkbox" name="is_visible" ${c.is_visible ? 'checked' : ''}> Показывать на сайте</label>
      <div class="field"><label for="cf-slug">Адрес (slug)</label><input id="cf-slug" name="slug" value="${esc(c.slug)}" placeholder="Заполнится из названия"></div>
      <p class="error-text" id="ce-form" role="alert"></p>
    </div>
    <div class="drawer-foot"><button class="btn btn-kok" type="submit">Сохранить</button><button class="btn btn-ghost" type="button" data-close>Отмена</button></div>`;
  $('#category-dialog').showModal();
}

$('#category-dialog').addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) $('#category-dialog').close();
});
$('#category-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const body = { name: fd.get('name'), slug: fd.get('slug'), section: fd.get('section'), description: fd.get('description'), is_visible: fd.get('is_visible') === 'on' };
  try {
    if (form.dataset.id) await api('PUT', `/categories/${form.dataset.id}`, body);
    else await api('POST', '/categories', body);
    $('#category-dialog').close();
    toast('Сохранено');
    loadCategories();
  } catch (ex) {
    $('#ce-form').textContent = ex.data?.errors ? Object.values(ex.data.errors).join('. ') : ex.message;
  }
});
$('#add-category').addEventListener('click', () => openCategory(null));

// ================= НАСТРОЙКИ =================
function pointFields(p = {}, i = 0) {
  return `<div class="opt-card" data-point>
    <div class="grid-2">
      <div class="field"><label>Название</label><input name="pt-name" value="${esc(p.name)}" placeholder="Чайхана «Ассорти»"></div>
      <div class="field"><label>Часы</label><input name="pt-hours" value="${esc(p.hours)}" placeholder="Ежедневно 10:00–22:00"></div>
    </div>
    <div class="field"><label>Адрес</label><input name="pt-address" value="${esc(p.address)}"></div>
    <div class="grid-2">
      <div class="field"><label>Широта</label><input name="pt-lat" inputmode="decimal" value="${p.lat ?? ''}" placeholder="55.7940"></div>
      <div class="field"><label>Долгота</label><input name="pt-lon" inputmode="decimal" value="${p.lon ?? ''}" placeholder="37.5874"></div>
    </div>
    <span class="hint">Координаты — для карты: в Яндекс Картах нажмите на точку и скопируйте числа.</span>
    ${i > 0 ? '<button class="link-btn" type="button" data-point-remove>Убрать точку</button>' : ''}
  </div>`;
}

async function loadSettings() {
  const s = await api('GET', '/settings');
  state.settings = s;
  const ch = s.channels || {};
  $('#settings-form').innerHTML = `
    <fieldset><legend>Контакты</legend>
      <div class="grid-2">
        <div class="field"><label for="s-phone">Телефон на сайте</label><input id="s-phone" name="phone" value="${esc(s.phone)}"></div>
        <div class="field"><label for="s-insta">Instagram, без @</label><input id="s-insta" name="instagram" value="${esc(s.instagram)}"></div>
      </div>
      <div class="field"><label for="s-hours">Часы работы (подвал сайта)</label><input id="s-hours" name="hours" value="${esc(s.hours)}"></div>
    </fieldset>
    <fieldset><legend>Куда приходят заказы</legend>
      <p class="hint">WhatsApp в России работает только через VPN — включите хотя бы ещё один канал. «Позвонить» на сайте есть всегда.</p>
      <label class="switch"><input type="checkbox" name="ch-whatsapp" ${ch.whatsapp ? 'checked' : ''}> WhatsApp</label>
      <div class="field"><label for="s-wa">Номер WhatsApp, только цифры</label><input id="s-wa" name="whatsapp" inputmode="numeric" value="${esc(s.whatsapp)}" placeholder="79773518115"><span class="error-text" id="se-whatsapp"></span></div>
      <label class="switch"><input type="checkbox" name="ch-telegram" ${ch.telegram ? 'checked' : ''}> Telegram</label>
      <div class="field"><label for="s-tg">Telegram username, без @</label><input id="s-tg" name="telegram" value="${esc(s.telegram)}" placeholder="djuma_factory"><span class="error-text" id="se-telegram"></span></div>
      <label class="switch"><input type="checkbox" name="ch-max" ${ch.max ? 'checked' : ''}> MAX</label>
      <div class="field"><label for="s-max">Ссылка на чат в MAX</label><input id="s-max" name="max_url" value="${esc(s.max_url)}" placeholder="https://max.ru/..."><span class="error-text" id="se-max_url"></span></div>
      <fieldset class="field"><legend>Основной канал (первым в списке)</legend><div class="segmented">
        ${Object.entries(CHANNELS).map(([k, v]) => `<label><input type="radio" name="primary_channel" value="${k}" ${s.primary_channel === k ? 'checked' : ''}>${v}</label>`).join('')}
      </div><span class="error-text" id="se-primary_channel"></span></fieldset>
    </fieldset>
    <fieldset><legend>Точки самовывоза</legend>
      <div class="stack" id="points-edit">${(s.points?.length ? s.points : [{}]).map(pointFields).join('')}</div>
      <button class="btn btn-ghost btn-small" type="button" id="add-point">Добавить точку</button>
      <div class="field"><label for="s-pickup">Подсказка про самовывоз</label><input id="s-pickup" name="pickup_note" value="${esc(s.pickup_note)}"></div>
    </fieldset>
    <fieldset><legend>Заказ и доставка</legend>
      <div class="field"><label for="s-min">Минимальная сумма заказа, ₽ (0 — без минимума)</label><input id="s-min" name="min_order" type="number" min="0" step="50" value="${(s.min_order || 0) / 100}"></div>
      <label class="switch"><input type="checkbox" name="delivery_enabled" ${s.delivery?.enabled ? 'checked' : ''}> Есть доставка</label>
      <div class="field"><label for="s-dnote">Условия доставки</label><input id="s-dnote" name="delivery_note" value="${esc(s.delivery?.note)}"></div>
    </fieldset>
    <div class="save-bar"><button class="btn btn-kok" type="submit">Сохранить настройки</button><span class="error-text" id="se-form" role="alert"></span></div>`;
}

$('#settings-form').addEventListener('click', (e) => {
  if (e.target.id === 'add-point') $('#points-edit').insertAdjacentHTML('beforeend', pointFields({}, 1));
  if (e.target.closest('[data-point-remove]')) e.target.closest('[data-point]').remove();
});

$('#settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const body = {
    phone: fd.get('phone'),
    instagram: fd.get('instagram'),
    hours: fd.get('hours'),
    whatsapp: fd.get('whatsapp'),
    telegram: fd.get('telegram'),
    max_url: fd.get('max_url'),
    channels: { whatsapp: fd.get('ch-whatsapp') === 'on', telegram: fd.get('ch-telegram') === 'on', max: fd.get('ch-max') === 'on' },
    primary_channel: fd.get('primary_channel'),
    points: $$('[data-point]', form).map((el) => ({
      name: $('[name=pt-name]', el).value, address: $('[name=pt-address]', el).value, hours: $('[name=pt-hours]', el).value,
      lat: parseFloat($('[name=pt-lat]', el).value.replace(',', '.')), lon: parseFloat($('[name=pt-lon]', el).value.replace(',', '.')),
    })),
    pickup_note: fd.get('pickup_note'),
    min_order: Math.round(Number(fd.get('min_order')) * 100),
    delivery: { enabled: fd.get('delivery_enabled') === 'on', note: fd.get('delivery_note') },
  };
  for (const el of $$('.error-text', form)) el.textContent = '';
  try {
    await api('PUT', '/settings', body);
    toast('Настройки сохранены');
  } catch (ex) {
    const errors = ex.data?.errors || {};
    for (const [k, v] of Object.entries(errors)) ($(`#se-${k}`) || $('#se-form')).textContent = v;
    $('#se-form').textContent = ex.message;
  }
});

// ---------- старт ----------
let pollTimer;
async function start() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  route();
  clearInterval(pollTimer);
  pollTimer = setInterval(poll, 20_000);
}

(async () => {
  const { authed } = await fetch('/api/admin/me', { credentials: 'same-origin' }).then((r) => r.json()).catch(() => ({ authed: false }));
  if (authed) start();
  else showLogin();
})();
