'use client';
import { currentLocale, tr } from '@/lib/i18n';
import { useState } from 'react';
import { ChevronDown, ArrowDownToLine, ArrowUpFromLine, Scale, Sparkles, RefreshCw, TrendingUp, Pencil, Trash2 } from 'lucide-react';
import { dayKey, editMovePatch, kindOf, savingsInterestByMonth } from '@/lib/investments';
import { updateInvestment } from '@/lib/firestore';
import { DateInput } from '@/components/ui/DateTimePicker';
import { CalcAmountInput } from '@/components/forms/CalcAmountInput';
import { formatMoneyInput, parseMoneyInput } from '@/components/accounts/AccountModals';
import { Sheet } from '@/components/ui';
import type { Account, Investment } from '@/lib/firestore';

// Historial de un ahorro, CDT o fondo: cada depósito, retiro, ajuste de saldo y pago, con la fecha y
// de qué cuenta salió o a cuál llegó. Así se puede revisar movimiento por movimiento, no solo el total.

// ref: de qué lista viene y su posición, para poder corregirlo o borrarlo (solo depósitos, abonos y retiros)
type Move = { at: string; amount: number; label: string; account?: string; kind: 'in' | 'out' | 'adjust' | 'pay' | 'interest'; ref?: { list: 'fundings' | 'payouts'; index: number } };

export function investmentMoves(inv: Investment, accounts: Account[]): Move[] {
  const name = (id: string | null) => (id ? accounts.find(a => a.id === id)?.name : undefined);
  const out: Move[] = [];
  (inv.fundings || []).forEach((f, index) => {
    const label = f.kind === 'apertura' ? 'Apertura' : f.kind === 'renovacion' ? 'Renovación (más capital)' : 'Depósito';
    const editable = f.kind === 'deposito' || f.kind === 'abono';
    out.push({ at: f.at, amount: f.amount, label, account: f.accountId ? tr('desde {a}', { a: name(f.accountId) || 'una cuenta' }) : 'ya estaba ahorrada', kind: 'in', ref: editable ? { list: 'fundings', index } : undefined });
  });
  (inv.payouts || []).forEach((p, index) => {
    const label = p.kind === 'pago' ? 'Te pagaron' : p.kind === 'renovacion' ? 'Retiro al renovar' : 'Retiro';
    out.push({ at: p.at, amount: -p.amount, label, account: p.accountId ? `a ${name(p.accountId) || 'una cuenta'}` : undefined, kind: p.kind === 'pago' ? 'pay' : 'out', ref: p.kind === 'retiro' ? { list: 'payouts', index } : undefined });
  });
  for (const a of inv.adjustments || []) {
    out.push({ at: a.at, amount: a.to - a.from, label: tr('Ajuste de saldo'), account: tr('quedó en {a}', { a: a.to }), kind: 'adjust' });
  }
  // Ahorro: los intereses de cada mes, o cada liquidación si el banco los paga por mes o trimestre
  for (const m of savingsInterestByMonth(inv)) {
    const [y, mo] = m.month.split('-').map(Number);
    const month = new Date(y, mo - 1, 1).toLocaleDateString(currentLocale(), { month: 'long' });
    const label = m.kind === 'liquidacion' ? tr('Liquidación de intereses')
      : m.kind === 'pendiente' ? tr('Intereses por liquidar (hasta hoy)')
      : m.partial ? tr('Intereses de {a} (hasta hoy)', { a: month }) : tr('Intereses de {a}', { a: month });
    out.push({ at: m.at, amount: m.amount, label, account: m.kind === 'pendiente' ? tr('aún no suman al saldo') : tr('aprox., con la tasa'), kind: 'interest' });
  }
  return out.sort((x, y) => y.at.localeCompare(x.at));
}

export function InvestmentMovements({ inv, accounts, fmt }: {
  inv: Investment; accounts: Account[]; fmt: (n: number) => string; /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTech?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Corregir o borrar un depósito o retiro
  const [editing, setEditing] = useState<Move | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const moves = investmentMoves(inv, accounts);
  const openEdit = (m: Move) => { setEditing(m); setEditDate(dayKey(new Date(m.at))); setEditAmount(formatMoneyInput(Math.abs(m.amount))); setConfirmDel(false); };
  async function saveEdit(remove: boolean) {
    if (!editing?.ref || !inv.id || busy) return;
    const amount = parseMoneyInput(editAmount);
    if (!remove && amount <= 0) return;
    setBusy(true);
    try {
      // Misma hora si no cambió el día; si cambió, el mediodía de la nueva fecha
      const at = dayKey(new Date(editing.at)) === editDate ? editing.at : new Date(`${editDate}T12:00:00`).toISOString();
      await updateInvestment(inv.id, editMovePatch(inv, editing.ref.list, editing.ref.index, remove ? null : { at, amount }));
      setEditing(null);
    } finally {
      setBusy(false);
    }
  }
  if (!moves.length) return null;
  const Icon = (k: Move['kind']) => (k === 'interest' ? TrendingUp : k === 'in' ? ArrowDownToLine : k === 'out' ? ArrowUpFromLine : k === 'adjust' ? Scale : k === 'pay' ? Sparkles : RefreshCw);
  return (
    <div className="mt-3">
      <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open}
              className={`w-full flex items-center justify-between text-[11px] font-semibold text-text-secondary t-up t-wide`}>
        Movimientos ({moves.length})
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul className={`mt-2 divide-y divide-glass-border border-t border-glass-border t-low`}>
          {moves.map((m, i) => {
            const I = Icon(m.kind);
            const d = new Date(m.at);
            const extra = m.kind === 'adjust' ? `quedó en ${fmt(m.amount + (inv.adjustments?.find(a => a.at === m.at)?.from ?? 0))}` : m.account;
            return (
              <li key={`${m.at}-${i}`} className={`flex items-center gap-2.5 py-2 ${m.ref ? 'cursor-pointer hover:bg-white/5 -mx-1 px-1 rounded-lg' : ''}`}
                  onClick={m.ref ? () => openEdit(m) : undefined} role={m.ref ? 'button' : undefined} tabIndex={m.ref ? 0 : undefined}
                  onKeyDown={m.ref ? (e) => { if (e.key === 'Enter') openEdit(m); } : undefined}
                  aria-label={m.ref ? tr('Corregir {a}', { a: m.label.toLowerCase() }) : undefined}>
                <I className={`w-3.5 h-3.5 shrink-0 ${m.amount >= 0 ? 'text-accent' : 'text-[var(--red)]'}`} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-text-primary">{m.label}</p>
                  <p className="text-[10px] text-text-muted truncate">
                    {d.toLocaleDateString(currentLocale(), { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined })}
                    {extra ? ` · ${extra}` : ''}
                  </p>
                </div>
                <span className={`text-xs font-semibold tabular-nums ${m.amount >= 0 ? 'text-accent' : 'text-[var(--red)]'}`}>
                  {m.amount >= 0 ? '+' : '−'}{fmt(Math.abs(m.amount))}
                </span>
                {m.ref && <Pencil className="w-3 h-3 shrink-0 text-text-muted" />}
              </li>
            );
          })}
        </ul>
      )}
      {open && moves.some(m => m.ref) && (
        <p className="text-[10px] text-text-muted mt-1.5">{tr('Toca un depósito o retiro para corregir la fecha o el monto, o borrarlo.')}</p>
      )}

      {editing && (
        <Sheet variant="dialog" backdrop="theme" onClose={() => setEditing(null)} z={100} className="space-y-4">
          <h2 className="ui-title">{editing.kind === 'out' ? tr('Corregir retiro') : tr('Corregir depósito')}</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="em-date" className="text-xs text-text-muted mb-1.5 block">{tr('Fecha')}</label>
              <DateInput id="em-date" value={editDate} max={dayKey(new Date())} min={kindOf(inv) === 'ahorro' ? inv.startDate : undefined}
                         onChange={(e) => e.target.value && setEditDate(e.target.value)}
                         className="w-full bg-glass border px-3 py-3 text-text-primary focus:outline-none border-glass-border rounded-xl focus:border-accent t-sq t-line-30" />
            </div>
            <div>
              <label htmlFor="em-amount" className="text-xs text-text-muted mb-1.5 block">{tr('Monto')}</label>
              <CalcAmountInput id="em-amount" value={editAmount} label={tr('Monto')} placeholder="0"
                               onType={(raw) => setEditAmount(formatMoneyInput(raw))} onValue={(n) => setEditAmount(n ? formatMoneyInput(n) : '')} toNum={parseMoneyInput}
                               className="w-full bg-glass border px-3 py-3 font-bold text-text-primary focus:outline-none border-glass-border rounded-xl focus:border-accent t-sq t-line-30" />
            </div>
          </div>
          {kindOf(inv) === 'ahorro' && <p className="text-[11px] text-text-muted -mt-2">{tr('El saldo y los intereses se recalculan con el cambio.')}</p>}
          <div className="space-y-2">
            <button type="button" onClick={() => saveEdit(false)} disabled={busy || parseMoneyInput(editAmount) <= 0}
                    className="w-full py-3 font-bold disabled:opacity-50 rounded-xl bg-accent text-white t-cta">
              {busy ? tr('Guardando...') : tr('Guardar cambios')}
            </button>
            {confirmDel ? (
              <button type="button" onClick={() => saveEdit(true)} disabled={busy}
                      className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-bold text-white bg-red-500/80 rounded-xl t-sq">
                <Trash2 className="w-4 h-4" /> {tr('Sí, borrar este movimiento')}
              </button>
            ) : (
              <button type="button" onClick={() => setConfirmDel(true)} disabled={busy}
                      className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-semibold text-[var(--red)] border border-red-500/30 hover:bg-red-500/10 rounded-xl t-sq t-up">
                <Trash2 className="w-4 h-4" /> {tr('Borrar movimiento')}
              </button>
            )}
            <button type="button" onClick={() => setEditing(null)} className="w-full py-2 text-xs text-text-muted">{tr('Cancelar')}</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
