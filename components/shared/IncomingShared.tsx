'use client';
import { currentLocale, tr } from '@/lib/i18n';
import { useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useAccounts } from '@/hooks/useAccounts';
import { useSharedLinks, type ToConfirm } from '@/components/SharedLinksProvider';
import { payKey } from '@/lib/sharedLinks';
import { deleteExpense } from '@/lib/firestore';
import { updateLink } from '@/lib/sharedLinks';
import { formatCurrency } from '@/lib/format';

// Gastos que un amigo te compartió (para aceptarlos) y avisos de gastos que borró quien pagó.
// Se usa en la campanita y en Gastos compartidos.
export function IncomingShared({ isTech, compact = false }: { isTech: boolean; compact?: boolean }) {
  const { profile } = useAuth();
  const { incoming, deletedForMe, accept, reject, received, acceptReceived, rejectReceived, toConfirm, confirmPayment, denyPayment } = useSharedLinks();
  const [busy, setBusy] = useState<string | null>(null);
  const fmt = (n: number) => formatCurrency(n, profile?.currency);
  if (!incoming.length && !deletedForMe.length && !received.length && !toConfirm.length) return null;
  const btn = `px-2.5 py-1 text-[11px] font-semibold border ${isTech ? 'rounded-none' : 'rounded-full'}`;
  const card = `p-3 border ${isTech ? 'rounded-none' : 'rounded-xl'}`;
  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try { await fn(); } catch (e) { console.error('No se pudo responder el gasto compartido', e); }
    finally { setBusy(null); }
  };

  return (
    <div className={compact ? 'space-y-2 mb-2' : 'space-y-2'}>
      {/* Abonos que anotó el amigo: ya cuentan para la deuda; al confirmar entran (o salen) de la cuenta escogida */}
      {toConfirm.map(c => {
        const id = `${c.tx.id}-${payKey(c.payment)}`;
        return (
          <ConfirmPaymentCard key={id} c={c} isTech={isTech} fmt={fmt} busy={busy === id}
                              onConfirm={acc => run(id, () => confirmPayment(c, acc))}
                              onDeny={() => run(id, () => denyPayment(c))} />
        );
      })}
      {/* Gastos que un amigo registró por ti (p. ej. te escaneó el recibo): son 100 % tuyos */}
      {received.map(g => {
        const who = g.fromName.split(/\s+/)[0];
        const when = new Date(g.date).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' });
        return (
          <div key={g.id} className={`${card} border-accent/40 bg-accent/5`}>
            <p className="text-sm text-text-primary leading-snug">
              🧾 <b>{who}</b> {tr('te envió un gasto:')} <b>{g.description || g.merchant || g.category}</b> ({when})
            </p>
            <p className="text-xs text-text-secondary mt-0.5">
              <b className="text-accent">{fmt(g.amount)}</b>{g.items?.length ? ` · ${tr('{a} productos', { a: g.items.length })}` : ''}. {tr('Es tuyo: si lo aceptas queda en tus gastos, en tu cuenta principal.')}
            </p>
            <div className="flex gap-1.5 mt-2">
              <button type="button" disabled={busy === g.id} onClick={() => run(g.id, () => acceptReceived(g))}
                      className={`${btn} border-accent bg-accent/15 text-accent`}>{busy === g.id ? tr('Guardando…') : tr('Aceptar')}</button>
              <button type="button" disabled={busy === g.id} onClick={() => run(g.id, () => rejectReceived(g))}
                      className={`${btn} border-glass-border text-text-muted`}>{tr('No es mío')}</button>
            </div>
          </div>
        );
      })}
      {incoming.map(l => {
        const who = l.ownerName.split(/\s+/)[0];
        const when = new Date(l.date).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' });
        return (
          <div key={l.id} className={`${card} border-accent/40 bg-accent/5`}>
            <p className="text-sm text-text-primary leading-snug">
              👥 <b>{who}</b> {tr('compartió contigo')} <b>{l.description}</b> ({when})
            </p>
            <p className="text-xs text-text-secondary mt-0.5">
              {tr('Te toca')} <b className="text-accent">{fmt(l.share)}</b>. {tr('Si lo aceptas, queda en tus gastos con «Pagó {p}» y le debes eso.', { p: who })}
            </p>
            <div className="flex gap-1.5 mt-2">
              <button type="button" disabled={busy === l.id} onClick={() => run(l.id, () => accept(l))}
                      className={`${btn} border-accent bg-accent/15 text-accent`}>{busy === l.id ? 'Guardando…' : 'Aceptar'}</button>
              <button type="button" disabled={busy === l.id} onClick={() => run(l.id, () => reject(l))}
                      className={`${btn} border-glass-border text-text-muted`}>{tr('No es mío')}</button>
            </div>
          </div>
        );
      })}
      {deletedForMe.map(l => (
        <div key={l.id} className={`${card} border-amber-400/40 bg-amber-400/5`}>
          <p className="text-sm text-text-primary leading-snug">
            {tr('{p} borró', { p: l.ownerName.split(/\s+/)[0] })} <b>{l.description}</b> {tr('de sus gastos compartidos.')}
          </p>
          <div className="flex gap-1.5 mt-2">
            <button type="button" disabled={busy === l.id}
                    onClick={() => run(l.id, async () => { if (l.friendTxId) await deleteExpense(l.friendTxId); await updateLink(l.id, { friendTxId: null }); })}
                    className={`${btn} border-amber-400/60 text-amber-300`}>{tr('Borrarlo también de mis gastos')}</button>
            <button type="button" disabled={busy === l.id} onClick={() => run(l.id, () => updateLink(l.id, { friendTxId: null }))}
                    className={`${btn} border-glass-border text-text-muted`}>{tr('Dejarlo')}</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function ConfirmPaymentCard({ c, isTech, fmt, busy, onConfirm, onDeny }: {
  c: ToConfirm; isTech: boolean; fmt: (n: number) => string; busy: boolean;
  onConfirm: (accountId: string | null) => void; onDeny: () => void;
}) {
  const { accounts } = useAccounts();
  const active = useMemo(() => accounts.filter(a => !a.archived && a.id), [accounts]);
  // Por defecto la principal que no sea tarjeta de crédito (la plata de un abono entra a una cuenta de verdad)
  const def = active.find(a => a.isDefault && a.kind !== 'credito') || active.find(a => a.kind !== 'credito') || active[0];
  const [pick, setPick] = useState('');
  const acc = pick || def?.id || '';
  const who = c.person.name.split(/\s+/)[0];
  const what = c.tx.description?.trim() || c.tx.category;
  const when = new Date(c.payment.at).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' });
  const btn = `px-2.5 py-1 text-[11px] font-semibold border ${isTech ? 'rounded-none' : 'rounded-full'}`;
  const chip = (on: boolean) => `px-2 py-0.5 text-[11px] border ${isTech ? 'rounded-none' : 'rounded-full'} ${on ? 'border-accent bg-accent/15 text-accent font-semibold' : 'border-glass-border text-text-muted'}`;
  return (
    <div className={`p-3 border border-accent/40 bg-accent/5 ${isTech ? 'rounded-none' : 'rounded-xl'}`}>
      <p className="text-sm text-text-primary leading-snug">
        💸 {c.toMe
          ? tr('{p} dice que te abonó {a}', { p: who, a: fmt(c.payment.amount) })
          : tr('{p} anotó que le abonaste {a}', { p: who, a: fmt(c.payment.amount) })} · <b>{what}</b> ({when})
      </p>
      {active.length > 0 && (
        <>
          <p className="text-xs text-text-secondary mt-1">{c.toMe ? tr('¿A qué cuenta te llegó?') : tr('¿De qué cuenta salió?')}</p>
          <div className="flex flex-wrap gap-1 mt-1">
            {active.map(a => (
              <button key={a.id} type="button" onClick={() => setPick(a.id!)} className={chip(acc === a.id)}>{a.name}</button>
            ))}
          </div>
        </>
      )}
      <div className="flex gap-1.5 mt-2">
        <button type="button" disabled={busy} onClick={() => onConfirm(acc || null)}
                className={`${btn} border-accent bg-accent/15 text-accent`}>{busy ? tr('Guardando…') : tr('Confirmar')}</button>
        <button type="button" disabled={busy} onClick={onDeny}
                className={`${btn} border-glass-border text-text-muted`}>{c.toMe ? tr('No me ha llegado') : tr('No le he pagado')}</button>
      </div>
    </div>
  );
}
