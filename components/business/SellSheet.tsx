'use client';
import { tr } from '@/lib/i18n';
import { useMemo, useState } from 'react';
import { Minus, Plus, ShoppingBag } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useAccounts } from '@/hooks/useAccounts';
import { addExpense } from '@/lib/firestore';
import { BUSINESS_CATEGORY_DEFS } from '@/lib/categories';
import { BizProduct, SaleItem, saleDescription, saleItemsCost, saleItemsTotal } from '@/lib/bizProducts';
import { Button, Sheet } from '@/components/ui';
import type { Business } from '@/lib/businesses';

// Vender productos del catálogo: se eligen los productos y cuántos, y se guarda UNA venta (ingreso del
// negocio) con sus productos, precio y costo. La ganancia sale sola.
export function SellSheet({ isTech, fmt, onClose, biz }: { isTech: boolean; fmt: (n: number) => string; onClose: () => void; biz: Business }) {
  const { user } = useAuth();
  const { accounts } = useAccounts();
  const products: BizProduct[] = biz.products;
  const [qty, setQty] = useState<Record<string, number>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [pay, setPay] = useState<string>('efectivo'); // 'efectivo' o el id de una cuenta
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const num = (v: string) => Number(v.replace(/\./g, '').replace(',', '.')) || 0;
  const items: SaleItem[] = useMemo(() => products.filter(p => (qty[p.id] || 0) > 0).map(p => ({
    productId: p.id, name: p.name, qty: qty[p.id], cost: p.cost || 0,
    price: prices[p.id] !== undefined ? num(prices[p.id]) : p.price || 0,
  })), [products, qty, prices]);
  const total = saleItemsTotal(items);
  const cost = saleItemsCost(items);
  const profit = total - cost;
  const live = accounts.filter(a => !a.archived && a.id);

  const add = (id: string, d: number) => setQty(q => ({ ...q, [id]: Math.max(0, (q[id] || 0) + d) }));
  const save = async () => {
    if (!user || !items.length) return;
    // Categoría: la de venta del tipo de negocio si todos los productos son de uno; si no, "Venta"
    const bizIds = Array.from(new Set(items.map(i => products.find(p => p.id === i.productId)?.biz).filter(Boolean)));
    const category = bizIds.length === 1
      ? BUSINESS_CATEGORY_DEFS.find(c => c.biz === bizIds[0] && c.type === 'ingreso')?.label || 'Venta'
      : 'Venta';
    const acc = live.find(a => a.id === pay);
    setSaving(true);
    try {
      await addExpense({
        userId: user.uid, type: 'ingreso', amount: total, category, description: saleDescription(items),
        date: new Date(), business: true, bizId: biz.id, saleItems: items,
        ...(acc ? { accountId: acc.id, paymentMethod: acc.name } : { paymentMethod: 'Efectivo' }),
      } as any);
      onClose();
    } catch { setErr(tr('No se pudo guardar. Revisa tu conexión.')); setSaving(false); }
  };

  const chip = isTech ? 'rounded-none' : 'rounded-full';
  const input = `bg-glass border py-1 px-2 text-xs text-text-primary focus:outline-none w-24 text-right ${isTech ? 'border-accent/30 rounded-none font-mono' : 'border-glass-border rounded-lg focus:border-accent'}`;

  return (
    <Sheet title={tr('Vender productos')} subtitle={tr('Elige qué vendiste y cuántos')} onClose={onClose} showClose>
      <ul className="divide-y divide-glass-border max-h-[45vh] overflow-y-auto -mx-1 px-1">
        {products.map(p => {
          const n = qty[p.id] || 0;
          return (
            <li key={p.id} className="py-2 flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-text-primary truncate">{p.name}</p>
                {n > 0 ? (
                  <label className="flex items-center gap-1 text-[11px] text-text-muted">
                    <input value={prices[p.id] ?? String(p.price || '')} inputMode="numeric" aria-label={tr('Precio de venta')}
                                     onChange={e => setPrices(x => ({ ...x, [p.id]: e.target.value.replace(/[^0-9.,]/g, '') }))} className={input} /> {tr('c/u')}
                  </label>
                ) : <p className="text-[11px] text-text-muted">{fmt(p.price || 0)}</p>}
              </div>
              <button type="button" aria-label={tr('Quitar uno')} onClick={() => add(p.id, -1)} disabled={!n}
                      className={`w-8 h-8 flex items-center justify-center border border-glass-border text-text-secondary disabled:opacity-30 ${chip}`}><Minus className="w-4 h-4" /></button>
              <span className="w-6 text-center text-sm font-bold tabular-nums text-text-primary">{n}</span>
              <button type="button" aria-label={tr('Agregar uno')} onClick={() => add(p.id, 1)}
                      className={`w-8 h-8 flex items-center justify-center border border-accent/50 text-accent ${chip}`}><Plus className="w-4 h-4" /></button>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 space-y-1.5">
        <p className="text-[11px] text-text-muted">{tr('¿Cómo te pagaron?')}</p>
        <div className="flex flex-wrap gap-1.5">
          {[{ id: 'efectivo', name: tr('Efectivo') }, ...live.map(a => ({ id: a.id!, name: a.name }))].map(o => (
            <button key={o.id} type="button" onClick={() => setPay(o.id)}
                    className={`px-2.5 py-1 text-[11px] border ${chip} ${pay === o.id ? 'border-accent bg-accent/15 text-accent font-semibold' : 'border-glass-border text-text-secondary'}`}>{o.name}</button>
          ))}
        </div>
      </div>

      <div className={`mt-3 p-3 border ${isTech ? 'rounded-none border-accent/30' : 'rounded-xl border-glass-border'} space-y-1 text-sm`}>
        <div className="flex justify-between"><span className="text-text-muted">{tr('Vendes')}</span><b className="text-emerald-500 tabular-nums">{fmt(total)}</b></div>
        <div className="flex justify-between"><span className="text-text-muted">{tr('Te costó')}</span><span className="text-red-400 tabular-nums">{fmt(cost)}</span></div>
        <div className="flex justify-between border-t border-glass-border pt-1">
          <span className="text-text-primary font-semibold">{tr('Ganas')}</span>
          <b className={`tabular-nums ${profit >= 0 ? 'text-accent' : 'text-red-400'}`}>
            {profit < 0 ? '−' : ''}{fmt(Math.abs(profit))}{total > 0 ? ` (${Math.round((profit / total) * 100)} %)` : ''}
          </b>
        </div>
      </div>
      {err && <p className="text-xs text-red-400 mt-2">{err}</p>}
      <Button onClick={save} disabled={!items.length || saving} className="w-full mt-3">
        <ShoppingBag className="w-4 h-4" /> {items.length ? tr('Guardar venta de {a}', { a: fmt(total) }) : tr('Elige al menos un producto')}
      </Button>
    </Sheet>
  );
}
