'use client';
import { tr, currentLocale } from '@/lib/i18n';
import { AnimatedNumber } from '@/components/dashboard/AnimatedNumber';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Sheet } from '@/components/ui';
import { AccountIcon } from '@/components/accounts/AccountIcon';
import { RealMoneyInfo } from '@/hooks/useRealMoney';
import { formatCurrency } from '@/lib/format';
import { monthFlow, spentBreakdown } from '@/lib/moneyFlow';
import { useExpenses } from '@/hooks/useExpenses';

import { MONEY_TEXT, toneOf } from '@/lib/moneyTone';
// Al tocar "Dinero disponible": la plata que hay en cada cuenta y el atajo para ajustarlas
export function MoneyInfoModal({ real, pendingCommitments, currency = 'COP', onClose }: {
  real: RealMoneyInfo; pendingCommitments: number; monthBalance?: number; currency?: string; onClose: () => void;
}) {
  const f = (n: number) => formatCurrency(n, currency);
  const spend = real.states.filter(s => s.account.kind !== 'credito' && s.account.purpose !== 'ahorro');
  const saving = real.states.filter(s => s.account.kind !== 'credito' && s.account.purpose === 'ahorro');
  const cards = real.states.filter(s => s.account.kind === 'credito');
  const free = real.cash - real.cardDebt - pendingCommitments;
  // Abonos a tarjetas de este mes, vistos desde la cuenta de donde salió la plata (en la tarjeta pueden quedar
  // escondidos si después se le ajustó el saldo). Salen de las cuentas pero no son gastos.
  const now = new Date();
  const cardIds = new Set(cards.map(s => s.account.id));
  const cardName = (id: string) => cards.find(s => s.account.id === id)?.account.name || tr('la tarjeta');
  const cardPays = spend.flatMap(s => s.movements
    .filter(m => m.kind === 'transfer' && m.amount < 0 && cardIds.has(m.transfer.toId)
      && m.date.getFullYear() === now.getFullYear() && m.date.getMonth() === now.getMonth())
    .map(m => ({ key: `${s.account.id}-${m.kind === 'transfer' ? m.transfer.id : ''}`, date: m.date, from: s.account.name,
                 to: m.kind === 'transfer' ? cardName(m.transfer.toId) : '', amount: -m.amount })))
    .sort((a, b) => b.date.getTime() - a.date.getTime());
  const cardPaid = cardPays.reduce((sum, p) => sum + p.amount, 0);
  // ¿A dónde fue tu plata este mes? Cuadra exacto con el total para gastar (lib/moneyFlow.ts)
  const kindOf = new Map(real.states.map(s => [s.account.id!, s.account.kind === 'credito' ? 'credito' as const : s.account.purpose === 'ahorro' ? 'ahorro' as const : 'gastar' as const]));
  const flow = monthFlow(spend, kindOf, now);
  // Por qué "Gastos" (tarjeta del inicio) no es igual a lo que salió de las cuentas
  const { transactions } = useExpenses();
  const monthExpenses = transactions.reduce((sum, t) => {
    if (t.type !== 'gasto') return sum;
    const d = (t.date as { toDate?: () => Date })?.toDate ? (t.date as { toDate: () => Date }).toDate() : new Date(t.date as unknown as string);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() ? sum + t.amount : sum;
  }, 0);
  const brk = spentBreakdown(real.states, new Set(spend.map(x => x.account.id!)), monthExpenses, flow.spent, now);
  const sub = (label: string, n: number, sign: '+' | '−' | '') => (
    <p className="flex justify-between gap-3 pl-3 text-[11px] text-text-muted">
      <span>{label}</span><span className="tabular-nums whitespace-nowrap">{sign}{sign ? ' ' : ''}{f(n)}</span>
    </p>
  );
  const monthName = now.toLocaleDateString(currentLocale(), { month: 'long' });
  const fl = (label: string, n: number, sign: '+' | '−' | '', cls = 'text-text-secondary', strong = false) => (
    <p className={`flex justify-between gap-3 ${strong ? 'font-bold text-text-primary pt-1.5 mt-1 border-t border-glass-border' : cls}`}>
      <span>{label}</span>
      <span className="tabular-nums whitespace-nowrap">{sign}{sign ? ' ' : ''}{n < 0 && !sign ? '−' : ''}{f(Math.abs(n))}</span>
    </p>
  );
  const row = (s: typeof real.states[number]) => (
    <li key={s.account.id} className="flex items-center gap-3 py-2">
      <span className={`w-9 h-9 shrink-0 flex items-center justify-center bg-glass border rounded-xl t-sq t-line-30`}>
        <AccountIcon account={s.account} className="w-5 h-5 text-lg flex items-center justify-center" />
      </span>
      <span className="flex-1 min-w-0 text-sm text-text-secondary truncate">{s.account.name}</span>
      <span className={`text-sm font-semibold tabular-nums ${
        // Tarjeta que se debe: amarillo (deuda); cuenta de ahorro: azul; saldo para gastar: verde o rojo
        s.account.kind === 'credito' && s.balance < 0 ? MONEY_TEXT.debt
          : MONEY_TEXT[toneOf(s.balance, s.account.purpose === 'ahorro' ? 'save' : 'pos')]}`}>
        {s.account.kind === 'credito' && s.balance < 0 ? `Debes ${f(-s.balance)}` : `${s.balance < 0 ? '−' : ''}${f(Math.abs(s.balance))}`}
      </span>
    </li>
  );

  return (
    <Sheet variant="dialog" backdrop="theme" showClose onClose={onClose} z={100} className="max-w-md max-h-[88dvh] overflow-y-auto"
           title={tr('Dinero disponible')} subtitle={tr('La plata que tienes hoy en tus cuentas para gastar')}>

        <ul className={`divide-y divide-glass-border t-div`}>{spend.map(row)}</ul>
        <div className={`flex justify-between pt-2 mt-1 border-t t-line-30`}>
          <span className="text-sm font-bold text-text-primary">{tr('Total para gastar')}</span>
          <span className={`text-sm font-bold tabular-nums ${MONEY_TEXT[toneOf(real.cash)]}`}><AnimatedNumber value={real.cash} format={f} /></span>
        </div>

        {(pendingCommitments > 0 || real.cardDebt > 0) && (
          <div className={`mt-4 p-3 text-xs space-y-1 rounded-2xl bg-white/5 border border-glass-border t-soft`}>
            {pendingCommitments > 0 && <p className="flex justify-between text-text-secondary"><span>{tr('Compromisos por pagar este mes')}</span><span className={`tabular-nums ${MONEY_TEXT.debt}`}>− {f(pendingCommitments)}</span></p>}
            {real.cardDebt > 0 && <p className="flex justify-between text-text-secondary"><span>{real.anyFixed ? tr('Lo que pagas de tus tarjetas este mes') : tr('Lo que debes en tarjetas')}</span><span className={`tabular-nums ${MONEY_TEXT.debt}`}>− {f(real.cardDebt)}</span></p>}
            {real.cardLoans > 0 && <p className="text-[10px] text-text-muted leading-snug">Los préstamos en tarjetas ({f(real.cardLoans)}) no se restan aquí: se pagan por cuotas, que ya van en tus compromisos.</p>}
            <p className="flex justify-between font-bold text-text-primary pt-1"><span>{tr('Te queda libre')}</span><span className={`tabular-nums ${MONEY_TEXT[toneOf(free)]}`}>{free < 0 ? '−' : ''}<AnimatedNumber value={Math.abs(free)} format={f} /></span></p>
          </div>
        )}

        {(saving.length > 0 || cards.length > 0) && (
          <>
            <p className="mt-4 text-[11px] font-bold uppercase tracking-wider text-text-muted">{tr('No cuentan para gastar')}</p>
            <ul className={`divide-y divide-glass-border t-div`}>{[...saving, ...cards].map(row)}</ul>
          </>
        )}

        {cardPays.length > 0 && (
          <>
            <p className="mt-4 text-[11px] font-bold uppercase tracking-wider text-text-muted">{tr('Abonos a tus tarjetas este mes')}</p>
            <ul className={`divide-y divide-glass-border t-div`}>
              {cardPays.map(p => (
                <li key={p.key} className="flex items-center gap-2 py-2 text-xs">
                  <span className="shrink-0 text-text-muted tabular-nums">{p.date.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' })}</span>
                  <span className="flex-1 min-w-0 truncate text-text-secondary">{tr('De {from} a {to}', { from: p.from, to: p.to })}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-text-primary">{f(p.amount)}</span>
                </li>
              ))}
            </ul>
            <div className={`flex justify-between pt-2 border-t t-line-30 text-xs`}>
              <span className="font-bold text-text-primary">{tr('Total abonado')}</span>
              <span className="font-bold tabular-nums text-text-primary">{f(cardPaid)}</span>
            </div>
          </>
        )}

        {/* ¿A dónde fue tu plata este mes? */}
        <p className="mt-4 text-[11px] font-bold uppercase tracking-wider text-text-muted">{tr('¿A dónde fue tu plata en {m}?', { m: monthName })}</p>
        <div className={`mt-1.5 p-3 text-xs space-y-1 rounded-2xl bg-white/5 border border-glass-border t-soft`}>
          {fl(tr('Tenías al empezar el mes'), flow.opening, '', flow.opening < 0 ? MONEY_TEXT.neg : 'text-text-secondary')}
          {fl(tr('Ingresos'), flow.income, '+', MONEY_TEXT.pos)}
          {flow.refunds > 0 && fl(tr('Te devolvieron de gastos compartidos'), flow.refunds, '+', MONEY_TEXT.pos)}
          {fl(tr('Gastos pagados desde tus cuentas'), flow.spent, '−', MONEY_TEXT.neg)}
          {Math.abs(brk.monthExpenses - flow.spent) >= 1 && (
            <div className="pb-1 space-y-0.5">
              {sub(tr('Tus gastos del mes'), brk.monthExpenses, '')}
              {brk.byCard >= 1 && sub(tr('Con tarjeta de crédito (salen con los abonos)'), brk.byCard, '−')}
              {brk.before >= 1 && sub(tr('Antes de crear o ajustar una cuenta (ya estaban en su saldo)'), brk.before, '−')}
              {brk.forOthers >= 1 && sub(tr('Parte de otros que ya te devolvieron'), brk.forOthers, '+')}
            </div>
          )}
          {flow.cardPays > 0 && fl(tr('Abonos a tus tarjetas'), flow.cardPays, '−', MONEY_TEXT.debt)}
          {fl(tr('Invertido (CDT y ahorro)'), flow.invested, '−', MONEY_TEXT.save)}
          {flow.investBack > 0 && fl(tr('Volvió de tus inversiones'), flow.investBack, '+', MONEY_TEXT.pos)}
          {Math.abs(flow.adjust) >= 1 && fl(tr('Saldos puestos o ajustados a mano'), flow.adjust, flow.adjust < 0 ? '−' : '+')}
          {Math.abs(flow.other) >= 1 && fl(tr('Otros movimientos'), flow.other, flow.other < 0 ? '−' : '+')}
          {fl(tr('Dinero disponible hoy'), flow.closing, '', '', true)}
        </div>
        <ul className="mt-2 space-y-1 text-[11px] text-text-muted leading-snug list-disc pl-4">
          <li>{tr('Las compras con tarjeta de crédito no salen de tus cuentas el día de la compra: salen cuando abonas a la tarjeta.')}</li>
          <li>{tr('Lo que pasas a un CDT o a una cuenta de ahorro no es un gasto: sigue siendo tuyo (lo ves en Patrimonio neto).')}</li>
          {flow.opening < 0 && <li>{tr('Empezaste el mes en rojo: gastaste o invertiste antes de que llegara tu ingreso.')}{flow.investedBefore.map((x, i) => <span key={i}> {tr('El {d} pasaste {a} a una inversión.', { d: x.date.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long' }), a: f(x.amount) })}</span>)}</li>}
        </ul>

        <p className="mt-4 text-[11px] text-text-muted leading-snug">
          {tr('Si algún saldo no coincide con tu banco, ajústalo en Cuentas y patrimonio. Desde ahí, tus gastos e ingresos lo mantienen al día.')}
        </p>
        <Link href="/servicios/cuentas" onClick={onClose}
              className={`mt-3 w-full flex items-center justify-center gap-2 py-3 font-bold transition-all active:scale-[0.98] rounded-xl bg-accent t-on-accent t-cta`}>
          Ver y ajustar mis cuentas <ArrowRight className="w-4 h-4" />
        </Link>
    </Sheet>
  );
}
