'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { BottomNav } from '@/components/layout/BottomNav';
import { Header } from '@/components/layout/Header';
import { ManageThemesModal } from '@/components/forms/ManageThemesModal';
import { NotificationsSection } from '@/components/settings/NotificationsSection';
import { SoundsSection } from '@/components/settings/SoundsSection';
import { AccountSection } from '@/components/settings/AccountSection';
import { CategoriesSection } from '@/components/settings/CategoriesSection';
import { AppearanceSection } from '@/components/settings/AppearanceSection';
import { FinanceSection } from '@/components/settings/FinanceSection';
import { PrivacySection, LEGAL_RETURN } from '@/components/settings/PrivacySection';
import { AiAssistantSettings } from '@/components/settings/AiAssistantSettings';
import { PageTourButton } from '@/components/tour/PageTourButton';
import { SettingsHub, CfgKey } from '@/components/settings/SettingsHub';
import type { PageTourId } from '@/components/tour/tours';
import { SupportProject } from '@/components/settings/SupportProject';
import { AppLockSettings } from '@/components/settings/AppLockSettings';
import { PlanCard } from '@/components/plans/PlanCard';
import { ArrowLeft } from 'lucide-react';
import { useT, tr } from '@/lib/i18n';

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
  useT(); // vuelve a dibujar la página al cambiar de idioma
  const { user, profile, loading: authLoading } = useAuth();
  
  const [isThemesModalOpen, setIsThemesModalOpen] = useState(false);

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
<AccountSection open={openSections.cuenta} onToggle={() => toggleSection('cuenta')} />

        <NotificationsSection open={openSections.notificaciones} onToggle={() => toggleSection('notificaciones')} />

        <AppLockSettings open={openSections.seguridad} onToggle={() => toggleSection('seguridad')} />

        <SoundsSection open={openSections.sonidos} onToggle={() => toggleSection('sonidos')} />

<CategoriesSection open={openSections.gestion} onToggle={() => toggleSection('gestion')} />

        </div>
        <div className="min-w-0 space-y-6 mt-6">
<AppearanceSection open={openSections.apariencia} onToggle={() => toggleSection('apariencia')} onOpenThemes={() => setIsThemesModalOpen(true)} />

        <AiAssistantSettings open={openSections.ia} onToggle={() => toggleSection('ia')} />

        <SupportProject open={openSections.apoyar} onToggle={() => toggleSection('apoyar')} />

<FinanceSection open={openSections.finanzas} onToggle={() => toggleSection('finanzas')} />

<PrivacySection open={openSections.privacidad} onToggle={() => toggleSection('privacidad')} />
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

      {isThemesModalOpen && (
        <ManageThemesModal onClose={() => setIsThemesModalOpen(false)} />
      )}
    </div>
  );
}
