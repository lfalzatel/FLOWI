'use client';
import { DateInput, MonthInput, TimeInput } from '@/components/ui/DateTimePicker';
import { currentLang, currentLocale, tr } from '@/lib/i18n';
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from '@/components/ThemeProvider';
import { X, Plus, Trash2, ChevronDown, Sparkles } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useCategories } from '@/hooks/useCategories';
import { addReminder, updateReminder, deleteReminder, Reminder, ReminderAlert } from '@/lib/firestore';
import { CategoryIcon } from '@/components/CategoryIcon';
import { CategoryPickerSheet } from '@/components/forms/CategoryPickerSheet';
import { ManageCategoriesModal } from '@/components/forms/ManageCategoriesModal';
import { useData } from '@/components/DataProvider';
import { suggestReminderCategory, suggestReminderMerchant } from '@/lib/reminderSuggest';
import { findCatalogEntry, getMerchantsForCategory } from '@/lib/categories';
import { useMemo } from 'react';
import { parseReminderSpeech, speakText } from '@/lib/voiceParser';
import { DictateButton } from '@/components/forms/DictateButton';
import { CalcAmountInput } from '@/components/forms/CalcAmountInput';
import { ConfirmDialog } from '@/components/layout/ConfirmDialog';
import { askForNotifications } from '@/lib/notifPrompt';
import { triggerPowerAnimation, triggerConfettiWithSynth } from '@/components/dashboard/PowerAnimation';
import { ModalBackdrop } from '@/components/effects/ModalBackdrop';

interface Props {
  onClose: () => void;
  onSuccess: () => void;
  reminder?: Reminder | null;
  prefill?: Partial<Reminder>; // valores iniciales de un recordatorio nuevo (p. ej. desde un gasto)
}

function ToggleSwitch({ checked, onChange, label, theme }: { checked: boolean; onChange: (v: boolean) => void; label: string, theme: string }) {
  return (
    <label className="flex items-center justify-between cursor-pointer py-1 select-none">
      <span className="text-sm text-text-secondary">{label}</span>
      <div
        onClick={() => onChange(!checked)}
        className={`w-11 h-6 rounded-full transition-colors relative border
                    ${checked ? 'bg-accent border-accent' : ((theme === 'light' || theme === 'nova') ? 'bg-gray-200 border-gray-300' : 'bg-white/10 border-transparent')}`}
      >
        <div className={`absolute top-[1px] w-5 h-5 rounded-full bg-white transition-transform shadow-sm
                         ${checked ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} />
      </div>
    </label>
  );
}

export function ReminderFormModal({ onClose, onSuccess, reminder, prefill }: Props) {
  const { user } = useAuth();
  const initial = reminder || prefill;
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [type, setType] = useState<Reminder['type']>(initial?.type || 'once');
  const [time, setTime] = useState(initial?.time || '08:00');
  const [dayOfWeek, setDayOfWeek] = useState(initial?.dayOfWeek ?? 1);
  const [dayOfMonth, setDayOfMonth] = useState<number | ''>(initial?.dayOfMonth ?? 1);
  const [date, setDate] = useState(initial?.date || '');
  const [category, setCategory] = useState(initial?.category || '');
  const [merchant, setMerchant] = useState(initial?.merchant || '');
  const [budgetPercent, setBudgetPercent] = useState(initial?.budgetPercent ?? 80);
  const [alerts, setAlerts] = useState<ReminderAlert[]>(initial?.alerts || []);
  // Cada cuántos meses (mensual) y un mes en que sí toca; valor aproximado del pago (opcional)
  const [everyMonths, setEveryMonths] = useState<number>(initial?.everyMonths && initial.everyMonths > 1 ? initial.everyMonths : 1);
  const thisMonthKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const [startMonth, setStartMonth] = useState<string>(initial?.startMonth || thisMonthKey);
  const [amountText, setAmountText] = useState(initial?.amount ? Number(initial.amount).toLocaleString(currentLocale()) : '');
  // ¿Es un pago o un evento/tarea? undefined = se deduce (valor, categoría o comercio)
  const [paymentChoice, setPaymentChoice] = useState<boolean | undefined>(initial?.isPayment);

  const { allCategories: categoryOptions, merchantOptions, expenseCategories } = useCategories();
  const allCategories = [...categoryOptions, ...merchantOptions.filter(mer => !categoryOptions.some(c => c.label === mer.label))];
  const [sound, setSound] = useState(initial?.sound ?? true);
  const [pushEnabled, setPushEnabled] = useState(initial?.pushEnabled ?? true);
  const [inAppEnabled, setInAppEnabled] = useState(initial?.inAppEnabled ?? true);
  const [active, setActive] = useState(initial?.active ?? true);
  const [loading, setLoading] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  
  const [catSheet, setCatSheet] = useState(false);
  const [manageView, setManageView] = useState<'form' | 'list' | null>(null);
  const [showNote, setShowNote] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);
  const [showAllMerchants, setShowAllMerchants] = useState(false);
  const { transactions } = useData();

  const { theme } = useTheme();
  const isTechTheme = theme === 'cyberpunk' || theme === 'kiloCode';
  const neonClass = theme === 'cyberpunk' 
    ? 'border-[#00FF41] shadow-[0_0_15px_rgba(0,255,65,0.5)]' 
    : theme === 'kiloCode' 
      ? 'border-[#F0DB4F] shadow-[0_0_15px_rgba(240,219,79,0.5)]' 
      : isTechTheme ? 'border-accent/30' : '';

  useEffect(() => {
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = '';
    };
  }, []);

  useEffect(() => {
    if (reminder) {
      setTitle(reminder.title);
      setDescription(reminder.description || '');
      setType(reminder.type);
      setTime(reminder.time);
      if (reminder.dayOfWeek !== undefined) setDayOfWeek(reminder.dayOfWeek);
      if (reminder.dayOfMonth !== undefined) setDayOfMonth(reminder.dayOfMonth);
      if (reminder.date !== undefined) setDate(reminder.date);
      if (reminder.category !== undefined) setCategory(reminder.category);
      if (reminder.budgetPercent !== undefined) setBudgetPercent(reminder.budgetPercent);
      if (reminder.alerts) setAlerts(reminder.alerts);
      setSound(reminder.sound);
      setPushEnabled(reminder.pushEnabled);
      setInAppEnabled(reminder.inAppEnabled);
      setActive(reminder.active);
    }
  }, [reminder]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;

    setLoading(true);
    try {
      const data: Omit<Reminder, 'id'> = {
        userId: user.uid,
        title: title.trim(),
        description: description.trim(),
        type,
        time,
        sound,
        pushEnabled,
        inAppEnabled,
        active,
        alerts,
      };

      if (category.trim()) data.category = category.trim();
      if (paymentChoice !== undefined) data.isPayment = paymentChoice;
      data.merchant = merchant.trim() || null;
      // Creado desde un gasto: ese vencimiento ya está pagado
      if (!reminder && prefill?.paidDates?.length) data.paidDates = prefill.paidDates;

      if ((type === 'once' || type === 'yearly') && date.trim()) data.date = date;
      if (type === 'weekly') data.dayOfWeek = dayOfWeek;
      if (type === 'monthly') {
        data.dayOfMonth = dayOfMonth === '' ? 1 : dayOfMonth;
        data.everyMonths = everyMonths;
        data.startMonth = everyMonths > 1 ? startMonth : null;
      }
      if (type !== 'daily' && type !== 'budget_alert') {
        const amount = Number(amountText.replace(/\D/g, ''));
        data.amount = amount > 0 ? amount : null;
      }
      if (type === 'budget_alert') data.budgetPercent = budgetPercent;

      if (reminder?.id) {
        triggerPowerAnimation(0, 'edicion', tr('RECORDATORIO ACTUALIZADO'), tr('¡ACTUALIZADO!'));
        speakText(tr('Recordatorio actualizado con éxito'), 'es-CO');
        onClose();
        await updateReminder(reminder.id, data);
      } else {
        triggerPowerAnimation(0, 'edicion', tr('RECORDATORIO AGENDADO'), tr('¡AGENDADO!'));
        triggerConfettiWithSynth(3.0);
        speakText(tr('Recordatorio agendado con éxito'), 'es-CO');
        onClose();
        await addReminder(data);
        // Momento natural para pedir los avisos: acaba de crear algo que quiere que le recuerden
        setTimeout(() => askForNotifications({ context: data.title }), 1200);
      }
      onSuccess();
    } catch (error) {
      console.error('Error saving reminder:', error);
    } finally {
      setLoading(false);
    }
  };

  const addAlert = () => {
    setAlerts([...alerts, { id: Math.random().toString(36).substring(7), value: 10, unit: 'minutes' }]);
  };

  const removeAlert = (id: string) => {
    setAlerts(alerts.filter(a => a.id !== id));
  };

  const updateAlert = (id: string, field: keyof ReminderAlert, value: any) => {
    setAlerts(alerts.map(a => a.id === id ? { ...a, [field]: value } : a));
  };

  // Lo dictado llena título, valor, frecuencia, fecha y hora; la persona revisa antes de guardar
  const applySpeech = (text: string) => {
    const r = parseReminderSpeech(text);
    const filled: string[] = [];
    if (r.title) { setTitle(r.title); filled.push(tr('título')); }
    if (r.amount) { setAmountText(r.amount.toLocaleString(currentLocale())); filled.push(tr('valor')); }
    if (r.frequency !== 'once') { setType(r.frequency); filled.push(tr('frecuencia')); }
    if (r.dateSaid) {
      const d = new Date(r.dueDate + 'T12:00');
      if (r.frequency === 'monthly') setDayOfMonth(d.getDate());
      else if (r.frequency === 'weekly') setDayOfWeek(d.getDay());
      else setDate(r.dueDate);
      filled.push(tr('fecha'));
    } else if (r.frequency === 'once' && !date) setDate(r.dueDate);
    if (r.time) { setTime(r.time); filled.push(tr('hora')); }
    return filled.length ? tr('Llené: {a}. Revisa antes de guardar.', { a: filled.join(', ') }) : tr('No entendí los datos. Prueba con el ejemplo o escríbelos.');
  };

  const isPaymentNow = paymentChoice ??(Number(amountText.replace(/\D/g, '')) > 0 || !!category || !!merchant);
  const selectedCategoryData = allCategories.find(c => c.label === category);
  // Sugerencia de categoría según el título (historial propio y reglas del dictado), sin IA
  const suggestion = useMemo(
    () => (title.trim().length >= 3 ? suggestReminderCategory(title, transactions, categoryOptions) : null),
    [title, transactions, categoryOptions],
  );
  // Un comercio en el título ("Google AI pro", "Claude") manda sobre la categoría sugerida
  const merchantSuggestion = useMemo(() => suggestReminderMerchant(title), [title]);
  const suggestionData = suggestion ? allCategories.find(c => c.label === suggestion) : undefined;
  const merchantMeta = merchant ? findCatalogEntry(merchant) : undefined;
  const merchantOptions2 = category ? getMerchantsForCategory(category, currentLang()).map(m => m.label) : [];

  // ── Estilos y piezas del formulario compacto ──
  const lbl = `block text-[11px] uppercase tracking-wider mb-1.5 ${isTechTheme ? 'text-accent/70' : 'text-text-muted'}`;
  const field = `w-full px-3 py-2.5 text-sm focus:outline-none bg-glass border border-glass-border text-text-primary ${theme === 'dark' || isTechTheme ? '[color-scheme:dark]' : '[color-scheme:light]'} ${isTechTheme ? 'rounded-none font-mono text-accent focus:border-accent' : 'rounded-xl focus:border-accent'}`;
  const chip = (on: boolean) => `px-2.5 py-2 text-xs font-semibold border transition-all active:scale-95 ${isTechTheme ? 'rounded-none' : 'rounded-xl'} ${
    on ? 'bg-accent/15 border-accent text-accent' : 'border-glass-border text-text-secondary hover:text-text-primary hover:bg-white/5'}`;
  const TYPES: { id: Reminder['type']; label: string }[] = [
    { id: 'once', label: 'Una vez' }, { id: 'monthly', label: 'Mensual' }, { id: 'yearly', label: 'Anual' },
    { id: 'weekly', label: 'Semanal' }, { id: 'daily', label: 'Diario' }, { id: 'budget_alert', label: 'Presupuesto' },
  ];
  const WEEK_EN: Record<number, string> = { 1: 'M', 2: 'T', 3: 'W', 4: 'T', 5: 'F', 6: 'S', 0: 'S' };
  const WEEK = [[1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V'], [6, 'S'], [0, 'D']] as const;
  const UNITS: { id: ReminderAlert['unit']; label: string }[] = [{ id: 'minutes', label: 'min' }, { id: 'hours', label: 'horas' }, { id: 'days', label: 'días' }];
  const hasAmount = type !== 'daily' && type !== 'budget_alert';
  const timeInput = (
    <TimeInput autoComplete="off" required value={time} onChange={(e) => setTime(e.target.value)} className={field} aria-label={tr('Hora')} />
  );

  return createPortal(
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 ${isTechTheme ? 'font-mono' : ''}`}>
      <ModalBackdrop onClick={onClose} />

      <div className={`relative w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden z-10 glass-dropdown animate-fade-in-up ${isTechTheme ? 'border border-accent/50 rounded-none' : 'rounded-3xl'}`}>
        <div className={`shrink-0 flex items-center justify-between px-5 pt-5 pb-3 ${isTechTheme ? 'border-b border-accent/20' : ''}`}>
          <h2 className={isTechTheme ? 'font-bold text-xl text-accent tracking-wide uppercase' : 'font-syne font-bold text-xl text-text-primary'}>
            {reminder ? tr('Editar recordatorio') : tr('Nuevo recordatorio')}
          </h2>
          <button type="button" onClick={onClose} aria-label={tr('Cerrar')} className={isTechTheme ? 'text-accent' : 'text-text-secondary hover:text-text-primary'}><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-3 pb-5 space-y-4">
            {/* Dictar el recordatorio completo */}
            {!reminder && (
              <div data-tour="rem-voice"><DictateButton isTech={isTechTheme} onText={applySpeech} label={tr('Dictar el recordatorio')}
                             example={tr('"Pagar el internet 90 mil el 15 de cada mes"')} /></div>
            )}
            {/* Título + sugerencia de categoría */}
            <div>
              <label className={lbl} htmlFor="rem-title">{tr('Título')}</label>
              <input autoComplete="off" id="rem-title" type="text" required placeholder={tr('Ej: Pagar arriendo, cambio de aceite')} value={title}
                     onChange={(e) => setTitle(e.target.value)} className={field} />
              {merchantSuggestion && !merchant && type !== 'budget_alert' ? (
                <button type="button" onClick={() => { setCategory(merchantSuggestion.category); setMerchant(merchantSuggestion.merchant); }}
                        className={`mt-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] border border-dashed border-accent/50 text-accent ${isTechTheme ? 'rounded-none' : 'rounded-lg'}`}>
                  <Sparkles className="w-3.5 h-3.5" /> ¿Es
                  {findCatalogEntry(merchantSuggestion.merchant) && <CategoryIcon icon={findCatalogEntry(merchantSuggestion.merchant)!.icon} label={merchantSuggestion.merchant} className="w-4 h-4 text-sm flex items-center justify-center" />}
                  <b>{merchantSuggestion.merchant}</b> ({merchantSuggestion.category})? Usar
                </button>
              ) : suggestion && !category && type !== 'budget_alert' && (
                <button type="button" onClick={() => setCategory(suggestion)}
                        className={`mt-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] border border-dashed border-accent/50 text-accent ${isTechTheme ? 'rounded-none' : 'rounded-lg'}`}>
                  <Sparkles className="w-3.5 h-3.5" /> ¿Categoría
                  {suggestionData && <CategoryIcon icon={suggestionData.icon} label={suggestionData.label} className="w-4 h-4 text-sm flex items-center justify-center" />}
                  <b>{suggestion}</b>? Usar
                </button>
              )}
            </div>

            {/* ¿Es un pago? (si no, es un evento o tarea: reunión, cita, llevar algo) */}
            {type !== 'budget_alert' && type !== 'daily' && (
              <button type="button" onClick={() => setPaymentChoice(!isPaymentNow)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 border text-left ${isTechTheme ? 'rounded-none border-accent/30' : 'rounded-xl border-glass-border'}`}>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-text-primary">{tr('¿Es un pago?')}</span>
                  <span className="block text-[11px] text-text-muted">
                    {isPaymentNow ? tr('Cuenta en tus compromisos y te pregunto "Ya lo pagué"') : tr('Evento o tarea: te aviso y lo marcas como "Listo"')}
                  </span>
                </span>
                <span className={`w-11 h-6 shrink-0 rounded-full relative transition-colors ${isPaymentNow ? 'bg-accent' : 'bg-gray-600'}`}>
                  <span className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${isPaymentNow ? 'translate-x-5' : ''}`} />
                </span>
              </button>
            )}

            {/* Categoría | Valor */}
            {type !== 'budget_alert' && isPaymentNow && (
              <div className={`grid gap-2 ${hasAmount ? 'grid-cols-[1.3fr_1fr]' : 'grid-cols-1'}`}>
                <div className="min-w-0">
                  <span className={lbl}>{tr('Categoría')}</span>
                  <button type="button" onClick={() => setCatSheet(true)} className={`${field} flex items-center gap-2 text-left`}>
                    {merchant
                      ? <><CategoryIcon icon={merchantMeta?.icon || merchant} label={merchant} className="w-4 h-4 text-sm flex items-center justify-center shrink-0" /><span className="truncate">{merchant}</span></>
                      : selectedCategoryData
                        ? <><CategoryIcon icon={selectedCategoryData.icon} label={selectedCategoryData.label} className="w-4 h-4 text-sm flex items-center justify-center shrink-0" /><span className="truncate">{selectedCategoryData.label}</span></>
                        : <span className="text-text-muted truncate">{category || tr('Elegir')}</span>}
                    <ChevronDown className="w-4 h-4 ml-auto text-text-muted shrink-0" />
                  </button>
                </div>
                {hasAmount && (
                  <div className="min-w-0">
                    <label className={lbl} htmlFor="rem-amount">{tr('Valor')}</label>
                    <CalcAmountInput id="rem-amount" replace placeholder={tr('Opcional')} value={amountText} isTech={isTechTheme} label={tr('Valor')} decimals={false}
                           onType={(raw) => { const d = raw.replace(/\D/g, ''); setAmountText(d ? Number(d).toLocaleString(currentLocale()) : ''); }}
                           onValue={(n) => setAmountText(n ? Math.round(n).toLocaleString(currentLocale()) : '')}
                           toNum={(v) => Number(v.replace(/\D/g, ''))}
                           className={field} />
                  </div>
                )}
              </div>
            )}

            {type !== 'budget_alert' && isPaymentNow && category && merchantOptions2.length > 0 && (
              <div>
                <span className={lbl}>{tr('¿Cuál?')} <span className="normal-case opacity-70">{tr('(opcional)')}</span></span>
                <div className="flex flex-wrap gap-1.5">
                  {merchantOptions2.slice(0, showAllMerchants ? 60 : 8).map(mLabel => {
                    const meta = findCatalogEntry(mLabel);
                    return (
                      <button key={mLabel} type="button" onClick={() => setMerchant(merchant === mLabel ? '' : mLabel)} className={`${chip(merchant === mLabel)} inline-flex items-center gap-1.5`}>
                        {meta && <CategoryIcon icon={meta.icon} label={mLabel} className="w-4 h-4 text-sm flex items-center justify-center" />}
                        {mLabel}
                      </button>
                    );
                  })}
                  {merchantOptions2.length > 8 && (
                    <button type="button" onClick={() => setShowAllMerchants(v => !v)} className={chip(false)}>{showAllMerchants ? tr('Menos') : tr('+{n} más', { n: merchantOptions2.length - 8 })}</button>
                  )}
                </div>
                {merchant && <p className="text-[11px] text-text-muted mt-1">Busco el último pago de {merchant}, no el de toda la categoría.</p>}
              </div>
            )}

            {/* Frecuencia */}
            <div>
              <span className={lbl}>{tr('Frecuencia')}</span>
              <div className="grid grid-cols-3 gap-1.5">
                {TYPES.map(t => <button key={t.id} type="button" onClick={() => setType(t.id)} className={chip(type === t.id)}>{tr(t.label)}</button>)}
              </div>
            </div>

            {/* Cuándo: cambia según la frecuencia */}
            {(type === 'once' || type === 'yearly') && (
              <div className="grid grid-cols-[1.4fr_1fr] gap-2">
                <div>
                  <label className={lbl} htmlFor="rem-date">{type === 'yearly' ? tr('Fecha (cada año)') : tr('Fecha')}</label>
                  <DateInput autoComplete="off" id="rem-date" required value={date} onChange={(e) => setDate(e.target.value)} className={field} />
                </div>
                <div><span className={lbl}>{tr('Hora')}</span>{timeInput}</div>
              </div>
            )}
            {type === 'daily' && <div className="w-1/2"><span className={lbl}>{tr('Hora')}</span>{timeInput}</div>}
            {type === 'weekly' && (
              <div className="space-y-2">
                <span className={lbl}>{tr('Día de la semana')}</span>
                <div className="grid grid-cols-7 gap-1">
                  {WEEK.map(([d, l]) => <button key={d} type="button" onClick={() => setDayOfWeek(d)} className={`${chip(dayOfWeek === d)} px-0`}>{currentLang() === 'en' ? WEEK_EN[d] : l}</button>)}
                </div>
                <div className="w-1/2"><span className={lbl}>{tr('Hora')}</span>{timeInput}</div>
              </div>
            )}
            {type === 'monthly' && (
              <div className="space-y-3">
                <div className="grid grid-cols-[0.8fr_1fr] gap-2">
                  <div>
                    <label className={lbl} htmlFor="rem-day">{tr('Día del mes')}</label>
                    <CalcAmountInput id="rem-day" prefix="" decimals={false} replace required value={String(dayOfMonth)} isTech={isTechTheme} label={tr('Día del mes')}
                           onType={(v) => { if (v === '') setDayOfMonth(''); else { const n = parseInt(v, 10); if (!isNaN(n)) setDayOfMonth(Math.max(1, Math.min(31, n))); } }}
                           onValue={(n) => setDayOfMonth(n ? Math.max(1, Math.min(31, Math.round(n))) : '')}
                           toNum={(v) => parseInt(v, 10) || 0}
                           className={field} />
                  </div>
                  <div><span className={lbl}>{tr('Hora')}</span>{timeInput}</div>
                </div>
                <div>
                  <span className={lbl}>{tr('Repetir cada')}</span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 6].map(n => <button key={n} type="button" onClick={() => setEveryMonths(n)} className={`${chip(everyMonths === n)} px-0`}>{n === 1 ? 'Mes' : `${n} m`}</button>)}
                  </div>
                </div>
                {everyMonths > 1 && (
                  <div>
                    <label className={lbl} htmlFor="rem-start">{tr('¿En qué mes toca la próxima vez?')}</label>
                    <MonthInput autoComplete="off" id="rem-start" value={startMonth} onChange={(e) => setStartMonth(e.target.value || thisMonthKey)} className={field} />
                    <p className="text-[11px] text-text-muted mt-1">Desde ahí se repite cada {everyMonths} meses, el día {dayOfMonth || 1}.</p>
                  </div>
                )}
              </div>
            )}
            {type === 'budget_alert' && (
              <div>
                <span className={lbl}>Avisar al consumir el {budgetPercent}% del presupuesto</span>
                <input type="range" min={50} max={100} value={budgetPercent} onChange={(e) => setBudgetPercent(Number(e.target.value))}
                       className="w-full accent-accent bg-white/10 h-1.5 rounded-lg appearance-none cursor-pointer" />
              </div>
            )}

            {/* Cómo avisar */}
            <div>
              <span className={lbl}>{tr('Cómo avisarte')}</span>
              <div className="grid grid-cols-4 gap-1.5">
                <button type="button" onClick={() => setPushEnabled(!pushEnabled)} className={`${chip(pushEnabled)} px-0`}>{tr('Push')}</button>
                <button type="button" onClick={() => setInAppEnabled(!inAppEnabled)} className={`${chip(inAppEnabled)} px-0`}>{tr('En la app')}</button>
                <button type="button" onClick={() => setSound(!sound)} className={`${chip(sound)} px-0`}>{tr('Sonido')}</button>
                <button type="button" onClick={() => setActive(!active)} className={`${chip(active)} px-0`}>{active ? tr('Activo') : tr('Pausado')}</button>
              </div>
            </div>

            {/* Opcionales plegados */}
            {(showNote || description) ? (
              <div>
                <label className={lbl} htmlFor="rem-note">{tr('Nota')}</label>
                <textarea id="rem-note" rows={2} placeholder={tr('Ej: referencia de pago, cuenta, observaciones')} value={description}
                          onChange={(e) => setDescription(e.target.value)} className={`${field} resize-none`} />
              </div>
            ) : null}

            {type !== 'budget_alert' && (showAlerts || alerts.length > 0) && (
              <div className="space-y-2">
                <span className={lbl}>{tr('Avisarme antes')}</span>
                {alerts.map(alert => (
                  <div key={alert.id} className="flex items-center gap-1.5">
                    <div className="!w-16 shrink-0">
                      <CalcAmountInput prefix="" decimals={false} replace value={String(alert.value || '')} isTech={isTechTheme} label={tr('Avisarme antes')}
                                       onType={(v) => updateAlert(alert.id, 'value', Number(v.replace(/\D/g, '')))}
                                       onValue={(n) => updateAlert(alert.id, 'value', Math.max(1, Math.round(n)))}
                                       toNum={(v) => Number(v) || 0}
                                       className={`${field} text-center px-1`} />
                    </div>
                    {UNITS.map(u => (
                      <button key={u.id} type="button" onClick={() => updateAlert(alert.id, 'unit', u.id)} className={`${chip(alert.unit === u.id)} flex-1 px-0`}>{tr(u.label)}</button>
                    ))}
                    <button type="button" onClick={() => removeAlert(alert.id)} aria-label={tr('Quitar aviso')} className="p-2 text-red-400 hover:bg-red-400/10 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
                <button type="button" onClick={addAlert} className="text-xs text-accent font-semibold inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> {tr('Otro aviso')}</button>
              </div>
            )}

            <div className="flex flex-wrap gap-4">
              {!showNote && !description && (
                <button type="button" onClick={() => setShowNote(true)} className="text-xs text-accent font-semibold inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> {tr('Nota')}</button>
              )}
              {type !== 'budget_alert' && !showAlerts && alerts.length === 0 && (
                <button type="button" onClick={() => { setShowAlerts(true); addAlert(); }} className="text-xs text-accent font-semibold inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> {tr('Avisarme antes')}</button>
              )}
            </div>

            {reminder?.id && (
              <button type="button" onClick={() => setShowConfirmDelete(true)} disabled={loading}
                      className={`w-full flex items-center justify-center gap-2 py-2.5 text-xs font-semibold text-[var(--red)] border border-red-500/30 hover:bg-red-500/10 ${isTechTheme ? 'rounded-none uppercase' : 'rounded-xl'}`}>
                <Trash2 className="w-4 h-4" /> {tr('Eliminar recordatorio')}
              </button>
            )}
          </div>

          <div className={`shrink-0 px-5 pt-3 pb-4 border-t ${isTechTheme ? 'bg-deep border-accent/20' : 'bg-card border-glass-border'}`}>
            <button type="submit" disabled={loading}
                    className={`w-full py-3.5 font-bold transition-all active:scale-[0.98] disabled:opacity-50 ${isTechTheme ? 'rounded-none bg-accent/20 border border-accent text-accent uppercase tracking-widest' : `rounded-xl bg-gradient-to-br from-accent to-accent-dim ${(theme === 'light' || theme === 'nova') ? 'text-white' : 'text-black'}`}`}>
              {loading ? tr('Guardando...') : reminder ? tr('Guardar cambios') : tr('Crear recordatorio')}
            </button>
          </div>
        </form>
      </div>

      {catSheet && (
        <CategoryPickerSheet
          type="gasto"
          categories={expenseCategories}
          selected={category}
          recent={suggestion ? [suggestion] : []}
          onSelect={(label, merchantLabel) => { setCategory(label); setMerchant(merchantLabel || ''); setCatSheet(false); }}
          onClose={() => setCatSheet(false)}
          onCreate={() => { setCatSheet(false); setManageView('form'); }}
          onManage={() => { setCatSheet(false); setManageView('list'); }}
        />
      )}
      {manageView && (
        <ManageCategoriesModal onClose={() => setManageView(null)} onCreated={(newLabel) => setCategory(newLabel)} initialView={manageView} />
      )}

      <ConfirmDialog
        isOpen={showConfirmDelete}
        onCancel={() => setShowConfirmDelete(false)}
        onConfirm={async () => {
          if (!reminder?.id) return;
          setLoading(true);
          try {
            triggerPowerAnimation(0, 'eliminacion', tr('RECORDATORIO ELIMINADO'), tr('¡REMOVIDO!'));
            speakText(tr('Recordatorio eliminado con éxito'), 'es-CO');
            await deleteReminder(reminder.id);
            setShowConfirmDelete(false);
            onSuccess();
            onClose();
          } catch (e) {
            console.error('Error deleting reminder:', e);
          } finally {
            setLoading(false);
            setShowConfirmDelete(false);
          }
        }}
        title={tr('Eliminar Recordatorio')}
        message="¿Estás seguro de que deseas eliminar este recordatorio? Esta acción no se puede deshacer."
        confirmText="Eliminar"
      />
    </div>,
    document.body
  );
}
