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
import { NotificationsSection } from '@/components/settings/NotificationsSection';
import { SoundsSection } from '@/components/settings/SoundsSection';
import { AiAssistantSettings } from '@/components/settings/AiAssistantSettings';
import { PageTourButton } from '@/components/tour/PageTourButton';
import { MotionSetting } from '@/components/settings/MotionSetting';
import { SettingsHub, CfgKey } from '@/components/settings/SettingsHub';
import type { PageTourId } from '@/components/tour/tours';
import { SupportProject } from '@/components/settings/SupportProject';
import { AppLockSettings } from '@/components/settings/AppLockSettings';
import { MyDataRows } from '@/components/settings/MyDataRows';
import { PlanCard } from '@/components/plans/PlanCard';
import { db } from '@/lib/firebase';
import { doc } from 'firebase/firestore';
import { updateDoc } from '@/lib/db';
import { CURRENCIES, defaultCurrency } from '@/lib/format';
import {
  ArrowLeft, Palette, User, Wallet, Shield, ShieldCheck, RefreshCw, ChevronRight, ChevronDown, ChevronUp, Key, Globe, Type, Calendar, PieChart, FileText, Compass, Languages,
} from 'lucide-react';
import { useT, tr, trTech, LANGS, LANG_NAMES } from '@/lib/i18n';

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
  const { isTech: isTechTheme } = useThemeKind(); // textos tech («MI_PERFIL»…)
  const { user, profile, loading: authLoading } = useAuth();
  
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isCategoriesModalOpen, setIsCategoriesModalOpen] = useState(false);
  const [isUsersModalOpen, setIsUsersModalOpen] = useState(false);
  const [isClearDataConfirmOpen, setIsClearDataConfirmOpen] = useState(false);
  const [isRegeneratingThemes, setIsRegeneratingThemes] = useState(false);
  const [isThemesModalOpen, setIsThemesModalOpen] = useState(false);
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);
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
            <button data-tour="set-perfil" onClick={() => setIsProfileModalOpen(true)} className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b t-line-15`}>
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

            <a data-tour="set-tutorial" href="/?tour=1" className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b t-line-15`}>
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
            <div className="w-full flex items-center justify-between p-4">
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

        <NotificationsSection open={openSections.notificaciones} onToggle={() => toggleSection('notificaciones')} />

        <AppLockSettings open={openSections.seguridad} onToggle={() => toggleSection('seguridad')} />

        <SoundsSection open={openSections.sonidos} onToggle={() => toggleSection('sonidos')} />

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
            <button data-tour="set-cat-gestionar" onClick={() => setIsCategoriesModalOpen(true)} className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b t-line-15`}>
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
                <button onClick={() => setIsUsersModalOpen(true)} className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b t-line-15`}>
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
                  className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b disabled:opacity-50 t-line-15`}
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
            <button data-tour="set-temas" onClick={() => setIsThemesModalOpen(true)} className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b t-line-15`}>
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

        <AiAssistantSettings open={openSections.ia} onToggle={() => toggleSection('ia')} />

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
            <button data-tour="set-presupuesto" onClick={() => setIsBudgetModalOpen(true)} className={`w-full flex items-center justify-between p-4 border-b hover:bg-glass transition-colors t-line-15`}>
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
                    className={`w-full flex items-center justify-between p-4 border-b hover:bg-glass transition-colors t-line-15`}>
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
    </div>
  );
}
