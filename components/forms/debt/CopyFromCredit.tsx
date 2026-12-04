'use client';
import { useState } from 'react';
import { Landmark } from 'lucide-react';
import type { Debt } from '@/lib/firestore';
import { useDebts } from '@/hooks/useDebts';
import { tr } from '@/lib/i18n';
import { fmt, hint } from './debtUtils';

// Prestaste la plata de un crédito tuyo: copiar sus condiciones (monto, fecha, tasa, plazo, día de pago y seguro)
export function CopyFromCredit({ onCopy }: { onCopy: (d: Debt) => void }) {
  const { debts } = useDebts();
  const myCredits = debts.filter(d => d.status !== 'paid' && (d.direction || 'debo') === 'debo' && d.totalAmount > 0);
  const [showCopy, setShowCopy] = useState(false);
  if (!myCredits.length) return null;
  return (
    <div>
      <button type="button" onClick={() => setShowCopy(v => !v)}
              className={`w-full flex items-center justify-between gap-2 py-2.5 px-3 text-sm font-semibold border transition-all rounded-xl border-emerald-500/40 text-emerald-400 bg-emerald-500/5 hover:bg-emerald-500/10 t-sq t-up`}>
        <span className="flex items-center gap-2"><Landmark className="w-4 h-4" /> {tr('Es la misma de uno de mis créditos')}</span>
        <span className={`transition-transform ${showCopy ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {showCopy && (
        <div className="mt-2 space-y-1.5">
          {myCredits.map(d => (
            <button key={d.id} type="button" onClick={() => { onCopy(d); setShowCopy(false); }}
                    className={`w-full flex items-center justify-between gap-2 p-2.5 text-left border border-glass-border hover:bg-glass rounded-xl t-sq`}>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-text-primary truncate normal-case">{d.title}</span>
                <span className="block text-[10px] text-text-muted normal-case">
                  {d.interestRate ? `${d.interestRate}% E.A.` : tr('Sin interés')}{d.insuranceRate || d.monthlyInsurance ? tr(' · con seguro') : ''}{d.termMonths ? tr(' · {a} meses', { a: d.termMonths }) : ''}
                </span>
              </span>
              <span className="text-sm font-bold text-text-primary shrink-0">{fmt(d.totalAmount)}</span>
            </button>
          ))}
          <p className={hint}>{tr('Copio monto, fecha, tasa, plazo, día de pago y seguro. Así las dos deudas avanzan iguales.')}</p>
        </div>
      )}
    </div>
  );
}
