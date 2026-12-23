// Lector de letras (OCR) que corre en el celular: el último recurso para leer un recibo cuando ninguna IA
// responde o la persona no conectó ninguna. Usa Tesseract (programa libre y gratuito): la foto NUNCA sale
// del teléfono. La primera vez baja el idioma español (unos MB) y luego queda guardado en el navegador.
import { cleanReceiptPixels } from './receiptClean';
import { parseReceiptText, type ReceiptText } from './receiptText';

const OCR_TIMEOUT_MS = 90_000;

// Foto de tamaño moderado y lista para Tesseract. clean: sin sombras ni fondo (null si la foto no es de un
// papel claro); si no, en grises y con más contraste.
async function prepare(file: File, clean: boolean): Promise<HTMLCanvasElement | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, Math.sqrt(3_000_000 / (img.width * img.height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d')!;
    if (!clean) ctx.filter = 'grayscale(1) contrast(1.5)';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    if (clean) {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const px = data.data;
      // El verde separa bien el papel de fondos de color y las letras del papel
      const gray = new Uint8Array(canvas.width * canvas.height);
      for (let i = 0; i < gray.length; i++) gray[i] = px[i * 4 + 1];
      const out = cleanReceiptPixels(gray, canvas.width, canvas.height);
      if (!out) return null;
      for (let i = 0; i < out.length; i++) px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = out[i];
      ctx.putImageData(data, 0, 0);
    }
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function readReceiptOffline(files: File[]): Promise<ReceiptText | null> {
  let worker: { recognize: (img: HTMLCanvasElement) => Promise<{ data: { text: string } }>; terminate: () => Promise<unknown> } | null = null;
  let best: ReceiptText | null = null; // lo mejor leído hasta ahora, por si se acaba el tiempo
  const work = (async () => {
    const { createWorker } = await import('tesseract.js');
    worker = await createWorker('spa') as any;
    // Primero la foto limpia; si no aparece el total con seguridad, otra pasada con la foto original
    for (const clean of [true, false]) {
      let text = '';
      for (const f of files.slice(0, 4)) {
        const canvas = await prepare(f, clean);
        if (canvas) text += `${(await worker!.recognize(canvas)).data.text}\n`;
      }
      const read = parseReceiptText(text);
      if (!read.total) continue;
      const before = best as ReceiptText | null;
      best = !before ? read : read.sure ? { ...before, ...read } : { ...read, ...before };
      if (read.sure) break;
    }
  })();
  const timeout = new Promise<void>(resolve => setTimeout(resolve, OCR_TIMEOUT_MS));
  try {
    await Promise.race([work, timeout]);
    return best;
  } catch {
    return best;
  } finally {
    (worker as any)?.terminate().catch(() => {});
  }
}
