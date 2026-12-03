'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useThemeKind } from '@/components/ui';
import { BottomNav } from '@/components/layout/BottomNav';
import { Header } from '@/components/layout/Header';
import { ProfileModal } from '@/components/forms/ProfileModal';
import { ManageCategoriesModal } from '@/components/forms/ManageCategoriesModal';
import { ManageThemesModal } from '@/components/forms/ManageThemesModal';
import { ManageUsersModal } from '@/components/forms/ManageUsersModal';
import { ManageBudgetModal } from '@/components/forms/ManageBudgetModal';
import { ManageSoundModal, SoundActionType } from '@/components/forms/ManageSoundModal';
import { AiAssistantSettings } from '@/components/settings/AiAssistantSettings';
import { PageTourButton } from '@/components/tour/PageTourButton';
import { MotionSetting } from '@/components/settings/MotionSetting';
import { SettingsHub, CfgKey } from '@/components/settings/SettingsHub';
import type { PageTourId } from '@/components/tour/tours';
import { SupportProject } from '@/components/settings/SupportProject';
import { AppLockSettings } from '@/components/settings/AppLockSettings';
import { removePushToken, syncPushToken } from '@/lib/push';
import { requestNotificationPermission } from '@/lib/notifications';
import { askForNotifications, CHANGED_EVENT, notificationsState } from '@/lib/notifPrompt';
import { MyDataRows } from '@/components/settings/MyDataRows';
import { NotificationTest } from '@/components/settings/NotificationTest';
import { PlanCard } from '@/components/plans/PlanCard';
import { db } from '@/lib/firebase';
import { doc } from 'firebase/firestore';
import { updateDoc } from '@/lib/db';
import { CURRENCIES, defaultCurrency } from '@/lib/format';
import { 
  ArrowLeft, Sun, Moon, Terminal, Layers, Zap, Palette,
  User, Wallet, Bell, Shield, ShieldCheck, RefreshCw, Sparkles,
  ChevronRight, ChevronDown, ChevronUp, Lock, Key, Globe, Type, 
  Calendar, PieChart, Download, Trash2, 
  FileText, Settings, Volume2, Smartphone, MessageSquare, Music, Compass, Languages } from 'lucide-react';
import { useT, tr, trTech, LANGS, LANG_NAMES } from '@/lib/i18n';
import { previewRankAward } from '@/components/ranking/RankAwardCelebration';

// Título y tutorial de cada sección de Configuración
const CFG_TITLE: Record<CfgKey, string> = {
  cuenta: 'Cuenta y perfil', seguridad: 'Seguridad', notificaciones: 'Notificaciones', apariencia: 'Apariencia',
  sonidos: 'Sonidos y animaciones', ia: 'Asistente con IA', finanzas: 'Finanzas', gestion: 'Categorías',
  privacidad: 'Datos y privacidad', apoyar: 'Apoyar a FLOWI',
};
const CFG_TOUR: Record<CfgKey, PageTourId> = {
  cuenta: 'cfgCuenta', seguridad: 'seguridad', notificaciones: 'cfgNotificaciones', apariencia: 'cfgApariencia',
  sonidos: 'cfgSonidos', ia: 'cfgIa', finanzas: 'cfgFinanzas', gestion: 'cfgCategorias', privacidad: 'cfgPrivacidad', apoyar: 'apoyar',
};

export default function ConfigPage() {
  const router = useRouter();
  const { t, lang, setLang } = useT();
  const { isTech: isTechTheme } = useThemeKind(); // textos tech («MI_PERFIL»…) y piezas aún sin migrar
  const { user, profile, loading: authLoading } = useAuth();
  
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isCategoriesModalOpen, setIsCategoriesModalOpen] = useState(false);
  const [isUsersModalOpen, setIsUsersModalOpen] = useState(false);
  const [isClearDataConfirmOpen, setIsClearDataConfirmOpen] = useState(false);
  const [isRegeneratingThemes, setIsRegeneratingThemes] = useState(false);
  const [isThemesModalOpen, setIsThemesModalOpen] = useState(false);
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);
  const [soundModalAction, setSoundModalAction] = useState<SoundActionType | null>(null);
  const [restoring, setRestoring] = useState(false);

  const [openSections, setOpenSections] = useState({
    cuenta: false,
    notificaciones: false,
    sonidos: false,
    gestion: false,
    apariencia: false,
    finanzas: false,
    privacidad: false,
    ia: false,
    apoyar: false,
    seguridad: false
  });

  // Configuración se muestra en mosaicos; cada mosaico abre su sección sola. La sección abierta va en la
  // dirección (#seguridad, #ia…), así el botón atrás del celular regresa a los mosaicos y los enlaces
  // de otras partes (menú de perfil, avisos) llegan directo. #temas abre la ventana de temas y
  // #animaciones abre Apariencia en la fila de animaciones.
  const [active, setActive] = useState<CfgKey | null>(null);
  // Llegó desde el aviso del año anterior ("¿Cómo lo descargo después?"): abre el tutorial de esa sección
  const [autoTour, setAutoTour] = useState<string | null>(null);
  useEffect(() => {
    try { const k = sessionStorage.getItem('flowi_autotour'); if (k) { sessionStorage.removeItem('flowi_autotour'); setAutoTour(k); } } catch { /* sin almacenamiento */ }
  }, []);
  // Administrador: despierta la lista de usuarios desde que entra a Configuración, así Gestión de usuarios abre rápido
  const isAdminProfile = profile?.role === 'admin';
  useEffect(() => {
    if (isAdminProfile) import('@/lib/adminUsers').then(m => m.prefetchAdminUsers()).catch(() => {});
  }, [isAdminProfile]);
  const TILES_SCROLL = 'flowi-cfg-tiles-scroll';
  // Al volver de Privacidad y términos se abre otra vez la sección Datos y privacidad (no los mosaicos)
  const LEGAL_RETURN = 'flowi-cfg-legal-return';
  useEffect(() => {
    const keys: CfgKey[] = ['cuenta', 'seguridad', 'notificaciones', 'apariencia', 'sonidos', 'ia', 'finanzas', 'gestion', 'privacidad', 'apoyar'];
    // back = viene del botón atrás (cambio de #); al entrar a la página no se recupera una posición vieja
    const open = (e?: Event) => {
      const back = !!e;
      const target = window.location.hash.slice(1);
      const only = (k: CfgKey) => {
        setActive(k);
        setOpenSections(prev => {
          const closed = Object.keys(prev).reduce((acc, key) => ({ ...acc, [key]: false }), {} as typeof prev);
          return { ...closed, [k]: true };
        });
        window.scrollTo({ top: 0 });
      };
      if ((keys as string[]).includes(target)) only(target as CfgKey);
      else if (target === 'animaciones') {
        only('apariencia');
        setTimeout(() => document.getElementById('animaciones')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 350);
      } else if (target === 'temas') {
        setIsThemesModalOpen(true);
        history.replaceState(null, '', window.location.pathname);
      } else {
        const ret = Number(sessionStorage.getItem(LEGAL_RETURN) || 0);
        if (ret) sessionStorage.removeItem(LEGAL_RETURN);
        if (!back && ret && Date.now() - ret < 30 * 60 * 1000) { only('privacidad'); return; }
        setActive(null);
        // De vuelta a los mosaicos: a la posición donde estaba al abrir la sección (no arriba del todo)
        const y = Number(sessionStorage.getItem(TILES_SCROLL) || 0);
        if (!back) sessionStorage.removeItem(TILES_SCROLL);
        else if (y > 0) {
          let tries = 0;
          const go = () => {
            const max = document.documentElement.scrollHeight - window.innerHeight;
            if (max >= y - 4 || tries++ > 40) window.scrollTo(0, Math.min(y, Math.max(0, max)));
            else setTimeout(go, 50);
          };
          requestAnimationFrame(go);
        }
      }
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);
  // Si se entró a la sección desde un mosaico, volver usa el historial (igual que el botón atrás del
  // celular); si se llegó con un enlace directo, se quita el #sección y se muestran los mosaicos
  const fromTile = useRef(false);
  // Se guarda dónde estaban los mosaicos al abrir una sección, para volver ahí mismo
  const openTile = (k: CfgKey) => { sessionStorage.setItem(TILES_SCROLL, String(Math.round(window.scrollY))); fromTile.current = true; window.location.hash = k; };
  const backToTiles = () => {
    if (fromTile.current) { fromTile.current = false; window.history.back(); }
    else { history.replaceState(null, '', window.location.pathname); setActive(null); }
  };

  const [openSoundSubSections, setOpenSoundSubSections] = useState({
    acciones: true,
    navegacion: false,
    animaciones: false
  });

  const toggleSoundSubSection = (key: keyof typeof openSoundSubSections) => {
    setOpenSoundSubSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSection = (section: keyof typeof openSections) => {
    setOpenSections(prev => {
      // If the section is already open, close it
      if (prev[section]) {
        return { ...prev, [section]: false };
      }
      
      // Otherwise, open it and close all others
      const closed = Object.keys(prev).reduce((acc, key) => {
        acc[key as keyof typeof openSections] = false;
        return acc;
      }, {} as typeof openSections);
      
      return { ...closed, [section]: true };
    });
  };

  const handleRestoreBaseCategories = async () => {
    if (!user) return;
    if (!window.confirm(tr('¿Quieres restaurar todas las categorías base que habías ocultado o reemplazado?'))) return;
    
    setRestoring(true);
    try {
      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, {
        hiddenCategories: []
      });
      alert(tr('Categorías base restauradas con éxito. Recarga la página si es necesario.'));
    } catch (e) {
      console.error(e);
      alert(tr('Error al restaurar categorías.'));
    } finally {
      setRestoring(false);
    }
  };

  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(true);
  const [inAppEnabled, setInAppEnabled] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notificationSound, setNotificationSound] = useState('notification.mp3');

  // Sonidos por acción
  const [soundIngreso, setSoundIngreso] = useState('synth');
  const [soundGasto, setSoundGasto] = useState('synth');
  const [soundEdicion, setSoundEdicion] = useState('synth');
  const [soundEliminacion, setSoundEliminacion] = useState('synth');
  const [soundUINav, setSoundUINav] = useState('pop');
  const [soundParticles, setSoundParticles] = useState('crystal');
  const [animCardEnabled, setAnimCardEnabled] = useState(true);
  const [animConfettiEnabled, setAnimConfettiEnabled] = useState(true);
  const [animBurstEnabled, setAnimBurstEnabled] = useState(true);
  const [soundSpeechEnabled, setSoundSpeechEnabled] = useState(true);

  // Load from local storage
  useEffect(() => {
    setNotificationsEnabled(notificationsState() === 'enabled');
    setPushEnabled(localStorage.getItem('push_enabled') !== 'false');
    setInAppEnabled(localStorage.getItem('in_app_enabled') !== 'false');
    setSoundEnabled(localStorage.getItem('sound_enabled') !== 'false');
    setNotificationSound(localStorage.getItem('notification_sound') || 'notification.mp3');

    setSoundIngreso(localStorage.getItem('sound_ingreso') || 'synth');
    setSoundGasto(localStorage.getItem('sound_gasto') || 'synth');
    setSoundEdicion(localStorage.getItem('sound_edicion') || 'synth');
    setSoundEliminacion(localStorage.getItem('sound_eliminacion') || 'synth');
    setSoundUINav(localStorage.getItem('sound_ui_nav') || 'pop');
    setSoundParticles(localStorage.getItem('sound_particles') || 'crystal');
    setAnimCardEnabled(localStorage.getItem('anim_card_enabled') !== 'false');
    setAnimConfettiEnabled(localStorage.getItem('anim_confetti_enabled') !== 'false');
    setAnimBurstEnabled(localStorage.getItem('anim_burst_enabled') !== 'false');
    setSoundSpeechEnabled(localStorage.getItem('sound_speech_enabled') !== 'false');
  }, []);

  // General: igual que en el menú de perfil (pide el permiso si hace falta y registra o quita este celular)
  const toggleNotifications = async () => {
    if (!notificationsEnabled) {
      const state = notificationsState();
      if (state === 'blocked' || state === 'ios-needs-install' || state === 'unsupported') { askForNotifications({ force: true }); return; }
      const granted = await requestNotificationPermission();
      if (!granted) { askForNotifications({ force: true }); return; }
      localStorage.setItem('notifications_enabled', 'true');
      setNotificationsEnabled(true);
      if (user) syncPushToken(user.uid);
    } else {
      localStorage.setItem('notifications_enabled', 'false');
      setNotificationsEnabled(false);
      if (user) removePushToken(user.uid);
    }
    window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: { enabled: !notificationsEnabled } }));
  };

  // Push: si se apaga, este celular deja de recibir notificaciones (con la app abierta o cerrada)
  const togglePush = () => {
    const newState = !pushEnabled;
    setPushEnabled(newState);
    localStorage.setItem('push_enabled', String(newState));
    if (!user) return;
    if (newState) syncPushToken(user.uid);
    else removePushToken(user.uid);
  };

  const toggleInApp = () => {
    const newState = !inAppEnabled;
    setInAppEnabled(newState);
    localStorage.setItem('in_app_enabled', String(newState));
  };

  const toggleSound = () => {
    const newState = !soundEnabled;
    setSoundEnabled(newState);
    localStorage.setItem('sound_enabled', String(newState));
  };

  const changeSound = (sound: string) => {
    setNotificationSound(sound);
    localStorage.setItem('notification_sound', sound);
    
    // Play a preview of the sound with instant cancellation of previous sounds
    if (notificationsEnabled) {
      import('@/lib/audioPlayer').then(({ playSoundPreview }) => {
        playSoundPreview(sound);
      });
    }
  };

  const handleActionSoundChange = (actionType: 'ingreso' | 'gasto' | 'edicion' | 'eliminacion', value: string) => {
    if (actionType === 'ingreso') {
      setSoundIngreso(value);
      localStorage.setItem('sound_ingreso', value);
    } else if (actionType === 'gasto') {
      setSoundGasto(value);
      localStorage.setItem('sound_gasto', value);
    } else if (actionType === 'edicion') {
      setSoundEdicion(value);
      localStorage.setItem('sound_edicion', value);
    } else if (actionType === 'eliminacion') {
      setSoundEliminacion(value);
      localStorage.setItem('sound_eliminacion', value);
    }

    // Disparar prueba de sonido inmediata
    import('@/components/dashboard/PowerAnimation').then(({ playSynthesizedSound }) => {
      playSynthesizedSound(actionType, value);
    });
  };

  const handleUINavSoundChange = (value: string) => {
    setSoundUINav(value);
    localStorage.setItem('sound_ui_nav', value);

    import('@/components/dashboard/PowerAnimation').then(({ playUISound }) => {
      playUISound(value);
    });
  };

  const handleParticlesSoundChange = (value: string) => {
    setSoundParticles(value);
    localStorage.setItem('sound_particles', value);

    if (soundEnabled && value !== 'silent') {
      import('@/components/dashboard/DualTrajectoryBurst').then(({ triggerDualBurst }) => {
        triggerDualBurst({ type: 'ingreso' });
      });
    }
  };

  const toggleAnimCard = () => {
    const newState = !animCardEnabled;
    setAnimCardEnabled(newState);
    localStorage.setItem('anim_card_enabled', String(newState));
  };

  const toggleAnimConfetti = () => {
    const newState = !animConfettiEnabled;
    setAnimConfettiEnabled(newState);
    localStorage.setItem('anim_confetti_enabled', String(newState));
  };

  const toggleAnimBurst = () => {
    const newState = !animBurstEnabled;
    setAnimBurstEnabled(newState);
    localStorage.setItem('anim_burst_enabled', String(newState));
  };

  const toggleSoundSpeech = () => {
    const newState = !soundSpeechEnabled;
    setSoundSpeechEnabled(newState);
    localStorage.setItem('sound_speech_enabled', String(newState));
  };

  const getSoundName = (val: string) => {
    const dict: Record<string, string> = {
      'mario_1up': '🍄 Mario Bros 1-UP',
      'mario_coin': '🪙 Mario Bros Coin',
      'mario_jump': '🍄 Mario Bros Jump',
      'mario_pipe': '🍄 Mario Bros Pipe',
      'synth': '🎵 Arpegio / Acorde Sintetizado',
      'bass': '🔊 Bajo Ciberpunk',
      'bell': '🔔 Campanada Clásica',
      'soft': '🔔 Campanada Suave',
      'rover': '🚀 Rover Landing',
      'pop': '🍿 Pop / Burbuja (Estilo iOS)',
      'click': '⚡ Click Digital',
      'chime': '🎵 Campana Armónica',
      'haptic': '📳 Toque Háptico',
      'arcade': '✨ Chime Brillos',
      'crystal': '🔮 Cristalino Pentatónico',
      'marimba': '🪵 Marimba Acústica',
      'synth_laser': '⚡ Neón Ciberpunk',
      'synth_dissolve': '🌌 Disolución Armónica',
      'boomstick': '💣 Boomstick Ciberpunk',
      'notification.mp3': '🫧 Suave (Burbuja)',
      'notification-sound.mp3': '🔔 Clásico (Campana)',
      'silent': '🔇 Silencioso'
    };
    return dict[val] || val;
  };

  const handleSelectSound = (action: SoundActionType, val: string) => {
    if (action === 'ingreso') {
      setSoundIngreso(val);
      localStorage.setItem('sound_ingreso', val);
    } else if (action === 'gasto') {
      setSoundGasto(val);
      localStorage.setItem('sound_gasto', val);
    } else if (action === 'edicion') {
      setSoundEdicion(val);
      localStorage.setItem('sound_edicion', val);
    } else if (action === 'eliminacion') {
      setSoundEliminacion(val);
      localStorage.setItem('sound_eliminacion', val);
    } else if (action === 'ui_nav') {
      setSoundUINav(val);
      localStorage.setItem('sound_ui_nav', val);
    } else if (action === 'particles') {
      setSoundParticles(val);
      localStorage.setItem('sound_particles', val);
    } else if (action === 'notification') {
      setNotificationSound(val);
      localStorage.setItem('notification_sound', val);
    }
  };

  const handleClearData = async () => {
    if (!user) return;
    if (!window.confirm(tr('¿Quieres restaurar todas las categorías base que habías ocultado o reemplazado?'))) return;
    
    setRestoring(true);
    try {
      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, {
        hiddenCategories: []
      });
      alert(tr('Categorías base restauradas con éxito. Recarga la página si es necesario.'));
    } catch (e) {
      console.error(e);
      alert(tr('Error al restaurar categorías.'));
    } finally {
      setRestoring(false);
    }
  };

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
  }, [user, authLoading, router]);

  if (authLoading) return <div className="min-h-screen bg-deep flex flex-col items-center justify-center"><div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="relative min-h-screen flex flex-col bg-deep">
      <Header />
      <main className="relative flex-1 max-w-2xl lg:max-w-6xl mx-auto w-full space-y-6 animate-fade-in-up p-4 pb-24">
        {/* Header section */}
        {active ? (
          <div className="flex items-center gap-3">
            <button onClick={backToTiles} aria-label={tr('Volver a Configuración')} className={`p-2 -ml-2 rounded-xl transition-colors text-text-secondary hover:bg-glass t-acc`}>
              <ArrowLeft className="w-6 h-6" />
            </button>
            {/* Como en las demás páginas: título arriba y la descripción debajo */}
            <div className="min-w-0 flex-1">
              <h1 className={`truncate leading-tight font-bold text-xl sm:text-2xl t-title t-mono t-wide`}>{tr(CFG_TITLE[active])}</h1>
              <p className={`mt-1 truncate text-text-secondary text-xs sm:text-sm t-mono t-sub t-wide t-up`}>{tr('Configuración')}</p>
            </div>
            <PageTourButton id={CFG_TOUR[active]} className="shrink-0" autoStart={autoTour === active} />
          </div>
        ) : (
        <div className="flex items-center gap-3">
          <button onClick={() => router.back()} className={`p-2 -ml-2 rounded-xl transition-colors text-text-secondary hover:bg-glass t-acc`}>
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className={`truncate leading-tight font-bold text-xl sm:text-2xl t-title t-mono t-wide`}>{tr('Configuración')}</h1>
            <p className={`mt-1 text-text-secondary text-xs sm:text-sm t-mono t-sub t-wide t-up`}>{tr('Tu cuenta, seguridad, apariencia y más')}</p>
          </div>
          <PageTourButton id="configuracion" className="shrink-0" />
        </div>
        )}

        {/* Tu plan (Gratis / Premium) con acceso a Planes */}
        {!active && <div data-tour="cfg-plan"><PlanCard /></div>}
        {!active && <SettingsHub onOpen={openTile} />}

        {/* En PC, las secciones en dos columnas; en el celular, una sola en el mismo orden */}
        {active && (
          <style>{`.cfg-detail [data-tour^="cfg-"]:not([data-tour="cfg-${active}"]) { display: none !important; }
                   .cfg-detail [data-tour="cfg-${active}"] > button:first-child { display: none !important; }`}</style>
        )}
        <div className={`cfg-detail ${active ? 'max-w-2xl' : 'hidden'}`}>
        <div className="min-w-0 space-y-6">
        {/* 1. Cuenta y Perfil */}
        <section className="space-y-3" data-tour="cfg-cuenta">
          <button 
            onClick={() => toggleSection('cuenta')}
            className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
          >
            <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Cuenta y Perfil')}</h2>
            {openSections.cuenta ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
          </button>
          
          {openSections.cuenta && (
            <div className={`overflow-hidden transition-all glass-card rounded-2xl animate-fade-in t-flat`}>
            <button data-tour="set-perfil" onClick={() => setIsProfileModalOpen(true)} className={`w-full flex items-center justify-between p-4 hover:bg-white/[0.02] transition-colors border-b t-line-15`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-accent/10 t-sq`}>
                  <User className={`w-4 h-4 text-accent`} />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('MI_PERFIL', 'Mi perfil') : tr('Mi perfil')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('EDITAR_NOMBRE_FOTO_Y_TELEFONO', 'Editar nombre, foto y teléfono') : tr('Editar nombre, foto y teléfono')}</p>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
            </button>

            <a data-tour="set-tutorial" href="/?tour=1" className={`w-full flex items-center justify-between p-4 hover:bg-white/[0.02] transition-colors border-b t-line-15`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-accent/10 t-sq`}>
                  <Compass className="w-4 h-4 text-accent" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('VER_TUTORIAL', 'Ver tutorial 🔊') : tr('Ver tutorial 🔊')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('REGISTRAR_Y_LEER_TU_INICIO', 'Cómo registrar y leer tu inicio, con voz opcional') : tr('Cómo registrar y leer tu inicio, con voz opcional')}</p>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
            </a>

            <div className={`w-full flex items-center justify-between p-4 border-b opacity-50 cursor-not-allowed t-line-15`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-blue-500/10 t-sq`}>
                  <Key className="w-4 h-4 text-blue-400" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('CAMBIAR_CONTRASENA', 'Cambiar contraseña') : tr('Cambiar contraseña')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('ENVIAR_EMAIL_DE_RECUPERACION', 'Enviar email de recuperación') : tr('Enviar email de recuperación')}</p>
                </div>
              </div>
              <span className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider bg-glass-strong text-text-muted t-mono`}>{tr('Pronto')}</span>
            </div>
            <div className="w-full flex items-center justify-between p-4 bg-white/[0.01]">
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-purple-500/10 t-sq`}>
                  <Shield className="w-4 h-4 text-purple-400" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('ROL_DE_LA_CUENTA', 'Rol de la cuenta') : tr('Rol de la cuenta')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('NIVEL_DE_ACCESO_ACTUAL', 'Nivel de acceso actual') : tr('Nivel de acceso actual')}</p>
                </div>
              </div>
              <span className={`text-[10px] px-2 py-0.5 bg-glass-strong text-text-secondary rounded-full t-sq t-mono t-acc`}>{profile?.role || tr('Usuario')}</span>
            </div>
          </div>
          )}
        </section>

        {/* 1.5 Notificaciones (Simplificada) */}
        <section className="space-y-3" data-tour="cfg-notificaciones">
          <button 
            onClick={() => toggleSection('notificaciones')}
            className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
          >
            <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Notificaciones')}</h2>
            {openSections.notificaciones ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
          </button>

          {openSections.notificaciones && (
            <div className={`overflow-hidden transition-all glass-card rounded-2xl animate-fade-in t-flat`}>
            {/* Activar Notificaciones (Master) */}
            <div data-tour="set-noti-on" className={`w-full flex items-center justify-between p-4 border-b t-line-15`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--yellow)]/10 t-sq`}>
                  <Bell className="w-4 h-4 text-[var(--yellow)]" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('ACTIVAR_NOTIFICACIONES', 'Activar Notificaciones') : tr('Activar Notificaciones')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('TODOS_LOS_AVISOS_EN_ESTE_CELULAR', 'Todos los avisos en este celular') : tr('Todos los avisos en este celular')}</p>
                </div>
              </div>
              <button 
                onClick={toggleNotifications}
                className={`w-12 h-6 rounded-full transition-colors relative ${notificationsEnabled ? 'bg-[var(--yellow)] t-accbg' : 'bg-gray-600 t-off'}`}
              >
                <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${notificationsEnabled ? 'translate-x-6 bg-white' : 'translate-x-0 bg-gray-300'}`} />
              </button>
            </div>

            {/* Notificación Push */}
            <div data-tour="set-noti-push" className={`w-full flex items-center justify-between p-4 border-b t-line-15 ${!notificationsEnabled ? 'opacity-50 pointer-events-none' : ''}`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--yellow)]/10 t-sq`}>
                  <Smartphone className="w-4 h-4 text-[var(--yellow)]" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('NOTIFICACION_PUSH', 'Notificación Push') : tr('Notificación Push')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('EN_LA_BARRA_AUN_CON_LA_APP_CERRADA', 'En la barra del celular, aun con FLOWI cerrada') : tr('En la barra del celular, aun con FLOWI cerrada')}</p>
                </div>
              </div>
              <button 
                onClick={togglePush}
                disabled={!notificationsEnabled}
                className={`w-12 h-6 rounded-full transition-colors relative ${pushEnabled ? 'bg-[var(--yellow)] t-accbg' : 'bg-gray-600 t-off'}`}
              >
                <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${pushEnabled ? 'translate-x-6 bg-white' : 'translate-x-0 bg-gray-300'}`} />
              </button>
            </div>

            {/* Notificación In-App */}
            <div data-tour="set-noti-inapp" className={`w-full flex items-center justify-between p-4 border-b t-line-15 ${!notificationsEnabled ? 'opacity-50 pointer-events-none' : ''}`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--yellow)]/10 t-sq`}>
                  <MessageSquare className="w-4 h-4 text-[var(--yellow)]" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('NOTIFICACION_IN_APP', 'Notificación In-App') : tr('Notificación In-App')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('MENSAJE_Y_CAMPANA_CON_LA_APP_ABIERTA', 'Mensaje y campana con FLOWI abierta') : tr('Mensaje y campana con FLOWI abierta')}</p>
                </div>
              </div>
              <button 
                onClick={toggleInApp}
                disabled={!notificationsEnabled}
                className={`w-12 h-6 rounded-full transition-colors relative ${inAppEnabled ? 'bg-[var(--yellow)] t-accbg' : 'bg-gray-600 t-off'}`}
              >
                <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${inAppEnabled ? 'translate-x-6 bg-white' : 'translate-x-0 bg-gray-300'}`} />
              </button>
            </div>

            <NotificationTest isTechTheme={isTechTheme} />

            {/* Tono de Alerta de Notificación (Abre Modal) */}
            <button data-tour="set-noti-tono" 
              onClick={() => setSoundModalAction('notification')}
              disabled={!notificationsEnabled}
              className={`w-full flex items-center justify-between p-4 transition-colors ${!notificationsEnabled ? 'opacity-50 pointer-events-none' : 'hover:bg-white/[0.02]'}`}
            >
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--yellow)]/10 t-sq`}>
                  <Music className="w-4 h-4 text-[var(--yellow)]" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('TONO_DE_ALERTA', 'Tono de Alerta') : tr('Tono de Alerta')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{getSoundName(notificationSound)}</p>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
            </button>
            </div>
          )}
        </section>

        <AppLockSettings isTechTheme={isTechTheme} open={openSections.seguridad} onToggle={() => toggleSection('seguridad')} />

        {/* 1.8 SECCIÓN DEDICADA: Sonidos y Animaciones (Organizada en Acordeones) */}
        <section className="space-y-3" data-tour="cfg-sonidos">
          <button 
            onClick={() => toggleSection('sonidos')}
            className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
          >
            <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Sonidos y Animaciones')}</h2>
            {openSections.sonidos ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
          </button>

          {openSections.sonidos && (
            <div className="space-y-3 animate-fade-in">
              {/* Probador del premio del ranking (oro, plata y bronce) */}
              <div className={`p-4 space-y-3 glass-card rounded-2xl t-flat`}>
                <p className={`text-xs font-bold uppercase tracking-widest text-accent t-mono`}>🏆 {tr('Probar el premio del ranking')}</p>
                <div className="grid grid-cols-3 gap-2">
                  {([[1, '🥇', tr('Oro')], [2, '🥈', tr('Plata')], [3, '🥉', tr('Bronce')]] as const).map(([p, e, l]) => (
                    <button key={p} type="button" onClick={() => previewRankAward(p)}
                            className={`py-2.5 text-sm font-bold border border-accent/30 bg-accent/5 text-text-primary hover:bg-accent/15 active:scale-95 transition rounded-xl t-sq t-mono t-up`}>
                      {e} {l}
                    </button>
                  ))}
                </div>
              </div>
              {/* ACORDEÓN 1: Sonidos por Acción */}
              <div className={`overflow-hidden border transition-all ${
                'glass-card rounded-2xl t-sq t-flat'
              }`}>
                <button data-tour="set-son-acciones" 
                  onClick={() => toggleSoundSubSection('acciones')}
                  className={`w-full flex items-center justify-between p-4 text-left transition-colors ${
                    openSoundSubSections.acciones ? 'bg-white/5 border-b border-white/10' : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-emerald-500/10 t-sq`}>
                      <Music className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div>
                      <p className={`text-sm font-bold t-title t-mono`}>{tr('Sonidos por Acción')}</p>
                      <p className={`text-[10px] text-text-muted t-mono t-muted`}>{tr('Ingresos, Gastos, Ediciones y Eliminaciones')}</p>
                    </div>
                  </div>
                  {openSoundSubSections.acciones ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
                </button>

                {openSoundSubSections.acciones && (
                  <div className="divide-y divide-white/5 bg-black/20">
                    <button 
                      onClick={() => setSoundModalAction('ingreso')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-white/5 transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-emerald-400 t-mono t-up`}>{tr('Ingresos y Abonos')}</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundIngreso)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>

                    <button 
                      onClick={() => setSoundModalAction('gasto')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-white/5 transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-rose-400 t-mono t-up`}>{tr('Gastos')}</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundGasto)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>

                    <button 
                      onClick={() => setSoundModalAction('edicion')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-white/5 transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-purple-400 t-mono t-up`}>{tr('Ediciones')}</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundEdicion)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>

                    <button 
                      onClick={() => setSoundModalAction('eliminacion')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-white/5 transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-red-400 t-mono t-up`}>{tr('Eliminaciones')}</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundEliminacion)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>
                  </div>
                )}
              </div>

              {/* ACORDEÓN 2: Navegación y Efectos Auditivos */}
              <div className={`overflow-hidden border transition-all ${
                'glass-card rounded-2xl t-sq t-flat'
              }`}>
                <button data-tour="set-son-nav" 
                  onClick={() => toggleSoundSubSection('navegacion')}
                  className={`w-full flex items-center justify-between p-4 text-left transition-colors ${
                    openSoundSubSections.navegacion ? 'bg-white/5 border-b border-white/10' : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-cyan-500/10 t-sq`}>
                      <Volume2 className="w-4 h-4 text-cyan-400" />
                    </div>
                    <div>
                      <p className={`text-sm font-bold t-title t-mono`}>{tr('Navegación y Efectos')}</p>
                      <p className={`text-[10px] text-text-muted t-mono t-muted`}>{tr('Menú inferior y partículas voladoras')}</p>
                    </div>
                  </div>
                  {openSoundSubSections.navegacion ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
                </button>

                {openSoundSubSections.navegacion && (
                  <div className="divide-y divide-white/5 bg-black/20">
                    <button 
                      onClick={() => setSoundModalAction('ui_nav')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-white/5 transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-cyan-400 t-mono t-up`}>Menú Inferior & Navegación (PAE)</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundUINav)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>

                    <button 
                      onClick={() => setSoundModalAction('particles')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-white/5 transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-purple-400 t-mono t-up`}>{tr('Partículas Voladoras')}</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundParticles)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>
                  </div>
                )}
              </div>

              {/* ACORDEÓN 3: Animaciones Visuales y Voz */}
              <div className={`overflow-hidden border transition-all ${
                'glass-card rounded-2xl t-sq t-flat'
              }`}>
                <button data-tour="set-son-anim" 
                  onClick={() => toggleSoundSubSection('animaciones')}
                  className={`w-full flex items-center justify-between p-4 text-left transition-colors ${
                    openSoundSubSections.animaciones ? 'bg-white/5 border-b border-white/10' : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-amber-500/10 t-sq`}>
                      <Sparkles className="w-4 h-4 text-amber-400" />
                    </div>
                    <div>
                      <p className={`text-sm font-bold t-title t-mono`}>{tr('Animaciones Visuales y Voz')}</p>
                      <p className={`text-[10px] text-text-muted t-mono t-muted`}>{tr('Tarjeta 3D, confeti, explosiones y asistente')}</p>
                    </div>
                  </div>
                  {openSoundSubSections.animaciones ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
                </button>

                {openSoundSubSections.animaciones && (
                  <div className="p-4 space-y-3 bg-black/20 border-t border-white/5">
                    {/* Toggle Tarjeta 3D Central */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5">
                      <div className="text-left pr-2">
                        <p className={`text-xs font-bold t-hi t-mono t-up`}>Tarjeta 3D Central (Power Card)</p>
                        <p className="text-[10px] text-text-muted">{tr('Efecto 3D holográfico en la tarjeta principal')}</p>
                      </div>
                      <button 
                        onClick={toggleAnimCard}
                        className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${animCardEnabled ? 'bg-accent' : 'bg-gray-600'}`}
                      >
                        <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${animCardEnabled ? 'translate-x-5 bg-black' : 'translate-x-0 bg-gray-300'}`} />
                      </button>
                    </div>

                    {/* Toggle Celebración y Confeti 🎉 */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5">
                      <div className="text-left pr-2">
                        <p className={`text-xs font-bold text-purple-400 t-mono t-up`}>{tr('Celebración y Confeti 🎉')}</p>
                        <p className="text-[10px] text-text-muted">{tr('Lluvia de confeti al guardar registros')}</p>
                      </div>
                      <button 
                        onClick={toggleAnimConfetti}
                        className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${animConfettiEnabled ? 'bg-purple-500' : 'bg-gray-600'}`}
                      >
                        <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${animConfettiEnabled ? 'translate-x-5 bg-black' : 'translate-x-0 bg-gray-300'}`} />
                      </button>
                    </div>

                    {/* Toggle Explosión de Partículas ✨ */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5">
                      <div className="text-left pr-2">
                        <p className={`text-xs font-bold text-cyan-400 t-mono t-up`}>{tr('Explosión de Partículas ✨')}</p>
                        <p className="text-[10px] text-text-muted">{tr('Trayectoria voladora hacia el menú y saldo')}</p>
                      </div>
                      <button 
                        onClick={toggleAnimBurst}
                        className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${animBurstEnabled ? 'bg-cyan-500' : 'bg-gray-600'}`}
                      >
                        <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${animBurstEnabled ? 'translate-x-5 bg-black' : 'translate-x-0 bg-gray-300'}`} />
                      </button>
                    </div>

                    {/* Toggle Voz Hablada de Confirmación 🔊 */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5">
                      <div className="text-left pr-2">
                        <p className={`text-xs font-bold text-emerald-400 t-mono t-up`}>{tr('Voz Hablada de Confirmación 🔊')}</p>
                        <p className="text-[10px] text-text-muted">{tr('Respuesta por voz al procesar comandos')}</p>
                      </div>
                      <button 
                        onClick={toggleSoundSpeech}
                        className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${soundSpeechEnabled ? 'bg-emerald-500' : 'bg-gray-600'}`}
                      >
                        <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${soundSpeechEnabled ? 'translate-x-5 bg-black' : 'translate-x-0 bg-gray-300'}`} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 2. Gestión */}
        <section className="space-y-3" data-tour="cfg-gestion">
          <button 
            onClick={() => toggleSection('gestion')}
            className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
          >
            <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Gestión')}</h2>
            {openSections.gestion ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
          </button>

          {openSections.gestion && (
            <div className={`overflow-hidden transition-all glass-card rounded-2xl animate-fade-in t-flat`}>
            <button data-tour="set-cat-gestionar" onClick={() => setIsCategoriesModalOpen(true)} className={`w-full flex items-center justify-between p-4 hover:bg-white/[0.02] transition-colors border-b t-line-15`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--yellow)]/10 t-sq`}>
                  <PieChart className="w-4 h-4 text-[var(--yellow)]" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('GESTIONAR_CATEGORIAS', 'Gestionar Categorías') : tr('Gestionar Categorías')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('COLORES_E_ICONOS_DE_GASTOS', 'Colores e iconos de gastos') : tr('Colores e iconos de gastos')}</p>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
            </button>
            
            {/* Admin only: Manage Users */}
            {profile?.role === 'admin' && (
              <>
                <button onClick={() => setIsUsersModalOpen(true)} className={`w-full flex items-center justify-between p-4 hover:bg-white/[0.02] transition-colors border-b t-line-15`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-red-500/10 t-sq`}>
                      <Shield className="w-4 h-4 text-red-500" />
                    </div>
                    <div className="text-left">
                      <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('GESTIONAR_USUARIOS', 'Gestionar Usuarios') : tr('Gestionar Usuarios')}</p>
                      <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('CAMBIAR_ROLES_Y_ADMINISTRAR_ACCESOS', 'Cambiar roles y administrar accesos') : tr('Cambiar roles y administrar accesos')}</p>
                    </div>
                  </div>
                  <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
                </button>

                <button data-tour="set-cat-restaurar" 
                  onClick={handleRestoreBaseCategories} 
                  disabled={restoring}
                  className={`w-full flex items-center justify-between p-4 hover:bg-white/[0.02] transition-colors border-b disabled:opacity-50 t-line-15`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-cyan-500/10 t-sq`}>
                      <RefreshCw className={`w-4 h-4 text-cyan-400 ${restoring ? 'animate-spin' : ''}`} />
                    </div>
                    <div className="text-left">
                      <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('RESTAURAR_CATEGORIAS_BASE', 'Restaurar Categorías Base') : tr('Restaurar Categorías Base')}</p>
                      <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('VOLVER_A_VER_LAS_CATEGORIAS_POR_DEFECTO_OCULTAS', 'Volver a ver las categorías por defecto ocultas') : tr('Volver a ver las categorías por defecto ocultas')}</p>
                    </div>
                  </div>
                  <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
                </button>
              </>
            )}
          </div>
          )}
        </section>

        </div>
        <div className="min-w-0 space-y-6 mt-6">
        {/* 3. Apariencia */}
        <section className="space-y-3" data-tour="cfg-apariencia">
          <button 
            onClick={() => toggleSection('apariencia')}
            className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
          >
            <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Apariencia')}</h2>
            {openSections.apariencia ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
          </button>

          {openSections.apariencia && (
            <div className={`overflow-hidden transition-all glass-card rounded-2xl animate-fade-in t-flat`}>
            
            {/* Botón de Temas */}
            <button data-tour="set-temas" onClick={() => setIsThemesModalOpen(true)} className={`w-full flex items-center justify-between p-4 hover:bg-white/[0.02] transition-colors border-b t-line-15`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-pink-500/10 t-sq`}>
                  <Palette className="w-4 h-4 text-pink-400" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('TEMAS', 'Temas') : tr('Temas')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('TEMA_ACTIVO_Y_MENU_DESPLEGABLE', 'Tema activo y menú desplegable') : tr('Tema activo y menú desplegable')}</p>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
            </button>

            {/* Idioma: rotulado en los dos idiomas para que se encuentre aunque la app esté en el otro */}
            <div data-tour="set-idioma" className={`w-full p-4 border-b t-line-15`}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 shrink-0 flex items-center justify-center rounded-xl bg-sky-500/10 t-sq`}>
                  <Languages className="w-4 h-4 text-sky-400" />
                </div>
                <div className="text-left min-w-0">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{tr('Idioma · Language')}</p>
                  <p className={`text-[10px] normal-case text-text-muted t-mono t-muted`}>{t('Se guarda en este celular')}</p>
                </div>
              </div>
              {/* Botones debajo del título (al lado se encimaban con el texto en celulares) */}
              <div className="grid grid-cols-2 gap-1.5 mt-3">
                {LANGS.map(code => [code, LANG_NAMES[code]] as const).map(([code, name]) => (
                  <button key={code} type="button" onClick={() => setLang(code)} aria-pressed={lang === code}
                          className={`py-2 text-xs font-semibold border normal-case rounded-lg t-sq ${lang === code ? 'border-accent bg-accent/15 text-accent' : 'border-glass-border text-text-secondary'}`}>
                    {name}
                  </button>
                ))}
              </div>
            </div>

            <MotionSetting />

            {/* Tamaño de texto */}
            <div className="w-full flex items-center justify-between p-4 opacity-50 cursor-not-allowed">
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-orange-500/10 t-sq`}>
                  <Type className="w-4 h-4 text-orange-400" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('TAMANO_DE_TEXTO', 'Tamaño de texto') : tr('Tamaño de texto')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('COMPACTO_/_NORMAL_/_GRANDE', 'Tamaño: Compacto / Normal / Grande') : tr('Tamaño: Compacto / Normal / Grande')}</p>
                </div>
              </div>
              <span className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider bg-glass-strong text-text-muted t-mono`}>{tr('Pronto')}</span>
            </div>
          </div>
          )}
        </section>

        <AiAssistantSettings isTechTheme={isTechTheme} open={openSections.ia} onToggle={() => toggleSection('ia')} />

        <SupportProject open={openSections.apoyar} onToggle={() => toggleSection('apoyar')} />

        {/* 4. Finanzas */}
        <section className="space-y-3" data-tour="cfg-finanzas">
          <button 
            onClick={() => toggleSection('finanzas')}
            className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
          >
            <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Finanzas')}</h2>
            {openSections.finanzas ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
          </button>

          {openSections.finanzas && (
            <div className={`overflow-hidden transition-all glass-card rounded-2xl animate-fade-in t-flat`}>
            <button data-tour="set-presupuesto" onClick={() => setIsBudgetModalOpen(true)} className={`w-full flex items-center justify-between p-4 border-b hover:bg-white/[0.02] transition-colors t-line-15`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-accent/10 t-sq`}>
                  <Wallet className="w-4 h-4 text-accent" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('PRESUPUESTO_MENSUAL', 'Presupuesto mensual') : tr('Presupuesto mensual')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('DEFINE_UN_LIMITE_DE_GASTOS', 'Define un límite de gastos') : tr('Define un límite de gastos')}</p>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
            </button>
            
            {/* Moneda Global */}
            <div data-tour="set-moneda" className={`w-full flex flex-col sm:flex-row sm:items-center justify-between p-4 border-b t-line-15`}>
              <div className="flex items-center gap-3 mb-2 sm:mb-0">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-green-500/10 t-sq`}>
                  <Globe className="w-4 h-4 text-green-400" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('MONEDA_GLOBAL', 'Moneda Global') : tr('Moneda Global')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('SELECCIONA_EL_FORMATO', 'Selecciona el formato') : tr('Selecciona el formato')}</p>
                </div>
              </div>
              <select
                value={profile?.currency || defaultCurrency()}
                onChange={async (e) => {
                  if (user) {
                    await updateDoc(doc(db, 'users', user.uid), { currency: e.target.value });
                  }
                }}
                className={`px-3 py-1.5 text-xs focus:outline-none transition-all bg-glass border border-glass-border text-text-primary rounded-xl t-sq t-line-40 t-acc t-mono t-up`}
              >
                {CURRENCIES.map(c => (
                  <option key={c.code} value={c.code}>{c.code} - {tr(c.name)}</option>
                ))}
              </select>
            </div>

            <div className={`w-full flex items-center justify-between p-4 border-b opacity-50 cursor-not-allowed t-line-15`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-blue-500/10 t-sq`}>
                  <Calendar className="w-4 h-4 text-blue-400" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('DIA_DE_INICIO_DE_MES', 'Día de inicio de mes') : tr('Día de inicio de mes')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('EJ_DIA_15_O_DIA_30', 'Ej: Día 15 o Día 30') : tr('Ej: Día 15 o Día 30')}</p>
                </div>
              </div>
              <span className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider bg-glass-strong text-text-muted t-mono`}>{tr('Pronto')}</span>
            </div>
            <div className="w-full flex items-center justify-between p-4 opacity-50 cursor-not-allowed">
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--red)]/10 t-sq`}>
                  <FileText className="w-4 h-4 text-[var(--red)]" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('GASTOS_RECURRENTES', 'Gastos recurrentes') : tr('Gastos recurrentes')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('NETFLIX_INTERNET_ETC', 'Netflix, Internet, etc.') : tr('Netflix, Internet, etc.')}</p>
                </div>
              </div>
              <span className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider bg-glass-strong text-text-muted t-mono`}>{tr('Pronto')}</span>
            </div>
          </div>
          )}
        </section>

        {/* 6. Datos y Privacidad */}
        <section className="space-y-3" data-tour="cfg-privacidad">
          <button 
            onClick={() => toggleSection('privacidad')}
            className={`w-full flex items-center justify-between ml-2 pr-2 t-flush`}
          >
            <h2 className={`font-semibold text-sm text-red-400 t-syne t-mono t-bold t-up t-wide`}>{tr('Datos y Privacidad')}</h2>
            {openSections.privacidad ? <ChevronUp className={`w-4 h-4 text-text-muted`} /> : <ChevronDown className={`w-4 h-4 text-text-muted`} />}
          </button>

          {openSections.privacidad && (
            <div className={`overflow-hidden transition-all glass-card border-red-500/20 rounded-2xl animate-fade-in t-sq`}>
            <button data-tour="set-legal" type="button" onClick={() => { try { sessionStorage.setItem(LEGAL_RETURN, String(Date.now())); } catch { /* nada */ } router.push('/legal'); }}
                    className={`w-full flex items-center justify-between p-4 border-b hover:bg-white/5 transition-colors t-line-15`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-emerald-500/10 t-sq`}>
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('PRIVACIDAD_Y_TERMINOS', 'Política de privacidad y términos') : tr('Política de privacidad y términos')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('COMO_CUIDAMOS_TUS_DATOS', 'Cómo cuidamos tus datos y las reglas del plan') : tr('Cómo cuidamos tus datos y las reglas del plan')}</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-text-muted" />
            </button>
            <MyDataRows />
            </div>
          )}
        </section>
        </div>
        </div>

        {/* Siempre visible, sin abrir ninguna sección */}
        <p className={`text-center text-xs pt-2 text-text-muted t-mono t-muted`}>
          <a href="/legal#privacidad" className="underline hover:text-accent">{tr('Política de privacidad')}</a>
          {' · '}
          <a href="/legal#terminos" className="underline hover:text-accent">{tr('Términos de uso')}</a>
          <br />
          {tr('Soporte:')}{' '}
          <a href="mailto:soporteflowiapp@gmail.com" className="underline hover:text-accent">soporteflowiapp@gmail.com</a>
        </p>

      </main>
      
      <BottomNav />

      {isProfileModalOpen && (
        <ProfileModal onClose={() => setIsProfileModalOpen(false)} />
      )}
      {isCategoriesModalOpen && (
        <ManageCategoriesModal onClose={() => setIsCategoriesModalOpen(false)} />
      )}
      {isUsersModalOpen && (
        <ManageUsersModal onClose={() => setIsUsersModalOpen(false)} currentUserEmail={user?.email || undefined} />
      )}
      {isThemesModalOpen && (
        <ManageThemesModal onClose={() => setIsThemesModalOpen(false)} />
      )}
      {isBudgetModalOpen && (
        <ManageBudgetModal onClose={() => setIsBudgetModalOpen(false)} />
      )}
      {soundModalAction && (
        <ManageSoundModal
          actionType={soundModalAction}
          currentValue={
            soundModalAction === 'ingreso' ? soundIngreso :
            soundModalAction === 'gasto' ? soundGasto :
            soundModalAction === 'edicion' ? soundEdicion :
            soundModalAction === 'eliminacion' ? soundEliminacion :
            soundModalAction === 'ui_nav' ? soundUINav :
            soundModalAction === 'particles' ? soundParticles :
            notificationSound
          }
          onClose={() => setSoundModalAction(null)}
          onSelect={(val) => handleSelectSound(soundModalAction, val)}
        />
      )}
    </div>
  );
}
