'use client';
import { tr } from '@/lib/i18n';
import { useMemo, useState } from 'react';
import { MessageCircle, Truck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useAccounts } from '@/hooks/useAccounts';
import { addExpense, updateDebt, updateExpense, type Transaction } from '@/lib/firestore';
import type { CreditDebt } from '@/lib/bizCredit';
import { DELIVERY_STATUS, dayKey, needsCostTx, openDeliveries, waLink, type Delivery, type DeliveryStatus } from '@/lib/bizDelivery';
import type { Business } from '@/lib/businesses';
import { Button, Sheet } from '@/components/ui';

const toDate = (v: any): Date => (v?.toDate ? v.toDate() : new Date(v));
const shortDay = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

// Mi negocio › Entregas: lo que hay que llevar a los clientes, con su estado. Al marcar Entregado se anota
// lo que cobró el mensajero como gasto del negocio de esa venta.
/** Una venta fiada con entrega, vista como venta para la lista (fromDebt: se guarda en la deuda). */
type DeliveryItem = Transaction & { fromDebt?: boolean };
const fromCredit = (d: CreditDebt): DeliveryItem => ({
  id: d.id, type: 'ingreso', amount: d.totalAmount, category: '', description: d.description || d.title,
  date: d.createdAt as any, bizId: d.bizId, delivery: d.delivery, fromDebt: true,
} as DeliveryItem);

export function Deliveries({ card, fmt, biz, sales: paid, credits = [] }: { card: string; fmt: (n: number) => string; biz: Business; sales: Transaction[]; credits?: CreditDebt[] }) {
  const sales: DeliveryItem[] = useMemo(() => [...paid, ...credits.filter(d => d.delivery).map(fromCredit)], [paid, credits]);
  const today = new Date();
  const { items, late } = useMemo(() => openDeliveries(sales, today), [sales]); // eslint-disable-line react-hooks/exhaustive-deps
  const thisMonth = useMemo(() => {
    const k = dayKey(today).slice(0, 7);
    return sales.filter(s => s.delivery?.status === 'entregado' && (s.delivery.deliveredAt || '').slice(0, 7) === k).length;
  }, [sales]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState<string | null>(null);
  const sel = open ? sales.find(s => s.id === open) : undefined;
  if (!items.length && !thisMonth) return null;

  const t = dayKey(today);
  return (
    <section className={`${card} p-5 space-y-2`} data-tour="biz-deliveries">
      <div className="flex items-center gap-2">
        <Truck className="w-4 h-4 text-accent" />
        <h2 className="text-sm font-bold flex-1 t-title">{tr('Entregas')}</h2>
        {late > 0 && <span className="text-[11px] font-semibold text-red-400">{tr('{a} atrasadas', { a: late })}</span>}
      </div>
      <p className="text-[11px] text-text-muted">
        {items.length ? tr('{a} por entregar', { a: items.length }) : tr('Nada por entregar')}{thisMonth ? ` · ${tr('{a} entregadas este mes', { a: thisMonth })}` : ''}
      </p>
      {items.length > 0 && (
        <ul className="divide-y divide-glass-border">
          {items.map(s => {
            const d = s.delivery!;
            const st = DELIVERY_STATUS.find(x => x.id === d.status)!;
            return (
              <li key={s.id}>
                <button type="button" onClick={() => setOpen(s.id!)} className="w-full py-2 flex items-center gap-2 text-left">
                  <span className="text-lg">{st.icon}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-text-primary truncate">{d.customer || s.description}</p>
                    <p className={`text-[11px] truncate ${d.when < t ? 'text-red-400' : d.when === t ? 'text-amber-400' : 'text-text-muted'}`}>
                      {d.when === t ? tr('Hoy') : shortDay(d.when)}{d.address ? ` · ${d.address}` : ''}{s.fromDebt ? ` · ${tr('Fiado')}` : ''}
                    </p>
                  </div>
                  <span className="text-sm font-bold tabular-nums text-text-primary">{fmt(s.amount)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {sel && <DeliverySheet sale={sel} biz={biz} fmt={fmt} onClose={() => setOpen(null)} />}
    </section>
  );
}

function DeliverySheet({ sale, biz, fmt, onClose }: { sale: DeliveryItem; biz: Business; fmt: (n: number) => string; onClose: () => void }) {
  const { user } = useAuth();
  const { accounts } = useAccounts();
  const live = accounts.filter(a => !a.archived && a.id);
  const d0 = sale.delivery!;
  const [status, setStatus] = useState<DeliveryStatus>(d0.status);
  const [address, setAddress] = useState(d0.address || '');
  const [phone, setPhone] = useState(d0.phone || '');
  const [when, setWhen] = useState(d0.when);
  const [cost, setCost] = useState(d0.cost ? String(d0.cost) : '');
  const [courier, setCourier] = useState(d0.courier || '');
  const [pay, setPay] = useState<string>('efectivo');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const num = (v: string) => Number(v.replace(/\./g, '').replace(',', '.')) || 0;

  const next: Delivery = {
    ...d0, status, when,
    address: address.trim().slice(0, 160), phone: phone.trim(), courier: courier.trim().slice(0, 40),
    cost: num(cost),
    ...(status === 'entregado' && !d0.deliveredAt ? { deliveredAt: new Date().toISOString() } : {}),
  };
  const willAddCost = needsCostTx(next);
  const wa = waLink(phone, tr('Hola {a}, tu pedido de {b} va en camino.', { a: d0.customer || '', b: biz.name }).replace('  ', ' '));

  const save = async () => {
    if (!user || !sale.id) return;
    setSaving(true);
    try {
      let costTxId = d0.costTxId;
      if (willAddCost) {
        const acc = live.find(a => a.id === pay);
        const saleId = sale.fromDebt ? undefined : sale.saleId || `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        const ref = await addExpense({
          userId: user.uid, type: 'gasto', amount: next.cost!, category: 'Envíos a clientes',
          description: `${tr('Envío')} · ${d0.customer || sale.description || ''}`.slice(0, 120),
          date: new Date(), business: true, bizId: sale.bizId || biz.id, ...(saleId ? { saleId } : {}),
          ...(acc ? { accountId: acc.id, paymentMethod: acc.name } : { paymentMethod: 'Efectivo' }),
        } as any);
        costTxId = ref.id;
        if (saleId && !sale.saleId) await updateExpense(sale.id, { saleId });
      }
      const delivery = { ...next, ...(costTxId ? { costTxId } : {}) };
      if (sale.fromDebt) await updateDebt(sale.id, { delivery } as any);
      else await updateExpense(sale.id, { delivery });
      onClose();
    } catch { setErr(tr('No se pudo guardar. Revisa tu conexión.')); setSaving(false); }
  };

  const chip = 'rounded-full t-sq';
  const input = `bg-glass border py-2 px-3 text-sm text-text-primary placeholder-text-muted focus:outline-none border-glass-border focus:border-accent rounded-lg t-sq t-line-30 t-mono`;
  return (
    <Sheet title={d0.customer || tr('Entrega')} subtitle={`${sale.description || ''} · ${fmt(sale.amount)}`} onClose={onClose} showClose>
      <div className="grid grid-cols-2 gap-1.5 mb-3">
        {DELIVERY_STATUS.map(s => (
          <button key={s.id} type="button" onClick={() => setStatus(s.id)}
                  className={`py-1.5 text-xs font-semibold border ${chip} ${status === s.id ? 'border-accent bg-accent/15 text-accent' : 'border-glass-border text-text-secondary'}`}>
            {s.icon} {tr(s.label)}
          </button>
        ))}
      </div>
      <div className="space-y-2">
        <input value={address} onChange={e => setAddress(e.target.value)} placeholder={tr('Dirección de entrega')} aria-label={tr('Dirección de entrega')} className={`${input} w-full`} />
        <div className="flex gap-1.5">
          <input value={phone} onChange={e => setPhone(e.target.value.replace(/[^0-9+ ]/g, ''))} inputMode="tel" placeholder={tr('Celular (opcional)')} aria-label={tr('Celular del cliente')} className={`${input} flex-1 min-w-0`} />
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={tr('Escribirle por WhatsApp')}
               className={`px-3 flex items-center gap-1 text-xs font-semibold border border-emerald-500/50 text-emerald-500 ${chip}`}><MessageCircle className="w-4 h-4" /> WhatsApp</a>
          )}
        </div>
        <label className="flex items-center justify-between gap-2 text-[11px] text-text-muted">
          {tr('Día de entrega')}
          <input type="date" value={when} onChange={e => setWhen(e.target.value || when)} className={`${input} !w-40`} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] text-text-muted space-y-1">
            <span>{tr('Te cobra el mensajero')}</span>
            <input value={cost} disabled={!!d0.costTxId} inputMode="numeric" placeholder="0" onChange={e => setCost(e.target.value.replace(/[^0-9.,]/g, ''))} className={`${input} w-full text-right disabled:opacity-60`} />
          </label>
          <label className="text-[11px] text-text-muted space-y-1">
            <span>{tr('Quién lo lleva')}</span>
            <input value={courier} placeholder={tr('Opcional')} onChange={e => setCourier(e.target.value)} className={`${input} w-full`} />
          </label>
        </div>
        {d0.fee ? <p className="text-[11px] text-text-muted">{tr('Le cobraste {a} de envío (va dentro de la venta).', { a: fmt(d0.fee) })}</p> : null}
        {willAddCost && (
          <>
            <p className="text-[11px] text-text-secondary">{tr('Se anotará {a} del mensajero como gasto de esta venta. ¿Con qué le pagaste?', { a: fmt(next.cost!) })}</p>
            <div className="flex flex-wrap gap-1.5">
              {[{ id: 'efectivo', name: tr('Efectivo') }, ...live.map(a => ({ id: a.id!, name: a.name }))].map(o => (
                <button key={o.id} type="button" onClick={() => setPay(o.id)}
                        className={`px-2.5 py-1 text-[11px] border ${chip} ${pay === o.id ? 'border-accent bg-accent/15 text-accent font-semibold' : 'border-glass-border text-text-secondary'}`}>{o.name}</button>
              ))}
            </div>
          </>
        )}
        {d0.deliveredAt && <p className="text-[11px] text-text-muted">{tr('Entregado el {a}', { a: toDate(d0.deliveredAt).toLocaleDateString() })}</p>}
      </div>
      {err && <p className="text-xs text-red-400 mt-2">{err}</p>}
      <Button onClick={save} disabled={saving} className="w-full mt-3"><Truck className="w-4 h-4" /> {tr('Guardar entrega')}</Button>
    </Sheet>
  );
}
