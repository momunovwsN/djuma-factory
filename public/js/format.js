// Общие форматтеры — используются и витриной, и сервером (Node импортирует этот же файл).
const nf = new Intl.NumberFormat('ru-RU');

/** копейки -> «1 900 ₽» (обычные пробелы — текст уходит в мессенджер) */
export function rub(kopecks) {
  return `${nf.format(Math.round(kopecks / 100)).replace(/ | /g, ' ')} ₽`;
}

export const orderNumber = (id) => String(id).padStart(4, '0');

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** '2026-12-14' + '18:00' -> «14 декабря, 18:00» */
export function humanDate(date, time) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  const d = m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : '';
  return [d, time].filter(Boolean).join(', ');
}

/** 79773518115 -> «+7 977 351-81-15» */
export function humanPhone(digits) {
  const d = String(digits).replace(/\D/g, '');
  if (d.length !== 11) return String(digits);
  return `+${d[0]} ${d.slice(1, 4)} ${d.slice(4, 7)}-${d.slice(7, 9)}-${d.slice(9, 11)}`;
}

/** Цена одной позиции с учётом выбранных опций (delta в копейках) */
export function unitPrice(product, chosen = {}) {
  let price = product.price;
  for (const opt of product.options || []) {
    if (opt.type !== 'select') continue;
    const choice = (opt.choices || []).find((c) => c.label === chosen[opt.key]);
    if (choice) price += choice.delta || 0;
  }
  return price;
}
