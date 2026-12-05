'use client';
import { DateInput } from '@/components/ui/DateTimePicker';
import { currentLocale, tr } from '@/lib/i18n';
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Camera } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { updateDebt, deleteDebt, estimateInstallment, Debt } from '@/lib/firestore';
import { ConfirmDialog } from '@/components/layout/ConfirmDialog';
import { triggerPowerAnimation } from '@/components/dashboard/PowerAnimation';
import { getAiKey } from '@/lib/aiAssist';
import { ReadingOverlay } from '@/components/forms/ReadingTips';
import { useAccounts } from '@/hooks/useAccounts';
import { DictateButton } from '@/components/forms/DictateButton';
import { CalcAmountInput } from '@/components/forms/CalcAmountInput';
import { ModalBackdrop } from '@/components/effects/ModalBackdrop';
import { KINDS, toEA, round2, onlyNum, decimal, labelCls, inputCls, dateCls, hint, chip } from './debt/debtUtils';
import { useDebtForm } from './debt/useDebtForm';
import { CopyFromCredit } from './debt/CopyFromCredit';
import { InsuranceFields } from './debt/InsuranceFields';
import { DebtSummary } from './debt/DebtSummary';
import { PaymentHistory } from './debt/PaymentHistory';
import { saveDebt } from './debt/saveDebt';
import { AbonoBox } from './debt/AbonoBox';
import { BankFields } from './debt/BankFields';
import { PeopleInstallments } from './debt/PeopleInstallments';
import { DebtAccountPicker } from './debt/DebtAccountPicker';

interface Props {
  onClose: () => void;
  onSuccess: () => void;
  debtToEdit?: Debt | null;
  initialAbono?: number | null; // al venir desde "Próximos compromisos": la cuota del mes
  initialShots?: File[] | null;  // capturas de un crédito que se subieron en otro formulario (ej. el del CDT)
}

export function AddDebtModal({ onClose, onSuccess, debtToEdit, initialAbono, initialShots }: Props) {
  const { user } = useAuth();
  const {
    kind, setKind, title, setTitle, totalAmount, setTotalAmount,
    paidAmount, setPaidAmount, capitalNow, setCapitalNow, interestRate, setInterestRate,
    rateUnit, setRateUnit, description, setDescription, abono, setAbono,
    insurance, setInsurance, insuranceMode, setInsuranceMode, showInsurance, setShowInsurance,
    installment, setInstallment, termMonths, setTermMonths, paymentDay, setPaymentDay,
    showPlan, setShowPlan, abonoDate, setAbonoDate, debtDate, setDebtDate,
    shotsRef, aiState, setAiState, aiMsg, readId, isBank,
    owedToMe, copyFrom, applySpeech, pickKind, readShots, insuranceFromAccruedNow,
  } = useDebtForm({ debtToEdit, initialAbono, initialShots });
  const [loading, setLoading] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);



  const isReadOnly = debtToEdit?.status === 'paid';
  // Deuda existente: lo de todos los días (resumen y abono) arriba; editar los datos, plegado
  const compact = !!debtToEdit && !isReadOnly;
  const [showEdit, setShowEdit] = useState(false);
  // Cuenta vinculada a la deuda y cuenta del abono
  const { accounts } = useAccounts();
  const activeAccounts = accounts.filter(a => !a.archived && a.id);
  const [accountId, setAccountId] = useState<string>(debtToEdit?.accountId || '');
  const [pendingAccount, setPendingAccount] = useState<string | null>(null); // cambio esperando confirmación
  const [abonoAccount, setAbonoAccount] = useState<string>('');
  const accName = (id?: string | null) => activeAccounts.find(a => a.id === id)?.name || '';
  const linked = activeAccounts.find(a => a.id === accountId);
  // El abono sale de (o entra a) una cuenta de verdad: la vinculada si no es tarjeta de crédito, si no la principal
  const abonoAcc = abonoAccount || (linked && linked.kind !== 'credito' ? linked.id! : (activeAccounts.find(a => a.isDefault && a.kind !== 'credito') || activeAccounts.find(a => a.kind !== 'credito'))?.id || '');
  const editCls = compact ? `order-4 ${showEdit ? '' : 'hidden'}` : '';


  useEffect(() => {
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = ''; };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) { onClose(); return; }
    if (!user) return;
    // El monto se llena con el teclado-calculadora (no es un campo "required" del navegador)
    if (!(parseFloat(totalAmount) > 0)) { alert(tr('Escribe el monto de la deuda.')); return; }

    setLoading(true);
    try {
      await saveDebt({
        userId: user.uid, debtToEdit, isBank, owedToMe, title, description, totalAmount, paidAmount, capitalNow, interestRate, rateUnit,
        paymentDay, installment, termMonths, showInsurance, insuranceMode, insurance,
        insVa: insuranceMode === 'va' ? insuranceFromAccruedNow() : null, accountId, debtDate, abono, abonoDate, abonoAcc, onClose,
      });
      onSuccess();
    } catch (error) {
      console.error('Error saving debt:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!debtToEdit?.id) return;
    setLoading(true);
    try {
      triggerPowerAnimation(parseFloat(totalAmount) || 0, 'eliminacion');
      setShowConfirmDelete(false);
      onClose();
      await deleteDebt(debtToEdit.id);
      onSuccess();
    } catch (error) {
      console.error('Error deleting debt:', error);
    } finally {
      setLoading(false);
      setShowConfirmDelete(false);
    }
  };



  if (typeof document === 'undefined') return null;


  // Sugerencia de cuota (sistema francés) con lo que falta de capital
  const saldo = Math.max(0, (parseFloat(totalAmount) || 0) - (!debtToEdit && isBank
    ? Math.max(0, (parseFloat(totalAmount) || 0) - (parseFloat(capitalNow) || parseFloat(totalAmount) || 0))
    : (parseFloat(paidAmount) || 0)));
  const typedRate = parseFloat(interestRate) || 0;
  const rateEA = rateUnit === 'mensual' ? toEA(typedRate) : typedRate;
  const vaPct = insuranceMode === 'va' ? insuranceFromAccruedNow() : null;
  const insMonth = !(isBank || showInsurance) ? 0 : insuranceMode === 'fijo'
    ? (parseInt(insurance) || 0)
    : Math.round((saldo * ((insuranceMode === 'pct' ? parseFloat(insurance.replace(',', '.')) : vaPct) || 0)) / 100);
  const suggested = estimateInstallment(saldo, rateEA, parseInt(termMonths) || 0);

  // Seguro de vida deudor: en un crédito de banco siempre; entre personas, si es la misma de un crédito
  const insuranceBlock = (
    <InsuranceFields isBank={isBank} insurance={insurance} setInsurance={setInsurance} insuranceMode={insuranceMode}
                     setInsuranceMode={setInsuranceMode} onRemove={() => { setShowInsurance(false); setInsurance(''); }}
                     vaPct={vaPct} insMonth={insMonth} debtDate={debtDate} />
  );

  const who = kind === 'banco' ? tr('Nombre del crédito') : kind === 'persona' ? tr('¿Quién te prestó?') : tr('¿A quién le prestaste?');
  const whoPh = kind === 'banco' ? tr('Ej. Crediágil, Libre inversión') : kind === 'persona' ? tr('Ej. Mi hermana Laura') : tr('Ej. Claudia');

  return createPortal(
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 t-mono t-up`}>
      <ModalBackdrop onClick={onClose} />
      <ConfirmDialog
        isOpen={showConfirmDelete}
        onCancel={() => setShowConfirmDelete(false)}
        onConfirm={handleDelete}
        title={tr('Eliminar deuda')}
        message="¿Estás seguro de que quieres eliminar esta deuda? Esta acción no se puede deshacer."
      />
      <ConfirmDialog
        isOpen={pendingAccount !== null}
        onCancel={() => setPendingAccount(null)}
        onConfirm={async () => {
          const next = pendingAccount || '';
          setPendingAccount(null);
          setAccountId(next);
          if (debtToEdit?.id) {
            try { await updateDebt(debtToEdit.id, { accountId: next || null }); onSuccess(); }
            catch (err) { console.error('No se pudo cambiar la cuenta de la deuda', err); }
          }
        }}
        title={tr('Cambiar cuenta')}
        confirmText="Sí, cambiar"
        message={pendingAccount
          ? `Esta deuda quedará vinculada a ${accName(pendingAccount)}${accountId ? tr(' (antes {a})', { a: accName(accountId) || 'otra cuenta' }) : ''}. Los abonos nuevos usarán esa cuenta; los que ya registraste no cambian.`
          : `Esta deuda quedará sin cuenta vinculada${accountId ? tr(' (antes {a})', { a: accName(accountId) || 'otra cuenta' }) : ''}.`}
      />
      <div
        className={`w-full max-w-md relative z-10 animate-fade-in-up max-h-[95vh] overflow-y-auto p-6 glass-dropdown rounded-3xl t-sq t-dialog`}
        onClick={(e) => e.stopPropagation()}
      >
        <button onClick={onClose} aria-label={tr('Cerrar')} className={`absolute top-4 right-4 transition-colors text-text-secondary hover:text-text-primary t-acc`}>
          <X className="w-5 h-5" />
        </button>

        <h2 className={`font-bold text-xl mb-4 t-title t-wide t-bb`}>
          {isReadOnly ? tr('Detalles de Deuda') : debtToEdit ? title || tr('Editar Deuda') : tr('Nueva Deuda')}
        </h2>

        {isReadOnly && (
          <div className="mb-4 bg-[#00E5A0]/10 border border-[#00E5A0]/20 text-[#00E5A0] text-xs font-semibold py-2 px-3 flex items-center gap-1.5 justify-center tracking-wider">
            ✓ {owedToMe ? tr('PRÉSTAMO TOTALMENTE PAGADO') : tr('CRÉDITO TOTALMENTE LIQUIDADO')} {tr('(HISTORIAL)')}
          </div>
        )}

        <form onSubmit={handleSubmit} data-form-flow className="flex flex-col gap-4">
          {compact && (
            <button type="button" onClick={() => setShowEdit(v => !v)}
                    className="order-3 w-full flex items-center justify-between text-xs font-semibold text-accent">
              <span>{showEdit ? tr('Ocultar datos de la deuda') : tr('Editar datos (tipo, monto, tasa, seguro, cuotas)')}</span>
              <span className={`transition-transform ${showEdit ? 'rotate-180' : ''}`}>▾</span>
            </button>
          )}

          {/* ¿Qué tipo de deuda? */}
          {!isReadOnly && (
            <div data-tour="debt-kind" className={`grid grid-cols-3 gap-2 ${editCls}`} role="radiogroup" aria-label={tr('Tipo de deuda')}>
              {KINDS.map(k => {
                const on = kind === k.id;
                return (
                  <button key={k.id} type="button" role="radio" aria-checked={on} onClick={() => pickKind(k.id)}
                          className={`flex flex-col items-center gap-1 p-2.5 text-center border transition-all active:scale-95 rounded-2xl t-sq ${on
                            ? (k.id === 'preste' ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-400' : 'border-accent bg-accent/10 text-accent')
                            : 'border-glass-border text-text-secondary hover:bg-glass'}`}>
                    <k.icon className="w-5 h-5" />
                    <span className="text-[11px] font-bold leading-tight">{k.label}</span>
                    <span className="text-[9px] opacity-70 leading-tight normal-case">{k.sub}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Dictar la deuda completa */}
          {!debtToEdit && !isReadOnly && (
            <div data-tour="debt-voice"><DictateButton onText={applySpeech} label={tr('Dictar la deuda')}
                           example={kind === 'banco' ? tr('"Crediágil de 700 mil al 28,17 a 60 meses, pago los 15, desembolso el 5 de noviembre"')
                             : kind === 'preste' ? tr('"Le presté 500 mil a Claudia al 2 % mensual"') : tr('"Mi hermana me prestó un millón ayer"')} /></div>
          )}

          {/* Prestaste la plata de un crédito tuyo: copiar sus condiciones */}
          {owedToMe && !debtToEdit && <CopyFromCredit onCopy={copyFrom} />}

          {/* Deuda nueva: llenar con pantallazos de la app del banco (también si la plata salió de un crédito) */}
          {!debtToEdit && !isReadOnly && (
            <div>
              <input ref={shotsRef} type="file" accept="image/*" multiple className="hidden"
                     onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; readShots(fs); }} />
              {aiState === 'loading' && (
                <ReadingOverlay title={tr('Leyendo el crédito')} label="Leyendo las capturas del banco…"
                                onCancel={() => { readId.current++; setAiState('idle'); }} />
              )}
              {(
                <button type="button" data-tour="debt-photo"
                        onClick={() => (getAiKey() ? shotsRef.current?.click() : setAiState('no-key'))}
                        className={`w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold border transition-all active:scale-[0.98] rounded-xl border-accent/40 text-accent bg-accent/5 hover:bg-accent/10 t-sq t-up`}>
                  <Camera className="w-4 h-4" /> {tr('Llenar con pantallazos del banco')}
                </button>
              )}
              {aiState !== 'loading' && (
                <p className={hint}>
                  {aiState === 'no-key'
                    ? <>{tr('Para leer capturas necesitas la IA gratuita.')} <a href="/configuracion" className="text-accent font-semibold underline">{tr('Conéctala en Configuración')}</a>.</>
                    : aiMsg
                      ? <span className={aiState === 'error' ? 'text-red-400' : 'text-text-secondary'}>{aiMsg}</span>
                      : isBank ? tr('Puedes elegir varias (detalle, tasa, desembolso). Los números del crédito no se necesitan.')
                        : tr('Si la plata salió de un crédito, sube los pantallazos de ese crédito y queda igual, con el seguro.')}
                </p>
              )}
            </div>
          )}

          {/* Quién / nombre */}
          <div className={editCls}>
            <label className={labelCls}>{who}</label>
            <input autoComplete="off" type="text" required disabled={isReadOnly} value={title} onChange={(e) => setTitle(e.target.value)}
                   className={inputCls} placeholder={whoPh} />
          </div>

          {/* Valor y fecha (en un crédito existente la fecha queda siempre a la vista, más abajo) */}
          <div data-tour="debt-amount" className={`grid grid-cols-2 gap-2 ${editCls}`}>
            <div className={compact ? 'col-span-2' : ''}>
              <label className={labelCls}>{isBank ? tr('Valor desembolsado') : owedToMe ? tr('¿Cuánto le prestaste?') : tr('¿Cuánto te prestó?')}</label>
              <CalcAmountInput required disabled={isReadOnly} value={totalAmount} label={isBank ? tr('Valor desembolsado') : tr('Monto')}
                     onType={(raw) => { const v = decimal(raw); if (v !== null) setTotalAmount(v); }} onValue={(n) => setTotalAmount(n ? String(n) : '')} toNum={(v) => parseFloat(v) || 0}
                     className={inputCls} placeholder="0" />
            </div>
            {!compact && (
              <div>
                <label className={labelCls}>{isBank ? tr('Fecha de desembolso') : tr('Fecha del préstamo')}</label>
                <DateInput autoComplete="off" required disabled={isReadOnly} value={debtDate} onChange={(e) => setDebtDate(e.target.value)} className={dateCls} />
              </div>
            )}
          </div>

          {/* Tasa y plazo / lo que ya se pagó */}
          <div data-tour="debt-rate" className={`grid grid-cols-2 gap-2 ${editCls}`}>
            <div>
              <label className={labelCls} title={isBank ? tr('Tasa Efectiva Anual') : ''}>
                {isBank ? tr('Tasa Efectiva Anual (%)') : tr('Interés (opcional)')}
              </label>
              <input autoComplete="off" type="text" inputMode="decimal" disabled={isReadOnly} value={interestRate}
                     onChange={(e) => { const v = decimal(e.target.value); if (v !== null) setInterestRate(v); }}
                     className={inputCls} placeholder={isBank ? tr('Ej. 28,17') : rateUnit === 'mensual' ? tr('Ej. 2') : tr('Ej. 26,8')} />
              {!isBank && !isReadOnly && (
                <div className="flex gap-1 mt-1">
                  <button type="button" onClick={() => setRateUnit('mensual')} className={chip(rateUnit === 'mensual')}>{tr('% al mes')}</button>
                  <button type="button" onClick={() => setRateUnit('ea')} className={chip(rateUnit === 'ea')}>{tr('% E.A.')}</button>
                </div>
              )}
              {!isBank && rateUnit === 'mensual' && typedRate > 0 && (
                <p className={hint}>Equivale a {round2(toEA(typedRate)).toLocaleString(currentLocale())} % E.A.</p>
              )}
            </div>
            {isBank ? (
              <div>
                <label className={labelCls}>{tr('Plazo (meses)')}</label>
                <input autoComplete="off" type="text" inputMode="numeric" disabled={isReadOnly} value={termMonths}
                       onChange={(e) => setTermMonths(onlyNum(e.target.value))} className={inputCls} placeholder="60" />
              </div>
            ) : (
              <div>
                <label className={labelCls}>{owedToMe ? tr('Ya te pagó') : tr('Ya le pagaste')}</label>
                <CalcAmountInput disabled={isReadOnly || !!debtToEdit} value={paidAmount} label={owedToMe ? tr('Ya te pagó') : tr('Ya le pagaste')}
                       onType={(raw) => { const v = decimal(raw); if (v !== null) setPaidAmount(v); }} onValue={(n) => setPaidAmount(n ? String(n) : '')} toNum={(v) => parseFloat(v) || 0}
                       className={inputCls} placeholder="0" />
                {!!debtToEdit && <p className={hint}>{tr('Los pagos se registran como abonos.')}</p>}
              </div>
            )}
          </div>

          {/* Crédito de banco: día de pago, capital vigente, seguro y cuota */}
          {isBank && !isReadOnly && (
            <BankFields editing={!!debtToEdit} editCls={editCls} paymentDay={paymentDay} setPaymentDay={setPaymentDay}
                        capitalNow={capitalNow} setCapitalNow={setCapitalNow} totalAmount={totalAmount} installment={installment}
                        setInstallment={setInstallment} suggested={suggested} insMonth={insMonth} insurance={insuranceBlock} />
          )}

          {/* Entre personas: seguro (plegado) */}
          {!isBank && !isReadOnly && (
            <div className={editCls}>
              {showInsurance ? insuranceBlock : (
                <button type="button" onClick={() => setShowInsurance(true)} className="text-xs text-accent font-semibold">
                  + Tiene seguro (como un crédito de banco)
                </button>
              )}
            </div>
          )}

          {/* Entre personas: cuotas opcionales */}
          {!isBank && !isReadOnly && (
            <PeopleInstallments editCls={editCls} owedToMe={owedToMe} showPlan={showPlan} setShowPlan={setShowPlan}
                                termMonths={termMonths} setTermMonths={setTermMonths} paymentDay={paymentDay} setPaymentDay={setPaymentDay}
                                installment={installment} setInstallment={setInstallment} suggested={suggested} />
          )}

          {/* Al editar, la fecha del desembolso queda siempre a la vista (de ella dependen intereses, seguro y la primera cuota) */}
          {compact && (
            <div className="order-2 flex items-center justify-between gap-3">
              <label htmlFor="debt-date" className={`t-muted text-xs font-medium`}>
                {isBank ? tr('Fecha de desembolso') : tr('Fecha del préstamo')}
              </label>
              <DateInput autoComplete="off" id="debt-date" required value={debtDate} onChange={(e) => setDebtDate(e.target.value)}
                     className={`${dateCls} !w-auto !py-1.5 text-xs`} />
            </div>
          )}

          {activeAccounts.length > 0 && !isReadOnly && (
            <DebtAccountPicker compact={compact} owedToMe={owedToMe} isBank={isBank} activeAccounts={activeAccounts} accountId={accountId}
                               onPick={(id) => { if (debtToEdit?.id) setPendingAccount(id); else setAccountId(id); }} />
          )}

          {/* Resumen con las mismas palabras del banco */}
          {debtToEdit && (
            <DebtSummary debt={debtToEdit} isReadOnly={isReadOnly} owedToMe={owedToMe} isBank={isBank} compact={compact} linkedName={linked?.name} />
          )}

          {debtToEdit && !isReadOnly && (
            <AbonoBox owedToMe={owedToMe} abono={abono} setAbono={setAbono} abonoDate={abonoDate} setAbonoDate={setAbonoDate}
                      activeAccounts={activeAccounts} abonoAcc={abonoAcc} setAbonoAccount={setAbonoAccount} />
          )}

          <div className={editCls}>
            <label className={labelCls}>{tr('Nota (opcional)')}</label>
            <textarea disabled={isReadOnly} value={description} onChange={(e) => setDescription(e.target.value)}
                      className={`${inputCls} resize-none h-16`}
                      placeholder={isBank ? tr('Ej. Para pagar la moto') : tr('Ej. Se lo presté para el arriendo')} />
          </div>

          {debtToEdit && <PaymentHistory debt={debtToEdit} compact={compact} />}

          <div className={`${compact ? 'order-6' : ''} pt-2 space-y-2`}>
            {isReadOnly ? (
              <button type="button" onClick={onClose}
                      className={`w-full font-bold py-3.5 hover:opacity-90 active:scale-[0.98] transition-all text-sm rounded-xl bg-gradient-to-r from-accent to-accent-dim t-on-accent t-sq t-tint t-edge t-acc t-up t-widest`}>
                {tr('Volver / Aceptar')}
              </button>
            ) : (
              <button type="submit" data-tour="debt-save" disabled={loading || aiState === 'loading'}
                      className={`w-full font-bold py-3.5 hover:opacity-90 active:scale-[0.98] transition-all disabled:opacity-50 text-sm rounded-xl bg-gradient-to-r from-accent to-accent-dim t-on-accent t-sq t-tint t-edge t-acc t-up t-widest`}>
                {loading ? tr('Guardando...') : debtToEdit ? tr('Guardar cambios') : isBank ? tr('Guardar crédito') : owedToMe ? tr('Guardar préstamo') : tr('Guardar deuda')}
              </button>
            )}
            {debtToEdit && (
              <button type="button" onClick={() => setShowConfirmDelete(true)} disabled={loading}
                      className={`w-full font-bold py-3.5 transition-all active:scale-[0.98] disabled:opacity-50 text-sm rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 hover:bg-red-500/20 t-sq t-up t-wide`}>
                {tr('Eliminar deuda')}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
