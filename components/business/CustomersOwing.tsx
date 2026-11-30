'use client';
import { tr } from '@/lib/i18n';
import { useMemo, useState } from 'react';
import { Check, ChevronDown, MessageCircle, Users } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/components/DataProvider';
import { useAccounts } from '@/hooks/useAccounts';
import type { Business } from '@/lib/businesses';
import { CreditDebt, debtLeft, registerAbono, reminderLink, waPhone } from '@/lib/bizCredit';

// Mi negocio › Clientes que me deben: ventas fiadas de este negocio, cuánto falta, abonos y recordatorio
// por WhatsApp. Agrupa por cliente (puede tener varios fiados).
export function CustomersOwing({ isTech, card, fmt, biz }: { isTech: boolean; card: string; fmt: (n: number) => string; biz: Business }) {
  const { user } = useAuth();
  const { debts } = useData();
  const { accounts } = useAccounts();
  const live = accounts.filter(a => !a.archived && a.id);
  const [open, setOpen] = useState<string | null>(null);   // id del fiado abierto
  const [amount, setAmount] = useState('');
  const [acc, setAcc] = useState<string>('efectivo');
  const [busy, setBusy] = useState(false);
  const [showPaid, setShowPaid] = useState(false);

  const mine = useMemo(() => (debts as CreditDebt[]).filter(d => d.bizId === biz.id && d.direction === 'me_deben'), [debts, biz.id]);
  const pending = mine.filter(d => debtLeft(d) > 0).sort((a, b) => debtLeft(b) - debtLeft(a));
  const paid = mine.filter(d => debtLeft(d) <= 0);
  const totalOwed = pending.reduce((s, d) => s + debtLeft(d), 0);
  if (!mine.length) return null;

  const num = (v: string) => Number(v.replace(/\./g, '').replace(',', '.')) || 0;
  const abonar = async (d: CreditDebt, all = false) => {
    if (!user) return;
    const a = all ? debtLeft(d) : num(amount);
    if (!a) return;
    setBusy(true);
    try {
      const account = live.find(x => x.id === acc);
      await registerAbono(d, user.uid, a, account ? { id: account.id!, name: account.name } : null);
      setOpen(null); setAmount('');
    } finally { setBusy(false); }
  };
  const chip = isTech ? 'rounded-none' : 'rounded-full';
  const input = `bg-glass border py-1.5 px-2 text-sm text-text-primary focus:outline-none w-28 text-right ${isTech ? 'border-accent/30 rounded-none font-mono' : 'border-glass-border rounded-lg focus:border-accent'}`;
  const when = (v: any) => { const d = v?.toDate ? v.toDate() : new Date(v); return isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };

  const row = (d: CreditDebt) => {
    const left = debtLeft(d);
    const isOpen = open === d.id;
    return (
      <li key={d.id} className="py-2.5">
        <button type="button" onClick={() => { setOpen(isOpen ? null : d.id!); setAmount(''); }} className="w-full flex items-center gap-2 text-left">
          <div className="flex-1 min-w-0">
            <p className="text-sm text-text-primary truncate">{d.title}</p>
            <p className="text-[11px] text-text-muted truncate">{when(d.createdAt)}{d.description ? ` · ${d.description}` : ''}</p>
          </div>
          <div className="text-right shrink-0">
            {left > 0
              ? <p className="text-sm font-bold text-amber-400 tabular-nums">{fmt(left)}</p>
              : <p className="text-xs font-semibold text-accent flex items-center gap-1"><Check className="w-3.5 h-3.5" /> {tr('Pagado')}</p>}
            <p className="text-[10px] text-text-muted">{tr('de {a}', { a: fmt(d.totalAmount) })}</p>
          </div>
          <ChevronDown className={`w-4 h-4 text-text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>
        {isOpen && (
          <div className="mt-2 space-y-2">
            {(d.payments || []).length > 0 && (
              <p className="text-[11px] text-text-muted">{tr('Abonos')}: {(d.payments || []).map(p => `${fmt(p.amount)} (${when(p.date)})`).join(' · ')}</p>
            )}
            {left > 0 && (
              <>
                <div className="flex items-center gap-2">
                  <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} inputMode="numeric" placeholder="0" aria-label={tr('Valor del abono')} className={input} />
                  <button type="button" disabled={busy || !num(amount)} onClick={() => abonar(d)}
                          className={`px-3 py-1.5 text-xs font-bold bg-accent text-black disabled:opacity-40 ${isTech ? 'rounded-none' : 'rounded-lg'}`}>{tr('Abonar')}</button>
                  <button type="button" disabled={busy} onClick={() => abonar(d, true)}
                          className={`px-3 py-1.5 text-xs font-semibold border border-accent/50 text-accent ${isTech ? 'rounded-none' : 'rounded-lg'}`}>{tr('Pagó todo')}</button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[{ id: 'efectivo', name: tr('Efectivo') }, ...live.map(a => ({ id: a.id!, name: a.name }))].map(o => (
                    <button key={o.id} type="button" onClick={() => setAcc(o.id)}
                            className={`px-2.5 py-1 text-[11px] border ${chip} ${acc === o.id ? 'border-accent bg-accent/15 text-accent font-semibold' : 'border-glass-border text-text-secondary'}`}>{o.name}</button>
                  ))}
                </div>
                <a href={reminderLink(d, biz.name, fmt)} target="_blank" rel="noopener noreferrer"
                   className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-emerald-500/50 text-emerald-500 ${isTech ? 'rounded-none' : 'rounded-lg'}`}>
                  <MessageCircle className="w-3.5 h-3.5" /> {waPhone(d.customerPhone) ? tr('Recordarle por WhatsApp') : tr('Enviar recordatorio por WhatsApp')}
                </a>
              </>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <section className={`${card} p-5`} data-tour="biz-customers">
      <div className="flex items-center gap-2 mb-1">
        <Users className="w-4 h-4 text-amber-400" />
        <h2 className={`text-sm font-bold flex-1 ${isTech ? 'text-accent uppercase' : 'text-text-primary font-syne'}`}>{tr('Clientes que me deben')}</h2>
        {totalOwed > 0 && <b className="text-sm text-amber-400 tabular-nums">{fmt(totalOwed)}</b>}
      </div>
      <p className="text-[11px] text-text-muted mb-2">{tr('Lo fiado entra a tus ventas cuando te abonan. Toca un cliente para anotar su abono o recordarle por WhatsApp.')}</p>
      {pending.length > 0 ? <ul className="divide-y divide-glass-border">{pending.map(row)}</ul>
        : <p className="text-xs text-accent">{tr('¡Nadie te debe! Todos los fiados están pagados.')}</p>}
      {paid.length > 0 && (
        <>
          <button type="button" onClick={() => setShowPaid(v => !v)} className="mt-2 text-[11px] text-text-muted underline">
            {showPaid ? tr('Ocultar pagados') : tr('Ver pagados ({a})', { a: paid.length })}
          </button>
          {showPaid && <ul className="divide-y divide-glass-border opacity-70">{paid.map(row)}</ul>}
        </>
      )}
    </section>
  );
}
