// Negocios de cada persona (Mi negocio): cada uno con su nombre, sus tipos (qué vende) y sus productos.
// Gratis: 1 negocio. Premium: hasta 3. Se guardan en el perfil (users/{uid}.businesses).
//
// Antes había un solo negocio sin nombre (perfil: businessTypes y bizProducts). Si la persona aún no tiene
// "businesses", ese negocio de antes es el primero y se guarda con nombre la primera vez que cambia algo.
// Los movimientos del negocio llevan bizId; los que no lo tienen (los de antes) son del primer negocio.
import type { BizProduct } from '@/lib/bizProducts';
import type { Transaction } from '@/lib/firestore';

export interface Business {
  id: string;
  name: string;
  types: string[];        // lib/categories.ts BUSINESS_TYPES
  products: BizProduct[];
}

export const FREE_BUSINESSES = 1;
export const PREMIUM_BUSINESSES = 3;
export const FIRST_BIZ_ID = 'b1'; // el negocio de antes (sin bizId en sus movimientos)
export const newBizId = () => `b${Date.now().toString(36)}`;

interface ProfileLike {
  businesses?: Business[];
  businessTypes?: string[];
  bizProducts?: BizProduct[];
}

/** Negocios de la persona (con el negocio de antes como primero si todavía no hay lista). */
export function getBusinesses(profile: ProfileLike | null | undefined, defaultName = 'Mi negocio'): Business[] {
  if (profile?.businesses?.length) return profile.businesses;
  return [{ id: FIRST_BIZ_ID, name: defaultName, types: profile?.businessTypes || [], products: profile?.bizProducts || [] }];
}

/** De cuál negocio es un movimiento. */
export const txBizId = (t: Pick<Transaction, 'bizId'>, firstId: string) => t.bizId || firstId;

/** Todos los tipos de todos los negocios (para sugerir sus categorías en los formularios). */
export const allBizTypes = (list: Business[]) => Array.from(new Set(list.flatMap(b => b.types)));

/** Lo que se guarda en el perfil al cambiar la lista (también la unión de tipos, que usan las categorías). */
export function businessesPatch(list: Business[]) {
  return { businesses: list, businessTypes: allBizTypes(list) };
}

export const maxBusinesses = (premium: boolean) => (premium ? PREMIUM_BUSINESSES : FREE_BUSINESSES);
