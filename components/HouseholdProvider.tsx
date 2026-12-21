'use client';
import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import { Household, HouseholdInvite, acceptInvite } from '@/lib/households';

// Hogar de la persona en vivo (lib/households.ts): el hogar del que es miembro y las invitaciones.
// Por ahora cada persona está en un solo hogar; si estuviera en varios, se usa el primero.
interface Ctx {
  household: Household | null;
  households: Household[];
  incoming: HouseholdInvite[];   // me invitaron y no he respondido
  outgoing: HouseholdInvite[];   // invitaciones de mi hogar que siguen pendientes
  invites: HouseholdInvite[];    // todas (para volver a invitar a quien rechazó)
  ready: boolean;
  accept: (inv: HouseholdInvite) => Promise<void>;
}
const HouseholdCtx = createContext<Ctx>({ household: null, households: [], incoming: [], outgoing: [], invites: [], ready: false, accept: async () => {} });

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const [households, setHouseholds] = useState<Household[]>([]);
  const [invites, setInvites] = useState<HouseholdInvite[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!user || user.isAnonymous) { setHouseholds([]); setReady(false); return; }
    const q = query(collection(db, 'fl_households'), where('members', 'array-contains', user.uid));
    return onSnapshot(q, snap => {
      setHouseholds(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Household, 'id'>) })));
      setReady(true);
    }, () => { setHouseholds([]); setReady(true); });
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user || user.isAnonymous) { setInvites([]); return; }
    const q = query(collection(db, 'fl_household_invites'), where('users', 'array-contains', user.uid));
    return onSnapshot(q, snap => setInvites(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<HouseholdInvite, 'id'>) }))),
      () => setInvites([]));
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<Ctx>(() => {
    const me = user?.uid || '';
    const household = households[0] || null;
    return {
      household, households, invites, ready,
      incoming: invites.filter(i => i.to === me && i.status === 'pending'),
      outgoing: invites.filter(i => household && i.household === household.id && i.status === 'pending' && i.to !== me),
      accept: async (inv) => {
        if (!user) return;
        const snap = await getDoc(doc(db, 'fl_households', inv.household));
        if (!snap.exists()) throw new Error('gone');
        const h = snap.data() as Household;
        if (h.members.length >= 6) throw new Error('full');
        await acceptInvite(inv, h, user.uid, profile?.name || user.displayName || 'Miembro');
      },
    };
  }, [households, invites, ready, user, profile?.name]);

  return <HouseholdCtx.Provider value={value}>{children}</HouseholdCtx.Provider>;
}

export const useHousehold = () => useContext(HouseholdCtx);
