/**
 * Зменшити фото перед відправкою: телефонні знімки по 5–10 МБ не проходять ліміт запиту на хостингу (Vercel — 4,5 МБ)
 * і довше вантажаться. Для розпізнавання деталі вистачає ~2000 px по довшій стороні.
 * Якщо файл і так невеликий або браузер не вміє його декодувати — повертаємо як є.
 */
export async function shrinkImage(file: File, opts: { maxSide?: number; maxBytes?: number; quality?: number } = {}): Promise<File> {
  const maxSide = opts.maxSide ?? 2000;
  const maxBytes = opts.maxBytes ?? 1.5 * 1024 * 1024;
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= maxBytes) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  // Прозорість (PNG-схеми) — на білому тлі
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', opts.quality ?? 0.85));
  if (!blob || blob.size >= file.size) return file;
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}
