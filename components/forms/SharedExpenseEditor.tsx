'use client';
import { tr } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Users, X, Plus, Search, Loader2 } from 'lucide-react';
import { useFriends } from '@/components/FriendsProvider';
import { PublicProfile, searchPeople, sendFriendRequest } from '@/lib/friends';
import { SharedPayment, equalShares, matchFriend, personKey } from '@/lib/shared';
import { AmountKeypad } from '@/components/forms/AmountKeypad';
import { displayExpr, evalAmount } from '@/lib/amountExpr';

// Borrador del formulario: los montos van como texto mientras se escriben
export interface SharedDraft {
  paidByMe: boolean;
  equal: boolean;                                 // partes iguales (se recalculan con el total)
  // Abonos y lo asumido se conservan al editar (se manejan en Compartidos)
  people: { name: string; amount: string; settledAt?: string | null; payments?: SharedPayment[]; absorbed?: number; friendUid?: string | null }[];
}

export const emptySharedDraft = (): SharedDraft => ({ paidByMe: true, equal: true, people: [{ name: '', amount: '' }] });

/** Montos de cada persona según el borrador y el total escrito. */
export function draftAmounts(d: SharedDraft, total: number, cents = false): number[] {
  const r = (n: number) => (cents ? Math.round(n * 100) / 100 : Math.round(n));
  if (!d.paidByMe) return [r(total)];
  if (d.equal) return equalShares(r(total), d.people.length, cents);
  // Cada monto puede ser una cuenta hecha con la calculadora ("382939÷2", "100000+25000")
  return d.people.map(p => r(Math.max(0, evalAmount(String(p.amount).replace(',', '.')) ?? 0)));
}

interface Props {
  draft: SharedDraft;
  total: number;             // lo escrito en "Monto"
  knownNames: string[];
  friends?: { uid: string; name: string; photo?: string | null }[]; // amigos de FLOWI: si eliges uno, el gasto le llega a su app
  linkStatus?: (friendUid: string) => string | undefined; // al editar: pendiente / aceptado / rechazado
  isTech: boolean;
  fmt: (n: number) => string;
  cents?: boolean;           // la moneda usa centavos (euro, dólar…)
  onChange: (d: SharedDraft) => void;
  onRemove: () => void;
}

export function SharedExpenseEditor({ draft, total, knownNames, friends = [], linkStatus, isTech, fmt, cents = false, onChange, onRemove }: Props) {
  // El amigo de FLOWI que corresponde a un nombre. Primero el nombre completo igual; si no, un único
  // amigo cuyo nombre esté contenido en lo escrito o al revés ("Lina" ↔ "Lina Betancourt").
  const friendFor = (name: string) => matchFriend(name, friends);
  // Al abrir un gasto guardado antes sin el enlace, se conecta solo si el nombre ya es de un amigo
  useEffect(() => {
    if (!draft.paidByMe || !friends.length) return;
    const fixed = draft.people.map(p => (p.friendUid || !p.name.trim() ? p : { ...p, friendUid: friendFor(p.name) }));
    if (fixed.some((p, i) => p.friendUid !== draft.people[i].friendUid)) onChange({ ...draft, people: fixed });
  }, [friends, draft.paidByMe]); // eslint-disable-line react-hooks/exhaustive-deps
  const [focusIdx, setFocusIdx] = useState<number | null>(null);
  // Buscar en FLOWI (por nombre o @usuario) a alguien que todavía no es tu amigo
  const { me, outgoing, gone } = useFriends();
  const [found, setFound] = useState<{ i: number; q: string; list: PublicProfile[] | null; busy: boolean; err?: string } | null>(null);
  const searchFlowi = async (i: number) => {
    const q = (draft.people[i]?.name || '').trim();
    if (!me || q.length < 2) return;
    setFound({ i, q, list: null, busy: true });
    try { setFound({ i, q, list: await searchPeople(q, me.uid), busy: false }); }
    catch { setFound({ i, q, list: [], busy: false, err: tr('No se pudo buscar. Revisa tu conexión.') }); }
  };
  const pickFound = async (i: number, p: PublicProfile) => {
    setPerson(i, { name: p.name, friendUid: p.uid });
    setFound(null); setFocusIdx(null);
    // Si no son amigos, se envía la solicitud; el gasto le llega cuando la acepte
    if (me && !friends.some(f => f.uid === p.uid) && !outgoing.some(r => r.to === p.uid)) await sendFriendRequest(me, p).catch(() => {});
  };
  const [calcIdx, setCalcIdx] = useState<number | null>(null); // persona con la calculadora abierta
  const r = (n: number) => (cents ? Math.round(n * 100) / 100 : Math.round(n));
  const amounts = draftAmounts(draft, total, cents);
  const others = r(amounts.reduce((s, a) => s + a, 0) - draft.people.reduce((s, p) => s + (p.absorbed || 0), 0));
  const mine = r(draft.paidByMe ? total - others : total);
  const box = isTech ? 'rounded-none' : 'rounded-xl';
  const chip = isTech ? 'rounded-none font-mono' : 'rounded-full';
  const input = `bg-glass border py-2 px-3 text-sm text-text-primary placeholder-text-muted focus:outline-none ${isTech ? 'border-accent/30 rounded-none focus:border-accent font-mono' : 'border-glass-border rounded-lg focus:border-accent'}`;

  const setPerson = (i: number, patch: Partial<SharedDraft['people'][number]>) =>
    onChange({ ...draft, people: draft.people.map((p, j) => (j === i ? { ...p, ...patch } : p)) });

  const used = new Set(draft.people.map(p => personKey(p.name)));
  const friendKeys = new Set(friends.map(f => personKey(f.name)));
  const usedUids = new Set(draft.people.map(p => p.friendUid).filter(Boolean));
  // Lo escrito coincide si alguna palabra del nombre empieza igual ("lin" → "Lina Betancourt")
  const startsLike = (name: string, q: string) => !q || personKey(name).startsWith(q) || personKey(name).split(/\s+/).some(w => w.startsWith(q));
  const suggestions = (i: number) => {
    const q = personKey(draft.people[i]?.name || '');
    return knownNames.filter(n => !friendKeys.has(personKey(n)) && !used.has(personKey(n)) && startsLike(n, q)).slice(0, 5);
  };
  // Amigos de FLOWI para elegir con un toque (con foto); si ya está elegido uno en esta fila, no se muestran
  const friendChoices = (i: number) => {
    const p = draft.people[i];
    if (p?.friendUid) return [];
    const q = personKey(p?.name || '');
    const list = friends.filter(f => !usedUids.has(f.uid) && startsLike(f.name, q));
    return list.length ? list : (q ? [] : friends.filter(f => !usedUids.has(f.uid)));
  };

  const setMode = (paidByMe: boolean) => {
    if (paidByMe === draft.paidByMe) return;
    // Si pagó otra persona solo importa quién pagó: se deja la primera
    onChange(paidByMe ? { ...draft, paidByMe, people: draft.people.length ? draft.people : [{ name: '', amount: '' }] }
                      : { ...draft, paidByMe, people: [draft.people[0] || { name: '', amount: '' }] });
  };

  const switchEqual = (equal: boolean) => {
    if (equal === draft.equal) return;
    // Al pasar a montos distintos, se parte de lo que daban las partes iguales
    onChange({ ...draft, equal, people: draft.people.map((p, i) => ({ ...p, amount: equal ? p.amount : String(amounts[i] || '') })) });
  };

  return (
    <div className={`border p-3 space-y-3 ${box} ${isTech ? 'border-accent/30 bg-accent/5' : 'border-accent/30 bg-accent/5'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`flex items-center gap-1.5 text-xs font-bold text-accent ${isTech ? 'font-mono uppercase tracking-wider' : ''}`}>
          <Users className="w-4 h-4" /> {tr('Gasto compartido')}
        </span>
        {total > 0 && <span className="ml-auto text-xs text-text-muted">{tr('Total')} <b className="text-text-primary">{fmt(r(total))}</b></span>}
        <button type="button" onClick={onRemove} aria-label={tr('Quitar gasto compartido')} className="p-1 text-text-muted hover:text-text-primary">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {([true, false] as const).map(v => (
          <button key={String(v)} type="button" onClick={() => setMode(v)}
                  className={`py-2 text-xs font-semibold border transition-colors ${box} ${draft.paidByMe === v ? 'border-accent bg-accent/15 text-accent' : 'border-glass-border text-text-secondary'}`}>
            {v ? tr('Yo pagué') : tr('Pagó otra persona')}
          </button>
        ))}
      </div>

      {draft.paidByMe && draft.people.length > 0 && (
        <div className="flex gap-1.5">
          {([true, false] as const).map(v => (
            <button key={String(v)} type="button" onClick={() => switchEqual(v)}
                    className={`px-2.5 py-1 text-[11px] font-semibold border ${chip} ${draft.equal === v ? 'border-accent/60 bg-accent/10 text-accent' : 'border-glass-border text-text-muted'}`}>
              {v ? tr('Partes iguales') : tr('Montos distintos')}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <p className="text-[11px] text-text-muted">
          {draft.paidByMe ? tr('¿Con quién lo compartiste? Cada persona te debe su parte.') : tr('¿Quién pagó? Le debes lo que escribiste en Monto.')}
        </p>
        {draft.people.map((p, i) => (
          <div key={i} className="space-y-1">
            <div className="flex items-center gap-2">
              <input autoComplete="off" value={p.name} placeholder={draft.paidByMe ? tr('Persona {a}', { a: i + 1 }) : tr('Nombre de quien pagó')}
                     onFocus={() => setFocusIdx(i)} onBlur={() => setTimeout(() => setFocusIdx(f => (f === i ? null : f)), 150)}
                     onChange={e => setPerson(i, { name: e.target.value, friendUid: friendFor(e.target.value) })}
                     className={`${input} flex-1 min-w-0`} aria-label={`Nombre de la persona ${i + 1}`} />
              {draft.paidByMe && (draft.equal ? (
                <button type="button" onClick={() => { switchEqual(false); setCalcIdx(i); }} title={tr('Cambiar el monto')}
                        className="w-28 text-right text-sm font-semibold text-text-secondary shrink-0 underline decoration-dotted underline-offset-4">{fmt(amounts[i] || 0)}</button>
              ) : (
                <button type="button" onClick={() => setCalcIdx(c => (c === i ? null : i))}
                        className={`${input} w-28 text-right shrink-0 truncate ${calcIdx === i ? '!border-accent' : ''}`}
                        aria-label={`Monto de ${p.name || tr('la persona {a}', { a: i + 1 })}`}>
                  {p.amount ? displayExpr(p.amount) : <span className="text-text-muted">0</span>}
                </button>
              ))}
              {draft.paidByMe && draft.people.length > 1 && (
                <button type="button" aria-label={tr('Quitar persona')} onClick={() => onChange({ ...draft, people: draft.people.filter((_, j) => j !== i) })}
                        className="p-1 text-text-muted hover:text-red-400 shrink-0"><X className="w-4 h-4" /></button>
              )}
            </div>
            {focusIdx === i && friendChoices(i).length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-semibold text-accent">🔗 {tr('Tus amigos en FLOWI: le llega a su app')}</p>
                <div className="flex gap-2 overflow-x-auto pb-1" data-no-swipe>
                  {friendChoices(i).map(f => (
                    <button key={f.uid} type="button" onMouseDown={e => e.preventDefault()}
                            onClick={() => { setPerson(i, { name: f.name, friendUid: f.uid }); setFocusIdx(null); }}
                            className={`flex items-center gap-1.5 pl-1 pr-2.5 py-1 shrink-0 border border-accent/40 bg-accent/5 text-[11px] text-text-primary hover:border-accent ${chip}`}>
                      {f.photo
                        ? <img src={f.photo} alt="" referrerPolicy="no-referrer" className="w-6 h-6 rounded-full object-cover" />
                        : <span className="w-6 h-6 rounded-full bg-accent/20 text-accent font-bold flex items-center justify-center text-[11px]">{f.name.trim().charAt(0).toUpperCase()}</span>}
                      {f.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {draft.paidByMe && !p.friendUid && !!me && p.name.trim().length >= 2 && (focusIdx === i || found?.i === i) && (
              <div className="space-y-1">
                {found?.i !== i || found.q !== p.name.trim() ? (
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => searchFlowi(i)}
                          className="flex items-center gap-1 text-[11px] font-semibold text-accent">
                    <Search className="w-3.5 h-3.5" /> {tr('Buscar «{a}» en FLOWI (nombre o @usuario)', { a: p.name.trim() })}
                  </button>
                ) : found.busy ? (
                  <p className="flex items-center gap-1 text-[11px] text-text-muted"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {tr('Buscando…')}</p>
                ) : found.list && found.list.length > 0 ? (
                  <div className="flex gap-2 overflow-x-auto pb-1" data-no-swipe>
                    {found.list.slice(0, 8).map(f => (
                      <button key={f.uid} type="button" onMouseDown={e => e.preventDefault()} onClick={() => pickFound(i, f)}
                              className={`flex items-center gap-1.5 pl-1 pr-2.5 py-1 shrink-0 border border-accent/40 bg-accent/5 text-left hover:border-accent ${chip}`}>
                        {f.photo
                          ? <img src={f.photo} alt="" referrerPolicy="no-referrer" className="w-6 h-6 rounded-full object-cover" />
                          : <span className="w-6 h-6 rounded-full bg-accent/20 text-accent font-bold flex items-center justify-center text-[11px]">{f.name.trim().charAt(0).toUpperCase()}</span>}
                        <span className="leading-tight"><span className="block text-[11px] text-text-primary">{f.name}</span><span className="block text-[9px] text-text-muted">@{f.username}</span></span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-text-muted">{found.err || tr('No encontramos a nadie así en FLOWI. Pídele su @usuario (está en Amigos).')}</p>
                )}
              </div>
            )}
            {focusIdx === i && suggestions(i).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {suggestions(i).map(n => (
                  <button key={n} type="button" onMouseDown={e => e.preventDefault()} onClick={() => { setPerson(i, { name: n, friendUid: friendFor(n) }); setFocusIdx(null); }}
                          className={`px-2.5 py-1 text-[11px] border border-glass-border text-text-secondary hover:border-accent/50 ${chip}`}>{friendFor(n) ? '🔗 ' : ''}{n}</button>
                ))}
              </div>
            )}
            {calcIdx === i && !draft.equal && draft.paidByMe && (() => {
              // Atajos para repartir; lo demás se hace con la calculadora
              const rest = r(total - amounts.reduce((s2, a, j) => (j === i ? s2 : s2 + a), 0));
              const quick: [string, number][] = [['Todo', r(total)], ['Mitad', r(total / 2)], ...(draft.people.length > 1 && rest > 0 ? [['Lo que falta', rest] as [string, number]] : [])];
              const val = evalAmount(p.amount);
              return (
                <div className={`mt-1 border ${isTech ? 'border-accent/30' : 'border-glass-border rounded-xl overflow-hidden'}`}>
                  <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2">
                    {total > 0 && quick.map(([label, v]) => (
                      <button key={label} type="button" onClick={() => setPerson(i, { amount: String(v) })}
                              className={`px-2.5 py-1 text-[11px] font-semibold border border-accent/40 text-accent ${chip}`}>{label}: {fmt(v)}</button>
                    ))}
                    {p.amount && /[+\-×÷]/.test(p.amount.replace(/^-/, '')) && val !== null && (
                      <span className="ml-auto text-xs text-text-muted">= <b className="text-text-primary">{fmt(r(val))}</b></span>
                    )}
                  </div>
                  <AmountKeypad value={p.amount} isTech={isTech} decimals={cents} nextLabel="Listo"
                                onChange={v => setPerson(i, { amount: v })}
                                onNext={() => { const v = evalAmount(draft.people[i]?.amount || ''); if (v !== null) setPerson(i, { amount: String(r(Math.max(0, v))) }); setCalcIdx(null); }} />
                </div>
              );
            })()}
            {draft.paidByMe && !p.friendUid && p.name.trim().length > 1 && friends.length > 0 && focusIdx !== i && (
              <p className="text-[10px] text-text-muted">{tr('Solo queda en tu FLOWI. Si es tu amigo en FLOWI, escribe su nombre como aparece allá o elígelo con 🔗.')}</p>
            )}
            {draft.paidByMe && p.friendUid && (
              <p className="text-[10px] text-accent">
                🔗 {(() => {
                  const st = linkStatus?.(p.friendUid!);
                  const first = p.name.split(/\s+/)[0];
                  if (gone.includes(p.friendUid!)) return tr('Esta cuenta de {a} ya no existe en FLOWI: quítala con la ✕ y elige su cuenta actual', { a: first });
                  if (!st && !friends.some(f => f.uid === p.friendUid)) return tr('Le enviamos a {a} una solicitud de amistad: el gasto le llega cuando la acepte', { a: first });
                  return st === 'accepted' ? tr('{a} lo tiene en su FLOWI', { a: first }) : st === 'rejected' ? tr('{a} no lo aceptó', { a: first })
                    : st === 'pending' ? tr('Esperando que {a} lo acepte', { a: first }) : st === 'deleted' ? tr('Se le vuelve a enviar a {a} en un momento', { a: first })
                    : tr('Le llega a {a} en su FLOWI para aceptarlo', { a: first });
                })()}
              </p>
            )}
            {(() => {
              const paid = (p.payments || []).reduce((s2, x) => s2 + x.amount, 0);
              if (p.absorbed) return <p className="text-[10px] text-amber-400">Lo asumiste como gasto tuyo ({fmt(p.absorbed)})</p>;
              if (p.settledAt) return <p className="text-[10px] text-accent">✓ Ya {draft.paidByMe ? 'te pagó' : 'le pagaste'}</p>;
              if (paid > 0) return <p className="text-[10px] text-accent">Abonado {fmt(paid)}</p>;
              return null;
            })()}
          </div>
        ))}
        {draft.paidByMe && (
          <button type="button" onClick={() => onChange({ ...draft, people: [...draft.people, { name: '', amount: '' }] })}
                  className={`flex items-center gap-1 text-xs font-semibold text-accent ${isTech ? 'font-mono' : ''}`}>
            <Plus className="w-3.5 h-3.5" /> {tr('Agregar persona')}
          </button>
        )}
      </div>

      {total > 0 && (
        <div className={`text-xs border-t pt-2 space-y-0.5 ${isTech ? 'border-accent/20' : 'border-glass-border'}`}>
          {draft.paidByMe ? (
            <>
              <p className="flex justify-between"><span className="text-text-muted">{tr('Te deben')}</span><b className="text-accent">{fmt(others)}</b></p>
              <p className="flex justify-between"><span className="text-text-muted">{tr('Tu parte (va a tus gastos)')}</span>
                <b className={mine < 0 ? 'text-red-400' : 'text-text-primary'}>{fmt(mine)}</b></p>
              {mine < 0 && <p className="text-red-400">{tr('Lo de las demás personas suma más que el total.')}</p>}
            </>
          ) : (
            <p className="flex justify-between"><span className="text-text-muted">{tr('Le debes (y va a tus gastos)')}</span><b className="text-text-primary">{fmt(mine)}</b></p>
          )}
        </div>
      )}
    </div>
  );
}

