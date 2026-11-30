// "Enviar a un amigo": registrar un gasto que es 100 % de otra persona (p. ej. le escaneaste el recibo porque
// su celular no pudo) sin tocar tus cuentas ni tus gastos. Le llega a su FLOWI para aceptarlo y queda como
// gasto suyo, con sus productos.
//  - fl_sent_expenses/{id}: lo crea quien envía (solo a un amigo aceptado); lo ven los dos; solo quien lo
//    recibe lo acepta o lo rechaza (firestore.rules). Aviso al celular: functions avisarGastoEnviado.
import { collection, doc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { setNewDoc, updateDoc } from '@/lib/db';
import type { ReceiptItem } from '@/lib/receiptItems';

export interface SentExpense {
  id: string;
  from: string;
  to: string;
  users: string[];
  fromName: string;
  status: 'pending' | 'accepted' | 'rejected';
  amount: number;
  category: string;
  description: string;
  merchant: string;
  date: string; // ISO
  items?: ReceiptItem[];
  friendTxId?: string | null;
}

export type SentExpenseInput = Pick<SentExpense, 'amount' | 'category' | 'description' | 'merchant' | 'date' | 'items'>;

export async function sendExpenseToFriend(from: { uid: string; name: string }, to: string, data: SentExpenseInput) {
  const d = doc(collection(db, 'fl_sent_expenses'));
  const items = (data.items || []).slice(0, 80).map(i => ({
    name: String(i.name || '').slice(0, 80), qty: Number(i.qty) || 1, total: Number(i.total) || 0,
    ...(i.unit ? { unit: i.unit } : {}), ...(i.price != null ? { price: Number(i.price) } : {}), ...(i.category ? { category: i.category } : {}),
  }));
  await setNewDoc(d, {
    from: from.uid, to, users: [from.uid, to], fromName: (from.name || 'Tu amigo').slice(0, 60), status: 'pending',
    amount: data.amount, category: data.category.slice(0, 60), description: (data.description || '').slice(0, 120),
    merchant: (data.merchant || '').slice(0, 80), date: data.date, ...(items.length ? { items } : {}),
    friendTxId: null, createdAt: serverTimestamp(),
  });
  return d.id;
}

export const answerSentExpense = (id: string, accepted: boolean, friendTxId: string | null = null) =>
  updateDoc(doc(db, 'fl_sent_expenses', id), { status: accepted ? 'accepted' : 'rejected', friendTxId, respondedAt: serverTimestamp() });

/** Mensaje de WhatsApp con el recibo, para quien todavía no usa FLOWI. */
export function receiptWhatsappText(p: { toName?: string; fromName: string; data: SentExpenseInput; money: (n: number) => string; dateText: string; invite: string }) {
  const first = (p.toName || '').trim().split(/\s+/)[0];
  const lines = [
    `Hola${first ? ` ${first}` : ''} 👋 Te escaneé el recibo${p.data.merchant ? ` de ${p.data.merchant}` : ''} (${p.dateText}).`,
    `🧾 Total: ${p.money(p.data.amount)}`,
  ];
  const items = (p.data.items || []).slice(0, 25);
  if (items.length) lines.push(...items.map(i => `• ${i.qty && i.qty !== 1 ? `${i.qty} ` : ''}${i.name}: ${p.money(i.total)}`));
  lines.push('', `Si te creas FLOWI (es gratis) te lo envío directo a tu app y llevas tus gastos: ${p.invite}`, `— ${p.fromName.split(/\s+/)[0] || ''}`);
  return lines.join('\n');
}
