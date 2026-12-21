'use client';
import { currentLocale, tr } from '@/lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Home, Plus, UserPlus, LogOut, Check, X, Pencil, Percent } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/components/DataProvider';
import { useFriends } from '@/components/FriendsProvider';
import { useHousehold } from '@/components/HouseholdProvider';
import { useSharedLinks } from '@/components/SharedLinksProvider';
import { Header } from '@/components/layout/Header';
import { BottomNav } from '@/components/layout/BottomNav';
import { AddExpenseModal } from '@/components/forms/AddExpenseModal';
import { updateExpense, type Transaction } from '@/lib/firestore';
import { formatCurrency } from '@/lib/format';
import { withSettled } from '@/lib/shared';
import { triggerPowerAnimation } from '@/components/dashboard/PowerAnimation';
import { Sheet } from '@/components/ui';
import { MAX_MEMBERS, cancelInvite, createHousehold, inviteToHousehold, leaveHousehold, percentages, rejectInvite, splitLabel, updateHousehold, type Household } from '@/lib/households';
import { householdEntries, memberBalances, paidByMember, type MemberBalance } from '@/lib/householdSummary';

// Hogar: pareja o familia comparten los gastos de la casa. Los gastos marcados "Del hogar" se reparten
// solos entre los miembros (lib/households.ts); aquí se ve cuánto puso cada uno y quién le debe a quién.
export default function HogarPage() {
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuth();
  const { transactions, loadingTransactions } = useData();
  const { friends } = useFriends();
  const { household, incoming, outgoing, invites, ready, accept } = useHousehold();
  const { links } = useSharedLinks();
  const fmt = (n: number) => formatCurrency(n, profile?.currency);
  useEffect(() => { if (!authLoading && !user) router.push('/login'); }, [authLoading, user, router]);

  const me = user?.uid || '';
  const myName = profile?.name || user?.displayName || tr('Yo');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [inviting, setInviting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [splitDraft, setSplitDraft] = useState<Record<string, string> | null>(null);
  const [confirm, setConfirm] = useState<{ text: string; run: () => Promise<void> } | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await fn(); } catch (e: any) {
      console.error('Hogar', e);
      setError(e?.message === 'full' ? tr('Ese hogar ya tiene 6 personas.') : e?.message === 'gone' ? tr('Ese hogar ya no existe.') : tr('No se pudo hacer el cambio. Revisa tu conexión e inténtalo otra vez.'));
    } finally { setBusy(false); }
  };

  // Total de cada gasto que pagó otro miembro (viene en el enlace)
  const totals = useMemo(() => Object.fromEntries(links.filter(l => l.total).map(l => [l.id, l.total!])), [links]);
  const entries = useMemo(() => household ? householdEntries(transactions, household.id, me, totals) : [], [transactions, household, me, totals]);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const paid = useMemo(() => paidByMember(entries, monthStart, nextMonth), [entries]); // eslint-disable-line react-hooks/exhaustive-deps
  const monthTotal = Object.values(paid).reduce((s, v) => s + v, 0);
  const balances = useMemo(() => memberBalances(entries, me), [entries, me]);
  const monthEntries = entries.filter(e => e.date >= monthStart && e.date < nextMonth);

  const nameOf = (h: Household, uid: string) => (uid === me ? tr('Tú') : (h.names[uid] || tr('Miembro')).split(' ')[0]);

  // Saldar con un miembro: todo lo pendiente del hogar con esa persona queda pagado (en los dos lados)
  const settle = (b: MemberBalance<Transaction>) => run(async () => {
    const byTx = new Map<string, { tx: Transaction; idx: number[] }>();
    for (const e of b.entries) {
      const cur = byTx.get(e.tx.id!) || { tx: e.tx, idx: [] };
      cur.idx.push(e.index);
      byTx.set(e.tx.id!, cur);
    }
    triggerPowerAnimation(Math.abs(b.net) || b.owesMe || b.iOwe, 'abono');
    for (const { tx, idx } of Array.from(byTx.values())) {
      await updateExpense(tx.id!, { shared: withSettled(tx.shared!, idx, true, new Date()) });
    }
  });

  const box = 'glass-card glass-static rounded-2xl t-sq';
  const btn = 'rounded-xl t-sq';

  if (!user || user.isAnonymous) {
    return (
      <div className="relative min-h-screen flex flex-col bg-deep">
        <Header />
        <main className="flex-1 max-w-2xl mx-auto w-full p-4 pb-32">
          <div className={`p-6 text-center space-y-2 ${box}`}>
            <Home className="w-10 h-10 text-accent/40 mx-auto" />
            <p className="text-sm text-text-primary font-medium">{tr('Para tener un Hogar necesitas una cuenta')}</p>
            <p className="text-xs text-text-muted">{tr('Inicia sesión con Google para compartir los gastos de la casa con tu pareja o tu familia.')}</p>
          </div>
        </main>
        <BottomNav />
      </div>
    );
  }

  const invitable = household ? friends.filter(f => !household.members.includes(f.uid)
    && !invites.some(i => i.household === household.id && i.to === f.uid && i.status === 'pending')) : [];
  const pct = household ? percentages(household) : {};

  return (
    <div className="relative min-h-screen flex flex-col bg-deep">
      <Header />
      <main className="relative flex-1 max-w-2xl mx-auto w-full p-4 pb-32 space-y-5 animate-fade-in-up t-mono">
        <div className="flex items-center gap-3">
          <Link href="/servicios" aria-label={tr('Volver a Servicios')} className="p-2 -ml-2 bg-glass border rounded-full t-sq t-hi t-line-30">
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold leading-tight truncate t-title t-wide">{household ? household.name : tr('Hogar')}</h1>
            <p className="text-xs text-text-muted">{tr('Los gastos de la casa, entre todos y sin enredos.')}</p>
          </div>
          {household && (
            <button type="button" onClick={() => { setName(household.name); setRenaming(true); }} aria-label={tr('Cambiar el nombre')}
                    className="ml-auto p-2 text-text-muted hover:text-text-primary">
              <Pencil className="w-4 h-4" />
            </button>
          )}
        </div>

        {error && <p className="text-xs text-[var(--red)]">{error}</p>}

        {/* Invitaciones recibidas */}
        {incoming.map(inv => (
          <div key={inv.id} className={`p-4 space-y-3 border border-accent/40 ${box}`}>
            <p className="text-sm text-text-primary">
              🏠 {tr('{a} te invitó a su hogar «{h}».', { a: inv.fromName.split(' ')[0], h: inv.householdName })}
            </p>
            <p className="text-xs text-text-muted">{tr('Los gastos que marquen «Del hogar» se reparten solos entre ustedes. Tus otros gastos siguen siendo privados.')}</p>
            {household && <p className="text-xs text-text-muted">{tr('Ya estás en otro hogar: para entrar a este, primero sal del tuyo.')}</p>}
            <div className="flex gap-2">
              <button type="button" disabled={busy || !!household} onClick={() => run(() => accept(inv))}
                      className={`flex-1 py-2 text-sm font-bold bg-accent text-white disabled:opacity-40 ${btn} t-cta`}>
                <Check className="w-4 h-4 inline -mt-0.5" /> {tr('Entrar al hogar')}
              </button>
              <button type="button" disabled={busy} onClick={() => run(() => rejectInvite(inv))}
                      className={`px-4 py-2 text-sm font-semibold border border-glass-border text-text-secondary ${btn}`}>
                {tr('No, gracias')}
              </button>
            </div>
          </div>
        ))}

        {!ready || loadingTransactions ? (
          <div className="flex justify-center py-12"><div className="w-8 h-8 rounded-full border-2 border-accent border-t-transparent animate-spin" /></div>
        ) : !household ? (
          // ── Crear el hogar ──
          <div className={`p-5 space-y-4 ${box}`}>
            <div className="text-center space-y-2">
              <Home className="w-10 h-10 text-accent mx-auto" />
              <p className="text-sm text-text-primary font-semibold">{tr('Crea tu Hogar')}</p>
              <p className="text-xs text-text-muted">
                {tr('Invita a tu pareja o a tu familia (hasta 6 personas, deben ser tus amigos en FLOWI). Al registrar el arriendo, el mercado o los servicios, marca «Del hogar»: se reparte solo y aquí ven quién le debe a quién.')}
              </p>
            </div>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40}
                   placeholder={tr('Nombre, por ejemplo «Casa {a}»', { a: myName.split(' ').slice(-1)[0] })}
                   className="w-full px-3 py-2.5 text-sm bg-glass border border-glass-border rounded-xl text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent t-sq" />
            <button type="button" disabled={busy}
                    onClick={() => run(() => createHousehold(me, myName, name.trim() || tr('Casa {a}', { a: myName.split(' ').slice(-1)[0] })))}
                    className={`w-full py-3 text-sm font-bold bg-accent text-white disabled:opacity-40 ${btn} t-cta t-wide`}>
              <Plus className="w-4 h-4 inline -mt-0.5" /> {tr('Crear hogar')}
            </button>
          </div>
        ) : (
          <>
            {/* ── Miembros ── */}
            <section className={`p-4 space-y-3 ${box}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">{tr('Miembros')} ({household.members.length}/{MAX_MEMBERS})</h2>
                <span className="text-[11px] text-text-muted">{splitLabel(household, tr('Partes iguales'))}</span>
              </div>
              <ul className="space-y-2">
                {household.members.map(uid => (
                  <li key={uid} className="flex items-center gap-2">
                    <span className="w-8 h-8 flex items-center justify-center shrink-0 text-xs font-bold rounded-full bg-accent/15 text-accent">
                      {(household.names[uid] || '?').charAt(0).toUpperCase()}
                    </span>
                    <span className="flex-1 min-w-0 text-sm text-text-primary truncate">
                      {uid === me ? `${household.names[uid] || myName} (${tr('tú')})` : household.names[uid] || tr('Miembro')}
                    </span>
                    <span className="text-xs text-text-muted tabular-nums">{Math.round(pct[uid] || 0)} %</span>
                    {household.owner === me && uid !== me && (
                      <button type="button" aria-label={tr('Sacar del hogar')} disabled={busy}
                              onClick={() => setConfirm({ text: tr('¿Sacar a {a} del hogar? Lo que ya se repartió queda igual.', { a: household.names[uid] || '' }), run: () => leaveHousehold(household, uid) })}
                              className="p-1 text-text-muted hover:text-[var(--red)]"><X className="w-4 h-4" /></button>
                    )}
                  </li>
                ))}
                {outgoing.map(inv => (
                  <li key={inv.id} className="flex items-center gap-2 opacity-70">
                    <span className="w-8 h-8 flex items-center justify-center shrink-0 text-xs rounded-full border border-dashed border-glass-border">…</span>
                    <span className="flex-1 min-w-0 text-sm text-text-secondary truncate">
                      {friends.find(f => f.uid === inv.to)?.name || tr('Invitación')} · {tr('invitación enviada')}
                    </span>
                    <button type="button" aria-label={tr('Cancelar invitación')} disabled={busy} onClick={() => run(() => cancelInvite(inv))}
                            className="p-1 text-text-muted hover:text-[var(--red)]"><X className="w-4 h-4" /></button>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                {household.members.length + outgoing.length < MAX_MEMBERS && (
                  <button type="button" onClick={() => setInviting(true)}
                          className={`px-3 py-2 text-xs font-semibold border border-accent/40 text-accent ${btn}`}>
                    <UserPlus className="w-4 h-4 inline -mt-0.5" /> {tr('Invitar')}
                  </button>
                )}
                {household.members.length > 1 && (
                  <button type="button" onClick={() => setSplitDraft(Object.fromEntries(household.members.map(m => [m, String(Math.round((pct[m] || 0) * 100) / 100)])))}
                          className={`px-3 py-2 text-xs font-semibold border border-glass-border text-text-secondary ${btn}`}>
                    <Percent className="w-4 h-4 inline -mt-0.5" /> {tr('Cambiar reparto')}
                  </button>
                )}
                <button type="button" disabled={busy}
                        onClick={() => setConfirm({ text: household.members.length > 1 ? tr('¿Salir del hogar? Lo que ya se repartió queda igual en tus gastos.') : tr('¿Borrar el hogar?'), run: () => leaveHousehold(household, me) })}
                        className={`ml-auto px-3 py-2 text-xs font-semibold text-text-muted ${btn}`}>
                  <LogOut className="w-4 h-4 inline -mt-0.5" /> {household.members.length > 1 ? tr('Salir') : tr('Borrar')}
                </button>
              </div>
              {household.members.length < 2 && (
                <p className="text-xs text-text-muted">{tr('Invita al menos a una persona para empezar a repartir gastos.')}</p>
              )}
            </section>

            {/* ── Este mes ── */}
            <section className={`p-4 space-y-3 ${box}`}>
              <div className="flex items-baseline justify-between">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  {now.toLocaleDateString(currentLocale(), { month: 'long', year: 'numeric' })}
                </h2>
                <span className="text-lg font-bold text-text-primary tabular-nums">{fmt(monthTotal)}</span>
              </div>
              <ul className="space-y-1.5">
                {household.members.map(uid => {
                  const v = paid[uid] || 0;
                  return (
                    <li key={uid} className="text-xs">
                      <div className="flex justify-between text-text-secondary">
                        <span>{tr('Puso {a}', { a: nameOf(household, uid) })}</span>
                        <span className="tabular-nums text-text-primary font-semibold">{fmt(v)}</span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-glass overflow-hidden">
                        <div className="h-full bg-accent" style={{ width: `${monthTotal ? Math.round((v / monthTotal) * 100) : 0}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="text-[11px] text-text-muted">{tr('Solo cuentan los gastos que ves en tu FLOWI: los tuyos y los que te llegaron del hogar.')}</p>
            </section>

            {/* ── Quién le debe a quién ── */}
            {household.members.length > 1 && (
              <section className="space-y-2">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">{tr('Cuentas entre ustedes')}</h2>
                {balances.length === 0 ? (
                  <p className={`p-4 text-sm text-text-secondary ${box}`}>✓ {tr('Están a paz y salvo.')}</p>
                ) : balances.map(b => {
                  const who = household.names[b.uid] || friends.find(f => f.uid === b.uid)?.name || tr('Ex miembro');
                  const first = who.split(' ')[0];
                  return (
                    <div key={b.uid} className={`p-4 flex items-center gap-3 ${box}`}>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-text-primary">
                          {b.net > 0 ? tr('{a} te debe', { a: first }) : b.net < 0 ? tr('Le debes a {a}', { a: first }) : tr('Con {a} se cruzan las cuentas', { a: first })}
                        </p>
                        <p className="text-[11px] text-text-muted">{b.entries.length} {b.entries.length === 1 ? tr('gasto pendiente') : tr('gastos pendientes')}</p>
                      </div>
                      <span className={`text-sm font-bold tabular-nums ${b.net > 0 ? 'text-accent' : b.net < 0 ? 'text-[var(--red)]' : 'text-text-muted'}`}>{fmt(Math.abs(b.net))}</span>
                      <button type="button" disabled={busy}
                              onClick={() => setConfirm({
                                text: b.net >= 0
                                  ? tr('¿{a} ya te pagó todo ({b})? Los gastos del hogar con {a} quedan saldados.', { a: first, b: fmt(b.owesMe) })
                                  : tr('¿Ya le pagaste todo a {a} ({b})? Los gastos del hogar con {a} quedan saldados.', { a: first, b: fmt(b.iOwe) }),
                                run: () => settle(b),
                              })}
                              className={`px-3 py-2 text-xs font-semibold border border-accent/40 text-accent ${btn}`}>
                        {tr('Saldar')}
                      </button>
                    </div>
                  );
                })}
                <Link href="/servicios/compartidos" className="block text-center text-[11px] font-semibold text-accent">
                  {tr('Ver el detalle y los abonos en Gastos compartidos')}
                </Link>
              </section>
            )}

            {/* ── Gastos del hogar este mes ── */}
            {household.members.length > 1 && (
              <section className="space-y-2">
                <button type="button" onClick={() => setAdding(true)}
                        className={`w-full py-3 text-sm font-bold inline-flex items-center justify-center gap-2 bg-accent text-white ${btn} t-cta t-wide`}>
                  <Plus className="w-4 h-4" /> {tr('Nuevo gasto del hogar')}
                </button>
                {monthEntries.length === 0 ? (
                  <p className="text-xs text-text-muted text-center py-4">
                    {tr('Todavía no hay gastos del hogar este mes. Al registrar un gasto, activa «🏠 Del hogar».')}
                  </p>
                ) : (
                  <ul className={`divide-y divide-glass-border ${box}`}>
                    {monthEntries.map(e => (
                      <li key={e.tx.id}>
                        <button type="button" onClick={() => setEditing(e.tx)} className="w-full flex items-center gap-2 px-4 py-2.5 text-left">
                          <div className="flex-1 min-w-0">
                            <p className="text-xs text-text-primary truncate">{e.tx.description?.trim() || tr(e.tx.category)}</p>
                            <p className="text-[10px] text-text-muted">
                              {e.date.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' })} · {e.payer === me ? tr('pagaste tú') : tr('pagó {a}', { a: nameOf(household, e.payer) })}
                            </p>
                          </div>
                          <span className="text-xs font-semibold tabular-nums text-text-primary">{fmt(e.total)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </main>
      <BottomNav />

      {/* Invitar a un amigo */}
      {inviting && household && (
        <Overlay onClose={() => setInviting(false)} title={tr('Invitar al hogar')}>
          {invitable.length === 0 ? (
            <div className="space-y-3 text-center">
              <p className="text-sm text-text-secondary">{tr('Solo puedes invitar a tus amigos de FLOWI. Primero agrégalos en Amigos.')}</p>
              <Link href="/amigos" className={`inline-block px-4 py-2 text-sm font-semibold bg-accent text-white ${btn}`}>{tr('Ir a Amigos')}</Link>
            </div>
          ) : (
            <ul className="space-y-2">
              {invitable.map(f => (
                <li key={f.uid}>
                  <button type="button" disabled={busy}
                          onClick={() => run(async () => {
                            // Si ya la habían invitado y no aceptó, se borra la vieja y se envía otra
                            const old = invites.find(i => i.household === household.id && i.to === f.uid);
                            if (old) await cancelInvite(old);
                            await inviteToHousehold(household, me, myName, f.uid);
                            setInviting(false);
                          })}
                          className={`w-full flex items-center gap-2 p-3 border border-glass-border text-left hover:border-accent/50 ${btn}`}>
                    <span className="w-8 h-8 flex items-center justify-center shrink-0 text-xs font-bold rounded-full bg-accent/15 text-accent">{f.name.charAt(0).toUpperCase()}</span>
                    <span className="flex-1 text-sm text-text-primary truncate">{f.name}</span>
                    <UserPlus className="w-4 h-4 text-accent" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Overlay>
      )}

      {/* Cambiar el nombre */}
      {renaming && household && (
        <Overlay onClose={() => setRenaming(false)} title={tr('Nombre del hogar')}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus
                 className="w-full px-3 py-2.5 text-sm bg-glass border border-glass-border rounded-xl text-text-primary focus:outline-none focus:border-accent t-sq" />
          <button type="button" disabled={busy || !name.trim()}
                  onClick={() => run(async () => { await updateHousehold(household.id, { name: name.trim().slice(0, 40) }); setRenaming(false); })}
                  className={`mt-3 w-full py-2.5 text-sm font-bold bg-accent text-white disabled:opacity-40 ${btn}`}>{tr('Guardar')}</button>
        </Overlay>
      )}

      {/* Reparto: partes iguales o porcentajes */}
      {splitDraft && household && (() => {
        const sum = household.members.reduce((s, m) => s + (Number((splitDraft[m] || '').replace(',', '.')) || 0), 0);
        const ok = Math.abs(sum - 100) < 0.01;
        return (
          <Overlay onClose={() => setSplitDraft(null)} title={tr('¿Cómo se reparten los gastos?')}>
            <p className="text-xs text-text-muted mb-3">{tr('Por ejemplo 60/40 si uno gana más. Aplica a los gastos nuevos del hogar.')}</p>
            <ul className="space-y-2">
              {household.members.map(m => (
                <li key={m} className="flex items-center gap-2">
                  <span className="flex-1 text-sm text-text-primary truncate">{household.names[m] || tr('Miembro')}</span>
                  <input inputMode="decimal" value={splitDraft[m] || ''} onChange={(e) => setSplitDraft({ ...splitDraft, [m]: e.target.value })}
                         className="w-20 px-2 py-1.5 text-sm text-right bg-glass border border-glass-border rounded-lg text-text-primary focus:outline-none focus:border-accent t-sq" />
                  <span className="text-sm text-text-muted">%</span>
                </li>
              ))}
            </ul>
            <p className={`mt-2 text-xs ${ok ? 'text-text-muted' : 'text-[var(--red)]'}`}>{tr('Suma: {a} % (debe dar 100 %)', { a: Math.round(sum * 100) / 100 })}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy}
                      onClick={() => run(async () => { await updateHousehold(household.id, { split: null }); setSplitDraft(null); })}
                      className={`flex-1 py-2.5 text-sm font-semibold border border-glass-border text-text-secondary ${btn}`}>{tr('Partes iguales')}</button>
              <button type="button" disabled={busy || !ok}
                      onClick={() => run(async () => {
                        await updateHousehold(household.id, { split: Object.fromEntries(household.members.map(m => [m, Number((splitDraft[m] || '0').replace(',', '.'))])) });
                        setSplitDraft(null);
                      })}
                      className={`flex-1 py-2.5 text-sm font-bold bg-accent text-white disabled:opacity-40 ${btn}`}>{tr('Guardar')}</button>
            </div>
          </Overlay>
        );
      })()}

      {/* Confirmar (salir, sacar a alguien, saldar) */}
      {confirm && (
        <Overlay onClose={() => setConfirm(null)} title={tr('¿Seguro?')}>
          <p className="text-sm text-text-secondary">{confirm.text}</p>
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => setConfirm(null)} className={`flex-1 py-2.5 text-sm font-semibold border border-glass-border text-text-secondary ${btn}`}>{tr('Cancelar')}</button>
            <button type="button" disabled={busy} onClick={() => { const c = confirm; setConfirm(null); run(c.run); }}
                    className={`flex-1 py-2.5 text-sm font-bold bg-accent text-white ${btn}`}>{tr('Sí')}</button>
          </div>
        </Overlay>
      )}

      {(adding || editing) && (
        <AddExpenseModal onClose={() => { setAdding(false); setEditing(null); }} transactionToEdit={editing || undefined}
                         initialHousehold={adding} />
      )}
    </div>
  );
}

// Ventana simple de esta página (usa la ventana común de la app)
function Overlay({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Sheet variant="dialog" backdrop="theme" onClose={onClose} z={200} className="max-w-sm p-5 text-text-primary t-edge t-deep t-acc">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-base font-bold font-syne">{title}</h3>
        <button type="button" onClick={onClose} aria-label={tr('Cerrar')} className="p-1 text-text-muted hover:text-text-primary"><X className="w-5 h-5" /></button>
      </div>
      {children}
    </Sheet>
  );
}
