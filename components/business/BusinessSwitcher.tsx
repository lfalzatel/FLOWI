'use client';
import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { Check, Crown, Pencil, Plus, Store, Trash2, X } from 'lucide-react';
import { Business, maxBusinesses, newBizId } from '@/lib/businesses';
import { showLimit } from '@/lib/plans';

// Nombre del negocio abierto y cambio entre negocios (gratis 1, Premium hasta 3).
export function BusinessSwitcher({ isTech, card, list, active, premium, select, saveList }: {
  isTech: boolean; card: string; list: Business[]; active: Business; premium: boolean;
  select: (id: string) => void; saveList: (l: Business[]) => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null); // nombre en edición
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const max = maxBusinesses(premium);
  const chip = isTech ? 'rounded-none' : 'rounded-full';
  const input = `flex-1 min-w-0 bg-glass border py-2 px-3 text-sm text-text-primary placeholder-text-muted focus:outline-none ${isTech ? 'border-accent/30 rounded-none font-mono' : 'border-glass-border rounded-lg focus:border-accent'}`;

  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const rename = () => run(async () => {
    const name = (editing || '').trim().slice(0, 40);
    if (name) await saveList(list.map(b => (b.id === active.id ? { ...b, name } : b)));
    setEditing(null);
  });
  const create = () => run(async () => {
    const name = newName.trim().slice(0, 40);
    if (!name) return;
    const b: Business = { id: newBizId(), name, types: [], products: [] };
    await saveList([...list, b]);
    select(b.id); setAdding(false); setNewName('');
  });
  const startAdd = () => {
    if (list.length >= max) { if (!premium) showLimit('businesses'); return; }
    setAdding(true);
  };
  // Solo se pueden borrar los negocios agregados (el primero guarda los movimientos de antes)
  const remove = () => run(async () => {
    if (active.id === list[0].id) return;
    if (!window.confirm(tr('¿Quitar el negocio {a}? Sus ventas y costos se quedan en tus movimientos.', { a: active.name }))) return;
    await saveList(list.filter(b => b.id !== active.id));
    select(list[0].id);
  });

  return (
    <section className={`${card} p-4 space-y-3`} data-tour="biz-name">
      {editing === null ? (
        <div className="flex items-center gap-2">
          <Store className="w-5 h-5 text-accent shrink-0" />
          <p className={`flex-1 min-w-0 truncate text-lg font-bold ${isTech ? 'text-accent uppercase' : 'text-text-primary font-syne'}`}>{active.name}</p>
          <button type="button" aria-label={tr('Cambiar el nombre')} onClick={() => setEditing(active.name)} className="p-1.5 text-text-muted hover:text-accent"><Pencil className="w-4 h-4" /></button>
          {active.id !== list[0].id && (
            <button type="button" aria-label={tr('Quitar este negocio')} onClick={remove} disabled={busy} className="p-1.5 text-text-muted hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <input autoFocus value={editing} maxLength={40} onChange={e => setEditing(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') rename(); }}
                 placeholder={tr('Ej: Zapatería Lucía')} className={input} aria-label={tr('Nombre del negocio')} />
          <button type="button" aria-label={tr('Guardar')} onClick={rename} disabled={busy} className="p-1.5 text-accent"><Check className="w-5 h-5" /></button>
          <button type="button" aria-label={tr('Cancelar')} onClick={() => setEditing(null)} className="p-1.5 text-text-muted"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {list.length > 1 && list.map(b => (
          <button key={b.id} type="button" onClick={() => select(b.id)}
                  className={`px-3 py-1 text-xs border ${chip} ${b.id === active.id ? 'border-accent bg-accent/15 text-accent font-semibold' : 'border-glass-border text-text-secondary'}`}>{b.name}</button>
        ))}
        {!adding && (
          <button type="button" onClick={startAdd}
                  className={`px-3 py-1 text-xs border border-dashed border-accent/40 text-accent inline-flex items-center gap-1 ${chip}`}>
            <Plus className="w-3.5 h-3.5" /> {tr('Otro negocio')}
            {!premium && <Crown className="w-3 h-3 text-amber-400" />}
          </button>
        )}
      </div>
      {adding && (
        <div className="flex items-center gap-2">
          <input autoFocus value={newName} maxLength={40} onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') create(); }}
                 placeholder={tr('Nombre del nuevo negocio')} className={input} aria-label={tr('Nombre del nuevo negocio')} />
          <button type="button" aria-label={tr('Crear')} onClick={create} disabled={busy || !newName.trim()} className="p-1.5 text-accent disabled:opacity-40"><Check className="w-5 h-5" /></button>
          <button type="button" aria-label={tr('Cancelar')} onClick={() => { setAdding(false); setNewName(''); }} className="p-1.5 text-text-muted"><X className="w-4 h-4" /></button>
        </div>
      )}
      {premium && list.length >= max && <p className="text-[11px] text-text-muted">{tr('Tienes {a} negocios, el máximo.', { a: max })}</p>}
    </section>
  );
}
