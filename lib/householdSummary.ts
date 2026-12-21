// Cuentas del hogar (lib/households.ts) a partir de los gastos que ve cada persona en su FLOWI:
// los que pagó (con el total) y las copias de lo que pagaron los demás (con su parte y el total del enlace).
import { remainingOf, type SharedInfo } from '@/lib/shared';

type Tx = {
  id?: string;
  type: string;
  amount: number;
  description?: string;
  category: string;
  date: Date | { toDate(): Date };
  shared?: SharedInfo | null;
  householdId?: string | null;
  sharedLinkId?: string | null;
};

export interface HouseholdEntry<T> {
  tx: T;
  payer: string;   // uid de quien pagó
  total: number;   // lo que costó todo
  date: Date;
}

export interface MemberBalance<T> {
  uid: string;
  owesMe: number;  // lo que ese miembro me debe del hogar
  iOwe: number;    // lo que yo le debo
  net: number;     // > 0: me debe; < 0: le debo
  entries: { tx: T; index: number; toMe: boolean; pending: number }[];
}

const toDate = (d: Tx['date']) => (d instanceof Date ? d : d.toDate());

/** Gastos del hogar que ve esta persona (los suyos y las copias de los demás), con quién pagó y el total. */
export function householdEntries<T extends Tx>(txs: T[], householdId: string, me: string, totals: Record<string, number> = {}): HouseholdEntry<T>[] {
  const out: HouseholdEntry<T>[] = [];
  for (const t of txs) {
    if (t.type !== 'gasto' || t.householdId !== householdId || !t.shared) continue;
    if (t.shared.paidByMe) out.push({ tx: t, payer: me, total: t.shared.total, date: toDate(t.date) });
    else {
      const payer = t.shared.people[0]?.friendUid;
      if (!payer) continue;
      out.push({ tx: t, payer, total: (t.sharedLinkId && totals[t.sharedLinkId]) || t.amount, date: toDate(t.date) });
    }
  }
  return out.sort((a, b) => b.date.getTime() - a.date.getTime());
}

/** Cuánto puso cada miembro en un periodo (por uid). */
export function paidByMember<T extends Tx>(entries: HouseholdEntry<T>[], from: Date, to: Date): Record<string, number> {
  const res: Record<string, number> = {};
  for (const e of entries) {
    if (e.date < from || e.date >= to) continue;
    res[e.payer] = Math.round(((res[e.payer] || 0) + e.total) * 100) / 100;
  }
  return res;
}

/** Saldo con cada miembro: lo que falta por pagar en los gastos del hogar (de cualquier fecha). */
export function memberBalances<T extends Tx>(entries: HouseholdEntry<T>[], me: string): MemberBalance<T>[] {
  const by = new Map<string, MemberBalance<T>>();
  const get = (uid: string) => by.get(uid) || (by.set(uid, { uid, owesMe: 0, iOwe: 0, net: 0, entries: [] }), by.get(uid)!);
  for (const e of entries) {
    const s = e.tx.shared!;
    if (e.payer === me) {
      s.people.forEach((p, index) => {
        if (!p.friendUid) return;
        const pending = remainingOf(p);
        if (pending <= 0) return;
        const b = get(p.friendUid);
        b.owesMe += pending;
        b.entries.push({ tx: e.tx, index, toMe: true, pending });
      });
    } else {
      const pending = remainingOf(s.people[0]);
      if (pending <= 0) continue;
      const b = get(e.payer);
      b.iOwe += pending;
      b.entries.push({ tx: e.tx, index: 0, toMe: false, pending });
    }
  }
  return Array.from(by.values()).map(b => {
    const owesMe = Math.round(b.owesMe * 100) / 100, iOwe = Math.round(b.iOwe * 100) / 100;
    return { ...b, owesMe, iOwe, net: Math.round((owesMe - iOwe) * 100) / 100 };
  });
}
