// Иллюстрации-плейсхолдеры 4:5 вместо фото, пока владелец не загрузил свои.
// Рисуем плоскими формами, как вырезанный войлок: торт в разрезе, пиала, самса и т. д.
const C = {
  kok: '#1e3a5f', uryuk: '#f0a33a', granat: '#b3264c', fist: '#9cbf8a', flour: '#fafaf7',
  sponge: '#f3d9a4', choco: '#5b3a2e', cream: '#fff6e6', honey: '#d9a04a', dough: '#f6e7c8',
  crust: '#e2a64f', rice: '#fbf6ea', carrot: '#e8812f', tomato: '#d9433c', nori: '#23302a',
  salmon: '#f29c7a', broth: '#e9b865', red: '#a8323e', green: '#6f9a5c',
};
const BG = { confectionery: '#e9edf1', kitchen: '#e5eddf' };

function hash(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
const pick = (arr, h, salt = 0) => arr[(h >>> salt) % arr.length];

const plate = (y = 430, rx = 150) => `<ellipse cx="200" cy="${y}" rx="${rx}" ry="${rx * 0.2}" fill="${C.flour}"/><ellipse cx="200" cy="${y - 4}" rx="${rx * 0.78}" ry="${rx * 0.14}" fill="none" stroke="${C.kok}" stroke-opacity=".12" stroke-width="3"/>`;

function layeredCake(h, { thin = false, glaze } = {}) {
  const top = 200;
  const bottom = 410;
  const sponge = pick([C.sponge, C.choco, C.red, C.sponge], h);
  const filling = pick([C.fist, C.granat, C.uryuk, C.cream], h, 3);
  const layers = thin ? 9 : 4;
  const lh = (bottom - top) / layers;
  let s = plate(430, 160);
  for (let i = 0; i < layers; i++) {
    const y = top + i * lh;
    const isCream = thin ? i % 2 === 1 : i % 2 === 1;
    const color = thin ? (isCream ? C.cream : C.honey) : (isCream ? filling : sponge);
    s += `<rect x="80" y="${y}" width="240" height="${lh + 1}" fill="${color}"/>`;
  }
  const g = glaze || (thin ? C.honey : pick([C.choco, C.granat, C.cream, C.fist], h, 5));
  s += `<path d="M76 ${top - 22}h248v34c-10 0-10 22-22 22s-12-16-24-16-10 28-24 28-12-22-26-22-12 14-26 14-12-30-26-30-12 18-26 18-12-14-26-14-12 26-24 26-10-20-24-20z" fill="${g}"/>`;
  if (!thin) {
    for (let i = 0; i < 5; i++) s += `<circle cx="${110 + i * 45}" cy="${top - 30}" r="12" fill="${pick([C.granat, C.uryuk, C.fist], h, i * 2)}"/>`;
  }
  return s;
}

function dome(h) {
  const g = pick([C.granat, C.uryuk, C.fist, C.choco], h);
  return `${plate(430, 150)}<path d="M80 420C80 300 130 220 200 220S320 300 320 420Z" fill="${g}"/>
    <path d="M120 330c10-50 40-80 80-84" stroke="#fff" stroke-opacity=".45" stroke-width="12" fill="none" stroke-linecap="round"/>
    <rect x="182" y="196" width="36" height="26" rx="6" fill="${C.choco}"/><circle cx="200" cy="190" r="11" fill="${C.fist}"/>`;
}

function bento(h) {
  const g = pick([C.fist, C.granat, C.uryuk, C.cream], h);
  return `<path d="M70 440l30-90h200l30 90z" fill="${C.flour}" opacity=".9"/>
    <rect x="110" y="270" width="180" height="140" rx="16" fill="${pick([C.sponge, C.choco, C.red], h, 3)}"/>
    <rect x="110" y="300" width="180" height="14" fill="${C.cream}"/><rect x="110" y="345" width="180" height="14" fill="${C.cream}"/>
    <ellipse cx="200" cy="270" rx="90" ry="26" fill="${g}"/>
    <path d="M150 270c12-10 22 8 34-2s20 8 32-2 18 6 30-2" stroke="${C.kok}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
}

function cup(h) {
  const cols = [pick([C.sponge, C.choco], h), C.cream, pick([C.granat, C.fist, C.uryuk], h, 4), C.cream];
  let s = `<path d="M130 200h140l-14 220h-112z" fill="#fff" fill-opacity=".55" stroke="${C.kok}" stroke-opacity=".2" stroke-width="3"/>`;
  cols.forEach((c, i) => {
    const y = 400 - (i + 1) * 46;
    s += `<path d="M${142 + (3 - i)} ${y}h${116 - 2 * (3 - i)}l-3 46h-110z" fill="${c}"/>`;
  });
  s += `<circle cx="200" cy="208" r="18" fill="${C.granat}"/><path d="M200 190q10-16 22-12" stroke="${C.green}" stroke-width="5" fill="none"/>`;
  return s;
}

function samsa() {
  let s = `${plate(430, 150)}<path d="M200 190L330 410H70z" fill="${C.crust}" stroke="${C.honey}" stroke-width="10" stroke-linejoin="round"/>`;
  for (let i = 0; i < 14; i++) s += `<ellipse cx="${150 + (i * 37) % 110}" cy="${300 + (i * 23) % 90}" rx="4" ry="2.4" fill="${C.cream}"/>`;
  return s;
}

function bun() {
  return `${plate(430, 140)}<circle cx="200" cy="330" r="100" fill="${C.crust}"/>
    <path d="M200 330m0 0a14 14 0 0 1 28 0a28 28 0 0 1-56 0a42 42 0 0 1 84 0a56 56 0 0 1-112 0a70 70 0 0 1 140 0" fill="none" stroke="${C.choco}" stroke-opacity=".55" stroke-width="9" stroke-linecap="round"/>
    <path d="M140 280c20 10 40-6 60 4s40-8 60 4" stroke="${C.cream}" stroke-width="10" fill="none" stroke-linecap="round"/>`;
}

function pie() {
  let s = `${plate(430, 160)}<rect x="70" y="270" width="260" height="140" rx="24" fill="${C.crust}"/>`;
  for (let i = 0; i < 5; i++) s += `<path d="M${100 + i * 50} 280l30 120" stroke="${C.honey}" stroke-width="12" stroke-linecap="round"/>`;
  return s;
}

function boorsok() {
  let s = plate(430, 150);
  const pos = [[150, 380], [210, 390], [265, 375], [180, 340], [240, 335], [205, 300]];
  for (const [x, y] of pos) s += `<rect x="${x - 28}" y="${y - 22}" width="56" height="44" rx="16" fill="${C.crust}" transform="rotate(${(x + y) % 30 - 15} ${x} ${y})"/>`;
  return s;
}

function sets(h) {
  let s = `<rect x="60" y="230" width="280" height="200" rx="18" fill="${C.flour}"/>`;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    s += `<circle cx="${110 + c * 90}" cy="${270 + r * 62}" r="24" fill="${pick([C.choco, C.granat, C.uryuk, C.fist, C.sponge], h, r * 3 + c)}"/>`;
  }
  return s;
}

function bowl(fill, extra = '') {
  return `<ellipse cx="200" cy="300" rx="150" ry="34" fill="${fill}"/>${extra}
    <path d="M50 300c0 80 64 130 150 130s150-50 150-130" fill="${C.kok}"/>
    <path d="M80 330c40 20 200 20 240 0" stroke="${C.uryuk}" stroke-width="6" fill="none" stroke-dasharray="2 16" stroke-linecap="round"/>
    <rect x="160" y="428" width="80" height="14" rx="6" fill="${C.kok}"/>`;
}

function manti() {
  let s = plate(420, 165);
  const pos = [[130, 380], [200, 395], [270, 380], [165, 335], [235, 335]];
  for (const [x, y] of pos) s += `<path d="M${x - 40} ${y + 18}c0-40 18-60 40-60s40 20 40 60z" fill="${C.dough}"/><path d="M${x - 16} ${y - 24}q16 18 32 0" stroke="${C.sponge}" stroke-width="5" fill="none"/>`;
  return s + `<ellipse cx="320" cy="330" rx="30" ry="10" fill="#fff"/>`;
}

function plov() {
  let extra = `<path d="M70 300c30-60 230-60 260 0z" fill="${C.rice}"/>`;
  for (let i = 0; i < 10; i++) extra += `<rect x="${100 + i * 20}" y="${270 + (i % 3) * 8}" width="16" height="5" rx="2" fill="${C.carrot}" transform="rotate(${i * 17} ${108 + i * 20} ${272})"/>`;
  extra += `<circle cx="200" cy="262" r="20" fill="${C.choco}"/><circle cx="160" cy="280" r="9" fill="${C.sponge}"/><circle cx="240" cy="282" r="9" fill="${C.sponge}"/>`;
  return bowl(C.rice, extra);
}

function lagman() {
  let extra = '';
  for (let i = 0; i < 6; i++) extra += `<path d="M${80 + i * 8} ${296 - i * 2}c40-${18 - i} 200-${18 - i} 240 0" stroke="${C.dough}" stroke-width="5" fill="none"/>`;
  extra += `<circle cx="160" cy="282" r="12" fill="${C.tomato}"/><circle cx="230" cy="286" r="10" fill="${C.green}"/><rect x="190" y="270" width="24" height="12" rx="3" fill="${C.choco}"/>`;
  return bowl(C.broth, extra);
}

function soup() {
  return bowl(C.broth, `<circle cx="160" cy="298" r="12" fill="${C.sponge}"/><circle cx="235" cy="295" r="14" fill="${C.choco}"/><path d="M190 300l12-8 8 10" stroke="${C.green}" stroke-width="5" fill="none"/>`);
}

function salad() {
  let s = plate(400, 165);
  for (let i = 0; i < 6; i++) s += `<circle cx="${120 + i * 32}" cy="${370 - (i % 2) * 14}" r="26" fill="${C.tomato}"/><circle cx="${120 + i * 32}" cy="${370 - (i % 2) * 14}" r="14" fill="${C.granat}" opacity=".6"/>`;
  s += `<path d="M110 340q90-30 180 0" stroke="${C.flour}" stroke-width="8" fill="none"/><circle cx="170" cy="335" r="6" fill="${C.green}"/><circle cx="240" cy="338" r="6" fill="${C.green}"/>`;
  return s;
}

function rolls() {
  let s = `<rect x="50" y="330" width="300" height="90" rx="12" fill="${C.choco}" opacity=".85"/>`;
  [110, 200, 290].forEach((x) => {
    s += `<circle cx="${x}" cy="330" r="42" fill="${C.nori}"/><circle cx="${x}" cy="330" r="36" fill="${C.rice}"/><circle cx="${x}" cy="330" r="15" fill="${C.salmon}"/><circle cx="${x + 8}" cy="336" r="7" fill="${C.fist}"/>`;
  });
  return s;
}

function pizza() {
  let s = `<circle cx="200" cy="330" r="130" fill="${C.crust}"/><circle cx="200" cy="330" r="112" fill="${C.tomato}"/>`;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    s += `<circle cx="${200 + Math.cos(a) * 66}" cy="${330 + Math.sin(a) * 66}" r="15" fill="${i % 2 ? C.cream : C.red}"/>`;
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    s += `<path d="M${200 - Math.cos(a) * 130} ${330 - Math.sin(a) * 130}L${200 + Math.cos(a) * 130} ${330 + Math.sin(a) * 130}" stroke="${C.honey}" stroke-width="3"/>`;
  }
  return s + `<circle cx="200" cy="330" r="12" fill="${C.green}"/>`;
}

const BY_KEYWORD = [
  [/samsa/, samsa], [/bulochka|bun/, bun], [/pirog/, pie], [/boorsok/, boorsok], [/capke|nabor/, sets],
  [/bento/, bento], [/muss|mousse/, dome], [/medovik/, (h) => layeredCake(h, { thin: true })],
  [/manty|pelmen/, manti], [/plov/, plov], [/lagman/, lagman], [/shorpo|mastava|sup/, soup],
  [/achichuk|salat/, salad], [/roll/, rolls], [/pizza/, pizza], [/stakan|trifle|pavlova/, cup],
];
const BY_CATEGORY = {
  bento, custom: layeredCake, mousse: dome, medovik: (h) => layeredCake(h, { thin: true }),
  bakery: samsa, cups: cup, sets, manti, plov, soups: soup, salads: salad, rolls, pizza,
};

/** SVG-плейсхолдер 4:5 */
export function artFor(product, category) {
  const h = hash(product.slug || product.name || '');
  const fn = BY_KEYWORD.find(([re]) => re.test(product.slug || ''))?.[1] || BY_CATEGORY[category?.slug] || layeredCake;
  const bg = BG[category?.section] || BG.confectionery;
  return `<svg viewBox="0 0 400 500" role="img" aria-label="${escapeAttr(product.name)} — иллюстрация, фото скоро будет" xmlns="http://www.w3.org/2000/svg"><rect width="400" height="500" fill="${bg}"/>${fn(h)}</svg>`;
}

function escapeAttr(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
