'use client';
import { DateInput } from '@/components/ui/DateTimePicker';
import { CalcAmountInput } from '@/components/forms/CalcAmountInput';
import type { Account } from '@/lib/firestore';
import { tr } from '@/lib/i18n';
import { decimal, dateCls, inputCls } from './debtUtils';

// Registrar un abono a una deuda guardada: valor, fecha y de qué cuenta sale (o a cuál llega)
export function AbonoBox({ owedToMe, abono, setAbono, abonoDate, setAbonoDate, activeAccounts, abonoAcc, setAbonoAccount }: {
  owedToMe: boolean;
  abono: string;
  setAbono: (v: string) => void;
  abonoDate: string;
  setAbonoDate: (v: string) => void;
  activeAccounts: Account[];
  abonoAcc: string;
  setAbonoAccount: (id: string) => void;
}) {
  return (
    <div data-tour="debt-abono" className={`order-2 p-4 border grid grid-cols-2 gap-3 bg-glass border-glass-border rounded-2xl t-deep t-line t-sq`}>
      <div>
        <label className={`t-muted text-xs font-medium mb-1.5 block`}>{owedToMe ? tr('Abono recibido') : tr('Registrar abono')}</label>
        <CalcAmountInput value={abono} label={owedToMe ? tr('Abono recibido') : tr('Abono')}
               onType={(raw) => { const v = decimal(raw); if (v !== null) setAbono(v); }} onValue={(n) => setAbono(n ? String(n) : '')} toNum={(v) => parseFloat(v) || 0}
               className={inputCls} placeholder="0" />
      </div>
      <div>
        <label className={`t-muted text-xs font-medium mb-1.5 block`}>{tr('Fecha')}</label>
        <DateInput autoComplete="off" value={abonoDate} onChange={(e) => setAbonoDate(e.target.value)} className={dateCls} />
      </div>
      {abono && activeAccounts.some(a => a.kind !== 'credito') && (
        <div className="col-span-2">
          <label className={`t-muted text-xs font-medium mb-1.5 block`}>{owedToMe ? tr('¿A qué cuenta te llegó?') : tr('¿De qué cuenta salió?')}</label>
          <div className="flex flex-wrap gap-1.5">
            {activeAccounts.filter(a => a.kind !== 'credito').map(a => (
              <button key={a.id} type="button" onClick={() => setAbonoAccount(a.id!)}
                      className={`px-3 py-1.5 text-xs font-semibold border rounded-xl t-sq ${abonoAcc === a.id ? 'bg-accent/15 border-accent text-accent' : 'border-glass-border text-text-secondary'}`}>
                {a.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
