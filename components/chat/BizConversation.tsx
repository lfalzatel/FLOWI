'use client';
import { currentLocale, tr } from '@/lib/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { ChevronLeft, ImagePlus, Loader2, Send, Store, Trash2, X } from 'lucide-react';
import { db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/components/ThemeProvider';
import { useBizLinks } from '@/components/BizLinksProvider';
import { Header } from '@/components/layout/Header';
import { BizChatBase, BizMessage, bizChatTitle, deleteBizMessage, markBizChatRead, sendBizMessage } from '@/lib/bizChat';
import { compressImage, isChatImage } from '@/lib/chatImage';

// Conversación con un negocio (o, para el dueño, con un cliente de su negocio). Distinta del chat de
// amigos: otra colección, otro nombre y el ícono 🏪. Se puede enviar texto y fotos (comprimidas).
export function BizConversation({ chatId, debtId }: { chatId: string; debtId?: string | null }) {
  const { theme } = useTheme();
  const isTech = theme === 'cyberpunk' || theme === 'kiloCode';
  const { user } = useAuth();
  const me = user?.uid || '';
  const { chats, forDebt, links } = useBizLinks();
  const chat = chats.find(c => c.id === chatId);
  // Datos de la conversación: del chat si ya existe; si no, del fiado vinculado
  const link = (debtId && forDebt(debtId)) || links.find(l => `${l.bizKey}__${l.customer}` === chatId);
  const base: BizChatBase | null = chat
    ? { owner: chat.owner, customer: chat.customer, users: chat.users, bizKey: chat.bizKey, bizName: chat.bizName, customerName: chat.customerName, debtId: chat.debtId }
    : link ? { owner: link.owner, customer: link.customer, users: link.users, bizKey: link.bizKey, bizName: link.bizName, customerName: link.customerName, debtId: link.id } : null;

  const [messages, setMessages] = useState<BizMessage[]>([]);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chat) { setMessages([]); return; } // todavía no hay conversación: se crea con el primer mensaje
    const q = query(collection(db, 'fl_biz_chats', chatId, 'messages'), orderBy('createdAt', 'asc'), limit(300));
    return onSnapshot(q, snap => setMessages(snap.docs.map(d => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Omit<BizMessage, 'id'>) }))), () => {});
  }, [chatId, !!chat]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (chat && me) markBizChatRead(chatId, me); }, [chatId, chat?.lastAt, me]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages.length]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr('');
    try { setPhoto(await compressImage(f)); }
    catch { setErr(tr('No se pudo usar esa foto. Prueba con otra.')); }
  };
  const send = async () => {
    if (!base || busy || (!text.trim() && !photo)) return;
    setBusy(true); setErr('');
    try { await sendBizMessage(base, me, text, photo || undefined); setText(''); setPhoto(null); }
    catch { setErr(tr('No se pudo enviar. Revisa tu conexión.')); }
    finally { setBusy(false); }
  };
  const title = base ? bizChatTitle(base, me) : tr('Chat del negocio');
  const box = isTech ? 'rounded-none' : 'rounded-2xl';
  const fmtTime = (m: BizMessage) => {
    const t = m.createdAt?.toMillis?.();
    return t ? new Date(t).toLocaleString(currentLocale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  };
  const visible = useMemo(() => messages.filter(m => !m.expiresAt || (m.expiresAt.toMillis?.() || 0) > Date.now() || !m.image), [messages]);

  return (
    <div className="relative min-h-screen flex flex-col bg-deep">
      <Header />
      <main className={`relative flex-1 max-w-2xl mx-auto w-full p-4 pb-40 space-y-3 ${isTech ? 'font-mono' : ''}`}>
        <div className="flex items-center gap-3">
          <Link href="/amigos/chat" aria-label={tr('Volver')} className={`p-2 -ml-2 shrink-0 bg-glass border ${isTech ? 'border-accent/30 rounded-none text-accent' : 'border-glass-border rounded-full text-text-primary'}`}>
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <span className="w-10 h-10 shrink-0 rounded-full bg-amber-400/15 flex items-center justify-center"><Store className="w-5 h-5 text-amber-400" /></span>
          <div className="min-w-0">
            <p className={`text-base font-bold truncate ${isTech ? 'text-accent uppercase' : 'text-text-primary font-syne'}`}>{title}</p>
            <p className="text-[11px] text-amber-400">{tr('Chat del negocio · aparte de tus chats personales')}</p>
          </div>
        </div>

        {!base ? (
          <p className={`glass-card p-4 text-sm text-text-secondary ${box}`}>{tr('Este chat solo se abre entre un negocio y un cliente con un fiado vinculado.')}</p>
        ) : (
          <div className="space-y-2">
            {!visible.length && <p className="text-center text-xs text-text-muted py-6">{tr('Escribe el primer mensaje. Puedes enviar fotos, como el comprobante de un pago.')}</p>}
            {visible.map(m => {
              const mine = m.from === me;
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`group max-w-[80%] px-3 py-2 ${isTech ? 'rounded-none' : 'rounded-2xl'} ${mine ? 'bg-accent/20 border border-accent/30' : 'bg-glass border border-glass-border'}`}>
                    {isChatImage(m.image) && (
                      <button type="button" onClick={() => setZoom(m.image!)} className="block mb-1">
                        <img src={m.image} alt={tr('Foto')} className={`max-h-64 w-auto ${isTech ? 'rounded-none' : 'rounded-xl'}`} />
                      </button>
                    )}
                    {m.text && <p className="text-sm text-text-primary whitespace-pre-wrap break-words">{m.text}</p>}
                    <div className="flex items-center justify-end gap-2">
                      <span className="text-[10px] text-text-muted">{fmtTime(m)}</span>
                      {mine && (
                        <button type="button" aria-label={tr('Eliminar mensaje')} onClick={() => deleteBizMessage(chatId, m.id).catch(() => {})}
                                className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-text-muted hover:text-red-400"><Trash2 className="w-3 h-3" /></button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
        )}
      </main>

      {base && (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-deep/95 backdrop-blur border-t border-glass-border" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          <div className="max-w-2xl mx-auto px-3 pt-2 space-y-2">
            {photo && (
              <div className="flex items-center gap-2">
                <img src={photo} alt="" className="h-16 w-auto rounded-lg" />
                <span className="text-[11px] text-text-muted flex-1">{tr('Foto lista ({a} KB). Se borra sola en 30 días.', { a: Math.round(photo.length * 0.75 / 1024) })}</span>
                <button type="button" aria-label={tr('Quitar foto')} onClick={() => setPhoto(null)} className="p-1 text-text-muted"><X className="w-4 h-4" /></button>
              </div>
            )}
            {err && <p className="text-xs text-red-400">{err}</p>}
            <div className="flex items-end gap-2">
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
              <button type="button" aria-label={tr('Enviar foto')} onClick={() => fileRef.current?.click()}
                      className={`p-2.5 border border-glass-border text-accent shrink-0 ${isTech ? 'rounded-none' : 'rounded-full'}`}><ImagePlus className="w-5 h-5" /></button>
              <textarea value={text} onChange={e => setText(e.target.value)} rows={1} maxLength={1000} placeholder={tr('Escribe un mensaje')}
                        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                        className={`flex-1 min-w-0 resize-none bg-glass border border-glass-border px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent ${isTech ? 'rounded-none' : 'rounded-2xl'}`} />
              <button type="button" aria-label={tr('Enviar')} onClick={send} disabled={busy || (!text.trim() && !photo)}
                      className={`p-2.5 bg-accent text-black shrink-0 disabled:opacity-40 ${isTech ? 'rounded-none' : 'rounded-full'}`}>
                {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {zoom && (
        <div className="fixed inset-0 z-[300] bg-black/90 flex items-center justify-center p-4" onClick={() => setZoom(null)}>
          <img src={zoom} alt={tr('Foto')} className="max-w-full max-h-full object-contain" />
        </div>
      )}
    </div>
  );
}
