'use client';
import type { Debt } from '@/lib/firestore';
import { currentLocale } from '@/lib/i18n';
import { fmt } from './debtUtils';

// Fecha y hora de un abono: "5 dic • 10:30 a. m."
const formatPaymentDate = (date: any) => {
  const d = date instanceof Date ? date : new Date(date);
  const dateStr = d.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' });
  const timeStr = d.toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit', hour12: true });
  return `${dateStr} • ${timeStr}`;
};

// Historial de abonos de una deuda
export function PaymentHistory({ debt, compact }: { debt: Debt; compact: boolean }) {
  if (!debt.payments?.length) return null;
  return (
    <div className={`${compact ? 'order-5' : ''} p-4 border bg-glass border-glass-border rounded-2xl t-deep t-line t-sq`}>
      <h4 className={`text-xs font-semibold mb-2.5 tracking-wider t-hi2 t-syne`}>
        Historial de abonos ({debt.payments!.length})
      </h4>
      <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
        {debt.payments!.map((p, idx) => (
          <div key={p.id || idx} className="flex justify-between items-center text-xs py-1.5 border-b border-glass-border last:border-0">
            <span className="text-text-secondary">{formatPaymentDate(p.date)}</span>
            <span className={`font-mono font-bold text-emerald-400 t-acc`}>+{fmt(p.amount)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
