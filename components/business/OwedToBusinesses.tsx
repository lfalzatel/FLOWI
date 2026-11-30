'use client';
import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { Check, Clock, Store, X } from 'lucide-react';
import { useBizLinks } from '@/components/BizLinksProvider';
import Link from 'next/link';
import { linkLeft, proposeAbono, updateBizLink, type BizLink } from '@/lib/bizLinks';

// Deudas › Lo que le debes a negocios: fiados que un negocio de FLOWI te vinculó. Los aceptas (o dices que
// no son tuyos) y propones abonos; el negocio los aprueba y entonces se anotan solos en tus gastos.
export function OwedToBusinesses({ isTech, fmt }: { isTech: boolean; fmt: (n: number) => string }) {
  const { owedByMe } = useBizLinks();
  const [open, setOpen] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  if (!owedByMe.length) return null;

  const num = (v: string) => Number(v.replace(/\./g, '').replace(',', '.')) || 0;
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const card = isTech ? 'bg-glass border border-accent/25 rounded-none' : 'glass-card rounded-2xl';
  const btn = `px-3 py-1.5 text-xs font-semibold ${isTech ? 'rounded-none' : 'rounded-lg'}`;
  const input = `bg-glass border py-1.5 px-2 text-sm text-text-primary focus:outline-none w-28 text-right ${isTech ? 'border-accent/30 rounded-none font-mono' : 'border-glass-border rounded-lg focus:border-accent'}`;

  const item = (l: BizLink) => {
    const left = linkLeft(l);
    const waiting = (l.proposals || []).filter(p => p.state === 'pending');
    const rejected = (l.proposals || []).filter(p => p.state === 'rejected');
    return (
      <li key={l.id} className={`${card} p-4 space-y-2`}>
        <div className="flex items-start gap-2">
          <Store className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-sm text-text-primary">{left > 0 ? tr('Le debes {a} a {b}', { a: fmt(left), b: l.bizName }) : tr('Ya le pagaste todo a {a}', { a: l.bizName })}</p>
            <p className="text-[11px] text-text-muted">{l.description}{l.total ? ` · ${tr('de {a}', { a: fmt(l.total) })}` : ''}</p>
          </div>
        </div>

        {l.status === 'pending' ? (
          <div className="space-y-1.5">
            <p className="text-[11px] text-text-secondary">{tr('{a} anotó este fiado a tu nombre. ¿Es tuyo?', { a: l.bizName })}</p>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => run(() => updateBizLink(l.id, { status: 'accepted' }))} className={`${btn} bg-accent text-black`}>
                <Check className="w-3.5 h-3.5 inline -mt-0.5" /> {tr('Sí, es mío')}
              </button>
              <button type="button" disabled={busy} onClick={() => run(() => updateBizLink(l.id, { status: 'rejected' }))} className={`${btn} border border-glass-border text-text-secondary`}>
                <X className="w-3.5 h-3.5 inline -mt-0.5" /> {tr('No lo reconozco')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {(l.payments || []).length > 0 && (
              <p className="text-[11px] text-text-muted">{tr('Abonos aprobados')}: {l.payments.map(p => fmt(p.amount)).join(' · ')}</p>
            )}
            {waiting.map(p => (
              <p key={p.id} className="text-[11px] text-amber-400 flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {tr('Abono de {a} esperando que {b} lo apruebe', { a: fmt(p.amount), b: l.bizName })}</p>
            ))}
            {rejected.length > 0 && <p className="text-[11px] text-red-400">{tr('{a} no aprobó {b} abono(s). Escríbele si ya pagaste.', { a: l.bizName, b: rejected.length })}</p>}
            {left > 0 && (open === l.id ? (
              <div className="flex items-center gap-2">
                <input autoFocus value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} inputMode="numeric" placeholder="0" aria-label={tr('Valor del abono')} className={input} />
                <button type="button" disabled={busy || !num(amount)} onClick={() => run(async () => { await proposeAbono(l, num(amount)); setOpen(null); setAmount(''); })}
                        className={`${btn} bg-accent text-black disabled:opacity-40`}>{tr('Enviar abono')}</button>
                <button type="button" onClick={() => setOpen(null)} className="p-1 text-text-muted" aria-label={tr('Cancelar')}><X className="w-4 h-4" /></button>
              </div>
            ) : (
              <button type="button" onClick={() => { setOpen(l.id); setAmount(''); }} className={`${btn} border border-accent/50 text-accent`}>{tr('Registrar un abono')}</button>
            ))}
            <Link href={`/amigos/chat?b=${encodeURIComponent(`${l.bizKey}__${l.customer}`)}&d=${l.id}`}
                  className={`inline-flex items-center gap-1 ${btn} border border-amber-400/50 text-amber-300`}>💬 {tr('Escribirle a {a}', { a: l.bizName })}</Link>
            {left > 0 && <p className="text-[10px] text-text-muted">{tr('El abono cuenta cuando {a} lo aprueba; entonces se anota solo en tus gastos.', { a: l.bizName })}</p>}
          </>
        )}
      </li>
    );
  };

  return (
    <section className="space-y-2" data-tour="owed-biz">
      <h2 className={`text-sm font-bold ${isTech ? 'text-accent uppercase' : 'text-text-primary font-syne'}`}>{tr('Lo que le debes a negocios')}</h2>
      <ul className="space-y-2">{owedByMe.map(item)}</ul>
    </section>
  );
}
