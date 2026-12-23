// Limpia la foto de un recibo antes de leerla en el celular: quita sombras y arrugas y borra lo que
// no es papel (la mesa, una cobija). Sin dependencias ni pantalla, para poder probarlo solo.

/**
 * gray: brillo de cada punto (0 a 255). Devuelve la imagen limpia (letras oscuras sobre blanco), o null si
 * casi no hay papel claro (por ejemplo un pantallazo en modo oscuro): ahí es mejor leer la foto original.
 */
export function cleanReceiptPixels(gray: Uint8Array | Uint8ClampedArray, w: number, h: number): Uint8ClampedArray | null {
  // Suma acumulada: el promedio de cualquier cuadro sale con 4 lecturas
  const W = w + 1;
  const sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  const mean = (x: number, y: number, r: number) => {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    return (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
  };
  const r = Math.max(8, Math.round(Math.min(w, h) / 60));
  // Papel = brillo promedio de al menos un tercio de lo más claro de la foto (el papel en sombra también pasa)
  const samples: number[] = [];
  const step = Math.max(4, Math.round(Math.min(w, h) / 100));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) samples.push(mean(x, y, r));
  samples.sort((a, b) => a - b);
  const paper = (samples[Math.floor(samples.length * 0.95)] || 0) * 0.33;
  const bright = samples.filter(v => v > 110).length / samples.length;
  if (bright < 0.08) return null;

  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const m = mean(x, y, r);
      // Cada punto se compara con lo que lo rodea: una sombra oscurece todo por igual y desaparece
      out[y * w + x] = m < paper ? 255 : 255 + (gray[y * w + x] / m - 1) * 255 * 2.5;
    }
  }
  return out;
}
