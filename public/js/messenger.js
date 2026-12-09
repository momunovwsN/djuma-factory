// Каналы отправки заказа. WhatsApp в РФ работает только через VPN — поэтому каналов несколько,
// какие включены и какой основной, владелец решает в админке.
export const CHANNEL_INFO = {
  whatsapp: { name: 'WhatsApp', note: 'Текст заказа подставится сам. В России может работать только через VPN' },
  telegram: { name: 'Telegram', note: 'Скопируем текст заказа и откроем чат — останется вставить и отправить' },
  max: { name: 'MAX', note: 'Скопируем текст заказа и откроем чат — останется вставить и отправить' },
  phone: { name: 'Позвонить', note: 'Заявка сохранится, мы увидим её и перезвоним' },
};

/** Каналы, которые показываем покупателю: включённые + «Позвонить» (всегда), основной — первым */
export function availableChannels(settings) {
  const list = ['whatsapp', 'telegram', 'max'].filter((c) => settings.channels?.[c] && isConfigured(c, settings));
  list.push('phone');
  const primary = settings.primary_channel;
  return list.sort((a, b) => (a === primary ? -1 : b === primary ? 1 : 0));
}

function isConfigured(channel, s) {
  if (channel === 'whatsapp') return /^\d{11,15}$/.test(s.whatsapp || '');
  if (channel === 'telegram') return Boolean(s.telegram);
  if (channel === 'max') return /^https:\/\//.test(s.max_url || '');
  return true;
}

export const telLink = (phone) => `tel:+${String(phone).replace(/\D/g, '').replace(/^8/, '7')}`;

/** Ссылка, которую открываем после сохранения заявки */
export function channelUrl(channel, settings, text) {
  switch (channel) {
    case 'whatsapp':
      return `https://wa.me/${settings.whatsapp}?text=${encodeURIComponent(text)}`;
    case 'telegram':
      // t.me/<username>?text= — черновик сообщения; поддерживают не все клиенты,
      // поэтому текст ещё и копируем в буфер обмена
      return `https://t.me/${settings.telegram}?text=${encodeURIComponent(text)}`;
    case 'max':
      return settings.max_url;
    default:
      return telLink(settings.phone);
  }
}

export const needsCopy = (channel) => channel === 'telegram' || channel === 'max';

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Запасной путь для старых браузеров
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.className = 'visually-hidden';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch { /* нет */ }
    ta.remove();
    return ok;
  }
}
