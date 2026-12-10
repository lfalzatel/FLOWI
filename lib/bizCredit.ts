// Mi negocio › Clientes que me deben (ventas fiadas). La mayoría de clientes no usa FLOWI: se anotan con
// su nombre y celular. Cada fiado es una deuda "me_deben" (fl_debts) con bizId, sus productos y el celular.
//
// Cuentas sin duplicar: la venta fiada NO entra como ingreso al venderla; cada abono sí entra, como
// "Abono de cliente" del negocio, el día que se recibe (así la plata de tus cuentas cuadra). Lo que se
// le vendió a crédito sí cuenta en "Lo que te deja cada producto" (por sus saleItems).
import { addDebt, addExpense, updateDebt, type Debt } from '@/lib/firestore';
import type { SaleItem } from '@/lib/bizProducts';

export const ABONO_CATEGORY = 'Abono de cliente';

export interface CreditDebt extends Debt {
  bizId?: string;
  customerPhone?: string | null;
  saleItems?: SaleItem[];
  delivery?: import('./bizDelivery').Delivery | null; // venta fiada que hay que entregar
}

export const debtLeft = (d: Pick<Debt, 'totalAmount' | 'paidAmount'>) => Math.max(0, (d.totalAmount || 0) - (d.paidAmount || 0));

const payId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));

/** Venta fiada: queda la deuda del cliente; si dio algo de una vez, ese abono entra como ingreso. */
export async function registerCreditSale(p: {
  userId: string; bizId: string; customer: string; phone?: string; total: number; first?: number;
  items: SaleItem[]; description: string; accountId?: string | null; accountName?: string | null;
  delivery?: import('./bizDelivery').Delivery;
}) {
  const first = Math.min(Math.max(0, p.first || 0), p.total);
  const now = new Date();
  const payments = first > 0 ? [{ id: payId(), amount: first, date: now, description: 'Abono inicial' }] : [];
  const debt = await addDebt({
    userId: p.userId, title: p.customer.trim().slice(0, 60), totalAmount: p.total, paidAmount: first,
    status: first >= p.total ? 'paid' : 'pending', direction: 'me_deben', debtKind: 'persona',
    description: p.description, createdAt: now, payments,
    bizId: p.bizId, customerPhone: p.phone?.trim() || null, saleItems: p.items,
    ...(p.delivery ? { delivery: p.delivery } : {}),
  } as CreditDebt);
  if (first > 0) await addAbonoIncome({ ...p, amount: first, customer: p.customer });
  return debt;
}

async function addAbonoIncome(p: { userId: string; bizId: string; customer: string; amount: number; accountId?: string | null; accountName?: string | null }) {
  await addExpense({
    userId: p.userId, type: 'ingreso', category: ABONO_CATEGORY, amount: p.amount,
    description: `Abono de ${p.customer.trim()}`, date: new Date(), business: true, bizId: p.bizId,
    ...(p.accountId ? { accountId: p.accountId, paymentMethod: p.accountName || null } : { paymentMethod: 'Efectivo' }),
  } as any);
}

/** El cliente abonó: se suma a su deuda y entra como ingreso del negocio. */
export async function registerAbono(d: CreditDebt, userId: string, amount: number, account?: { id: string; name: string } | null) {
  const amt = Math.min(Math.max(0, amount), debtLeft(d));
  if (!amt || !d.id) return;
  const paid = (d.paidAmount || 0) + amt;
  await updateDebt(d.id, {
    paidAmount: paid, status: paid >= d.totalAmount ? 'paid' : 'pending',
    payments: [...(d.payments || []), { id: payId(), amount: amt, date: new Date(), description: 'Abono' }],
  });
  await addAbonoIncome({ userId, bizId: d.bizId || '', customer: d.title, amount: amt, accountId: account?.id, accountName: account?.name });
}

/** Celular en formato de WhatsApp (solo números, con indicativo; 10 dígitos que empiezan en 3 → Colombia). */
export function waPhone(phone: string | null | undefined, defaultCode = '57'): string {
  const n = (phone || '').replace(/\D/g, '');
  if (!n) return '';
  if (n.length === 10 && n.startsWith('3')) return `${defaultCode}${n}`;
  return n;
}

/** Enlace de WhatsApp con el recordatorio amable de lo que debe. */
export function reminderLink(d: CreditDebt, bizName: string, fmt: (n: number) => string): string {
  const first = d.title.trim().split(/\s+/)[0] || '';
  const text = `Hola${first ? ` ${first}` : ''} 👋 Te escribo de ${bizName}. Te recuerdo que tienes un saldo pendiente de ${fmt(debtLeft(d))}`
    + `${d.description ? ` (${d.description})` : ''}. Cuando puedas me avisas por aquí. ¡Gracias!`;
  const phone = waPhone(d.customerPhone);
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
