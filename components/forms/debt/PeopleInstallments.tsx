'use client';
import { CalcAmountInput } from '@/components/forms/CalcAmountInput';
import { tr } from '@/lib/i18n';
import { inputCls, labelCls, onlyNum } from './debtUtils';

// Entre personas: cuotas opcionales (cuántas, día de pago y valor); plegado hasta que se pide
export function PeopleInstallments({ editCls, owedToMe, showPlan, setShowPlan, termMonths, setTermMonths, paymentDay, setPaymentDay, installment, setInstallment, suggested }: {
  editCls: string;
  owedToMe: boolean;
  showPlan: boolean;
  setShowPlan: (v: boolean) => void;
  termMonths: string;
  setTermMonths: (v: string) => void;
  paymentDay: string;
  setPaymentDay: (v: string) => void;
  installment: string;
  setInstallment: (v: string) => void;
  suggested: number;
}) {
  return (
    <div className={editCls}>
      {!showPlan ? (
        <button type="button" onClick={() => setShowPlan(true)} className="text-xs text-accent font-semibold">
          + {owedToMe ? tr('Te paga por cuotas') : tr('Le pagas por cuotas')} (opcional)
        </button>
      ) : (
        <div className={`p-3 border space-y-2 rounded-2xl t-sq t-line`}>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={labelCls}>{tr('Cuotas')}</label>
              <input autoComplete="off" type="text" inputMode="numeric" value={termMonths} onChange={(e) => setTermMonths(onlyNum(e.target.value))} className={inputCls} placeholder="6" />
            </div>
            <div>
              <label className={labelCls}>{tr('Día de pago')}</label>
              <input autoComplete="off" type="text" inputMode="numeric" value={paymentDay} onChange={(e) => setPaymentDay(onlyNum(e.target.value).slice(0, 2))} className={inputCls} placeholder="30" />
            </div>
            <div>
              <label className={labelCls}>{tr('Cuota')}</label>
              <CalcAmountInput value={installment} label={tr('Cuota')} onType={(raw) => setInstallment(onlyNum(raw))} onValue={(n) => setInstallment(n ? String(Math.round(n)) : '')} toNum={(v) => Number(v) || 0} className={inputCls} placeholder={suggested ? String(suggested) : tr('Valor')} />
            </div>
          </div>
          <p className="text-[10px] text-text-muted leading-snug normal-case">
            {owedToMe
              ? tr('Solo para que veas en cuántas cuotas te va a pagar. Cada abono que te haga entra como ingreso.')
              : tr('Con el día de pago, la cuota aparece en Próximos compromisos.')}
          </p>
        </div>
      )}
    </div>
  );
}
