// Saca los PRODUCTOS del texto de un recibo leído en el celular (sin IA). El lector a veces confunde cifras,
// así que cada renglón se revisa: precio × cantidad debe dar el total del renglón. Sin dependencias.

export interface TextItem { name: string; qty: number; unit?: string; price?: number; total: number }
interface Row { name: string; qty: number; unit?: string; price?: number; options: number[] } // options: totales posibles

const HEADER = /\bcant\b|cantidad|pre-?\s?uni|descripci|vr\.?\s*unit/i;
const END = /sub\s*-?\s*total|\btotal|a\s*pagar|\bneto\b|efectivo|\bcambio\b|vueltas|tarjeta|dat[aá]fono/i;
const NOT_ITEM = /\bnit\b|tel[eé]?f|factura|resoluci|autoriz|cufe|cajero|documento|aprobaci|consec|\bturno\b|cliente|\bsaldo\b|\bvalor\b|fecha|\bhora\b|\biva\b|cu[aá]nto|descuento|referencia|nequi|comprobante/i;
// Un precio: con separador de miles o con $ ("1.100g" es el tamaño del producto, no un precio)
const PRICE = /\$\s?\d[\d.,]*|\b\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?(?![\dA-Za-z])/;

const money = (raw: string) => Number(raw.replace(/[^\d.,]/g, '').replace(/[.,]+$/, '').replace(/[.,]\d{1,2}$/, '').replace(/[.,]/g, '')) || 0;
const letters = (s: string) => (s.match(/[A-Za-zÀ-ÿ]/g) || []).length;
const cleanName = (s: string) => s.replace(/^[^A-Za-zÀ-ÿ]+/, '').replace(/[^A-Za-zÀ-ÿ\d)%]+$/, '').replace(/\s+/g, ' ').slice(0, 50);

// Totales posibles del renglón según precio × cantidad y lo que se leyó
function totals(price: number, qty: number, read: number): { options: number[]; qty: number } {
  const exp = Math.round(price * qty);
  if (price < 50) return { options: read >= 50 ? [read] : [], qty };
  if (read < 50) return { options: [exp], qty };
  if (Math.abs(exp - read) <= Math.max(2, exp * 0.02)) return { options: [read], qty };
  // Paquete: "SIX 4,400 1 26,400" son 6 × 4.400
  const pack = read / price;
  if (qty === 1 && Number.isInteger(pack) && pack >= 2 && pack <= 30) return { options: [read], qty: pack };
  // Una mancha leída como cifra delante del valor: "11,599" era "1,599"
  const digits = String(read);
  for (let cut = 1; cut <= digits.length - 3; cut++) {
    const n = Number(digits.slice(cut));
    if (digits[cut] !== '0' && Math.abs(exp - n) <= exp * 0.05) return { options: [n], qty };
  }
  return { options: [read, exp], qty };
}

function rows(lines: string[]): Row[] {
  const head = lines.findIndex(l => HEADER.test(l));
  let end = lines.findIndex((l, i) => i > head && END.test(l) && !HEADER.test(l));
  if (end < 0) end = lines.length;
  const out: Row[] = [];
  let pending = ''; // nombre que espera sus valores en el renglón de abajo
  for (const line of lines.slice(head + 1, end)) {
    if (NOT_ITEM.test(line)) { pending = ''; continue; }
    const at = line.search(PRICE);
    const words = (line.match(/[A-Za-zÀ-ÿ]{4,}/g) || []).length;

    // "900234 KG 17,000 0.190 3,230": código, unidad, precio, cantidad y total del producto de arriba
    if (pending && !words && /^\W*\d/.test(line) && at >= 0) {
      const times = line.match(/^\W*(\d{1,3}(?:[.,]\d{1,3})?)\s*(?:und?s?|uni?)?\s*[xX*]\s/);
      const unit = /\bk[gi]?\b/i.test(line) ? 'kg' : undefined;
      const nums = line.replace(times ? times[0] : /^\W*(?:\d\.\s+)?\d+\s*(?=[A-Za-z])/, ' ').match(/\d[\d.,]*/g) || [];
      const price = money(nums[0] || '');
      if (nums.length >= 2 || times) {
        const mid = times ? times[1] : nums.slice(1, -1).find(n => /^\d{1,3}(?:[.,]\d{1,3})?$/.test(n));
        const q = Number((mid || '1').replace(',', '.')) || 1;
        const t = totals(price, q, nums.length >= 2 ? money(nums[nums.length - 1]) : 0);
        if (t.options.length) out.push({ name: pending, qty: t.qty, ...(unit ? { unit } : {}), ...(price >= 50 ? { price } : {}), options: t.options });
      }
      pending = '';
      continue;
    }

    // "HUEVOS AA 30UND  16.050" o "ARROZ DIANA 2 4.450 8.900": todo en un renglón
    if (at > 0 && letters(line.slice(0, at)) >= 3) {
      const before = line.slice(0, at).trim();
      const nums = (line.slice(at).match(/\d[\d.,]*/g) || []);
      const prices = nums.map(money).filter(n => n >= 50);
      const read = prices[prices.length - 1] || 0;
      const q = before.match(/\s(\d{1,2})\s*[xX]?$/);
      const qty = prices.length > 1 && q ? Number(q[1]) || 1 : 1;
      const t = prices.length > 1 ? totals(prices[0], qty, read) : { options: [read], qty: 1 };
      const name = cleanName(prices.length > 1 && q ? before.slice(0, -q[0].length) : before);
      if (read && letters(name) >= 3) out.push({ name, qty: t.qty, ...(prices.length > 1 ? { price: prices[0] } : {}), options: t.options });
      pending = '';
      continue;
    }
    const name = cleanName(line);
    pending = letters(name) >= 3 && letters(name) / name.length > 0.4 ? name : '';
  }
  return out;
}

const oneDigitApart = (a: number, b: number) => {
  const x = String(a), y = String(b);
  return x.length === y.length && x.split('').filter((c, i) => c !== y[i]).length === 1;
};

/**
 * Productos del recibo y, si se puede, el total correcto. totalsRead: los valores leídos como total ("TOTAL" y
 * lo pagado con tarjeta). Si no coinciden entre sí, la suma de los productos dice cuál es (o corrige una cifra).
 */
export function parseReceiptItems(lines: string[], totalsRead: number[]): { items: TextItem[]; total?: number } {
  const list = rows(lines).slice(0, 60);
  if (!list.length) return { items: [] };
  // Combinaciones de los renglones dudosos (máximo 10 dudosos)
  let combos: number[][] = [[]];
  let doubtful = 0;
  for (const r of list) {
    const opts = r.options.length > 1 && ++doubtful > 10 ? r.options.slice(0, 1) : r.options;
    combos = combos.reduce<number[][]>((acc, c) => acc.concat(opts.map(o => c.concat(o))), []);
  }
  const sum = (c: number[]) => c.reduce((a, b) => a + b, 0);
  const read = totalsRead.filter((n, i) => totalsRead.indexOf(n) === i);
  let pick = combos[0];
  let total: number | undefined;
  const exact = combos.find(c => read.indexOf(sum(c)) >= 0);
  if (exact) { pick = exact; total = sum(exact); }
  else if (read.length > 1 && list.length > 1) {
    const near = combos.filter(c => read.every(n => oneDigitApart(sum(c), n)));
    if (near.length && near.every(c => sum(c) === sum(near[0]))) { pick = near[0]; total = sum(near[0]); }
  }
  const items = list.map((r, i) => {
    const t = pick[i];
    const fits = r.price && Math.abs(r.price * r.qty - t) <= Math.max(2, t * 0.05);
    const price = fits ? r.price : r.price ? Math.round(t / r.qty) : undefined;
    return { name: r.name, qty: r.qty, ...(r.unit ? { unit: r.unit } : {}), ...(price ? { price } : {}), total: t };
  });
  // Si la suma no se parece al total, no son los productos (o faltan muchos): mejor no mostrarlos
  const ref = total || Math.max(0, ...read);
  const ratio = ref ? sum(pick) / ref : 1;
  return ratio < 0.6 || ratio > 1.25 ? { items: [] } : { items, ...(total ? { total } : {}) };
}
