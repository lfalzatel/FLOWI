'use client';
import { currentLocale, tr } from '@/lib/i18n';
import { useState } from 'react';
import { Loader2, MessageCircle, Search, Send } from 'lucide-react';
import { Sheet } from '@/components/ui';
import { useFriends } from '@/components/FriendsProvider';
import { PublicProfile, inviteLink, searchPeople, sendFriendRequest } from '@/lib/friends';
import { SentExpenseInput, receiptWhatsappText, sendExpenseToFriend } from '@/lib/sentExpenses';

// "Enviar a un amigo": el gasto es 100 % de otra persona. A un amigo de FLOWI le llega a su app para
// aceptarlo; a quien no tiene FLOWI se le manda por WhatsApp con el detalle y la invitación.
// No se guarda nada en tus gastos ni toca tus cuentas.
export function SendToFriendSheet({ data, money, onClose, onSent }: {
  data: SentExpenseInput;
  money: (n: number) => string;
  /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTech?: boolean;
  onClose: () => void;
  onSent: (msg: string) => void;
}) {
  const { me, friends, outgoing } = useFriends();
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<PublicProfile[] | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(''); // p. ej. se envió solicitud de amistad: el gasto todavía no se envía
  const chip = 'rounded-full t-sq';
  const dateText = new Date(data.date).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' });

  const sendTo = async (p: PublicProfile) => {
    if (!me || busy) return;
    setBusy(p.uid); setError('');
    try {
      const isFriend = friends.some(f => f.uid === p.uid);
      if (!isFriend) {
        // Para enviarle un gasto deben ser amigos: se envía la solicitud y se avisa
        if (!outgoing.some(r => r.to === p.uid)) await sendFriendRequest(me, p);
        setInfo(tr('Le enviamos a {a} una solicitud de amistad. Cuando la acepte, vuelve a enviarle el gasto (o mándaselo por WhatsApp).', { a: p.name.split(/\s+/)[0] }));
        return;
      }
      await sendExpenseToFriend({ uid: me.uid, name: me.name }, p.uid, data);
      onSent(tr('Listo: le llegó a {a} para aceptarlo. No se guardó en tus gastos.', { a: p.name.split(/\s+/)[0] }));
    } catch (e) {
      console.error('No se pudo enviar el gasto', e);
      setError(tr('No se pudo enviar. Revisa tu conexión e inténtalo de nuevo.'));
    } finally { setBusy(null); }
  };

  const search = async () => {
    if (!me || q.trim().length < 2) return;
    setBusy('search');
    try { setFound(await searchPeople(q, me.uid)); } catch { setFound([]); } finally { setBusy(null); }
  };

  const wa = `https://wa.me/?text=${encodeURIComponent(receiptWhatsappText({
    toName: q, fromName: me?.name || '', data, money, dateText, invite: inviteLink(me?.username || me?.uid || ''),
  }))}`;

  const Person = ({ p }: { p: PublicProfile }) => (
    <button type="button" disabled={!!busy} onClick={() => sendTo(p)}
            className={`flex items-center gap-1.5 pl-1 pr-2.5 py-1 shrink-0 border border-accent/40 bg-accent/5 text-left hover:border-accent disabled:opacity-60 ${chip}`}>
      {p.photo
        ? <img src={p.photo} alt="" referrerPolicy="no-referrer" className="w-7 h-7 rounded-full object-cover" />
        : <span className="w-7 h-7 rounded-full bg-accent/20 text-accent font-bold flex items-center justify-center text-xs">{p.name.trim().charAt(0).toUpperCase()}</span>}
      <span className="leading-tight"><span className="block text-xs text-text-primary">{p.name}</span><span className="block text-[9px] text-text-muted">@{p.username}</span></span>
      {busy === p.uid && <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />}
    </button>
  );

  return (
    <Sheet variant="dialog" showClose onClose={onClose} z={140}>
      <div className="ui-icon-box mb-3 bg-accent/15 text-accent"><Send className="w-5 h-5" /></div>
      <h3 className="ui-title text-base mb-1 pr-8">{tr('Enviar a un amigo')}</h3>
      <p className="text-sm text-text-secondary leading-relaxed mb-3">
        {tr('Este gasto es de otra persona ({a}). Le llega a su FLOWI con los productos y no se guarda en tus gastos ni toca tus cuentas.', { a: money(data.amount) })}
      </p>

      {friends.length > 0 && (
        <>
          <p className="text-[11px] font-semibold text-accent mb-1.5">🔗 {tr('Tus amigos en FLOWI')}</p>
          <div className="flex gap-2 overflow-x-auto pb-2 mb-2" data-no-swipe>
            {friends.map(f => <Person key={f.uid} p={f} />)}
          </div>
        </>
      )}

      <div className={`flex items-center gap-2 px-3 py-2 bg-glass border border-glass-border rounded-xl t-sq`}>
        <Search className="w-4 h-4 text-text-muted shrink-0" />
        <input value={q} onChange={e => { setQ(e.target.value); setFound(null); }} onKeyDown={e => { if (e.key === 'Enter') search(); }}
               placeholder={tr('Buscar por nombre o @usuario')} autoComplete="off"
               className="flex-1 min-w-0 bg-transparent text-sm text-text-primary focus:outline-none" />
        <button type="button" onClick={search} disabled={q.trim().length < 2 || !!busy} className="text-xs font-semibold text-accent disabled:opacity-40">
          {busy === 'search' ? <Loader2 className="w-4 h-4 animate-spin" /> : tr('Buscar')}
        </button>
      </div>
      {found && (found.length
        ? <div className="flex gap-2 overflow-x-auto py-2" data-no-swipe>{found.slice(0, 8).map(p => <Person key={p.uid} p={p} />)}</div>
        : <p className="text-[11px] text-text-muted mt-2">{tr('No encontramos a nadie así en FLOWI.')}</p>)}

      <div className="mt-3 pt-3 border-t border-glass-border">
        <p className="text-[11px] text-text-muted mb-1.5">{tr('¿No tiene FLOWI? Mándale el recibo por WhatsApp con la invitación para que se cree la cuenta.')}</p>
        <a href={wa} target="_blank" rel="noopener noreferrer" onClick={() => onSent(tr('Abrimos WhatsApp con el recibo. No se guardó en tus gastos.'))}
           className={`w-full py-2.5 text-sm font-semibold flex items-center justify-center gap-2 bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 rounded-xl t-sq`}>
          <MessageCircle className="w-4 h-4" /> {tr('Enviar por WhatsApp')}
        </a>
      </div>
      {info && <p className="text-xs text-accent mt-2">{info}</p>}
      {error && <p className="text-xs text-red-400 mt-2">{error}</p>}
    </Sheet>
  );
}
