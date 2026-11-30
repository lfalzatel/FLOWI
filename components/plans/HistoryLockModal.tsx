'use client';
import { tr } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Crown, FileSpreadsheet, Loader2, Lock, HelpCircle } from 'lucide-react';
import { HISTORY_LOCK_EVENT } from '@/lib/historyGate';
import { useAuth } from '@/hooks/useAuth';
import { exportCsv } from '@/lib/myData';
import { Button, Sheet } from '@/components/ui';

// Aviso cuando alguien del plan gratis intenta ver movimientos de un año anterior: lo invita a Premium y
// le deja descargar GRATIS todos sus movimientos en Excel (sus datos siempre son suyos). El enlace
// "¿Cómo lo descargo después?" abre el tutorial de Configuración › Datos y privacidad.
export const AUTOTOUR_KEY = 'flowi_autotour'; // la página de Configuración abre ese tutorial al llegar

export function HistoryLockModal() {
  const [year, setYear] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const { user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    const on = (e: Event) => { setYear((e as CustomEvent).detail?.year ?? new Date().getFullYear() - 1); setDone(''); };
    window.addEventListener(HISTORY_LOCK_EVENT, on);
    return () => window.removeEventListener(HISTORY_LOCK_EVENT, on);
  }, []);

  if (year === null) return null;
  const close = () => setYear(null);
  const download = async () => {
    if (!user) return;
    setBusy(true);
    try { setDone(tr('Listo: {a} movimientos descargados.', { a: await exportCsv(user.uid) })); }
    catch { setDone(tr('No se pudo descargar. Revisa tu conexión.')); }
    finally { setBusy(false); }
  };
  const howTo = () => {
    try { sessionStorage.setItem(AUTOTOUR_KEY, 'privacidad'); } catch { /* sin almacenamiento */ }
    close();
    router.push('/configuracion#privacidad');
    // Respaldo: si la navegación interna no avanza, se abre la página directamente
    setTimeout(() => { if (window.location.pathname !== '/configuracion') window.location.assign('/configuracion#privacidad'); }, 1500);
  };

  return (
    <Sheet variant="dialog" showClose onClose={close} z={130}>
      <style>{`
        @keyframes hl-pop { 0% { transform: scale(.4) rotate(-12deg); opacity: 0 } 60% { transform: scale(1.12) rotate(4deg); opacity: 1 } 100% { transform: scale(1) rotate(0) } }
        @keyframes hl-shake { 0%,100% { transform: rotate(0) } 20% { transform: rotate(-10deg) } 40% { transform: rotate(8deg) } 60% { transform: rotate(-5deg) } 80% { transform: rotate(3deg) } }
        @keyframes hl-glow { 0%,100% { box-shadow: 0 0 0 0 rgba(251,191,36,.35) } 50% { box-shadow: 0 0 0 12px rgba(251,191,36,0) } }
        @media (prefers-reduced-motion: reduce) { .hl-anim, .hl-anim * { animation: none !important } }
        html[data-motion="off"] .hl-anim, html[data-motion="off"] .hl-anim * { animation: none !important }
      `}</style>
      <div className="hl-anim flex justify-center mb-3">
        <div className="relative w-16 h-16 rounded-2xl bg-amber-400/15 flex items-center justify-center"
             style={{ animation: 'hl-pop .55s cubic-bezier(.2,.9,.3,1.3) both, hl-glow 2.4s ease-in-out .6s 2' }}>
          <Lock className="w-8 h-8 text-amber-400" style={{ animation: 'hl-shake .6s ease-in-out .55s both' }} />
          <span className="absolute -bottom-2 px-2 py-0.5 rounded-full bg-amber-400 text-black text-[10px] font-bold">{year}</span>
        </div>
      </div>
      <h3 className="ui-title text-base mb-1 text-center">{tr('Tu historial de {a} está guardado', { a: year })}</h3>
      <p className="text-sm text-text-secondary leading-relaxed mb-4 text-center">
        {tr('En el plan gratis ves el año en curso y diciembre del año anterior. Con Premium ves y analizas tus años anteriores: movimientos, gráficos y reportes.')}
      </p>
      <Button onClick={() => { close(); router.push('/planes'); }} className="w-full mb-2"><Crown className="w-4 h-4" /> {tr('Ver Premium')}</Button>
      <Button variant="secondary" onClick={download} disabled={busy} className="w-full">
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />} {tr('Descargar gratis en Excel')}
      </Button>
      <p className="text-[11px] text-text-muted text-center mt-2 leading-snug">
        {done || tr('Tus datos son tuyos: puedes descargar todos tus movimientos, de todos los años, cuando quieras.')}
      </p>
      <button type="button" onClick={howTo} className="mt-2 w-full flex items-center justify-center gap-1 text-xs font-semibold text-accent underline">
        <HelpCircle className="w-3.5 h-3.5" /> {tr('¿Cómo lo descargo después?')}
      </button>
    </Sheet>
  );
}
