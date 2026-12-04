'use client';
import { calculateDebtInterest, nextDebtPaymentDate, Debt } from '@/lib/firestore';
import { currentLocale, tr } from '@/lib/i18n';
import { fmt } from './debtUtils';

// Resumen de una deuda guardada, con las mismas palabras del banco: capital, intereses, seguro, total a la fecha,
// cuenta y próximo pago
export function DebtSummary({ debt, isReadOnly, owedToMe, isBank, compact, linkedName }: {
  debt: Debt;
  isReadOnly: boolean;
  owedToMe: boolean;
  isBank: boolean;
  compact: boolean;
  linkedName?: string;
}) {
  const c = calculateDebtInterest(debt);
  const hasCharges = (debt.interestRate || 0) > 0 || (debt.monthlyInsurance || 0) > 0 || (debt.insuranceRate || 0) > 0;
  const next = !isReadOnly ? nextDebtPaymentDate(debt) : null;
  const row = 'flex justify-between';
  const left = Math.max(0, debt.totalAmount - debt.paidAmount);
  return (
    <div className={`${compact ? 'order-1' : ''} p-4 border bg-glass border-glass-border rounded-2xl text-xs space-y-1 text-text-secondary t-deep t-line t-sq t-mono`}>
      {hasCharges && (
        <>
          <div className={row}><span>{tr('Capital vigente')}</span><span className="text-text-primary">{fmt(c.principalLeft)}</span></div>
          {(debt.interestRate || 0) > 0 && (
            <div className={row}><span>Intereses corrientes{debt.interestRate ? ` (${debt.interestRate}% E.A.)` : ''}</span><span className="text-red-400 font-semibold">+{fmt(c.pendingInterest)}</span></div>
          )}
          {((debt.monthlyInsurance || 0) > 0 || (debt.insuranceRate || 0) > 0) && (
            <div className={row}><span>{tr('Seguro de vida deudor')}</span><span className="text-red-400 font-semibold">+{fmt(c.pendingInsurance)}</span></div>
          )}
          <hr className="border-glass-border my-1.5" />
          <div className="flex justify-between text-sm font-bold">
            <span className={'t-hi t-syne'}>{isReadOnly ? tr('Total pagado') : owedToMe ? tr('Te debe a la fecha') : tr('Deuda a la fecha')}</span>
            <span className="text-emerald-400 font-mono t-acc">{fmt(c.currentTotal)}</span>
          </div>
        </>
      )}
      {!hasCharges && (
        <>
          <div className={row}><span>{owedToMe ? tr('Le prestaste') : tr('Monto')}</span><span className="text-text-primary">{fmt(debt.totalAmount)}</span></div>
          {debt.paidAmount > 0 && <div className={row}><span>{tr('Abonado')}</span><span className="text-accent font-semibold">−{fmt(debt.paidAmount)}</span></div>}
          <hr className="border-glass-border my-1.5" />
          <div className="flex justify-between text-sm font-bold">
            <span className={'t-hi t-syne'}>{isReadOnly ? tr('Total pagado') : owedToMe ? tr('Te debe a la fecha') : tr('Deuda a la fecha')}</span>
            <span className="text-emerald-400 font-mono t-acc">{fmt(isReadOnly ? debt.paidAmount : left)}</span>
          </div>
        </>
      )}
      {linkedName && (
        <div className={`${row} pt-1`}>
          <span>{owedToMe ? tr('Salió de') : isBank ? tr('Está en') : tr('Te llegó a')}</span>
          <span className="text-text-primary">{linkedName}</span>
        </div>
      )}
      {next && (
        <div className={`${row} pt-1`}>
          <span>{tr('Próximo pago')}</span>
          <span className="text-text-primary">
            {next.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short', year: 'numeric' })}
            {debt.installment ? ` · ${fmt(debt.installment)}` : ''}
          </span>
        </div>
      )}
    </div>
  );
}
