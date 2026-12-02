'use client';
import { currentLocale, tr } from '@/lib/i18n';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, CalendarCheck, CheckCircle2, ListChecks, Receipt, Search, Trash2, X } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/components/DataProvider';
import { AddExpenseModal } from '@/components/forms/AddExpenseModal';
import { CategoryIcon } from '@/components/CategoryIcon';
import { deleteReminder, markReminderPaid, updateExpense } from '@/lib/firestore';
import { Commitment, expensesForCommitment, linkFields } from '@/lib/commitments';
import { formatCurrency } from '@/lib/format';
import { normalizeText } from '@/lib/categories';
import { ReminderDue, dateKey, dueLabel, eventDueLabel, isPaymentReminder } from '@/lib/reminderDue';
import { askForNotifications } from '@/lib/notifPrompt';

interface Props {
  due: ReminderDue;
  amount?: number | null; // valor sugerido para el gasto (lo pagado el mes pasado)
  onClose: () => void;
}

// "Ya lo pagué" (pagos) o "Listo" (eventos y tareas): marca solo esta vez; en pagos, si quieres, abre el
// registro del gasto ya prellenado. También deja eliminar el recordatorio si ya no se necesita.
export function MarkPaidDialog({ due, amount = null, onClose }: Props) {
  const { theme } = useTheme();
  const isTechTheme = theme === 'cyberpunk' || theme === 'kiloCode';
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [registerExpense, setRegisterExpense] = useState(false);
  const { reminder, dueDate, daysLeft } = due;
  const isPayment = isPaymentReminder(reminder);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // "Elegir un gasto que ya registré": el pago ya está en Gastos (p. ej. entró con el recibo del banco)
  const [picking, setPicking] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const { profile } = useAuth();
  const { transactions } = useData();
  const commitment: Commitment = useMemo(() => ({
    key: `r:${reminder.id}`, title: reminder.title, category: reminder.category || '', dueDate, amount,
    reminder, exactDate: true, daysLeft,
  }), [reminder, dueDate, amount, daysLeft]);
  const candidates = useMemo(() => (picking ? expensesForCommitment(commitment, transactions) : []), [picking, commitment, transactions]);
  const shownCandidates = useMemo(() => {
    const q = normalizeText(search.trim());
    if (!q) return candidates.slice(0, 30);
    return candidates.filter(t => normalizeText(`${t.description || ''} ${t.category} ${t.merchant || ''} ${t.amount}`).includes(q)).slice(0, 30);
  }, [candidates, search]);

  async function linkExpense() {
    const tx = candidates.find(t => t.id === pickedId);
    if (!tx?.id || !reminder.id || saving) return;
    setSaving(true);
    setError('');
    try {
      // El gasto queda como gasto fijo y unido a este compromiso; el recordatorio, pagado esta vez
      await updateExpense(tx.id, linkFields(commitment));
      await markReminderPaid(reminder.id, dateKey(dueDate));
      setTimeout(() => askForNotifications({ context: `el próximo pago de ${reminder.title}` }), 1200);
      onClose();
    } catch (err) {
      console.error('Error linking expense:', err);
      setError(tr('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'));
      setSaving(false);
    }
  }

  async function remove() {
    if (!reminder.id || saving) return;
    setSaving(true);
    setError('');
    try {
      await deleteReminder(reminder.id);
      onClose();
    } catch (err) {
      console.error('Error deleting reminder:', err);
      setError(tr('No se pudo eliminar. Revisa tu conexión e inténtalo de nuevo.'));
      setSaving(false);
    }
  }

  async function markPaid(withExpense: boolean) {
    if (!reminder.id || saving) return;
    // Con gasto: primero se abre el formulario y se marca como pagado solo al guardarlo.
    // Si se marcara antes, la tarjeta que abrió este diálogo (Tu siguiente acción o
    // Próximos compromisos) desaparece y se lleva el formulario sin dejar registrar el gasto.
    if (withExpense) { setRegisterExpense(true); return; }
    setSaving(true);
    setError('');
    try {
      await markReminderPaid(reminder.id, dateKey(dueDate));
      if (isPayment) setTimeout(() => askForNotifications({ context: `el próximo pago de ${reminder.title}` }), 1200);
      onClose();
    } catch (err) {
      console.error('Error marking reminder as paid:', err);
      setError(`No se pudo marcar como ${isPayment ? 'pagado' : 'hecho'}. Revisa tu conexión e inténtalo de nuevo.`);
      setSaving(false);
    }
  }

  if (typeof document === 'undefined') return null;

  if (registerExpense) {
    return (
      <AddExpenseModal
        initialType="gasto"
        initialVoiceParsed={{
          type: 'gasto', amount, category: reminder.category || '',
          description: reminder.title, isFixed: true, rawText: '',
        }}
        onClose={onClose}
        onSuccess={() => {
          if (!reminder.id) return;
          markReminderPaid(reminder.id, dateKey(dueDate))
            .then(() => setTimeout(() => askForNotifications({ context: `el próximo pago de ${reminder.title}` }), 1200))
            .catch(err => console.error('Error marking reminder as paid:', err));
        }}
      />
    );
  }

  const dueText = dueDate.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long' });

  return createPortal(
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 ${isTechTheme ? 'font-mono' : ''}`}>
      <div className={`absolute inset-0 ${(theme === 'light' || theme === 'nova') ? 'bg-black/10' : 'bg-black/40'}`} onClick={onClose} aria-hidden="true" />
      <div className={`w-full max-w-sm relative z-10 animate-fade-in-up glass-dropdown p-5 ${isTechTheme ? 'rounded-none border border-accent/50' : 'rounded-3xl'}`}
           onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-accent/15 flex items-center justify-center shrink-0">
              {isPayment ? <CheckCircle2 className="w-5 h-5 text-accent" /> : <CalendarCheck className="w-5 h-5 text-accent" />}
            </div>
            <div className="min-w-0">
              <h2 className={`font-bold truncate ${isTechTheme ? 'text-accent uppercase' : 'font-syne text-text-primary'}`}>{reminder.title}</h2>
              <p className={`text-xs ${daysLeft < 0 ? 'text-[var(--red)]' : 'text-text-muted'}`}>{isPayment ? `Vence el ${dueText} · ${dueLabel(daysLeft)}` : `${dueText} · ${eventDueLabel(daysLeft)}`}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label={tr('Cerrar')} className="p-1 -mr-1 text-text-secondary hover:text-text-primary">
            <X className="w-5 h-5" />
          </button>
        </div>

        {picking ? (
        <div className="space-y-3">
          <p className="text-sm text-text-secondary">{tr('¿Cuál de tus gastos fue este pago? Quedará como gasto fijo y el compromiso, pagado.')}</p>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input autoComplete="off" type="text" value={search} onChange={e => setSearch(e.target.value)}
                   placeholder={tr('Buscar gasto...')}
                   className={`w-full pl-9 pr-3 py-2 text-sm bg-black/20 border border-glass-border text-text-primary focus:outline-none focus:border-accent ${isTechTheme ? 'rounded-none' : 'rounded-xl'}`} />
          </div>
          {shownCandidates.length ? (
            <ul className="max-h-[45vh] overflow-y-auto space-y-1.5 -mx-1 px-1">
              {shownCandidates.map((t, i) => {
                const on = pickedId === t.id;
                const d = (t.date as any)?.toDate ? (t.date as any).toDate() : new Date(t.date as any);
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => setPickedId(on ? null : t.id!)}
                            className={`w-full flex items-center gap-2.5 p-2 text-left border transition-colors ${isTechTheme ? 'rounded-none' : 'rounded-xl'} ${on ? 'border-accent bg-accent/15' : 'border-glass-border hover:bg-glass'}`}>
                      <CategoryIcon icon={t.category} label={t.category} className="w-7 h-7 text-base flex items-center justify-center shrink-0" />
                      <span className="flex-1 min-w-0">
                        <span className={`block text-sm font-medium truncate ${on ? 'text-accent' : 'text-text-primary'}`}>{t.description?.trim() || t.category}</span>
                        <span className="block text-[11px] text-text-muted truncate">
                          {d.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' })} · {t.category}
                          {!search.trim() && i === 0 ? ` · ${tr('El más parecido')}` : ''}
                        </span>
                      </span>
                      <span className="text-sm font-semibold text-text-primary shrink-0">{formatCurrency(t.amount, profile?.currency || 'COP')}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-text-muted py-3 text-center">{search ? tr('Ningún gasto coincide con la búsqueda.') : tr('No hay gastos de este mes para escoger.')}</p>
          )}
          {error && <p className="text-xs text-[var(--red)]">{error}</p>}
          <button type="button" onClick={linkExpense} disabled={!pickedId || saving}
                  className={`w-full flex items-center justify-center gap-2 py-3 font-bold transition-all active:scale-[0.98] disabled:opacity-40 ${isTechTheme ? 'rounded-none bg-accent/20 border border-accent text-accent uppercase text-xs tracking-wider' : 'rounded-xl bg-accent text-white hover:bg-accent/90 text-sm'}`}>
            <CheckCircle2 className="w-4 h-4" /> {saving ? tr('Guardando...') : tr('Este es el pago')}
          </button>
          <button type="button" onClick={() => { setPicking(false); setPickedId(null); setSearch(''); }} disabled={saving}
                  className="w-full flex items-center justify-center gap-1.5 text-xs text-text-muted hover:text-text-primary">
            <ArrowLeft className="w-3.5 h-3.5" /> {tr('Volver')}
          </button>
        </div>
        ) : (<>
        <p className="text-sm text-text-secondary mb-4">
          {confirmDelete
            ? (reminder.type !== 'once' ? tr('¿Eliminar "{a}"? Ya no te volveré a avisar en ninguna fecha. No se puede deshacer.', { a: reminder.title }) : tr('¿Eliminar "{a}"? Ya no te volveré a avisar. No se puede deshacer.', { a: reminder.title }))
            : isPayment
              ? (reminder.type !== 'once' ? tr('Lo marco como pagado solo por esta vez; te vuelvo a avisar en el próximo vencimiento.') : tr('Lo marco como pagado solo por esta vez.'))
              : reminder.type !== 'once'
                ? tr('Lo marco como hecho por esta vez; te vuelvo a avisar en la próxima fecha.')
                : tr('¿Ya pasó o está en curso? Márcalo como hecho y deja de aparecer.')}
        </p>

        {error && <p className="text-xs text-[var(--red)] mb-3">{error}</p>}

        {confirmDelete ? (
        <div className="space-y-2">
          <button type="button" onClick={remove} disabled={saving}
                  className={`w-full flex items-center justify-center gap-2 py-3 font-bold transition-all active:scale-[0.98] disabled:opacity-50 bg-red-500 text-white ${isTechTheme ? 'rounded-none uppercase text-xs tracking-wider' : 'rounded-xl text-sm'}`}>
            <Trash2 className="w-4 h-4" /> {saving ? tr('Eliminando...') : tr('Sí, eliminar')}
          </button>
          <button type="button" onClick={() => setConfirmDelete(false)} disabled={saving}
                  className={`w-full py-3 text-sm font-semibold border border-glass-border text-text-primary hover:bg-glass ${isTechTheme ? 'rounded-none uppercase text-xs' : 'rounded-xl'}`}>
            {tr('No, volver')}
          </button>
        </div>
        ) : (
        <div className="space-y-2">
          {!isPayment ? (
            <button type="button" onClick={() => markPaid(false)} disabled={saving}
                    className={`w-full flex items-center justify-center gap-2 py-3 font-bold transition-all active:scale-[0.98] disabled:opacity-50 ${isTechTheme ? 'rounded-none bg-accent/20 border border-accent text-accent uppercase text-xs tracking-wider' : 'rounded-xl bg-accent text-white hover:bg-accent/90 text-sm'}`}>
              <CheckCircle2 className="w-4 h-4" /> {saving ? tr('Guardando...') : tr('Marcar como hecho')}
            </button>
          ) : (<>
          <button type="button" onClick={() => markPaid(true)} disabled={saving}
                  className={`w-full flex items-center justify-center gap-2 py-3 font-bold transition-all active:scale-[0.98] disabled:opacity-50 ${isTechTheme ? 'rounded-none bg-accent/20 border border-accent text-accent uppercase text-xs tracking-wider' : 'rounded-xl bg-accent text-white hover:bg-accent/90 text-sm'}`}>
            <Receipt className="w-4 h-4" /> {tr('Pagado y registrar el gasto')}
          </button>
          <button type="button" onClick={() => markPaid(false)} disabled={saving}
                  className={`w-full py-3 text-sm font-semibold border transition-all active:scale-[0.98] disabled:opacity-50 ${isTechTheme ? 'rounded-none border-accent/40 text-accent uppercase text-xs' : 'rounded-xl border-glass-border text-text-primary hover:bg-glass'}`}>
            {saving ? tr('Guardando...') : tr('Solo marcar como pagado')}
          </button>
          <button type="button" onClick={() => setPicking(true)} disabled={saving}
                  className={`w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold border transition-all active:scale-[0.98] disabled:opacity-50 ${isTechTheme ? 'rounded-none border-accent/40 text-accent uppercase text-xs' : 'rounded-xl border-glass-border text-text-primary hover:bg-glass'}`}>
            <ListChecks className="w-4 h-4" /> {tr('Ya lo registré: elegir el gasto')}
          </button>
          </>)}
          <button type="button" onClick={() => setConfirmDelete(true)} disabled={saving}
                  className="w-full flex items-center justify-center gap-1.5 pt-2 text-xs text-text-muted hover:text-[var(--red)]">
            <Trash2 className="w-3.5 h-3.5" /> {tr('Eliminar recordatorio')}
          </button>
        </div>
        )}
        </>)}
      </div>
    </div>,
    document.body
  );
}
