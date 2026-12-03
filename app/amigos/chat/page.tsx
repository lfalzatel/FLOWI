'use client';
import { compressImage, isChatImage } from '@/lib/chatImage';
import { BizConversation } from '@/components/chat/BizConversation';
import { useBizLinks } from '@/components/BizLinksProvider';
import { bizChatTime, bizChatTitle, bizChatUnread } from '@/lib/bizChat';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { Ban, Check, ChevronLeft, Lock, MessageCircle, MoreVertical, Pencil, Search, Send, Store, Timer, ImagePlus, Trash2, Users, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/layout/ConfirmDialog';
import { PageTourButton } from '@/components/tour/PageTourButton';
import { blockUser, reportUser, unblockUser } from '@/lib/chatSafety';
import { ChatLockGate, ChatOptionsSheet } from '@/components/chat/ChatExtras';
import { db } from '@/lib/firebase';
import { currentLocale, tr } from '@/lib/i18n';
import { useTheme } from '@/components/ThemeProvider';
import { useAuth } from '@/hooks/useAuth';
import { useFriends } from '@/components/FriendsProvider';
import { useChats } from '@/components/ChatsProvider';
import { Header } from '@/components/layout/Header';
import { BottomNav } from '@/components/layout/BottomNav';
import { Avatar } from '@/components/friends/Avatar';
import { PublicProfile, getPublicProfile } from '@/lib/friends';
import {
  ChatMessage, MAX_CHAT_TEXT, chatIdFor, clearChatForMe, clearedAt, deleteChatMessage, editChatMessage, chatPeer, chatTime, isUnread, lastExpired, markChatRead, msgExpired, sendChatMessage,
  setChatLocked, setChatTtl, setOpenChat, ttlLabel,
} from '@/lib/chat';

// Chat con amigos: sin ?u= muestra las conversaciones; con ?u=<uid> abre la conversación con ese amigo.
export default function ChatPage() {
  return <Suspense fallback={null}><ChatRouter /></Suspense>;
}

function ChatRouter() {
  const params = useSearchParams();
  const router = useRouter();
  const { user, loading } = useAuth();
  useEffect(() => { if (!loading && !user) router.push('/login'); }, [loading, user, router]);
  const peer = params.get('u');
  const biz = params.get('b'); // chat con un negocio (components/chat/BizConversation.tsx)
  return biz ? <BizConversation chatId={biz} debtId={params.get('d')} /> : peer ? <Conversation peerUid={peer} /> : <ChatList />;
}

const useIsTech = () => {
  const { theme } = useTheme();
  return theme === 'cyberpunk' || theme === 'kiloCode';
};

function GuestNotice({ isTech }: { isTech: boolean }) {
  return (
    <div className={`glass-card glass-static p-6 text-center space-y-2 ${isTech ? 'rounded-none' : 'rounded-2xl'}`}>
      <Users className="w-10 h-10 text-accent/50 mx-auto" />
      <p className="text-sm text-text-primary font-semibold">{tr('Para chatear con amigos necesitas una cuenta')}</p>
      <p className="text-xs text-text-muted">{tr('Vincula tu cuenta de Google desde Amigos.')}</p>
      <Link href="/amigos" className="inline-block text-xs font-semibold text-accent">{tr('Ir a Amigos')}</Link>
    </div>
  );
}

function timeLabel(ms: number) {
  if (!ms) return '';
  const d = new Date(ms);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString(currentLocale(), { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' });
}

// ── Chats de Soporte FLOWI (fuera de la lista de amigos) ──
function SupportChats({ uid, isAdmin, box, isTech }: { uid: string; isAdmin: boolean; box: string; isTech: boolean }) {
  const { chats } = useChats();
  const { friends } = useFriends();
  const list = useMemo(() => chats
    .filter(c => c.support && !friends.some(f => f.uid === chatPeer(c, uid)))
    .sort((a, b) => chatTime(b.lastAt) - chatTime(a.lastAt)), [chats, friends, uid]);
  // El administrador ve el nombre de cada persona; los demás ven "Soporte FLOWI"
  const [names, setNames] = useState<Record<string, PublicProfile>>({});
  useEffect(() => {
    if (!isAdmin) return;
    const missing = list.map(c => chatPeer(c, uid)).filter(p => !names[p]);
    if (!missing.length) return;
    Promise.all(missing.map(p => getPublicProfile(p).catch(() => null)))
      .then(ps => setNames(n => ({ ...n, ...Object.fromEntries(ps.filter(Boolean).map(p => [p!.uid, p!])) })));
  }, [list, isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list.length) return null;
  return (
    <section className="space-y-1.5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">{tr('Soporte FLOWI')}</p>
      <ul className={`glass-card px-3 divide-y divide-glass-border ${box}`}>
        {list.map(c => {
          const peer = chatPeer(c, uid);
          const unread = isUnread(c, uid);
          const p = isAdmin ? (names[peer] || { uid: peer, name: tr('Usuario'), username: '' }) : { uid: peer, name: tr('Soporte FLOWI'), photo: '/icons/icon-192.png', username: '' };
          return (
            <li key={c.id}>
              <Link href={`/amigos/chat?u=${peer}`} className="flex items-center gap-3 py-3">
                <Avatar p={p} isTech={isTech} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <p className={`text-sm truncate flex-1 ${unread ? 'font-bold' : 'font-semibold'} text-text-primary`}>{p.name}</p>
                    <span className={`text-[10px] shrink-0 ${unread ? 'text-accent font-semibold' : 'text-text-muted'}`}>{timeLabel(chatTime(c.lastAt))}</span>
                  </div>
                  <p className={`text-xs truncate ${unread ? 'text-text-primary' : 'text-text-muted'}`}>
                    {lastExpired(c) ? tr('Mensaje temporal vencido') : `${c.lastFrom === uid ? `${tr('Tú')}: ` : ''}${c.lastText || ''}`}
                  </p>
                </div>
                {unread && <span className="w-2.5 h-2.5 rounded-full bg-accent shrink-0" aria-label={tr('Mensaje nuevo')} />}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ── Lista de conversaciones ──
function ChatList() {
  const isTech = useIsTech();
  const { user, profile } = useAuth();
  const { friends, ready } = useFriends();
  const { chats, unavailable, blocked } = useChats();
  const { chats: bizChats } = useBizLinks();
  const lockedChats = profile?.lockedChats || [];
  const [q, setQ] = useState('');
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const uid = user?.uid || '';
  const box = isTech ? 'rounded-none' : 'rounded-2xl';

  // Primero los amigos con conversación (la más reciente arriba), luego el resto por nombre
  const rows = useMemo(() => {
    const byPeer = new Map(chats.map(c => [chatPeer(c, uid), c]));
    const withChat = friends.filter(f => byPeer.has(f.uid))
      .sort((a, b) => chatTime(byPeer.get(b.uid)!.lastAt) - chatTime(byPeer.get(a.uid)!.lastAt));
    const rest = friends.filter(f => !byPeer.has(f.uid));
    // Buscador: por nombre o @usuario (sin importar tildes)
    const words = norm(q.trim().replace(/^@/, '')).split(/\s+/).filter(Boolean);
    return [...withChat, ...rest]
      .filter(f => !words.length || words.every(w => norm(`${f.name} ${f.username}`).includes(w)))
      .map(f => ({ f, c: byPeer.get(f.uid) }));
  }, [chats, friends, uid, q]);

  return (
    <div className="relative min-h-screen flex flex-col bg-deep">
      <Header />
      <main className={`relative flex-1 max-w-2xl mx-auto w-full p-4 pb-32 space-y-5 animate-fade-in-up ${isTech ? 'font-mono' : ''}`}>
        <div className="flex items-center gap-3">
          <Link href="/amigos" aria-label={tr('Volver')} className={`p-2 -ml-2 shrink-0 bg-glass border ${isTech ? 'border-accent/30 rounded-none text-accent' : 'border-glass-border rounded-full text-text-primary'}`}>
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <div className="min-w-0">
            <h1 className={`text-xl sm:text-2xl font-bold leading-tight truncate ${isTech ? 'text-accent uppercase tracking-wider' : 'font-syne text-text-primary'}`}>{tr('Chat')}</h1>
            <p className="text-xs text-text-muted">{tr('Habla con tus amigos de FLOWI. Solo ustedes dos ven los mensajes.')}</p>
          </div>
          <PageTourButton id="chat" className="ml-auto shrink-0" />
        </div>

        {user?.isAnonymous ? <GuestNotice isTech={isTech} /> : (
          <>
            {unavailable && (
              <p className={`p-3 text-xs text-amber-300 border border-amber-400/40 bg-amber-400/10 ${box}`}>
                {tr('El chat todavía no está activado en la base de datos. Muy pronto vas a poder escribirles a tus amigos.')}
              </p>
            )}
            {/* Buscador de chats */}
            {friends.length > 0 && (
              <div data-tour="chat-search" className={`flex items-center gap-2 px-3 py-2.5 bg-glass border ${isTech ? 'rounded-none border-accent/30' : 'rounded-2xl border-glass-border'}`}>
                <Search className="w-4 h-4 text-text-muted shrink-0" />
                <input autoComplete="off" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('Buscar un chat')}
                       aria-label={tr('Buscar un chat')} className="flex-1 min-w-0 bg-transparent text-sm text-text-primary placeholder-text-muted focus:outline-none" />
                {q && <button type="button" onClick={() => setQ('')} aria-label={tr('Borrar búsqueda')} className="text-text-muted"><X className="w-4 h-4" /></button>}
              </div>
            )}
            {/* Chats de negocios: aparte de los de amigos (🏪), aunque sea la misma persona */}
            {bizChats.length > 0 && (
              <section className="space-y-1.5" data-tour="chat-biz">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">{tr('Negocios')}</p>
                <ul className={`glass-card px-3 divide-y divide-glass-border ${box}`}>
                  {bizChats.map(c => {
                    const unread = bizChatUnread(c, uid);
                    return (
                      <li key={c.id}>
                        <Link href={`/amigos/chat?b=${encodeURIComponent(c.id)}`} className="flex items-center gap-3 py-3">
                          <span className="w-10 h-10 shrink-0 rounded-full bg-amber-400/15 flex items-center justify-center"><Store className="w-5 h-5 text-amber-400" /></span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-baseline gap-2">
                              <p className={`text-sm truncate flex-1 ${unread ? 'font-bold' : 'font-semibold'} text-text-primary`}>{bizChatTitle(c, uid)}</p>
                              <span className={`text-[10px] shrink-0 ${unread ? 'text-accent font-semibold' : 'text-text-muted'}`}>{timeLabel(bizChatTime(c.lastAt))}</span>
                            </div>
                            <p className={`text-xs truncate ${unread ? 'text-text-primary' : 'text-text-muted'}`}>{c.lastFrom === uid ? `${tr('Tú')}: ` : ''}{c.lastText || ''}</p>
                          </div>
                          {unread && <span className="w-2.5 h-2.5 rounded-full bg-accent shrink-0" aria-label={tr('Mensaje nuevo')} />}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted pt-2">{tr('Amigos')}</p>
              </section>
            )}
            {/* Soporte FLOWI: conversaciones que abrió un administrador (aunque no sean amigos) */}
            <SupportChats uid={uid} isAdmin={profile?.role === 'admin'} box={box} isTech={isTech} />
            {!ready ? (
              <div className="flex justify-center py-6"><div className="w-6 h-6 rounded-full border-2 border-accent border-t-transparent animate-spin" /></div>
            ) : q && !rows.length ? (
              <p className="text-center text-xs text-text-muted py-4">{tr('No hay chats con «{q}».', { q: q.trim() })}</p>
            ) : rows.length ? (
              <ul data-tour="chat-list" className={`glass-card px-3 divide-y divide-glass-border ${box}`}>
                {rows.map(({ f, c }) => {
                  const unread = !!c && isUnread(c, uid);
                  const isLocked = !!c && lockedChats.includes(c.id);
                  return (
                    <li key={f.uid}>
                      <Link href={`/amigos/chat?u=${f.uid}`} className="flex items-center gap-3 py-3">
                        <Avatar p={f} isTech={isTech} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline gap-2">
                            <p className={`text-sm truncate flex-1 ${unread ? 'font-bold text-text-primary' : 'font-semibold text-text-primary'}`}>{f.name}</p>
                            {isLocked && <Lock className="w-3.5 h-3.5 text-text-muted shrink-0" aria-label={tr('Chat bloqueado')} />}
                            {blocked.has(f.uid) && <Ban className="w-3.5 h-3.5 text-red-400 shrink-0" aria-label={tr('Contacto bloqueado')} />}
                            {c && <span className={`text-[10px] shrink-0 ${unread ? 'text-accent font-semibold' : 'text-text-muted'}`}>{timeLabel(chatTime(c.lastAt))}</span>}
                          </div>
                          <p className={`text-xs truncate ${unread ? 'text-text-primary' : 'text-text-muted'}`}>
                            {!c ? tr('Toca para escribirle')
                              : isLocked ? tr('Chat bloqueado')
                              : lastExpired(c) ? tr('Mensaje temporal vencido')
                              : chatTime(c.lastAt) <= clearedAt(c, uid) ? ''
                              : `${c.lastFrom === uid ? `${tr('Tú')}: ` : ''}${c.lastText || ''}`}
                          </p>
                        </div>
                        {unread && <span className="w-2.5 h-2.5 rounded-full bg-accent shrink-0" aria-label={tr('Mensaje nuevo')} />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className={`glass-card glass-static p-5 text-center space-y-2 ${box}`}>
                <MessageCircle className="w-9 h-9 text-accent/40 mx-auto" />
                <p className="text-sm text-text-primary">{tr('Todavía no tienes amigos para chatear')}</p>
                <Link href="/amigos" className="inline-block text-xs font-semibold text-accent">{tr('Buscar amigos')}</Link>
              </div>
            )}
          </>
        )}
      </main>
      <BottomNav />
    </div>
  );
}

// ── Conversación con un amigo ──
function Conversation({ peerUid }: { peerUid: string }) {
  const isTech = useIsTech();
  const { theme } = useTheme();
  const isLight = theme === 'light' || theme === 'nova';
  const { user, profile: myProfile } = useAuth();
  const { friends, ready } = useFriends();
  const { chats, blocked } = useChats();
  const isBlocked = blocked.has(peerUid);
  const uid = user?.uid || '';
  const chatId = uid ? chatIdFor(uid, peerUid) : '';
  const friend = friends.find(f => f.uid === peerUid);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const chat = chats.find(c => c.id === chatId);
  // Soporte FLOWI: el administrador puede escribirle a cualquiera; la otra persona ve "Soporte FLOWI" y responde ahí
  const amAdmin = myProfile?.role === 'admin';
  const isSupport = !!chat?.support;
  const supportView = isSupport && !amAdmin;
  // Tocar un mensaje propio muestra Editar / Eliminar
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [toDelete, setToDelete] = useState<ChatMessage | null>(null);
  const [askClear, setAskClear] = useState(false);
  const clearedMs = clearedAt(chat, uid);
  // ¿Es el último mensaje de la conversación? (entonces también se corrige el texto de la lista de chats)
  const isLastMsg = (m: ChatMessage) => {
    const real = (messages || []).filter(x => x.kind !== 'ttl' && !msgExpired(x));
    return chat?.lastFrom === uid && real[real.length - 1]?.id === m.id;
  };
  const startEdit = (m: ChatMessage) => { setSelected(null); setEditing(m); setText(m.text); setTimeout(() => inputRef.current?.focus(), 50); };
  const cancelEdit = () => { setEditing(null); setText(''); };
  const removeMsg = async (m: ChatMessage) => {
    setToDelete(null); setError('');
    try { await deleteChatMessage(uid, peerUid, m.id, isLastMsg(m), tr('Mensaje eliminado')); if (editing?.id === m.id) cancelEdit(); }
    catch { setError(tr('No se pudo eliminar. Revisa tu conexión.')); }
  };
  const ttl = chat?.ttl || 0;
  const isLocked = !!myProfile?.lockedChats?.includes(chatId);
  const [unlocked, setUnlocked] = useState(false);
  const hidden = isLocked && !unlocked; // bloqueado: no se cargan ni se muestran los mensajes
  const [showOptions, setShowOptions] = useState(false);
  // Los mensajes temporales desaparecen apenas vencen (se revisa cada 30 segundos)
  const [, setTick] = useState(0);
  useEffect(() => { if (!ttl && !messages?.some(m => m.expiresAt)) return; const t = setInterval(() => setTick(n => n + 1), 30000); return () => clearInterval(t); }); // eslint-disable-line react-hooks/exhaustive-deps

  // La conversación ocupa justo la parte visible de la pantalla: al abrir el teclado se encoge (como en
  // WhatsApp) en vez de que el navegador corra la página y los mensajes queden fuera de la vista
  // El encabezado de la app queda fuera (como en las demás páginas, así su menú de perfil funciona):
  // la conversación va justo debajo de él
  const [view, setView] = useState<{ h: number; top: number; header: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    const headerEl = document.querySelector('header');
    const update = () => setView({
      h: vv ? vv.height : window.innerHeight,
      top: vv ? vv.offsetTop : 0,
      header: headerEl ? Math.round(headerEl.getBoundingClientRect().height) : 64,
    });
    update();
    const ro = headerEl ? new ResizeObserver(update) : null;
    if (headerEl) ro!.observe(headerEl);
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      ro?.disconnect();
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  const toBottom = () => { const el = scrollRef.current; if (el) el.scrollTop = el.scrollHeight; };
  useEffect(toBottom, [view?.h]); // al abrir o cerrar el teclado, se sigue viendo lo último

  // Si ya no son amigos se sigue viendo la conversación (con el nombre de su perfil público)
  useEffect(() => {
    if (friend || !ready || !uid) return;
    getPublicProfile(peerUid).then(setProfile).catch(() => {});
  }, [friend, ready, peerUid, uid]);
  const person: PublicProfile = supportView ? { uid: peerUid, name: tr('Soporte FLOWI'), photo: '/icons/icon-192.png', username: '' }
    : friend || profile || { uid: peerUid, name: tr('Amigo'), username: '' };

  // Mientras está abierta, no se avisa de sus mensajes
  useEffect(() => {
    if (!chatId) return;
    setOpenChat(chatId);
    return () => setOpenChat(null);
  }, [chatId]);

  // Mensajes en vivo (los últimos 200)
  useEffect(() => {
    if (!chatId || user?.isAnonymous || hidden) return;
    setMessages(null);
    const q = query(collection(db, 'fl_chats', chatId, 'messages'), orderBy('createdAt', 'desc'), limit(200));
    return onSnapshot(q, snap => {
      setMessages(snap.docs.map(d => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Omit<ChatMessage, 'id'>) })).reverse());
    }, err => {
      setMessages([]);
      if ((err as any)?.code === 'permission-denied') setError(tr('El chat todavía no está activado en la base de datos.'));
    });
  }, [chatId, user?.isAnonymous, hidden]);

  // Al llegar mensajes: bajar hasta el último y marcar como leído
  useEffect(() => {
    toBottom();
    if (!hidden && chat && uid && isUnread(chat, uid)) markChatRead(chatId, uid).catch(() => {});
  }, [messages?.length, chat?.lastAt?.toMillis?.(), hidden]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fotos: se achican en el celular y van dentro del mensaje (lib/chatImage.ts)
  const [photo, setPhoto] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pickPhoto = async (f?: File) => {
    if (!f) return;
    try { setPhoto(await compressImage(f)); setError(''); } catch { setError(tr('No se pudo usar esa foto. Prueba con otra.')); }
  };
  const send = async () => {
    const t = text.trim();
    if ((!t && !photo) || sending || !uid) return;
    setSending(true); setError('');
    if (editing) {
      const m = editing;
      try {
        if (t !== m.text) await editChatMessage(uid, peerUid, m.id, t, isLastMsg(m));
        setEditing(null); setText('');
      } catch { setError(tr('No se pudo guardar el cambio. Revisa tu conexión.')); }
      finally { setSending(false); }
      return;
    }
    setText('');
    const img = photo; setPhoto(null);
    try { await sendChatMessage(uid, peerUid, t, ttl, img || undefined, !friend && amAdmin && !isSupport); }
    catch (e: any) {
      setText(t); setPhoto(img);
      setError(e?.code === 'permission-denied'
        ? tr('No se pudo enviar: solo puedes escribirles a tus amigos.')
        : tr('No se pudo enviar. Revisa tu conexión.'));
    } finally { setSending(false); }
  };

  const box = isTech ? 'rounded-none' : 'rounded-2xl';
  const canWrite = (!!friend || isSupport || amAdmin) && !isBlocked;

  return (
    <>
    <Header />
    <div className="fixed inset-x-0 flex flex-col"
         style={view ? { top: view.top + view.header, height: Math.max(200, view.h - view.header) } : { top: 64, height: 'calc(100dvh - 64px)' }}>
      <main className={`relative flex-1 min-h-0 max-w-2xl mx-auto w-full px-4 pt-2 flex flex-col ${isTech ? 'font-mono' : ''}`}>
        <div className="shrink-0 flex items-center gap-3 mb-3">
          <Link href="/amigos/chat" aria-label={tr('Volver')} className={`p-2 -ml-2 shrink-0 bg-glass border ${isTech ? 'border-accent/30 rounded-none text-accent' : 'border-glass-border rounded-full text-text-primary'}`}>
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <Avatar p={person} isTech={isTech} />
          <div className="min-w-0">
            <h1 className={`text-base font-bold leading-tight truncate ${isTech ? 'text-accent uppercase' : 'font-syne text-text-primary'}`}>{person.name}</h1>
            {supportView ? <p className="text-[11px] text-accent truncate">{tr('Equipo de FLOWI')}</p>
              : person.username && <p className="text-[11px] text-text-muted truncate">@{person.username}{amAdmin && (isSupport || !friend) ? ` · ${tr('Soporte')}` : ''}</p>}
          </div>
          {!user?.isAnonymous && !hidden && (
            <button type="button" onClick={() => setShowOptions(true)} aria-label={tr('Opciones del chat')}
                    className={`ml-auto p-2 -mr-2 shrink-0 text-text-secondary hover:text-accent ${isTech ? 'rounded-none' : 'rounded-full'}`}>
              <MoreVertical className="w-5 h-5" />
            </button>
          )}
        </div>
        {ttl > 0 && !hidden && (
          <button type="button" onClick={() => setShowOptions(true)} className="shrink-0 -mt-1 mb-2 mx-auto flex items-center gap-1.5 px-3 py-1 text-[11px] text-accent border border-accent/30 bg-accent/5 rounded-full">
            <Timer className="w-3.5 h-3.5" /> {tr('Mensajes temporales: {a}', { a: tr(ttlLabel(ttl)) })}
          </button>
        )}

        {user?.isAnonymous ? <GuestNotice isTech={isTech} /> : hidden ? (
          <div className="flex-1 min-h-0 overflow-y-auto"><ChatLockGate uid={uid} name={person.name} isTech={isTech} onUnlock={() => setUnlocked(true)} /></div>
        ) : (
          <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-4 px-4" aria-live="polite">
          {/* Los mensajes se apilan desde abajo, junto a la barra para escribir */}
          <div className="min-h-full flex flex-col justify-end gap-1.5 pb-3">
            {messages === null ? (
              <div className="flex justify-center py-6"><div className="w-6 h-6 rounded-full border-2 border-accent border-t-transparent animate-spin" /></div>
            ) : !messages.some(m => chatTime(m.createdAt) > clearedMs) ? (
              <div className={`glass-card glass-static p-5 text-center space-y-1 ${box}`}>
                <MessageCircle className="w-9 h-9 text-accent/40 mx-auto" />
                <p className="text-sm text-text-primary">{tr('Escríbele a {a}', { a: person.name.split(/\s+/)[0] })}</p>
                <p className="text-[11px] text-text-muted">{tr('Le llega al instante dentro de FLOWI.')}</p>
              </div>
            ) : messages.filter(m => !msgExpired(m) && chatTime(m.createdAt) > clearedMs).map((m, i, shown) => {
              const mine = m.from === uid;
              const t = chatTime(m.createdAt);
              const prevT = i ? chatTime(shown[i - 1].createdAt) : 0;
              const newDay = !prevT || new Date(prevT).toDateString() !== new Date(t).toDateString();
              return (
                <div key={m.id}>
                  {newDay && t > 0 && (
                    <p className="text-center text-[10px] text-text-muted py-2">
                      {new Date(t).toLocaleDateString(currentLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}
                    </p>
                  )}
                  {m.kind === 'ttl' ? (
                    <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-text-muted py-1.5">
                      <Timer className="w-3.5 h-3.5 shrink-0" />
                      {m.ttl
                        ? (mine ? tr('Activaste los mensajes temporales: {b}', { b: tr(ttlLabel(m.ttl)) })
                                : tr('{a} activó los mensajes temporales: {b}', { a: person.name.split(/\s+/)[0], b: tr(ttlLabel(m.ttl)) }))
                        : (mine ? tr('Desactivaste los mensajes temporales')
                                : tr('{a} desactivó los mensajes temporales', { a: person.name.split(/\s+/)[0] }))}
                    </p>
                  ) : (
                  <div className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <div onClick={mine && canWrite ? () => setSelected(s => (s === m.id ? null : m.id)) : undefined}
                         role={mine && canWrite ? 'button' : undefined} aria-label={mine && canWrite ? tr('Opciones del mensaje') : undefined}
                         className={`max-w-[80%] px-3 py-2 text-sm whitespace-pre-wrap break-words ${mine && canWrite ? 'cursor-pointer select-none' : ''} ${editing?.id === m.id || selected === m.id ? 'ring-2 ring-accent/50' : ''} ${isTech ? 'rounded-none' : 'rounded-2xl'} ${mine
                      ? `bg-accent ${isLight ? 'text-white' : 'text-black'} ${isTech ? '' : 'rounded-br-md'}`
                      : `glass-card glass-static text-text-primary ${isTech ? '' : 'rounded-bl-md'}`}`}>
                      {isChatImage(m.image) && (
                        <img src={m.image} alt={tr('Foto')} onClick={e => { e.stopPropagation(); setZoom(m.image!); }}
                             className={`max-h-64 w-auto mb-1 cursor-zoom-in ${isTech ? 'rounded-none' : 'rounded-xl'}`} />
                      )}
                      {m.text}
                      <span className={`block text-[9px] mt-0.5 text-right ${mine ? 'opacity-70' : 'text-text-muted'}`}>{m.editedAt ? `${tr('Editado')} · ` : ''}{t ? new Date(t).toLocaleTimeString(currentLocale(), { hour: 'numeric', minute: '2-digit' }) : ''}</span>
                    </div>
                    {selected === m.id && (
                      <div className={`mt-1 flex gap-1 p-1 glass-dropdown border border-glass-border/50 shadow-lg animate-slide-down ${isTech ? 'rounded-none' : 'rounded-xl'}`}>
{!m.image && (
                        <button type="button" onClick={() => startEdit(m)}
                                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-glass ${isTech ? 'rounded-none' : 'rounded-lg'}`}>
                          <Pencil className="w-3.5 h-3.5" /> {tr('Editar')}
                        </button>
                        )}
                        <button type="button" onClick={() => { setSelected(null); setToDelete(m); }}
                                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-400/10 ${isTech ? 'rounded-none' : 'rounded-lg'}`}>
                          <Trash2 className="w-3.5 h-3.5" /> {tr('Eliminar')}
                        </button>
                      </div>
                    )}
                  </div>
                  )}
                </div>
              );
            })}
          </div>
          </div>
        )}
      </main>

      {zoom && (
        <div className="fixed inset-0 z-[300] bg-black/90 flex items-center justify-center p-4" onClick={() => setZoom(null)}>
          <img src={zoom} alt={tr('Foto')} className="max-w-full max-h-full object-contain" />
        </div>
      )}
      {/* Barra para escribir, abajo (sube con el teclado) */}
      {!user?.isAnonymous && !hidden && (
        <div className="shrink-0 bg-[color-mix(in_srgb,var(--bg-deep)_92%,transparent)] backdrop-blur-xl border-t border-glass-border"
             style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          <div className="max-w-2xl mx-auto px-4 pt-3">
            {error && <p className="text-xs text-amber-300 mb-2">{error}</p>}
            {editing && (
              <div className="flex items-center gap-2 mb-2 pl-3 border-l-2 border-accent">
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-semibold text-accent">{tr('Editando mensaje')}</p>
                  <p className="text-xs text-text-muted truncate">{editing.text}</p>
                </div>
                <button type="button" onClick={cancelEdit} aria-label={tr('Cancelar')} className="p-1.5 text-text-muted hover:text-text-primary"><X className="w-4 h-4" /></button>
              </div>
            )}
            {canWrite || !ready ? (
              <>
              {photo && (
                <div className="flex items-center gap-2 mb-2">
                  <img src={photo} alt="" className="h-16 w-auto rounded-lg" />
                  <span className="text-[11px] text-text-muted flex-1">{tr('Foto lista ({a} KB). Se borra sola en 30 días.', { a: Math.round(photo.length * 0.75 / 1024) })}</span>
                  <button type="button" aria-label={tr('Quitar foto')} onClick={() => setPhoto(null)} className="p-1 text-text-muted"><X className="w-4 h-4" /></button>
                </div>
              )}
              <form onSubmit={e => { e.preventDefault(); send(); }} className="flex items-end gap-2">
                {!editing && (
                  <>
                    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => { pickPhoto(e.target.files?.[0]); e.target.value = ''; }} />
                    <button type="button" aria-label={tr('Enviar foto')} onClick={() => fileRef.current?.click()} disabled={!canWrite}
                            className={`w-11 h-11 shrink-0 flex items-center justify-center border border-glass-border text-accent disabled:opacity-40 ${isTech ? 'rounded-none' : 'rounded-full'}`}><ImagePlus className="w-5 h-5" /></button>
                  </>
                )}
                <textarea ref={inputRef} value={text} onChange={e => setText(e.target.value.slice(0, MAX_CHAT_TEXT))} rows={1}
                          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); } }}
                          placeholder={tr('Escribe un mensaje…')} aria-label={tr('Mensaje')}
                          className={`flex-1 min-w-0 max-h-32 resize-none px-3 py-2.5 bg-glass border border-glass-border text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent/60 ${box}`} />
                <button type="submit" disabled={(!text.trim() && !photo) || sending || !canWrite} aria-label={editing ? tr('Guardar cambio') : tr('Enviar')}
                        className={`w-11 h-11 shrink-0 flex items-center justify-center bg-gradient-to-br from-accent to-accent-dim ${isLight ? 'text-white' : 'text-black'} disabled:opacity-40 ${isTech ? 'rounded-none' : 'rounded-full'}`}>
                  {editing ? <Check className="w-5 h-5" /> : <Send className="w-5 h-5" />}
                </button>
              </form>
              </>
            ) : isBlocked ? (
              <div className="flex items-center gap-2 pb-1">
                <Ban className="w-4 h-4 text-red-400 shrink-0" />
                <p className="flex-1 text-xs text-text-muted">{tr('Bloqueaste a {a}. No pueden escribirse.', { a: person.name.split(/\s+/)[0] })}</p>
                <button type="button" onClick={() => unblockUser(uid, peerUid).catch(() => setError(tr('No se pudo guardar. Revisa tu conexión.')))}
                        className="shrink-0 text-xs font-semibold text-accent">{tr('Desbloquear')}</button>
              </div>
            ) : (
              <p className="text-xs text-text-muted text-center pb-1">{tr('Ya no son amigos en FLOWI: puedes leer la conversación, pero no escribir.')}</p>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog isOpen={!!toDelete} title={tr('¿Eliminar mensaje?')}
        message={tr('Se borra para los dos. No se puede deshacer.')} confirmText={tr('Eliminar')} cancelText={tr('Cancelar')}
        onConfirm={() => toDelete && removeMsg(toDelete)} onCancel={() => setToDelete(null)} />
      <ConfirmDialog isOpen={askClear} title={tr('¿Vaciar chat?')}
        message={tr('Se borran todos los mensajes de esta conversación solo para ti. {a} los sigue viendo. No se puede deshacer.', { a: person.name.split(/\s+/)[0] })}
        confirmText={tr('Vaciar')} cancelText={tr('Cancelar')}
        onConfirm={async () => { setAskClear(false); setError(''); try { await clearChatForMe(chatId, uid); } catch { setError(tr('No se pudo vaciar el chat. Revisa tu conexión.')); } }}
        onCancel={() => setAskClear(false)} />

      {showOptions && uid && (
        <ChatOptionsSheet uid={uid} peerName={person.name} locked={isLocked} ttl={ttl} blocked={isBlocked} isTech={isTech} onClose={() => setShowOptions(false)}
          onClear={chat ? () => { setShowOptions(false); setAskClear(true); } : undefined}
          onBlock={async (v) => { if (v) await blockUser(uid, peerUid); else await unblockUser(uid, peerUid); setShowOptions(false); }}
          onReport={async (reason, details, alsoBlock) => {
            await reportUser({ myUid: uid, myName: myProfile?.name || user?.displayName || '', otherUid: peerUid, otherName: person.name,
              chatId, reason, details, messages: messages || [] });
            if (alsoBlock) await blockUser(uid, peerUid);
          }}
          onLock={async (v) => { await setChatLocked(uid, chatId, v); if (v) setUnlocked(true); setShowOptions(false); }}
          onTtl={async (sec) => { await setChatTtl(uid, peerUid, sec); setShowOptions(false); }} />
      )}
    </div>
    </>
  );
}
