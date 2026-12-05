'use client';
import { tr } from '@/lib/i18n';
import { useState } from 'react';
import Link from 'next/link';
import { UserPlus, MessageCircle, Check, Loader2 } from 'lucide-react';
import { useFriends } from '@/components/FriendsProvider';
import { getPublicProfile, sendFriendRequest } from '@/lib/friends';

/** Agregar como amigo o abrir el chat con una persona (Gestión de usuarios y Ranking). */
export function FriendActions({ uid, compact }: { uid: string; /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTech?: boolean; /** Un solo botón pequeño (filas del ranking) */ compact?: boolean }) {
  const { me, friends, outgoing, incoming } = useFriends();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!me || uid === me.uid) return null;
  const isFriend = friends.some(f => f.uid === uid);
  const sent = outgoing.some(r => r.to === uid && r.status === 'pending');
  const theyAsked = incoming.some(r => r.from === uid && r.status === 'pending');
  const btn = `flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold border transition active:scale-95 disabled:opacity-60 rounded-xl t-sq t-mono t-up`;
  const add = async () => {
    setBusy(true); setMsg(null);
    try {
      const other = await getPublicProfile(uid);
      if (!other) { setMsg(tr('Esta persona todavía no tiene perfil de amigos.')); return; }
      const r = await sendFriendRequest(me, other);
      setMsg(r === 'accepted' ? tr('¡Ahora son amigos!') : tr('Solicitud enviada.'));
    } catch {
      setMsg(tr('No se pudo enviar la solicitud. Intenta de nuevo.'));
    } finally { setBusy(false); }
  };
  if (compact) {
    const ico = `w-9 h-9 shrink-0 flex items-center justify-center border transition active:scale-95 disabled:opacity-60 rounded-xl t-sq`;
    if (isFriend) return <Link href={`/amigos/chat?u=${uid}`} aria-label={tr('Chat')} className={`${ico} border-accent/40 text-accent bg-accent/10`}><MessageCircle className="w-4 h-4" /></Link>;
    if (sent || msg) return <span aria-label={tr('Solicitud enviada')} className={`${ico} border-glass-border text-text-muted`}><Check className="w-4 h-4" /></span>;
    return <button type="button" onClick={add} disabled={busy} aria-label={theyAsked ? tr('Aceptar amistad') : tr('Agregar amigo')} className={`${ico} border-glass-border text-text-secondary hover:text-accent hover:border-accent/40`}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}</button>;
  }
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        {isFriend ? (
          <span className={`${btn} border-accent/40 text-accent bg-accent/10`}><Check className="w-4 h-4" />{tr('Amigos')}</span>
        ) : sent ? (
          <span className={`${btn} border-glass-border text-text-muted`}><Check className="w-4 h-4" />{tr('Solicitud enviada')}</span>
        ) : (
          <button type="button" onClick={add} disabled={busy} className={`${btn} border-accent/40 text-accent hover:bg-accent/10`}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
            {theyAsked ? tr('Aceptar amistad') : tr('Agregar amigo')}
          </button>
        )}
        {isFriend && (
          <Link href={`/amigos/chat?u=${uid}`} className={`${btn} border-glass-border text-text-primary bg-glass`}>
            <MessageCircle className="w-4 h-4" />{tr('Chat')}
          </Link>
        )}
      </div>
      {/* Si el botón ya dice "Solicitud enviada" o "Amigos", el mismo aviso debajo sobra: solo se muestran los errores */}
      {msg && !sent && !isFriend && <p className="text-[11px] text-text-muted text-center normal-case">{msg}</p>}
    </div>
  );
}
