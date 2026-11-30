'use client';
import { createContext, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/components/DataProvider';
import { addExpense } from '@/lib/firestore';
import { getBusinesses } from '@/lib/businesses';
import type { CreditDebt } from '@/lib/bizCredit';
import { BizLink, bizKeyOf, createBizLink, mirrorPatch, setProposal, updateBizLink } from '@/lib/bizLinks';
import { BizChat, bizChatTime, bizChatUnread } from '@/lib/bizChat';

// Fiados de Mi negocio compartidos con clientes que usan FLOWI (lib/bizLinks.ts).
// Una sola escucha sirve para los dos lados: como dueño (mantener la copia al día) y como cliente
// (ver lo que debe a negocios, y anotar en sus gastos los abonos que el negocio aprobó).
interface Ctx {
  links: BizLink[];
  owedByMe: BizLink[];                 // lo que yo le debo a negocios
  forDebt: (debtId: string) => BizLink | undefined;
  chats: BizChat[];                    // chats con negocios (como dueño o como cliente), separados de los de amigos
  chatsUnread: number;
}
const BizCtx = createContext<Ctx>({ links: [], owedByMe: [], forDebt: () => undefined, chats: [], chatsUnread: 0 });
export const useBizLinks = () => useContext(BizCtx);

export function BizLinksProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const { debts, loadingDebts } = useData();
  const [links, setLinks] = useState<BizLink[]>([]);
  const [loaded, setLoaded] = useState(false);
  const busy = useRef(new Set<string>());
  const [chats, setChats] = useState<BizChat[]>([]);

  useEffect(() => {
    if (!user || user.isAnonymous) { setChats([]); return; }
    const q = query(collection(db, 'fl_biz_chats'), where('users', 'array-contains', user.uid));
    return onSnapshot(q, snap => setChats(snap.docs
      .map(d => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Omit<BizChat, 'id'>) }))
      .sort((a, b) => bizChatTime(b.lastAt) - bizChatTime(a.lastAt))), () => setChats([]));
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user || user.isAnonymous) { setLinks([]); setLoaded(false); return; }
    const q = query(collection(db, 'fl_biz_debts'), where('users', 'array-contains', user.uid));
    return onSnapshot(q, snap => {
      setLinks(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<BizLink, 'id'>) })));
      setLoaded(true);
    }, () => setLoaded(false));
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user || !loaded || loadingDebts) return;
    const me = user.uid;
    const once = async (key: string, fn: () => Promise<unknown>) => {
      if (busy.current.has(key)) return;
      busy.current.add(key);
      try { await fn(); } catch (e) { console.warn('FLOWI: no se pudo sincronizar el fiado', e); }
      finally { setTimeout(() => busy.current.delete(key), 1500); }
    };
    const byId = new Map(links.map(l => [l.id, l]));
    const bizList = getBusinesses(profile as any);
    const nameOf = (bizId?: string) => bizList.find(b => b.id === bizId)?.name || bizList[0]?.name || 'Mi negocio';

    // 1) Como dueño: cada fiado vinculado tiene su copia al día
    const mine = new Set<string>();
    for (const d of debts as (CreditDebt & { customerUid?: string })[]) {
      if (!d.id || !d.bizId || !d.customerUid) continue;
      mine.add(d.id);
      const l = byId.get(d.id);
      if (l?.status === 'deleted') continue;
      const patch = mirrorPatch(d, nameOf(d.bizId), l);
      if (!patch) continue;
      if (!l) {
        once(`c-${d.id}`, () => createBizLink(d.id!, {
          owner: me, customer: d.customerUid!, users: [me, d.customerUid!], bizKey: bizKeyOf(me, d.bizId!), ...(patch as any),
        }));
      } else {
        once(`u-${d.id}-${JSON.stringify(patch).length}`, () => updateBizLink(d.id!, patch));
      }
    }
    // El fiado se borró: se le avisa al cliente
    for (const l of links) {
      if (l.owner === me && l.status !== 'deleted' && !mine.has(l.id)) once(`d-${l.id}`, () => updateBizLink(l.id, { status: 'deleted' }));
    }

    // 2) Como cliente: abonos aprobados → a mis gastos (una vez)
    for (const l of links) {
      if (l.customer !== me || l.status !== 'accepted') continue;
      for (const p of l.proposals || []) {
        if (p.state !== 'approved' || p.recorded) continue;
        once(`r-${l.id}-${p.id}`, async () => {
          await addExpense({
            userId: me, type: 'gasto', category: 'Deudas', amount: p.amount,
            description: `Abono a ${l.bizName}`, date: new Date(p.at), isFixed: false,
          } as any);
          await setProposal(l, p.id, { recorded: true });
        });
      }
    }
  }, [links, debts, loaded, loadingDebts, user, profile]);

  const value = useMemo<Ctx>(() => ({
    links,
    owedByMe: links.filter(l => l.customer === user?.uid && l.status !== 'deleted' && l.status !== 'rejected'),
    forDebt: (id: string) => links.find(l => l.id === id),
    chats,
    chatsUnread: chats.filter(c => bizChatUnread(c, user?.uid || '')).length,
  }), [links, chats, user?.uid]);

  return <BizCtx.Provider value={value}>{children}</BizCtx.Provider>;
}
