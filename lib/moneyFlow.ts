import type { AccountState } from './accounts';

// "¿A dónde fue tu plata este mes?": de dónde sale lo que hay hoy en las cuentas para gastar.
// Cuadra exacto: saldo al empezar el mes + todo lo que entró − todo lo que salió = Dinero disponible hoy.
// Se arma con los mismos movimientos con que se calculan los saldos (lib/accounts.ts), así que no puede
// dar distinto. Sirve para que nadie sienta que "no le dan las cuentas": los abonos a tarjetas y la plata
// que se va a CDT salen de las cuentas pero no son gastos, y el mes puede empezar con plata (o en rojo).

export interface MonthFlow {
  opening: number;       // lo que había al empezar el mes (o al crear la cuenta, si fue este mes: va en adjust)
  income: number;        // ingresos que llegaron a estas cuentas
  refunds: number;       // lo que te devolvieron de gastos compartidos
  spent: number;         // gastos pagados desde estas cuentas (positivo); las compras con tarjeta no van aquí
  cardPays: number;      // abonos a tarjetas de crédito (positivo)
  invested: number;      // plata a CDT, inversiones o cuentas de ahorro (positivo)
  investBack: number;    // lo que volvió de CDT, inversiones o cuentas de ahorro
  adjust: number;        // saldos puestos a mano este mes (cuentas nuevas o ajustadas)
  other: number;         // cualquier otro movimiento (debería ser 0)
  closing: number;       // = Dinero disponible hoy
  investedBefore: { date: Date; amount: number }[]; // plata a CDT en los últimos días del mes pasado
}

/** `spend`: cuentas para gastar; `allIds`: tipo de cada cuenta (para saber si un traslado fue a tarjeta o a ahorro). */
export function monthFlow(spend: AccountState[], kindOf: Map<string, 'credito' | 'ahorro' | 'gastar'>, now = new Date()): MonthFlow {
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const weekBefore = start - 7 * 86400000;
  const f: MonthFlow = { opening: 0, income: 0, refunds: 0, spent: 0, cardPays: 0, invested: 0, investBack: 0, adjust: 0, other: 0, closing: 0, investedBefore: [] };
  const spendIds = new Set(spend.map(s => s.account.id));
  for (const s of spend) {
    f.closing += s.balance;
    for (const m of s.movements) {
      const t = m.date.getTime();
      if (m.kind === 'cdt' && m.amount < 0 && t >= weekBefore && t < start) f.investedBefore.push({ date: m.date, amount: -m.amount });
      if (t < start || t >= end) continue;
      if (m.kind === 'base') f.adjust += m.amount;
      else if (m.kind === 'tx') {
        if (m.tx.type === 'ingreso') f.income += m.amount;
        else if (m.amount < 0) f.spent += -m.amount;
        else f.refunds += m.amount;
      } else if (m.kind === 'transfer') {
        const other = m.amount < 0 ? m.transfer.toId : m.transfer.fromId;
        if (spendIds.has(other)) continue; // entre tus cuentas para gastar: se cancela
        const k = kindOf.get(other);
        if (k === 'credito') { if (m.amount < 0) f.cardPays += -m.amount; else f.other += m.amount; }
        else if (k === 'ahorro') { if (m.amount < 0) f.invested += -m.amount; else f.investBack += m.amount; }
        else f.other += m.amount;
      } else if (m.kind === 'cdt') {
        if (m.amount < 0) f.invested += -m.amount; else f.investBack += m.amount;
      } else f.other += m.amount;
    }
  }
  // Lo de antes del mes (o de antes de crear/ajustar una cuenta este mes) queda en el saldo inicial: así cuadra exacto
  f.opening = f.closing - (f.income + f.refunds - f.spent - f.cardPays - f.invested + f.investBack + f.adjust + f.other);
  return f;
}

export interface SpentBreakdown {
  monthExpenses: number; // todos los gastos del mes (la tarjeta Gastos)
  byCard: number;        // comprados con tarjeta de crédito: salen de las cuentas con los abonos
  before: number;        // de antes de crear o ajustar una cuenta: ya estaban en su saldo inicial
  forOthers: number;     // parte de otros que ya te devolvieron (en Gastos ya no cuenta; salió y volvió)
}

/** Por qué "Gastos del mes" y "Gastos pagados desde tus cuentas" no son iguales.
 *  monthExpenses − byCard − before + forOthers = spent (de monthFlow). */
export function spentBreakdown(all: AccountState[], spendIds: Set<string>, monthExpenses: number, spent: number, now = new Date()): SpentBreakdown {
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  let byCard = 0, forOthers = 0;
  const seen = new Set<unknown>();
  for (const s of all) {
    for (const m of s.movements) {
      const t = m.date.getTime();
      if (m.kind !== 'tx' || m.tx.type !== 'gasto' || t < start || t >= end) continue;
      if (s.account.kind === 'credito' && m.amount < 0) byCard += -m.amount;
      else if (spendIds.has(s.account.id!) && m.amount < 0 && m.tx.shared?.paidByMe && !seen.has(m.tx)) {
        seen.add(m.tx);
        forOthers += Math.max(0, -m.amount - m.tx.amount);
      }
    }
  }
  // Lo que queda (gastos que no movieron ninguna cuenta) es de antes de crear o ajustar una cuenta
  const before = Math.max(0, monthExpenses - byCard + forOthers - spent);
  return { monthExpenses, byCard, before, forOthers };
}
