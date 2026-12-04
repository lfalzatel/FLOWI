'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { CategoryIcon } from '@/components/CategoryIcon';
import { MERCHANTS, findCatalogEntry } from '@/lib/categories';
import { useT } from '@/lib/i18n';
import { chipClass, labelClass, VISIBLE_MERCHANTS } from './styles';

// "¿Dónde?" del gasto: lugares sugeridos para la categoría, "+N más" y "Otro" para escribir uno
// (se usa con key={category}: al cambiar de categoría vuelve a mostrar solo los primeros)
export function MerchantChips({ suggestions, merchant, onChange }: {
  suggestions: string[];
  merchant: string;
  onChange: (m: string) => void;
}) {
  const { t } = useT();
  const [showAll, setShowAll] = useState(false);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const commitDraft = () => {
    const value = draft.trim();
    if (value) onChange(value);
    setDraft('');
    setTyping(false);
  };
  const visibleMerchants = showAll ? suggestions : suggestions.slice(0, VISIBLE_MERCHANTS);

  return (
    <div>
      <span className={`${labelClass} mb-2 block`}>{t('¿Dónde?')} <span className="opacity-70">{t('(opcional)')}</span></span>
      <div className="flex flex-wrap gap-1.5">
        {visibleMerchants.map(label => {
          const meta = findCatalogEntry(label);
          return (
            <button key={label} type="button" onClick={() => onChange(merchant === label ? '' : label)} className={`${chipClass(merchant === label)} normal-case`}>
              {meta && <CategoryIcon icon={meta.icon} label={label} className="w-4 h-4 text-sm flex items-center justify-center" />}
              {label}
            </button>
          );
        })}
        {suggestions.length > VISIBLE_MERCHANTS && (
          <button type="button" onClick={() => setShowAll(!showAll)} className={`${chipClass(false)} normal-case`}>
            {showAll ? t('Menos') : t('+{n} más', { n: suggestions.length - VISIBLE_MERCHANTS })}
          </button>
        )}
        {typing ? (
          <>
          <input autoComplete="off"
            autoFocus
            list={draft.trim().length >= 2 ? 'flowi-all-merchants' : undefined}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitDraft(); } }}
            placeholder={t('Nombre del lugar')}
            className={`px-3 py-1.5 text-xs bg-glass border border-accent text-text-primary focus:outline-none w-36 rounded-full t-sq`}
          />
          {/* Al escribir se sugieren comercios de todos los países */}
          {draft.trim().length >= 2 && (
            <datalist id="flowi-all-merchants">
              {MERCHANTS.map(m => <option key={m.label} value={m.label} />)}
            </datalist>
          )}
          </>
        ) : (
          <button type="button" onClick={() => setTyping(true)} className={`${chipClass(false)} normal-case border-dashed`}>
            <Plus className="w-3.5 h-3.5" /> {t('Otro')}
          </button>
        )}
      </div>
    </div>
  );
}
