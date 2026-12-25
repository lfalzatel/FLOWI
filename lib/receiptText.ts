// Saca el total, la fecha, la hora y el comercio del TEXTO de un recibo leído en el celular (sin IA).
// Es el último recurso cuando ninguna IA responde: menos preciso que la IA,
// pero nunca depende de internet ni de cuentas. Sin dependencias, para poder probarlo solo.

import { parseReceiptItems, type TextItem } from './receiptTextItems';

export interface ReceiptText {
  total?: number;
  sure?: boolean;  // el total salió de un renglón de TOTAL o de pago (no es solo el valor más alto)
  date?: string;   // AAAA-MM-DD tal como está impresa (quien la usa revisa que sea reciente)
  time?: string;   // como está impresa ("10:37 p.m.")
  merchant?: string;
  items?: TextItem[]; // productos, si se reconocen
  description?: string; // el concepto de un comprobante del banco ("Cargo por impuesto 4x1.000")
}

const MONTHS: Record<string, number> = {
  ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12,
};
const MONTH_WORD = /\b(\d{1,2})\s*(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\.?\s*(?:de\s+|del\s+)?(\d{4})\b/i;
// Fechas y horas: se quitan antes de buscar valores (si no, "2026" o "09:31" parecen plata)
const DATE_OR_TIME = new RegExp(`${MONTH_WORD.source}|\\b\\d{1,4}[-/.]\\d{1,2}[-/.]\\d{1,4}\\b|\\b\\d{1,2}:\\d{2}(?::\\d{2})?`, 'gi');

// "45.900" → 45900 · "10,450.00" → 10450 · "$ 382.939,00" → 382939 · "4,450" → 4450 · "1.250.000" → 1250000
export function parseAmountText(raw: string): number | undefined {
  let s = raw.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return undefined;
  s = s.replace(/[.,]\d{2}$/, '');          // centavos al final
  const n = Number(s.replace(/[.,]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

// Números con forma de valor: con separador de miles (45.900, 1,250,000), de 4 a 7 cifras seguidas, o
// con signo de pesos aunque sean pequeños ("$-58,00" de un cobro del banco)
const AMOUNT = /\$\s?-?\s?\d{1,3}(?:[.,]\d{2})?(?![\d.,])|-?\$?\s?(?:\d{1,3}(?:[.,]\d{3})+|\d{4,7})(?:[.,]\d{2})?(?!\d)/g;
// Números que nunca son plata, aunque estén en cualquier renglón: el celular (323 379 0999), una referencia
// con letras (M00076619), los que empiezan por cero y los de 9 o más cifras seguidas
const NOT_MONEY = /\b3\d{2}([ .-]?)\d{3}\1\d{4}\b|\b(?!cop|s\d)[a-z]+-?\d{4,}\w*|\b[a-z]*0\d{3,}\w*|\b\d{9,}\b/gi;
const amountsIn = (line: string) =>
  (line.replace(DATE_OR_TIME, ' ').replace(NOT_MONEY, ' ').match(AMOUNT) || []).map(parseAmountText).filter((n): n is number => !!n && n < 100_000_000);

// Con separador de miles o signo de pesos: es un precio seguro. Un número pegado ("900234") puede ser el código del producto
const PRICE_LIKE = /\$|\d[.,]\d{3}(?!\d)/;
const pricesIn = (line: string) => amountsIn((line.replace(NOT_MONEY, ' ').match(AMOUNT) || []).filter(a => PRICE_LIKE.test(a)).join('  '));

// Lo pagado con tarjeta o transferencia es igual al total ("TARJETA DEBITO 141,354")
const PAID = /tarjeta\s*(?:de\s*)?(?:d[eé]b|cr[eé]d)|\bt\.?\s*(?:d[eé]bito|cr[eé]dito)|dat[aá]fono|transferencia|\bnequi\b|daviplata/i;
// Títulos de las columnas ("Item U.M Pre-Uni Cant Total"): ese "Total" no es el del recibo
const HEADER = /\bcant\b|cantidad|pre-?\s?uni|descripci|vr\.?\s*unit/i;
// "T O T A L" (letras separadas) → "TOTAL"
const joinSpaced = (l: string) => l.replace(/(^|[^A-Za-zÀ-ÿ\d])((?:[A-ZÁÉÍÓÚÑ][ .]){3,}[A-ZÁÉÍÓÚÑ])(?![A-Za-zÀ-ÿ\d])/g, (_, pre, w) => pre + w.replace(/[ .]/g, ''));

// Renglones que no son el valor de la compra
const NOT_PRICE = /\bnit\b|tel[eé]?f?|\bcel\b|factura|resoluci|autoriz|cufe|\bcaja\b|cajero|\bc\.?c\b|documento|tarjeta|aprobaci|\bref\b|consecutivo|terminal/i;
const NOT_TOTAL = /sub\s*-?\s*total|total\s*(?:de\s*)?(?:items?|art[ií]culos?|unidades|unid|iva|impuestos?|descuentos?|ahorro|productos)|efectivo|cambio|vueltas|recibido|propina\s*sugerida/i;
// "¿Cuánto?" es como lo dice Nequi (el lector a veces cambia el ¿ por otra letra)
const TOTAL = /total|a\s*pagar|neto|^valor\b|^monto\b|cu[aá]nto\s*\??\s*(?:\$|$)|valor\s+(?:de\s+la\s+)?(?:operaci|transacci|compra|pagado|del\s+pago)/i;
// Título de un dato que no es plata y que trae el número en el renglón de abajo ("Referencia", "Número Nequi")
const ID_LABEL = /^\W*(?:referencia|(?:n[uú]mero|no\.?|nro\.?)\s+(?:de\s+)?(?:nequi|celular|cuenta|referencia|comprobante|aprobaci[oó]n|transacci[oó]n|operaci[oó]n)|celular|cuenta|llave|comprobante|cus|c[oó]digo)\b[^\d$]*$/i;

export function parseReceiptText(text: string): ReceiptText {
  const all = text.split(/\r?\n/).map(l => joinSpaced(l.replace(/\s+/g, ' ').trim())).filter(Boolean);
  const lines = all.map((l, i) => (i > 0 && ID_LABEL.test(all[i - 1]) && !l.includes('$') && l.search(DATE_OR_TIME) < 0 ? l.replace(/\d[\d.,]*/g, ' ').trim() : l));
  const out: ReceiptText = {};

  // Total: el valor mayor de los renglones que dicen TOTAL o A PAGAR (sin subtotal, IVA, efectivo ni cambio).
  // Si el renglón no trae el número, suele venir en el renglón siguiente.
  const fromTotals: number[] = [];
  lines.forEach((l, i) => {
    if (!TOTAL.test(l) || NOT_TOTAL.test(l) || NOT_PRICE.test(l) || HEADER.test(l)) return;
    const here = amountsIn(l);
    fromTotals.push(...(here.length ? here : amountsIn(lines[i + 1] || '')));
  });
  const paid = lines.filter(l => PAID.test(l) && !NOT_TOTAL.test(l)).flatMap(pricesIn);
  if (fromTotals.length) { out.total = Math.max(...fromTotals); out.sure = true; }
  else if (paid.length) { out.total = Math.max(...paid); out.sure = true; }
  else {
    // Sin la palabra TOTAL: el valor más alto de los renglones con precios (sin efectivo ni cambio)
    // Primero los que tienen forma de precio; los números pegados pueden ser códigos de producto.
    const rest = lines.filter(l => !NOT_PRICE.test(l) && !NOT_TOTAL.test(l));
    const priced = rest.flatMap(pricesIn);
    const all = priced.length ? priced : rest.flatMap(amountsIn);
    if (all.length) out.total = Math.max(...all);
  }

  // Productos. Si cuadran con el total, además corrigen una cifra mal leída; sin total, la suma es lo mejor que hay
  if (out.total) {
    const got = parseReceiptItems(lines, fromTotals.concat(paid));
    if (got.items.length) out.items = got.items;
    if (got.total) { out.total = got.total; out.sure = true; }
    else if (!out.sure && got.items.length > 1) out.total = got.items.reduce((a, i) => a + i.total, 0);
  }

  // Fecha: 15/12/2026, 15-12-26, 2026-12-15 (en Colombia el día va primero), «20 diciembre 2026»
  for (const l of lines) {
    const w = l.match(MONTH_WORD);
    if (w && Number(w[1]) >= 1 && Number(w[1]) <= 31) {
      out.date = `${w[3]}-${String(MONTHS[w[2].toLowerCase()]).padStart(2, '0')}-${String(Number(w[1])).padStart(2, '0')}`;
      break;
    }
    const iso = l.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
    const dmy = l.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
    let y = 0, m = 0, d = 0;
    if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    else if (dmy) {
      [d, m, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
      if (y < 100) y += 2000;
    }
    if (y >= 2000 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      out.date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      break;
    }
  }

  // Hora: 14:35, 2:35 p.m., 02:35:10 PM
  for (const l of lines) {
    const t = l.match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?\s*m?\.?/i);
    if (t && Number(t[1]) <= 23) { out.time = `${t[1]}:${t[2]}${t[3] ? ` ${t[3].toLowerCase()}.m.` : ''}`; break; }
  }

  // Comprobantes del banco: «Concepto» o «Comercio» y el dato en el renglón de abajo
  lines.forEach((l, i) => {
    const next = lines[i + 1];
    if (!next || out.description) return;
    if (/^(concepto|descripci[oó]n|detalle|motivo)\s*:?$/i.test(l)) out.description = next.slice(0, 60);
    if (/^(comercio|establecimiento|destino|para|beneficiario)\s*:?$/i.test(l) && !out.merchant) out.merchant = next.slice(0, 40);
  });

  // Comercio: el primer renglón de arriba con letras (no NIT, dirección, teléfono ni títulos como «Detalle del movimiento»)
  for (const l of out.merchant ? [] : lines.slice(0, 5)) {
    if (/detalle|movimiento|comprobante|transacci|constancia|^recibo|concepto|fecha|hora|valor/i.test(l)) continue;
    const letters = (l.match(/[a-záéíóúñ]/gi) || []).length;
    if (letters >= 4 && letters / l.length > 0.6 && !NOT_PRICE.test(l) && !/\b(calle|cra|carrera|av|avenida|dir|kr|cl)\b/i.test(l)) {
      out.merchant = l.replace(/[^a-záéíóúüñ\d &.'-]/gi, '').trim().slice(0, 40);
      break;
    }
  }
  if (out.merchant && out.merchant === out.description) delete out.merchant; // el concepto no es un comercio
  return out;
}
