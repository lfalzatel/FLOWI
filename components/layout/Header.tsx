'use client';
import { tr, useT } from '@/lib/i18n';
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LangMenu } from './LangMenu';
import { ProfileCapsule } from './ProfileCapsule';
import { X } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useInAppNotifications } from '@/hooks/useInAppNotifications';
import { useFriends } from '@/components/FriendsProvider';
import { useChats } from '@/components/ChatsProvider';
import { useAuth } from '@/hooks/useAuth';
import { chatPeer, isUnread } from '@/lib/chat';
import { GuestBanner } from '@/components/layout/GuestBanner';
import { RegionNotice } from '@/components/layout/RegionNotice';
import { useSharedLinks } from '@/components/SharedLinksProvider';
import { IncomingShared } from '@/components/shared/IncomingShared';
import { answerFriendRequest } from '@/lib/friends';
import { Avatar } from '@/components/friends/Avatar';
import { useReminders } from '@/hooks/useReminders';
import { getPendingDues, dueLabel, eventDueLabel, isPaymentReminder, ReminderDue } from '@/lib/reminderDue';
import { useData } from '@/components/DataProvider';
import { MarkPaidDialog } from '@/components/reminders/MarkPaidDialog';
import { Bell, Clock, Info, MessageCircle, Trophy } from 'lucide-react';
import { FlowLines } from '@/components/FlowLines';
import { GlitterParticles, GLITTER_THEMES } from '@/components/effects/GlitterParticles';

export function Header() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const [showLogoModal, setShowLogoModal] = useState(false);
  const { theme } = useTheme();
  const isTechTheme = theme === 'cyberpunk' || theme === 'kiloCode';

  // Publica la altura del encabezado (--header-h) para que los filtros fijos queden justo debajo
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const update = () => document.documentElement.style.setProperty('--header-h', `${el.offsetHeight}px`);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (showLogoModal) {
      document.documentElement.style.overflow = 'hidden';
    } else {
      document.documentElement.style.overflow = '';
    }
    return () => {
      document.documentElement.style.overflow = '';
    };
  }, [showLogoModal]);

  // Los mensajes de chat ya salen en la campanita como tarjeta con la foto (unreadChats): no repetirlos
  const { notifications: allInApp, dismiss: dismissInApp } = useInAppNotifications();
  const clearInApp = () => allInApp.filter(n => !n.chatId).forEach(n => dismissInApp(n.id));
  const notifications = allInApp.filter(n => !n.chatId);
  const { incoming: friendRequests, friends } = useFriends(); // solicitudes de amistad sin responder
  const { chats } = useChats();
  const { user, profile } = useAuth();
  const { incoming: sharedIncoming, deletedForMe, received: sentToMe, toConfirm: paysToConfirm } = useSharedLinks(); // gastos que te compartieron o te enviaron
  const { reminders } = useReminders();
  const [showDropdown, setShowDropdown] = useState(false);
  const [payingDue, setPayingDue] = useState<ReminderDue | null>(null);

  // Close dropdown on click outside
  useEffect(() => {
    if (!showDropdown) {
      document.documentElement.style.overflow = '';
      return;
    }
    
    // Prevent body scroll when dropdown is open on mobile
    if (window.innerWidth < 640) {
      document.documentElement.style.overflow = 'hidden';
    }
    
    const clickOut = (e: MouseEvent) => {
      // Si lo tocado ya no está en la pantalla (p. ej. la X de un aviso que se acaba de borrar), no cerrar
      if (!(e.target as Element).isConnected) return;
      if (!(e.target as Element).closest('#notif-dropdown') && !(e.target as Element).closest('#notif-bell')) {
        setShowDropdown(false);
      }
    };
    window.addEventListener('click', clickOut);
    return () => {
      window.removeEventListener('click', clickOut);
      document.documentElement.style.overflow = '';
    };
  }, [showDropdown]);

  // Pagos pendientes: vencidos sin pagar y los que vencen en los próximos 7 días
  // (un gasto ya registrado de esa categoría cerca del vencimiento cuenta como pagado)
  const { transactions } = useData();
  const upcomingReminders = getPendingDues(reminders, new Date(), transactions).slice(0, 6);
  // Mensajes de amigos sin leer (una fila por conversación)
  const myUid = user?.uid || '';
  const unreadChats = chats.filter(c => myUid && isUnread(c, myUid)).map(c => {
    const peer = chatPeer(c, myUid);
    return { id: c.id, peer, name: friends.find(f => f.uid === peer)?.name || tr('Un amigo'), photo: friends.find(f => f.uid === peer)?.photo, text: profile?.lockedChats?.includes(c.id) ? tr('🔒 Mensaje en un chat bloqueado') : (c.lastText || '') };
  });
  const unread = notifications.length + upcomingReminders.length + friendRequests.length + sharedIncoming.length + deletedForMe.length + sentToMe.length + paysToConfirm.length + unreadChats.length;

  // Dynamic colors for the logo based on theme
  let logoOuterColor = '#10B981'; // Default / Dark theme
  let logoInnerColor = '#3B82F6';
  let logoDotColor = '#3B82F6';
  
  if (theme === 'cyberpunk') {
    logoOuterColor = '#00FF41'; // Neon Green
    logoInnerColor = '#0FF0FC'; // Cyan
    logoDotColor = '#0FF0FC';
  } else if (theme === 'kiloCode') {
    logoOuterColor = '#F0DB4F'; // JS Yellow
    logoInnerColor = '#F97316'; // Orange
    logoDotColor = '#F97316';
  } else if (theme === 'nebula') {
    logoOuterColor = '#C4B5FD'; // Lavanda
    logoInnerColor = '#F0ABFC'; // Rosado
    logoDotColor = '#F97316';
  } else if (theme === 'obsidiana') {
    // Obsidiana: plata con un toque de azul hielo
    logoOuterColor = '#E5E7EB'; // Plata
    logoInnerColor = '#9BD7FF'; // Hielo
    logoDotColor = '#9BD7FF';
  } else if (theme === 'carbon') {
    // Carbón y oro: dorado apagado con trazo marfil
    logoOuterColor = '#C9A86A'; // Oro
    logoInnerColor = '#F3EBDD'; // Marfil
    logoDotColor = '#C9A86A';
  } else if (theme === 'nova') {
    // Nova: tinta casi negra con cobre (como un papel cálido)
    logoOuterColor = '#1C1917'; // Tinta
    logoInnerColor = '#A8643C'; // Cobre
    logoDotColor = '#A8643C';
  } else if (theme === 'light') {
    // Colores originales del diseño en modo día
    logoOuterColor = '#00C4CC'; // Cyan (trazos F)
    logoInnerColor = '#10B981'; // Green (barra superior y anillo)
    logoDotColor = '#F97316';   // Orange (punto)
  } else {
    // Default / Dark
    logoDotColor = '#F97316';   // Naranja por defecto para que resalte
    logoOuterColor = '#00C4CC'; // Cyan
    logoInnerColor = '#10B981'; // Green
  }

  return (
    <>
    {/* Ondas animadas detrás de la parte superior de cada página (la página debe ser "relative" y su <main> también).
        Sin "isolate": aislar la página dejaba la capa de cierre del menú de perfil por encima del menú. */}
    <FlowLines variant="hero" className="absolute inset-x-0 top-0 h-[300px]" />
    <header
      ref={headerRef}
      className={`
        sticky top-0 z-[60] w-full px-4 pb-3
        flex items-center justify-between
        transition-all duration-300 ease-out bg-transparent
      `}
      // En celulares con cámara en la pantalla (iPhone con isla, Android con agujero) el sistema dice
      // cuánto ocupa arriba (safe-area-inset-top): el encabezado baja eso y nada queda debajo de la cámara
      style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
    >
      {/* Background that appears on scroll */}
      <div 
        className={`absolute inset-0 transition-opacity duration-300 -z-10 pointer-events-none ${
          scrolled ? 'opacity-100 bg-[color-mix(in_srgb,var(--bg-deep)_88%,transparent)] backdrop-blur-2xl border-b border-glass-border shadow-xl shadow-black/10' : 'opacity-0'
        }`}
      />
      
      {/* Logo */}
      <div 
        onClick={() => setShowLogoModal(true)}
        className="flex items-center gap-2.5 cursor-pointer active:scale-95 transition-transform"
      >
        <div className="relative w-9 h-9">
          {/* SVG Lines */}
          <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100">
            {/* Circle 1 (Outer, 3 parts, Clockwise) */}
            <circle
              cx="50" cy="50" r="46"
              fill="none"
              stroke={logoInnerColor}
              strokeWidth="3"
              strokeDasharray="70 26.3"
              className="animate-[spin_4s_linear_infinite] origin-center transition-colors duration-500"
              strokeLinecap="round"
            />
            {/* Circle 2 (Inner, 3 parts, Counter-clockwise) */}
            <circle
              cx="50" cy="50" r="41"
              fill="none"
              stroke={logoOuterColor}
              strokeWidth="3"
              strokeDasharray="60 25.8"
              className="animate-[spin_6s_linear_infinite_reverse] origin-center transition-colors duration-500"
              strokeLinecap="round"
            />
          </svg>

          {/* Logo Container */}
          <div className="absolute inset-[15%] rounded-full overflow-hidden border border-glass-border bg-[var(--logo-disc,#0D1527)] flex items-center justify-center">
            <svg className="w-full h-full drop-shadow-md relative z-0" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
              {/* Vertical stem */}
              <line x1="28" y1="25" x2="28" y2="75" stroke={logoOuterColor} strokeWidth="14" strokeLinecap="round" className="transition-colors duration-500" />
              {/* Top bar */}
              <line x1="28" y1="25" x2="60" y2="25" stroke={logoInnerColor} strokeWidth="14" strokeLinecap="round" className="transition-colors duration-500" />
              {/* Middle bar */}
              <line x1="28" y1="50" x2="48" y2="50" stroke={logoOuterColor} strokeWidth="14" strokeLinecap="round" className="transition-colors duration-500" />
              {/* Dot */}
              <circle cx="72" cy="50" r="7" fill={logoDotColor} className="transition-colors duration-500" />
            </svg>
            {/* Scanlines Overlay */}
            <div className="absolute inset-0 z-10 pointer-events-none bg-[repeating-linear-gradient(transparent,transparent_2px,rgba(0,0,0,0.15)_2px,rgba(0,0,0,0.15)_3px)]" />
          </div>
        </div>
        <span className={`
          hidden sm:block text-lg tracking-wider transition-all
          ${isTechTheme
            ? 'font-mono font-bold text-accent uppercase tracking-widest text-md'
            : 'font-syne font-bold text-text-primary'
          }
        `}>
          {isTechTheme ? '>_FLOWI' : 'flowi'}
        </span>
      </div>

      {/* Navigation Menu for Desktop */}
      <nav className="hidden md:flex items-center gap-1.5 p-1 bg-glass border border-glass-border rounded-2xl">
        {[
          { path: '/', label: tr('Inicio'), techLabel: '[ 01_INICIO ]' },
          { path: '/gastos', label: tr('Gastos'), techLabel: '[ 02_GASTOS ]' },
          { path: '/ingresos', label: tr('Ingresos'), techLabel: '[ 03_INGRESOS ]' },
          { path: '/deudas', label: tr('Deudas'), techLabel: '[ 04_DEUDAS ]' },
          { path: '/servicios', label: tr('Servicios'), techLabel: '[ 05_SERVICIOS ]' },
          { path: '/configuracion', label: tr('Configuración'), techLabel: '[ 06_CONFIG ]' },
        ].map((item) => {
          const isActive = pathname === item.path;
          return (
            <Link
              key={item.path}
              href={item.path}
              className={`
                px-4 py-2 text-xs font-semibold tracking-wide transition-all duration-200
                ${isActive
                  ? isTechTheme
                    ? 'bg-accent/25 border border-accent text-accent rounded-none'
                    : 'bg-accent text-black rounded-xl shadow-lg shadow-accent/15'
                  : isTechTheme
                    ? 'text-accent/60 hover:text-accent border border-transparent rounded-none'
                    : 'text-text-secondary hover:text-text-primary rounded-xl'
                }
                ${isTechTheme ? 'font-mono uppercase text-[11px]' : 'font-syne'}
              `}
            >
              {isTechTheme ? tr(item.techLabel) : tr(item.label)}
            </Link>
          );
        })}
      </nav>

      {/* Right */}
      <div className="flex items-center gap-1.5 sm:gap-3">
        {/* WhatsApp Support Button */}
        <a
          href="https://wa.me/573104604592"
          target="_blank"
          rel="noopener noreferrer"
          className="relative w-9 h-9 rounded-xl bg-glass border border-glass-border
                     flex items-center justify-center hover:bg-[#25D366]/20 transition-colors group"
          title={tr('Soporte y Sugerencias')}
        >
          <svg 
            xmlns="http://www.w3.org/2000/svg" 
            viewBox="0 0 24 24" 
            className="w-[18px] h-[18px] text-[#25D366] drop-shadow-md group-hover:scale-110 transition-transform"
            fill="currentColor"
          >
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"/>
          </svg>
        </a>

        {/* Cambio rápido de idioma: menú con los cuatro idiomas; muestra el actual */}
        <LangMenu isTech={isTechTheme} />

        {/* Ranking del mes (solo con sesión) */}
        {user && (
          <Link href="/ranking" title={tr('Ranking del mes')} aria-label={tr('Ranking del mes')}
                className="relative w-9 h-9 rounded-xl bg-glass border border-glass-border flex items-center justify-center hover:bg-amber-400/15 transition-colors group">
            <Trophy className="w-4 h-4 text-amber-500 group-hover:scale-110 transition-transform" />
          </Link>
        )}
        {/* Notification bell */}
        <div className="relative">
          <button 
            id="notif-bell"
            onClick={() => setShowDropdown(!showDropdown)}
            className="relative w-9 h-9 rounded-xl bg-glass border border-glass-border
                       flex items-center justify-center hover:bg-glass-hover transition-colors"
          >
            <Bell className="w-4 h-4 text-text-secondary" />
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full
                               bg-accent text-black text-[9px] font-bold
                               flex items-center justify-center animate-pulse">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </button>

          {/* Dropdown Notificaciones */}
          {showDropdown && typeof document !== 'undefined' && createPortal(
            <div 
              className="fixed inset-0 z-50 transition-opacity" 
              onClick={() => setShowDropdown(false)}
              aria-hidden="true"
            />,
            document.body
          )}
          {showDropdown && (
            <div id="notif-dropdown" className={`fixed sm:absolute right-4 left-4 sm:left-auto sm:right-0 top-20 sm:top-12 w-auto sm:w-80 max-h-[400px] overflow-y-auto glass-dropdown shadow-2xl p-2 z-[100] animate-fade-in-up ${isTechTheme ? 'rounded-none border border-accent/50' : 'rounded-2xl border border-glass-border/50'}`}>
              <div className="p-2 pb-3 mb-2 border-b border-glass-border/50 flex justify-between items-center">
                <span className={`font-semibold text-text-primary ${isTechTheme ? 'font-mono text-sm' : ''}`}>{tr('Notificaciones')}</span>
                <Link href="/servicios/recordatorios" onClick={() => setShowDropdown(false)} className={`text-[11px] text-accent hover:underline uppercase tracking-wider font-semibold ${isTechTheme ? 'font-mono' : ''}`}>{tr('Ver ajustes')}</Link>
              </div>

              {notifications.length === 0 && upcomingReminders.length === 0 && friendRequests.length === 0 && !sharedIncoming.length && !deletedForMe.length && !sentToMe.length && !paysToConfirm.length && !unreadChats.length ? (
                <div className="py-6 text-center">
                  <Bell className="w-8 h-8 text-text-muted/30 mx-auto mb-2" />
                  <p className={`text-text-secondary text-sm ${isTechTheme ? 'font-mono' : ''}`}>{tr('Al día. Nada por aquí.')}</p>
                </div>
              ) : (
                <div className="space-y-1">
                  {/* Gastos que un amigo te compartió */}
                  <IncomingShared isTech={isTechTheme} compact />
                  {/* Mensajes nuevos de amigos */}
                  {unreadChats.map(c => (
                    <Link key={c.id} href={`/amigos/chat?u=${c.peer}`} onClick={() => setShowDropdown(false)}
                          className={`p-3 mb-2 flex gap-3 items-center border border-accent/30 bg-accent/5 hover:bg-accent/10 ${isTechTheme ? 'rounded-none' : 'rounded-xl'}`}>
                      <Avatar p={{ name: c.name, photo: c.photo }} size={32} isTech={isTechTheme} />
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm text-text-primary leading-snug truncate ${isTechTheme ? 'font-mono' : ''}`}><b>{c.name.split(/\s+/)[0]}</b> {tr('te escribió')}</p>
                        <p className={`text-xs text-text-secondary truncate ${isTechTheme ? 'font-mono' : ''}`}>{c.text}</p>
                      </div>
                      <MessageCircle className="w-4 h-4 text-accent shrink-0" />
                    </Link>
                  ))}
                  {/* Solicitudes de amistad */}
                  {friendRequests.map(r => (
                    <div key={r.id} className={`p-3 mb-2 flex gap-3 items-center border border-accent/30 bg-accent/5 ${isTechTheme ? 'rounded-none' : 'rounded-xl'}`}>
                      <Avatar p={{ name: r.fromName, photo: r.fromPhoto }} size={32} isTech={isTechTheme} />
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm text-text-primary leading-snug ${isTechTheme ? 'font-mono' : ''}`}><b>{r.fromName.split(/\s+/)[0]}</b> {tr('quiere ser tu amigo en FLOWI')}</p>
                        <div className="flex gap-1.5 mt-1.5">
                          <button type="button" onClick={() => answerFriendRequest(r.id, true).catch(() => {})}
                                  className={`px-2.5 py-1 text-[11px] font-semibold border border-accent bg-accent/15 text-accent ${isTechTheme ? 'rounded-none' : 'rounded-full'}`}>{tr('Aceptar')}</button>
                          <button type="button" onClick={() => answerFriendRequest(r.id, false).catch(() => {})}
                                  className={`px-2.5 py-1 text-[11px] font-semibold border border-glass-border text-text-muted ${isTechTheme ? 'rounded-none' : 'rounded-full'}`}>{tr('Ahora no')}</button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {/* Alertas inmediatas (InApp) */}
                  {notifications.length > 1 && (
                    <div className="flex justify-end px-1 pb-1">
                      <button type="button" onClick={clearInApp}
                              className={`text-[11px] font-semibold text-text-muted hover:text-text-primary ${isTechTheme ? 'font-mono uppercase' : ''}`}>
                        {tr('Borrar todos')}
                      </button>
                    </div>
                  )}
                  {notifications.map(n => (
                    <div key={n.id} className={`p-3 bg-accent/10 mb-2 flex gap-3 items-start border border-accent/20 ${isTechTheme ? 'rounded-none border-l-4 border-l-accent' : 'rounded-xl'}`}>
                      <div className="w-7 h-7 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <Bell className="w-3.5 h-3.5 text-accent" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-semibold text-text-primary break-words ${isTechTheme ? 'font-mono' : ''}`}>{isTechTheme ? `>_ ${n.title}` : n.title}</p>
                        {n.body && <p className={`text-xs text-text-secondary mt-0.5 leading-snug break-words ${isTechTheme ? 'font-mono' : ''}`}>{n.body}</p>}
                      </div>
                      <button type="button" onClick={() => dismissInApp(n.id)} aria-label={tr('Borrar')}
                              className="text-text-muted hover:text-text-primary flex-shrink-0 p-1 -m-1">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}

                  {/* Pagos vencidos sin pagar y próximos 7 días */}
                  {upcomingReminders.length > 0 && (
                    <>
                      <p className={`text-[10px] text-text-muted uppercase tracking-wider font-semibold px-2 pt-2 pb-1 ${isTechTheme ? 'font-mono' : ''}`}>
                        {tr('Pendientes')}
                      </p>
                      {upcomingReminders.map((due) => {
                        const { reminder, daysLeft } = due;
                        const overdue = daysLeft < 0;
                        return (
                        <div key={`${reminder.id}-${daysLeft}`} className={`p-2.5 hover:bg-white/5 transition-colors flex gap-3 items-center ${isTechTheme ? 'rounded-none border-l-2 border-transparent hover:border-accent' : 'rounded-xl'}`}>
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0
                                          ${overdue ? 'bg-red-500/15 text-red-400' : daysLeft === 0 ? 'bg-accent/20 text-accent' : 'bg-glass border border-glass-border text-text-secondary'}`}>
                            <Clock className="w-3.5 h-3.5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm font-medium text-text-primary truncate ${isTechTheme ? 'font-mono' : ''}`}>{isTechTheme ? `>_ ${reminder.title}` : reminder.title}</p>
                            <p className={`text-xs mt-0.5 truncate ${overdue ? 'text-red-400 font-semibold' : 'text-text-muted'} ${isTechTheme ? 'font-mono' : ''}`}>
                              {isPaymentReminder(reminder) ? dueLabel(daysLeft) : eventDueLabel(daysLeft)}
                            </p>
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); setShowDropdown(false); setPayingDue(due); }}
                            className={`shrink-0 px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${isTechTheme ? 'rounded-none border border-accent/50 text-accent font-mono uppercase' : 'rounded-lg bg-accent/15 text-accent hover:bg-accent/25'}`}
                          >
                            {isPaymentReminder(reminder) ? tr('Ya lo pagué') : tr('Listo ✓')}
                          </button>
                        </div>
                        );
                      })}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div id="header-profile">
          <ProfileCapsule />
        </div>
      </div>

      {/* 🚀 Giant Centered Logo Modal 🚀 */}
      {showLogoModal && typeof document !== 'undefined' && createPortal(
        <div 
          onClick={() => setShowLogoModal(false)}
          className="fixed inset-0 bg-[#0A0A0F] z-[120] flex flex-col items-center justify-center p-4 cursor-pointer animate-fade-in"
        >
          {/* Mismo fondo del tema con partículas que el splash */}
          <GlitterParticles density={0.85} background={(GLITTER_THEMES[theme] || GLITTER_THEMES.glassmorphism).bg}
            colors={(GLITTER_THEMES[theme] || GLITTER_THEMES.glassmorphism).colors} light={!!(GLITTER_THEMES[theme] || GLITTER_THEMES.glassmorphism).light} />
          {/* Ondas de FLOWI arriba y abajo (la de abajo, en espejo) */}
          <FlowLines className="absolute inset-x-0 top-0 h-[34%]" />
          <FlowLines className="absolute inset-x-0 bottom-0 h-[34%] -scale-y-100" />

          {/* Giant Logo (Without card frame) */}
          <div className="relative z-10 w-56 h-56 mb-8 select-none pointer-events-none">
            <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100">
              <circle
                cx="50" cy="50" r="46"
                fill="none"
                stroke={logoInnerColor}
                strokeWidth="2"
                strokeDasharray="70 26.3"
                className="animate-[spin_4s_linear_infinite] origin-center transition-colors duration-500"
                strokeLinecap="round"
              />
              <circle
                cx="50" cy="50" r="41"
                fill="none"
                stroke={logoOuterColor}
                strokeWidth="2"
                strokeDasharray="60 25.8"
                className="animate-[spin_6s_linear_infinite_reverse] origin-center transition-colors duration-500"
                strokeLinecap="round"
              />
            </svg>
            <div className="absolute inset-[15%] rounded-full overflow-hidden border border-white/10 bg-[var(--logo-disc,#0D1527)] flex items-center justify-center shadow-2xl">
              <svg className="w-full h-full drop-shadow-lg relative z-0" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
                {/* Vertical stem */}
                <line x1="28" y1="25" x2="28" y2="75" stroke={logoOuterColor} strokeWidth="14" strokeLinecap="round" className="transition-colors duration-500" />
                {/* Top bar */}
                <line x1="28" y1="25" x2="60" y2="25" stroke={logoInnerColor} strokeWidth="14" strokeLinecap="round" className="transition-colors duration-500" />
                {/* Middle bar */}
                <line x1="28" y1="50" x2="48" y2="50" stroke={logoOuterColor} strokeWidth="14" strokeLinecap="round" className="transition-colors duration-500" />
                {/* Dot */}
                <circle cx="72" cy="50" r="7" fill={logoDotColor} className="transition-colors duration-500" />
              </svg>
              {/* Scanlines Overlay */}
              <div className="absolute inset-0 z-10 pointer-events-none bg-[repeating-linear-gradient(transparent,transparent_2px,rgba(0,0,0,0.15)_2px,rgba(0,0,0,0.15)_3px)]" />
            </div>
          </div>

          {/* Brand Text */}
          <div className="relative z-10 text-center select-none pointer-events-none">
            <h2 
              className={`text-3xl font-bold tracking-widest ${isTechTheme ? 'font-mono uppercase' : 'font-syne uppercase'}`}
              style={{ color: logoOuterColor, textShadow: `0 0 12px ${logoOuterColor}80` }}
            >
              {isTechTheme ? '>_FLOWI' : 'FLOWI'}
            </h2>
            <p 
              className={`text-xs mt-2 tracking-widest ${isTechTheme ? 'font-mono' : ''}`}
              style={{ color: (theme === 'light' || theme === 'nova') ? '#475569' : '#A1A1AA' }}
            >
              {tr('Tu dinero, en flujo.')}
            </p>
          </div>
        </div>,
        document.body
      )}
    </header>
    <GuestBanner />
    <RegionNotice />
    {payingDue && <MarkPaidDialog due={payingDue} onClose={() => setPayingDue(null)} />}
    </>
  );
}
