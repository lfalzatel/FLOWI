import type { Transaction } from '@/lib/firestore';
import { isFixedExpenseCategory } from '@/lib/firestore';
import { isBusinessCategory } from '@/lib/business';
import { itemsCheck } from '@/lib/receiptItems';
import { equalShares } from '@/lib/shared';
import { getLocalDateString } from '@/lib/dateUtils';
import type { SharedDraft } from '@/components/forms/SharedExpenseEditor';
import type { SaleCostDraft } from '@/components/forms/SaleCostsEditor';
import type { ExpenseDraft } from '@/lib/drafts';
import type { ForeignDraft } from './ForeignAmountBox';
import type { PhotoDraft } from './ReceiptPhotoField';

// Número para un campo que se lee con parseRate: coma decimal y siempre con `d` decimales ("4123,45")
function fmtNum(n: number, d: number): string {
  return n.toFixed(d).replace('.', ',').replace(/,0+$/, '');
}

// Hora local "HH:MM"
export function toTimeString(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Lo que muestra el formulario al editar un movimiento guardado, y cómo estaba (base) para saber si se cambió algo
export function editValues(tx: Transaction, allTx: Transaction[], date: string, time: string) {
  const sid = tx.type === 'ingreso' ? tx.saleId : undefined;
  const saleCosts: SaleCostDraft[] = sid ? allTx.filter(x => x.type === 'gasto' && x.saleId === sid && x.id)
    .map(x => ({ id: x.id, category: x.category, amount: String(x.amount) })) : [];
  const sh = tx.type === 'gasto' ? tx.shared : null;
  // Si pagaste tú, en Monto va el total; tu parte se calcula
  const amount = sh ? String(sh.paidByMe ? sh.total : tx.amount) : tx.amount.toString();
  let shared: SharedDraft | null = null;
  if (sh) {
    const eq = equalShares(sh.total, sh.people.length);
    const equal = sh.paidByMe && sh.people.every((p, i) => p.amount === eq[i]);
    shared = { paidByMe: sh.paidByMe, equal, people: sh.people.map(p => ({ name: p.name, amount: String(p.amount), settledAt: p.settledAt ?? null, payments: p.payments, absorbed: p.absorbed, friendUid: p.friendUid ?? null })) };
  }
  const isFixed = tx.isFixed !== undefined ? tx.isFixed : isFixedExpenseCategory(tx.category);
  let d0 = date, t0 = time;
  if (tx.date) {
    const d = tx.date instanceof Date ? tx.date : tx.date.toDate();
    d0 = getLocalDateString(d); t0 = toTimeString(d);
  }
  const base: ExpenseDraft = {
    type: tx.type, amount, description: tx.description || '', category: tx.category,
    merchant: tx.merchant || '', paymentMethod: tx.paymentMethod || '', isFixed, date: d0, time: t0,
  } as ExpenseDraft;
  return {
    type: tx.type, amount, description: tx.description || '', category: tx.category, merchant: tx.merchant || '',
    items: tx.items, saleCosts, shared,
    autoSum: !!tx.items?.length && itemsCheck(tx.items, tx.amount).ok,
    paymentMethod: tx.paymentMethod || '', isFixed,
    isBusiness: tx.business ?? isBusinessCategory(tx.category, tx.type),
    date: d0, time: t0, base,
    // Pagado en otra moneda: la tasa guardada es la que se usó
    photo: tx.photoId ? { id: tx.photoId, image: null, changed: false } as PhotoDraft : null,
    foreign: tx.original ? { currency: tx.original.currency, amount: fmtNum(tx.original.amount, 2), rate: fmtNum(tx.original.rate, tx.original.rate < 10 ? 4 : 2) } as ForeignDraft : null,
  };
}
