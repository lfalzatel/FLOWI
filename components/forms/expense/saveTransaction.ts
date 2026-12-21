import { addExpense, updateExpense, deleteExpense, isFixedExpenseCategory, Transaction } from '@/lib/firestore';
import { isBusinessCategory } from '@/lib/business';
import { ReceiptItem, cleanItems, groupByCategory, splitTotal, partDescription } from '@/lib/receiptItems';
import type { SharedInfo } from '@/lib/shared';
import type { OriginalAmount } from '@/lib/fx';
import { costLabel, SaleCostDraft } from '@/components/forms/SaleCostsEditor';

// Lo que se guarda de un gasto o ingreso del formulario (AddExpenseModal)
export function buildTxData({ userId, type, amount, description, category, merchant, paymentMethod, date, time, isFixed, isBusiness, bizId, transactionToEdit, sharedInfo, countBeforeId, original, photoId, householdId }: {
  userId: string;
  type: 'gasto' | 'ingreso';
  amount: number;          // con compartido, solo tu parte
  description: string;
  category: string;
  merchant: string;
  paymentMethod: string;
  date: string;            // AAAA-MM-DD
  time: string;            // HH:MM
  isFixed: boolean;
  isBusiness: boolean;
  bizId?: string;
  transactionToEdit?: Transaction;
  sharedInfo: SharedInfo | null;
  countBeforeId?: string;  // cuenta cuyo saldo sí se mueve aunque el gasto sea de antes de crearla
  original?: OriginalAmount | null; // pagado en otra moneda
  photoId?: string | null;          // foto de la factura (lib/receiptPhoto.ts)
  householdId?: string | null;      // gasto del hogar (lib/households.ts)
}) {
  const finalCategory = category.trim() || 'Otros';
  const finalMerchant = type === 'gasto' ? merchant.trim() : '';

  // Fecha y hora elegidas; los segundos se conservan para mantener el orden dentro del mismo minuto
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = (time || '12:00').split(':').map(Number);
  const originalDate = transactionToEdit?.date instanceof Date ? transactionToEdit.date : transactionToEdit?.date?.toDate();
  const seconds = originalDate ? originalDate.getSeconds() : new Date().getSeconds();
  const finalDate = new Date(year, month - 1, day, hours, minutes, seconds);

  // Al editar se envía null para poder borrar un comercio o medio de pago anterior
  const extras = transactionToEdit
    ? { merchant: finalMerchant || null, paymentMethod: paymentMethod || null }
    : { ...(finalMerchant ? { merchant: finalMerchant } : {}), ...(paymentMethod ? { paymentMethod } : {}) };

  const data = {
    userId,
    type,
    amount,
    description,
    category: finalCategory,
    date: finalDate,
    ...extras,
    ...(type === 'gasto' ? { isFixed } : {}),
    business: isBusiness,
    ...(isBusiness && bizId && !transactionToEdit?.bizId ? { bizId } : {}),
    ...(countBeforeId ? { countBefore: countBeforeId } : transactionToEdit?.countBefore ? { countBefore: null } : {}),
    // Al editar se envía null para quitar un compartido anterior
    ...(sharedInfo ? { shared: sharedInfo } : transactionToEdit?.shared ? { shared: null } : {}),
    // Valor en otra moneda; al editar se envía null para quitarlo
    ...(original ? { original } : transactionToEdit?.original ? { original: null } : {}),
    ...(photoId ? { photoId } : transactionToEdit?.photoId ? { photoId: null } : {}),
    ...(householdId && sharedInfo ? { householdId } : transactionToEdit?.householdId ? { householdId: null } : {}),
  };

  return { data, finalCategory, finalMerchant, finalDate };
}

// Guarda el movimiento: compra de varias categorías repartida en varios gastos, venta del negocio
// con sus costos (mismo saleId) o un solo gasto/ingreso
export async function saveTransaction({ data, userId, type, items, split, sharedInfo, description, finalMerchant, finalCategory, finalDate, numericAmount, transactionToEdit, transactions, isBusiness, saleCosts, bizId, paymentMethod }: {
  data: ReturnType<typeof buildTxData>['data'];
  userId: string;
  type: 'gasto' | 'ingreso';
  items?: ReceiptItem[];
  split: boolean;
  sharedInfo: SharedInfo | null;
  description: string;
  finalMerchant: string;
  finalCategory: string;
  finalDate: Date;
  numericAmount: number;
  transactionToEdit?: Transaction;
  transactions: Transaction[];
  isBusiness: boolean;
  saleCosts: SaleCostDraft[];
  bizId?: string;
  paymentMethod: string;
}) {
  const saved = type === 'gasto' && items ? cleanItems(items) : [];
  const groups = saved.length ? groupByCategory(saved, finalCategory) : [];
  if (groups.length > 1 && split && !sharedInfo) {
    // Compra repartida: un gasto por categoría, con sus productos, que juntos suman lo pagado
    const amounts = splitTotal(groups, numericAmount);
    const receiptId = transactionToEdit?.receiptId || `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    // El valor en otra moneda es de toda la compra, no de cada parte: no se copia a las partes
    const { original: _orig, ...base } = data as typeof data & { original?: unknown };
    const parts = groups.map((g, i) => ({
      ...base,
      ...(i === 0 && transactionToEdit?.original ? { original: null } : {}),
      amount: amounts[i],
      category: g.category,
      description: partDescription(description.trim() || finalMerchant || 'Compra', g),
      date: new Date(finalDate.getTime() + i * 1000),
      isFixed: isFixedExpenseCategory(g.category),
      business: isBusinessCategory(g.category, 'gasto'),
      items: g.items,
      receiptId,
    }));
    if (transactionToEdit?.id) {
      await updateExpense(transactionToEdit.id, parts[0]);
      for (const p of parts.slice(1)) await addExpense(p);
    } else {
      for (const p of parts) await addExpense(p);
    }
  } else {
    // Venta del negocio con costos: todos llevan el mismo saleId
    const parseCost = (v: string) => Number(v.replace(/\./g, '').replace(',', '.')) || 0;
    const costRows = type === 'ingreso' && isBusiness ? saleCosts.filter(c => parseCost(c.amount) > 0) : [];
    const prevCostIds = type === 'ingreso' && transactionToEdit?.saleId
      ? transactions.filter(x => x.type === 'gasto' && x.saleId === transactionToEdit.saleId && x.id).map(x => x.id!) : [];
    const saleId = costRows.length || prevCostIds.length
      ? transactionToEdit?.saleId || `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` : undefined;
    const withSale = saleId ? { saleId } : {};
    if (transactionToEdit?.id) {
      await updateExpense(transactionToEdit.id, { ...data, ...withSale, ...(items ? { items: saved } : {}) });
    } else {
      await addExpense({ ...data, ...withSale, ...(saved.length ? { items: saved } : {}) });
    }
    if (saleId) {
      const what = description.trim() || finalCategory;
      for (const c of costRows) {
        const cost = {
          userId, type: 'gasto' as const, amount: parseCost(c.amount), category: c.category,
          description: `${costLabel(c.category)} · ${what}`, date: finalDate, business: true, isFixed: false, saleId,
          ...((bizId || transactionToEdit?.bizId) ? { bizId: bizId || transactionToEdit?.bizId } : {}),
          ...(paymentMethod ? { paymentMethod } : {}),
        };
        if (c.id) await updateExpense(c.id, cost); else await addExpense(cost);
      }
      // Costos que se quitaron de la venta
      for (const id of prevCostIds) if (!costRows.some(c => c.id === id)) await deleteExpense(id);
    }
  }
}
