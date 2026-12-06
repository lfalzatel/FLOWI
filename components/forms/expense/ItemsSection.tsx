'use client';
import { flushSync } from 'react-dom';
import { ReceiptText } from 'lucide-react';
import { ReceiptItemsList, ItemsByCategory } from '@/components/forms/ReceiptItemsList';
import { ReceiptItem, itemsSum, groupByCategory, splitTotal, cleanItems } from '@/lib/receiptItems';
import { suggestItemCategory } from '@/lib/txSuggest';
import type { Transaction } from '@/lib/firestore';
import type { CategoryOption } from '@/hooks/useCategories';
import { useT } from '@/lib/i18n';

// Productos de la compra (opcional): la lista con su suma y, si son de varias categorías, el resumen por categoría
export function ItemsSection({ items, setItems, autoSum, setAutoSum, amountNum, setAmount, changeItems, setDraftNext, mixed, split, setSplit,
                               category, typedCategories, recentCategories, transactions }: {
  items: ReceiptItem[] | undefined;
  setItems: (v: ReceiptItem[] | undefined) => void;
  autoSum: boolean;
  setAutoSum: (v: boolean) => void;
  amountNum: number;
  setAmount: (v: string) => void;
  changeItems: (next: ReceiptItem[]) => void;
  setDraftNext: (fn: (() => void) | null) => void;
  mixed: boolean;     // productos de varias categorías
  split: boolean;
  setSplit: (v: boolean) => void;
  category: string;
  typedCategories: CategoryOption[];
  recentCategories: string[];
  transactions: Transaction[];
}) {
  const { t } = useT();
  return items ? (
      <div className="mt-2 space-y-2" data-tour="exp-items">
        <ReceiptItemsList items={items} total={amountNum} defaultOpen={!items.length}
                          autoSum={autoSum}
                          categories={typedCategories} recent={recentCategories} fallbackCategory={category || 'Otros'}
                          suggest={(n) => suggestItemCategory(n, transactions, typedCategories)}
                          onChange={changeItems}
                          onDraftActive={(fn) => setDraftNext(() => fn)}
                          onUseSum={(s) => { setAmount(String(s)); setAutoSum(true); }}
                          onAutoSum={(on) => { setAutoSum(on); if (on) { const t = itemsSum(items); setAmount(t ? String(t) : ''); } }}
                          onAddToTotal={(v) => setAmount(String(amountNum + v))} />
        {mixed && (
          <ItemsByCategory items={cleanItems(items)} total={amountNum} fallbackCategory={category || 'Otros'}
                           categories={typedCategories} split={split} onSplit={setSplit}
                           amounts={splitTotal(groupByCategory(cleanItems(items), category || 'Otros'), amountNum)} />
        )}
      </div>
    ) : (
      <button type="button" data-tour="exp-items" onClick={() => {
        // En el mismo toque: se abre el cuadro y el cursor queda en el nombre del producto (abre el teclado)
        flushSync(() => { setItems([]); setAutoSum(!amountNum); });
        (document.getElementById('receipt-draft-name') as HTMLInputElement | null)?.focus();
      }}
              className={`mt-2 flex items-center gap-1.5 text-xs font-semibold text-accent t-mono`}>
        <ReceiptText className="w-4 h-4" /> {t('Agregar productos (opcional)')}
      </button>

  );
}
