'use client';
import { currentLocale, tr } from '@/lib/i18n';
import { AnimatedNumber } from '@/components/dashboard/AnimatedNumber';
import { useEffect, useState } from 'react';
import { Bell, BellPlus, CalendarClock, CheckCircle2, ChevronDown, X } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import { useAuth } from '@/hooks/useAuth';
import { CategoryIcon } from '@/components/CategoryIcon';
import { findCatalogEntry } from '@/lib/categories';
import { AddExpenseModal } from '@/components/forms/AddExpenseModal';
import { MarkPaidDialog } from '@/components/reminders/MarkPaidDialog';
import { AddDebtModal } from '@/components/forms/AddDebtModal';
import { formatCurrency } from '@/lib/format';
import { addReminder, answerReminderAsk, skipCommitment } from '@/lib/firestore';
import { Commitment, CommitmentsSummary, commitmentWhen, monthKey, reminderFromCommitment, reminderSuggestion, skipEntry } from '@/lib/commitments';

const VISIBLE = 4;

interface Props {
  summary: CommitmentsSummary;
  currency?: string;
  onRefresh?: () => void;
  // false donde ya hay otra lista de pagados al lado (Servicios → Compromisos)
  showPaid?: boolean;
}

// Inicio: lo que falta por pagar este mes. Tocar un compromiso lo registra (o marca el recordatorio
// como pagado); la X lo omite solo por este mes.
export function CommitmentsCard({ summary, currency = 'COP', onRefresh, showPaid = true }: Props) {
  const { theme } = useTheme();
  const isTechTheme = theme === 'cyberpunk' || theme === 'kiloCode';
  const { user, profile } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [paying, setPaying] = useState<Commitment | null>(null);
  const [skipping, setSkipping] = useState<string | null>(null);
  const [paidOpen, setPaidOpen] = useState(false); // "Ya pagados" cerrado por defecto
  // Proponer recordatorio a un gasto fijo que ya se repitió: una sola vez por cada uno y máximo uno al día
  const [answered, setAnswered] = useState<string[]>([]);
  const [creating, setCreating] = useState<string | null>(null);
  const [reminded, setReminded] = useState<string | null>(null);
  const today = new Date().toLocaleDateString('en-CA');
  const askStore = user ? `flowi_reminder_ask_${user.uid}` : '';
  const candidate = showPaid && user
    ? reminderSuggestion({ paid: summary.paid || [] }, [...(profile?.reminderAsks || []), ...answered])
    : null;
  let lastAsk: { day?: string; key?: string } = {};
  try { lastAsk = askStore ? JSON.parse(localStorage.getItem(askStore) || '{}') : {}; } catch { /* sin almacenamiento */ }
  const suggestion = candidate && (lastAsk.day !== today || lastAsk.key === candidate.key) ? candidate : null;
  useEffect(() => {
    if (!suggestion || !askStore) return;
    try { localStorage.setItem(askStore, JSON.stringify({ day: today, key: suggestion.key })); } catch { /* sin almacenamiento */ }
  }, [suggestion?.key, askStore, today]);

  const { pending, pendingTotal, paidCount } = summary;
  const paidList = showPaid ? (summary.paid || []) : [];
  if (!pending.length && !paidCount) return null;

  const card = isTechTheme ? 'bg-glass border border-accent/25 rounded-none' : 'glass-card rounded-3xl';
  const monthRef = summary.month ? new Date(Number(summary.month.slice(0, 4)), Number(summary.month.slice(5, 7)) - 1, 1) : new Date();
  const monthName = monthRef.toLocaleDateString(currentLocale(), { month: 'long' });
  const shown = expanded ? pending : pending.slice(0, VISIBLE);

  // Crea el recordatorio mensual con el nombre, el día y el valor de siempre (sin formulario)
  async function remind(c: { key: string; title: string; category: string; dueDate: Date; amount: number | null }) {
    if (!user || creating) return;
    setCreating(c.key);
    try {
      await addReminder({ userId: user.uid, ...reminderFromCommitment(c) });
      setAnswered(a => [...a, c.key]);
      setReminded(tr('Listo: te aviso cada mes el día {d}.', { d: c.dueDate.getDate() }));
      answerReminderAsk(user.uid, c.key).catch(err => console.error('Error saving reminder answer:', err));
      onRefresh?.();
    } catch (err) {
      console.error('Error creating reminder:', err);
    } finally {
      setCreating(null);
    }
  }

  function noThanks(key: string) {
    if (!user) return;
    setAnswered(a => [...a, key]);
    answerReminderAsk(user.uid, key).catch(err => console.error('Error saving reminder answer:', err));
  }

  async function skip(c: Commitment) {
    if (!user || skipping) return;
    setSkipping(c.key);
    try {
      await skipCommitment(user.uid, skipEntry(summary.month || monthKey(new Date()), c.key));
    } catch (err) {
      console.error('Error skipping commitment:', err);
    } finally {
      setSkipping(null);
    }
  }

  return (
    <>
      <div className={`${card} p-4`}>
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-accent/15 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5 text-accent" />
            </div>
            <div className="min-w-0">
              <h3 className={`text-sm font-bold ${isTechTheme ? 'text-accent uppercase font-mono tracking-wide' : 'font-syne text-text-primary'}`}>
                {tr('Próximos compromisos')}
              </h3>
              <p className="text-xs text-text-muted">
                {pending.length
                  ? tr('{n} por pagar en {m}', { n: pending.length, m: monthName }) + (paidCount ? tr(' · {n} ya pagados', { n: paidCount }) : '')
                  : tr('Ya pagaste tus {n} compromisos de {m}', { n: paidCount, m: monthName })}
              </p>
            </div>
          </div>
          {pendingTotal > 0 && (
            <div className="text-right shrink-0">
              <p className={`text-base font-bold text-orange-400 ${isTechTheme ? 'font-mono' : 'font-syne'}`}><AnimatedNumber value={pendingTotal} format={(n: number) => formatCurrency(n, currency)} /></p>
              <p className="text-[10px] text-text-muted">{tr('por pagar')}</p>
            </div>
          )}
        </div>

        {suggestion && (
          <div className={`mb-3 p-3 border border-accent/30 bg-accent/10 ${isTechTheme ? 'rounded-none' : 'rounded-2xl'}`}>
            <div className="flex items-start gap-2.5">
              <Bell className="w-4 h-4 text-accent shrink-0 mt-0.5" />
              <p className="text-xs text-text-primary leading-snug">
                {tr('Pagas {a} cada mes, cerca del día {d}. ¿Quieres que te lo recuerde?', { a: suggestion.title, d: suggestion.dueDate.getDate() })}
              </p>
            </div>
            <div className="flex gap-2 mt-2.5">
              <button type="button" onClick={() => remind(suggestion)} disabled={!!creating}
                      className={`flex-1 py-2 text-xs font-bold bg-accent text-white disabled:opacity-50 active:scale-[0.98] transition-transform ${isTechTheme ? 'rounded-none uppercase' : 'rounded-xl'}`}>
                {creating === suggestion.key ? tr('Guardando...') : tr('Sí, recuérdamelo')}
              </button>
              <button type="button" onClick={() => noThanks(suggestion.key)} disabled={!!creating}
                      className={`flex-1 py-2 text-xs font-semibold border border-glass-border text-text-secondary hover:bg-glass disabled:opacity-50 ${isTechTheme ? 'rounded-none uppercase' : 'rounded-xl'}`}>
                {tr('No, gracias')}
              </button>
            </div>
          </div>
        )}
        {reminded && (
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" /> {reminded}
          </p>
        )}

        {!pending.length ? (
          <div className="flex items-center gap-2 text-sm text-emerald-400">
            <CheckCircle2 className="w-4 h-4" /> {tr('Todo al día este mes.')}
          </div>
        ) : (
          <ul className="space-y-1.5">
            {shown.map(c => {
              const late = c.exactDate && c.daysLeft < 0;
              const soon = c.daysLeft >= 0 && c.daysLeft <= 2;
              return (
                <li key={c.key} className={`flex items-center gap-2 ${isTechTheme ? 'bg-accent/5 border border-accent/15 rounded-none' : 'bg-white/5 rounded-2xl'}`}>
                  <button type="button" onClick={() => setPaying(c)}
                          className="flex-1 min-w-0 flex items-center gap-3 p-2.5 text-left active:scale-[0.99] transition-transform">
                    <CategoryIcon icon={findCatalogEntry(c.reminder?.merchant || '')?.icon || c.category} label={c.reminder?.merchant || c.category} className="w-8 h-8 text-lg flex items-center justify-center shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-medium truncate ${isTechTheme ? 'text-accent font-mono' : 'text-text-primary'}`}>{c.title}</p>
                      <p className={`text-[11px] ${late ? 'text-[var(--red)] font-semibold' : soon ? 'text-orange-400 font-semibold' : 'text-text-muted'}`}>
                        {commitmentWhen(c)}
                      </p>
                    </div>
                    <span className={`text-sm font-semibold shrink-0 ${c.amount ? 'text-text-primary' : 'text-text-muted'}`}>
                      {c.amount ? formatCurrency(c.amount, currency) : tr('Sin valor')}
                    </span>
                  </button>
                  {!c.reminder && !c.debt && (
                    <button type="button" onClick={() => remind(c)} disabled={!!creating}
                            title={tr('Recordármelo cada mes')} aria-label={tr('Recordar {a} cada mes', { a: c.title })}
                            className="p-2 -mr-1 text-text-muted hover:text-accent disabled:opacity-40 shrink-0">
                      {creating === c.key
                        ? <span className="block w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                        : <BellPlus className="w-4 h-4" />}
                    </button>
                  )}
                  <button type="button" onClick={() => skip(c)} disabled={skipping === c.key}
                          title={tr('No aplica este mes')} aria-label={`Omitir ${c.title} este mes`}
                          className="p-2 mr-1 text-text-muted hover:text-text-primary disabled:opacity-40 shrink-0">
                    <X className="w-4 h-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {pending.length > VISIBLE && (
          <button type="button" onClick={() => setExpanded(e => !e)}
                  className="mt-2 w-full flex items-center justify-center gap-1 text-xs font-semibold text-accent py-1.5">
            {expanded ? tr('Ver menos') : `Ver todos (${pending.length})`}
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>
        )}

        {paidList.length > 0 && (
          <div className={`mt-3 border-t ${isTechTheme ? 'border-accent/20' : 'border-white/10'} pt-2`}>
            <button type="button" onClick={() => setPaidOpen(o => !o)} aria-expanded={paidOpen}
                    className="w-full flex items-center justify-between gap-2 py-1 text-left">
              <span className={`flex items-center gap-1.5 text-xs font-semibold ${isTechTheme ? 'text-accent font-mono uppercase' : 'text-text-secondary'}`}>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                {tr('Ya pagados')} ({paidList.length})
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs font-semibold text-emerald-400">{formatCurrency(paidList.reduce((a, p) => a + (p.amount || 0), 0), currency)}</span>
                <ChevronDown className={`w-4 h-4 text-text-muted transition-transform ${paidOpen ? 'rotate-180' : ''}`} />
              </span>
            </button>
            {paidOpen && (
              <ul className="mt-1.5 space-y-1.5">
                {paidList.map(p => (
                  <li key={p.key} className={`flex items-center gap-3 p-2.5 ${isTechTheme ? 'bg-accent/5 border border-accent/15 rounded-none' : 'bg-white/5 rounded-2xl'}`}>
                    <CategoryIcon icon={p.category || '🧾'} label={p.category} className="w-8 h-8 text-lg flex items-center justify-center shrink-0 opacity-80" />
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-medium truncate ${isTechTheme ? 'text-accent font-mono' : 'text-text-primary'}`}>{p.title}</p>
                      <p className="text-[11px] text-text-muted truncate">
                        {p.paidAt
                          ? tr('Pagado el {d}', { d: p.paidAt.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' }) })
                          : tr('Marcado con "Ya lo pagué"')}
                        {p.how === 'abono' ? tr(' · abono a la deuda') : ''}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-emerald-400 shrink-0">{p.amount ? formatCurrency(p.amount, currency) : '—'}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {pending.length > 0 && (
          <p className="mt-2 text-[10px] text-text-muted leading-snug">
            {tr('Toca uno para registrarlo como pagado. El valor es el que pusiste en el recordatorio o, si no tiene, lo que pagaste el mes pasado.')}
            {pending.some(c => !c.reminder && !c.debt) ? ` ${tr('Con la campanita te lo recuerdo cada mes.')}` : ''}
          </p>
        )}
      </div>

      {paying?.reminder && (
        <MarkPaidDialog
          due={{ reminder: paying.reminder, dueDate: paying.dueDate, daysLeft: paying.daysLeft }}
          amount={paying.amount}
          onClose={() => { setPaying(null); onRefresh?.(); }}
        />
      )}
      {paying?.debt && (
        <AddDebtModal debtToEdit={paying.debt} initialAbono={paying.amount}
                      onClose={() => setPaying(null)} onSuccess={() => onRefresh?.()} />
      )}
      {paying && !paying.reminder && !paying.debt && (
        <AddExpenseModal
          initialType="gasto"
          initialVoiceParsed={{
            type: 'gasto', amount: paying.amount, category: paying.category,
            description: paying.title, isFixed: true, rawText: '',
          }}
          onClose={() => setPaying(null)}
          onSuccess={onRefresh}
        />
      )}
    </>
  );
}
