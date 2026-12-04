'use client';
import type { ReactNode } from 'react';
import { CalcAmountInput } from '@/components/forms/CalcAmountInput';
import { tr } from '@/lib/i18n';
import { decimal, fmt, hint, inputCls, labelCls, onlyNum } from './debtUtils';

// Crédito de banco: día de pago, capital vigente (o cuota al editar), seguro y cuota con la sugerida
export function BankFields({ editing, editCls, paymentDay, setPaymentDay, capitalNow, setCapitalNow, totalAmount, installment, setInstallment, suggested, insMonth, insurance }: {
  editing: boolean;
  editCls: string;
  paymentDay: string;
  setPaymentDay: (v: string) => void;
  capitalNow: string;
  setCapitalNow: (v: string) => void;
  totalAmount: string;
  installment: string;
  setInstallment: (v: string) => void;
  suggested: number;   // cuota que sale con la tasa y el plazo
  insMonth: number;    // seguro de este mes, aproximado
  insurance: ReactNode; // campos del seguro
}) {
  return (
    <div className={`space-y-3 ${editCls}`}>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={labelCls}>{tr('Día de pago')}</label>
          <input autoComplete="off" type="text" inputMode="numeric" value={paymentDay}
                 onChange={(e) => setPaymentDay(onlyNum(e.target.value).slice(0, 2))} className={inputCls} placeholder="15" />
          <p className={hint}>{tr('El día de la "Fecha próximo pago" del banco.')}</p>
        </div>
        {!editing ? (
          <div>
            <label className={labelCls}>{tr('Capital vigente')}</label>
            <CalcAmountInput value={capitalNow} label={tr('Capital vigente')}
                   onType={(raw) => { const v = decimal(raw); if (v !== null) setCapitalNow(v); }} onValue={(n) => setCapitalNow(n ? String(n) : '')} toNum={(v) => parseFloat(v) || 0}
                   className={inputCls} placeholder={totalAmount || tr('Igual al desembolsado')} />
            <p className={hint}>{tr('Solo si ya le has pagado capital.')}</p>
          </div>
        ) : (
          <div>
            <label className={labelCls}>{tr('Cuota mensual')}</label>
            <CalcAmountInput value={installment} label={tr('Cuota mensual')} onType={(raw) => setInstallment(onlyNum(raw))} onValue={(n) => setInstallment(n ? String(Math.round(n)) : '')} toNum={(v) => Number(v) || 0} className={inputCls} placeholder={tr('Opcional')} />
          </div>
        )}
      </div>

      {insurance}

      {!editing && (
        <div>
          <label className={labelCls}>{tr('Cuota mensual')}</label>
          <CalcAmountInput value={installment} label={tr('Cuota mensual')} onType={(raw) => setInstallment(onlyNum(raw))} onValue={(n) => setInstallment(n ? String(Math.round(n)) : '')} toNum={(v) => Number(v) || 0} className={inputCls} placeholder={tr('La que te informó el banco (opcional)')} />
        </div>
      )}
      {suggested > 0 && String(suggested) !== installment && (
        <button type="button" onClick={() => setInstallment(String(suggested))} className="-mt-2 text-[11px] text-accent text-left normal-case">
          Con esa tasa y plazo la cuota sería unos {fmt(suggested)}{insMonth ? tr(' + {a} de seguro', { a: fmt(insMonth) }) : ''} · usar
        </button>
      )}
      <p className="text-[10px] text-text-muted leading-snug normal-case">
        {tr('Con el día de pago, la cuota aparece en Próximos compromisos y se descuenta de lo que puedes gastar hasta que registres el abono.')}
      </p>
    </div>
  );
}
