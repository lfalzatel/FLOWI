import { currentLocale, tr } from '@/lib/i18n';
import { Investment, InvestmentFunding, InvestmentKind } from './firestore';

// Cálculos de "Mis inversiones" (CDT).
// Si el banco informa los intereses del periodo se usan tal cual; si no, se estiman con la
// tasa efectiva anual: capital × ((1 + E.A.)^(días/360) − 1), con días contados como los bancos
// colombianos (meses de 30 días, año de 360: 18 oct → 29 ene = 101 días). Lo ganado a la fecha se reparte
// en proporción a los días corridos (los CDT pagan al vencer, así que es lo que "llevas").

const DAY = 86400000;

export const DEFAULT_WITHHOLDING = 4; // % de retención en la fuente sobre los rendimientos de un CDT

export function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY);

// Días entre dos fechas con la convención 30/360 de los bancos
export function days360(a: Date, b: Date): number {
  let d1 = a.getDate(), d2 = b.getDate();
  if (d1 === 31) d1 = 30;
  if (d2 === 31 && d1 === 30) d2 = 30;
  return (b.getFullYear() - a.getFullYear()) * 360 + (b.getMonth() - a.getMonth()) * 30 + (d2 - d1);
}

export function addMonthsKey(start: string, months: number): string {
  const d = parseDay(start);
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d.getDate(), last));
  return dayKey(target);
}

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function estimateInterest(amount: number, rateEA: number, days: number): number {
  if (amount <= 0 || rateEA <= 0 || days <= 0) return 0;
  return Math.round(amount * (Math.pow(1 + rateEA / 100, days / 360) - 1));
}

export interface InvestmentStatus {
  termDays: number;
  elapsedDays: number;
  daysLeft: number;         // negativo si ya venció
  progress: number;         // 0..1
  interest: number;         // intereses brutos del periodo
  isEstimate: boolean;
  earnedToDate: number;
  withholding: number;
  netInterest: number;
  netAtMaturity: number;    // capital + intereses − retención
  matured: boolean;
}

export function investmentStatus(inv: Investment, now = new Date()): InvestmentStatus {
  const start = parseDay(inv.startDate);
  const end = parseDay(inv.maturityDate);
  const termDays = Math.max(1, days360(start, end));
  const realTerm = Math.max(1, daysBetween(start, end));
  const daysLeft = daysBetween(now, end);
  const progress = Math.min(1, Math.max(0, daysBetween(start, now)) / realTerm);
  const elapsedDays = Math.round(termDays * progress);
  const isEstimate = !(inv.bankInterest && inv.bankInterest > 0);
  const interest = isEstimate ? estimateInterest(inv.amount, inv.rateEA, termDays) : Math.round(inv.bankInterest!);
  const withholding = Math.round(interest * (inv.withholdingPct ?? DEFAULT_WITHHOLDING) / 100);
  const netInterest = interest - withholding;
  return {
    termDays, elapsedDays, daysLeft, progress, interest, isEstimate,
    earnedToDate: Math.round(interest * progress),
    withholding, netInterest,
    netAtMaturity: inv.amount + netInterest,
    matured: daysLeft <= 0,
  };
}

export interface PortfolioSummary {
  active: Investment[];
  invested: number;         // lo que vale hoy todo (CDT + ahorro + fondos)
  earnedToDate: number;     // ganado a la fecha en total
  netInterest: number;      // intereses de los CDT al vencer, después de retención
  avgRate: number;          // E.A. promedio de CDT y ahorros, ponderada por capital
  next: { inv: Investment; daysLeft: number } | null; // próximo CDT en vencer
}

export function portfolioSummary(investments: Investment[], now = new Date()): PortfolioSummary {
  const active = investments.filter(i => i.status === 'activo');
  let invested = 0, earned = 0, net = 0, weighted = 0;
  let next: PortfolioSummary['next'] = null;
  let rated = 0;
  for (const inv of active) {
    const v = investmentValue(inv, now);
    invested += v.value;
    earned += v.earned;
    if (inv.rateEA > 0 && kindOf(inv) !== 'fondo' && kindOf(inv) !== 'pension') { weighted += v.invested * inv.rateEA; rated += v.invested; }
    if (kindOf(inv) !== 'cdt') continue;
    const s = investmentStatus(inv, now);
    net += s.netInterest;
    if (!next || s.daysLeft < next.daysLeft) next = { inv, daysLeft: s.daysLeft };
  }
  return { active, invested, earnedToDate: earned, netInterest: net, avgRate: rated ? weighted / rated : 0, next };
}

// Activos primero, por fecha de vencimiento; luego los cerrados
export function sortInvestments(list: Investment[]): Investment[] {
  return [...list].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'activo' ? -1 : 1;
    return a.maturityDate.localeCompare(b.maturityDate);
  });
}

// Plata del mes que se fue a CDT desde una cuenta: ya no está disponible para gastar,
// pero tampoco es un gasto (cuenta como ahorro)
export function monthSavings(investments: Investment[], now = new Date()): number {
  const y = now.getFullYear(), m = now.getMonth();
  let total = 0;
  for (const inv of investments) {
    for (const f of inv.fundings || []) {
      if (!f.accountId) continue;
      const d = new Date(f.at);
      if (d.getFullYear() === y && d.getMonth() === m) total += f.amount;
    }
    for (const f of inv.payouts || []) {
      if (!f.accountId || f.kind !== 'retiro') continue;
      const d = new Date(f.at);
      if (d.getFullYear() === y && d.getMonth() === m) total -= f.amount;
    }
  }
  return Math.max(0, total);
}

export const KIND_INFO: Record<InvestmentKind, { label: string; short: string; examples: string }> = {
  cdt: { label: 'CDT', short: 'CDT', examples: 'Plazo fijo en un banco' },
  ahorro: { label: 'Ahorro que paga intereses', short: 'Ahorro', examples: 'Nu (Cajitas), Lulo, Pibank, Ualá' },
  fondo: { label: 'Acciones y fondos', short: 'Inversión', examples: 'Trii, tyba, fondos del banco' },
  pension: { label: 'Pensión voluntaria', short: 'Pensión', examples: 'Porvenir, Protección, Skandia' },
};

export const kindOf = (inv: Investment): InvestmentKind => inv.kind || 'cdt';

const sumAt = (list: InvestmentFunding[] | undefined, kind: InvestmentFunding['kind'], from?: string) =>
  (list || []).filter(f => f.kind === kind && (!from || f.at >= from)).reduce((s, f) => s + f.amount, 0);

export interface InvestmentValue {
  invested: number;   // lo que la persona puso (capital)
  value: number;      // lo que vale hoy
  earned: number;     // value − invested (aprox. en ahorro; real según el valor actualizado en fondos)
  isEstimate: boolean;
}

// Ahorro con intereses: el saldo crece cada día con la tasa E.A.; depósitos y retiros desde startDate.
// También devuelve los intereses de cada mes, para verlos en Movimientos como en el extracto.
function savingsRun(inv: Investment, now: Date) {
  const start = parseDay(inv.startDate);
  const startIso = start.toISOString();
  const daily = Math.pow(1 + (inv.rateEA || 0) / 100, 1 / 365) - 1;
  const events: { day: number; amount: number }[] = [];
  for (const f of inv.fundings || []) if (f.kind === 'deposito' && f.at >= startIso) events.push({ day: daysBetween(start, new Date(f.at)), amount: f.amount });
  for (const f of inv.payouts || []) if (f.kind === 'retiro' && f.at >= startIso) events.push({ day: daysBetween(start, new Date(f.at)), amount: -f.amount });
  const total = Math.max(0, daysBetween(start, now));
  let value = inv.amount;
  let invested = inv.amount;
  const months: { key: string; amount: number }[] = [];
  for (let d = 0; d < total; d++) {
    for (const e of events) if (e.day === d) { value += e.amount; invested += e.amount; }
    const gain = value * daily;
    value += gain;
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + d);
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}`;
    if (months.length && months[months.length - 1].key === key) months[months.length - 1].amount += gain;
    else months.push({ key, amount: gain });
  }
  for (const e of events) if (e.day >= total) { value += e.amount; invested += e.amount; }
  return { value: Math.max(0, value), invested, months };
}

function savingsValue(inv: Investment, now: Date): InvestmentValue {
  const r = savingsRun(inv, now);
  return { invested: r.invested, value: Math.round(r.value), earned: Math.round(r.value - r.invested), isEstimate: true };
}

/** Intereses de un ahorro mes a mes (aprox.): fecha del último día del mes (o hoy, si es el mes en curso) y el valor. */
export function savingsInterestByMonth(inv: Investment, now = new Date()): { at: string; month: string; amount: number; partial: boolean }[] {
  if (kindOf(inv) !== 'ahorro' || !(inv.rateEA > 0)) return [];
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return savingsRun(inv, now).months.filter(m => Math.round(m.amount) > 0).map(m => {
    const [y, mo] = m.key.split('-').map(Number);
    const partial = m.key === today;
    const at = partial ? now : new Date(y, mo, 0, 23, 59);
    return { at: at.toISOString(), month: m.key, amount: Math.round(m.amount), partial };
  });
}

// Fondos, acciones, pensión: lo invertido y el último valor que la persona anotó
function fundValue(inv: Investment): InvestmentValue {
  const invested = inv.amount + sumAt(inv.fundings, 'deposito') - sumAt(inv.payouts, 'retiro');
  const value = inv.currentValue ?? invested;
  return { invested, value, earned: value - invested, isEstimate: false };
}

export function investmentValue(inv: Investment, now = new Date()): InvestmentValue {
  const k = kindOf(inv);
  if (k === 'ahorro') return savingsValue(inv, now);
  if (k === 'fondo' || k === 'pension') return fundValue(inv);
  const s = investmentStatus(inv, now);
  return { invested: inv.amount, value: inv.amount + s.earnedToDate, earned: s.earnedToDate, isEstimate: s.isEstimate };
}

/**
 * Lo que cambia en una inversión al depositarle (botón "Depositar" y asistente de voz).
 * Ahorro: queda en los depósitos y gana intereses desde ese día. Fondos y pensión: sube también el valor actual.
 * CDT: un abono que sube el capital del periodo.
 */
export function depositPatch(inv: Investment, value: number, accountId: string | null, now = new Date(), dates: Date[] = [now]): Partial<Investment> {
  const k = kindOf(inv);
  // Uno o varios depósitos del mismo valor (p. ej. las cuotas mensuales de un ahorro programado), cada uno con su fecha
  const list = dates.length ? dates : [now];
  const total = value * list.length;
  if (k === 'cdt') {
    return { amount: inv.amount + total, fundings: [...(inv.fundings || []), ...list.map(d => ({ at: d.toISOString(), amount: value, accountId, kind: 'abono' as const }))] };
  }
  const data: Partial<Investment> = { fundings: [...(inv.fundings || []), ...list.map(d => ({ at: d.toISOString(), amount: value, accountId, kind: 'deposito' as const }))] };
  if (k !== 'ahorro') data.currentValue = Math.max(0, investmentValue(inv, now).value + total);
  return data;
}

/** Fechas de N cuotas mensuales desde `start` (aaaa-mm-dd), sin pasar de hoy. Hoy usa la hora actual; los días pasados, el mediodía. */
export function monthlyDates(start: string, count: number, now = new Date()): Date[] {
  const today = dayKey(now);
  const out: Date[] = [];
  for (let i = 0; i < Math.max(1, count); i++) {
    const key = addMonthsKey(start, i);
    if (key > today) break;
    out.push(key === today ? now : new Date(`${key}T12:00:00`));
  }
  return out;
}

export function formatDay(s: string): string {
  return parseDay(s).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
}

export function whenText(daysLeft: number): string {
  if (daysLeft < 0) return daysLeft === -1 ? tr('venció hace 1 día') : tr('venció hace {n} días', { n: -daysLeft });
  if (daysLeft === 0) return tr('vence hoy');
  if (daysLeft === 1) return tr('vence mañana');
  return tr('vence en {n} días', { n: daysLeft });
}

/**
 * Corregir (fecha o monto) o borrar un depósito o retiro ya registrado, sin rehacer el ahorro.
 * Ahorro: el saldo se recalcula solo. Fondos y pensión: el valor actual se mueve en la misma diferencia.
 * CDT: un abono también cambia el capital.
 */
export function editMovePatch(inv: Investment, list: 'fundings' | 'payouts', index: number, change: { at: string; amount: number } | null): Partial<Investment> {
  const items = [...((list === 'fundings' ? inv.fundings : inv.payouts) || [])];
  const old = items[index];
  if (!old) return {};
  const amount = change ? change.amount : 0;
  if (change) items[index] = { ...old, at: change.at, amount };
  else items.splice(index, 1);
  const delta = amount - old.amount; // cuánto cambia el movimiento (borrar = −monto)
  const data: Partial<Investment> = list === 'fundings' ? { fundings: items } : { payouts: items };
  const k = kindOf(inv);
  if (k === 'cdt' && list === 'fundings' && old.kind === 'abono') data.amount = Math.max(0, inv.amount + delta);
  if ((k === 'fondo' || k === 'pension') && inv.currentValue != null) {
    data.currentValue = Math.max(0, inv.currentValue + (list === 'fundings' ? delta : -delta));
  }
  return data;
}
