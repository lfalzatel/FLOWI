'use client';
import { createContext, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { triggerFriendCelebration } from '@/components/friends/FriendCelebration';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import { FriendRequest, PublicProfile, changeHandle, cleanHandle, getPublicProfile, reserveHandle, otherSide, publishProfile, usernameFor } from '@/lib/friends';
import { getCelebrated, markCelebrationShown, repeatDue, setCelebrated, setFriendRepeatOn } from '@/lib/friendCelebrate';
import { isPopupBusy } from '@/lib/tourGate';

// Amigos de la persona en vivo: amigos, solicitudes recibidas y enviadas. También mantiene al día su perfil
// público (nombre, foto y @usuario) para que la puedan encontrar.
interface FriendsCtx {
  me: (PublicProfile & { searchable: boolean }) | null;
  friends: (PublicProfile & { requestId: string })[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
  all: FriendRequest[];
  ready: boolean;
  unavailable: boolean; // la base de datos todavía no tiene las reglas de amigos
  gone: string[];       // amigos que eliminaron su cuenta de FLOWI (ya no tienen perfil): no salen en la lista
  setSearchable: (v: boolean) => Promise<void>;
  setUsername: (h: string) => Promise<'ok' | 'taken' | 'invalid'>;
}

const Ctx = createContext<FriendsCtx>({
  me: null, friends: [], incoming: [], outgoing: [], all: [], ready: false, unavailable: false, gone: [], setSearchable: async () => {}, setUsername: async () => 'invalid',
});

export function FriendsProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const [all, setAll] = useState<FriendRequest[]>([]);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [searchable, setSearchableState] = useState(true);
  const [handle, setHandle] = useState(''); // mi @usuario publicado (el elegido o el automático)
  // Perfil al día de cada amigo (nombre, foto y @usuario pueden cambiar después de la solicitud)
  const [fresh, setFresh] = useState<Record<string, PublicProfile>>({});
  const [gone, setGone] = useState<string[]>([]);

  const name = profile?.name || user?.displayName || '';
  const photo = profile?.photoURL || user?.photoURL || null;

  // Perfil público al día (una vez por sesión o si cambian nombre o foto). Los invitados no tienen.
  useEffect(() => {
    if (!user || !name || user.isAnonymous) return;
    let alive = true;
    (async () => {
      try {
        const cur = await getPublicProfile(user.uid);
        const s = cur ? cur.searchable !== false : true; // por defecto, se puede encontrar
        if (alive) setSearchableState(s);
        // Se conserva el @usuario que la persona eligió (o el que ya tenía)
        const h = cur?.username || usernameFor(name, user.uid);
        if (alive) setHandle(h);
        if (!cur || cur.name !== name.trim().slice(0, 60) || (cur.photo || null) !== photo) await publishProfile(user.uid, name, photo, s, h);
        else reserveHandle(h, user.uid).catch(() => {}); // usuarios de antes: reserva su @usuario
      } catch (e: any) {
        if (e?.code === 'permission-denied' && alive) setUnavailable(true);
      }
    })();
    return () => { alive = false; };
  }, [user?.uid, name, photo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Amistades nuevas: se celebran una vez (lo celebrado queda guardado en este celular; la primera vez en
  // un celular, los amigos que ya existían se guardan sin celebrar). Y cada 20 días vuelve a salir la
  // misma celebración con el último amigo, salvo que se desactive en Amigos; un amigo nuevo la reactiva.
  const repeatTried = useRef(false);
  useEffect(() => {
    if (!ready || !user || user.isAnonymous) return;
    const accepted = all.filter(r => r.status === 'accepted');
    const ids = accepted.map(r => r.id);
    const saved = getCelebrated(user.uid);
    if (saved === null) { setCelebrated(user.uid, ids); return; }
    const fresh = accepted.filter(r => !saved.includes(r.id));
    if (fresh.length) {
      setCelebrated(user.uid, [...saved, ...fresh.map(r => r.id)]);
      const o = otherSide(fresh[fresh.length - 1], user.uid);
      triggerFriendCelebration({ name: o.name, photo: o.photo });
      setFriendRepeatOn(true); // un amigo nuevo vuelve a activar la repetición
      markCelebrationShown(user.uid);
      return;
    }
    // Repetición cada 20 días con el último amigo (unos segundos después de entrar, sin tapar otras ventanas)
    if (repeatTried.current || !accepted.length || !repeatDue(user.uid)) return;
    repeatTried.current = true;
    const lastId = [...saved].reverse().find(id => ids.includes(id)) || ids[ids.length - 1];
    const last = accepted.find(r => r.id === lastId);
    if (!last) return;
    const o = otherSide(last, user.uid);
    let tries = 0;
    const attempt = () => {
      if (isPopupBusy() && tries++ < 8) { setTimeout(attempt, 15000); return; }
      if (!repeatDue(user.uid)) return;
      markCelebrationShown(user.uid);
      triggerFriendCelebration({ name: o.name, photo: o.photo });
    };
    setTimeout(attempt, 12000);
  }, [all, ready, user]);

  // Solicitudes donde está la persona (enviadas o recibidas)
  useEffect(() => {
    if (!user || user.isAnonymous) { setAll([]); setReady(!!user); return; }
    const q = query(collection(db, 'fl_friend_requests'), where('users', 'array-contains', user.uid));
    return onSnapshot(q, snap => {
      setAll(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<FriendRequest, 'id'>) })));
      setReady(true);
    }, err => {
      if ((err as any)?.code === 'permission-denied') setUnavailable(true);
      setReady(true);
    });
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<FriendsCtx>(() => {
    const uid = user?.uid || '';
    const friends = all.filter(r => r.status === 'accepted')
      .filter(r => !gone.includes(r.from === uid ? r.to : r.from))
      .map(r => { const o = otherSide(r, uid); return { ...o, ...(fresh[o.uid] || {}), requestId: r.id }; })
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      me: user ? { uid, name: name || 'Tú', photo, username: handle || usernameFor(name, uid), searchable } : null,
      friends,
      incoming: all.filter(r => r.status === 'pending' && r.to === uid),
      outgoing: all.filter(r => r.status === 'pending' && r.from === uid),
      all, ready, unavailable, gone,
      setSearchable: async (v: boolean) => {
        if (!user) return;
        setSearchableState(v);
        await publishProfile(user.uid, name, photo, v, handle || undefined);
      },
      setUsername: async (h: string) => {
        if (!user) return 'invalid';
        const r = await changeHandle(user.uid, handle, h, name, photo, searchable);
        if (r === 'ok') setHandle(cleanHandle(h));
        return r;
      },
    };
  }, [all, ready, unavailable, user, name, photo, searchable, handle, fresh, gone]);

  // Trae el perfil público actual de cada amigo (una vez por amigo y sesión)
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!user) return;
    const ids = all.filter(r => r.status === 'accepted').map(r => (r.from === user.uid ? r.to : r.from)).filter(id => !asked.current.has(id));
    ids.forEach(id => {
      asked.current.add(id);
      getPublicProfile(id).then(p => {
        if (p) setFresh(f => ({ ...f, [id]: { uid: id, name: p.name, photo: p.photo, username: p.username } }));
        else setGone(g => (g.includes(id) ? g : [...g, id])); // eliminó su cuenta: su perfil ya no existe
      }).catch(() => {});
    });
  }, [all, user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useFriends = () => useContext(Ctx);
