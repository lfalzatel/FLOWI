// Mi negocio › fiados con clientes que SÍ usan FLOWI.
// El fiado vive en fl_debts del negocio (solo lo ve el dueño). Si el dueño lo vincula con el @usuario del
// cliente, se crea una copia compartida en fl_biz_debts/{id del fiado} que ven los dos:
//  - El dueño la mantiene al día desde su app (valor, abonos, nombre del negocio): BizLinksProvider.
//  - El cliente la ve en Deudas ("Le debes $X a Zapatería Lucía"), la acepta o dice que no es suya, y
//    propone abonos. Un abono propuesto queda pendiente hasta que el negocio lo aprueba; solo entonces
//    cuenta (entra como venta del negocio y como gasto del cliente).
// Es un chat/cuenta del NEGOCIO, no de la persona: bizKey = "{uid}_{id del negocio}".
import { doc, serverTimestamp } from 'firebase/firestore';
import { setDoc, updateDoc } from './db';
import { db } from '@/lib/firebase';

export interface BizProposal {
  id: string;
  amount: number;
  at: string;                      // ISO
  state: 'pending' | 'approved' | 'rejected';
  recorded?: boolean;              // el cliente ya lo anotó en sus gastos
}

export interface BizLink {
  id: string;                      // = id del fiado (fl_debts)
  owner: string; customer: string; users: string[];
  bizKey: string; bizName: string;
  customerName: string;
  description: string;
  total: number; paid: number;
  payments: { id: string; amount: number; at: string }[];
  status: 'pending' | 'accepted' | 'rejected' | 'deleted';
  proposals?: BizProposal[];
}

export const bizKeyOf = (ownerUid: string, bizId: string) => `${ownerUid}_${bizId}`;
export const linkLeft = (l: Pick<BizLink, 'total' | 'paid'>) => Math.max(0, (l.total || 0) - (l.paid || 0));
export const newProposalId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const iso = (v: any): string => {
  const d = v?.toDate ? v.toDate() : v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};

/** Lo que la copia compartida debe decir según el fiado del dueño (null si ya está al día). */
export function mirrorPatch(debt: { title: string; description?: string; totalAmount: number; paidAmount: number; payments?: { id: string; amount: number; date: any }[] },
  bizName: string, link?: BizLink | null): Partial<BizLink> | null {
  const want = {
    bizName, customerName: debt.title, description: (debt.description || '').slice(0, 120),
    total: debt.totalAmount || 0, paid: debt.paidAmount || 0,
    payments: (debt.payments || []).map(p => ({ id: p.id, amount: p.amount, at: iso(p.date) })),
  };
  if (!link) return want;
  const patch: Partial<BizLink> = {};
  (Object.keys(want) as (keyof typeof want)[]).forEach(k => {
    if (JSON.stringify(link[k]) !== JSON.stringify(want[k])) (patch as any)[k] = want[k];
  });
  return Object.keys(patch).length ? patch : null;
}

export function createBizLink(id: string, data: Omit<BizLink, 'id' | 'status' | 'proposals'>) {
  return setDoc(doc(db, 'fl_biz_debts', id), { ...data, status: 'pending', proposals: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

export function updateBizLink(id: string, patch: Partial<BizLink>) {
  return updateDoc(doc(db, 'fl_biz_debts', id), { ...patch, updatedAt: serverTimestamp() });
}

/** El cliente propone un abono (queda pendiente hasta que el negocio lo apruebe). */
export function proposeAbono(l: BizLink, amount: number) {
  const p: BizProposal = { id: newProposalId(), amount: Math.min(amount, linkLeft(l)), at: new Date().toISOString(), state: 'pending' };
  return updateBizLink(l.id, { proposals: [...(l.proposals || []), p] });
}

/** Cambia el estado de una propuesta (el negocio aprueba o rechaza; el cliente marca que ya la anotó). */
export function setProposal(l: BizLink, pid: string, patch: Partial<BizProposal>) {
  return updateBizLink(l.id, { proposals: (l.proposals || []).map(p => (p.id === pid ? { ...p, ...patch } : p)) });
}
