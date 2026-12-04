'use client';
import type { RefObject } from 'react';
import { LayoutGrid } from 'lucide-react';
import type { CategoryOption } from '@/hooks/useCategories';
import { CategoryIcon } from '@/components/CategoryIcon';
import { softHyphenate } from '@/lib/categories';
import { useT, tr } from '@/lib/i18n';
import { labelClass } from './styles';

// Categoría del gasto/ingreso: botones Negocio y Gasto fijo, las más usadas y "Ver todas"
export function CategoryGrid({ boxRef, step, type, category, categories, isBusiness, onToggleBusiness, isFixed, onToggleFixed, onPick, onMore }: {
  boxRef: RefObject<HTMLDivElement>;
  step: string | null;
  type: 'gasto' | 'ingreso';
  category: string;
  categories: CategoryOption[];
  isBusiness: boolean;
  onToggleBusiness: () => void;
  isFixed: boolean;
  onToggleFixed: () => void;
  onPick: (label: string) => void;
  onMore: () => void;
}) {
  const { t } = useT();
  return (
    <div ref={boxRef} className={`scroll-mt-2 ${step === 'category' ? 'outline outline-1 outline-accent/60 outline-offset-4' : ''}`}>
                <div className="flex items-center justify-between mb-2 gap-2">
                  <span className={labelClass}>{t('Categoría')}{(step === 'category' || step === 'description') && <span className="ml-1 text-accent normal-case">· {t('elige una')}</span>}</span>

                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  <button
                    type="button"
                    onClick={onToggleBusiness}
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 transition-all active:scale-95 cursor-pointer ${
                      isBusiness
                        ? 'bg-orange-500/20 border border-orange-500/40 text-orange-400 t-mono'
                        : 'bg-glass border border-glass-border text-text-muted t-mono t-muted'
                    }`}
                    title={tr('Separar este movimiento como de tu negocio (Mi negocio en Servicios)')}
                  >
                    <span>🏪 {t('Negocio')}:</span>
                    <span className={isBusiness ? 'font-black underline' : ''}>{isBusiness ? t('Sí') : t('No')}</span>
                  </button>

                  {type === 'gasto' && (
                    <button
                      type="button"
                      onClick={onToggleFixed}
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 transition-all active:scale-95 cursor-pointer ${
                        isFixed
                          ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 t-mono'
                          : 'bg-glass border border-glass-border text-text-muted t-mono t-muted'
                      }`}
                      title={tr('Cambiar entre Gasto Fijo o Variable')}
                      data-tour="exp-fixed"
                    >
                      <span>📌 {t('Gasto Fijo')}:</span>
                      <span className={isFixed ? 'font-black underline' : ''}>{isFixed ? t('Sí') : t('No')}</span>
                    </button>
                  )}
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5" data-tour="exp-category">
                  {categories.map(cat => {
                    const active = cat.label === category;
                    return (
                      <button
                        key={cat.label}
                        type="button"
                        onClick={() => onPick(cat.label)}
                        aria-pressed={active}
                        className={`flex flex-col items-center gap-1 px-1 py-2 border transition-all active:scale-95 rounded-2xl t-sq ${
                          active ? 'border-accent bg-accent/10' : 'border-glass-border hover:bg-glass'
                        }`}
                      >
                        <span className={`w-9 h-9 flex items-center justify-center text-lg rounded-xl t-sq`} style={{ backgroundColor: `${cat.color}22` }}>
                          <CategoryIcon icon={cat.icon} label={cat.label} className="w-5 h-5 flex items-center justify-center" />
                        </span>
                        <span className={`text-[10.5px] leading-tight text-center line-clamp-2 w-full break-words normal-case ${active ? 'text-accent font-semibold' : 'text-text-primary'}`}>
                          {softHyphenate(tr(cat.label))}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={onMore}
                    className={`flex flex-col items-center justify-center gap-1 px-1 py-2 border border-dashed border-glass-border hover:bg-glass transition-all active:scale-95 rounded-2xl t-sq`}
                  >
                    <span className="w-9 h-9 flex items-center justify-center text-accent">
                      <LayoutGrid className="w-5 h-5" />
                    </span>
                    <span className="text-[10.5px] leading-tight text-accent font-semibold normal-case">{t('Ver todas')}</span>
                  </button>
                </div>
              </div>
  );
}
