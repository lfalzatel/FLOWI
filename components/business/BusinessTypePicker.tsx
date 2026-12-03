'use client';
import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { Check, ChevronDown, Store } from 'lucide-react';
import type { Business } from '@/lib/businesses';
import { BUSINESS_CATEGORY_DEFS, BUSINESS_TYPES } from '@/lib/categories';

// "¿Qué vende tu negocio?": cada tipo elegido agrega sus categorías de ventas y costos (grupo Negocio)
// a los formularios de esta persona. Se puede elegir más de uno y cambiarlo cuando quiera.
export function BusinessTypePicker({ card, biz, save }: { /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTech?: boolean; card: string; biz: Business; save: (p: Partial<Business>) => Promise<void> }) {
  const chosen = biz.types;
  const [open, setOpen] = useState(false); // contraído: la persona lo despliega si quiere
  const [saving, setSaving] = useState<string | null>(null);

  const toggle = async (id: string) => {
    if (saving) return;
    const next = chosen.includes(id) ? chosen.filter(x => x !== id) : [...chosen, id];
    setSaving(id);
    try { await save({ types: next }); }
    catch (e) { console.error('Tipo de negocio:', e); }
    finally { setSaving(null); }
  };
  const catsOf = (id: string) => BUSINESS_CATEGORY_DEFS.filter(c => c.biz === id);
  const chip = 'rounded-full t-sq';

  return (
    <section className={`${card} p-4 space-y-3`} data-tour="biz-type">
      <button type="button" onClick={() => setOpen(o => !o)} className="w-full flex items-center gap-2 text-left">
        <Store className="w-5 h-5 text-accent shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-text-primary">{tr('¿Qué vende tu negocio?')}</p>
          <p className="text-[11px] text-text-muted truncate">
            {chosen.length
              ? BUSINESS_TYPES.filter(b => chosen.includes(b.id)).map(b => `${b.icon} ${tr(b.label)}`).join(' · ')
              : tr('Elige uno o varios y te aparecen sus categorías de ventas y costos')}
          </p>
        </div>
        <ChevronDown className={`w-4 h-4 text-text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          <div className="flex flex-wrap gap-2">
            {BUSINESS_TYPES.map(b => {
              const on = chosen.includes(b.id);
              return (
                <button key={b.id} type="button" onClick={() => toggle(b.id)} disabled={saving === b.id}
                        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs border transition-all active:scale-[0.97] ${chip} ${on ? 'border-accent bg-accent/15 text-accent font-semibold' : 'border-glass-border text-text-secondary hover:border-accent/50'}`}>
                  <span>{b.icon}</span> {tr(b.label)} {on && <Check className="w-3.5 h-3.5" />}
                </button>
              );
            })}
          </div>
          {chosen.length > 0 && (
            <div className="space-y-1 pt-1">
              {chosen.map(id => {
                const b = BUSINESS_TYPES.find(x => x.id === id);
                if (!b) return null;
                const cats = catsOf(id);
                return (
                  <p key={id} className="text-[11px] text-text-muted leading-snug">
                    <b className="text-text-secondary">{b.icon} {tr(b.label)}:</b>{' '}
                    {tr('ventas')} {cats.filter(c => c.type === 'ingreso').map(c => tr(c.label)).join(', ')} ·{' '}
                    {tr('costos')} {cats.filter(c => c.type === 'gasto').map(c => tr(c.label)).join(', ')}
                  </p>
                );
              })}
              <p className="text-[11px] text-accent">{tr('Ya están en el formulario, en el grupo Negocio.')}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
