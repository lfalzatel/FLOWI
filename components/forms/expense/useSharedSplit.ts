import { useMemo } from 'react';
import type { Transaction } from '@/lib/firestore';
import type { useFriends } from '@/components/FriendsProvider';
type Friend = ReturnType<typeof useFriends>['friends'][number];
import { SharedInfo, knownPeople, personKey } from '@/lib/shared';
import { SharedDraft, draftAmounts } from '@/components/forms/SharedExpenseEditor';
import { roundMoney } from '@/lib/format';

// Gasto compartido: nombres para sugerir y lo que se guarda (solo personas con nombre) con tu parte
export function useSharedSplit({ type, shared, amountNum, cents, currency, transactions, friends }: {
  type: 'gasto' | 'ingreso';
  shared: SharedDraft | null;
  amountNum: number;
  cents: boolean;
  currency: string;
  transactions: Transaction[];
  friends: Friend[];
}) {
  // Tus amigos de FLOWI primero; luego las personas con las que ya compartiste
  const peopleNames = useMemo(() => {
    const seen = new Set<string>();
    return [...friends.map(f => f.name), ...knownPeople(transactions)].filter(n => { const k = personKey(n); if (!k || seen.has(k)) return false; seen.add(k); return true; });
  }, [transactions, friends]);
  // Lo que se guarda del compartido (solo personas con nombre) y tu parte
  const { sharedInfo, sharedMine } = useMemo((): { sharedInfo: SharedInfo | null; sharedMine: number } => {
    const total = amountNum;
    if (type !== 'gasto' || !shared || !total) return { sharedInfo: null, sharedMine: total };
    const amounts = draftAmounts(shared, total, cents);
    const people = shared.people
      .map((p, i) => ({ name: p.name.trim(), amount: amounts[i] || 0, settledAt: p.settledAt ?? null, ...(p.payments?.length ? { payments: p.payments } : {}), ...(p.absorbed ? { absorbed: p.absorbed } : {}), ...(shared.paidByMe && p.friendUid ? { friendUid: p.friendUid } : {}) }))
      .filter(p => p.name && personKey(p.name));
    if (!people.length) return { sharedInfo: null, sharedMine: total };
    if (!shared.paidByMe) {
      return { sharedInfo: { total, paidByMe: false, people: [{ ...people[0], amount: total }] }, sharedMine: total };
    }
    // Lo que alguien nunca pagó y asumiste sigue siendo parte de tu gasto
    const others = people.reduce((s, p) => s + p.amount - (p.absorbed || 0), 0);
    return { sharedInfo: { total, paidByMe: true, people }, sharedMine: roundMoney(total - others, currency) };
  }, [type, shared, amountNum, cents, currency]);

  return { peopleNames, sharedInfo, sharedMine };
}
