'use client';
import { tr, currentLocale } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/components/ThemeProvider';
import { updateUserProfile } from '@/lib/firestore';

// Premio del ranking del mes: cuando el servidor le da a alguien su semana de Premium (functions/ranking.js
// deja users/{uid}.rankAward con seen: false), al abrir la app sale un trofeo que sube con confeti.

interface RankAward { month: string; place: number; days: number; until?: { toDate?: () => Date }; seen?: boolean }

const MEDAL = ['🥇', '🥈', '🥉'];

function fanfare() {
  try {
    if (localStorage.getItem('sound_enabled') === 'false') return;
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    // Arpegio que sube y un acorde final
    [[523.25, 0], [659.25, 0.14], [783.99, 0.28], [1046.5, 0.5], [1318.5, 0.5], [1568, 0.5]].forEach(([f, d]) => {
      const t = ctx.currentTime + d;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = d >= 0.5 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.13, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (d >= 0.5 ? 1.4 : 0.3));
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 1.5);
    });
    setTimeout(() => ctx.close().catch(() => {}), 2500);
  } catch { /* sin audio */ }
}

function goldRain() {
  try {
    if (localStorage.getItem('anim_confetti_enabled') === 'false') return;
    const colors = ['#FBBF24', '#F59E0B', '#FDE68A', '#FFFFFF', '#22D3EE'];
    confetti({ particleCount: 120, spread: 90, startVelocity: 42, origin: { y: 0.4 }, colors, zIndex: 100001, shapes: ['star', 'circle'] });
    setTimeout(() => confetti({ particleCount: 60, angle: 60, spread: 70, origin: { x: 0, y: 0.6 }, colors, zIndex: 100001 }), 300);
    setTimeout(() => confetti({ particleCount: 60, angle: 120, spread: 70, origin: { x: 1, y: 0.6 }, colors, zIndex: 100001 }), 450);
  } catch { /* sin confeti */ }
}

export function RankAwardCelebration() {
  const { user, profile } = useAuth();
  const { theme } = useTheme();
  const isTech = theme === 'cyberpunk' || theme === 'kiloCode';
  const award = (profile as any)?.rankAward as RankAward | undefined;
  const [shown, setShown] = useState<RankAward | null>(null);
  const [up, setUp] = useState(false);
  const done = useRef<string | null>(null); // mes ya celebrado (para no repetir mientras llega el "visto")

  useEffect(() => {
    if (!user || !award || award.seen || done.current === award.month) return;
    done.current = award.month;
    setShown(award);
    setUp(false);
    fanfare();
    setTimeout(() => { setUp(true); goldRain(); try { navigator.vibrate?.([40, 80, 40, 80, 60]); } catch { /* sin vibración */ } }, 400);
    // Se marca como visto para que no vuelva a salir
    updateUserProfile(user.uid, { rankAward: { ...award, seen: true } }).catch(() => {});
  }, [user, award]);

  if (!shown || typeof document === 'undefined') return null;
  const until = shown.until?.toDate?.();
  const monthName = new Date(`${shown.month}-15T12:00:00`).toLocaleDateString(currentLocale(), { month: 'long' });
  const close = () => setShown(null);

  return createPortal(
    <div className={`fixed inset-0 z-[100000] flex items-center justify-center bg-black/70 backdrop-blur-sm animate-fade-in-up p-6 ${isTech ? 'font-mono' : ''}`}
         onClick={close} role="dialog" aria-label={tr('Premio del ranking')}>
      <div className="flex flex-col items-center gap-4 text-center max-w-xs">
        <div className={`relative transition-all duration-700 ease-out ${up ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-16 scale-50 opacity-0'}`}>
          <div className="absolute inset-0 rounded-full bg-amber-400/40 blur-3xl scale-150" aria-hidden="true" />
          <span className="relative block text-[96px] leading-none drop-shadow-[0_0_30px_rgba(251,191,36,0.8)]">🏆</span>
          <span className="absolute -bottom-2 -right-3 text-4xl">{MEDAL[shown.place - 1] || '🏅'}</span>
        </div>
        <div className={`transition-all duration-500 delay-300 ${up ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'}`}>
          <p className={`text-2xl font-bold ${isTech ? 'text-accent uppercase tracking-wider' : 'text-white font-syne'}`}>
            {tr('¡Quedaste #{a} en {b}!', { a: shown.place, b: monthName })}
          </p>
          <p className="text-sm text-white/85 mt-2 leading-relaxed">
            {tr('Registraste {a} días este mes. Por tu uso constante ganaste una semana de Premium.', { a: shown.days })}
          </p>
          {until && <p className="text-xs text-amber-300 mt-2">{tr('Premium hasta el {a}', { a: until.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long' }) })}</p>}
          <button type="button" onClick={close}
                  className={`mt-5 px-6 py-2.5 font-bold bg-amber-400 text-black shadow-lg shadow-amber-400/30 active:scale-95 ${isTech ? 'rounded-none uppercase' : 'rounded-full'}`}>
            {tr('¡Genial!')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
