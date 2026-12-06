'use client';
import { tr } from '@/lib/i18n';
import confetti from 'canvas-confetti';
import { triggerPowerAnimation, triggerConfettiWithSynth } from '@/components/dashboard/PowerAnimation';
import { triggerDualBurst } from '@/components/dashboard/DualTrajectoryBurst';
import { triggerPremiumCelebration } from '@/components/plans/PremiumCelebration';
import { previewRankPromo } from '@/components/ranking/RankPromo';
import { triggerFriendCelebration } from '@/components/friends/FriendCelebration';
import { previewRankAward } from '@/components/ranking/RankAwardCelebration';
import { speakText } from '@/lib/voiceParser';

// Todos los probadores de animaciones y sonidos, en Configuración › Sonidos y animaciones.
// Los ve cualquier persona: ver los premios anima a usar la app. Ninguno cambia datos.
// (Antes estaban al final de Servicios y el de Premium era solo del administrador.)

type Tester = { emoji: string; label: string; sub?: string; run: () => void };

/** Confeti como el de la app (meta cumplida, mes cerrado), respetando si la persona lo apagó. */
function burst(particleCount: number, spread: number) {
  if (localStorage.getItem('anim_confetti_enabled') === 'false') return;
  confetti({ particleCount, spread, origin: { y: 0.7 }, zIndex: 100001 });
}

function Group({ title, items, cols = 4 }: { title: string; items: Tester[]; cols?: 3 | 4 }) {
  return (
    <div className="space-y-2">
      <p className={`text-[11px] font-bold uppercase tracking-widest text-text-muted t-mono`}>{title}</p>
      <div className={`grid gap-2 ${cols === 3 ? 'grid-cols-3' : 'grid-cols-4'}`}>
        {items.map(it => (
          <button key={it.label} type="button" onClick={it.run}
                  className={`flex flex-col items-center justify-center gap-0.5 px-1 py-2.5 text-center border border-accent/30 bg-accent/5 text-text-primary hover:bg-accent/15 active:scale-95 transition rounded-xl t-sq t-mono`}>
            <span className="text-lg leading-none">{it.emoji}</span>
            <span className="text-[10px] font-extrabold uppercase leading-tight">{it.label}</span>
            {it.sub && <span className="text-[9px] text-text-muted leading-tight">{it.sub}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AnimationTesters() {
  const nextYear = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return d; };

  return (
    <div className={`p-4 space-y-4 glass-card rounded-2xl t-flat`}>
      <div>
        <p className={`text-xs font-bold uppercase tracking-widest text-accent t-mono`}>✨ {tr('Probar animaciones')}</p>
        <p className="text-xs text-text-muted mt-1">{tr('Toca un botón para verla y escucharla. Es solo una prueba: no cambia nada.')}</p>
      </div>

      <Group title={tr('Al registrar')} items={[
        { emoji: '📈', label: tr('Ingreso'), run: () => triggerPowerAnimation(50000, 'ingreso') },
        { emoji: '📉', label: tr('Gasto'), run: () => triggerPowerAnimation(25000, 'gasto') },
        { emoji: '🗑️', label: tr('Eliminación'), run: () => triggerPowerAnimation(15000, 'eliminacion') },
        { emoji: '✨', label: tr('Partículas'), run: () => triggerDualBurst({ type: 'ingreso' }) },
      ]} />

      <Group title={tr('Celebraciones')} cols={3} items={[
        { emoji: '🤝', label: tr('Nueva amistad'), run: () => triggerFriendCelebration({ name: 'Ana' }) },
        { emoji: '👑', label: tr('Premium'), sub: tr('Bienvenida'), run: () => triggerPremiumCelebration(nextYear(), 'anual', true) },
        { emoji: '🎯', label: tr('Meta cumplida'), run: () => burst(140, 80) },
        { emoji: '📅', label: tr('Mes cerrado'), run: () => burst(90, 70) },
        { emoji: '🎉', label: tr('Confeti'), run: () => triggerConfettiWithSynth(3.0) },
        { emoji: '🗣️', label: tr('Voz'), run: () => speakText(tr('Transacción guardada con éxito en FLOWI'), 'es-CO', undefined, true) },
      ]} />

      <Group title={tr('Premio del ranking')} cols={3} items={[
        { emoji: '🥇', label: tr('Oro'), run: () => previewRankAward(1) },
        { emoji: '🥈', label: tr('Plata'), run: () => previewRankAward(2) },
        { emoji: '🥉', label: tr('Bronce'), run: () => previewRankAward(3) },
        { emoji: '🏆', label: tr('Invitación'), sub: tr('7 días gratis'), run: () => previewRankPromo() },
      ]} />
    </div>
  );
}
