import { currentLocale } from '@/lib/i18n';
import { Debt, Reminder, Transaction, isFixedExpenseCategory } from './firestore';
import { dateKey, isPayable, lastPaymentFor, monthlyOccursIn } from './reminderDue';
import { aliasKey } from './categories';

// Próximos compromisos del mes: pagos fijos que aún no aparecen registrados este mes.
// Salen de dos fuentes que se cruzan entre sí:
//  - los gastos fijos del mes pasado (de ahí sale el valor y el día habitual)
//  - los recordatorios mensuales o de una vez (de ahí sale la fecha exacta de vencimiento)
//  - las cuotas de deudas con día de pago (se cubren al registrar un abono ese mes)
// Un compromiso desaparece cuando se registra un gasto fijo parecido este mes, cuando el
// recordatorio se marca con "Ya lo pagué" o cuando la persona lo omite para este mes.

export interface Commitment {
  key: string;               // estable dentro del mes, sirve para omitirlo
  title: string;
  category: string;
  dueDate: Date;
  amount: number | null;     // lo pagado el mes pasado; null si solo hay recordatorio
  reminder?: Reminder;       // si viene (o se cruzó) con un recordatorio
  debt?: Debt;               // cuota de una deuda: se paga registrando un abono
  exactDate: boolean;        // true = fecha del recordatorio; false = día habitual de pago
  daysLeft: number;          // negativo = ya pasó la fecha
}

// Compromiso del mes que ya quedó cubierto (para la lista "Ya pagados")
export interface PaidCommitment {
  key: string;
  title: string;
  category: string;
  dueDate: Date;
  amount: number | null;     // lo que se pagó (o el valor esperado si se marcó a mano)
  paidAt: Date | null;       // cuándo se registró el pago (null = marcado con "Ya lo pagué")
  how: 'registrado' | 'marcado' | 'abono';
  // Todos los pagos de este compromiso en el mes, cuando hay más de uno (p. ej. el agua pagada dos veces por error)
  repeats?: { amount: number; date: Date; description?: string }[];
}

export interface CommitmentsSummary {
  pending: Commitment[];
  pendingTotal: number;      // suma de los que tienen valor conocido
  paidCount: number;         // compromisos de este mes que ya están cubiertos
  paid: PaidCommitment[];
  month: string;             // YYYY-MM del cálculo
  // Recordatorios cuyo valor guardado quedó viejo: los servicios suben, así que se guarda el del último pago
  amountUpdates: { id: string; amount: number }[];
}

// Palabras que no ayudan a reconocer un pago ("Admin septiembre" vs "Administración noviembre")
const STOPWORDS = new Set([
  'pago', 'pagar', 'cuota', 'mensual', 'factura', 'para', 'del', 'los', 'las', 'con', 'mes',
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre',
  'setiembre', 'octubre', 'noviembre', 'diciembre',
]);

// Minúsculas, sin tildes y con nombres repetidos unificados (Play Store = Google Play)
function normalize(s: string): string {
  return aliasKey(s);
}

function tokens(...parts: (string | undefined)[]): string[] {
  const out = new Set<string>();
  for (const p of parts) {
    for (const w of normalize(p || '').split(/[^a-z0-9]+/)) {
      if (w.length >= 4 && !STOPWORDS.has(w) && !/^\d+$/.test(w)) out.add(w);
    }
  }
  return Array.from(out);
}

// "music" ~ "musica", "admin" ~ "administracion"
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 5 && long.startsWith(short);
}

function toDate(v: any): Date {
  if (v instanceof Date) return v;
  if (v && typeof v.toDate === 'function') return v.toDate();
  return new Date(v);
}

function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

function dayInMonth(year: number, month: number, day: number): Date {
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, last));
}

export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Entrada para omitir un compromiso solo en un mes ("2026-11|epm")
export function skipEntry(month: string, key: string): string {
  return `${month}|${key}`;
}

const isFixedTx = (t: Transaction) => t.type === 'gasto' && (t.isFixed !== undefined ? t.isFixed : isFixedExpenseCategory(t.category));

interface Group {
  key: string;
  category: string;
  title: string;
  amount: number;
  day: number;
  words: string[];
  txs: { amount: number; words: string[] }[];
  merchants: Set<string>;    // comercios de esos pagos (para cruzar recordatorios con comercio)
}

export function getCommitments(
  transactions: Transaction[],
  reminders: Reminder[],
  skipped: string[] = [],
  now = new Date(),
  debts: Debt[] = [],
): CommitmentsSummary {
  const today = startOfDay(now);
  const year = today.getFullYear();
  const month = today.getMonth();
  const thisMonth = monthKey(today);
  const lastMonth = monthKey(new Date(year, month - 1, 1));

  const fixedThisMonth: Transaction[] = [];
  const fixedLastMonth: Transaction[] = [];
  // Gastos que la persona unió a un compromiso: cubren ese y no se cruzan con ningún otro
  const linked = new Map<string, Transaction>();
  // Último gasto unido a cada compromiso (de cualquier mes): su valor es el que se espera la próxima vez
  const lastLinked = new Map<string, Transaction>();
  for (const t of transactions) {
    if (t.type !== 'gasto' || !t.commitmentKey) continue;
    const prev = lastLinked.get(t.commitmentKey);
    if (!prev || toDate(t.date) > toDate(prev.date)) lastLinked.set(t.commitmentKey, t);
  }
  for (const t of transactions) {
    if (t.type !== 'gasto') continue;
    const m = monthKey(toDate(t.date));
    if (t.commitmentKey && m === thisMonth) {
      if (!linked.has(t.commitmentKey)) linked.set(t.commitmentKey, t);
      continue;
    }
    if (!isFixedTx(t)) continue;
    if (m === thisMonth) fixedThisMonth.push(t);
    else if (m === lastMonth) fixedLastMonth.push(t);
  }

  // 1. Pagos fijos del mes pasado, agrupados por categoría (dos facturas de Claro = un compromiso).
  // Excepción: si en la misma categoría hay pagos con nombres distintos (Arriendo apto 101, Arriendo
  // local, Arriendo finca), cada nombre es su propio compromiso y se paga por separado.
  const descKey = (t: Transaction) => {
    const d = normalize(t.description?.trim() || '');
    return d && d !== normalize(t.category || '') ? d : '';
  };
  const namesByCat = new Map<string, Set<string>>();
  for (const t of fixedLastMonth) {
    const c = normalize(t.category || 'otros');
    if (!namesByCat.has(c)) namesByCat.set(c, new Set());
    namesByCat.get(c)!.add(descKey(t));
  }
  const splitCat = (c: string) => (namesByCat.get(c)?.size || 0) > 1;
  const byCategory = new Map<string, Group>();
  for (const t of fixedLastMonth) {
    const cat = normalize(t.category || 'otros');
    const key = splitCat(cat) ? `${cat}|${descKey(t)}` : cat;
    const day = toDate(t.date).getDate();
    const tx = { amount: t.amount, words: tokens(t.description) };
    const g = byCategory.get(key);
    if (g) {
      g.amount += t.amount;
      g.day = Math.min(g.day, day);
      g.words = Array.from(new Set(g.words.concat(tx.words)));
      g.txs.push(tx);
      if (t.merchant) g.merchants.add(normalize(t.merchant));
      if (!splitCat(cat)) g.title = t.category; // varios pagos en la categoría: se nombra por la categoría
    } else {
      byCategory.set(key, { key, category: t.category, title: t.description?.trim() || t.category, amount: t.amount, day, words: tokens(t.category, t.description), txs: [tx], merchants: new Set(t.merchant ? [normalize(t.merchant)] : []) });
    }
  }
  const groups = Array.from(byCategory.values());

  // Palabras repetidas en varios pagos (p. ej. el nombre del edificio) no sirven para distinguirlos
  const wordCount = new Map<string, number>();
  for (const g of groups) for (const w of g.words) wordCount.set(w, (wordCount.get(w) || 0) + 1);
  const distinctive = (ws: string[]) => ws.filter(w => (wordCount.get(w) || 0) <= 1);

  const matches = (catA: string | undefined, wordsA: string[], catB: string | undefined, wordsB: string[]) => {
    if (catA && catB && normalize(catA) === normalize(catB)) return true;
    const a = distinctive(wordsA);
    return a.some(x => wordsB.some(y => sameWord(x, y)));
  };

  const thisMonthWords = fixedThisMonth.map(t => ({ tx: t, category: t.category, words: tokens(t.category, t.description) }));
  const findPaidThisMonth = (category: string | undefined, words: string[]) =>
    thisMonthWords.find(t => matches(category, words, t.category, t.words))?.tx;
  const paidThisMonth = (category: string | undefined, words: string[]) => !!findPaidThisMonth(category, words);

  const items: Commitment[] = [];
  const paid: PaidCommitment[] = [];
  let paidCount = 0;
  const addPaid = (p: Omit<PaidCommitment, 'paidAt' | 'amount' | 'how'>, tx: Transaction | undefined, expected: number | null) => {
    paidCount++;
    paid.push({ ...p, amount: tx ? tx.amount : expected, paidAt: tx ? toDate(tx.date) : null, how: tx ? 'registrado' : 'marcado' });
  };

  const usedGroups = new Set<string>();
  // En una categoría con varios compromisos (tres arriendos), un pago de este mes cubre solo el que
  // se llama igual (o se le parece por el nombre); si ninguno se parece, el de valor más cercano.
  const takenTx = new Set<Transaction>();
  // De varios pagos que podrían cubrir un compromiso, el que más se le parece: mismo nombre, luego el
  // nombre del pago habitual, luego el valor más cercano al esperado y, si no hay valor, el primero del mes.
  // (Antes se tomaba el más reciente: un segundo arriendo marcado como fijo reemplazaba al primero.)
  const bestOf = (pool: Transaction[], title: string, g: Group | undefined, expected: number | null): Transaction | undefined => {
    if (pool.length <= 1) return pool[0];
    const byTitle = pool.find(t => normalize(t.description || '') === normalize(title))
      ?? (g ? pool.find(t => normalize(t.description || '') === normalize(g.title)) : undefined);
    if (byTitle) return byTitle;
    const ref = expected ?? g?.amount ?? null;
    const sorted = pool.slice().sort((a, b) => ref !== null
      ? Math.abs(a.amount - ref) - Math.abs(b.amount - ref) || toDate(a.date).getTime() - toDate(b.date).getTime()
      : toDate(a.date).getTime() - toDate(b.date).getTime());
    return sorted[0];
  };
  // Palabras que distinguen un compromiso de los otros de su categoría ("hogar" en Claro hogar; "Claro" no)
  const ownWordsOf = (g: Group) => {
    const others = groups.filter(o => o !== g && normalize(o.category) === normalize(g.category)).flatMap(o => tokens(o.title));
    return tokens(g.title).filter(w => !tokens(g.category).includes(w) && !others.some(x => sameWord(w, x)));
  };
  const findForSplit = (g: Group): Transaction | undefined => {
    const cat = normalize(g.category);
    const pool = fixedThisMonth.filter(t => !takenTx.has(t) && normalize(t.category || '') === cat);
    const own = ownWordsOf(g);
    const byName = pool.find(t => normalize(t.description || '') === normalize(g.title))
      ?? pool.find(t => own.length > 0 && tokens(t.description).some(x => own.some(w => sameWord(w, x))));
    if (byName) return byName;
    // Sin nombre que se parezca: solo si hay tantos pagos sin nombre como compromisos sin cubrir
    const unnamed = pool.filter(t => !descKey(t));
    if (!unnamed.length) return undefined;
    return unnamed.sort((a, b) => Math.abs(a.amount - g.amount) - Math.abs(b.amount - g.amount))[0];
  };
  // 2. Recordatorios de pago con vencimiento este mes
  const dueReminders: { r: Reminder; due: Date; words: string[]; group?: Group }[] = [];
  for (const r of reminders) {
    if (!r.active || !isPayable(r)) continue;
    let due: Date | null = null;
    if (r.type === 'monthly' && r.dayOfMonth) {
      if (monthlyOccursIn(r, year, month)) due = dayInMonth(year, month, r.dayOfMonth);
      else {
        // No toca este mes: que el pago del mes pasado tampoco aparezca como pendiente
        const g = r.category
          ? groups.find(x => normalize(x.category) === normalize(r.category!))
          : groups.find(x => matches(undefined, tokens(r.title), x.category, x.words));
        if (g) usedGroups.add(g.key);
      }
    }
    else if (r.type === 'yearly' && r.date) {
      const [, m, d] = r.date.split('-').map(Number);
      if (m - 1 === month) due = dayInMonth(year, month, d);
    }
    else if (r.type === 'once' && r.date?.startsWith(thisMonth)) {
      const [y, m, d] = r.date.split('-').map(Number);
      due = new Date(y, m - 1, d);
    }
    if (!due) continue;
    const words = tokens(r.title, r.category);
    // Con categoría, solo cuenta un pago de esa misma categoría (las palabras sueltas como el nombre de
    // la ciudad confunden: "Claro Manizales" no es "Aguas de Manizales"); sin categoría, por palabras
    // Mismo nombre que un pago fijo del mes pasado = el mismo compromiso, aunque la categoría
    // no coincida (recordatorio "Google AI pro" en Play Store y el pago "Google AI pro" en Google)
    const sameTitle = groups.find(g => normalize(g.title) === normalize(r.title));
    // Con comercio (Alcanos, Google AI Pro): solo los pagos de ese comercio, aunque estén en otra
    // categoría o en la categoría vieja con el nombre del comercio; nunca otro de la misma categoría
    const mer = r.merchant ? normalize(r.merchant) : '';
    const group = sameTitle
      ?? (mer ? groups.find(g => g.merchants.has(mer) || normalize(g.category) === mer) : undefined)
      ?? (!mer && r.category ? (() => {
        const inCat = groups.filter(g => normalize(g.category) === normalize(r.category!) && !dueReminders.some(x => x.group === g));
        const own = tokens(r.title).filter(w => !tokens(r.category).includes(w));
        return inCat.find(g => own.some(w => ownWordsOf(g).some(x => sameWord(w, x)))) ?? inCat[0]
          ?? groups.find(g => normalize(g.category) === normalize(r.category!));
      })() : undefined)
      ?? (!mer && !r.category ? groups.find(g => matches(undefined, words, g.category, g.words)) : undefined);
    dueReminders.push({ r, due, words, group });
  }

  const lastPaidById = new Map<string, number>();
  const amountUpdates: { id: string; amount: number }[] = [];
  for (const { r, due, words, group } of dueReminders) {
    if (group) usedGroups.add(group.key);

    // Varios recordatorios en la misma categoría (Claro panorama y Claro Manizales): cada uno toma
    // el pago del mes pasado que más se le parece, y se reconoce como pagado solo por su nombre
    const shared = !!group && dueReminders.filter(x => x.group === group).length > 1;
    const ownWords = shared ? words.filter(w => !tokens(group!.category).includes(w)) : words;
    const merchantPay = r.merchant ? lastPaymentFor(r, transactions) : null;
    // El valor que se espera es el del último pago (las facturas cambian cada mes: Alcanos, EPM...), no el
    // que se escribió al crear el recordatorio. Primero el último gasto unido a este recordatorio; si no, el
    // último pago de su comercio, solo cuando ningún otro recordatorio comparte ese comercio (EPM con
    // "Luz" y "Agua" mezclaría valores). Sin pagos, el valor escrito en el recordatorio.
    const ownLinked = r.id ? lastLinked.get(`r:${r.id}`) : undefined;
    const merchantAlone = !!r.merchant && !reminders.some(o => o !== r && o.active && o.merchant && normalize(o.merchant) === normalize(r.merchant!));
    const lastPaid = ownLinked ? ownLinked.amount : merchantAlone && merchantPay ? merchantPay.amount : null;
    if (lastPaid !== null) lastPaidById.set(r.id || '', lastPaid);
    let amount: number | null = lastPaid ?? (r.amount && r.amount > 0 ? r.amount : merchantPay ? merchantPay.amount : group ? group.amount : null);
    if (shared && lastPaid === null && !(r.amount && r.amount > 0) && !merchantPay) {
      const best = group!.txs.find(t => ownWords.some(w => t.words.some(x => sameWord(w, x))));
      amount = best ? best.amount : null;
    }

    const key = r.id ? `r:${r.id}` : `t:${normalize(r.title)}`;
    if (amount === null) {
      const sharedCat = reminders.some(o => o !== r && o.active && o.category && r.category && normalize(o.category) === normalize(r.category));
      amount = lastPaymentFor(r, transactions, sharedCat)?.amount ?? null;
    }

    // Varios recordatorios del mismo comercio (EPM: "Luz Manizales" y "EPM APTO 101"): un pago solo
    // cubre el recordatorio cuyo nombre se le parece, no todos los de ese comercio
    const sameMerchant = r.merchant
      ? reminders.filter(o => o !== r && o.active && isPayable(o) && o.merchant && normalize(o.merchant) === normalize(r.merchant!))
      : [];
    const otherWords = new Set(sameMerchant.flatMap(o => tokens(o.title)));
    const ownTitleWords = tokens(r.title).filter(w => !otherWords.has(w));
    const isThisOne = (t: Transaction) => sameMerchant.length === 0
      || normalize(t.description || '') === normalize(r.title)
      || tokens(t.description).some(x => ownTitleWords.some(w => sameWord(w, x)));
    // Un pago de otra categoría que tiene su propio recordatorio (Agua → "Aguas de Manizales")
    // no cubre este recordatorio aunque sea del mismo comercio (EPM Manizales cobra varias cosas)
    const belongsToOther = (t: Transaction) => !!r.category && !!t.category
      && normalize(t.category) !== normalize(r.category)
      && reminders.some(o => o !== r && o.active && isPayable(o) && !!o.category && normalize(o.category) === normalize(t.category));
    const merchantPaid = (t: Transaction) => !!r.merchant && isThisOne(t) && !belongsToOther(t) && (
      normalize(t.merchant || '') === normalize(r.merchant) || normalize(t.category) === normalize(r.merchant)
      || (!!group && normalize(t.category) === normalize(group.category) && normalize(t.description || '') === normalize(group.title)));
    const marked = (r.paidDates || []).includes(dateKey(due));
    // También el que se unió al pago habitual antes de crear este recordatorio ("c:arriendo")
    const linkedTx = linked.get(key) ?? (group ? linked.get(`c:${group.key}`) : undefined);
    const coveringTx = r.merchant ? fixedThisMonth.find(merchantPaid) : shared
      ? fixedThisMonth.find(t => normalize(t.category) === normalize(group!.category) && tokens(t.description).some(x => ownWords.some(w => sameWord(w, x))))
      : r.category && group && splitCat(normalize(r.category))
        // Varios compromisos en la categoría (tres arriendos): solo cubre el pago de su arriendo
        ? (fixedThisMonth.find(t => !takenTx.has(t) && normalize(t.category || '') === normalize(r.category!) && normalize(t.description || '') === normalize(r.title)) ?? findForSplit(group))
      : r.category
        ? bestOf(fixedThisMonth.filter(t => !takenTx.has(t) && (normalize(t.category) === normalize(r.category!)
            || (!!group && normalize(t.category) === normalize(group.category) && normalize(t.description || '') === normalize(r.title)))), r.title, group, (r.amount && r.amount > 0) ? r.amount : group ? group.amount : null)
        : findPaidThisMonth(undefined, words) || (group ? findPaidThisMonth(group.category, group.words) : undefined);
    if (coveringTx) takenTx.add(coveringTx);
    // El pago de este mes (unido o reconocido) es el valor más reciente; si no hay, el último pago conocido
    // (con varios recordatorios en la misma categoría el pago reconocido es una suposición: no se guarda)
    const realAmount = (linkedTx ?? (marked || shared ? undefined : coveringTx))?.amount ?? lastPaidById.get(r.id || '') ?? null;
    if (r.id && realAmount && realAmount > 0 && Math.round(realAmount) !== Math.round(r.amount || 0)) {
      amountUpdates.push({ id: r.id, amount: realAmount });
    }
    if (linkedTx || marked || coveringTx) {
      addPaid({ key, title: r.title, category: r.category || group?.category || '', dueDate: due }, linkedTx ?? (marked ? undefined : coveringTx), amount);
      continue;
    }
    if (skipped.includes(skipEntry(thisMonth, key))) continue;

    items.push({
      key, title: r.title, category: r.category || group?.category || '',
      dueDate: due, amount, reminder: r, exactDate: true,
      daysLeft: Math.round((due.getTime() - today.getTime()) / 86400000),
    });
  }

  // 3. Pagos fijos del mes pasado sin recordatorio
  for (const g of groups) {
    if (usedGroups.has(g.key)) continue;
    const key = `c:${g.key}`;
    const split = splitCat(normalize(g.category));
    const paidTx = linked.get(key) ?? (split ? findForSplit(g) : findPaidThisMonth(g.category, g.words));
    if (paidTx) takenTx.add(paidTx);
    if (paidTx) { addPaid({ key, title: g.title, category: g.category, dueDate: dayInMonth(year, month, g.day) }, paidTx, g.amount); continue; }
    if (skipped.includes(skipEntry(thisMonth, key))) continue;
    const due = dayInMonth(year, month, g.day);
    items.push({
      key, title: g.title, category: g.category, dueDate: due, amount: g.amount, exactDate: false,
      daysLeft: Math.round((due.getTime() - today.getTime()) / 86400000),
    });
  }

  // 4. Cuotas de deudas (las que yo debo) con día de pago
  for (const d of debts) {
    if (d.status !== 'pending' || d.direction === 'me_deben' || !d.paymentDay || !d.installment || !d.id) continue;
    const due = dayInMonth(year, month, d.paymentDay);
    const start = toDate(d.createdAt);
    // La primera cuota se paga al mes siguiente de tomar el crédito
    if (!isNaN(start.getTime()) && due.getTime() - start.getTime() < 20 * 86400000) continue;
    const key = `d:${d.id}`;
    const payNow = (d.payments || []).find(p => monthKey(toDate(p.date)) === thisMonth);
    if (payNow) {
      paidCount++;
      paid.push({ key, title: `Cuota ${d.title}`, category: 'Deudas', dueDate: due, amount: (payNow as any).amount ?? d.installment, paidAt: toDate(payNow.date), how: 'abono' });
      continue;
    }
    if (skipped.includes(skipEntry(thisMonth, key))) continue;
    items.push({
      key, title: `Cuota ${d.title}`, category: 'Deudas', dueDate: due, amount: d.installment, debt: d, exactDate: true,
      daysLeft: Math.round((due.getTime() - today.getTime()) / 86400000),
    });
  }

  // Pagos repetidos: el mismo pago fijo (misma categoría) registrado más de una vez este mes
  const extra: PaidCommitment[] = [];
  for (const p of paid) {
    if (p.how === 'abono') continue;
    // Si hay dos compromisos de la misma categoría (dos facturas de luz de dos casas), no es un pago repetido
    if (paid.filter(x => normalize(x.category) === normalize(p.category)).length > 1) continue;
    const same = fixedThisMonth.filter(t => t.type === 'gasto' && normalize(t.category) === normalize(p.category));
    if (same.length < 2) continue;
    // Con un solo compromiso de esa categoría, cualquier otro pago fijo de lo mismo en el mes es un repetido,
    // aunque se haya anotado con otro comercio (p. ej. "EPM Manizales" y luego "Aguas de Manizales")
    // Solo cuenta como repetido un pago de valor parecido (±15 %); uno distinto (otro arriendo de 37.500
    // junto a uno de 1.500.000) es otro gasto fijo de la misma categoría y se muestra aparte, pagado.
    const ref = p.amount ?? 0;
    const similar = (t: Transaction) => ref > 0 && Math.abs(t.amount - ref) <= ref * 0.15;
    const dupes = same.filter(similar);
    if (dupes.length >= 2) {
      const all = dupes.slice().sort((a, b) => toDate(a.date).getTime() - toDate(b.date).getTime());
      p.repeats = all.map(t => ({ amount: t.amount, date: toDate(t.date), description: t.description }));
    }
    for (const t of same) {
      if (similar(t) || takenTx.has(t) || Array.from(linked.values()).includes(t)) continue;
      takenTx.add(t);
      extra.push({ key: `x:${t.id || t.description}`, title: t.description?.trim() || t.category, category: t.category, dueDate: toDate(t.date), amount: t.amount, paidAt: toDate(t.date), how: 'registrado' });
    }
  }
  for (const e of extra) { paid.push(e); paidCount++; }

  items.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  return {
    amountUpdates,
    pending: items,
    pendingTotal: items.reduce((s, c) => s + (c.amount || 0), 0),
    paidCount,
    paid: paid.sort((a, b) => (b.paidAt?.getTime() ?? b.dueDate.getTime()) - (a.paidAt?.getTime() ?? a.dueDate.getTime())),
    month: thisMonth,
  };
}

/**
 * Compromisos de cualquier mes (YYYY-MM): el actual con la fecha de hoy; un mes pasado como
 * quedó al final de ese mes; un mes futuro como se ve el primer día (con los pagos de este mes).
 */
export function getCommitmentsForMonth(
  month: string, transactions: Transaction[], reminders: Reminder[], skipped: string[] = [], debts: Debt[] = [], now = new Date(),
): CommitmentsSummary {
  const [y, m] = month.split('-').map(Number);
  const current = monthKey(now);
  const ref = month === current ? now : month < current ? new Date(y, m, 0, 23, 59) : new Date(y, m - 1, 1, 0, 1);
  return getCommitments(transactions, reminders, skipped, ref, debts);
}

// ─── Proponer un recordatorio para un gasto fijo ─────────────────────────────

/**
 * Gasto fijo que ya se repitió (pagado el mes pasado y este mes) y no tiene recordatorio: FLOWI
 * propone recordarlo, una sola vez por cada uno (`asked` = claves ya respondidas, con sí o con no).
 */
export function reminderSuggestion(summary: Pick<CommitmentsSummary, 'paid'>, asked: string[] = []): PaidCommitment | null {
  return summary.paid.find(p => p.key.startsWith('c:') && p.how === 'registrado' && !asked.includes(p.key)) ?? null;
}

/** Recordatorio mensual listo para guardar a partir de un compromiso (mismo nombre, día y valor). */
export function reminderFromCommitment(c: { title: string; category: string; dueDate: Date; amount: number | null }): Omit<Reminder, 'id' | 'userId'> {
  return {
    isPayment: true,
    title: c.title,
    ...(c.category ? { category: c.category } : {}),
    type: 'monthly',
    dayOfMonth: c.dueDate.getDate(),
    ...(c.amount ? { amount: c.amount } : {}),
    time: '08:00',
    sound: true,
    pushEnabled: true,
    inAppEnabled: true,
    active: true,
  };
}

// ─── Unir un gasto con su compromiso ──────────────────────────────────────────

const near = (a: number, b: number) => (a > 0 && b > 0 ? Math.min(a, b) / Math.max(a, b) : 0);

// Qué tanto se parece un gasto a un compromiso: valor, nombre, categoría y fecha (más alto = más parecido)
export function commitmentMatchScore(
  c: { title: string; category: string; amount: number | null; dueDate: Date; reminder?: Reminder },
  t: { amount: number; category?: string; description?: string; merchant?: string | null; date?: any },
): number {
  let s = 0;
  const ratio = c.amount ? near(c.amount, t.amount) : 0;
  if (ratio >= 0.99) s += 4; else if (ratio >= 0.9) s += 2.5; else if (ratio >= 0.7) s += 1;
  const cw = tokens(c.title, c.reminder?.merchant || '');
  const tw = tokens(t.description, t.merchant || '');
  if (cw.some(a => tw.some(b => sameWord(a, b)))) s += 3;
  if (c.category && t.category && normalize(c.category) === normalize(t.category)) s += 2;
  if (c.reminder?.merchant && t.merchant && normalize(c.reminder.merchant) === normalize(t.merchant)) s += 2;
  if (t.date) {
    const days = Math.abs(toDate(t.date).getTime() - c.dueDate.getTime()) / 86400000;
    if (days <= 5) s += 1; else if (days <= 15) s += 0.5;
  }
  return s;
}

/** Compromisos ordenados del más parecido al menos parecido a un gasto (para el recibo leído). */
export function rankCommitmentsFor<C extends Commitment>(pending: C[], t: Parameters<typeof commitmentMatchScore>[1]): C[] {
  return pending
    .filter(c => !c.debt) // las cuotas de deudas se pagan con un abono, no con un gasto
    .map(c => ({ c, s: commitmentMatchScore(c, t) }))
    .sort((a, b) => b.s - a.s || a.c.dueDate.getTime() - b.c.dueDate.getTime())
    .map(x => x.c);
}

/**
 * Gastos que pueden ser el pago de un compromiso: los del mes del vencimiento (y los últimos días
 * del mes anterior) que no pagan ya otro compromiso, del más parecido al menos parecido.
 */
export function expensesForCommitment(c: Commitment, transactions: Transaction[]): Transaction[] {
  const from = new Date(c.dueDate.getFullYear(), c.dueDate.getMonth(), 1).getTime() - 10 * 86400000;
  const to = new Date(c.dueDate.getFullYear(), c.dueDate.getMonth() + 1, 1).getTime();
  return transactions
    .filter(t => t.type === 'gasto' && t.id && !t.commitmentKey)
    .filter(t => { const d = toDate(t.date).getTime(); return d >= from && d < to; })
    .map(t => ({ t, s: commitmentMatchScore(c, t) }))
    .sort((a, b) => b.s - a.s || toDate(b.t.date).getTime() - toDate(a.t.date).getTime())
    .map(x => x.t);
}

/** Lo que se le cambia a un gasto para que pague un compromiso: queda como gasto fijo y unido a él. */
export function linkFields(c: Pick<Commitment, 'key'>): Pick<Transaction, 'isFixed' | 'commitmentKey'> {
  return { isFixed: true, commitmentKey: c.key };
}

export function commitmentWhen(c: Commitment): string {
  const day = c.dueDate.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' }).replace('.', '');
  if (!c.exactDate) return c.daysLeft < 0 ? `Lo sueles pagar el ${c.dueDate.getDate()}` : `Hacia el ${day}`;
  if (c.daysLeft < -1) return `Venció hace ${-c.daysLeft} días`;
  if (c.daysLeft === -1) return 'Venció ayer';
  if (c.daysLeft === 0) return 'Vence hoy';
  if (c.daysLeft === 1) return 'Vence mañana';
  return `Vence el ${day}`;
}
