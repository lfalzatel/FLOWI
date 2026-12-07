'use client';
import { currentLocale, tr } from '@/lib/i18n';
import { Transaction } from '@/lib/firestore';
import { Timestamp } from 'firebase/firestore';
import { useThemeKind } from '@/components/ui';
import { AnimatedNumber } from './AnimatedNumber';
import { CategoryIcon } from '@/components/CategoryIcon';
import { useCategories } from '@/hooks/useCategories';
import { findCatalogEntry } from '@/lib/categories';
import { groupByCategory } from '@/lib/receiptItems';
import { pendingFromMe, pendingToMe } from '@/lib/shared';
import { formatCurrency } from '@/lib/format';
import { formatForeign } from '@/lib/fx';
import { useAuth } from '@/hooks/useAuth';

interface Props { 
  transactions: Transaction[]; 
  limit?: number; 
  onEdit?: (transaction: Transaction) => void;
  animationKey?: string;
  columns?: boolean; // en PC, dos columnas para aprovechar el ancho
}



function fmtDate(date: Timestamp | Date) {
  const d = date instanceof Timestamp ? date.toDate() : date;
  const dateStr = d.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' });
  const timeStr = d.toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit', hour12: true });
  return `${dateStr} • ${timeStr}`;
}

export function TransactionList({ transactions, limit, onEdit, animationKey, columns = false }: Props) {
  const { allCategories } = useCategories();
  const { profile } = useAuth();
  const money = (n: number) => formatCurrency(n, profile?.currency);
  const { isTech: isCyberpunk } = useThemeKind(); // la fila de Cyber/Kilo es otro diseño («>_ NOMBRE», borde de color)
  const items = limit ? transactions.slice(0, limit) : transactions;

  const getCategoryIcon = (category: string) => {
    return allCategories.find(c => c.label.toLowerCase() === category.toLowerCase()) 
      || findCatalogEntry(category)
      || { label: tr('Otro'), icon: '💡', color: '#6B7280' };
  };

  if (items.length === 0) {
    return (
      <div key={animationKey} className={`glass-card p-8 text-center rounded-2xl t-sq`}>
        <p className="text-3xl mb-2">💸</p>
        <p className={`text-sm text-text-muted t-mono t-muted t-up t-widest`}>{tr('Sin transacciones aún')}</p>
      </div>
    );
  }

  return (
    <div key={animationKey} className={columns ? 'grid grid-cols-1 lg:grid-cols-2 gap-2' : 'space-y-2'}>
      {items.map((t, idx) => {
        const i = Math.min(idx, 12); // en listas largas, que las últimas no tarden en aparecer
        const cat = getCategoryIcon(t.category);
        const details = (t.photoId ? '📎 ' : '') + [tr(t.category), t.merchant, t.paymentMethod].filter(Boolean).join(' · ');
        const displayName = t.description || tr(t.category);
        // Compras con productos adentro (recibo o gasto manual con productos): cuántos y en cuántas categorías
        const prodCount = t.items?.length ?? 0;
        const catCount = prodCount ? groupByCategory(t.items!, t.category).length : 0;
        const itemsNote = prodCount
          ? `🧾 ${prodCount === 1 ? tr('1 producto') : tr('{n} productos', { n: prodCount })}${catCount > 1 ? ` · ${tr('{n} categorías', { n: catCount })}` : ''}`
          : '';
        // Gasto compartido: lo que falta por cobrar o por pagar
        const sh = t.type === 'gasto' ? t.shared : null;
        // Si lo pagaste tú, mientras no te devuelvan se ve lo que salió de tu bolsillo (tu parte + lo que te
        // deben); al pagarte baja hasta tu parte. Antes se veía solo tu parte ($0 si era todo de otro).
        const shownAmount = t.amount; // ya incluye lo que te deben (lib/shared.ts → countUnpaidShares)
        const sharedNote = !sh ? '' : sh.paidByMe
          // Lo que pagaste de verdad, y lo que falta que te devuelvan
          ? `👥 ${tr('Pagaste {m}', { m: money(sh.total) })} · ${pendingToMe(sh) ? tr('te deben {m}', { m: money(pendingToMe(sh)) }) : tr('ya te pagaron')}`
          : (pendingFromMe(sh) ? `👥 ${tr('Le debes a {p}', { p: sh.people[0]?.name ?? '' })}` : `👥 ${tr('Pagó {p} · ya le pagaste', { p: sh.people[0]?.name ?? '' })}`);
        // Pagado en otra moneda: el valor original y la tasa que se usó
        const og = t.original;
        const originalNote = og ? `💱 ${formatForeign(og.amount, og.currency, currentLocale())} · 1 ${og.currency} = ${money(og.rate)}` : '';
        const displayLabel = isCyberpunk 
          ? `>_ ${displayName.toUpperCase().replace(/\s+/g, '_')}` 
          : displayName;

        if (isCyberpunk) {
          return (
            <div key={t.id || idx}
                 onClick={() => onEdit && onEdit(t)}
                 className={`glass-card flex items-center justify-between p-4 rounded-none border-y border-r border-glass-border
                            hover:bg-glass-hover transition-all duration-200 animate-card-mix
                            ${onEdit ? 'cursor-pointer' : ''}`}
                 style={{ borderLeft: `3px solid ${cat.color}`, animationDelay: `${i * 0.1}s` }}>
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span className="opacity-80 flex items-center justify-center flex-shrink-0">
                  <CategoryIcon icon={cat.icon} label={cat.label || t.category} className="text-lg w-5 h-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold text-text-primary font-mono truncate uppercase tracking-widest">
                    {displayLabel}
                  </p>
                  <p className="text-[9px] text-accent/60 font-mono mt-0.5 uppercase tracking-wider truncate">
                    {details.replace(/\s+/g, '_')} // {fmtDate(t.date as Timestamp)}
                  </p>
                  {itemsNote && (
                    <p className="text-[9px] text-accent/80 font-mono mt-0.5 uppercase tracking-wider truncate">{itemsNote}</p>
                  )}
                  {sharedNote && (
                    <p className="text-[9px] text-accent/80 font-mono mt-0.5 uppercase tracking-wider truncate">{sharedNote}</p>
                  )}
                  {originalNote && (
                    <p className="text-[9px] text-accent/80 font-mono mt-0.5 uppercase tracking-wider truncate">{originalNote}</p>
                  )}
                </div>
              </div>
              <p className={`text-[13px] font-bold flex-shrink-0 font-mono tracking-widest ml-4
                             ${t.type === 'gasto' ? 'text-money-neg' : 'text-money-pos'}`}>
                <AnimatedNumber value={shownAmount} prefix={t.type === 'gasto' ? '-' : '+'} delay={i * 0.1} />
              </p>
            </div>
          );
        }

        return (
          <div key={t.id || idx}
               onClick={() => onEdit && onEdit(t)}
               className={`glass-card flex items-center gap-3 p-3.5 rounded-2xl
                          hover:border-glass-strong transition-all duration-200 animate-card-mix
                          ${onEdit ? 'cursor-pointer hover:bg-glass-hover' : ''}`}
               style={{ animationDelay: `${i * 0.1}s` }}>
            {/* Icon */}
            <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                 style={{ background: `${cat.color}15` }}>
              <CategoryIcon icon={cat.icon} label={cat.label || t.category} className="text-lg w-5 h-5" />
            </div>
            {/* Info */}
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-semibold text-text-primary truncate">
                {displayLabel}
              </p>
              <p className="text-[11px] text-text-secondary mt-0.5 truncate">{details} • {fmtDate(t.date as Timestamp)}</p>
              {itemsNote && <p className="text-[11px] text-accent mt-0.5 truncate">{itemsNote}</p>}
              {sharedNote && <p className="text-[11px] text-accent mt-0.5 truncate">{sharedNote}</p>}
              {originalNote && <p className="text-[11px] text-accent mt-0.5 truncate">{originalNote}</p>}
            </div>
            {/* Amount */}
            <p className={`text-[13px] font-bold flex-shrink-0
                           ${t.type === 'gasto' ? 'text-money-neg' : 'text-money-pos'}`}>
              <AnimatedNumber value={shownAmount} prefix={t.type === 'gasto' ? '-' : '+'} delay={i * 0.1} />
            </p>
          </div>
        );
      })}
    </div>
  );
}
