'use client';
import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { Package, PackagePlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { setCount, stockLevel, stockValue, tracksStock } from '@/lib/bizStock';
import { StockEntrySheet } from './StockEntrySheet';
import type { Business } from '@/lib/businesses';
import { BUSINESS_TYPES } from '@/lib/categories';
import { BizProduct, markupPct, newProductId, productMargin } from '@/lib/bizProducts';
import { useCurrencySymbol } from '@/hooks/useCurrencySymbol';
import { showLimit, usePlan } from '@/lib/plans';

// Mi negocio › Mis productos: nombre, cuánto cuesta y en cuánto se vende; FLOWI muestra lo que deja cada uno.
export function ProductCatalog({ card, fmt, biz, saveBiz }: { /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTech?: boolean; card: string; fmt: (n: number) => string; biz: Business; saveBiz: (p: Partial<Business>) => Promise<void> }) {
  const products: BizProduct[] = biz.products;
  const types = BUSINESS_TYPES.filter(b => biz.types.includes(b.id));
  const sym = useCurrencySymbol();
  const { canAdd } = usePlan();
  const [draft, setDraft] = useState<{ id?: string; name: string; cost: string; price: string; wholesale: string; stock: string; minStock: string; biz: string } | null>(null);
  const [entryFor, setEntryFor] = useState<string | null>(null);
  const entryProduct = entryFor ? products.find(p => p.id === entryFor) : undefined;
  const invValue = stockValue(products);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const num = (v: string) => Number(v.replace(/\./g, '').replace(',', '.')) || 0;
  const save = async (list: BizProduct[]) => {
    setSaving(true);
    try { await saveBiz({ products: list }); setDraft(null); setErr(''); }
    catch { setErr(tr('No se pudo guardar. Revisa tu conexión.')); }
    finally { setSaving(false); }
  };
  const submit = () => {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) { setErr(tr('Escribe el nombre del producto.')); return; }
    const prev = draft.id ? products.find(x => x.id === draft.id) : undefined;
    const { wholesale: _w, minStock: _m, ...rest } = prev || ({} as Partial<BizProduct>);
    let p: BizProduct = {
      ...rest, id: draft.id || newProductId(), name: name.slice(0, 60), cost: num(draft.cost), price: num(draft.price),
      ...(draft.biz ? { biz: draft.biz } : {}),
      ...(num(draft.wholesale) > 0 ? { wholesale: num(draft.wholesale) } : {}),
      ...(draft.minStock.trim() !== '' ? { minStock: Math.round(num(draft.minStock)) } : {}),
    };
    // Unidades: escribirlas empieza el inventario; cambiarlas queda como ajuste en sus movimientos
    if (draft.stock.trim() !== '') p = setCount(p, num(draft.stock), new Date());
    save(draft.id ? products.map(x => (x.id === draft.id ? p : x)) : [...products, p]);
  };

  const input = `bg-glass border py-2 px-3 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent rounded-lg t-sq t-line-30 t-mono`;
  const preview = draft ? productMargin({ cost: num(draft.cost), price: num(draft.price) }) : null;

  return (
    <section className={`${card} p-5 space-y-3`} data-tour="biz-products">
      <div className="flex items-center gap-2">
        <Package className="w-4 h-4 text-accent" />
        <h2 className={`text-sm font-bold flex-1 t-title`}>{tr('Mis productos')}</h2>
        {!draft && (
          <button type="button" onClick={() => canAdd('products', products.length) ? setDraft({ name: '', cost: '', price: '', wholesale: '', stock: '', minStock: '', biz: types[0]?.id || '' }) : showLimit('products')}
                  className="flex items-center gap-1 text-xs font-semibold text-accent"><Plus className="w-3.5 h-3.5" /> {tr('Agregar')}</button>
        )}
      </div>
      {!products.length && !draft && (
        <p className="text-[11px] text-text-muted leading-snug">{tr('Agrega lo que vendes con lo que te cuesta y en cuánto lo vendes. FLOWI te dice cuánto ganas en cada uno y, al vender, cuánto te dejó.')}</p>
      )}

      {draft && (
        <div className={`border border-accent/30 p-3 space-y-2 rounded-xl t-sq`}>
          <div className="flex items-center gap-2">
            <input autoFocus value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder={tr('Ej: Tenis blancos talla 38')}
                   className={`${input} flex-1 min-w-0`} aria-label={tr('Nombre del producto')} />
            <button type="button" aria-label={tr('Cancelar')} onClick={() => { setDraft(null); setErr(''); }} className="p-1 text-text-muted"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] text-text-muted space-y-1">
              <span>{tr('Me cuesta')}</span>
              <input value={draft.cost} inputMode="numeric" placeholder={`${sym} 0`} onChange={e => setDraft({ ...draft, cost: e.target.value.replace(/[^0-9.,]/g, '') })} className={`${input} w-full text-right`} />
            </label>
            <label className="text-[11px] text-text-muted space-y-1">
              <span>{tr('Lo vendo en')}</span>
              <input value={draft.price} inputMode="numeric" placeholder={`${sym} 0`} onChange={e => setDraft({ ...draft, price: e.target.value.replace(/[^0-9.,]/g, '') })} className={`${input} w-full text-right`} />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="text-[11px] text-text-muted space-y-1">
              <span>{tr('Al por mayor')}</span>
              <input value={draft.wholesale} inputMode="numeric" placeholder={tr('Opcional')} onChange={e => setDraft({ ...draft, wholesale: e.target.value.replace(/[^0-9.,]/g, '') })} className={`${input} w-full text-right`} />
            </label>
            <label className="text-[11px] text-text-muted space-y-1">
              <span>{tr('Unidades que hay')}</span>
              <input value={draft.stock} inputMode="numeric" placeholder={tr('Opcional')} onChange={e => setDraft({ ...draft, stock: e.target.value.replace(/[^0-9]/g, '') })} className={`${input} w-full text-right`} />
            </label>
            <label className="text-[11px] text-text-muted space-y-1">
              <span>{tr('Avisar si quedan')}</span>
              <input value={draft.minStock} inputMode="numeric" placeholder={tr('Opcional')} onChange={e => setDraft({ ...draft, minStock: e.target.value.replace(/[^0-9]/g, '') })} className={`${input} w-full text-right`} />
            </label>
          </div>
          {types.length > 1 && (
            <select value={draft.biz} onChange={e => setDraft({ ...draft, biz: e.target.value })} className={`${input} w-full`} aria-label={tr('Tipo de producto')}>
              {types.map(b => <option key={b.id} value={b.id}>{b.icon} {tr(b.label)}</option>)}
            </select>
          )}
          {preview && num(draft.price) > 0 && (
            <p className={`text-xs ${preview.profit >= 0 ? 'text-accent' : 'text-red-400'}`}>
              {preview.profit >= 0
                ? tr('Ganas {a} por unidad ({b} % del precio).', { a: fmt(preview.profit), b: preview.pct })
                : tr('Pierdes {a} por unidad: lo vendes por menos de lo que te cuesta.', { a: fmt(-preview.profit) })}
            </p>
          )}
          {err && <p className="text-xs text-red-400">{err}</p>}
          <button type="button" onClick={submit} disabled={saving}
                  className={`w-full py-2 text-sm font-bold bg-accent text-black disabled:opacity-60 rounded-xl t-sq`}>
            {draft.id ? tr('Guardar cambios') : tr('Agregar producto')}
          </button>
        </div>
      )}

      {invValue > 0 && (
        <p className="text-[11px] text-text-muted">{tr('Mercancía en inventario: {a} (a lo que te costó)', { a: fmt(invValue) })}</p>
      )}
      {products.length > 0 && (
        <ul className="divide-y divide-glass-border">
          {products.map(p => {
            const mg = productMargin(p);
            const lv = stockLevel(p);
            return (
              <li key={p.id} className="py-2 flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-text-primary truncate">{p.name}</p>
                  <p className="text-[11px] text-text-muted">{tr('Cuesta {a} · lo vendes en {b}', { a: fmt(p.cost), b: fmt(p.price) })}{p.wholesale ? ` · ${tr('por mayor {a}', { a: fmt(p.wholesale) })}` : ''}</p>
                  {lv !== 'none' && (
                    <p className={`text-[11px] font-semibold ${lv === 'out' ? 'text-red-400' : lv === 'low' ? 'text-amber-400' : 'text-text-secondary'}`}>
                      {lv === 'out' ? tr('Agotado') : tr('Quedan {a}', { a: p.stock as number })}{lv === 'low' ? ` · ${tr('se está acabando')}` : ''}
                    </p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <p className={`text-sm font-bold tabular-nums ${mg.profit >= 0 ? 'text-accent' : 'text-red-400'}`}>{mg.profit < 0 ? '−' : '+'}{fmt(Math.abs(mg.profit))}</p>
                  <p className="text-[10px] text-text-muted">{tr('{a} % del precio', { a: mg.pct })}{p.cost > 0 ? ` · ${tr('{a} % sobre el costo', { a: markupPct(p) })}` : ''}</p>
                </div>
                <button type="button" aria-label={tr('Entrada o conteo de mercancía')} onClick={() => setEntryFor(p.id)}
                        className="p-1.5 text-text-muted hover:text-accent"><PackagePlus className="w-3.5 h-3.5" /></button>
                <button type="button" aria-label={tr('Editar')} onClick={() => setDraft({ id: p.id, name: p.name, cost: String(p.cost || ''), price: String(p.price || ''), wholesale: p.wholesale ? String(p.wholesale) : '', stock: tracksStock(p) ? String(p.stock) : '', minStock: typeof p.minStock === 'number' ? String(p.minStock) : '', biz: p.biz || '' })}
                        className="p-1.5 text-text-muted hover:text-accent"><Pencil className="w-3.5 h-3.5" /></button>
                <button type="button" aria-label={tr('Borrar')} disabled={saving} onClick={() => save(products.filter(x => x.id !== p.id))}
                        className="p-1.5 text-text-muted hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>
              </li>
            );
          })}
        </ul>
      )}
      {entryProduct && <StockEntrySheet product={entryProduct} biz={biz} saveBiz={saveBiz} fmt={fmt} onClose={() => setEntryFor(null)} />}
    </section>
  );
}
