'use client';
import { tr } from '@/lib/i18n';
import { AnimatedNumber } from '@/components/dashboard/AnimatedNumber';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { X, ArrowRight } from 'lucide-react';
import { AccountIcon } from '@/components/accounts/AccountIcon';
import { RealMoneyInfo } from '@/hooks/useRealMoney';
import { formatCurrency } from '@/lib/format';

import { MONEY_TEXT, toneOf } from '@/lib/moneyTone';
import { ModalBackdrop } from '@/components/effects/ModalBackdrop';
// Al tocar "Dinero disponible": la plata que hay en cada cuenta y el atajo para ajustarlas
export function MoneyInfoModal({ real, pendingCommitments, monthBalance, currency = 'COP', onClose }: {
  real: RealMoneyInfo; pendingCommitments: number; monthBalance?: number; currency?: string; onClose: () => void;
}) {
  const f = (n: number) => formatCurrency(n, currency);
  const spend = real.states.filter(s => s.account.kind !== 'credito' && s.account.purpose !== 'ahorro');
  const saving = real.states.filter(s => s.account.kind !== 'credito' && s.account.purpose === 'ahorro');
  const cards = real.states.filter(s => s.account.kind === 'credito');
  const free = real.cash - real.cardDebt - pendingCommitments;
  if (typeof document === 'undefined') return null;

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

  return createPortal(
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 t-mono`}>
      <ModalBackdrop onClick={onClose} />
      <div className={`w-full max-w-md relative z-10 animate-fade-in-up max-h-[88dvh] overflow-y-auto glass-dropdown p-5 rounded-3xl t-sq t-dialog`}
           onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h2 className={'font-bold text-lg t-title'}>{tr('Dinero disponible')}</h2>
            <p className="text-xs text-text-muted">{tr('La plata que tienes hoy en tus cuentas para gastar')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={tr('Cerrar')} className="p-1 -mr-1 text-text-secondary hover:text-text-primary"><X className="w-5 h-5" /></button>
        </div>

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

        {monthBalance !== undefined && Math.abs(real.cash - monthBalance) >= 1000 && (
          <p className={`mt-4 p-3 text-[11px] text-text-secondary leading-snug bg-white/5 border border-glass-border rounded-2xl t-sq`}>
            Con tus registros de este mes (ingresos − gastos) te quedarían <b className="text-text-primary">{monthBalance < 0 ? '−' : ''}<AnimatedNumber value={Math.abs(monthBalance)} format={f} /></b>;
            en tus cuentas hay <b className="text-text-primary"><AnimatedNumber value={real.cash} format={f} /></b>. La diferencia ({f(Math.abs(real.cash - monthBalance))}) suele ser
            {real.cash > monthBalance ? tr(' plata que ya tenías antes del mes o un ingreso sin registrar.') : tr(' un gasto sin registrar o plata que pasaste a una cuenta de ahorro.')}
          </p>
        )}

        <p className="mt-4 text-[11px] text-text-muted leading-snug">
          {tr('Si algún saldo no coincide con tu banco, ajústalo en Cuentas y patrimonio. Desde ahí, tus gastos e ingresos lo mantienen al día.')}
        </p>
        <Link href="/servicios/cuentas" onClick={onClose}
              className={`mt-3 w-full flex items-center justify-center gap-2 py-3 font-bold transition-all active:scale-[0.98] rounded-xl bg-accent t-on-accent t-cta`}>
          Ver y ajustar mis cuentas <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>,
    document.body,
  );
}
