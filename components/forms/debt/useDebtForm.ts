import { useEffect, useRef, useState } from 'react';
import type { Debt } from '@/lib/firestore';
import { getLocalDateString } from '@/lib/dateUtils';
import { insuranceRateFromAccrued, readDebtWithAi } from '@/lib/aiAssist';
import { parseDebtSpeech } from '@/lib/formDictation';
import { currentLocale, tr } from '@/lib/i18n';
import { Kind, KINDS, kindOf, round2, toMonthly } from './debtUtils';

// Datos del formulario de deudas y lo que los llena: abrir una deuda para editar, copiar de un crédito,
// dictado y pantallazos del banco (con la IA). El seguro de "lo que va hoy" se calcula aquí.
export function useDebtForm({ debtToEdit, initialAbono, initialShots }: {
  debtToEdit?: Debt | null;
  initialAbono?: number | null;
  initialShots?: File[] | null;
}) {
  const [kind, setKind] = useState<Kind>('banco');
  const [title, setTitle] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [capitalNow, setCapitalNow] = useState(''); // crédito nuevo: capital vigente (lo que falta)
  const [interestRate, setInterestRate] = useState('');
  // Entre personas se suele hablar de "% mensual"; los bancos dan la E.A.
  const [rateUnit, setRateUnit] = useState<'ea' | 'mensual'>('ea');
  const [description, setDescription] = useState('');
  const [abono, setAbono] = useState(initialAbono ? String(initialAbono) : '');
  const [insurance, setInsurance] = useState('');
  // Seguro: % mensual del saldo, valor fijo al mes, o "lo que va hoy" (FLOWI saca el % solo)
  const [insuranceMode, setInsuranceMode] = useState<'fijo' | 'pct' | 'va'>('va');
  // Entre personas el seguro va plegado (la mayoría no tiene); se abre si es la misma de un crédito
  const [showInsurance, setShowInsurance] = useState(false);
  const [installment, setInstallment] = useState('');
  const [termMonths, setTermMonths] = useState('');
  const [paymentDay, setPaymentDay] = useState('');
  const [showPlan, setShowPlan] = useState(false);
  const [abonoDate, setAbonoDate] = useState(getLocalDateString());
  const [debtDate, setDebtDate] = useState(getLocalDateString());

  // Llenar con pantallazos del banco
  const shotsRef = useRef<HTMLInputElement>(null);
  const [aiState, setAiState] = useState<'idle' | 'loading' | 'done' | 'no-key' | 'error'>('idle');
  const [aiMsg, setAiMsg] = useState('');
  const readId = useRef(0); // al cancelar la lectura, la respuesta que llegue después se ignora

  const isBank = kind === 'banco';
  const owedToMe = kind === 'preste';

  // Capturas que llegaron de otro formulario: se leen de una vez como crédito de banco
  useEffect(() => {
    if (initialShots?.length && !debtToEdit) { setKind('banco'); readShots(initialShots); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!debtToEdit) return;
    const k = kindOf(debtToEdit);
    setKind(k);
    setTitle(debtToEdit.title);
    setTotalAmount(debtToEdit.totalAmount.toString());
    setPaidAmount(debtToEdit.paidAmount.toString());
    const ea = debtToEdit.interestRate || 0;
    if (k !== 'banco' && ea > 0) { setRateUnit('mensual'); setInterestRate(String(round2(toMonthly(ea)))); }
    else { setRateUnit('ea'); setInterestRate(ea ? String(ea) : ''); }
    setDescription(debtToEdit.description || '');
    if (!debtToEdit.monthlyInsurance && debtToEdit.insuranceRate) {
      setInsuranceMode('pct');
      setInsurance(String(debtToEdit.insuranceRate));
    } else if (debtToEdit.monthlyInsurance) {
      setInsuranceMode('fijo');
      setInsurance(String(debtToEdit.monthlyInsurance));
    } else {
      setInsuranceMode('va');
      setInsurance('');
    }
    setShowInsurance(!!(debtToEdit.monthlyInsurance || debtToEdit.insuranceRate));
    setInstallment(debtToEdit.installment ? String(debtToEdit.installment) : '');
    setTermMonths(debtToEdit.termMonths ? String(debtToEdit.termMonths) : '');
    setPaymentDay(debtToEdit.paymentDay ? String(debtToEdit.paymentDay) : '');
    setShowPlan(!!(debtToEdit.installment || debtToEdit.paymentDay || debtToEdit.termMonths));
    if (debtToEdit.createdAt) {
      const d = debtToEdit.createdAt instanceof Date ? debtToEdit.createdAt : new Date();
      setDebtDate(getLocalDateString(d));
    }
  }, [debtToEdit]);

  const copyFrom = (d: Debt) => {
    const created = d.createdAt instanceof Date ? d.createdAt : null;
    setTotalAmount(String(d.totalAmount));
    if (created) setDebtDate(getLocalDateString(created));
    setRateUnit('ea');
    setInterestRate(d.interestRate ? String(d.interestRate) : '');
    setTermMonths(d.termMonths ? String(d.termMonths) : '');
    setPaymentDay(d.paymentDay ? String(d.paymentDay) : '');
    setInstallment(d.installment ? String(d.installment) : '');
    if (d.insuranceRate) { setInsuranceMode('pct'); setInsurance(String(d.insuranceRate)); setShowInsurance(true); }
    else if (d.monthlyInsurance) { setInsuranceMode('fijo'); setInsurance(String(d.monthlyInsurance)); setShowInsurance(true); }
    if (d.installment || d.paymentDay || d.termMonths) setShowPlan(true);
    if (!description) setDescription(tr('Con la plata de mi crédito {a}', { a: d.title }));
    setAiMsg('');
  };

  // Dictado: "Crediágil de 700 mil al 28,17 a 60 meses, pago los 15" o "le presté 500 mil a Claudia"
  const applySpeech = (text: string) => {
    const list = (xs: unknown[]) => { const f = xs.filter((x): x is string => typeof x === 'string' && !!x); return f.length ? tr('Llené: {a}. Revisa antes de guardar.', { a: f.join(', ') }) : tr('No entendí los datos. Prueba con el ejemplo o escríbelos.'); };
    const d = parseDebtSpeech(text);
    const k = d.kind || kind;
    if (d.kind) pickKind(d.kind);
    if (d.title) setTitle(d.title);
    if (d.amount) setTotalAmount(String(d.amount));
    if (d.date) setDebtDate(d.date);
    if (d.rate) { setInterestRate(String(d.rate)); setRateUnit(d.rateUnit || (k === 'banco' ? 'ea' : 'mensual')); }
    if (d.termMonths) setTermMonths(String(d.termMonths));
    if (d.paymentDay) setPaymentDay(String(d.paymentDay));
    if (d.installment) setInstallment(String(d.installment));
    if (d.insurance) { setInsuranceMode('va'); setInsurance(String(d.insurance)); setShowInsurance(true); }
    if (d.paid) {
      if (k === 'banco' && d.amount) setCapitalNow(String(Math.max(0, d.amount - d.paid)));
      else setPaidAmount(String(d.paid));
    }
    if (k !== 'banco' && (d.termMonths || d.paymentDay || d.installment)) setShowPlan(true);
    return list([
      d.kind && KINDS.find(x => x.id === d.kind)?.label.toLowerCase(), d.title && `"${d.title}"`, d.amount && tr('monto'),
      d.date && tr('fecha'), d.rate && tr('tasa'), d.termMonths && tr('plazo'), d.paymentDay && tr('día de pago'),
      d.installment && tr('cuota'), d.insurance && tr('seguro'), d.paid && tr('lo pagado'),
    ]);
  };

  const pickKind = (k: Kind) => {
    setKind(k);
    if (!debtToEdit && !interestRate) setRateUnit(k === 'banco' ? 'ea' : 'mensual');
  };

  // ── Pantallazos del banco → datos del crédito ──
  async function readShots(files: File[]) {
    if (!files.length) return;
    setAiState('loading');
    setAiMsg('');
    const id = ++readId.current;
    const r = await readDebtWithAi(files);
    if (id !== readId.current) return;
    if (!r.ok) {
      setAiState(r.reason === 'no-key' ? 'no-key' : 'error');
      setAiMsg(r.reason === 'unreadable' ? tr('No pude leer los datos del crédito. Prueba con capturas donde se vean el valor desembolsado, la tasa y las fechas.')
        : r.reason === 'no-model' ? tr('Ahora no hay un modelo gratuito que lea imágenes. Inténtalo más tarde.')
        : tr('La IA no respondió a tiempo. Revisa tu conexión e inténtalo de nuevo.'));
      return;
    }
    const d = r.data;
    setRateUnit('ea');
    if (d.title && kind === 'banco') setTitle(d.title);
    if (d.amount) setTotalAmount(String(d.amount));
    if (d.disbursementDate) setDebtDate(d.disbursementDate);
    if (d.rateEA) setInterestRate(String(d.rateEA));
    if (d.termMonths) setTermMonths(String(d.termMonths));
    if (d.paymentDay) setPaymentDay(String(d.paymentDay));
    if (d.installment) setInstallment(String(d.installment));
    const capital = d.capitalNow ?? d.amount;
    if (d.capitalNow && d.amount && d.capitalNow < d.amount) setCapitalNow(String(d.capitalNow));
    // Seguro: si el crédito no tiene pagos, se saca el % con lo que el banco ya cobró desde el desembolso
    let insMsg = '';
    const noPaymentsYet = !d.capitalNow || !d.amount || d.capitalNow >= d.amount;
    const pct = d.insuranceAccrued && capital && d.disbursementDate && noPaymentsYet
      ? insuranceRateFromAccrued(d.insuranceAccrued, capital, d.disbursementDate) : null;
    if (pct) {
      setInsuranceMode('pct');
      setInsurance(String(pct));
      setShowInsurance(true);
      insMsg = ` El seguro sale en ${pct.toLocaleString(currentLocale())} % mensual del saldo.`;
    } else if (d.insuranceMonthly) {
      setInsuranceMode('fijo');
      setInsurance(String(d.insuranceMonthly));
      setShowInsurance(true);
    }
    if (kind !== 'banco' && (d.installment || d.paymentDay || d.termMonths)) setShowPlan(true);
    setAiState('done');
    setAiMsg(tr('Listo: llené {a} datos.{b} Revísalos antes de guardar.', { a: r.found, b: insMsg }));
  }

  // Capital sobre el que se cobra el seguro y % que sale de "lo que va hoy"
  const capitalBase = () => {
    const total = parseFloat(totalAmount) || 0;
    if (!debtToEdit && isBank) { const cap = parseFloat(capitalNow); return cap > 0 && cap < total ? cap : total; }
    return Math.max(0, total - (parseFloat(paidAmount) || 0));
  };
  function insuranceFromAccruedNow(): number | null {
    const accrued = parseFloat(insurance.replace(/\./g, '').replace(',', '.'));
    return accrued > 0 ? insuranceRateFromAccrued(accrued, capitalBase(), debtDate) : null;
  }

  return {
    kind, setKind, title, setTitle, totalAmount, setTotalAmount,
    paidAmount, setPaidAmount, capitalNow, setCapitalNow, interestRate, setInterestRate,
    rateUnit, setRateUnit, description, setDescription, abono, setAbono,
    insurance, setInsurance, insuranceMode, setInsuranceMode, showInsurance, setShowInsurance,
    installment, setInstallment, termMonths, setTermMonths, paymentDay, setPaymentDay,
    showPlan, setShowPlan, abonoDate, setAbonoDate, debtDate, setDebtDate,
    shotsRef, aiState, setAiState, aiMsg, readId, isBank,
    owedToMe, copyFrom, applySpeech, pickKind, readShots, insuranceFromAccruedNow,
  };
}
