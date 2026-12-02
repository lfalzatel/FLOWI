// Lista de "Gestión de usuarios" (solo administrador).
// Junta dos fuentes que no siempre coinciden:
//  - las cuentas de inicio de sesión de Firebase (función listarUsuarios): todas las personas que
//    entraron, con el nombre y la foto de Google y si son invitados de verdad (anónimos);
//  - los perfiles de Firestore (users/{uid}): rol, días de uso, registros…
// Hay cuentas sin perfil (falló el paso de crear el perfil al entrar) y perfiles que dicen
// "Invitado" aunque la persona ya entró con Google; por eso no basta con leer solo los perfiles.
import type { UserProfile } from './firestore';

export interface AuthAccount {
  uid: string;
  name: string;
  email: string;
  photoURL: string;
  providers: string[];
  anonymous: boolean;
  createdAt: string | null;
  lastSignIn: string | null;
}

export interface AdminUser extends UserProfile {
  id: string;
  /** Entró con "Probar sin cuenta" y no ha vinculado Google */
  isGuest: boolean;
  /** Tiene cuenta de inicio de sesión pero nunca se creó su perfil en la base */
  noProfile?: boolean;
  lastSignIn?: string | null;
}

const GUEST_NAME = 'Invitado';

/** Invitado según el perfil solamente (cuando no se pudo leer la lista de cuentas). */
export function looksLikeGuest(p: UserProfile): boolean {
  return (p.name === GUEST_NAME || !p.name) && !p.email;
}

export function mergeAdminUsers(profiles: UserProfile[], accounts: AuthAccount[] | null): AdminUser[] {
  if (!accounts) {
    return profiles.map(p => ({ ...p, id: p.id!, isGuest: looksLikeGuest(p) }));
  }
  const byId = new Map(profiles.map(p => [p.id!, p]));
  const out: AdminUser[] = [];
  for (const a of accounts) {
    const p = byId.get(a.uid);
    byId.delete(a.uid);
    const profileName = p?.name && !(p.name === GUEST_NAME && !a.anonymous) ? p.name : '';
    out.push({
      ...(p || {}),
      id: a.uid,
      name: a.anonymous ? (profileName || GUEST_NAME) : (profileName || a.name || ''),
      email: p?.email || a.email || '',
      photoURL: p?.photoURL || a.photoURL || '',
      isGuest: a.anonymous,
      noProfile: !p,
      lastSignIn: a.lastSignIn,
      createdAt: p?.createdAt ?? (a.createdAt ? new Date(a.createdAt) : undefined),
    });
  }
  // Perfiles sin cuenta de inicio de sesión (p. ej. cuentas borradas): se dejan al final
  for (const p of Array.from(byId.values())) out.push({ ...p, id: p.id!, isGuest: looksLikeGuest(p) });
  return out;
}

/** Cuentas con nombre primero (las de uso más reciente arriba), invitados al final. */
export function sortAdminUsers(list: AdminUser[]): AdminUser[] {
  const recent = (u: AdminUser) => u.lastActiveDay || (u.lastSignIn ? new Date(u.lastSignIn).toISOString().slice(0, 10) : '');
  return [...list].sort((a, b) => Number(a.isGuest) - Number(b.isGuest) || recent(b).localeCompare(recent(a)));
}

type AdminList = { users: AdminUser[]; fromAuth: boolean };

// La función listarUsuarios tarda varios segundos cuando el servidor está "dormido". Para que el
// modal abra al instante: se guarda la última lista mientras la app está abierta (solo en memoria),
// se muestran los perfiles apenas llegan y la lista completa reemplaza a la otra cuando responde.
let cache: AdminList | null = null;
let inFlight: Promise<AdminList> | null = null;

/** La última lista leída en esta sesión de la app (o null). */
export function peekAdminUsers(): AdminList | null { return cache; }

/** Empieza a cargar en segundo plano (p. ej. al abrir Configuración) para despertar el servidor. */
export function prefetchAdminUsers(): void { loadAdminUsers().catch(() => {}); }

let partial: AdminList | null = null;
const waiting = new Set<(list: AdminList) => void>();

export function loadAdminUsers(onProfiles?: (list: AdminList) => void): Promise<AdminList> {
  if (onProfiles) {
    const early = cache || partial;
    if (early) onProfiles(early); else waiting.add(onProfiles);
  }
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const { getAllUsers } = await import('./firestore');
    const profilesP = getAllUsers();
    // Si los perfiles llegan primero, se muestran ya (sin esperar la función)
    profilesP.then(p => {
      partial = { users: sortAdminUsers(mergeAdminUsers(p, null)), fromAuth: false };
      waiting.forEach(cb => cb(partial!));
      waiting.clear();
    }).catch(() => {});
    let accounts: AuthAccount[] | null = null;
    try {
      const [{ getFunctions, httpsCallable }, { app }] = await Promise.all([import('firebase/functions'), import('./firebase')]);
      const fn = httpsCallable<void, { users: AuthAccount[] }>(getFunctions(app, 'us-central1'), 'listarUsuarios');
      accounts = (await fn()).data.users;
    } catch (e) {
      console.warn('No se pudo leer la lista de cuentas; se muestran solo los perfiles.', e);
    }
    const result = { users: sortAdminUsers(mergeAdminUsers(await profilesP, accounts)), fromAuth: !!accounts };
    if (result.fromAuth || !cache) cache = result;
    return result;
  })().finally(() => { inFlight = null; partial = null; waiting.clear(); });
  return inFlight;
}
