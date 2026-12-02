'use client';
import { triggerPowerAnimation } from '@/components/dashboard/PowerAnimation';
import { tr, lazyT } from '@/lib/i18n';
import { usePlanGate } from '@/lib/plans';
import { useInvestments } from '@/hooks/useInvestments';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Trash2, Camera, ChevronDown } from 'lucide-react';
import { getAiKey, readCdtWithAi } from '@/lib/aiAssist';
import { DictateButton } from '@/components/forms/DictateButton';
import { ReadingOverlay } from '@/components/forms/ReadingTips';
import { parseInvestmentSpeech } from '@/lib/formDictation';
import { BankField, BankPickerSheet } from '@/components/accounts/BankPickerSheet';
import { useTheme } from '@/components/ThemeProvider';
import { useAuth } from '@/hooks/useAuth';
import { useAccounts } from '@/hooks/useAccounts';
import { AccountPicker } from '@/components/accounts/AccountPicker';
import { Investment, addExpense, addInvestment, updateInvestment } from '@/lib/firestore';
import { formatAmountInput, parseAmountInput } from '@/components/goals/GoalFormModal';
import { formatCurrency } from '@/lib/format';
import { CalcAmountInput } from '@/components/forms/CalcAmountInput';
import { DEFAULT_WITHHOLDING, addMonthsKey, days360, dayKey, estimateInterest, investmentStatus, parseDay } from '@/lib/investments';
import { methodsOf } from '@/lib/accounts';

const BANKS = ['Bancolombia', 'BBVA', 'Davivienda', 'Banco de Bogotá', 'Nu', 'Lulo Bank', 'Banco Popular', 'Itaú'];
const TERMS: { label: string; months?: number; days?: number }[] = lazyT(() => [
  { label: tr('90 días'), days: 90 }, { label: tr('3 meses'), months: 3 }, { label: tr('6 meses'), months: 6 }, { label: tr('12 meses'), months: 12 },
]);

// Tasas con coma o punto ("9,9" o "9.9")
const parseRate = (s: string) => Number(String(s).replace(',', '.')) || 0;
const rateText = (n?: number | null) => (n ? String(n).replace('.', ',') : '');

interface Props {
  investment?: Investment | null; // editar
  renewFrom?: Investment | null;  // renovar al vencer
  currency?: string;
  onClose: () => void;
  onDelete?: (inv: Investment) => void;
}

// Plan gratis: hasta 2 inversiones activas (renovar un CDT no cuenta como una nueva)
export function InvestmentFormModal(props: Props) {
  const { investments, loading } = useInvestments();
  const ok = usePlanGate('investments', investments.filter(i => i.status === 'activo').length, loading, !!(props.investment || props.renewFrom), props.onClose);
  return ok ? <InvestmentFormModalInner {...props} /> : null;
}

function InvestmentFormModalInner({ investment, renewFrom, currency = 'COP', onClose, onDelete }: Props) {
  const { theme } = useTheme();
  const isTechTheme = theme === 'cyberpunk' || theme === 'kiloCode';
  const { user } = useAuth();
  const base = investment || renewFrom || null;
  const renewing = !!renewFrom;
  const prev = renewFrom ? investmentStatus(renewFrom) : null;
  const prevTermMonths = renewFrom ? Math.round(days360(parseDay(renewFrom.startDate), parseDay(renewFrom.maturityDate)) / 30) : 0;

  const [bank, setBank] = useState(base?.bank || '');
  const [bankSheet, setBankSheet] = useState(false);
  // Lo que casi nunca se toca va plegado; se abre solo si ya tiene datos
  const [showMore, setShowMore] = useState(!!(base?.bankInterest || base?.nominalRate || base?.note || (base && base.withholdingPct !== DEFAULT_WITHHOLDING)));
  // Al renovar, por defecto los intereses se suman al capital (así lo hacen los bancos)
  const [interestMode, setInterestMode] = useState<'suma' | 'pagado'>('suma');
  const initialAmount = renewing && prev ? renewFrom!.amount + prev.netInterest : base?.amount || 0;
  const [amount, setAmount] = useState(initialAmount ? formatAmountInput(initialAmount) : '');
  const [rate, setRate] = useState(rateText(base?.rateEA));
  const [nominal, setNominal] = useState(renewing ? '' : rateText(base?.nominalRate));
  const startInit = renewing ? renewFrom!.maturityDate : base?.startDate || dayKey(new Date());
  const [start, setStart] = useState(startInit);
  const [maturity, setMaturity] = useState(
    renewing ? addMonthsKey(startInit, prevTermMonths || 3) : base?.maturityDate || '',
  );
  const [bankInterest, setBankInterest] = useState(!renewing && base?.bankInterest ? formatAmountInput(base.bankInterest) : '');
  const [withholding, setWithholding] = useState(rateText(base?.withholdingPct ?? DEFAULT_WITHHOLDING));
  const [autoRenew, setAutoRenew] = useState(base?.autoRenew ?? false);
  const [note, setNote] = useState(renewing ? '' : base?.note || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // ¿De qué cuenta sale la plata? (undefined = aún no elige; null = ya estaba ahorrada, no descontar)
  const { accounts } = useAccounts();
  const hasAccounts = accounts.some(a => !a.archived);
  // Al editar se puede corregir de dónde salió la plata al abrir el CDT
  const opening = !renewFrom ? investment?.fundings?.find(f => f.kind === 'apertura') : undefined;
  const [moneyAccount, setMoneyAccount] = useState<string | null | undefined>(opening ? (opening.accountId ?? null) : undefined);

  // Llenar desde capturas de la app del banco (IA gratuita, la misma de los recibos)
  const shotsRef = useRef<HTMLInputElement>(null);
  const [aiState, setAiState] = useState<'idle' | 'loading' | 'done' | 'no-key' | 'error' | 'loan'>('idle');
  const lastShots = useRef<File[]>([]);
  const readId = useRef(0); // al cancelar la lectura, la respuesta que llegue después se ignora
  const [aiMsg, setAiMsg] = useState('');
  // Dictado: "CDT de 5 millones en Bancolombia al 11 % a 6 meses"
  const applySpeech = (text: string) => {
    const list = (xs: unknown[]) => { const f = xs.filter((x): x is string => typeof x === 'string' && !!x); return f.length ? tr('Llené: {a}. Revisa antes de guardar.', { a: f.join(', ') }) : tr('No entendí los datos. Prueba con el ejemplo o escríbelos.'); };
    const d = parseInvestmentSpeech(text);
    if (d.bank) setBank(d.bank);
    if (d.amount) setAmount(formatAmountInput(d.amount));
    if (d.rateEA) setRate(rateText(d.rateEA));
    if (d.startDate) setStart(d.startDate);
    if (d.maturityDate) setMaturity(d.maturityDate);
    return list([d.bank && tr('banco ({a})', { a: d.bank }), d.amount && tr('monto'), d.rateEA && tr('tasa'), d.startDate && tr('apertura'), d.maturityDate && tr('vencimiento')]);
  };

  async function readShots(files: File[]) {
    if (!files.length) return;
    setAiState('loading');
    setAiMsg('');
    lastShots.current = files;
    const id = ++readId.current;
    const r = await readCdtWithAi(files);
    if (id !== readId.current) return;
    if (r.ok && r.data.isLoan) {
      setAiState('loan');
      setAiMsg(tr('Estas capturas son de un crédito (dicen desembolso, cuota o seguro de vida deudor), no de un CDT. Un crédito es una deuda: ahí sí se registran el seguro y los intereses que cobra el banco.'));
      return;
    }
    if (!r.ok) {
      setAiState(r.reason === 'no-key' ? 'no-key' : 'error');
      setAiMsg(r.reason === 'unreadable' ? tr('No pude leer los datos del CDT. Prueba con capturas donde se vea el monto, la tasa y las fechas.')
        : r.reason === 'no-model' ? tr('Ahora no hay un modelo gratuito que lea imágenes. Inténtalo más tarde.')
        : tr('La IA no respondió a tiempo. Revisa tu conexión e inténtalo de nuevo.'));
      return;
    }
    const d = r.data;
    if (d.bank) setBank(d.bank);
    if (d.amount) setAmount(formatAmountInput(d.amount));
    if (d.rateEA) setRate(rateText(d.rateEA));
    if (d.nominalRate) setNominal(rateText(d.nominalRate));
    if (d.startDate) setStart(d.startDate);
    if (d.maturityDate) setMaturity(d.maturityDate);
    if (d.bankInterest) setBankInterest(formatAmountInput(d.bankInterest));
    if (d.bankInterest || d.nominalRate) setShowMore(true);
    if (d.autoRenew) setAutoRenew(true);
    const missing = [!d.amount && tr('monto'), !d.rateEA && tr('tasa E.A.'), !d.startDate && tr('fecha de apertura'), !d.maturityDate && tr('vencimiento')].filter(Boolean);
    // Si la captura dice el plazo en días, se revisa que las fechas leídas coincidan
    // (los bancos cuentan meses de 30 días; se acepta también el conteo real)
    let warn = '';
    if (d.termDays && d.startDate && d.maturityDate) {
      const a = parseDay(d.startDate), b = parseDay(d.maturityDate);
      const real = Math.round((b.getTime() - a.getTime()) / 86400000);
      const banco = days360(a, b);
      if (Math.abs(real - d.termDays) > 2 && Math.abs(banco - d.termDays) > 2) {
        warn = tr(' Ojo: el banco dice {a} días de plazo, pero las fechas que leí dan {b}. Revisa la fecha de vencimiento.', { a: d.termDays, b: banco });
      }
    }
    setAiState(warn ? 'error' : 'done');
    setAiMsg((missing.length ? tr('Listo. No encontré: {a}. Complétalo y revisa todo antes de guardar.', { a: missing.join(', ') }) : tr('Listo. Revisa que todo esté bien antes de guardar.')) + warn);
  }

  const fmt = (n: number) => formatCurrency(n, currency);
  const amountN = parseAmountInput(amount);
  const rateN = parseRate(rate);
  const days = start && maturity ? days360(parseDay(start), parseDay(maturity)) : 0;
  const preview = estimateInterest(amountN, rateN, days);
  // Al renovar: lo que se agrega (o se retira) frente a lo que ya estaba en el CDT
  const renewBase = renewFrom && prev ? renewFrom.amount + (interestMode === 'suma' ? prev.netInterest : 0) : 0;
  const extra = renewing ? amountN - renewBase : 0;
  const needsAccount = hasAccounts && (
    (!renewing && (!investment || !!opening)) || (renewing && (Math.abs(extra) >= 1 || (interestMode === 'pagado' && (prev?.netInterest || 0) > 0)))
  );
  const canSave = bank.trim().length > 0 && amountN > 0 && rateN > 0 && days > 0 && !loading && (!needsAccount || moneyAccount !== undefined);
  const movedAt = () => {
    const today = dayKey(new Date());
    const d = renewing ? renewFrom!.maturityDate : start;
    return d === today ? new Date().toISOString() : new Date(`${d}T12:00:00`).toISOString();
  };

  const setAmountFromMode = (mode: 'suma' | 'pagado') => {
    setInterestMode(mode);
    if (renewFrom && prev) setAmount(formatAmountInput(mode === 'suma' ? renewFrom.amount + prev.netInterest : renewFrom.amount));
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !canSave) return;
    setLoading(true);
    setError('');
    const data = {
      bank: bank.trim(), amount: amountN, rateEA: rateN,
      nominalRate: parseRate(nominal) || null,
      startDate: start, maturityDate: maturity,
      bankInterest: parseAmountInput(bankInterest) || null,
      withholdingPct: parseRate(withholding),
      autoRenew, note: note.trim(),
    };
    try {
      if (renewFrom?.id && prev) {
        const acc = moneyAccount ?? null;
        const at = movedAt();
        await updateInvestment(renewFrom.id, {
          ...data, status: 'activo', closedAt: null,
          fundings: [...(renewFrom.fundings || []), ...(extra >= 1 ? [{ at, amount: extra, accountId: acc, kind: 'renovacion' as const }] : [])],
          payouts: [...(renewFrom.payouts || []), ...(extra <= -1 ? [{ at, amount: -extra, accountId: acc, kind: 'pago' as const }] : [])],
          history: [...(renewFrom.history || []), {
            startDate: renewFrom.startDate, maturityDate: renewFrom.maturityDate, amount: renewFrom.amount,
            rateEA: renewFrom.rateEA, interest: prev.interest, outcome: 'renovado',
          }],
        });
        if (interestMode === 'pagado' && prev.netInterest > 0) {
          await addExpense({
            userId: user.uid, type: 'ingreso', amount: prev.netInterest, category: 'Rendimientos / intereses',
            description: `Intereses CDT ${renewFrom.bank}`, date: parseDay(renewFrom.maturityDate), isFixed: false,
            ...(acc ? { accountId: acc } : {}),
          });
        }
      } else if (investment?.id) {
        const fixFrom = opening && (moneyAccount ?? null) !== (opening.accountId ?? null);
        await updateInvestment(investment.id, {
          ...data,
          ...(fixFrom ? { fundings: (investment.fundings || []).map(f => (f === opening ? { ...f, accountId: moneyAccount ?? null } : f)) } : {}),
        });
      } else {
        await addInvestment({
          userId: user.uid, kind: 'cdt', status: 'activo', closedAt: null, history: [], ...data,
          fundings: [{ at: movedAt(), amount: amountN, accountId: moneyAccount ?? null, kind: 'apertura' }],
          payouts: [],
        });
      }
      // Animación como en gastos e ingresos
      if (renewFrom) triggerPowerAnimation(amountN, 'edicion', tr('CDT RENOVADO'), tr('¡RENOVADO!'));
      else if (investment?.id) triggerPowerAnimation(amountN, 'edicion', tr('CDT ACTUALIZADO'), tr('¡ACTUALIZADO!'));
      else triggerPowerAnimation(amountN, 'edicion', tr('CDT CREADO'), tr('¡INVERTIDO!'));
      onClose();
    } catch (err: any) {
      console.error('Error saving investment:', err);
      setError(err?.code === 'permission-denied'
        ? tr('La base de datos todavía no permite guardar inversiones. Hay que publicar las reglas de "fl_investments".')
        : tr('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'));
      setLoading(false);
    }
  }

  if (typeof document === 'undefined') return null;

  const labelClass = `${isTechTheme ? 'text-accent/70' : 'text-text-muted'} text-xs font-medium mb-1.5 block`;
  const inputClass = `w-full bg-glass border px-4 py-3 text-text-primary placeholder-text-muted focus:outline-none ${isTechTheme ? 'border-accent/30 rounded-none focus:border-accent font-mono' : 'border-glass-border rounded-xl focus:border-accent'}`;
  const chipClass = (active: boolean) => `px-3 py-2 text-xs font-semibold border transition-all active:scale-95 ${isTechTheme ? 'rounded-none' : 'rounded-xl'} ${
    active ? 'bg-accent/15 border-accent text-accent' : 'border-glass-border text-text-secondary hover:text-text-primary hover:bg-glass'
  }`;
  const hint = 'text-[11px] text-text-muted mt-1.5 leading-snug';

  return createPortal(
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 ${isTechTheme ? 'font-mono' : ''}`}>
      <div className={`absolute inset-0 ${(theme === 'light' || theme === 'nova') ? 'bg-black/10' : 'bg-black/40'}`} onClick={onClose} aria-hidden="true" />
      <div className={`w-full max-w-md relative z-10 animate-fade-in-up max-h-[88dvh] flex flex-col overflow-hidden glass-dropdown ${isTechTheme ? 'rounded-none border border-accent/50' : 'rounded-3xl'}`}
           onClick={(e) => e.stopPropagation()}>
        <div className={`shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 pt-5 pb-3 ${isTechTheme ? 'border-b border-accent/20' : ''}`}>
          <h2 className={`${isTechTheme ? 'font-bold text-xl text-accent tracking-wide uppercase' : 'font-syne font-bold text-xl text-text-primary'}`}>
            {renewing ? tr('Renovar CDT') : investment ? tr('Editar CDT') : tr('Nuevo CDT')}
          </h2>
          <button type="button" onClick={onClose} aria-label={tr('Cerrar')} className={`p-1 -mr-1 ${isTechTheme ? 'text-accent' : 'text-text-secondary hover:text-text-primary'}`}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 pt-3 pb-5 space-y-5">
            {renewing && prev && (
              <div>
                <span className={labelClass}>Los intereses de este periodo ({fmt(prev.netInterest)} después de retención)</span>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setAmountFromMode('suma')} className={chipClass(interestMode === 'suma')}>{tr('Se suman al CDT')}</button>
                  <button type="button" onClick={() => setAmountFromMode('pagado')} className={chipClass(interestMode === 'pagado')}>{tr('Me los pagaron')}</button>
                </div>
                <p className={hint}>{interestMode === 'suma'
                  ? tr('El nuevo capital incluye los intereses. Si el banco te da otra cifra exacta, cámbiala abajo.')
                  : tr('Los registro como un ingreso en "Rendimientos / intereses" con fecha del vencimiento.')}</p>
              </div>
            )}

            {!renewing && !investment && (
              <DictateButton isTech={isTechTheme} onText={applySpeech} label={tr('Dictar el CDT')}
                             example={tr('"CDT de 5 millones en Bancolombia al 11 % a 6 meses"')} />
            )}

            {!renewing && !investment && (
              <div data-tour="inv-shots">
                <input ref={shotsRef} type="file" accept="image/*" multiple className="hidden"
                       onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; readShots(fs); }} />
                {aiState === 'loading' && (
                  <ReadingOverlay isTech={isTechTheme} title={tr('Leyendo el CDT')} label="Leyendo las capturas del banco…"
                                  onCancel={() => { readId.current++; setAiState('idle'); }} />
                )}
                {(
                <button type="button"
                        onClick={() => (getAiKey() ? shotsRef.current?.click() : setAiState('no-key'))}
                        className={`w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold border transition-all active:scale-[0.98] disabled:opacity-60 ${isTechTheme ? 'rounded-none border-accent/40 text-accent uppercase text-xs' : 'rounded-xl border-accent/40 text-accent bg-accent/5 hover:bg-accent/10'}`}>
                  <Camera className="w-4 h-4" />
                  {tr('Llenar desde capturas del banco')}
                </button>
                )}
                {aiState === 'loan' && (
                  <div className={`mt-2 p-3 border border-amber-400/40 bg-amber-400/10 space-y-2 ${isTechTheme ? 'rounded-none' : 'rounded-xl'}`}>
                    <p className="text-xs text-amber-300 leading-snug normal-case">{aiMsg}</p>
                    <button type="button"
                            onClick={() => { const files = lastShots.current; onClose(); setTimeout(() => window.dispatchEvent(new CustomEvent('flowi-open-debt', { detail: { files } })), 80); }}
                            className={`w-full py-2.5 text-sm font-bold bg-amber-400 text-amber-950 ${isTechTheme ? 'rounded-none uppercase text-xs' : 'rounded-lg'}`}>
                      Registrarlo como deuda (crédito)
                    </button>
                  </div>
                )}
                {aiState !== 'loading' && aiState !== 'loan' && (
                <p className={hint}>
                  {aiState === 'no-key'
                    ? <>{tr('Para leer capturas necesitas la IA gratuita.')} <a href="/configuracion" className="text-accent font-semibold underline">{tr('Conéctala en Configuración')}</a>.</>
                    : aiMsg
                      ? <span className={aiState === 'error' ? 'text-red-400' : 'text-text-secondary'}>{aiMsg}</span>
                      : tr('Puedes elegir varias (resumen y detalle). Si quieres, recorta los números de CDT y de cuenta: no se necesitan.')}
                </p>
                )}
              </div>
            )}

            <div data-tour="inv-bank">
              <span className={labelClass}>{tr('Banco')}</span>
              <BankField value={bank} onClick={() => setBankSheet(true)} />
              {bankSheet && (
                <BankPickerSheet selected={bank ? [bank] : []} onlyBanks allowCustom extra={BANKS}
                                 favorites={accounts.filter(a => !a.archived).flatMap(methodsOf)}
                                 onChange={(v) => setBank((v[0] || '').slice(0, 30))} onClose={() => setBankSheet(false)} />
              )}
            </div>

            <div className="grid grid-cols-2 gap-3" data-tour="inv-amount">
              <div>
                <label htmlFor="inv-amount" className={labelClass}>{tr('Monto invertido')}</label>
                <CalcAmountInput id="inv-amount" placeholder="$ 0" value={amount} label={tr('Monto invertido')}
                       onType={(raw) => setAmount(formatAmountInput(raw))} onValue={(n) => setAmount(n ? formatAmountInput(Math.round(n)) : '')} toNum={parseAmountInput} isTech={isTechTheme} className={`${inputClass} font-bold`} required />
              </div>
              <div>
                <label htmlFor="inv-rate" className={labelClass}>{tr('Tasa E.A. (%)')}</label>
                <input autoComplete="off" id="inv-rate" type="text" inputMode="decimal" placeholder="9,9" value={rate}
                       onChange={(e) => setRate(e.target.value.replace(/[^\d.,]/g, ''))} className={`${inputClass} font-bold`} required />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3" data-tour="inv-dates">
              <div>
                <label htmlFor="inv-start" className={labelClass}>{renewing ? tr('Se renueva el') : tr('Fecha de apertura')}</label>
                <input autoComplete="off" id="inv-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} className={inputClass} required />
              </div>
              <div>
                <label htmlFor="inv-end" className={labelClass}>{tr('Vence el')}</label>
                <input autoComplete="off" id="inv-end" type="date" value={maturity} min={start} onChange={(e) => setMaturity(e.target.value)} className={inputClass} required />
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1.5 -mt-3">
              {TERMS.map(t => {
                const key = t.months ? addMonthsKey(start, t.months) : dayKey(new Date(parseDay(start).getTime() + (t.days || 0) * 86400000));
                return (
                  <button key={t.label} type="button" disabled={!start} onClick={() => setMaturity(key)} className={`${chipClass(maturity === key)} px-0 text-center`}>{t.label}</button>
                );
              })}
            </div>

            {amountN > 0 && rateN > 0 && days > 0 && (
              <div className={`p-3 text-xs text-text-secondary bg-accent/5 border border-accent/20 ${isTechTheme ? 'rounded-none' : 'rounded-xl'}`}>
                {days} días a {rate}% E.A.: unos <b className="text-text-primary">{fmt(preview)}</b> de intereses antes de retención.
              </div>
            )}

            {needsAccount && (
              <AccountPicker
                accounts={accounts}
                value={moneyAccount}
                onChange={setMoneyAccount}
                label={renewing
                  ? extra >= 1 ? tr('¿De qué cuenta sale lo que agregas ({a})?', { a: fmt(extra) })
                    : extra <= -1 ? tr('¿A qué cuenta llega lo que retiras ({a})?', { a: fmt(-extra) })
                    : tr('¿A qué cuenta te pagaron los intereses?')
                  : investment ? tr('¿De dónde salió la plata al abrirlo?') : tr('¿De dónde sale la plata?')}
                noneLabel={renewing ? tr('No moverla de mis cuentas') : tr('No descontar (ya estaba ahorrada)')}
                autoMain={!investment || renewing}
                hint={renewing ? undefined : tr('Si sale de una cuenta, la descuento de su saldo y de lo que puedes gastar este mes (cuenta como ahorro, no como gasto).')}
              />
            )}

            <button type="button" onClick={() => setShowMore(v => !v)}
                    className="w-full flex items-center justify-between text-xs font-semibold text-accent">
              <span>{showMore ? tr('Menos detalles') : tr('Más detalles (intereses del banco, tasa nominal, retención, nota)')}</span>
              <ChevronDown className={`w-4 h-4 transition-transform ${showMore ? 'rotate-180' : ''}`} />
            </button>
            {showMore && (
              <div className="space-y-5">
            <div>
                  <label htmlFor="inv-bank-interest" className={labelClass}>{tr('Intereses del periodo según el banco (opcional)')}</label>
                  <CalcAmountInput id="inv-bank-interest" placeholder="$ 0" value={bankInterest} label={tr('Intereses según el banco')}
                         onType={(raw) => setBankInterest(formatAmountInput(raw))} onValue={(n) => setBankInterest(n ? formatAmountInput(Math.round(n)) : '')} toNum={parseAmountInput} isTech={isTechTheme} className={inputClass} />
                  <p className={hint}>{tr('Si el banco te muestra la cifra exacta, ponla aquí y uso esa en vez del cálculo.')}</p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="inv-nominal" className={labelClass}>{tr('Tasa nominal (opcional)')}</label>
                    <input autoComplete="off" id="inv-nominal" type="text" inputMode="decimal" placeholder="9,61" value={nominal}
                           onChange={(e) => setNominal(e.target.value.replace(/[^\d.,]/g, ''))} className={inputClass} />
                  </div>
                  <div>
                    <label htmlFor="inv-wh" className={labelClass}>{tr('Retención (%)')}</label>
                    <input autoComplete="off" id="inv-wh" type="text" inputMode="decimal" value={withholding}
                           onChange={(e) => setWithholding(e.target.value.replace(/[^\d.,]/g, ''))} className={inputClass} />
                  </div>
                </div>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
                  <span className="text-sm text-text-secondary">{tr('El banco lo renueva automáticamente')}</span>
                </label>

                <div>
                  <label htmlFor="inv-note" className={labelClass}>{tr('Nota (opcional)')}</label>
                  <input autoComplete="off" id="inv-note" type="text" value={note} maxLength={60} onChange={(e) => setNote(e.target.value)}
                         placeholder={tr('Ej: para la prima del carro')} className={inputClass} />
                  <p className={hint}>{tr('No escribas números de CDT ni de cuenta: FLOWI no los necesita.')}</p>
                </div>
              </div>
            )}

            {error && <p className="text-xs text-[var(--red)] bg-red-500/10 border border-red-500/20 rounded-xl p-3">{error}</p>}

            {investment && onDelete && (
              <button type="button" onClick={() => onDelete(investment)}
                      className={`w-full flex items-center justify-center gap-2 py-2.5 text-xs font-semibold text-[var(--red)] border border-red-500/30 hover:bg-red-500/10 ${isTechTheme ? 'rounded-none uppercase' : 'rounded-xl'}`}>
                <Trash2 className="w-4 h-4" /> {tr('Eliminar CDT')}
              </button>
            )}
          </div>

          <div className={`shrink-0 px-5 sm:px-6 pt-3 pb-4 border-t ${isTechTheme ? 'bg-deep border-accent/20' : 'bg-card border-glass-border'}`}>
            <button type="submit" disabled={!canSave}
                    className={`w-full py-3.5 font-bold transition-all active:scale-[0.98] disabled:opacity-50 ${isTechTheme ? 'rounded-none bg-accent/20 border border-accent text-accent uppercase tracking-widest' : 'rounded-xl bg-accent text-white hover:bg-accent/90'}`}>
              {loading ? tr('Guardando...') : renewing ? tr('Renovar') : investment ? tr('Guardar cambios') : tr('Guardar CDT')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
