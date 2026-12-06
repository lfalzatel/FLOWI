'use client';
import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Trophy } from 'lucide-react';
import { tr } from '@/lib/i18n';
import { Sheet } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { PRIZE_DAYS, PRIZE_PLACES } from '@/lib/rankingCore';
import { getLocalDateString } from '@/lib/dateUtils';

// Invitación al ranking: "Registra cada día y gana 7 días de Premium". Se muestra UNA vez por mes, en el
// inicio, a quien tiene cuenta y todavía no aparece en el ranking. El trofeo del encabezado brilla suave
// mientras no participe (clase rank-invite, abajo). Con animaciones reducidas no se mueve nada.

const KEY = 'flowi_rank_promo_';
const PREVIEW = 'flowi:rank-promo-preview';

/** Probador de animaciones (Configuración): muestra la tarjeta aunque ya esté en el ranking, sin gastar la vez del mes. */
export function previewRankPromo() {
  window.dispatchEvent(new Event(PREVIEW));
}

export function useRankInvite(): boolean {
  const { user, profile } = useAuth();
  return !!user && !user.isAnonymous && !!profile && (profile as { rankingVisible?: boolean }).rankingVisible !== true;
}

export function RankPromo() {
  const invite = useRankInvite();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const month = getLocalDateString().slice(0, 7);

  useEffect(() => {
    if (!invite || pathname !== '/') return;
    try { if (localStorage.getItem(KEY + month)) return; } catch { return; }
    // Un rato después de entrar, para no taparle lo primero que quiere ver
    const t = setTimeout(() => setOpen(true), 6000);
    return () => clearTimeout(t);
  }, [invite, pathname, month]);

  useEffect(() => {
    const on = () => { setPreview(true); setOpen(true); };
    window.addEventListener(PREVIEW, on);
    return () => window.removeEventListener(PREVIEW, on);
  }, []);

  const close = () => { setOpen(false); if (preview) { setPreview(false); return; } try { localStorage.setItem(KEY + month, '1'); } catch { /* sin almacenamiento */ } };

  return (
    <>
      <style>{`
        @keyframes rank-shine { 0%, 82%, 100% { box-shadow: 0 0 0 0 rgba(245,158,11,0); } 88% { box-shadow: 0 0 14px 3px rgba(245,158,11,.55); } }
        @keyframes rank-tilt { 0%, 82%, 100% { transform: rotate(0); } 86% { transform: rotate(-12deg) scale(1.12); } 90% { transform: rotate(10deg) scale(1.12); } 94% { transform: rotate(0) scale(1); } }
        .rank-invite { animation: rank-shine 5s ease-in-out infinite; }
        .rank-invite svg { animation: rank-tilt 5s ease-in-out infinite; }
        @keyframes rank-rise { 0% { transform: translateY(24px) scale(.6); opacity: 0; } 60% { transform: translateY(-6px) scale(1.08); opacity: 1; } 100% { transform: translateY(0) scale(1); } }
        @keyframes rank-spark { 0% { transform: translate(0,0) scale(0); opacity: 0; } 30% { opacity: 1; } 100% { transform: translate(var(--x), var(--y)) scale(1); opacity: 0; } }
        @keyframes rank-halo { 0%, 100% { opacity: .35; transform: scale(.95); } 50% { opacity: .7; transform: scale(1.08); } }
        .rank-rise { animation: rank-rise .9s cubic-bezier(.2,.9,.3,1.2) both; }
        .rank-halo { animation: rank-halo 2.4s ease-in-out infinite; }
        .rank-spark { animation: rank-spark 1.6s ease-out infinite; }
        @media (prefers-reduced-motion: reduce) { .rank-invite, .rank-invite svg, .rank-rise, .rank-halo, .rank-spark { animation: none !important; } }
        html[data-motion="off"] .rank-invite, html[data-motion="off"] .rank-invite svg { animation: none !important; }
      `}</style>
      {open && (
        <Sheet variant="dialog" backdrop="theme" showClose onClose={close} z={120} className="max-w-sm text-center">
          <div className="relative mx-auto mt-2 mb-4 w-24 h-24 flex items-center justify-center">
            <span className="rank-halo absolute inset-0 rounded-full bg-amber-400/25 blur-xl" aria-hidden="true" />
            {[[-44, -30], [42, -36], [-38, 30], [40, 26], [0, -50], [-50, 0], [50, 4]].map(([x, y], i) => (
              <span key={i} className="rank-spark absolute w-1.5 h-1.5 rounded-full bg-amber-300" aria-hidden="true"
                    style={{ ['--x' as string]: `${x}px`, ['--y' as string]: `${y}px`, animationDelay: `${0.5 + i * 0.18}s` }} />
            ))}
            <span className="rank-rise relative w-20 h-20 rounded-3xl flex items-center justify-center bg-gradient-to-br from-amber-300 to-amber-600 shadow-[0_8px_30px_rgba(245,158,11,.45)]">
              <Trophy className="w-10 h-10 text-white" strokeWidth={2.2} />
            </span>
          </div>
          <h3 className="text-lg font-bold text-text-primary">{tr('Gana {n} días de Premium gratis', { n: PRIZE_DAYS })}</h3>
          <p className="mt-2 text-sm text-text-secondary leading-relaxed">
            {tr('Registra tus gastos o ingresos cada día. Los {p} que más días registren en el mes ganan una semana de Premium.', { p: PRIZE_PLACES })}
          </p>
          <p className="mt-2 text-[11px] text-text-muted leading-snug">
            {tr('Cuenta un día por cada día en que registras algo, no la cantidad de registros. Tú decides si apareces en el ranking.')}
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <button type="button" onClick={() => { close(); router.push('/ranking'); }}
                    className="w-full py-3 font-bold rounded-xl bg-accent t-on-accent t-cta active:scale-[0.98] transition-transform">
              {tr('Ver el ranking')}
            </button>
            <button type="button" onClick={close} className="w-full py-2 text-sm text-text-muted">{tr('Ahora no')}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
