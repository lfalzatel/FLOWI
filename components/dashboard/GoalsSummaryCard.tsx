'use client';
import { tr } from '@/lib/i18n';
import { AnimatedNumber } from '@/components/dashboard/AnimatedNumber';
import Link from 'next/link';
import { ChevronRight, Target } from 'lucide-react';
import { useGoals } from '@/hooks/useGoals';
import { formatCurrency } from '@/lib/format';
import { Goal } from '@/lib/firestore';
import { goalProgress, isGoalDone } from '@/lib/goals';

// Tarjeta compacta de Inicio: la meta de ahorro más prioritaria, o una invitación a crear la primera
// `demoGoals` reemplaza las metas reales durante el recorrido guiado
export function GoalsSummaryCard({ currency = 'COP', demoGoals }: { currency?: string; demoGoals?: Goal[] }) {
  const real = useGoals();
  const goals = demoGoals || real.goals;

  if (!demoGoals && (real.loading || real.error)) return null;

  const active = goals.filter(g => !isGoalDone(g));
  const top = active[0];
  const card = 'rounded-3xl t-sq glass-card t-flat';

  if (!top) {
    return (
      <Link href="/servicios/metas" className={`${card} flex items-center gap-3 p-4 hover:-translate-y-0.5 transition-transform`}>
        <div className="w-9 h-9 rounded-xl bg-accent/15 flex items-center justify-center shrink-0"><Target className="w-5 h-5 text-accent" /></div>
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-semibold t-hi t-mono t-up`}>
            {goals.length ? tr('¡Cumpliste tus metas! ¿Vamos por otra?') : tr('¿Para qué estás ahorrando?')}
          </p>
          <p className="text-xs text-text-muted">{tr('Crea una meta y te digo cuándo la lograrías.')}</p>
        </div>
        <ChevronRight className="w-4 h-4 text-text-muted shrink-0" />
      </Link>
    );
  }

  const pct = Math.round(goalProgress(top) * 100);
  return (
    <Link href="/servicios/metas" className={`${card} block p-4 hover:-translate-y-0.5 transition-transform`}>
      <div className="flex items-center justify-between mb-2">
        <span className={`text-xs font-medium t-sub t-wide t-mono t-up`}>
          {tr('Metas de ahorro')}{active.length > 1 ? tr(' · {n} activas', { n: active.length }) : ''}
        </span>
        <ChevronRight className="w-4 h-4 text-text-muted" />
      </div>
      <div className="flex items-center gap-3">
        <span className="text-2xl">{top.emoji}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <p className={`font-semibold truncate t-hi t-up t-mono`}>{top.name}</p>
            <span className="text-xs font-bold text-accent shrink-0">{pct}%</span>
          </div>
          <div className={`mt-1.5 h-2 overflow-hidden bg-glass rounded-full t-sq`}>
            <div className={`h-full bg-gradient-to-r from-accent-dim to-accent rounded-full t-sq`} style={{ width: `${pct}%` }} />
          </div>
          <p className="text-[11px] text-text-muted mt-1">{formatCurrency(top.savedAmount, currency)} {tr('de')} <AnimatedNumber value={top.targetAmount} format={(n: number) => formatCurrency(n, currency)} /></p>
        </div>
      </div>
    </Link>
  );
}
