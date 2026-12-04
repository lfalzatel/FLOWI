'use client';
import type { Account } from '@/lib/firestore';
import { tr } from '@/lib/i18n';

// Cuenta vinculada a la deuda: de dónde salió la plata, dónde está el crédito o a dónde llegó
export function DebtAccountPicker({ compact, owedToMe, isBank, activeAccounts, accountId, onPick }: {
  compact: boolean;
  owedToMe: boolean;
  isBank: boolean;
  activeAccounts: Account[];
  accountId: string;
  onPick: (id: string) => void; // al editar, la página pide confirmar el cambio
}) {
  return (
    <div className={compact ? 'order-2' : ''}>
      <label className={`t-muted text-xs font-medium mb-1.5 block`}>
        {owedToMe ? tr('¿De qué cuenta salió la plata?') : isBank ? tr('¿En qué cuenta o tarjeta está?') : tr('¿A qué cuenta te llegó la plata?')}
      </label>
      <div className="flex flex-wrap gap-1.5">
        {[{ id: '', name: tr('Ninguna') }, ...activeAccounts.map(a => ({ id: a.id!, name: a.name }))].map(a => (
          <button key={a.id || 'none'} type="button"
                  onClick={() => { if (a.id !== accountId) onPick(a.id); }}
                  className={`px-3 py-1.5 text-xs font-semibold border transition-all rounded-xl t-sq ${accountId === a.id ? 'bg-accent/15 border-accent text-accent' : 'border-glass-border text-text-secondary'}`}>
            {a.name}
          </button>
        ))}
      </div>
    </div>
  );
}
