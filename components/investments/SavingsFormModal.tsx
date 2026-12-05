'use client';
import { DateInput } from '@/components/ui/DateTimePicker';
import { triggerPowerAnimation } from '@/components/dashboard/PowerAnimation';
import { tr } from '@/lib/i18n';
import { showLimit, usePlan, usePlanGate } from '@/lib/plans';
import { useInvestments } from '@/hooks/useInvestments';
import { useRef, useState } from 'react';
import { Trash2, Camera, Info } from 'lucide-react';
import { FundReading, getAiKey, readFundsWithAi, readSavingsWithAi } from '@/lib/aiAssist';
import { DictateButton } from '@/components/forms/DictateButton';
import { ReadingOverlay } from '@/components/forms/ReadingTips';
import { parseInvestmentSpeech } from '@/lib/formDictation';
import { useAuth } from '@/hooks/useAuth';
import { useAccounts } from '@/hooks/useAccounts';
import { AccountPicker } from '@/components/accounts/AccountPicker';
import { BankField, BankPickerSheet } from '@/components/accounts/BankPickerSheet';
import { formatMoneyInput, parseMoneyInput } from '@/components/accounts/AccountModals';
import { Investment, InvestmentKind, addInvestment, updateInvestment } from '@/lib/firestore';
import { KIND_INFO, dayKey } from '@/lib/investments';
import { CalcAmountInput } from '@/components/forms/CalcAmountInput';
import { formatCurrency } from '@/lib/format';
import { useCurrencySymbol } from '@/hooks/useCurrencySymbol';
import { Sheet } from '@/components/ui';

// Ahorro que paga intereses (Nu, Lulo…), acciones y fondos (Trii, tyba…) y pensión voluntaria.
// Los CDT tienen su propio formulario (InvestmentFormModal).

const PLACES: Record<Exclude<InvestmentKind, 'cdt'>, string[]> = {
  ahorro: ['Nu', 'Lulo Bank', 'Pibank', 'Ualá', 'FNA', 'RappiPay', 'Nequi', 'Bancolombia', 'Davivienda', 'BBVA'],
  fondo: ['Trii', 'tyba', 'Bancolombia', 'Davivienda', 'BBVA', 'Fiduciaria Bogotá', 'Credicorp Capital', 'Acciones y Valores'],
  pension: ['Porvenir', 'Protección', 'Colfondos', 'Skandia'],
};

const parseRate = (s: string) => Number(String(s).replace(',', '.')) || 0;

type SavingsFormProps = {
  kind: Exclude<InvestmentKind, 'cdt'>; investment?: Investment | null; onClose: () => void; onDelete?: (inv: Investment) => void;
};

// Plan gratis: hasta 2 inversiones o ahorros activos
export function SavingsFormModal(props: SavingsFormProps) {
  const { investments, loading } = useInvestments();
  const ok = usePlanGate('investments', investments.filter(i => i.status === 'activo').length, loading, !!props.investment, props.onClose);
  return ok ? <SavingsFormModalInner {...props} /> : null;
}

function SavingsFormModalInner({ kind, investment, onClose, onDelete }: SavingsFormProps) {
  const { user } = useAuth();
  const sym = useCurrencySymbol(); // símbolo de la moneda en los campos de dinero
  const { accounts } = useAccounts();
  const hasAccounts = accounts.some(a => !a.archived);
  const isSavings = kind === 'ahorro';
  const isFund = kind === 'fondo';
  const { investments } = useInvestments();
  const { canAdd } = usePlan();
  const [assetType, setAssetType] = useState<'fondo' | 'acciones'>(investment?.assetType || 'fondo');
  const [symbol, setSymbol] = useState(investment?.symbol || '');
  const [units, setUnits] = useState(investment?.units ? String(investment.units).replace('.', ',') : '');
  const [dividends, setDividends] = useState(investment?.dividends ? formatMoneyInput(investment.dividends) : '');
  const [yearReturn, setYearReturn] = useState(investment?.yearReturn ? String(investment.yearReturn).replace('.', ',') : '');
  const [found, setFound] = useState<FundReading[]>([]); // varias inversiones leídas de una captura
  const isStock = isFund && assetType === 'acciones';

  const [bank, setBank] = useState(investment?.bank || '');
  const [bankSheet, setBankSheet] = useState(false);
  const [note, setNote] = useState(investment?.note || '');
  const [amount, setAmount] = useState(investment ? formatMoneyInput(investment.amount) : '');
  const [current, setCurrent] = useState(investment?.currentValue ? formatMoneyInput(investment.currentValue) : '');
  const [rate, setRate] = useState(investment?.rateEA ? String(investment.rateEA).replace('.', ',') : '');
  // Ahorro: desde cuándo tiene ese saldo; los intereses se calculan día a día desde esa fecha
  const [since, setSince] = useState(investment?.startDate || dayKey(new Date()));
  // Cada cuánto suma los intereses al saldo: cada día (Nu, Lulo…) o al cerrar el mes o el trimestre (FNA)
  const [payEvery, setPayEvery] = useState<'dia' | 'mes' | 'trimestre'>(investment?.payEvery || 'dia');
  // Aporte fijo cada mes (ahorro programado como el FNA): la app lo registra sola ese día
  const [autoOn, setAutoOn] = useState(!!investment?.autoDeposit);
  const [autoAmount, setAutoAmount] = useState(investment?.autoDeposit ? formatMoneyInput(investment.autoDeposit.amount) : '');
  const [autoDay, setAutoDay] = useState(String(investment?.autoDeposit?.day || new Date().getDate()));
  const [autoAcc, setAutoAcc] = useState<string | null | undefined>(investment?.autoDeposit ? investment.autoDeposit.accountId : undefined);
  // De dónde salió la plata al abrirlo; al editar se puede corregir (p. ej. si se marcó "no descontar" por error)
  const opening = investment?.fundings?.find(f => f.kind === 'apertura');
  const [from, setFrom] = useState<string | null | undefined>(investment ? (opening?.accountId ?? null) : undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const amountN = parseMoneyInput(amount);
  const needsFrom = (!investment || !!opening) && hasAccounts;
  const canSave = bank.trim().length > 0 && amountN > 0 && (!isSavings || parseRate(rate) > 0) && (!needsFrom || from !== undefined) && !saving;

  // Llenar desde capturas de la app (IA gratuita, la misma de los recibos y los CDT)
  const shotsRef = useRef<HTMLInputElement>(null);
  const [aiState, setAiState] = useState<'idle' | 'loading' | 'done' | 'no-key' | 'error'>('idle');
  const [aiMsg, setAiMsg] = useState('');
  // Dictado: "Cajita de Nu con 2 millones al 9 %" o "fondo en Skandia, invertí 3 millones y ya tiene 3,4"
  const applySpeech = (text: string) => {
    const list = (xs: unknown[]) => { const f = xs.filter((x): x is string => typeof x === 'string' && !!x); return f.length ? tr('Llené: {a}. Revisa antes de guardar.', { a: f.join(', ') }) : tr('No entendí los datos. Prueba con el ejemplo o escríbelos.'); };
    const d = parseInvestmentSpeech(text);
    if (d.bank) setBank(d.bank);
    if (d.amount) setAmount(formatMoneyInput(d.amount));
    if (d.current) setCurrent(formatMoneyInput(d.current));
    if (d.rateEA) setRate(String(d.rateEA).replace('.', ','));
    return list([d.bank && tr('entidad ({a})', { a: d.bank }), d.amount && 'monto', d.current && 'saldo actual', d.rateEA && 'tasa']);
  };

  const readId = useRef(0); // al cancelar la lectura, la respuesta que llegue después se ignora
  async function readShots(files: File[]) {
    if (!files.length) return;
    setAiState('loading');
    setAiMsg('');
    setFound([]);
    const id = ++readId.current;
    if (isFund) {
      const rf = await readFundsWithAi(files);
      if (id !== readId.current) return;
      if (!rf.ok) {
        setAiState(rf.reason === 'no-key' ? 'no-key' : 'error');
        setAiMsg(rf.reason === 'unreadable' ? tr('No pude leer los datos. Prueba con la captura donde se vea lo que vale hoy y lo depositado.')
          : rf.reason === 'no-model' ? tr('Ahora no hay un modelo gratuito que lea imágenes. Inténtalo más tarde.')
          : tr('La IA no respondió a tiempo. Revisa tu conexión e inténtalo de nuevo.'));
        return;
      }
      if (rf.items.length > 1 && !investment) {
        setFound(rf.items);
        setAiState('done');
        setAiMsg(tr('Encontré {a} inversiones en la captura. Guárdalas todas o elige una para revisarla.', { a: rf.items.length }));
        return;
      }
      fillFrom(rf.items[0]);
      setAiState('done');
      setAiMsg(!rf.items[0].invested ? tr('Listo. Revisa y completa lo que has depositado.') : tr('Listo. Revisa los datos antes de guardar.'));
      return;
    }
    const r = await readSavingsWithAi(files, kind);
    if (id !== readId.current) return;
    if (!r.ok) {
      setAiState(r.reason === 'no-key' ? 'no-key' : 'error');
      setAiMsg(r.reason === 'unreadable' ? tr('No pude leer los datos. Prueba con una captura donde se vea el saldo y, si la hay, la tasa.')
        : r.reason === 'no-model' ? tr('Ahora no hay un modelo gratuito que lea imágenes. Inténtalo más tarde.')
        : tr('La IA no respondió a tiempo. Revisa tu conexión e inténtalo de nuevo.'));
      return;
    }
    const d = r.data;
    if (d.bank) setBank(d.bank);
    if (isSavings) {
      if (d.balance) setAmount(formatMoneyInput(String(d.balance)));
      if (d.rateEA) setRate(String(d.rateEA).replace('.', ','));
    } else {
      // Fondos y pensión: lo invertido y el valor actual (si solo hay uno, se usa como ambos)
      if (d.invested || d.balance) setAmount(formatMoneyInput(String(d.invested || d.balance)));
      if (d.balance) setCurrent(formatMoneyInput(String(d.balance)));
    }
    const missing = isSavings
      ? [!d.balance && tr('saldo'), !d.rateEA && tr('tasa E.A.')].filter(Boolean)
      : [!d.balance && tr('valor actual'), !d.invested && tr('lo invertido')].filter(Boolean);
    setAiState('done');
    setAiMsg(missing.length ? tr('Listo. Revisa y completa: {a}.', { a: missing.join(', ') }) : tr('Listo. Revisa los datos antes de guardar.'));
  }

  function fillFrom(it: FundReading) {
    if (it.bank) setBank(it.bank);
    if (it.name) setNote(it.name);
    if (it.assetType) setAssetType(it.assetType);
    if (it.invested || it.value) setAmount(formatMoneyInput(String(it.invested || it.value)));
    if (it.value) setCurrent(formatMoneyInput(String(it.value)));
    if (it.symbol) setSymbol(it.symbol);
    if (it.units) setUnits(String(it.units).replace('.', ','));
    if (it.dividends) setDividends(formatMoneyInput(String(it.dividends)));
    if (it.yearReturn) setYearReturn(String(it.yearReturn).replace('.', ','));
    setFound([]);
  }

  const fundFields = (it: { assetType: 'fondo' | 'acciones'; symbol?: string; units?: number; dividends?: number; yearReturn?: number }) => ({
    assetType: it.assetType,
    symbol: it.assetType === 'acciones' && it.symbol ? it.symbol.trim().toUpperCase().slice(0, 12) : null,
    units: it.assetType === 'acciones' && it.units ? it.units : null,
    dividends: it.assetType === 'acciones' && it.dividends ? it.dividends : null,
    yearReturn: it.assetType === 'fondo' && it.yearReturn ? it.yearReturn : null,
  });

  // Guardar de una vez todas las inversiones leídas de la captura (respeta el límite del plan gratis)
  async function saveAll() {
    if (!user || !found.length) return;
    setSaving(true);
    setError('');
    const now = new Date();
    let active = investments.filter(i => i.status === 'activo').length;
    let saved = 0;
    try {
      for (const it of found) {
        if (!canAdd('investments', active)) { showLimit('investments'); break; }
        const invested = it.invested || it.value || 0;
        if (!invested) continue;
        await addInvestment({
          userId: user.uid, kind: 'fondo', status: 'activo', closedAt: null, history: [], payouts: [],
          bank: (it.bank || bank || 'Inversión').trim().slice(0, 30), note: (it.name || '').slice(0, 40), amount: invested,
          rateEA: 0, currentValue: it.value || invested, valueAt: now.toISOString(),
          ...fundFields({ assetType: it.assetType || 'fondo', symbol: it.symbol, units: it.units, dividends: it.dividends, yearReturn: it.yearReturn }),
          startDate: dayKey(now), maturityDate: '', bankInterest: null, withholdingPct: 0, autoRenew: false,
          fundings: [{ at: now.toISOString(), amount: invested, accountId: from ?? null, kind: 'apertura' }],
        });
        active++;
        saved++;
      }
      if (saved) { triggerPowerAnimation(0, 'edicion', saved === 1 ? tr('INVERSIÓN GUARDADA') : tr('{a} INVERSIONES GUARDADAS', { a: saved }), tr('¡INVERTIDO!')); onClose(); }
      else setSaving(false);
    } catch (err) {
      console.error('Error saving investments:', err);
      setError(tr('No se pudieron guardar. Revisa tu conexión e inténtalo de nuevo.'));
      setSaving(false);
    }
  }

  async function save() {
    if (!user || !canSave) return;
    setSaving(true);
    setError('');
    const now = new Date();
    const currentN = parseMoneyInput(current);
    const base = {
      bank: bank.trim().slice(0, 30), note: note.trim(), amount: amountN,
      rateEA: isSavings ? parseRate(rate) : 0,
      ...(isSavings ? { payEvery } : {}),
      ...(isSavings ? { autoDeposit: autoOn && parseMoneyInput(autoAmount) > 0 ? {
        amount: parseMoneyInput(autoAmount), day: Math.min(31, Math.max(1, Number(autoDay) || 1)), accountId: autoAcc ?? null,
        // Desde hoy (o desde cuando ya estaba activo): los meses anteriores se registran a mano
        since: investment?.autoDeposit?.since || dayKey(now),
      } : null } : {}),
      ...(isSavings && investment?.id ? { startDate: since } : {}),
      currentValue: isSavings ? null : (currentN > 0 ? currentN : amountN),
      valueAt: isSavings ? null : now.toISOString(),
      ...(isFund ? fundFields({
        assetType, symbol, units: Number(units.replace(',', '.')) || undefined,
        dividends: parseMoneyInput(dividends) || undefined, yearReturn: parseRate(yearReturn) || undefined,
      }) : {}),
    };
    try {
      if (investment?.id) {
        const fixFrom = opening && (from ?? null) !== (opening.accountId ?? null);
        await updateInvestment(investment.id, {
          ...base,
          ...(fixFrom ? { fundings: (investment.fundings || []).map(f => (f === opening ? { ...f, accountId: from ?? null } : f)) } : {}),
        });
      } else {
        await addInvestment({
          userId: user.uid, kind, status: 'activo', closedAt: null, history: [], payouts: [],
          ...base, startDate: isSavings ? since : dayKey(now), maturityDate: '', bankInterest: null, withholdingPct: 0, autoRenew: false,
          // La plata salió de la cuenta el día en que se abrió (si fue antes de crear la cuenta en FLOWI, ya está en su saldo)
          fundings: [{ at: isSavings && since !== dayKey(now) ? new Date(`${since}T12:00:00`).toISOString() : now.toISOString(), amount: amountN, accountId: from ?? null, kind: 'apertura' }],
        });
      }
      triggerPowerAnimation(amountN, 'edicion', investment?.id ? tr('INVERSIÓN ACTUALIZADA') : isSavings ? tr('AHORRO GUARDADO') : tr('INVERSIÓN GUARDADA'), investment?.id ? tr('¡ACTUALIZADO!') : tr('¡INVERTIDO!'));
      onClose();
    } catch (err: any) {
      console.error('Error saving investment:', err);
      setError(tr('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'));
      setSaving(false);
    }
  }

  if (typeof document === 'undefined') return null;
  const lbl = `t-muted text-xs font-medium mb-1.5 block`;
  const input = `w-full bg-glass border px-4 py-3 text-text-primary placeholder-text-muted focus:outline-none border-glass-border rounded-xl focus:border-accent t-sq t-line-30 t-mono`;
  const hint = 'text-[11px] text-text-muted mt-1.5 leading-snug';
  const info = KIND_INFO[kind];

  return (
    <Sheet variant="dialog" backdrop="theme" showClose onClose={onClose} z={100} className="ui-bare max-w-md max-h-[88dvh]">
        <div className="shrink-0 px-5 pt-5 pb-3 pr-12 t-bline">
          <h2 className="ui-title">{investment ? tr('Editar') : tr('Nuevo')}: {info.short}</h2>
          <p className="text-[11px] text-text-muted">{info.examples}</p>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-3 pb-5 space-y-5">
          {!investment && (
            <DictateButton onText={applySpeech}
                           example={isFund ? tr('"Fondo en Skandia, invertí 3 millones y ya tiene 3,4 millones"') : isSavings ? tr('"Cajita de Nu con 2 millones al 9 %"') : tr('"Pensión en Porvenir con 15 millones"')} />
          )}
          {!investment && (
            <div>
              <input ref={shotsRef} type="file" accept="image/*" multiple className="hidden"
                     onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; readShots(fs); }} />
              {aiState === 'loading' && (
                <ReadingOverlay title={tr('Leyendo {a}', { a: info.short.toLowerCase() })} label="Leyendo las capturas…"
                                onCancel={() => { readId.current++; setAiState('idle'); }} />
              )}
              {(
              <button type="button"
                      onClick={() => (getAiKey() ? shotsRef.current?.click() : setAiState('no-key'))}
                      className={`w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold border transition-all active:scale-[0.98] disabled:opacity-60 rounded-xl border-accent/40 text-accent bg-accent/5 hover:bg-accent/10 t-sq t-clear t-up t-xs`}>
                <Camera className="w-4 h-4" />
                {tr('Llenar desde captura de la app')}
              </button>
              )}
              <p className={hint}>
                {aiState === 'no-key'
                  ? <>{tr('Para leer capturas necesitas la IA gratuita (gratis siempre).')} <a href="/configuracion" className="text-accent font-semibold underline">{tr('Conéctala en Configuración')}</a>.</>
                  : aiMsg
                    ? <span className={aiState === 'error' ? 'text-red-400' : 'text-text-secondary'}>{aiMsg}</span>
                    : isFund
                      ? tr('Sube la captura del portafolio: puedo leer varias inversiones a la vez. No se guardan números de cuenta.')
                      : tr('Sube la captura donde se vea el saldo (y la tasa si aparece). No se guardan números de cuenta.')}
              </p>
              {found.length > 1 && (
                <div className={`mt-3 border divide-y rounded-xl border-glass-border divide-glass-border t-sq t-line-30 t-div`}>
                  {found.map((it, i) => {
                    const gain = it.value && it.invested ? it.value - it.invested : null;
                    return (
                      <div key={i} className="flex items-center justify-between gap-3 px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-text-primary truncate">{it.name || it.symbol || tr('Inversión {a}', { a: i + 1 })}</p>
                          <p className="text-[11px] text-text-muted truncate">
                            {it.assetType === 'acciones' ? `${tr('Acciones')}${it.units ? ` · ${it.units}` : ''}` : tr('Fondo')}
                            {it.value ? tr(' · vale {a}', { a: formatCurrency(it.value, 'COP') }) : ''}
                            {gain !== null ? ` · ${gain >= 0 ? '+' : '−'}${formatCurrency(Math.abs(gain), 'COP')}` : ''}
                          </p>
                        </div>
                        <button type="button" onClick={() => fillFrom(it)} className="text-xs font-semibold text-accent shrink-0">{tr('Revisar')}</button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {isFund && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {(['fondo', 'acciones'] as const).map(t => (
                  <button key={t} type="button" onClick={() => setAssetType(t)}
                          className={`py-2.5 text-sm font-semibold border transition-colors rounded-xl t-sq ${assetType === t ? 'border-accent bg-accent/10 text-accent' : 'border-glass-border text-text-secondary hover:bg-glass'}`}>
                    {t === 'fondo' ? tr('Fondo de inversión') : tr('Acciones o ETF')}
                  </button>
                ))}
              </div>
              <div className={`flex gap-2 p-3 text-[11px] leading-relaxed text-text-secondary border rounded-xl border-sky-500/20 bg-sky-500/5 t-soft`}>
                <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <p>
                  {isStock
                    ? tr('Las acciones no tienen tasa: valen lo que valga la acción cada día y a veces pagan dividendos. Anota lo que invertiste y lo que valen hoy (está en la app) y te muestro si ganas o pierdes.')
                    : tr('Los fondos no tienen una tasa fija como un CDT: su valor sube y baja cada día. Anota lo que has depositado y lo que vale hoy (está en la app) y te muestro tu ganancia. La rentabilidad del último año es solo de referencia, no garantiza lo que vas a ganar.')}
                </p>
              </div>
            </>
          )}
          <div>
            <span className={lbl}>{kind === 'fondo' ? tr('Plataforma o entidad') : 'Entidad'}</span>
            <BankField value={bank} placeholder={tr('Elegir')} onClick={() => setBankSheet(true)} />
            {bankSheet && (
              <BankPickerSheet title={kind === 'fondo' ? tr('¿Dónde inviertes?') : tr('¿Dónde está esta plata?')} selected={bank ? [bank] : []}
                               onlyBanks={kind !== 'ahorro'} allowCustom extra={PLACES[kind]} favorites={PLACES[kind]}
                               onChange={(v) => setBank(v[0] || '')} onClose={() => setBankSheet(false)} />
            )}
          </div>

          <div>
            <label htmlFor="sv-note" className={lbl}>{tr('Nombre (opcional)')}</label>
            <input autoComplete="off" id="sv-note" value={note} maxLength={40} onChange={(e) => setNote(e.target.value)} className={input}
                   placeholder={isSavings ? tr('Ej: Cajita viaje, fondo de emergencia') : kind === 'fondo' ? tr('Ej: Acciones Ecopetrol, ETF') : tr('Ej: Pensión voluntaria')} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sv-amount" className={lbl}>{isSavings ? (investment ? tr('Saldo inicial') : tr('Saldo de hoy')) : isFund ? tr('Lo que has depositado') : tr('Lo que has invertido')}</label>
              <CalcAmountInput id="sv-amount" placeholder={`${sym} 0`} value={amount} label={tr('Monto')}
                     onType={(raw) => setAmount(formatMoneyInput(raw))} onValue={(n) => setAmount(n ? formatMoneyInput(n) : '')} toNum={parseMoneyInput} className={`${input} font-bold`} />
            </div>
            {isSavings ? (
              <div>
                <label htmlFor="sv-rate" className={lbl}>{tr('Tasa E.A. (%)')}</label>
                <input autoComplete="off" id="sv-rate" type="text" inputMode="decimal" placeholder="9,25" value={rate}
                       onChange={(e) => setRate(e.target.value.replace(/[^\d.,]/g, ''))} className={`${input} font-bold`} />
              </div>
            ) : (
              <div>
                <label htmlFor="sv-current" className={lbl}>{isFund ? tr('Lo que vale hoy') : tr('Valor actual')}</label>
                <CalcAmountInput id="sv-current" placeholder={tr('Igual al invertido')} value={current} label={tr('Valor actual')}
                       onType={(raw) => setCurrent(formatMoneyInput(raw))} onValue={(n) => setCurrent(n ? formatMoneyInput(n) : '')} toNum={parseMoneyInput} className={input} />
              </div>
            )}
          </div>
          {isSavings && (
            <div className="-mt-1">
              <label htmlFor="sv-since" className={lbl}>{investment ? tr('Ese saldo es del') : tr('¿Desde cuándo tienes ese saldo?')}</label>
              <DateInput id="sv-since" value={since} max={dayKey(new Date())}
                     onChange={(e) => e.target.value && setSince(e.target.value)} className={input} />
            </div>
          )}
          {isSavings && (
            <div>
              <span className={lbl}>{tr('¿Cada cuánto suma los intereses al saldo?')}</span>
              <div className="grid grid-cols-3 gap-2">
                {(['dia', 'mes', 'trimestre'] as const).map(p => (
                  <button key={p} type="button" onClick={() => setPayEvery(p)} aria-pressed={payEvery === p}
                          className={`py-2.5 text-xs font-semibold border transition-colors rounded-xl t-sq ${payEvery === p ? 'border-accent bg-accent/10 text-accent' : 'border-glass-border text-text-secondary hover:bg-glass'}`}>
                    {p === 'dia' ? tr('Cada día') : p === 'mes' ? tr('Cada mes') : tr('Cada trimestre')}
                  </button>
                ))}
              </div>
              <p className={hint}>
                {payEvery === 'dia' ? tr('Como Nu o Lulo: el saldo sube un poco todos los días.')
                  : payEvery === 'mes' ? tr('Los intereses se van causando y se suman al saldo el último día de cada mes.')
                  : tr('Como el FNA: se suman al saldo el 31 de marzo, 30 de junio, 30 de septiembre y 31 de diciembre.')}
              </p>
            </div>
          )}
          {isSavings && (
            <div className="space-y-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input type="checkbox" checked={autoOn} onChange={(e) => setAutoOn(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[var(--accent)]" />
                <span className="text-sm text-text-secondary">
                  {tr('Aporte fijo cada mes')}
                  <span className="block text-[11px] text-text-muted">{tr('Como el ahorro programado del FNA: cada mes, ese día, registro el depósito solo.')}</span>
                </span>
              </label>
              {autoOn && (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label htmlFor="sv-auto" className={lbl}>{tr('Valor de cada aporte')}</label>
                      <CalcAmountInput id="sv-auto" value={autoAmount} label={tr('Valor de cada aporte')} onType={(raw) => setAutoAmount(formatMoneyInput(raw))} onValue={(n) => setAutoAmount(n ? formatMoneyInput(n) : '')} toNum={parseMoneyInput} className={input} placeholder={`${sym} 150.000`} />
                    </div>
                    <div>
                      <label htmlFor="sv-auto-day" className={lbl}>{tr('Día del mes')}</label>
                      <input autoComplete="off" id="sv-auto-day" type="text" inputMode="numeric" value={autoDay} maxLength={2} onChange={(e) => setAutoDay(e.target.value.replace(/\D/g, ''))} className={input} placeholder="2" />
                    </div>
                  </div>
                  {hasAccounts && (
                    <AccountPicker accounts={accounts} value={autoAcc} onChange={setAutoAcc}
                                   label={tr('¿De qué cuenta sale cada aporte?')}
                                   noneLabel="No descontar de ninguna cuenta"
                                   hint="Sale de esa cuenta cada mes, sin contar como gasto. Si un mes no lo pagaste, bórralo en Movimientos." />
                  )}
                </>
              )}
            </div>
          )}
          <p className={`${hint} -mt-3`}>
            {isSavings
              ? tr('Calculo los intereses día a día con la tasa desde esa fecha. Si el saldo de la app no cuadra, usa "Ajustar saldo".')
              : tr('El valor sube y baja: actualízalo cuando quieras con lo que dice la app y te muestro cuánto ganas o pierdes.')}
          </p>

          {isStock && (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="sv-symbol" className={lbl}>{tr('Símbolo')}</label>
                <input autoComplete="off" id="sv-symbol" value={symbol} maxLength={12} onChange={(e) => setSymbol(e.target.value.toUpperCase())} className={input} placeholder={tr('CELSIA')} />
              </div>
              <div>
                <label htmlFor="sv-units" className={lbl}>{tr('N.º acciones')}</label>
                <input autoComplete="off" id="sv-units" type="text" inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value.replace(/[^\d.,]/g, ''))} className={input} placeholder="14" />
              </div>
              <div>
                <label htmlFor="sv-div" className={lbl}>{tr('Dividendos')}</label>
                <CalcAmountInput id="sv-div" value={dividends} label={tr('Dividendos')} onType={(raw) => setDividends(formatMoneyInput(raw))} onValue={(n) => setDividends(n ? formatMoneyInput(n) : '')} toNum={parseMoneyInput} className={input} placeholder={`${sym} 0`} />
              </div>
            </div>
          )}
          {isFund && !isStock && (
            <div>
              <label htmlFor="sv-yr" className={lbl}>{tr('Rentabilidad último año (%) · opcional')}</label>
              <input autoComplete="off" id="sv-yr" type="text" inputMode="decimal" value={yearReturn} onChange={(e) => setYearReturn(e.target.value.replace(/[^\d.,-]/g, ''))} className={input} placeholder="26,22" />
              <p className={hint}>{tr('Solo para que la recuerdes; la ganancia se calcula con el valor de hoy.')}</p>
            </div>
          )}

          {(needsFrom || (!investment && !hasAccounts)) && (
            <AccountPicker accounts={accounts} value={from} onChange={setFrom}
                           label={investment ? tr('¿De dónde salió la plata al abrirlo?') : tr('¿De dónde sale la plata?')}
                           noneLabel="No descontar (ya estaba ahorrada)"
                           autoMain={!investment}
                           emptyHint="Aún no tienes cuentas en FLOWI, así que no la descuento de ninguna. Créalas en Servicios → Cuentas y patrimonio."
                           hint="La descuento del saldo de esa cuenta y de lo que puedes gastar este mes. No cuenta como gasto: es plata que sigue siendo tuya, solo cambia de bolsillo." />
          )}

          {investment && opening && (() => {
            const acc = accounts.find(a => a.id === from);
            return acc && opening.at < acc.baseAt ? (
              <p className="text-[11px] text-amber-300/90 leading-snug -mt-2">
                El saldo de {acc.name} lo registraste después de abrir esto, así que ya lo incluye: no lo descuento otra vez.
              </p>
            ) : null;
          })()}
          {error && <p className="text-xs text-[var(--red)]">{error}</p>}
          {investment && onDelete && (
            <button type="button" onClick={() => onDelete(investment)}
                    className={`w-full flex items-center justify-center gap-2 py-2.5 text-xs font-semibold text-[var(--red)] border border-red-500/30 hover:bg-red-500/10 rounded-xl t-sq t-up`}>
              <Trash2 className="w-4 h-4" /> {tr('Eliminar')}
            </button>
          )}
        </div>

        <div className={`shrink-0 px-5 pt-3 pb-4 border-t bg-card border-glass-border t-deep t-line`}>
          {found.length > 1 ? (
          <button type="button" disabled={saving || (needsFrom && from === undefined)} onClick={saveAll}
                  className={`w-full py-3.5 font-bold transition-all active:scale-[0.98] disabled:opacity-50 rounded-xl bg-accent text-white t-cta t-widest`}>
            {saving ? tr('Guardando...') : tr('Guardar las {a} inversiones', { a: found.length })}
          </button>
          ) : (
          <button type="button" disabled={!canSave} onClick={save}
                  className={`w-full py-3.5 font-bold transition-all active:scale-[0.98] disabled:opacity-50 rounded-xl bg-accent text-white t-cta t-widest`}>
            {saving ? tr('Guardando...') : investment ? tr('Guardar cambios') : tr('Guardar')}
          </button>
          )}
        </div>
    </Sheet>
  );
}
