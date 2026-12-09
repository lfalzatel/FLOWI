import { Account, AccountKind, Debt, Investment, InvestmentFunding, Transaction, Transfer, calculateDebtInterest } from './firestore';
import { investmentValue } from './investments';
import { normalizeText } from './categories';
import { moneyMoves } from './shared';

// Saldos de cuentas y patrimonio neto.
//
// Saldo de una cuenta = saldo base (lo que la persona escribió o ajustó en baseAt)
//   + ingresos de la cuenta − gastos de la cuenta + transferencias que llegan − las que salen,
//   contando solo lo fechado desde baseAt.
// Un movimiento pertenece a la cuenta cuyo medio de pago coincide ("Bancolombia", "Nequi"…);
// si no dice con qué se pagó (o el medio no está en ninguna cuenta), va a la cuenta principal.

export const KIND_LABEL: Record<AccountKind, string> = {
  banco: 'Banco', billetera: 'Billetera digital', efectivo: 'Efectivo', credito: 'Tarjeta de crédito',
};
export const KIND_EMOJI: Record<AccountKind, string> = { banco: '🏦', billetera: '📱', efectivo: '💵', credito: '💳' };

function toDate(v: any): Date {
  if (v instanceof Date) return v;
  if (v && typeof v.toDate === 'function') return v.toDate();
  return new Date(v);
}

export type Movement =
  | { kind: 'tx'; date: Date; amount: number; label: string; tx: Transaction }
  | { kind: 'transfer'; date: Date; amount: number; label: string; transfer: Transfer }
  | { kind: 'cdt'; date: Date; amount: number; label: string }
  | { kind: 'debt'; date: Date; amount: number; label: string; debt: Debt }
  | { kind: 'base'; date: Date; amount: number; label: string };

export interface AccountState {
  account: Account;
  balance: number;
  movements: Movement[]; // del más reciente al más antiguo; signo según la cuenta
  earlier: Movement[];   // abonos a la tarjeta de antes de su saldo inicial o último ajuste: ya incluidos en él (no suman)
}

/** Medios de pago de una cuenta. Una cuenta sin medios (nombre que no es un banco conocido, o cuyo medio ya
 *  lo tenía otra cuenta) usa su propio nombre: así aparece para elegirla en los gastos y su saldo se mueve. */
export function methodsOf(a: Pick<Account, 'name' | 'methods'>): string[] {
  const list = (a.methods || []).filter(Boolean);
  return list.length ? list : (a.name?.trim() ? [a.name.trim()] : []);
}

/** Cómo mostrar un medio de pago en los botones: con el nombre que le pusiste a la cuenta ("Visa Oro") si
 *  es de una sola cuenta tuya; si no (o si ninguna cuenta lo usa), el medio tal cual ("Tarjeta crédito"). */
export function paymentLabel(method: string, accounts: Pick<Account, 'name' | 'methods' | 'archived'>[]): string {
  const k = normalizeText(method);
  const own = accounts.filter(a => !a.archived && methodsOf(a).some(m => normalizeText(m) === k));
  return own.length === 1 && own[0].name?.trim() ? own[0].name.trim() : method;
}

// ¿A qué cuenta va un movimiento? (id o null si no hay cuentas que lo reciban)
export function accountFor(tx: Transaction, accounts: Account[]): string | null {
  const active = accounts.filter(a => !a.archived && a.id);
  if (tx.accountId && active.some(a => a.id === tx.accountId)) return tx.accountId;
  const pm = tx.paymentMethod ? normalizeText(tx.paymentMethod) : '';
  if (pm) {
    const hit = active.find(a => methodsOf(a).some(m => normalizeText(m) === pm));
    if (hit) return hit.id!;
  }
  const main = active.find(a => a.isDefault);
  return main ? main.id! : null;
}

export function accountStates(accounts: Account[], transactions: Transaction[], transfers: Transfer[], investments: Investment[] = [], debts: Debt[] = []): AccountState[] {
  const states = new Map<string, AccountState>();
  for (const a of accounts) {
    if (!a.id || a.archived) continue;
    states.set(a.id, {
      account: a, balance: a.baseBalance, earlier: [],
      movements: [{ kind: 'base', date: new Date(a.baseAt), amount: a.baseBalance, label: a.adjustments?.length ? 'Saldo ajustado' : 'Saldo inicial' }],
    });
  }
  for (const t of transactions) {
    const id = accountFor(t, accounts);
    const st = id ? states.get(id) : undefined;
    if (!st) continue;
    // Un gasto compartido mueve la plata real: el total si pagaste tú, y lo que te devuelven o pagas después
    for (const m of moneyMoves(t)) {
      // Un abono puede entrar a otra cuenta (p. ej. el gasto fue con la tarjeta y te pagaron por Nequi)
      const target = (m.accountId && states.get(m.accountId)) || st;
      if (m.date.getTime() < new Date(target.account.baseAt).getTime()
          && !(t.countBefore === target.account.id && !isAbsorbed(target.account, `tx:${t.id}`))) continue;
      target.balance += m.amount;
      target.movements.push({ kind: 'tx', date: m.date, amount: m.amount, label: m.label, tx: t });
    }
  }
  for (const tr of transfers) {
    const date = new Date(tr.date);
    const from = states.get(tr.fromId);
    const to = states.get(tr.toId);
    const counts = (a: Account) => date.getTime() >= new Date(a.baseAt).getTime() || (!!tr.countBefore && !isAbsorbed(a, `tr:${tr.id}`));
    if (from && counts(from.account)) {
      from.balance -= tr.amount;
      const toCard = to?.account.kind === 'credito';
      from.movements.push({ kind: 'transfer', date, amount: -tr.amount, label: `${toCard ? 'Abono a' : 'A'} ${to?.account.name || 'otra cuenta'}`, transfer: tr });
    }
    const toLabel = `${to?.account.kind === 'credito' ? 'Abono desde' : 'Desde'} ${from?.account.name || 'otra cuenta'}`;
    if (to && counts(to.account)) {
      to.balance += tr.amount;
      to.movements.push({ kind: 'transfer', date, amount: tr.amount, label: toLabel, transfer: tr });
    } else if (to && to.account.kind === 'credito') {
      // Abono de antes del ajuste de la tarjeta: no suma (el ajuste ya lo incluye), pero se muestra aparte
      to.earlier.push({ kind: 'transfer', date, amount: tr.amount, label: toLabel, transfer: tr });
    }
  }
  // CDT: lo que salió de una cuenta para abrirlo o abonarle, y lo que volvió al pagarlo
  const cdtMove = (f: InvestmentFunding, sign: 1 | -1, inv: Investment) => {
    const st = f.accountId ? states.get(f.accountId) : undefined;
    if (!st) return;
    const date = new Date(f.at);
    if (date.getTime() < new Date(st.account.baseAt).getTime()) return;
    st.balance += sign * f.amount;
    const k = inv.kind || 'cdt';
    const name = k === 'cdt' ? `CDT ${inv.bank}` : inv.note ? `${inv.bank} · ${inv.note}` : inv.bank;
    const what = f.kind === 'pago' ? 'Te pagaron' : f.kind === 'deposito' || f.kind === 'abono' ? 'Depósito a' : f.kind === 'retiro' ? 'Retiro de' : f.kind === 'renovacion' ? 'Renovación' : 'Apertura';
    st.movements.push({ kind: 'cdt', date, amount: sign * f.amount, label: `${what} ${name}` });
  };
  for (const inv of investments) {
    for (const f of inv.fundings || []) cdtMove(f, -1, inv);
    for (const f of inv.payouts || []) cdtMove(f, 1, inv);
  }
  // Préstamo vinculado a una tarjeta de crédito (p. ej. un avance o crédito de Crediágil): lo que se debe
  // hoy (capital + intereses y seguro causados) ocupa cupo de esa tarjeta. Los abonos a la deuda lo bajan.
  for (const d of debts) {
    const st = d.accountId ? states.get(d.accountId) : undefined;
    if (!st || st.account.kind !== 'credito' || !isLinkedCardDebt(d)) continue;
    const owed = debtOwedNow(d);
    if (owed <= 0) continue;
    st.balance -= owed;
    const date = d.createdAt instanceof Date ? d.createdAt : new Date();
    st.movements.push({ kind: 'debt', date, amount: -owed, label: `${d.title} (préstamo, a hoy)`, debt: d });
  }

  const order: AccountKind[] = ['banco', 'billetera', 'efectivo', 'credito'];
  return Array.from(states.values())
    .map(s => ({ ...s, movements: s.movements.sort(byNewest), earlier: s.earlier.sort(byNewest) }))
    .sort((a, b) => Number(!!b.account.isDefault) - Number(!!a.account.isDefault) || order.indexOf(a.account.kind) - order.indexOf(b.account.kind));
}

const byNewest = (a: Movement, b: Movement) => b.date.getTime() - a.date.getTime();
const isAbsorbed = (a: Account, key: string) => !!a.absorbed?.includes(key);

/**
 * Al ajustar el saldo de una cuenta en `at`, los movimientos de antes que hoy cuentan por estar marcados
 * "contar aunque sea de antes" ya están dentro del número que escribió la persona. Devuelve la lista (junto
 * con los que ya estaban) para guardarla en account.absorbed: así el saldo queda exactamente en lo escrito.
 */
export function absorbedAfterAdjust(st: AccountState, at: Date): string[] {
  const keys = new Set(st.account.absorbed || []);
  for (const m of st.movements) {
    if (m.date.getTime() >= at.getTime()) continue;
    if (m.kind === 'tx' && m.tx.id && m.tx.countBefore === st.account.id) keys.add(`tx:${m.tx.id}`);
    if (m.kind === 'transfer' && m.transfer.id && m.transfer.countBefore) keys.add(`tr:${m.transfer.id}`);
  }
  return Array.from(keys).slice(-300);
}

/** Lo que seguirá sumando en la cuenta después de un ajuste en `at` (préstamos vinculados a la tarjeta y
 *  movimientos con fecha posterior): se descuenta del saldo base para que la cuenta quede en lo escrito. */
export function carriedAfterAdjust(st: AccountState, at: Date): number {
  return st.movements
    .filter(m => m.kind !== 'base' && (m.kind === 'debt' || m.date.getTime() >= at.getTime()))
    .reduce((sum, m) => sum + m.amount, 0);
}

export interface NetWorth {
  accounts: number;        // suma de cuentas con saldo positivo (bancos, billeteras, efectivo)
  cards: number;           // lo que se debe en tarjetas de crédito (positivo)
  investments: number;     // CDT activos: capital + intereses ganados a la fecha
  owedToMe: number;        // lo que me deben
  debts: number;           // lo que debo (con intereses causados)
  assets: number;
  liabilities: number;
  total: number;
}

/**
 * Lo que "Hoy puedes gastar" aparta por las tarjetas de crédito: todo lo que se debe en compras (si la pagas
 * completa cada mes) o solo el pago fijo del mes menos lo ya abonado. Los préstamos vinculados a una tarjeta
 * no se apartan aquí: se pagan por cuotas, que van en los compromisos.
 */
export function cardReserves(states: AccountState[], now = new Date()) {
  const loansOf = (s: AccountState) => s.movements.filter(m => m.kind === 'debt').reduce((x, m) => x - m.amount, 0);
  const cards = states.filter(s => s.account.kind === 'credito').map(s => {
    const owed = Math.max(0, -s.balance - loansOf(s));
    const a = s.account;
    if (a.payMode !== 'fijo' || !(a.payAmount && a.payAmount > 0)) return { owed, reserve: owed, fixed: false, today: 0 };
    const paidThisMonth = s.movements
      .filter(m => m.kind === 'transfer' && m.amount > 0 && m.date.getFullYear() === now.getFullYear() && m.date.getMonth() === now.getMonth())
      .reduce((x, m) => x + m.amount, 0);
    // Compras de hoy con esta tarjeta: no salen de las cuentas ni suben lo que se aparta
    const today = s.movements
      .filter(m => m.kind === 'tx' && m.amount < 0 && m.date.toDateString() === now.toDateString())
      .reduce((x, m) => x - m.amount, 0);
    return { owed, reserve: Math.max(0, Math.min(owed, a.payAmount - paidThisMonth)), fixed: true, today };
  });
  return {
    cardDebt: cards.reduce((sum, c) => sum + c.reserve, 0),
    cardOwed: cards.reduce((sum, c) => sum + c.owed, 0),
    anyFixed: cards.some(c => c.fixed && c.owed > 0),
    fixedCardToday: cards.reduce((sum, c) => sum + c.today, 0),
    cardLoans: states.reduce((sum, s) => sum + loansOf(s), 0),
  };
}

/** Deuda que yo debo, pendiente, que puede vivir en una tarjeta. */
const isLinkedCardDebt = (d: Debt) => d.status === 'pending' && d.direction !== 'me_deben';
/** Lo que se debe hoy de una deuda: capital que falta + intereses y seguro causados. */
export function debtOwedNow(d: Debt, now = new Date()): number {
  return Math.max(0, d.totalAmount - d.paidAmount) + calculateDebtInterest(d, now).accumulatedInterest;
}

export function netWorth(states: AccountState[], investments: Investment[], debts: Debt[], now = new Date()): NetWorth {
  // Las deudas vinculadas a una tarjeta ya están dentro del saldo de la tarjeta: no se cuentan dos veces
  const cardIds = new Set(states.filter(s => s.account.kind === 'credito').map(s => s.account.id));
  let accounts = 0, cards = 0;
  for (const s of states) {
    if (s.balance >= 0) accounts += s.balance;
    else cards += -s.balance;
  }
  const investmentsTotal = investments
    .filter(i => i.status === 'activo')
    .reduce((sum, i) => sum + investmentValue(i, now).value, 0);
  let owedToMe = 0, owed = 0;
  for (const d of debts) {
    if (d.status !== 'pending') continue;
    if (isLinkedCardDebt(d) && d.accountId && cardIds.has(d.accountId)) continue;
    const left = debtOwedNow(d, now);
    if (d.direction === 'me_deben') owedToMe += left;
    else owed += left;
  }
  const assets = accounts + investmentsTotal + owedToMe;
  const liabilities = cards + owed;
  return { accounts, cards, investments: investmentsTotal, owedToMe, debts: owed, assets, liabilities, total: assets - liabilities };
}

// Medios de pago que se sugieren para una cuenta según su nombre
export function suggestMethods(name: string, kind: AccountKind): string[] {
  const n = normalizeText(name);
  if (kind === 'efectivo') return ['Efectivo'];
  if (kind === 'credito') return ['Tarjeta crédito'];
  const known = ['Bancolombia', 'BBVA', 'Davivienda', 'Nequi', 'Daviplata', 'Nu', 'Lulo Bank', 'RappiPay', 'Banco de Bogotá', 'AV Villas', 'Banco Caja Social'];
  const hit = known.find(k => n.includes(normalizeText(k)) || normalizeText(k).includes(n));
  return hit ? [hit] : [];
}

// ── Movimientos de una cuenta en un periodo (Todo / Mes / Semana / Día) ─────────────────────────
// El saldo de la cuenta es acumulado (como el del banco). Para un periodo se muestra con cuánto
// empezó, cuánto entró y salió, y con cuánto terminó. El saldo base (inicial o ajuste) cuenta como
// un movimiento más: todo lo anterior a él ya no se suma, así que la suma sigue cuadrando.

export function periodRange(type: string, value: string): { start: Date; end: Date } | null {
  if (type === 'month' && /^\d{4}-\d{2}$/.test(value)) {
    const [y, m] = value.split('-').map(Number);
    return { start: new Date(y, m - 1, 1), end: new Date(y, m, 1) };
  }
  if (type === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return { start: new Date(y, m - 1, d), end: new Date(y, m - 1, d + 1) };
  }
  if (type === 'week') {
    const mt = /^(\d{4})-W(\d{1,2})$/.exec(value);
    if (!mt) return null;
    const y = Number(mt[1]), w = Number(mt[2]);
    const jan4 = new Date(y, 0, 4);
    const monday = new Date(y, 0, 4 - ((jan4.getDay() + 6) % 7) + (w - 1) * 7);
    return { start: monday, end: new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7) };
  }
  return null; // 'all'
}

export interface AccountPeriod {
  startBalance: number;   // saldo al empezar el periodo
  income: number;         // lo que entró (sin contar el saldo base)
  outcome: number;        // lo que salió (positivo)
  base: number | null;    // saldo inicial o ajuste hecho dentro del periodo
  endBalance: number;     // saldo al terminar el periodo (o hoy, si el periodo no ha terminado)
  movements: Movement[];  // del más reciente al más antiguo
}

export function accountPeriod(st: AccountState, type: string, value: string): AccountPeriod {
  const r = periodRange(type, value);
  const inside = (m: Movement) => !r || (m.date >= r.start && m.date < r.end);
  const before = (m: Movement) => !!r && m.date < r.start;
  let startBalance = 0, income = 0, outcome = 0, base: number | null = null;
  const movements: Movement[] = [];
  for (const m of st.movements) {
    if (before(m)) { startBalance += m.amount; continue; }
    if (!inside(m)) continue;
    movements.push(m);
    if (m.kind === 'base') base = (base || 0) + m.amount;
    else if (m.amount >= 0) income += m.amount;
    else outcome += -m.amount;
  }
  const endBalance = startBalance + (base || 0) + income - outcome;
  return { startBalance, income, outcome, base, endBalance, movements };
}
