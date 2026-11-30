/**
 * Де зберігати завантажені файли (схеми «де стоїть»).
 * Локально й у Docker — папка UPLOAD_DIR (віддається за /uploads/...).
 * На Vercel диск тимчасовий, тому — Vercel Blob (потрібен BLOB_READ_WRITE_TOKEN), адреса файлу повна https://…
 */
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { HttpError } from './http/util.js';
import { onVercel } from './runtime.js';

const useBlob = () => !!process.env.BLOB_READ_WRITE_TOKEN;

export function uploadsAvailable(): boolean {
  return useBlob() || !onVercel;
}

/** Зберегти файл у підпапку (напр. «diagrams»); повертає адресу для <img src> */
export async function saveUpload(folder: string, name: string, data: Buffer, contentType: string): Promise<string> {
  if (useBlob()) {
    const { put } = await import('@vercel/blob');
    const blob = await put(`${folder}/${name}`, data, { access: 'public', contentType, addRandomSuffix: false });
    return blob.url;
  }
  if (onVercel) {
    throw new HttpError(503, 'Щоб завантажувати файли на Vercel, підключіть сховище Vercel Blob (Storage → Blob) і перезапустіть деплой');
  }
  const dir = path.join(config.uploadDir, folder);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, name), data);
  return `/uploads/${folder}/${name}`;
}

/** Видалити файл, збережений saveUpload (тихо, якщо його вже немає) */
export async function removeUpload(url: string): Promise<void> {
  try {
    if (/^https:\/\/[^/]+\.blob\.vercel-storage\.com\//.test(url)) {
      if (!useBlob()) return;
      const { del } = await import('@vercel/blob');
      await del(url);
    } else if (url.startsWith('/uploads/')) {
      unlinkSync(path.join(config.uploadDir, url.slice('/uploads/'.length)));
    }
  } catch {
    /* файлу вже немає */
  }
}
