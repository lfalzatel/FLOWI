'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useInAppNotifications, InAppNotif } from '@/hooks/useInAppNotifications';
import { Bell, MessageCircle, X } from 'lucide-react';
import { tr } from '@/lib/i18n';

// Avisos emergentes: salen centrados arriba. Se quitan con la X, deslizando el dedo hacia un lado
// (o hacia arriba) o solos después de 15 s. Al quitarse siguen guardados en la campanita.
const SHOW_MS = 15000;
const SWIPE_PX = 70;

export function InAppToastStack() {
  const { notifications, hideToast } = useInAppNotifications();
  const visible = notifications.filter(n => !n.toastHidden).slice(0, 4);

  return (
    <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[200] flex flex-col gap-2 w-[min(360px,92vw)] pointer-events-none"
         aria-live="polite" aria-label={tr('Notificaciones')}>
      {visible.map((n) => (
        <InAppToast key={n.id} notif={n} onDismiss={() => hideToast(n.id)} />
      ))}
    </div>
  );
}

function InAppToast({ notif, onDismiss }: { notif: InAppNotif; onDismiss: () => void }) {
  const router = useRouter();
  const [dx, setDx] = useState(0);
  const [dy, setDy] = useState(0);
  const [held, setHeld] = useState(false); // mientras el dedo está encima no se va solo
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (held) return;
    const t = setTimeout(onDismiss, SHOW_MS);
    return () => clearTimeout(t);
  }, [notif.id, held]); // eslint-disable-line react-hooks/exhaustive-deps
  const Icon = notif.chatId ? MessageCircle : Bell;

  const onPointerDown = (e: React.PointerEvent) => {
    start.current = { x: e.clientX, y: e.clientY };
    moved.current = false;
    setHeld(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const x = e.clientX - start.current.x;
    const y = Math.min(0, e.clientY - start.current.y); // solo hacia arriba
    if (Math.abs(x) > 6 || Math.abs(y) > 6) moved.current = true;
    setDx(x); setDy(y);
  };
  const onPointerUp = () => {
    if (!start.current) return;
    start.current = null;
    setHeld(false);
    if (Math.abs(dx) > SWIPE_PX || dy < -SWIPE_PX / 2) { onDismiss(); return; }
    setDx(0); setDy(0);
  };

  const open = () => {
    if (moved.current || !notif.href) return;
    onDismiss();
    router.push(notif.href);
  };

  return (
    <div onClick={open}
         onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
         role={notif.href ? 'button' : undefined}
         style={{
           transform: `translate(${dx}px, ${dy}px)`,
           opacity: 1 - Math.min(0.7, Math.max(Math.abs(dx), Math.abs(dy) * 2) / 200),
           transition: start.current ? 'none' : 'transform .2s, opacity .2s',
           touchAction: 'pan-y',
         }}
         className={`pointer-events-auto select-none glass-card-strong flex items-start gap-3 p-3 rounded-2xl
                    border border-accent/20 shadow-xl shadow-black/30
                    animate-fade-in-up ${notif.href ? 'cursor-pointer' : ''}`}>
      <div className="w-8 h-8 rounded-xl bg-accent/15 flex items-center justify-center flex-shrink-0">
        <Icon className="w-4 h-4 text-accent" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-text-primary font-semibold text-sm leading-snug break-words">{notif.title}</p>
        {notif.body && <p className="text-text-secondary text-xs mt-0.5 leading-snug break-words">{notif.body}</p>}
      </div>
      <button onClick={(e) => { e.stopPropagation(); onDismiss(); }} onPointerDown={e => e.stopPropagation()}
              aria-label={tr('Cerrar')} className="text-text-muted hover:text-text-primary flex-shrink-0 p-1 -m-1">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
