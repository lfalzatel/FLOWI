import { addDebt, updateDebt, addExpense, calculateDebtInterest, Debt } from '@/lib/firestore';
import { triggerPowerAnimation } from '@/components/dashboard/PowerAnimation';
import { tr } from '@/lib/i18n';
import { round2, toEA } from './debtUtils';

// Guarda la deuda del formulario: nueva, cambios, o un abono (que además queda como gasto o ingreso).
// La animación y el cierre van antes de escribir (respuesta inmediata).
export async function saveDebt({ userId, debtToEdit, isBank, owedToMe, title, description, totalAmount, paidAmount, capitalNow, interestRate, rateUnit, paymentDay, installment, termMonths, showInsurance, insuranceMode, insurance, insVa, accountId, debtDate, abono, abonoDate, abonoAcc, onClose }: {
  userId: string;
  debtToEdit?: Debt | null;
  isBank: boolean;
  owedToMe: boolean;
  title: string;
  description: string;
  totalAmount: string;
  paidAmount: string;
  capitalNow: string;
  interestRate: string;
  rateUnit: 'ea' | 'mensual';
  paymentDay: string;
  installment: string;
  termMonths: string;
  showInsurance: boolean;
  insuranceMode: 'fijo' | 'pct' | 'va';
  insurance: string;
  insVa: number | null;   // % del seguro que sale de "lo que va hoy"
  accountId: string;
  debtDate: string;
  abono: string;
  abonoDate: string;
  abonoAcc: string;       // cuenta de la que sale (o a la que entra) el abono
  onClose: () => void;
}) {
  const total = parseFloat(totalAmount);
  let paid = parseFloat(paidAmount) || 0;
  // Crédito nuevo: lo pagado es la diferencia entre lo desembolsado y el capital vigente
  if (!debtToEdit && isBank) {
    const cap = parseFloat(capitalNow);
    paid = cap > 0 && cap < total ? total - cap : 0;
  }
  const typed = interestRate ? parseFloat(interestRate) : 0;
  const rate = typed > 0 ? round2(rateUnit === 'mensual' ? toEA(typed) : typed) : 0;
  const day = Math.min(31, Math.max(0, parseInt(paymentDay) || 0));
  const withIns = isBank || showInsurance;
  const insPct = insuranceMode === 'pct' ? (parseFloat(insurance.replace(',', '.')) || null)
    : insuranceMode === 'va' ? insVa : null;
  const plan = {
    direction: (owedToMe ? 'me_deben' : 'debo') as 'debo' | 'me_deben',
    debtKind: (isBank ? 'banco' : 'persona') as 'banco' | 'persona',
    monthlyInsurance: withIns && insuranceMode === 'fijo' ? (parseInt(insurance) || null) : null,
    insuranceRate: withIns ? insPct : null,
    installment: parseInt(installment) || null,
    termMonths: parseInt(termMonths) || null,
    paymentDay: day || null,
    accountId: accountId || null,
  };
  // Con intereses, la deuda queda saldada cuando lo abonado cubre capital + intereses causados
  const owedExtra = debtToEdit ? calculateDebtInterest(debtToEdit).accumulatedInterest : 0;

  const atTime = (ymd: string) => {
    const [year, month, d] = ymd.split('-').map(Number);
    if (ymd === new Date().toLocaleDateString('sv-SE')) {
      const now = new Date();
      return new Date(year, month - 1, d, now.getHours(), now.getMinutes(), now.getSeconds());
    }
    return new Date(year, month - 1, d, 12, 0, 0);
  };
  const finalDebtDate = atTime(debtDate);

  if (debtToEdit && abono) {
    const abonoAmount = parseFloat(abono);
    paid += abonoAmount;
    const finalDate = atTime(abonoDate);
    const newPayment = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2),
      amount: abonoAmount,
      date: finalDate,
      description: owedToMe ? tr('Abono de: {a}', { a: title }) : tr('Abono a: {a}', { a: title }),
    };
    const status = paid >= total + owedExtra ? 'paid' : 'pending';

    triggerPowerAnimation(abonoAmount, 'abono');
    onClose();

    await addExpense({
      userId,
      type: owedToMe ? 'ingreso' : 'gasto',
      // Fiado de Mi negocio: el abono es una venta del negocio (lib/bizCredit.ts)
      category: (debtToEdit as any).bizId ? 'Abono de cliente' : owedToMe ? 'Préstamo devuelto' : 'Deudas',
      amount: abonoAmount,
      description: newPayment.description,
      date: finalDate,
      ...((debtToEdit as any).bizId ? { business: true, bizId: (debtToEdit as any).bizId } : {}),
      ...(abonoAcc ? { accountId: abonoAcc } : {}),
    });
    await updateDebt(debtToEdit.id!, {
      title, totalAmount: total, paidAmount: paid, status, interestRate: rate, ...plan, description,
      createdAt: finalDebtDate,
      payments: [...(debtToEdit.payments || []), newPayment],
    });
  } else {
    const status = paid >= total + owedExtra ? 'paid' : 'pending';
    triggerPowerAnimation(total, debtToEdit?.id ? 'edicion' : 'gasto');
    onClose();
    if (debtToEdit && debtToEdit.id) {
      await updateDebt(debtToEdit.id, {
        title, totalAmount: total, paidAmount: paid, status, interestRate: rate, ...plan, description, createdAt: finalDebtDate,
      });
    } else {
      await addDebt({
        userId, title, totalAmount: total, paidAmount: paid, status, interestRate: rate, ...plan, description,
        createdAt: finalDebtDate, payments: [],
      });
    }
  }
}
