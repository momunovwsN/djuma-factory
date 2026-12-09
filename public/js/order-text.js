// Текст заказа для мессенджера. Общий для витрины и сервера.
import { rub, orderNumber, humanDate, humanPhone } from './format.js';

/**
 * @param {object} o
 * @param {number} o.id            номер заявки
 * @param {Array}  o.items         [{name, qty, unit_price, options:[{label, value, type}]}]
 * @param {number} o.total         копейки
 * @param {object} o.customer      {name, phone, delivery:'pickup'|'delivery', address, date, time, comment}
 * @param {string} o.pickupLabel   «чайхана «Ассорти», Савёловская»
 * @param {number} [maxEncoded]    лимит длины после encodeURIComponent (для ссылки wa.me)
 */
export function buildOrderText(o, maxEncoded = Infinity) {
  const lines = [`Здравствуйте! Заказ с сайта № ${orderNumber(o.id)}:`];
  o.items.forEach((it, i) => {
    lines.push(`${i + 1}. ${it.name} — ${it.qty} × ${rub(it.unit_price)}`);
    for (const opt of it.options || []) {
      if (!opt.value) continue;
      lines.push(`   ${opt.label}: ${opt.type === 'text' ? `«${opt.value}»` : opt.value}`);
    }
  });
  lines.push(`Итого: ${rub(o.total)}`);
  const c = o.customer;
  lines.push(c.delivery === 'delivery' ? `Доставка: ${c.address}` : `Самовывоз: ${o.pickupLabel}`);
  const when = humanDate(c.date, c.time);
  if (when) lines.push(`Дата: ${when}`);
  lines.push(`Имя: ${c.name} Телефон: ${humanPhone(c.phone)}`);

  const base = lines.join('\n');
  const comment = (c.comment || '').trim();
  if (!comment) return base;

  // Обрезаем комментарий, а не позиции
  const full = `${base}\nКомментарий: ${comment}`;
  if (encodeURIComponent(full).length <= maxEncoded) return full;
  let lo = 0;
  let hi = comment.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const t = `${base}\nКомментарий: ${comment.slice(0, mid)}…`;
    if (encodeURIComponent(t).length <= maxEncoded) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? `${base}\nКомментарий: ${comment.slice(0, lo)}…` : base;
}
