// Fotos en el chat sin gastar de más: se achican en el celular (máximo 1000 px, JPEG) hasta que pesan
// menos de ~110 KB y se guardan como texto (data URL) DENTRO del mismo mensaje. Así abrir el chat no
// cuesta lecturas extra ni usa Firebase Storage. Las fotos vencen a los 30 días (TTL de los mensajes).
export const CHAT_IMAGE_MAX_CHARS = 150_000;           // tope que también revisan las reglas (200 000)
export const CHAT_IMAGE_TTL_MS = 30 * 24 * 3600 * 1000; // las fotos se borran solas a los 30 días

/** Tamaño final manteniendo la proporción (lado más largo = max). */
export function fitSize(w: number, h: number, max: number): { w: number; h: number } {
  if (w <= max && h <= max) return { w, h };
  const k = max / Math.max(w, h);
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/** Achica una foto hasta que quepa en un mensaje. Devuelve un data URL JPEG. */
export async function compressImage(file: Blob, maxChars = CHAT_IMAGE_MAX_CHARS, sizes = [1000, 800, 640, 480]): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('No se pudo leer la foto'));
      i.src = url;
    });
    for (const max of sizes) {
      const { w, h } = fitSize(img.naturalWidth || img.width, img.naturalHeight || img.height, max);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // fondo blanco para PNG con transparencia
      ctx.drawImage(img, 0, 0, w, h);
      for (const q of [0.7, 0.55, 0.4]) {
        const data = canvas.toDataURL('image/jpeg', q);
        if (data.length <= maxChars) return data;
      }
    }
    throw new Error('La foto es muy grande');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** ¿Es una foto de chat válida? (solo JPEG/PNG/WebP en data URL y dentro del tope) */
export const isChatImage = (s: unknown): s is string =>
  typeof s === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(s) && s.length <= 200_000;
