'use client';
import { Home } from 'lucide-react';
import type { Household } from '@/lib/households';
import type { SharedInfo } from '@/lib/shared';
import { useT } from '@/lib/i18n';

// "🏠 Del hogar": el gasto se reparte solo entre los miembros del hogar (lib/households.ts)
export function HouseholdSection({ household, on, setOn, info, mine, fmt }: {
  household: Household;
  on: boolean;
  setOn: (v: boolean) => void;
  info: SharedInfo | null; // reparto calculado (null si aún no hay monto)
  mine: number;            // tu parte
  fmt: (n: number) => string;
}) {
  const { t } = useT();
  return (
    <div data-tour="exp-household" className={`mt-2 p-2.5 border transition-colors rounded-xl t-sq ${on ? 'border-accent/50 bg-accent/10' : 'border-glass-border'}`}>
      <label className="flex items-center gap-2 cursor-pointer">
        <Home className={`w-4 h-4 shrink-0 ${on ? 'text-accent' : 'text-text-muted'}`} />
        <span className="flex-1 text-xs font-semibold text-text-primary normal-case">
          {t('Del hogar')} <span className="font-normal text-text-muted">· {household.name}</span>
        </span>
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
      </label>
      {on && (
        <p className="mt-1.5 text-[11px] text-text-secondary normal-case">
          {info
            ? <>
                {t('Tu parte')}: <b className="text-text-primary">{fmt(mine)}</b>
                {info.people.map(p => <span key={p.friendUid || p.name}> · {p.name.split(' ')[0]}: <b className="text-text-primary">{fmt(p.amount)}</b></span>)}
                <span className="block mt-0.5 text-text-muted">{t('Les llega solo a los demás del hogar, sin tener que aceptarlo.')}</span>
              </>
            : t('Escribe el monto y se reparte entre el hogar.')}
        </p>
      )}
    </div>
  );
}
