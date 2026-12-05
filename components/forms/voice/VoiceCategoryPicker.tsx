'use client';
import { useState } from 'react';
import { Layers, Search, X } from 'lucide-react';
import { Sheet } from '@/components/ui';
import { CategoryIcon } from '@/components/CategoryIcon';
import type { useCategories } from '@/hooks/useCategories';
import { tr } from '@/lib/i18n';

// Ventana para escoger la categoría de un movimiento leído, con buscador
export function VoiceCategoryPicker({ current, allCategories, onPick, onClose, onFocusField }: {
  current: string;
  allCategories: ReturnType<typeof useCategories>['allCategories'];
  onPick: (label: string) => void;
  onClose: () => void;
  onFocusField: () => void;
}) {
  const [categorySearch, setCategorySearch] = useState('');
  return (
    <Sheet variant="dialog" backdrop="theme" onClose={onClose} z={200}
           className="max-w-md h-[80vh] max-h-[85vh] flex flex-col shadow-2xl overflow-hidden text-text-primary t-edge t-deep t-acc">
        {/* Header Modal */}
        <div className={`flex items-center justify-between pb-3 mb-3 border-b border-glass-border t-line-30`}>
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-accent" />
            <h3 className={`font-bold text-base font-syne text-text-primary t-up t-wide`}>{tr('Seleccionar Categoría')}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 transition-colors rounded-xl text-text-muted hover:text-text-primary t-tint t-sq t-line-40 t-acc`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Buscador de Categorías */}
        <div className="relative mb-4">
          <Search className={`w-4 h-4 absolute left-3 top-3 text-text-muted t-muted`} />
          <input autoComplete="off"
            type="text"
            placeholder={tr('Buscar categoría...')}
            value={categorySearch}
            onChange={(e) => setCategorySearch(e.target.value)}
            onFocus={onFocusField}
            className={`w-full pl-9 pr-3 py-2.5 text-xs focus:outline-none focus:border-accent rounded-xl bg-glass border border-glass-border text-text-primary placeholder:text-text-muted t-edge t-sq t-acc t-mono`}
          />
        </div>

        {/* Grid de 2 Columnas de Categorías (content-start evita que se estiren al buscar) */}
        <div className="flex-1 overflow-y-auto grid grid-cols-2 content-start auto-rows-max gap-2.5 pr-1 scrollbar-hide">
          {allCategories
            .filter(c => c.label.toLowerCase().includes(categorySearch.toLowerCase()))
            .map((cat) => {
              const isSelected = current === cat.label;

              return (
                <button
                  key={cat.label}
                  type="button"
                  onClick={() => onPick(cat.label)}
                  className={`flex items-center gap-2.5 p-3 text-left text-xs transition-all rounded-xl font-semibold t-sq t-mono ${
                    isSelected
                      ? 'bg-accent/25 border-2 border-accent text-accent font-bold shadow-lg t-edge t-cta t-acc'
                      : 'bg-glass border border-glass-border hover:border-accent/50 text-text-primary t-line-30'
                  }`}
                >
                  <div className={`w-8 h-8 flex items-center justify-center shrink-0 rounded-lg bg-accent/15 t-tint t-sq t-line-30`}>
                    <CategoryIcon icon={cat.icon || cat.label} label={cat.label} className="w-4 h-4 text-accent" />
                  </div>
                  <span className="truncate font-semibold">{cat.label}</span>
                </button>
              );
            })}
        </div>
    </Sheet>
  );
}
