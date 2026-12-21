'use client';
import { createContext, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { arrayUnion, collection, doc, getDocFromServer, onSnapshot, query, where } from 'firebase/firestore';
import { deleteDoc, updateDoc } from '@/lib/db';
import { db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/components/DataProvider';
import { useFriends } from '@/components/FriendsProvider';
import { useHousehold } from '@/components/HouseholdProvider';
import { addExpense, updateExpense, type Transaction } from '@/lib/firestore';
import { paymentsToConfirm, remainingOf, withPaymentAccount, withoutPayment, type SharedInfo, type SharedPerson } from '@/lib/shared';
import { SharedLink, createLink, linkId, mergePayments, payKey, updateLink } from '@/lib/sharedLinks';
import { SentExpense, answerSentExpense } from '@/lib/sentExpenses';

// Gastos compartidos con amigos de FLOWI: escucha los enlaces y mantiene sincronizados los dos lados
// (quien pagó y el amigo). Ver lib/sharedLinks.ts.
interface Ctx {
  links: SharedLink[];
  incoming: SharedLink[];            // te compartieron y no has respondido
  deletedForMe: SharedLink[];        // quien pagó borró el gasto y tú aún lo tienes
  accept: (l: SharedLink) => Promise<void>;
  reject: (l: SharedLink) => Promise<void>;
  linkFor: (txId: string, friendUid: string) => SharedLink | undefined;
  received: SentExpense[];           // gastos que un amigo te envió (son 100 % tuyos) sin responder
  acceptReceived: (g: SentExpense) => Promise<void>;
  rejectReceived: (g: SentExpense) => Promise<void>;
  // Abonos que anotó el amigo en su FLOWI: tú dices a qué cuenta llegó (o de cuál salió), o que no ha pasado
  toConfirm: ToConfirm[];
  confirmPayment: (c: ToConfirm, accountId: string | null) => Promise<void>;
  denyPayment: (c: ToConfirm) => Promise<void>;
}
export type ToConfirm = ReturnType<typeof paymentsToConfirm<Transaction>>[number];
const SharedLinksCtx = createContext<Ctx>({
  links: [], incoming: [], deletedForMe: [], accept: async () => {}, reject: async () => {}, linkFor: () => undefined,
  received: [], acceptReceived: async () => {}, rejectReceived: async () => {},
  toConfirm: [], confirmPayment: async () => {}, denyPayment: async () => {},
});

const iso = (d: Transaction['date']) => (d instanceof Date ? d : (d as any)?.toDate?.() ?? new Date()).toISOString();

/** Abono borrado en un gasto enlazado: se anota en el enlace para que no reaparezca en el otro lado. */
export const markLinkPaymentRemoved = (id: string, key: string) =>
  updateDoc(doc(db, 'fl_shared_links', id), { removed: arrayUnion(key) }).catch(() => {});

/**
 * El gasto (en Firebase, no en la copia del celular) ya no existe o ya no incluye a ese amigo.
 * Los movimientos se muestran primero desde lo guardado en el celular (lib/txSync.ts): en otro
 * celular, o antes de sincronizar, esa copia puede ser la versión vieja del gasto, sin el amigo.
 * Por eso, antes de marcar un enlace como borrado o rechazado, se confirma con el servidor.
 */
async function goneOnServer(txId: string, friendUid?: string) {
  const snap = await getDocFromServer(doc(db, 'fl_expenses', txId));
  if (!snap.exists() || snap.get('deleted')) return true;
  if (!friendUid) return false;
  const people: SharedPerson[] = snap.get('shared.people') || [];
  return !snap.get('shared.paidByMe') || !people.some(p => p.friendUid === friendUid);
}

export function SharedLinksProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const { transactions, loadingTransactions } = useData();
  const { friends } = useFriends();
  const { households } = useHousehold();
  const [links, setLinks] = useState<SharedLink[]>([]);
  // Gastos que te enviaron (lib/sentExpenses.ts): solo los pendientes dirigidos a ti
  const [received, setReceived] = useState<SentExpense[]>([]);
  useEffect(() => {
    if (!user || user.isAnonymous) { setReceived([]); return; }
    const q = query(collection(db, 'fl_sent_expenses'), where('users', 'array-contains', user.uid));
    return onSnapshot(q, snap => {
      setReceived(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<SentExpense, 'id'>) }))
        .filter(g => g.to === user.uid && g.status === 'pending'));
    }, () => setReceived([]));
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps
  const [loaded, setLoaded] = useState(false);
  const busy = useRef(new Set<string>()); // evita escribir dos veces lo mismo mientras llega la respuesta
  // Consultas al servidor por enlace: como mucho una cada 2 minutos (la pantalla se refresca seguido)
  const checked = useRef(new Map<string, number>());
  const checkedRecently = (id: string) => {
    const now = Date.now();
    if (now - (checked.current.get(id) || 0) < 120_000) return false;
    checked.current.set(id, now);
    return true;
  };

  useEffect(() => {
    if (!user || user.isAnonymous) { setLinks([]); setLoaded(false); return; }
    const q = query(collection(db, 'fl_shared_links'), where('users', 'array-contains', user.uid));
    return onSnapshot(q, snap => {
      setLinks(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<SharedLink, 'id'>) })));
      setLoaded(true);
    }, () => setLoaded(false));
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Aceptar: queda como gasto tuyo ("Pagó Luis"), debiéndole tu parte
  const acceptLink = async (l: SharedLink) => {
    if (!user) return;
    const me = user.uid;
    const person: SharedPerson = {
      name: l.ownerName, amount: l.share, friendUid: l.owner, absorbed: l.absorbed || 0,
      payments: (l.payments || []).filter(p => !(l.removed || []).includes(payKey(p)))
        .map(p => ({ id: p.id, amount: p.amount, at: p.at, accountId: null, ...(p.by && p.by !== me ? { toConfirm: true } : {}) })),
    };
    person.settledAt = remainingOf(person) <= 0 ? new Date().toISOString() : null;
    const res = await addExpense({
      userId: user.uid, type: 'gasto', amount: l.share, category: l.category, description: l.description,
      date: new Date(l.date), shared: { total: l.share, paidByMe: false, people: [person] }, sharedLinkId: l.id,
      ...(l.household ? { householdId: l.household } : {}),
    } as any);
    await updateLink(l.id, { status: 'accepted', friendTxId: res.id });
  };

  // ── Sincronización ──
  useEffect(() => {
    if (!user || !loaded || loadingTransactions) return;
    const me = user.uid;
    const byId = new Map(links.map(l => [l.id, l]));
    const friendIds = new Set(friends.map(f => f.uid));
    const once = async (key: string, fn: () => Promise<unknown>) => {
      if (busy.current.has(key)) return;
      busy.current.add(key);
      try { await fn(); } catch (e) { console.warn('No se pudo sincronizar el gasto compartido', e); }
      finally { setTimeout(() => busy.current.delete(key), 1500); }
    };

    // 1) Yo pagué: cada amigo del gasto tiene su enlace al día
    const mine = new Set<string>();
    for (const t of transactions) {
      const s = t.type === 'gasto' ? t.shared : null;
      if (!t.id || !s?.paidByMe) continue;
      s.people.forEach((p, i) => {
        if (!p.friendUid) return;
        const id = linkId(t.id!, p.friendUid);
        mine.add(id);
        const l = byId.get(id);
        const desc = (t.description?.trim() || t.category).slice(0, 80);
        const hh = t.householdId ? { household: t.householdId, total: s.total } : {};
        if (!l) {
          if (!friendIds.has(p.friendUid)) return; // ya no son amigos
          once(`c-${id}`, () => createLink({
            owner: me, friend: p.friendUid!, users: [me, p.friendUid!],
            ownerName: profile?.name || user.displayName || 'Tu amigo', friendName: p.name,
            txId: t.id!, description: desc, category: t.category, date: iso(t.date), share: p.amount, ...hh,
          }));
          return;
        }
        // Quedó marcado como borrado sin que el amigo lo tuviera (p. ej. un celular con la versión vieja
        // del gasto lo marcó así): se vuelve a enviar. Borrar y crear de nuevo vuelve a avisarle.
        if (l.status === 'deleted' && !l.friendTxId) {
          if (!friendIds.has(p.friendUid)) return;
          once(`c-${id}`, async () => {
            if (!checkedRecently(id) || await goneOnServer(t.id!, p.friendUid!)) return; // en Firebase ya no lo incluye
            await deleteDoc(doc(db, 'fl_shared_links', id));
            await createLink({
              owner: me, friend: p.friendUid!, users: [me, p.friendUid!],
              ownerName: profile?.name || user.displayName || 'Tu amigo', friendName: p.name,
              txId: t.id!, description: desc, category: t.category, date: iso(t.date), share: p.amount, ...hh,
            });
          });
          return;
        }
        if (l.status === 'deleted' || l.status === 'rejected') return;
        const patch: Partial<SharedLink> = {};
        if (l.description !== desc) patch.description = desc;
        if (l.category !== t.category) patch.category = t.category;
        if (l.date !== iso(t.date)) patch.date = iso(t.date);
        if (l.share !== p.amount) patch.share = p.amount;
        if ((l.household || null) !== (t.householdId || null)) patch.household = t.householdId || null;
        if (t.householdId && l.total !== s.total) patch.total = s.total;
        if ((l.absorbed || 0) !== (p.absorbed || 0)) patch.absorbed = p.absorbed || 0;
        const m = mergePayments(p.payments, l.payments, l.removed, me);
        if (m.toLink.length) patch.payments = [...(l.payments || []), ...m.toLink];
        if (Object.keys(patch).length) once(`u-${id}-${JSON.stringify(patch).length}`, () => updateLink(id, patch));
        if (m.changedLocal) {
          const np: SharedPerson = { ...p, payments: m.finalLocal };
          np.settledAt = remainingOf(np) <= 0 ? (p.settledAt || new Date().toISOString()) : null;
          once(`l-${t.id}-${i}`, () => updateExpense(t.id!, { shared: { ...s, people: s.people.map((x, j) => (j === i ? np : x)) } }));
        }
      });
    }
    // El gasto (o el amigo dentro del gasto) ya no existe: se avisa al amigo
    for (const l of links) {
      if (l.owner === me && (l.status === 'pending' || l.status === 'accepted') && !mine.has(l.id)) {
        once(`d-${l.id}`, async () => { if (checkedRecently(l.id) && await goneOnServer(l.txId, l.friend)) await updateLink(l.id, { status: 'deleted' }); });
      }
    }

    // 2) Me compartieron y acepté: mi gasto refleja el enlace
    for (const l of links) {
      if (l.friend !== me || l.status !== 'accepted' || !l.friendTxId) continue;
      const t = transactions.find(x => x.id === l.friendTxId);
      if (!t) { // lo borré de mis gastos (confirmado con el servidor, no con la copia del celular)
        once(`r-${l.id}`, async () => { if (checkedRecently(l.id) && await goneOnServer(l.friendTxId!)) await updateLink(l.id, { status: 'rejected', friendTxId: null }); });
        continue;
      }
      const s = t.shared;
      const p = s?.people[0];
      if (!s || !p) continue;
      const m = mergePayments(p.payments, l.payments, l.removed, me);
      if (m.toLink.length) once(`fu-${l.id}-${m.toLink.length}`, () => updateLink(l.id, { payments: [...(l.payments || []), ...m.toLink] }));
      const np: SharedPerson = { ...p, amount: l.share, payments: m.finalLocal, absorbed: l.absorbed || 0 };
      np.settledAt = remainingOf(np) <= 0 ? (p.settledAt || new Date().toISOString()) : null;
      const changed = m.changedLocal || p.amount !== l.share || (p.absorbed || 0) !== (l.absorbed || 0)
        || !!p.settledAt !== !!np.settledAt || t.amount !== l.share || t.category !== l.category
        || (t.description || '') !== l.description || iso(t.date) !== l.date
        || (t.householdId || null) !== (l.household || null);
      if (changed) {
        const shared: SharedInfo = { total: l.share, paidByMe: false, people: [np] };
        once(`fl-${t.id}-${JSON.stringify(np).length}-${l.share}-${l.household || ''}`, () => updateExpense(t.id!, {
          amount: l.share, category: l.category, description: l.description, date: new Date(l.date), shared,
          householdId: l.household || null,
        }));
      }
    }

    // 3) Gastos del hogar: le entran solos a cada miembro, sin aceptarlos (si quien pagó también es del hogar)
    for (const l of links) {
      if (l.friend !== me || l.status !== 'pending' || !l.household) continue;
      const h = households.find(x => x.id === l.household);
      if (!h || !h.members.includes(me) || !h.members.includes(l.owner)) continue;
      once(`hh-${l.id}`, () => acceptLink(l));
    }
  }, [links, transactions, loaded, loadingTransactions, friends, households, user, profile?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<Ctx>(() => {
    const me = user?.uid || '';
    return {
      links,
      // Los del hogar entran solos: no se piden aceptar
      incoming: links.filter(l => l.friend === me && l.status === 'pending' && !(l.household && households.some(h => h.id === l.household))),
      deletedForMe: links.filter(l => l.friend === me && l.status === 'deleted' && !!l.friendTxId
        && transactions.some(t => t.id === l.friendTxId)),
      linkFor: (txId, friendUid) => links.find(l => l.id === linkId(txId, friendUid)),
      accept: acceptLink,
      reject: (l) => updateLink(l.id, { status: 'rejected' }),
      received,
      // Queda como gasto tuyo, con los productos y en tu cuenta principal (lo puedes editar después)
      acceptReceived: async (g) => {
        if (!user) return;
        const res = await addExpense({
          userId: user.uid, type: 'gasto', amount: g.amount, category: g.category || 'Otros', description: g.description,
          ...(g.merchant ? { merchant: g.merchant } : {}), ...(g.items?.length ? { items: g.items } : {}),
          date: new Date(g.date),
        } as any);
        await answerSentExpense(g.id, true, res.id);
      },
      rejectReceived: (g) => answerSentExpense(g.id, false),
      toConfirm: paymentsToConfirm(transactions),
      confirmPayment: async (c, accountId) => {
        await updateExpense(c.tx.id!, { shared: withPaymentAccount(c.tx.shared!, c.index, c.paymentIdx, accountId) });
      },
      // "No me ha llegado": se quita el abono en los dos lados (el enlace lo recuerda para que no reaparezca)
      denyPayment: async (c) => {
        const s = c.tx.shared!;
        const lid = c.tx.sharedLinkId || (s.paidByMe && c.person.friendUid && c.tx.id ? linkId(c.tx.id, c.person.friendUid) : null);
        if (lid) await markLinkPaymentRemoved(lid, payKey(c.payment));
        await updateExpense(c.tx.id!, { shared: withoutPayment(s, c.index, c.paymentIdx) });
      },
    };
  }, [links, transactions, user, received, households]); // eslint-disable-line react-hooks/exhaustive-deps

  return <SharedLinksCtx.Provider value={value}>{children}</SharedLinksCtx.Provider>;
}

export const useSharedLinks = () => useContext(SharedLinksCtx);
