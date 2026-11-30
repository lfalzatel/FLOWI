'use client';
import { currentLocale, tr } from '@/lib/i18n';
import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useSharedLinks } from '@/components/SharedLinksProvider';
import { deleteExpense } from '@/lib/firestore';
import { updateLink } from '@/lib/sharedLinks';
import { formatCurrency } from '@/lib/format';

// Gastos que un amigo te compartió (para aceptarlos) y avisos de gastos que borró quien pagó.
// Se usa en la campanita y en Gastos compartidos.
export function IncomingShared({ isTech, compact = false }: { isTech: boolean; compact?: boolean }) {
  const { profile } = useAuth();
  const { incoming, deletedForMe, accept, reject, received, acceptReceived, rejectReceived } = useSharedLinks();
  const [busy, setBusy] = useState<string | null>(null);
  const fmt = (n: number) => formatCurrency(n, profile?.currency);
  if (!incoming.length && !deletedForMe.length && !received.length) return null;
  const btn = `px-2.5 py-1 text-[11px] font-semibold border ${isTech ? 'rounded-none' : 'rounded-full'}`;
  const card = `p-3 border ${isTech ? 'rounded-none' : 'rounded-xl'}`;
  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try { await fn(); } catch (e) { console.error('No se pudo responder el gasto compartido', e); }
    finally { setBusy(null); }
  };

  return (
    <div className={compact ? 'space-y-2 mb-2' : 'space-y-2'}>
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
