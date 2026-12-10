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
import { registerCreditSale, type CreditDebt } from '@/lib/bizCredit';
import { useData } from '@/components/DataProvider';
import { applySale, shortages, tracksStock } from '@/lib/bizStock';
import { dayKey, type Delivery } from '@/lib/bizDelivery';

// Vender productos del catálogo: se eligen los productos y cuántos, y se guarda UNA venta (ingreso del
// negocio) con sus productos, precio y costo. La ganancia sale sola.
export function SellSheet({ fmt, onClose, biz, saveBiz }: { /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTech?: boolean; fmt: (n: number) => string; onClose: () => void; biz: Business; saveBiz?: (p: Partial<Business>) => Promise<void> }) {
  const { user } = useAuth();
  const { accounts } = useAccounts();
  const products: BizProduct[] = biz.products;
  const [qty, setQty] = useState<Record<string, number>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  // Al detal o al por mayor (solo si algún producto tiene precio al por mayor)
  const hasWholesale = products.some(p => (p.wholesale || 0) > 0);
  const [wholesale, setWholesale] = useState(false);
  const basePrice = (p: BizProduct) => (wholesale && p.wholesale ? p.wholesale : p.price || 0);
  const [pay, setPay] = useState<string>('efectivo'); // 'efectivo' o el id de una cuenta
  // Fiado: el cliente queda debiendo (lib/bizCredit.ts)
  const [credit, setCredit] = useState(false);
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [first, setFirst] = useState('');
  // Entrega al cliente (lib/bizDelivery.ts): el envío que se cobra va dentro de la venta; el mensajero se anota al entregar
  const [ship, setShip] = useState(false);
  const [address, setAddress] = useState('');
  const [when, setWhen] = useState(() => dayKey(new Date()));
  const [fee, setFee] = useState('');
  const [shipCost, setShipCost] = useState('');
  const { debts } = useData();
  // Clientes de antes de este negocio (para elegirlos con un toque)
  const known = useMemo(() => {
    const m = new Map<string, string>();
    (debts as CreditDebt[]).filter(d => d.bizId === biz.id).forEach(d => { if (!m.has(d.title)) m.set(d.title, d.customerPhone || ''); });
    return Array.from(m.entries()).slice(0, 8);
  }, [debts, biz.id]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const num = (v: string) => Number(v.replace(/\./g, '').replace(',', '.')) || 0;
  const items: SaleItem[] = useMemo(() => products.filter(p => (qty[p.id] || 0) > 0).map(p => ({
    productId: p.id, name: p.name, qty: qty[p.id], cost: p.cost || 0,
    price: prices[p.id] !== undefined ? num(prices[p.id]) : basePrice(p),
  })), [products, qty, prices, wholesale]); // eslint-disable-line react-hooks/exhaustive-deps
  const short = shortages(products, items);
  const total = saleItemsTotal(items);
  const cost = saleItemsCost(items);
  const shipping = ship;
  const feeN = shipping ? num(fee) : 0;
  const shipCostN = shipping ? num(shipCost) : 0;
  const profit = total + feeN - cost - shipCostN;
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
    if (credit && !customer.trim()) { setErr(tr('Escribe el nombre de quien te queda debiendo.')); return; }
    setSaving(true);
    // Inventario: la venta resta lo vendido (si falla, la venta ya quedó; no se bloquea)
    const discount = () => saveBiz?.({ products: applySale(products, items, new Date(), customer.trim() || undefined) }).catch(() => {});
    try {
      const delivery: Delivery | undefined = shipping ? {
        status: 'pendiente', when,
        ...(customer.trim() ? { customer: customer.trim().slice(0, 60) } : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(address.trim() ? { address: address.trim().slice(0, 160) } : {}),
        ...(feeN > 0 ? { fee: feeN } : {}),
        ...(shipCostN > 0 ? { cost: shipCostN } : {}),
      } : undefined;
      if (credit) {
        // Fiado con entrega: el envío que se cobra también queda en lo que debe
        await registerCreditSale({
          userId: user.uid, bizId: biz.id, customer, phone, total: total + feeN, first: num(first), items,
          description: saleDescription(items), accountId: acc?.id || null, accountName: acc?.name || null,
          ...(delivery ? { delivery } : {}),
        });
        await discount();
        onClose();
        return;
      }
      await addExpense({
        userId: user.uid, type: 'ingreso', amount: total + feeN, category, description: saleDescription(items),
        date: new Date(), business: true, bizId: biz.id, saleItems: items,
        ...(delivery ? { delivery, saleId: `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` } : {}),
        ...(acc ? { accountId: acc.id, paymentMethod: acc.name } : { paymentMethod: 'Efectivo' }),
      } as any);
      await discount();
      onClose();
    } catch { setErr(tr('No se pudo guardar. Revisa tu conexión.')); setSaving(false); }
  };

  const chip = 'rounded-full t-sq';
  const input = `bg-glass border py-1 px-2 text-xs text-text-primary focus:outline-none w-24 text-right border-glass-border rounded-lg focus:border-accent t-line-30 t-sq t-mono`;

  return (
    <Sheet title={tr('Vender productos')} subtitle={tr('Elige qué vendiste y cuántos')} onClose={onClose} showClose>
      {hasWholesale && (
        <div className="flex gap-1.5 mb-2">
          {[false, true].map(v => (
            <button key={String(v)} type="button" onClick={() => { setWholesale(v); setPrices({}); }}
                    className={`flex-1 py-1.5 text-xs font-semibold border rounded-full t-sq ${wholesale === v ? 'border-accent bg-accent/15 text-accent' : 'border-glass-border text-text-secondary'}`}>
              {v ? tr('📦 Al por mayor') : tr('🛍️ Al detal')}
            </button>
          ))}
        </div>
      )}
      <ul className="divide-y divide-glass-border max-h-[45vh] overflow-y-auto -mx-1 px-1">
        {products.map(p => {
          const n = qty[p.id] || 0;
          return (
            <li key={p.id} className="py-2 flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-text-primary truncate">{p.name}</p>
                {n > 0 ? (
                  <label className="flex items-center gap-1 text-[11px] text-text-muted">
                    <input value={prices[p.id] ?? String(basePrice(p) || '')} inputMode="numeric" aria-label={tr('Precio de venta')}
                                     onChange={e => setPrices(x => ({ ...x, [p.id]: e.target.value.replace(/[^0-9.,]/g, '') }))} className={input} /> {tr('c/u')}
                  </label>
                ) : <p className="text-[11px] text-text-muted">{fmt(basePrice(p))}{tracksStock(p) ? ` · ${(p.stock as number) > 0 ? tr('quedan {a}', { a: p.stock as number }) : tr('agotado')}` : ''}</p>}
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
        <div className="flex gap-1.5 mb-1">
          {[false, true].map(v => (
            <button key={String(v)} type="button" onClick={() => setCredit(v)}
                    className={`flex-1 py-1.5 text-xs font-semibold border ${chip} ${credit === v ? (v ? 'border-amber-400 bg-amber-400/15 text-amber-300' : 'border-accent bg-accent/15 text-accent') : 'border-glass-border text-text-secondary'}`}>
              {v ? tr('📒 Fiado: me queda debiendo') : tr('💵 Me pagó')}
            </button>
          ))}
        </div>
        {credit && (
          <div className="space-y-1.5">
            {known.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {known.map(([n, ph]) => (
                  <button key={n} type="button" onClick={() => { setCustomer(n); setPhone(ph); }}
                          className={`px-2.5 py-1 text-[11px] border ${chip} ${customer === n ? 'border-amber-400 text-amber-300' : 'border-glass-border text-text-secondary'}`}>{n}</button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              <input value={customer} onChange={e => setCustomer(e.target.value)} placeholder={tr('Nombre del cliente')} aria-label={tr('Nombre del cliente')}
                     className={`${input} !w-full !text-left text-sm py-2`} />
              <input value={phone} onChange={e => setPhone(e.target.value.replace(/[^0-9+ ]/g, ''))} inputMode="tel" placeholder={tr('Celular (opcional)')} aria-label={tr('Celular del cliente')}
                     className={`${input} !w-full !text-left text-sm py-2`} />
            </div>
            <label className="flex items-center justify-between gap-2 text-[11px] text-text-muted">
              {tr('¿Te dio algo de una vez?')}
              <input value={first} onChange={e => setFirst(e.target.value.replace(/[^0-9.,]/g, ''))} inputMode="numeric" placeholder="0" aria-label={tr('Abono inicial')} className={input} />
            </label>
          </div>
        )}
        {(
          <div className="space-y-1.5">
            <button type="button" onClick={() => setShip(v => !v)}
                    className={`w-full py-1.5 text-xs font-semibold border ${chip} ${ship ? 'border-accent bg-accent/15 text-accent' : 'border-glass-border text-text-secondary'}`}>
              {ship ? tr('🚚 Hay que entregarlo') : tr('🚚 ¿Hay que entregarlo? (mensajería)')}
            </button>
            {ship && (
              <>
                {!credit && <div className="grid grid-cols-2 gap-1.5">
                  <input value={customer} onChange={e => setCustomer(e.target.value)} placeholder={tr('Nombre del cliente')} aria-label={tr('Nombre del cliente')}
                         className={`${input} !w-full !text-left text-sm py-2`} />
                  <input value={phone} onChange={e => setPhone(e.target.value.replace(/[^0-9+ ]/g, ''))} inputMode="tel" placeholder={tr('Celular (opcional)')} aria-label={tr('Celular del cliente')}
                         className={`${input} !w-full !text-left text-sm py-2`} />
                </div>}
                <input value={address} onChange={e => setAddress(e.target.value)} placeholder={tr('Dirección de entrega')} aria-label={tr('Dirección de entrega')}
                       className={`${input} !w-full !text-left text-sm py-2`} />
                <label className="flex items-center justify-between gap-2 text-[11px] text-text-muted">
                  {tr('Día de entrega')}
                  <input type="date" value={when} onChange={e => setWhen(e.target.value || dayKey(new Date()))} className={`${input} !w-36`} />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11px] text-text-muted">
                  {tr('Le cobras el envío')}
                  <input value={fee} onChange={e => setFee(e.target.value.replace(/[^0-9.,]/g, ''))} inputMode="numeric" placeholder="0" aria-label={tr('Le cobras el envío')} className={input} />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11px] text-text-muted">
                  {tr('Te cobra el mensajero')}
                  <input value={shipCost} onChange={e => setShipCost(e.target.value.replace(/[^0-9.,]/g, ''))} inputMode="numeric" placeholder="0" aria-label={tr('Te cobra el mensajero')} className={input} />
                </label>
              </>
            )}
          </div>
        )}
        <p className="text-[11px] text-text-muted">{credit ? tr('Si te dio algo, ¿por dónde?') : tr('¿Cómo te pagaron?')}</p>
        <div className="flex flex-wrap gap-1.5">
          {[{ id: 'efectivo', name: tr('Efectivo') }, ...live.map(a => ({ id: a.id!, name: a.name }))].map(o => (
            <button key={o.id} type="button" onClick={() => setPay(o.id)}
                    className={`px-2.5 py-1 text-[11px] border ${chip} ${pay === o.id ? 'border-accent bg-accent/15 text-accent font-semibold' : 'border-glass-border text-text-secondary'}`}>{o.name}</button>
          ))}
        </div>
      </div>

      <div className={`mt-3 p-3 border rounded-xl t-sq t-line-30 space-y-1 text-sm`}>
        <div className="flex justify-between"><span className="text-text-muted">{tr('Vendes')}</span><b className="text-emerald-500 tabular-nums">{fmt(total)}</b></div>
        {feeN > 0 && <div className="flex justify-between"><span className="text-text-muted">{tr('Envío que cobras')}</span><b className="text-emerald-500 tabular-nums">{fmt(feeN)}</b></div>}
        <div className="flex justify-between"><span className="text-text-muted">{tr('Te costó')}</span><span className="text-red-400 tabular-nums">{fmt(cost)}</span></div>
        {shipCostN > 0 && <div className="flex justify-between"><span className="text-text-muted">{tr('Mensajero (se anota al entregar)')}</span><span className="text-red-400 tabular-nums">{fmt(shipCostN)}</span></div>}
        <div className="flex justify-between border-t border-glass-border pt-1">
          <span className="text-text-primary font-semibold">{tr('Ganas')}</span>
          <b className={`tabular-nums ${profit >= 0 ? 'text-accent' : 'text-red-400'}`}>
            {profit < 0 ? '−' : ''}{fmt(Math.abs(profit))}{total + feeN > 0 ? ` (${Math.round((profit / (total + feeN)) * 100)} %)` : ''}
          </b>
        </div>
      </div>
      {short.length > 0 && (
        <p className="text-xs text-amber-400 mt-2">{short.map(s => tr('De {a} solo tienes {b} anotados.', { a: s.name, b: s.have })).join(' ')} {tr('Puedes guardar igual; luego anota la entrada o cuenta lo que hay.')}</p>
      )}
      {err && <p className="text-xs text-red-400 mt-2">{err}</p>}
      <Button onClick={save} disabled={!items.length || saving} className="w-full mt-3">
        <ShoppingBag className="w-4 h-4" /> {!items.length ? tr('Elige al menos un producto') : credit ? tr('Guardar fiado de {a}', { a: fmt(total + feeN) }) : tr('Guardar venta de {a}', { a: fmt(total + feeN) })}
      </Button>
    </Sheet>
  );
}
