// Depositar en una inversión con la voz: "depositar en un CDT", "agregar a mi cajita de Nu 200 mil".
// El asistente pregunta en qué tipo (si no se dijo), en cuál de ellas ("la 2", "Bancolombia") y cuánto.
import type { InvestmentKind } from './firestore';
import { normalizeText } from './categories';
import { extractAllAmounts, wordsToDigits } from './voiceParser';

export const INVEST_KIND_ORDER: InvestmentKind[] = ['cdt', 'ahorro', 'fondo', 'pension'];

const KIND_RE: [InvestmentKind, RegExp][] = [
  ['cdt', /\b(?:cdts?|c\s?d\s?t|ce\s?de\s?te|certificados?\s+de\s+deposito)\b/],
  ['pension', /\b(?:pension(?:es)?|pension\s+voluntaria)\b/],
  ['fondo', /\b(?:fondos?|acciones|accion|etf|fic)\b/],
  ['ahorro', /\b(?:ahorros?|cajitas?|bolsillos?|colchon)\b/],
];

const VERB_RE = /\b(?:depositar(?:le)?|deposita(?:le)?|deposito|deposite|abonar(?:le)?|abona(?:le)?|abone|agregar(?:le)?|agrega(?:le)?|anadir(?:le)?|anade(?:le)?|meter(?:le)?|mete(?:le)?|invertir(?:le)?|invierte|poner(?:le)?|pon|ponle|consignar(?:le)?|consigna(?:le)?|aportar(?:le)?|aporta(?:le)?|sumar(?:le)?|suma(?:le)?)\b/;
const INVEST_WORD_RE = /\b(?:inversion(?:es)?|cdts?|c\s?d\s?t|ahorros?|cajitas?|bolsillos?|fondos?|pension(?:es)?|acciones)\b/;
// "me depositaron los intereses del CDT" es un ingreso, no un depósito propio
const RECEIVED_RE = /\bme\s+(?:depositaron|consignaron|pagaron|abonaron|llego|llegaron)\b/;

/** Tipo de inversión nombrado en la frase ("CDT", "cajita", "fondo", "pensión"), si lo hay. */
export function detectInvestKind(text: string): InvestmentKind | null {
  const n = normalizeText(text);
  for (const [kind, re] of KIND_RE) if (re.test(n)) return kind;
  return null;
}

/** Monto dicho en la frase ("200 mil", "doscientos mil", "1,5 millones"); null si no hay. */
export function spokenAmount(text: string): number | null {
  const money = extractAllAmounts(text);
  if (money.length) return money[0];
  // Respuesta suelta a "¿cuánto?": "500", "quinientos"
  const m = wordsToDigits(normalizeText(text)).replace(/(\d)[.,](?=\d{3}\b)/g, '$1').match(/\d+(?:[.,]\d+)?/);
  const n = m ? Number(m[0].replace(',', '.')) : 0;
  return n > 0 ? n : null;
}

export interface InvestDepositIntent { kind: InvestmentKind | null; amount: number | null; text: string }

/** ¿La frase es "depositar en una inversión"? Devuelve el tipo y el monto si se dijeron. */
export function detectInvestDeposit(text: string): InvestDepositIntent | null {
  const n = normalizeText(text).replace(/[¿?¡!.,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!n || RECEIVED_RE.test(n)) return null;
  const alone = /^(?:depositar|invertir|inversion(?:es)?|nueva inversion|deposito|abonar a (?:una|mi|mis) inversion(?:es)?)$/.test(n);
  if (!alone && !(VERB_RE.test(n) && INVEST_WORD_RE.test(n))) return null;
  return { kind: detectInvestKind(n), amount: spokenAmount(text), text };
}

const ORDINALS: Record<string, number> = {
  primera: 1, primero: 1, primer: 1, uno: 1, una: 1, un: 1,
  segunda: 2, segundo: 2, dos: 2,
  tercera: 3, tercero: 3, tercer: 3, tres: 3,
  cuarta: 4, cuarto: 4, cuatro: 4,
  quinta: 5, quinto: 5, cinco: 5,
  sexta: 6, sexto: 6, seis: 6,
  septima: 7, septimo: 7, siete: 7,
  octava: 8, octavo: 8, ocho: 8,
  novena: 9, noveno: 9, nueve: 9,
  decima: 10, decimo: 10, diez: 10,
};

/**
 * Cuál opción eligió de una lista numerada: "la 2", "el dos", "la segunda", "número 3",
 * o diciendo el nombre ("Bancolombia", "la de Nu"). Devuelve el índice (desde 0) o null.
 */
export function pickOption(text: string, names: string[]): number | null {
  const n = normalizeText(text).replace(/[¿?¡!.,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!n) return null;
  const num = n.match(/(?:^|\s)(?:la|el|numero|opcion|#)?\s*(\d{1,2})(?:\s|$)/);
  if (num) {
    const i = Number(num[1]) - 1;
    if (i >= 0 && i < names.length) return i;
  }
  for (const w of n.split(' ')) {
    const i = ORDINALS[w];
    // "una"/"un" solo cuentan si es lo único que se dijo ("la una"), no en "en una inversión"
    if (i && (!['una', 'un', 'uno'].includes(w) || n.split(' ').length <= 2) && i <= names.length) return i - 1;
  }
  // Por nombre: gana el que comparta la palabra más larga
  const words = n.split(' ').filter(w => w.length >= 2 && !['la', 'el', 'de', 'del', 'en', 'mi', 'los', 'las', 'al'].includes(w));
  let best: { i: number; score: number } | null = null;
  names.forEach((name, i) => {
    const nameWords = normalizeText(name).split(/[^a-z0-9]+/).filter(Boolean);
    const score = Math.max(0, ...words.filter(w => nameWords.includes(w)).map(w => w.length));
    if (score && (!best || score > best.score)) best = { i, score };
  });
  return best ? (best as { i: number }).i : null;
}
