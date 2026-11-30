'use client';
import { tr } from '@/lib/i18n';
import { useMemo, useState } from 'react';
import { Check, ChevronDown, Link2, Loader2, MessageCircle, Users } from 'lucide-react';
import { useBizLinks } from '@/components/BizLinksProvider';
import Link from 'next/link';
import { setProposal } from '@/lib/bizLinks';
import { findByHandle, type PublicProfile } from '@/lib/friends';
import { updateDebt } from '@/lib/firestore';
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
  // Vincular con el FLOWI del cliente (por su @usuario)
  const { forDebt } = useBizLinks();
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const [handle, setHandle] = useState('');
  const [found, setFound] = useState<PublicProfile | null | 'none'>(null);
  const [searching, setSearching] = useState(false);

  const mine = useMemo(() => (debts as CreditDebt[]).filter(d => d.bizId === biz.id && d.direction === 'me_deben'), [debts, biz.id]);
  const pending = mine.filter(d => debtLeft(d) > 0).sort((a, b) => debtLeft(b) - debtLeft(a));
  const paid = mine.filter(d => debtLeft(d) <= 0);
  const totalOwed = pending.reduce((s, d) => s + debtLeft(d), 0);
  const proposalsWaiting = mine.reduce((n, d) => n + (forDebt(d.id!)?.proposals || []).filter(p => p.state === 'pending').length, 0);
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
  const search = async () => {
    setSearching(true);
    try { setFound((await findByHandle(handle)) || 'none'); } catch { setFound('none'); }
    finally { setSearching(false); }
  };
  const link = async (d: CreditDebt, p: PublicProfile) => {
    if (!d.id || p.uid === user?.uid) return;
    setBusy(true);
    try { await updateDebt(d.id, { customerUid: p.uid } as any); setLinkFor(null); setHandle(''); setFound(null); }
    finally { setBusy(false); }
  };
  const approve = async (d: CreditDebt, pid: string, amount: number) => {
    const l = forDebt(d.id!);
    if (!user || !l) return;
    setBusy(true);
    try {
      const account = live.find(x => x.id === acc);
      await registerAbono(d, user.uid, amount, account ? { id: account.id!, name: account.name } : null);
      await setProposal(l, pid, { state: 'approved' });
    } finally { setBusy(false); }
  };
  const reject = async (d: CreditDebt, pid: string) => {
    const l = forDebt(d.id!);
    if (!l) return;
    setBusy(true);
    try { await setProposal(l, pid, { state: 'rejected' }); } finally { setBusy(false); }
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
        {(() => {
          const l = forDebt(d.id!);
          const waiting = (l?.proposals || []).filter(p => p.state === 'pending');
          return (
            <>
              {(d as any).customerUid && (
                <p className={`text-[10px] mt-1 ${l?.status === 'rejected' ? 'text-red-400' : 'text-accent'}`}>
                  🔗 {l?.status === 'accepted' ? tr('Lo ve en su FLOWI') : l?.status === 'rejected' ? tr('Dijo que no reconoce este fiado') : tr('Esperando que lo acepte en su FLOWI')}
                  {l && l.status !== 'rejected' && (
                    <> · <Link href={`/amigos/chat?b=${encodeURIComponent(`${l.bizKey}__${l.customer}`)}&d=${l.id}`} className="font-semibold underline">💬 {tr('Escribirle')}</Link></>
                  )}
                </p>
              )}
              {waiting.map(p => (
                <div key={p.id} className={`mt-1.5 p-2 border border-amber-400/40 bg-amber-400/5 flex items-center gap-2 ${isTech ? 'rounded-none' : 'rounded-lg'}`}>
                  <p className="flex-1 text-xs text-text-primary">{tr('Dice que te abonó {a}', { a: fmt(p.amount) })}</p>
                  <button type="button" disabled={busy} onClick={() => approve(d, p.id, p.amount)} className={`px-2.5 py-1 text-[11px] font-bold bg-accent text-black ${isTech ? 'rounded-none' : 'rounded-md'}`}>{tr('Aprobar')}</button>
                  <button type="button" disabled={busy} onClick={() => reject(d, p.id)} className={`px-2.5 py-1 text-[11px] font-semibold border border-glass-border text-text-secondary ${isTech ? 'rounded-none' : 'rounded-md'}`}>{tr('Rechazar')}</button>
                </div>
              ))}
            </>
          );
        })()}
        {isOpen && (
          <div className="mt-2 space-y-2">
            {!(d as any).customerUid && left > 0 && (linkFor === d.id ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <input value={handle} onChange={e => { setHandle(e.target.value); setFound(null); }} placeholder={tr('@usuario de FLOWI del cliente')} autoCapitalize="none"
                         className={`${input} !w-full !text-left`} aria-label={tr('@usuario de FLOWI del cliente')} />
                  <button type="button" onClick={search} disabled={searching || handle.trim().length < 3}
                          className={`px-3 py-1.5 text-xs font-semibold border border-accent/50 text-accent disabled:opacity-40 ${isTech ? 'rounded-none' : 'rounded-lg'}`}>
                    {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : tr('Buscar')}
                  </button>
                </div>
                {found === 'none' && <p className="text-[11px] text-text-muted">{tr('No hay nadie con ese @usuario. Pídeselo: está en Amigos de su FLOWI.')}</p>}
                {found && found !== 'none' && (
                  <button type="button" disabled={busy} onClick={() => link(d, found)}
                          className={`w-full flex items-center gap-2 p-2 border border-accent/50 text-left ${isTech ? 'rounded-none' : 'rounded-lg'}`}>
                    <Link2 className="w-4 h-4 text-accent shrink-0" />
                    <span className="flex-1 text-xs text-text-primary">{tr('Vincular con {a} (@{b}): verá este fiado en su FLOWI', { a: found.name, b: found.username })}</span>
                  </button>
                )}
              </div>
            ) : (
              <button type="button" onClick={() => { setLinkFor(d.id!); setHandle(''); setFound(null); }} className="flex items-center gap-1 text-[11px] font-semibold text-accent">
                <Link2 className="w-3.5 h-3.5" /> {tr('¿Usa FLOWI? Vincúlalo para que vea su saldo')}
              </button>
            ))}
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
        {proposalsWaiting > 0 && <span className="px-2 py-0.5 rounded-full bg-amber-400 text-black text-[10px] font-bold">{tr('{a} abonos por aprobar', { a: proposalsWaiting })}</span>}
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
