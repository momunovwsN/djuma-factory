// Словарь строк интерфейса. Сейчас русский; кыргызский добавляется ключами в `ky`
// (пустые ключи берутся из русского). Язык выбирается по <html lang>.
const dict = {
  ru: {
    add: 'Добавить',
    addToCart: 'Добавить в корзину',
    added: 'Добавили в корзину',
    toCart: 'Перейти в корзину',
    outToday: 'Сегодня нет',
    hit: 'Хит',
    from: 'от',
    nothingFound: 'Ничего не нашли. Попробуйте другое слово или уберите фильтр «Есть сегодня».',
    loadError: 'Каталог не загрузился. Проверьте интернет или позвоните нам.',
    cartEmpty: 'В корзине пока пусто',
    leadTime: (h) => (h >= 24 ? `Предзаказ за ${Math.round(h / 24)} ${plural(Math.round(h / 24), 'день', 'дня', 'дней')}` : `Готовим за ${h} ${plural(h, 'час', 'часа', 'часов')}`),
    readyToday: 'Есть сегодня',
    copied: 'Текст заказа скопирован — вставьте его в чат',
    copyFailed: 'Не получилось скопировать — выделите текст ниже и скопируйте вручную',
    remove: 'Убрать',
  },
  ky: {
    // Пример: add: 'Кошуу',
  },
};

const lang = document.documentElement.lang === 'ky' ? 'ky' : 'ru';

export function t(key, ...args) {
  const v = dict[lang][key] ?? dict.ru[key] ?? key;
  return typeof v === 'function' ? v(...args) : v;
}

export function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
