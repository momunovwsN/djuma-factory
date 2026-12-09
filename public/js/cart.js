// Корзина + форма + отправка: валидация -> POST /api/lead -> открытие мессенджера -> экран «Заказ отправлен».
import { getCatalog, getSettings, postLead } from './api.js';
import { cart } from './store.js';
import { $, $$, esc, toast, imageMarkup } from './ui.js';
import { rub, unitPrice, orderNumber, humanPhone } from './format.js';
import { buildOrderText } from './order-text.js';
import { availableChannels, channelUrl, needsCopy, copyText, telLink, CHANNEL_INFO } from './messenger.js';
import { WA_MAX_ENCODED } from './config.js';
import { t } from './i18n.js';

const root = $('#cart-root');
let catalog;
let settings;
let formState = {}; // сохраняем введённое при перерисовке

// ---------- позиции ----------
function resolveLines() {
  const lines = cart.lines();
  const missing = [];
  const rows = [];
  for (const l of lines) {
    const p = catalog.byId.get(l.id);
    if (!p || !p.is_available) {
      missing.push(p?.name || 'Товар');
      cart.remove(l.key);
      continue;
    }
    const options = (p.options || []).map((o) => ({ label: o.label, value: l.options?.[o.key] || '', type: o.type })).filter((o) => o.value);
    rows.push({ line: l, p, price: unitPrice(p, l.options), options });
  }
  return { rows, missing };
}

const total = (rows) => rows.reduce((s, r) => s + r.price * r.line.qty, 0);

function maxLead(rows) {
  return rows.reduce((m, r) => Math.max(m, r.p.lead_time_hours || 0), 0);
}

function localDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function timeSlots() {
  const out = [];
  for (let h = 10; h <= 21; h++) for (const m of ['00', '30']) out.push(`${String(h).padStart(2, '0')}:${m}`);
  return out;
}

// ---------- отрисовка ----------
function render(notice = '') {
  const { rows, missing } = resolveLines();
  const notes = [notice, missing.length ? `Сегодня нет: ${missing.map(esc).join(', ')} — убрали из корзины.` : ''].filter(Boolean);

  if (!rows.length) {
    root.innerHTML = `<h1 class="catalog-head">Корзина</h1>
      ${notes.map((n) => `<p class="notice is-warn">${n}</p>`).join('')}
      <div class="empty"><p>${t('cartEmpty')}. Загляните в каталог — торты, самса и горячее из чайханы.</p>
      <a class="btn" href="/catalog.html">Перейти в каталог</a></div>`;
    return;
  }

  const sum = total(rows);
  const min = settings.min_order || 0;
  const short = min && sum < min ? min - sum : 0;
  const lead = maxLead(rows);
  const minDate = localDate(new Date(Date.now() + lead * 3600_000));
  const channels = availableChannels(settings);
  const points = settings.points || [];
  const f = formState;

  root.innerHTML = `<h1 class="catalog-head">Корзина</h1>
  ${notes.map((n) => `<p class="notice is-warn" role="alert">${n}</p>`).join('')}
  <div class="cart-layout">
    <section aria-label="Позиции">
      <ul class="cart-list">${rows.map((r) => `<li class="cart-item">
        <div class="frame">${imageMarkup(r.p, catalog.categoryOf(r.p), { sizes: '72px' })}</div>
        <div><h3><a href="/product.html?id=${encodeURIComponent(r.p.slug)}">${esc(r.p.name)}</a></h3>
          ${r.options.length ? `<p class="opts">${r.options.map((o) => `${esc(o.label)}: ${o.type === 'text' ? `«${esc(o.value)}»` : esc(o.value)}`).join('<br>')}</p>` : ''}</div>
        <div class="line-bottom">
          <div class="qty" role="group" aria-label="Количество: ${esc(r.p.name)}">
            <button type="button" data-dec="${esc(r.line.key)}" aria-label="Меньше" ${r.line.qty <= 1 ? 'disabled' : ''}>−</button>
            <output>${r.line.qty}</output>
            <button type="button" data-inc="${esc(r.line.key)}" aria-label="Больше">+</button>
          </div>
          <span class="price">${rub(r.price * r.line.qty)}</span>
          <button type="button" class="link-btn" data-remove="${esc(r.line.key)}">${t('remove')}</button>
        </div>
      </li>`).join('')}</ul>
      <p class="cart-total"><span>Итого</span><span>${rub(sum)}</span></p>
      ${short ? `<p class="notice is-warn">Минимальный заказ — ${rub(min)}. Добавьте ещё на ${rub(short)}.</p>` : ''}
      ${lead ? `<p class="muted">В заказе есть позиции под предзаказ — ближайшая дата: ${minDate.split('-').reverse().join('.')}.</p>` : ''}
      <a class="link-btn" href="/catalog.html">Добавить ещё</a>
    </section>

    <form class="order-form" id="order" novalidate>
      <h2>Оформление</h2>
      <div class="field">
        <label for="f-name">Имя</label>
        <input id="f-name" name="name" autocomplete="name" required value="${esc(f.name || '')}" aria-describedby="e-name">
        <span class="error-text" id="e-name"></span>
      </div>
      <div class="field">
        <label for="f-phone">Телефон</label>
        <input id="f-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 (___) ___-__-__" required value="${esc(f.phone || '')}" aria-describedby="e-phone">
        <span class="error-text" id="e-phone"></span>
      </div>
      <fieldset>
        <legend>Как получить</legend>
        <div class="segmented">
          <label><input type="radio" name="delivery" value="pickup" ${f.delivery !== 'delivery' ? 'checked' : ''}>Самовывоз</label>
          ${settings.delivery?.enabled !== false ? `<label><input type="radio" name="delivery" value="delivery" ${f.delivery === 'delivery' ? 'checked' : ''}>Доставка</label>` : ''}
        </div>
        ${points.length > 1 ? `<select class="input" name="point" aria-label="Точка самовывоза">${points.map((p, i) => `<option value="${i}">${esc(p.name)}, ${esc(p.address)}</option>`).join('')}</select>` : ''}
        <p class="hint" id="pickup-hint">${esc(settings.pickup_note || (points[0] ? `${points[0].name}, ${points[0].address}` : ''))}</p>
      </fieldset>
      <div class="field address-field">
        <label for="f-address">Адрес доставки</label>
        <input id="f-address" name="address" autocomplete="street-address" value="${esc(f.address || '')}" aria-describedby="e-address a-hint">
        <span class="hint" id="a-hint">${esc(settings.delivery?.note || '')}</span>
        <span class="error-text" id="e-address"></span>
      </div>
      <div class="two">
        <div class="field">
          <label for="f-date">Дата</label>
          <input id="f-date" name="date" type="date" min="${minDate}" value="${esc(f.date && f.date >= minDate ? f.date : minDate)}" required aria-describedby="e-date">
          <span class="error-text" id="e-date"></span>
        </div>
        <div class="field">
          <label for="f-time">Время</label>
          <select id="f-time" name="time" class="input">${timeSlots().map((s) => `<option ${(f.time || '18:00') === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field">
        <label for="f-comment">Комментарий</label>
        <textarea id="f-comment" name="comment" maxlength="1000" placeholder="Декор, домофон, удобное время звонка">${esc(f.comment || '')}</textarea>
      </div>
      <div class="hp" aria-hidden="true"><label>Сайт <input name="website" tabindex="-1" autocomplete="off"></label></div>
      <fieldset>
        <legend>Куда отправить заказ</legend>
        <div class="channels">${channels.map((c, i) => `<label class="channel"><input type="radio" name="channel" value="${c}" ${(f.channel ? f.channel === c : i === 0) ? 'checked' : ''}>
          <span>${CHANNEL_INFO[c].name}${c === 'whatsapp' ? '*' : ''}<small>${CHANNEL_INFO[c].note}</small></span></label>`).join('')}</div>
      </fieldset>
      <div class="field">
        <label class="check"><input type="checkbox" name="consent" ${f.consent ? 'checked' : ''} aria-describedby="e-consent">
          <span>Согласен на обработку персональных данных по <a href="/privacy.html" target="_blank">политике конфиденциальности</a></span></label>
        <span class="error-text" id="e-consent"></span>
      </div>
      <p class="error-text" id="e-form" role="alert"></p>
      <button class="btn btn-block" type="submit" id="submit" ${short ? 'disabled' : ''}>${submitLabel(f.channel || channels[0])}</button>
      <p class="hint">Не хотите в мессенджер? Позвоните: <a href="${telLink(settings.phone)}">${esc(settings.phone)}</a></p>
    </form>
  </div>`;
}

function submitLabel(channel) {
  return {
    whatsapp: 'Отправить в WhatsApp',
    telegram: 'Отправить в Telegram',
    max: 'Отправить в MAX',
    phone: 'Оставить заявку — перезвоните мне',
  }[channel];
}

// ---------- маска телефона ----------
function phoneDigits(v) {
  let d = v.replace(/\D/g, '');
  if (d.startsWith('8')) d = `7${d.slice(1)}`;
  if (!d.startsWith('7')) d = `7${d}`;
  return d.slice(0, 11);
}
function maskPhone(v) {
  const d = phoneDigits(v).slice(1);
  let out = '+7';
  if (d.length) out += ` (${d.slice(0, 3)}`;
  if (d.length >= 3) out += ')';
  if (d.length > 3) out += ` ${d.slice(3, 6)}`;
  if (d.length > 6) out += `-${d.slice(6, 8)}`;
  if (d.length > 8) out += `-${d.slice(8, 10)}`;
  return out;
}

// ---------- форма ----------
function readForm(form) {
  const fd = new FormData(form);
  return {
    name: String(fd.get('name') || '').trim(),
    phone: String(fd.get('phone') || ''),
    delivery: fd.get('delivery') === 'delivery' ? 'delivery' : 'pickup',
    point: Number(fd.get('point') || 0),
    address: String(fd.get('address') || '').trim(),
    date: String(fd.get('date') || ''),
    time: String(fd.get('time') || ''),
    comment: String(fd.get('comment') || '').trim(),
    channel: String(fd.get('channel') || ''),
    consent: fd.get('consent') === 'on',
    website: String(fd.get('website') || ''),
  };
}

function showErrors(errors) {
  for (const el of $$('.error-text', root)) el.textContent = '';
  for (const el of $$('[aria-invalid]', root)) el.removeAttribute('aria-invalid');
  let first;
  for (const [k, msg] of Object.entries(errors)) {
    const slot = $(`#e-${k}`) || $('#e-form');
    slot.textContent = msg;
    const input = $(`[name="${k}"]`, root);
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      first ??= input;
    }
  }
  (first || $('#e-form'))?.focus?.();
}

function validate(v) {
  const e = {};
  if (v.name.length < 2) e.name = 'Напишите, как к вам обращаться';
  if (phoneDigits(v.phone).length !== 11) e.phone = 'Проверьте номер: нужно 10 цифр после +7';
  if (v.delivery === 'delivery' && v.address.length < 5) e.address = 'Укажите улицу и дом — курьеру нужен адрес';
  const min = $('#f-date').min;
  if (!v.date) e.date = 'Выберите дату';
  else if (v.date < min) e.date = `Ближайшая дата для этого заказа — ${min.split('-').reverse().join('.')}`;
  if (!v.consent) e.consent = 'Отметьте согласие — без него мы не можем принять заказ';
  return e;
}

async function submit(form) {
  const v = readForm(form);
  formState = v;
  const errors = validate(v);
  if (Object.keys(errors).length) return showErrors(errors);

  const btn = $('#submit');
  btn.disabled = true;
  btn.textContent = 'Сохраняем заказ…';

  // Сверяем цены с актуальным каталогом перед отправкой
  const before = resolveLines().rows.map((r) => `${r.p.id}:${r.price}:${r.line.qty}`).join();
  try {
    catalog = await getCatalog({ fresh: true });
  } catch { /* остаёмся на текущем */ }
  const { rows, missing } = resolveLines();
  const after = rows.map((r) => `${r.p.id}:${r.price}:${r.line.qty}`).join();
  if (missing.length || before !== after) {
    render('Цены или наличие обновились — проверьте заказ и нажмите «Отправить» ещё раз.');
    return;
  }

  try {
    const res = await postLead({
      items: rows.map((r) => ({ id: r.p.id, qty: r.line.qty, options: r.line.options })),
      customer: { ...v, phone: phoneDigits(v.phone) },
      channel: v.channel,
      consent: v.consent,
      website: v.website,
    });
    done(res, v.channel);
  } catch (err) {
    btn.disabled = false;
    btn.textContent = submitLabel(v.channel);
    if (err.status === 409 && err.data?.unavailable) {
      cart.removeIds(err.data.unavailable);
      return render(err.data.error);
    }
    if (err.status === 422 && err.data?.errors) return showErrors(err.data.errors);
    // Статическая версия (GitHub Pages): сервера нет — собираем заказ в браузере и сразу открываем чат
    if (catalog.fallback && (!err.status || err.status === 404 || err.status === 405)) {
      const point = settings.points?.[v.point] || settings.points?.[0];
      return done({
        id: Date.now() % 10000,
        items: rows.map((r) => ({ id: r.p.id, name: r.p.name, qty: r.line.qty, unit_price: r.price, options: r.options })),
        total: total(rows),
        customer: { ...v, phone: phoneDigits(v.phone) },
        pickupLabel: point ? `${point.name}, ${point.address}` : 'чайхана',
        local: true,
      }, v.channel);
    }
    showErrors({ form: `${err.message || 'Не получилось отправить'}. Попробуйте ещё раз или позвоните ${settings.phone}.` });
  }
}

// ---------- после отправки ----------
async function openChannel(channel, text) {
  const url = channelUrl(channel, settings, text);
  if (needsCopy(channel)) {
    const ok = await copyText(text);
    toast(ok ? t('copied') : t('copyFailed'), 6000);
  }
  if (channel === 'phone') return;
  window.open(url, '_blank', 'noopener');
}

function done(res, channel) {
  const lead = { id: res.id, items: res.items, total: res.total, customer: res.customer, pickupLabel: res.pickupLabel };
  const limit = channel === 'whatsapp' || channel === 'telegram' ? WA_MAX_ENCODED : Infinity;
  const text = buildOrderText(lead, limit);
  const fullText = buildOrderText(lead);
  const num = res.number || orderNumber(res.id);
  const name = CHANNEL_INFO[channel].name;

  root.innerHTML = `<section class="done" aria-labelledby="done-title">
    <h1 id="done-title">Заказ <span class="num">№ ${num}</span> ${res.local ? 'собран' : 'отправлен'}</h1>
    ${res.local
      ? (channel === 'phone'
        ? '<p>Позвоните нам и продиктуйте заказ — текст ниже.</p>'
        : `<p>${needsCopy(channel) ? `Текст заказа скопирован — вставьте его в чат ${name} и нажмите` : `Открыли ${name}* с готовым текстом — осталось нажать`} «Отправить», тогда заказ придёт нам. Если чат не открылся — кнопка ниже.</p>`)
      : channel === 'phone'
      ? `<p>Мы получили заявку и перезвоним на ${esc(humanPhone(res.customer.phone))}. Если срочно — звоните сами.</p>`
      : needsCopy(channel)
        ? `<p>Текст заказа скопирован. Вставьте его в чат ${name} и нажмите «Отправить». Заявка уже у нас — если чат не открылся, мы всё равно перезвоним.</p>`
        : `<p>Открыли ${name}* с готовым текстом — осталось нажать «Отправить». Заявка уже у нас: если ${name} не открылся, мы всё равно перезвоним.</p>`}
    <div class="row">
      ${channel === 'phone' ? '' : `<button class="btn" type="button" id="reopen">${needsCopy(channel) ? `Скопировать и открыть ${name}` : `Открыть ${name} ещё раз`}</button>`}
      <a class="btn btn-ghost" href="${telLink(settings.phone)}">Позвонить ${esc(settings.phone)}</a>
    </div>
    <details><summary>Текст заказа</summary><pre>${esc(fullText)}</pre></details>
    <button class="btn btn-kok" type="button" id="clear">Очистить корзину</button>
  </section>`;
  $('#reopen')?.addEventListener('click', () => openChannel(channel, text));
  $('#clear').addEventListener('click', () => {
    cart.clear();
    formState = {};
    location.href = '/catalog.html';
  });
  root.scrollIntoView({ block: 'start' });
  openChannel(channel, text);
}

// ---------- события ----------
root.addEventListener('click', (e) => {
  const inc = e.target.closest('[data-inc]');
  const dec = e.target.closest('[data-dec]');
  const rm = e.target.closest('[data-remove]');
  const keep = () => {
    const form = $('#order');
    if (form) formState = readForm(form);
  };
  if (inc || dec) {
    keep();
    const key = (inc || dec).dataset.inc || (inc || dec).dataset.dec;
    const line = cart.lines().find((l) => l.key === key);
    if (line) cart.setQty(key, line.qty + (inc ? 1 : -1));
  }
  if (rm) {
    keep();
    cart.remove(rm.dataset.remove);
  }
});
root.addEventListener('input', (e) => {
  if (e.target.name === 'phone') {
    const el = e.target;
    const atEnd = el.selectionStart === el.value.length;
    el.value = el.value ? maskPhone(el.value) : '';
    if (atEnd) el.setSelectionRange(el.value.length, el.value.length);
  }
});
root.addEventListener('change', (e) => {
  if (e.target.name === 'channel') $('#submit').textContent = submitLabel(e.target.value);
});
root.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(e.target);
});

async function init() {
  [catalog, settings] = await Promise.all([getCatalog({ fresh: true }), getSettings()]);
  render();
  // Изменения корзины в другой вкладке
  cart.subscribe(() => {
    if (!$('.done')) {
      const form = $('#order');
      if (form) formState = readForm(form);
      render();
    }
  });
}

init().catch(() => {
  root.innerHTML = `<h1 class="catalog-head">Корзина</h1><p class="notice is-warn">${t('loadError')}</p>`;
});
