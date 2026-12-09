'use client';
import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { PackagePlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useAccounts } from '@/hooks/useAccounts';
import { addExpense } from '@/lib/firestore';
import type { BizProduct } from '@/lib/bizProducts';
import { addEntry, setCount, tracksStock } from '@/lib/bizStock';
import type { Business } from '@/lib/businesses';
import { Button, Sheet } from '@/components/ui';

// Mi negocio › Entrada de mercancía (llegó producto) o Contar (dejar el número que hay en la bodega).
// La entrada puede anotarse como gasto del negocio (categoría Inventario): así la plata de las cuentas cuadra.
export function StockEntrySheet({ product, biz, saveBiz, fmt, onClose }: {
  product: BizProduct; biz: Business; saveBiz: (p: Partial<Business>) => Promise<void>; fmt: (n: number) => string; onClose: () => void;
}) {
  const { user } = useAuth();
  const { accounts } = useAccounts();
  const live = accounts.filter(a => !a.archived && a.id);
  const [mode, setMode] = useState<'entrada' | 'contar'>('entrada');
  const [qty, setQty] = useState('');
  const [cost, setCost] = useState(product.cost ? String(product.cost) : '');
  const [note, setNote] = useState('');
  const [asExpense, setAsExpense] = useState(true);
  const [pay, setPay] = useState<string>('efectivo');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const num = (v: string) => Number(v.replace(/\./g, '').replace(',', '.')) || 0;
  const q = Math.round(num(qty));
  const unit = num(cost);
  const total = q * unit;
  const have = product.stock || 0;

  const save = async () => {
    if (!user) return;
    if (mode === 'entrada' && q <= 0) { setErr(tr('Escribe cuántas unidades llegaron.')); return; }
    if (mode === 'contar' && qty.trim() === '') { setErr(tr('Escribe cuántas unidades contaste.')); return; }
    setSaving(true);
    try {
      const now = new Date();
      const next = mode === 'entrada' ? addEntry(product, q, unit || null, now, note.trim() || undefined) : setCount(product, q, now);
      await saveBiz({ products: biz.products.map(p => (p.id === product.id ? next : p)) });
      if (mode === 'entrada' && asExpense && total > 0) {
        const acc = live.find(a => a.id === pay);
        await addExpense({
          userId: user.uid, type: 'gasto', amount: total, category: 'Inventario',
          description: `${tr('Entrada')}: ${q} × ${product.name}${note.trim() ? ` · ${note.trim()}` : ''}`.slice(0, 120),
          date: now, business: true, bizId: biz.id,
          ...(acc ? { accountId: acc.id, paymentMethod: acc.name } : { paymentMethod: 'Efectivo' }),
        } as any);
      }
      onClose();
    } catch { setErr(tr('No se pudo guardar. Revisa tu conexión.')); setSaving(false); }
  };

  const chip = 'rounded-full t-sq';
  const input = `bg-glass border py-2 px-3 text-sm text-text-primary placeholder-text-muted focus:outline-none border-glass-border focus:border-accent rounded-lg t-sq t-line-30 t-mono`;

  return (
    <Sheet title={product.name} subtitle={tracksStock(product) ? tr('Hay {a} unidades', { a: have }) : tr('Empieza a llevar el inventario')} onClose={onClose} showClose>
      <div className="flex gap-1.5 mb-3">
        {(['entrada', 'contar'] as const).map(m => (
          <button key={m} type="button" onClick={() => { setMode(m); setErr(''); }}
                  className={`flex-1 py-1.5 text-xs font-semibold border ${chip} ${mode === m ? 'border-accent bg-accent/15 text-accent' : 'border-glass-border text-text-secondary'}`}>
            {m === 'entrada' ? tr('📦 Llegó mercancía') : tr('🔢 Contar lo que hay')}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] text-text-muted space-y-1">
            <span>{mode === 'entrada' ? tr('Unidades que llegaron') : tr('Unidades que hay')}</span>
            <input autoFocus value={qty} inputMode="numeric" placeholder="0" onChange={e => setQty(e.target.value.replace(/[^0-9]/g, ''))} className={`${input} w-full text-right`} />
          </label>
          {mode === 'entrada' && (
            <label className="text-[11px] text-text-muted space-y-1">
              <span>{tr('Costo por unidad')}</span>
              <input value={cost} inputMode="numeric" placeholder="0" onChange={e => setCost(e.target.value.replace(/[^0-9.,]/g, ''))} className={`${input} w-full text-right`} />
            </label>
          )}
        </div>
        {mode === 'entrada' ? (
          <>
            <input value={note} onChange={e => setNote(e.target.value)} placeholder={tr('Proveedor o nota (opcional)')} aria-label={tr('Proveedor o nota')} className={`${input} w-full`} />
            <label className="flex items-center gap-2 text-xs text-text-secondary">
              <input type="checkbox" checked={asExpense} onChange={e => setAsExpense(e.target.checked)} />
              {tr('Anotar {a} como gasto del negocio (Inventario)', { a: fmt(total) })}
            </label>
            {asExpense && (
              <>
                <p className="text-[11px] text-text-muted">{tr('¿Con qué pagaste?')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {[{ id: 'efectivo', name: tr('Efectivo') }, ...live.map(a => ({ id: a.id!, name: a.name }))].map(o => (
                    <button key={o.id} type="button" onClick={() => setPay(o.id)}
                            className={`px-2.5 py-1 text-[11px] border ${chip} ${pay === o.id ? 'border-accent bg-accent/15 text-accent font-semibold' : 'border-glass-border text-text-secondary'}`}>{o.name}</button>
                  ))}
                </div>
              </>
            )}
            {q > 0 && <p className="text-xs text-text-secondary">{tr('Quedarán {a} unidades.', { a: have + q })}</p>}
          </>
        ) : (
          qty.trim() !== '' && tracksStock(product) && q !== have && (
            <p className="text-xs text-text-secondary">{tr('FLOWI tenía {a}; queda en {b} ({c}).', { a: have, b: q, c: `${q - have > 0 ? '+' : ''}${q - have}` })}</p>
          )
        )}
      </div>

      {!!product.moves?.length && (
        <div className="mt-3">
          <p className="text-[11px] font-semibold text-text-muted mb-1">{tr('Últimos movimientos')}</p>
          <ul className="max-h-36 overflow-y-auto divide-y divide-glass-border text-[11px]">
            {product.moves.slice(0, 12).map((m, i) => (
              <li key={i} className="py-1 flex justify-between gap-2">
                <span className="text-text-muted truncate">
                  {new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · {m.kind === 'entrada' ? tr('Entrada') : m.kind === 'venta' ? tr('Venta') : tr('Ajuste')}{m.note ? ` · ${m.note}` : ''}
                </span>
                <span className={`tabular-nums font-semibold ${m.qty >= 0 ? 'text-emerald-500' : 'text-red-400'}`}>{m.qty > 0 ? '+' : ''}{m.qty}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {err && <p className="text-xs text-red-400 mt-2">{err}</p>}
      <Button onClick={save} disabled={saving} className="w-full mt-3">
        <PackagePlus className="w-4 h-4" /> {mode === 'entrada' ? tr('Guardar entrada') : tr('Guardar conteo')}
      </Button>
    </Sheet>
  );
}
