'use client';
import { APP_URL } from '@/lib/appUrl';
import { tr } from '@/lib/i18n';
import { usePlayStore } from '@/hooks/usePlayStore';
import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProfileModal } from '@/components/forms/ProfileModal';
import { ManageCategoriesModal } from '@/components/forms/ManageCategoriesModal';
import { useAuth } from '@/hooks/useAuth';
import { signOut } from '@/lib/auth';
import { useTheme } from '@/components/ThemeProvider';
import { useThemeKind } from '@/components/ui';
import { requestNotificationPermission, scheduleNotificationViaSW } from '@/lib/notifications';
import { removePushToken, syncPushToken } from '@/lib/push';
import { askForNotifications, CHANGED_EVENT, notificationsState } from '@/lib/notifPrompt';
import { watchPendingManualPayments } from '@/lib/manualPay';
import {
  User, Settings, CreditCard, Bell,
  HelpCircle, LogOut, ChevronDown,
  BarChart2, Shield, Share2, Download,
  Sun, Monitor, Terminal, Moon, Layers, Heart, Compass,
  Crown, ShieldCheck, Sparkles, Star, Flame, Gem, Fingerprint } from 'lucide-react';
import { getLock, LOCK_EVENT } from '@/lib/appLock';

const menuItems = [
  { icon: User,       label: 'Mi perfil',         href: '#',              divider: false, soon: false },
  { icon: Fingerprint, label: 'Bloqueo con huella', href: '/configuracion#seguridad', divider: false, soon: false },

  { icon: Download,   label: 'Instalar app',      href: '#',              divider: false, soon: false },
  { icon: Share2,     label: 'Compartir app',     href: '#',              divider: false, soon: false },
  { icon: Bell,       label: 'Notificaciones',    href: '#',              divider: false, soon: false, isNotificationToggle: true },
  { icon: Compass,    label: 'Ver tutorial',      href: '/?tour=1',       divider: true,  soon: false },
  { icon: Crown,      label: 'Planes y Premium',  href: '/planes',        divider: false, soon: false },
  { icon: Settings,   label: 'Configuración',     href: '/configuracion', divider: false, soon: false },
  { icon: Heart,      label: 'Apoyar a FLOWI',    href: '/configuracion#apoyar', divider: false, soon: false },
  { icon: ShieldCheck, label: 'Privacidad y términos', href: '/legal',       divider: true,  soon: false },
];

export function ProfileCapsule() {
  const { user, profile } = useAuth();
  const { theme, setTheme, allowedThemes } = useTheme();
  const playStore = usePlayStore();
  // ¿Tiene el bloqueo con PIN/huella activo en este celular? (para el aviso del menú)
  const [lockOn, setLockOn] = useState(false);
  useEffect(() => {
    const read = () => setLockOn(!!getLock(user?.uid));
    read();
    window.addEventListener(LOCK_EVENT, read);
    return () => window.removeEventListener(LOCK_EVENT, read);
  }, [user?.uid]);
  const [open, setOpen]   = useState(false);
  const { isTech: isTechTheme } = useThemeKind(); // solo para los textos «>_ …»
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isCategoriesModalOpen, setIsCategoriesModalOpen] = useState(false);
  const [showInstallAlert, setShowInstallAlert] = useState(false);
  const [notificationsActive, setNotificationsActive] = useState(false);

  useEffect(() => {
    const refresh = () => setNotificationsActive(notificationsState() === 'enabled');
    refresh();
    // Se activan también desde los mensajes de la app (NotificationPrompter)
    window.addEventListener(CHANGED_EVENT, refresh);
    return () => window.removeEventListener(CHANGED_EVENT, refresh);
  }, []);

  const handleToggleNotifications = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (typeof window === 'undefined') return;

    if (!notificationsActive) {
      const state = notificationsState();
      // Bloqueadas o iPhone sin instalar: se explica cómo activarlas
      if (state === 'blocked' || state === 'ios-needs-install' || state === 'unsupported') {
        setOpen(false);
        askForNotifications({ force: true });
        return;
      }
      const granted = await requestNotificationPermission();
      if (granted) {
        localStorage.setItem('notifications_enabled', 'true');
        setNotificationsActive(true);
        if (user) syncPushToken(user.uid);
        // Confirmación visible: notificación en la barra y el mensaje "¡Listo!"
        scheduleNotificationViaSW({ title: tr('Notificaciones activadas ✓'), body: tr('Te avisaremos tus pagos y recordatorios, incluso con FLOWI cerrada.'), tag: 'flowi-notif-on' });
        setOpen(false);
        window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: { enabled: true } }));
      } else {
        setOpen(false);
        askForNotifications({ force: true });
      }
    } else {
      localStorage.setItem('notifications_enabled', 'false');
      setNotificationsActive(false);
      if (user) removePushToken(user.uid);
    }
  };
  const ref               = useRef<HTMLDivElement>(null);
  const router            = useRouter();

  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    
    // Check if already installed
    if (window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone) {
      setIsInstalled(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  const [knownAccounts, setKnownAccounts] = useState<any[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const stored = localStorage.getItem('knownAccounts');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setKnownAccounts(parsed.filter((acc: any) => acc.uid !== user?.uid));
        }
      } catch (e) {}
    }
  }, [user]);

  const handleAddAccount = async () => {
    try {
      const { signInWithGoogle } = await import('@/lib/auth');
      const { isNewUser } = await signInWithGoogle(true);
      window.location.href = isNewUser ? '/?newuser=true' : '/?login=true';
    } catch (error) {
      console.error('Error adding account:', error);
    }
  };

  const handleSwitchAccount = async (email: string) => {
    try {
      const { signInWithGoogle } = await import('@/lib/auth');
      const { isNewUser } = await signInWithGoogle(false, email);
      window.location.href = isNewUser ? '/?newuser=true' : '/?login=true';
    } catch (error) {
      console.error('Error switching account:', error);
    }
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    if (open) {
      document.documentElement.style.overflow = 'hidden';
    } else {
      document.documentElement.style.overflow = '';
    }
    return () => {
      document.documentElement.style.overflow = '';
    };
  }, [open]);

  // Administrador: cuántos comprobantes de transferencia esperan revisión (punto en la foto y contador)
  const [pendingReceipts, setPendingReceipts] = useState(0);
  useEffect(() => (profile?.role === 'admin' ? watchPendingManualPayments(l => setPendingReceipts(l.length)) : undefined), [profile?.role]);

  if (!user) return null;
 
  // "Invitado" y "Usuario" se guardan en español en el perfil: se traducen al mostrarlos
  const savedName = profile?.name || user.displayName;
  const displayName = !savedName ? tr('Usuario') : (savedName === 'Invitado' && user.isAnonymous ? tr('Invitado') : savedName);
  const photoURL = profile?.photoURL || user.photoURL || '/default-avatar.png';
  const role = tr(profile?.role || 'Usuario');
  const email = profile?.email || user.email || '';

  const handleShare = () => {
    const shareMessage = tr('¡Organizar tus finanzas nunca fue tan fácil! 🚀 Con FLOWI puedes registrar tus gastos dictando por voz 🎙️, controlar tu presupuesto con la regla 50/30/20 🎯 y ver estadísticas en tiempo real 📊 sin enredos. ¡Pruébala gratis aquí!');
    const shareUrl = `${APP_URL}/`;

    if (typeof navigator !== 'undefined' && navigator.share) {
      navigator.share({
        title: tr('FLOWI - Gastos Personales'),
        text: shareMessage,
        url: shareUrl,
      }).catch(() => {});
    } else if (typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(`${shareMessage}\n${shareUrl}`);
      alert(tr('¡Mensaje y enlace de FLOWI copiados al portapapeles!'));
    }
  };

  async function handleSignOut() {
    setOpen(false);
    sessionStorage.setItem('justLoggedOut', 'true');
    router.push('/login?logout=true');
  }

  return (
    <>
    <div ref={ref} className="relative">
      {/* ── Capsule button ── */}
      <button
        onClick={() => setOpen(o => !o)}
        data-tour="profile"
        className={`relative flex items-center gap-2 px-2 py-1.5 transition-all duration-200 group active:scale-[0.97] rounded-full bg-glass border border-glass-border hover:bg-glass-hover hover:border-glass-strong t-sq t-edge`}
      >
        {/* Avatar */}
        <div className={`relative w-7 h-7 overflow-hidden ring-1 ring-offset-1 ring-offset-transparent rounded-full ring-transparent group-hover:ring-[var(--accent-glow)] t-sq`}>
          <Image
            src={photoURL}
            alt={displayName}
            fill
            className="object-cover"
          />
        </div>
        {pendingReceipts > 0 && (
          <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-amber-400 text-black text-[10px] font-bold z-10"
                title={tr('Comprobantes por revisar')}>{pendingReceipts}</span>
        )}

        {/* Name + role */}
        <div className="flex flex-col items-start leading-none gap-0.5 mr-0.5">
          <span className={`text-[11px] font-semibold leading-none t-widest t-hi t-mono t-up`}>
            {displayName.split(' ')[0]}
          </span>
          <span className={`text-[9px] font-medium leading-none tracking-wide uppercase text-accent t-mono t-muted`}>
            {role}
          </span>
        </div>

        <ChevronDown
          className={`w-3.5 h-3.5 text-text-secondary transition-transform duration-200
                      ${open ? 'rotate-180 text-text-primary' : ''}`}
        />
      </button>

      {/* 🚀 Dropdown 🚀 */}
      {open && typeof document !== 'undefined' && createPortal(
        <div 
          className="fixed inset-0 z-50 transition-opacity" 
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />,
        document.body
      )}
      {open && (
        <>
          <div className={`absolute right-0 top-full mt-2.5 
                          shadow-2xl shadow-black/10
                          animate-slide-down origin-top-right
                          overflow-y-auto z-50 glass-dropdown
                          max-h-[calc(100vh-120px)] scrollbar-hide
                          rounded-2xl border border-glass-border/50 t-sq t-dialog`}
               style={{ width: '272px' }}>

          <div className={`px-4 py-4 flex items-center gap-3 border-b border-glass-border bg-gradient-to-r from-[var(--accent-glow)] to-transparent t-noimg t-deep`}>
            <div className={`relative w-11 h-11 overflow-hidden ring-2 ring-accent flex-shrink-0 rounded-full t-sq`}>
              <Image src={photoURL} alt={displayName} fill className="object-cover" />
            </div>
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-semibold truncate t-widest t-hi t-mono t-up`}>{displayName}</p>
              <p className={`text-xs truncate text-text-secondary t-mono t-muted`}>{email}</p>
              <span className={`inline-block mt-1 text-[9px] px-2 py-0.5 uppercase tracking-widest font-bold rounded-full bg-[var(--accent-glow)] border border-accent text-accent t-sq t-solid`}>
                {role}
              </span>
            </div>
          </div>

          {/* Theme Switcher */}
          {allowedThemes && allowedThemes.length > 0 && (
            <div className="p-1.5 border-b border-glass-border">
              <div className="flex items-center justify-between gap-1 p-1 bg-glass border border-glass-border rounded-xl">
                {allowedThemes.map((t) => {
                  const isActive = theme === t;
                  let icon = <Monitor className="w-4 h-4 mb-1" />;
                  let label = 'Cyber';
                  
                  if (t === 'light') {
                    icon = <Sun className="w-4 h-4 mb-1" />;
                    label = 'Día';
                  } else if (t === 'nova') {
                    icon = <Star className="w-4 h-4 mb-1" />;
                    label = 'Nova';
                  } else if (t === 'obsidiana') {
                    icon = <Gem className="w-4 h-4 mb-1" />;
                    label = 'Obsidiana';
                  } else if (t === 'carbon') {
                    icon = <Flame className="w-4 h-4 mb-1" />;
                    label = 'Carbón';
                  } else if (t === 'dark') {
                    icon = <Moon className="w-4 h-4 mb-1" />;
                    label = 'Noche';
                  } else if (t === 'glassmorphism') {
                    icon = <Layers className="w-4 h-4 mb-1" />;
                    label = 'Glass';
                  } else if (t === 'nebula') {
                    icon = <Sparkles className="w-4 h-4 mb-1" />;
                    label = 'Nebulosa';
                  } else if (t === 'kiloCode') {
                    icon = <Terminal className="w-4 h-4 mb-1" />;
                    label = 'Kilo';
                  }

                  return (
                    <button 
                      key={t}
                      onClick={() => setTheme(t)} 
                      className={`flex-1 flex flex-col items-center justify-center py-2 rounded-lg transition-all ${
                        isActive 
                          ? 'bg-accent text-black shadow-sm font-bold' 
                          : 'text-text-secondary hover:text-text-primary hover:bg-glass'
                      }`}
                    >
                      {icon}
                      <span className="text-[9px] font-semibold">{tr(label)}</span>
                    </button>
                  );
                })}
              </div>
              {/* Más temas: abre la ventana de temas en Configuración, donde cada quien arma su menú */}
              <button
                onClick={() => {
                  setOpen(false);
                  if (window.location.pathname.startsWith('/configuracion')) window.location.hash = 'temas';
                  else router.push('/configuracion#temas');
                }}
                className={`w-full mt-1 py-1 text-[10px] font-semibold text-accent hover:underline t-mono t-up`}
              >
                {tr('Más temas')} ›
              </button>
            </div>
          )}

          {/* Menu items */}
          <div className="p-1.5">
            {menuItems.filter(item => !(playStore && item.href === '/configuracion#apoyar')).map((item, i) => (
              <div key={i}>
                {item.divider && <div className="my-1 border-t border-glass-border" />}
                {item.label === 'Instalar app' ? (
                  !isInstalled && (
                    <button
                      onClick={async () => {
                        const promptEvent = deferredPrompt || (typeof window !== 'undefined' && (window as any).deferredPWAInstallPrompt);
                        if (promptEvent) {
                          try {
                            promptEvent.prompt();
                            const choice = await promptEvent.userChoice;
                            if (choice && choice.outcome === 'accepted') {
                              setDeferredPrompt(null);
                              if (typeof window !== 'undefined') (window as any).deferredPWAInstallPrompt = null;
                            }
                          } catch (err) {
                            setShowInstallAlert(true);
                          }
                        } else {
                          setShowInstallAlert(true);
                        }
                        setOpen(false);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-text-secondary hover:text-text-primary hover:bg-glass transition-colors"
                    >
                      <div className="w-7 h-7 rounded-lg bg-glass-strong flex items-center justify-center">
                        <item.icon className="w-3.5 h-3.5 text-accent" />
                      </div>
                      <span className={`text-sm text-accent font-medium t-mono t-up t-wide`}>{isTechTheme ? tr('>_ INSTALAR_APP') : tr(item.label)}</span>
                    </button>
                  )
                ) : item.label === 'Compartir app' ? (
                  <button
                    onClick={() => { handleShare(); setOpen(false); }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-text-secondary hover:text-text-primary hover:bg-glass transition-colors"
                  >
                    <div className="w-7 h-7 rounded-lg bg-glass-strong flex items-center justify-center">
                      <item.icon className="w-3.5 h-3.5" />
                    </div>
                    <span className={`text-sm t-mono t-acc t-up t-wide`}>{tr(item.label)}</span>
                  </button>
                ) : item.label === 'Ver tutorial' ? (
                  <button
                    onClick={() => {
                      setOpen(false);
                      // En Inicio se abre ahí mismo; desde otra página se va a Inicio con el recorrido
                      if (window.location.pathname === '/') window.dispatchEvent(new Event('flowi-start-tour'));
                      else window.location.href = '/?tour=1';
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-text-secondary hover:text-text-primary hover:bg-glass transition-colors"
                  >
                    <div className="w-7 h-7 rounded-lg bg-glass-strong flex items-center justify-center">
                      <item.icon className="w-3.5 h-3.5" />
                    </div>
                    <span className={`text-sm t-mono t-acc t-up t-wide`}>{tr(item.label)}</span>
                  </button>
                ) : item.label === 'Mi perfil' ? (
                  <button
                    onClick={() => { setIsProfileModalOpen(true); setOpen(false); }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-text-secondary hover:text-text-primary hover:bg-glass transition-colors"
                  >
                    <div className="w-7 h-7 rounded-lg bg-glass-strong flex items-center justify-center">
                      <item.icon className="w-3.5 h-3.5" />
                    </div>
                    <span className={`text-sm t-mono t-acc t-up t-wide`}>{tr(item.label)}</span>
                  </button>
                ) : item.soon ? (
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      alert(tr('¡Próximamente!'));
                      setOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-text-secondary hover:text-text-primary hover:bg-glass transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-glass-strong flex items-center justify-center">
                        <item.icon className="w-3.5 h-3.5" />
                      </div>
                      <span className={`text-sm opacity-70 t-mono t-acc t-up t-wide`}>{tr(item.label)}</span>
                    </div>
                    <span className="text-[9px] bg-glass-strong px-1.5 py-0.5 rounded uppercase tracking-wider">{tr('Pronto')}</span>
                  </button>
                ) : item.isNotificationToggle ? (
                  <div
                    onClick={handleToggleNotifications}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-text-secondary hover:text-text-primary hover:bg-glass transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${notificationsActive ? 'bg-accent/25 text-accent' : 'bg-glass-strong'}`}>
                        <item.icon className="w-3.5 h-3.5" />
                      </div>
                      <span className={`text-sm t-mono t-acc t-up t-wide`}>{tr(item.label)}</span>
                    </div>
                    <div className={`w-8 h-4.5 rounded-full p-0.5 transition-colors duration-200 focus:outline-none ${notificationsActive ? 'bg-accent' : 'bg-glass-strong border border-glass-border'}`}>
                      <div className={`w-3.5 h-3.5 rounded-full bg-white shadow-sm transform duration-200 ${notificationsActive ? 'translate-x-3.5' : 'translate-x-0'}`} />
                    </div>
                  </div>
                ) : (
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-text-secondary hover:text-text-primary hover:bg-glass transition-colors"
                  >
                    <div className="w-7 h-7 rounded-lg bg-glass-strong flex items-center justify-center">
                      <item.icon className="w-3.5 h-3.5" />
                    </div>
                    <span className={`text-sm t-mono t-acc t-up t-wide`}>{tr(item.label)}</span>
                    {/* Bloqueo: se ve de un vistazo si está activo o conviene activarlo */}
                    {item.href === '/configuracion#seguridad' && (
                      <span className={`ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-bold ${lockOn ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-400 text-black'}`}>
                        {lockOn ? tr('Activo') : tr('Activar')}
                      </span>
                    )}
                    {item.href === '/planes' && pendingReceipts > 0 && (
                      <span className="ml-auto px-1.5 py-0.5 rounded-full bg-amber-400 text-black text-[10px] font-bold">{pendingReceipts} por revisar</span>
                    )}
                  </Link>
                )}
              </div>
            ))}
          </div>

          {/* Account Switcher */}
          <div className="p-1.5 border-t border-glass-border">
            {knownAccounts.length > 0 && (
              <div className="mb-2">
                <p className={`px-2 py-1.5 text-[10px] uppercase tracking-widest font-bold t-hi2 t-mono`}>
                  {isTechTheme ? tr('>_ OTRAS_CUENTAS') : tr('Otras Cuentas')}
                </p>
                {knownAccounts.map((acc, idx) => (
                  <button 
                    key={idx}
                    onClick={() => handleSwitchAccount(acc.email)}
                    className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-glass transition-colors text-left group"
                  >
                    <div className={`relative w-6 h-6 overflow-hidden rounded-full t-sq`}>
                      {acc.photoURL ? (
                        <Image src={acc.photoURL} alt={acc.displayName} fill className="object-cover grayscale group-hover:grayscale-0 transition-all" />
                      ) : (
                        <div className="w-full h-full bg-glass flex items-center justify-center"><User className="w-3 h-3 text-text-secondary" /></div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-xs truncate text-text-primary font-medium t-mono`}>{acc.displayName}</p>
                      <p className={`text-[10px] truncate text-text-secondary t-mono t-muted`}>{acc.email}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
            
            <button
              onClick={handleAddAccount}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-text-secondary hover:text-text-primary hover:bg-glass transition-colors t-widest t-mono t-up`}
            >
              <div className="w-7 h-7 rounded-lg bg-glass-strong flex items-center justify-center">
                <span className="text-lg leading-none">+</span>
              </div>
              <span className={`text-sm t-widest t-mono t-up`}>
                {isTechTheme ? tr('>_ ANADIR_CUENTA') : tr('Añadir Cuenta')}
              </span>
            </button>
          </div>

          {/* Sign out */}
          <div className="p-1.5 border-t border-glass-border">
            <button
              onClick={handleSignOut}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-red-400/80 hover:text-red-400 hover:bg-red-500/8 active:bg-red-500/15 transition-all duration-150 group/so t-widest t-mono t-up`}
            >
              <div className="w-7 h-7 rounded-lg bg-red-500/8 flex items-center justify-center group-hover/so:bg-red-500/15 transition-colors">
                <LogOut className="w-3.5 h-3.5" />
              </div>
              <span className={`text-sm t-mono t-bold t-widest t-up`}>
                {isTechTheme ? tr('>_ CERRAR_SESION') : tr('Cerrar sesión')}
              </span>
            </button>
          </div>
        </div>
        </>
      )}
    </div>
      {isProfileModalOpen && (
        <ProfileModal onClose={() => setIsProfileModalOpen(false)} />
      )}
      {isCategoriesModalOpen && (
        <ManageCategoriesModal onClose={() => setIsCategoriesModalOpen(false)} />
      )}

      {/* Detailed PWA Install Instructions Modal */}
      {showInstallAlert && typeof document !== 'undefined' && createPortal(
        <InstallInstructionsModal onClose={() => setShowInstallAlert(false)} />,
        document.body
      )}
    </>
  );
}

// Sub-componente para las instrucciones de instalación con pestañas
function InstallInstructionsModal({ onClose }: { onClose: () => void }) {
  const { isTech: isTechTheme } = useThemeKind(); // solo para los textos «>_ …»
  const [activeTab, setActiveTab] = useState<'ios' | 'android' | 'desktop'>('ios');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const userAgent = window.navigator.userAgent.toLowerCase();
      if (/iphone|ipad|ipod/.test(userAgent)) {
        setActiveTab('ios');
      } else if (/android/.test(userAgent)) {
        setActiveTab('android');
      } else {
        setActiveTab('desktop');
      }
    }
  }, []);

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[110] flex items-center justify-center p-4">
      <div className={`
        w-full max-w-md overflow-hidden transition-all duration-300
        bg-card border border-glass-border rounded-3xl shadow-2xl t-sq t-edge t-deep
      `}>
        {/* Cabecera */}
        <div className={`p-5 border-b border-glass-border bg-gradient-to-r from-[var(--accent-glow)] to-transparent t-noimg t-deep`}>
          <h3 className={`text-lg font-bold t-widest t-title t-mono`}>
            {isTechTheme ? tr('>_ INSTALAR_FLOWI') : tr('Instalar aplicación')}
          </h3>
          <p className={`text-xs mt-1 text-text-secondary t-mono t-muted`}>
            {tr('Disfruta de la experiencia completa en pantalla de inicio.')}
          </p>
        </div>

        {/* Pestañas de selección */}
        <div className="flex border-b border-glass-border p-1.5 bg-glass gap-1">
          {(['ios', 'android', 'desktop'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`
                flex-1 py-2 text-xs font-semibold rounded-xl transition-all duration-200
                ${activeTab === tab 
                  ? 'bg-accent text-white shadow-sm t-solid' 
                  : 'text-text-secondary hover:text-text-primary hover:bg-glass t-mono t-muted'
                }
              `}
            >
              {tab === 'ios' && 'iPhone / iPad'}
              {tab === 'android' && 'Android'}
              {tab === 'desktop' && 'Computadora'}
            </button>
          ))}
        </div>

        {/* Contenido instructivo */}
        <div className="p-6 space-y-4">
          {activeTab === 'ios' && (
            <div className="space-y-4 animate-fade-in-up">
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-full bg-accent/10 text-accent flex items-center justify-center text-xs font-bold shrink-0">1</div>
                <p className={`text-sm text-text-secondary t-mono t-sub`}>
                  Abre la aplicación en el navegador <strong className={'t-hi'}>{tr('Safari')}</strong> de tu dispositivo Apple.
                </p>
              </div>
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-full bg-accent/10 text-accent flex items-center justify-center text-xs font-bold shrink-0">2</div>
                <p className={`text-sm text-text-secondary t-mono t-sub`}>
                  Toca el botón de <strong className={'t-hi'}>{tr('Compartir')}</strong> (el cuadro con una flecha hacia arriba) en la barra de opciones inferior.
                </p>
              </div>
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-full bg-accent/10 text-accent flex items-center justify-center text-xs font-bold shrink-0">3</div>
                <p className={`text-sm text-text-secondary t-mono t-sub`}>
                  Busca la opción que dice <strong className={'t-hi'}>{tr('"Agregar a inicio"')}</strong> o <strong className={'t-hi'}>{tr('"Add to Home Screen"')}</strong> y selecciónala.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'android' && (
            <div className="space-y-4 animate-fade-in-up">
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-full bg-accent/10 text-accent flex items-center justify-center text-xs font-bold shrink-0">1</div>
                <p className={`text-sm text-text-secondary t-mono t-sub`}>
                  Toca el botón de opciones del navegador (los <strong className={'t-hi'}>{tr('tres puntos verticales')}</strong> arriba a la derecha).
                </p>
              </div>
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-full bg-accent/10 text-accent flex items-center justify-center text-xs font-bold shrink-0">2</div>
                <p className={`text-sm text-text-secondary t-mono t-sub`}>
                  Busca y selecciona la opción <strong className={'t-hi'}>{tr('"Instalar aplicación"')}</strong> o <strong className={'t-hi'}>{tr('"Agregar a la pantalla principal"')}</strong>.
                </p>
              </div>
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-full bg-accent/10 text-accent flex items-center justify-center text-xs font-bold shrink-0">3</div>
                <p className={`text-sm text-text-secondary t-mono t-sub`}>
                  {tr('Confirma la instalación en el cuadro emergente y se creará un acceso directo en tu menú de aplicaciones.')}
                </p>
              </div>
            </div>
          )}

          {activeTab === 'desktop' && (
            <div className="space-y-4 animate-fade-in-up">
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-full bg-accent/10 text-accent flex items-center justify-center text-xs font-bold shrink-0">1</div>
                <p className={`text-sm text-text-secondary t-mono t-sub`}>
                  En la parte derecha de la barra de direcciones de tu navegador (Chrome, Edge, etc.), busca el icono de un <strong className={'t-hi'}>{tr('monitor con una flecha apuntando hacia abajo')}</strong> o una pequeña ventana de instalación.
                </p>
              </div>
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-full bg-accent/10 text-accent flex items-center justify-center text-xs font-bold shrink-0">2</div>
                <p className={`text-sm text-text-secondary t-mono t-sub`}>
                  Haz clic en él y confirma la instalación seleccionando <strong className={'t-hi'}>{tr('"Instalar"')}</strong>.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Botón de cierre */}
        <div className="p-4 bg-glass border-t border-glass-border">
          <button
            onClick={onClose}
            className={`
              w-full py-3 text-center text-xs font-bold transition-all duration-200
              rounded-xl bg-gradient-to-r from-accent to-accent-dim text-white shadow-lg shadow-accent/20 hover:opacity-95 active:scale-[0.98] t-sq t-tint t-edge t-acc t-mono t-up t-widest
            `}
          >
            {isTechTheme ? 'CERRAR_MENU.SYS' : tr('¡Entendido!')}
          </button>
        </div>
      </div>
    </div>
  );
}
