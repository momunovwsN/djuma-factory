// Константы витрины. Контакты здесь — только запасные: настоящие приходят из /api/settings.
export const FALLBACK_SETTINGS = {
  phone: '+7 977 351-81-15',
  whatsapp: '79773518115',
  telegram: '',
  max_url: '',
  channels: { whatsapp: true, telegram: false, max: false },
  primary_channel: 'whatsapp',
  instagram: 'djuma_factory',
  points: [{ name: 'Чайхана «Ассорти»', address: 'Москва, м. Савёловская', hours: 'Ежедневно 10:00–22:00', lat: 55.794, lon: 37.5874 }],
  hours: 'Ежедневно 10:00–22:00',
  min_order: 0,
  delivery: { enabled: true, note: '' },
  pickup_note: '',
  ym_id: '',
};

export const CART_KEY = 'df_cart_v1';
export const CONSENT_KEY = 'df_cookie_consent';
// Ссылка wa.me с текстом: держим URL в разумных пределах для всех клиентов
export const WA_MAX_ENCODED = 1800;
export const SECTIONS = { confectionery: 'Кондитерская', kitchen: 'Кухня чайханы' };
