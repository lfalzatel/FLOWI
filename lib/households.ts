// Hogar: 2 a 6 amigos de FLOWI (pareja o familia) comparten los gastos de la casa.
// Un gasto "del hogar" es un gasto compartido normal (lib/shared.ts) que se reparte solo entre los miembros,
// guarda householdId y les llega sin tener que aceptarlo (components/SharedLinksProvider.tsx).
// Así los saldos, los abonos y "Saldar" son los mismos de Gastos compartidos.
//
// fl_households/{id}: name, owner, members[], names{uid: nombre}, split{uid: %} | null (null = partes iguales)
// fl_household_invites/{hogar}_{invitado}: household, householdName, from, fromName, to, users[from,to], status
import { collection, doc, serverTimestamp, arrayRemove } from 'firebase/firestore';
import { addDoc, deleteDoc, setDoc, updateDoc } from './db';
import { db } from '@/lib/firebase';
import { roundMoney } from '@/lib/format';

export const MAX_MEMBERS = 6;

export interface Household {
  id: string;
  name: string;
  owner: string;
  members: string[];
  names: Record<string, string>;
  split: Record<string, number> | null; // porcentaje de cada miembro (suman 100); null = partes iguales
}

export interface HouseholdInvite {
  id: string;
  household: string;
  householdName: string;
  from: string;
  fromName: string;
  to: string;
  users: string[];
  status: 'pending' | 'accepted' | 'rejected';
}

export const inviteId = (householdId: string, to: string) => `${householdId}_${to}`;

/** Porcentaje de cada miembro: el guardado si es válido (suma 100 y están todos); si no, partes iguales. */
export function percentages(h: Pick<Household, 'members' | 'split'>): Record<string, number> {
  const n = h.members.length || 1;
  const s = h.split;
  if (s && h.members.every(m => typeof s[m] === 'number' && s[m] >= 0)
      && Math.abs(h.members.reduce((t, m) => t + s[m], 0) - 100) < 0.01) {
    return Object.fromEntries(h.members.map(m => [m, s[m]]));
  }
  return Object.fromEntries(h.members.map(m => [m, 100 / n]));
}

/**
 * Lo que le toca a cada uno de los otros miembros cuando `payer` paga `total`.
 * Se redondea hacia abajo (pesos enteros, o centavos si la moneda los usa): lo que sobra queda en la parte de quien pagó.
 */
export function householdShares(h: Pick<Household, 'members' | 'split'>, payer: string, total: number, cents = false): { uid: string; amount: number }[] {
  const pct = percentages(h);
  const unit = cents ? 100 : 1;
  return h.members.filter(m => m !== payer).map(uid => ({
    uid,
    amount: Math.max(0, Math.floor(roundMoney(total * pct[uid] / 100) * unit + 1e-6) / unit),
  }));
}

/** Texto del reparto: "Partes iguales" o "Luis 60 % · Ana 40 %". */
export function splitLabel(h: Household, equalText: string): string {
  if (!h.split) return equalText;
  const pct = percentages(h);
  return h.members.map(m => `${(h.names[m] || '').split(' ')[0]} ${Math.round(pct[m])} %`).join(' · ');
}

export async function createHousehold(owner: string, ownerName: string, name: string): Promise<string> {
  const res = await addDoc(collection(db, 'fl_households'), {
    name: name.trim().slice(0, 40), owner, members: [owner], names: { [owner]: ownerName.slice(0, 60) },
    split: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  return res.id;
}

export const updateHousehold = (id: string, data: Partial<Pick<Household, 'name' | 'split'>>) =>
  updateDoc(doc(db, 'fl_households', id), { ...data, updatedAt: serverTimestamp() });

export const inviteToHousehold = (h: Household, from: string, fromName: string, to: string) =>
  setDoc(doc(db, 'fl_household_invites', inviteId(h.id, to)), {
    household: h.id, householdName: h.name, from, fromName: fromName.slice(0, 60), to, users: [from, to],
    status: 'pending', createdAt: serverTimestamp(),
  });

/** Aceptar: entra al hogar (con su nombre) y el reparto vuelve a partes iguales para incluirlo. */
export async function acceptInvite(inv: HouseholdInvite, h: Pick<Household, 'members' | 'names'>, me: string, myName: string) {
  await updateDoc(doc(db, 'fl_households', inv.household), {
    members: [...h.members, me], names: { ...h.names, [me]: myName.slice(0, 60) }, split: null, updatedAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'fl_household_invites', inv.id), { status: 'accepted' });
}

export const rejectInvite = (inv: HouseholdInvite) => updateDoc(doc(db, 'fl_household_invites', inv.id), { status: 'rejected' });
export const cancelInvite = (inv: HouseholdInvite) => deleteDoc(doc(db, 'fl_household_invites', inv.id));

/** Salir del hogar (o sacar a alguien, si eres quien lo creó). Si queda vacío, se borra. */
export async function leaveHousehold(h: Household, uid: string) {
  if (h.members.length <= 1) { await deleteDoc(doc(db, 'fl_households', h.id)); return; }
  await updateDoc(doc(db, 'fl_households', h.id), {
    members: arrayRemove(uid), split: null,
    // Si sale quien lo creó, el hogar pasa al siguiente miembro
    ...(h.owner === uid ? { owner: h.members.find(m => m !== uid) } : {}),
    updatedAt: serverTimestamp(),
  });
}
