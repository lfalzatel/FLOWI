'use client';
import { tr, currentLocale } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import { Share2, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { updateUserProfile } from '@/lib/firestore';
import { speakText } from '@/lib/voiceParser';
import { currentMonth } from '@/lib/ranking';
import { shiftMonth } from '@/lib/rankingCore';

// Premio del ranking del mes: cuando el servidor le da a alguien su semana de Premium (functions/ranking.js
// deja users/{uid}.rankAward con seen: false), al abrir la app sale una tarjeta de oro, plata o bronce que
// nace de la nada, crece, rebota y la medalla salta; con confeti, fanfarria y voz.
// Configuración › Sonidos y animaciones tiene un probador (previewRankAward) que la muestra como "Vista de prueba".

interface RankAward { month: string; place: number; days: number; until?: { toDate?: () => Date } | Date; seen?: boolean }
type Shown = RankAward & { preview?: boolean };

const PREVIEW_EVENT = 'flowi-rank-award-preview';

/** Muestra la animación del premio como prueba (no cambia nada en la cuenta). */
export function previewRankAward(place: 1 | 2 | 3) {
  const days = place === 1 ? 19 : place === 2 ? 17 : 12;
  window.dispatchEvent(new CustomEvent(PREVIEW_EVENT, { detail: { place, days, month: shiftMonth(currentMonth(), -1), preview: true } }));
}

const LOOK: Record<number, { name: string; card: string; ring: string; ink: string; sub: string; stat: string; glow: string; confetti: string[] }> = {
  1: { name: 'ORO', card: 'linear-gradient(180deg, #FCE38A 0%, #F5C842 45%, #D99A1E 100%)', ring: '#FFF1B8', ink: '#4A2C00', sub: '#6B4A0E',
       stat: 'rgba(120, 80, 0, 0.28)', glow: 'rgba(250, 204, 21, 0.55)', confetti: ['#FDE68A', '#FBBF24', '#F59E0B', '#FFFFFF'] },
  2: { name: 'PLATA', card: 'linear-gradient(180deg, #F3F5F8 0%, #D5DAE2 50%, #8E98A8 100%)', ring: '#FFFFFF', ink: '#111827', sub: '#374151',
       stat: 'rgba(55, 65, 81, 0.30)', glow: 'rgba(226, 232, 240, 0.55)', confetti: ['#FFFFFF', '#E5E7EB', '#9CA3AF', '#CBD5E1'] },
  3: { name: 'BRONCE', card: 'linear-gradient(180deg, #F6B98A 0%, #E07B3C 50%, #8E4317 100%)', ring: '#FFD9BC', ink: '#3A1500', sub: '#5A2A0C',
       stat: 'rgba(90, 40, 10, 0.32)', glow: 'rgba(234, 140, 70, 0.5)', confetti: ['#FED7AA', '#FB923C', '#C2410C', '#FFFFFF'] },
};

function fanfare() {
  try {
    if (localStorage.getItem('sound_enabled') === 'false') return;
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    // Arpegio que sube (como cuando sale una estrella) y un acorde final
    [[523.25, 0], [659.25, 0.12], [783.99, 0.24], [1046.5, 0.36], [1318.5, 0.6], [1568, 0.6], [2093, 0.6]].forEach(([f, d]) => {
      const t = ctx.currentTime + d;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = d >= 0.6 ? 'triangle' : 'square';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(d >= 0.6 ? 0.12 : 0.06, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (d >= 0.6 ? 1.4 : 0.16));
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 1.5);
    });
    setTimeout(() => ctx.close().catch(() => {}), 2500);
  } catch { /* sin audio */ }
}

function burst(colors: string[]) {
  try {
    if (localStorage.getItem('anim_confetti_enabled') === 'false') return;
    const z = 100001;
    confetti({ particleCount: 140, spread: 100, startVelocity: 48, origin: { y: 0.35 }, colors, zIndex: z, shapes: ['square', 'circle'] });
    setTimeout(() => confetti({ particleCount: 70, angle: 60, spread: 70, origin: { x: 0, y: 0.65 }, colors, zIndex: z }), 350);
    setTimeout(() => confetti({ particleCount: 70, angle: 120, spread: 70, origin: { x: 1, y: 0.65 }, colors, zIndex: z }), 500);
    setTimeout(() => confetti({ particleCount: 90, spread: 160, startVelocity: 30, gravity: 0.6, origin: { y: 0 }, colors, zIndex: z }), 1100);
  } catch { /* sin confeti */ }
}

export function RankAwardCelebration() {
  const { user, profile } = useAuth();
  const award = (profile as any)?.rankAward as RankAward | undefined;
  const [shown, setShown] = useState<Shown | null>(null);
  const done = useRef<string | null>(null); // mes ya celebrado (para no repetir mientras llega el "visto")

  const play = (a: Shown) => {
    setShown(a);
    const look = LOOK[a.place] || LOOK[3];
    fanfare();
    setTimeout(() => { burst(look.confetti); try { navigator.vibrate?.([40, 80, 40, 80, 60]); } catch { /* sin vibración */ } }, 450);
    const month = new Date(`${a.month}-15T12:00:00`).toLocaleDateString(currentLocale(), { month: 'long' });
    setTimeout(() => speakText(tr('¡Felicitaciones! Ocupaste el puesto {a} en {b}. Ganaste una semana de Premium.', { a: medalWord(a.place), b: month })), 900);
  };

  // Premio real
  useEffect(() => {
    if (!user || !award || award.seen || done.current === award.month) return;
    done.current = award.month;
    play(award);
    updateUserProfile(user.uid, { rankAward: { ...award, seen: true } }).catch(() => {});
  }, [user, award]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vista de prueba (Configuración)
  useEffect(() => {
    const h = (e: Event) => play((e as CustomEvent).detail as Shown);
    window.addEventListener(PREVIEW_EVENT, h);
    return () => window.removeEventListener(PREVIEW_EVENT, h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!shown || typeof document === 'undefined') return null;
  const look = LOOK[shown.place] || LOOK[3];
  const medalName = medalWord(shown.place).toUpperCase();
  const monthName = new Date(`${shown.month}-15T12:00:00`).toLocaleDateString(currentLocale(), { month: 'long', year: 'numeric' }).replace(/ de /i, ' ');
  const name = (profile as any)?.displayName || user?.displayName || '';
  const close = () => { try { window.speechSynthesis?.cancel(); } catch { /* nada */ } setShown(null); };

  const share = async () => {
    const text = tr('¡Quedé en el puesto {a} ({b}) del ranking de FLOWI en {c}! Registré mis finanzas {d} días. 💪', {
      a: shown.place, b: medalWord(shown.place), c: monthName, d: shown.days });
    const url = 'https://flowi-9af82.web.app';
    try {
      if (navigator.share) { await navigator.share({ title: 'FLOWI', text, url }); return; }
    } catch { return; /* la persona canceló */ }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank', 'noopener');
  };

  return createPortal(
    <div className="fixed inset-0 z-[100000] flex items-center justify-center p-6 bg-black/75 backdrop-blur-sm rank-fade"
         role="dialog" aria-modal="true" aria-label={tr('Premio del ranking')}>
      <style>{`
        @keyframes rankFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes rankPop {
          0%   { transform: scale(0) rotate(-10deg); opacity: 0 }
          45%  { transform: scale(1.14) rotate(3deg); opacity: 1 }
          62%  { transform: scale(0.92) rotate(-1deg) }
          78%  { transform: scale(1.05) rotate(0) }
          90%  { transform: scale(0.98) }
          100% { transform: scale(1) }
        }
        @keyframes rankJump {
          0%, 100% { transform: translateY(0) scale(1) }
          30% { transform: translateY(-34px) scale(1.08) }
          50% { transform: translateY(0) scale(0.96, 1.04) }
          65% { transform: translateY(-12px) scale(1.02) }
          80% { transform: translateY(0) scale(1.03, 0.97) }
        }
        @keyframes rankSpin { from { transform: rotateY(0) } to { transform: rotateY(360deg) } }
        @keyframes rankUp { from { opacity: 0; transform: translateY(14px) } to { opacity: 1; transform: translateY(0) } }
        .rank-fade { animation: rankFade .25s ease-out both }
        .rank-pop { animation: rankPop .9s cubic-bezier(.2,.9,.3,1.2) both }
        .rank-jump { animation: rankJump 1s ease-out .75s both }
        .rank-spin { animation: rankSpin .9s ease-in-out .75s both }
        .rank-up { animation: rankUp .45s ease-out both }
        @media (prefers-reduced-motion: reduce) { .rank-pop, .rank-jump, .rank-spin, .rank-up { animation: none } }
      `}</style>

      <div className="relative w-full max-w-sm rank-pop">
        <button type="button" onClick={close} aria-label={tr('Cerrar')}
                className="absolute -top-4 -right-4 z-10 w-12 h-12 rounded-full bg-yellow-300 text-black flex items-center justify-center shadow-lg active:scale-90">
          <X className="w-6 h-6" />
        </button>

        <div className="relative overflow-hidden rounded-[2rem] px-6 pt-7 pb-6 text-center"
             style={{ background: look.card, border: `4px solid ${look.ring}`, boxShadow: `0 0 60px 6px ${look.glow}, 0 25px 60px rgba(0,0,0,.5)`, color: look.ink }}>

          {shown.preview && (
            <span className="inline-block mb-2 px-3 py-0.5 rounded-full text-[11px] font-bold tracking-widest uppercase" style={{ background: look.stat, color: '#fff' }}>
              {tr('Vista de prueba')}
            </span>
          )}

          {/* Medalla con cinta: salta y gira */}
          <div className="flex justify-center rank-jump" style={{ perspective: 600 }}>
            <div className="flex flex-col items-center">
              <div className="relative" style={{ width: 92, height: 54, marginBottom: -10 }} aria-hidden="true">
                <span className="absolute left-0 top-0 h-full w-1/2" style={{ background: '#3B5BDB', borderLeft: '4px solid #E03131', transform: 'skewX(20deg)', transformOrigin: 'bottom' }} />
                <span className="absolute right-0 top-0 h-full w-1/2" style={{ background: '#3B5BDB', borderRight: '4px solid #E03131', transform: 'skewX(-20deg)', transformOrigin: 'bottom' }} />
              </div>
              <div className="rank-spin relative w-28 h-28 rounded-full flex items-center justify-center text-6xl font-black"
                   style={{ background: look.card, border: `5px solid ${look.ring}`, boxShadow: `inset 0 0 0 6px rgba(255,255,255,.35), 0 10px 25px rgba(0,0,0,.3)` }}>
                <span className="absolute inset-3 rounded-full" style={{ border: `2px solid ${look.ring}`, opacity: 0.7 }} aria-hidden="true" />
                <span className="relative">{shown.place}</span>
              </div>
            </div>
          </div>

          <div className="rank-up" style={{ animationDelay: '.9s' }}>
            <p className="mt-4 text-xs font-bold tracking-[0.3em] uppercase" style={{ color: look.sub }}>{tr('Ocupaste el puesto')}</p>
            <p className="text-5xl font-black leading-none mt-1 font-syne">{medalName}</p>
            <p className="mt-2 text-sm font-bold tracking-[0.2em] uppercase" style={{ color: look.sub }}>{tr('en {a}', { a: monthName })}</p>
            {name && <p className="mt-4 text-lg font-extrabold uppercase leading-tight">{name}</p>}
          </div>

          <div className="rank-up mt-4 grid grid-cols-2 rounded-2xl py-3 text-white" style={{ background: look.stat, animationDelay: '1.1s' }}>
            <div>
              <p className="text-3xl font-black leading-none">{shown.days}</p>
              <p className="text-[10px] font-bold tracking-widest uppercase mt-1">{tr('Días registrando')}</p>
            </div>
            <div className="border-l border-white/30">
              <p className="text-3xl font-black leading-none">+7</p>
              <p className="text-[10px] font-bold tracking-widest uppercase mt-1">{tr('Días de Premium')}</p>
            </div>
          </div>

          <p className="rank-up mt-4 text-[11px] font-bold tracking-[0.3em] uppercase" style={{ color: look.sub, animationDelay: '1.2s' }}>{tr('FLOWI · Ranking del mes')}</p>

          <div className="rank-up mt-4 grid grid-cols-2 gap-3" style={{ animationDelay: '1.3s' }}>
            <button type="button" onClick={share}
                    className="flex items-center justify-center gap-2 py-3 rounded-full bg-white/90 text-gray-900 text-sm font-extrabold tracking-wider uppercase active:scale-95">
              <Share2 className="w-4 h-4" />{tr('Compartir')}
            </button>
            <button type="button" onClick={close}
                    className="py-3 rounded-full bg-gray-950 text-white text-sm font-extrabold tracking-wider uppercase active:scale-95">
              {tr('¡Gracias!')}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function medalWord(place: number) { return place === 1 ? tr('Oro') : place === 2 ? tr('Plata') : tr('Bronce'); }
