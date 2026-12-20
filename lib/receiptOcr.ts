// Lector de letras (OCR) que corre en el celular: el último recurso para leer un recibo cuando ninguna IA
// responde o la persona no conectó ninguna. Usa Tesseract (programa libre y gratuito): la foto NUNCA sale
// del teléfono. La primera vez baja el idioma español (unos MB) y luego queda guardado en el navegador.
import { parseReceiptText, type ReceiptText } from './receiptText';

const OCR_TIMEOUT_MS = 90_000;

// Foto en grises y con más contraste, de tamaño moderado: Tesseract lee mejor y más rápido
async function prepare(file: File): Promise<HTMLCanvasElement> {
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
    ctx.filter = 'grayscale(1) contrast(1.5)';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function readReceiptOffline(files: File[]): Promise<ReceiptText | null> {
  let worker: { recognize: (img: HTMLCanvasElement) => Promise<{ data: { text: string } }>; terminate: () => Promise<unknown> } | null = null;
  const work = (async () => {
    const { createWorker } = await import('tesseract.js');
    worker = await createWorker('spa') as any;
    let text = '';
    for (const f of files.slice(0, 4)) text += `${(await worker!.recognize(await prepare(f))).data.text}\n`;
    return text;
  })();
  const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), OCR_TIMEOUT_MS));
  try {
    const text = await Promise.race([work, timeout]);
    if (!text) return null;
    const read = parseReceiptText(text);
    return read.total ? read : null;
  } catch {
    return null;
  } finally {
    (worker as any)?.terminate().catch(() => {});
  }
}
