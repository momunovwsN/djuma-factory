// Сжатие фото на клиенте перед загрузкой: canvas, длинная сторона до 1600 px (+ копия 800 px для srcset).

async function decode(file) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch { /* старый Safari — через <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function resize(source, maxSide) {
  const w0 = source.width;
  const h0 = source.height;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.round(w0 * scale);
  const h = Math.round(h0 * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  // WebP, если браузер умеет его кодировать; иначе JPEG
  let blob = await toBlob(canvas, 'image/webp', 0.84);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', 0.86);
  return { blob, w, h };
}

/** -> { large: {blob,w,h}, small: {blob,w,h} } */
export async function compressImage(file) {
  if (!file.type.startsWith('image/')) throw new Error('Это не фото');
  const source = await decode(file);
  const large = await resize(source, 1600);
  const small = await resize(source, 800);
  source.close?.();
  return { large, small };
}
