'use client';
import { tr, currentLocale } from '@/lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Trophy, Gift, Users, Eye, EyeOff, Loader2, Globe2, Medal as MedalIcon } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { BottomNav } from '@/components/layout/BottomNav';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/components/ThemeProvider';
import { useFriends } from '@/components/FriendsProvider';
import { Avatar } from '@/components/friends/Avatar';
import { FriendActions } from '@/components/friends/FriendActions';
import { Medal } from '@/components/ranking/Medal';
import { currentMonth, loadAwardsYear, loadMyRank, loadRanking, setRankingVisible } from '@/lib/ranking';
import {
  PRIZE_DAYS, PRIZE_PLACES, RankAwardsMonth, RankEntry, daysLeftInMonth, daysToNext, medalTally, placeOf, shiftMonth,
} from '@/lib/rankingCore';

// Ranking del mes: quién registró más días. Los 3 primeros ganan una semana de Premium (functions/ranking.js).
// Solo aparecen quienes aceptan; se ve nombre, foto, @usuario y días, nunca montos ni categorías.
// Pestañas: Todos · Amigos (solo tú y tus amigos) · Medallero (medallas del año y podio de cada mes).

const FIRST_MONTH = '2026-12'; // el ranking empezó en diciembre de 2026
type Tab = 'todos' | 'amigos' | 'medallero';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const monthLabel = (m: string, withYear = true) =>
  cap(new Date(`${m}-15T12:00:00`).toLocaleDateString(currentLocale(), withYear ? { month: 'long', year: 'numeric' } : { month: 'long' }));

export default function RankingPage() {
  const { user, profile } = useAuth();
  const { theme } = useTheme();
  const isTech = theme === 'cyberpunk' || theme === 'kiloCode';
  const { friends } = useFriends();
  const nowMonth = currentMonth();
  const [tab, setTab] = useState<Tab>('todos');
  const [month, setMonth] = useState(nowMonth);
  const [year, setYear] = useState(Number(nowMonth.slice(0, 4)));
  const [list, setList] = useState<RankEntry[] | null>(null);
  const [mine, setMine] = useState<RankEntry | null>(null);
  const [awards, setAwards] = useState<RankAwardsMonth[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const visible = (profile as any)?.rankingVisible as boolean | undefined;
  const isNow = month === nowMonth;

  const reload = () => {
    if (!user) return;
    setError(false);
    setList(null);
    Promise.all([loadRanking(month), loadMyRank(user.uid, month)])
      .then(([l, m]) => { setList(l); setMine(m); })
      .catch(() => { setList([]); setError(true); });
  };
  useEffect(reload, [user?.uid, month]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user || tab !== 'medallero') return;
    setAwards(null);
    loadAwardsYear(year).then(setAwards).catch(() => setAwards([]));
  }, [user?.uid, tab, year]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = async (v: boolean) => {
    if (!user) return;
    setSaving(true);
    try { await setRankingVisible(user.uid, v, nowMonth); reload(); } finally { setSaving(false); }
  };

  // Amigos: tú y tus amigos que aceptaron aparecer (los demás no se pueden ver)
  const friendIds = useMemo(() => new Set(friends.map(f => f.uid)), [friends]);
  const shown = useMemo(() => {
    if (!list) return null;
    if (tab !== 'amigos') return list;
    const l = list.filter(e => friendIds.has(e.uid) || e.uid === user?.uid);
    if (mine && !l.some(e => e.uid === mine.uid) && (mine.count || 0) > 0) return [...l, mine].sort((a, b) => b.count - a.count);
    return l;
  }, [list, tab, friendIds, mine, user?.uid]);

  const myDays = mine?.count || 0;
  const place = shown && user ? placeOf(shown, user.uid) : null;
  const toNext = shown && user ? daysToNext(shown, user.uid) : 0;
  const left = daysLeftInMonth();
  const card = `p-4 ${isTech ? 'border border-accent/30 rounded-none bg-deep' : 'glass-card rounded-2xl'}`;
  const pill = isTech ? 'rounded-none' : 'rounded-xl';

  const tabs: { id: Tab; label: string; icon: typeof Trophy }[] = [
    { id: 'todos', label: tr('Todos'), icon: Globe2 },
    { id: 'amigos', label: tr('Amigos'), icon: Users },
    { id: 'medallero', label: tr('Medallero'), icon: MedalIcon },
  ];

  // Selector ‹ mes › o ‹ año ›
  const Stepper = ({ label, sub, onPrev, onNext, prevOk, nextOk }: { label: string; sub: string; onPrev: () => void; onNext: () => void; prevOk: boolean; nextOk: boolean }) => (
    <div className={`flex items-center justify-between px-2 py-1.5 border border-accent/30 bg-accent/10 ${isTech ? 'rounded-none' : 'rounded-full'}`}>
      <button type="button" onClick={onPrev} disabled={!prevOk} aria-label={tr('Anterior')}
              className={`p-2 text-accent disabled:opacity-25 ${isTech ? 'rounded-none' : 'rounded-full hover:bg-accent/15'}`}><ChevronLeft className="w-5 h-5" /></button>
      <div className="text-center leading-tight">
        <p className="text-[10px] font-bold uppercase tracking-widest text-accent/80">{sub}</p>
        <p className="text-base font-bold text-text-primary">{label}</p>
      </div>
      <button type="button" onClick={onNext} disabled={!nextOk} aria-label={tr('Siguiente')}
              className={`p-2 text-accent disabled:opacity-25 ${isTech ? 'rounded-none' : 'rounded-full hover:bg-accent/15'}`}><ChevronRight className="w-5 h-5" /></button>
    </div>
  );

  const tally = awards ? medalTally(awards) : null;

  return (
    <div className="relative min-h-screen flex flex-col bg-deep">
      <Header />
      <main className={`relative flex-1 pb-32 p-4 pt-2 max-w-2xl mx-auto w-full space-y-4 ${isTech ? 'font-mono' : ''}`}>
        <div className="flex items-center gap-3">
          <Link href="/" aria-label={tr('Volver')}
                className={`p-2 -ml-2 bg-glass border transition-colors ${isTech ? 'border-accent/30 rounded-none text-accent' : 'border-glass-border rounded-full text-text-primary'}`}>
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <h1 className={`text-2xl font-bold leading-tight ${isTech ? 'text-accent uppercase tracking-wider' : 'font-syne text-text-primary'}`}>{tr('Ranking del mes')}</h1>
        </div>

        {/* Premio */}
        <div className={`${card} flex items-center gap-3`}>
          <div className="w-11 h-11 shrink-0 rounded-2xl bg-amber-400/15 flex items-center justify-center"><Gift className="w-6 h-6 text-amber-500" /></div>
          <p className="text-sm text-text-secondary leading-snug">
            {tr('Los {a} primeros del mes ganan {b} días de Premium. Cuenta cada día en que registras algo.', { a: PRIZE_PLACES, b: PRIZE_DAYS })}
          </p>
        </div>

        {/* Permiso para aparecer (la primera vez se pregunta) */}
        {visible === undefined && (
          <div className={`${card} space-y-3`}>
            <p className="font-semibold text-text-primary">{tr('¿Quieres aparecer en el ranking?')}</p>
            <p className="text-xs text-text-secondary leading-relaxed">
              {tr('Otras personas de FLOWI verán tu nombre, tu foto, tu @usuario y cuántos días registraste este mes. Nunca tus montos ni tus categorías. Puedes cambiarlo cuando quieras.')}
            </p>
            <div className="flex gap-2">
              <button type="button" disabled={saving} onClick={() => choose(true)}
                      className={`flex-1 py-2.5 text-sm font-bold bg-accent text-black disabled:opacity-60 ${pill}`}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : tr('Sí, quiero competir')}
              </button>
              <button type="button" disabled={saving} onClick={() => choose(false)}
                      className={`flex-1 py-2.5 text-sm font-semibold border border-glass-border text-text-secondary ${pill}`}>
                {tr('Ahora no')}
              </button>
            </div>
          </div>
        )}

        {/* Pestañas */}
        <div className={`grid grid-cols-3 gap-1 p-1 border border-glass-border bg-glass ${isTech ? 'rounded-none' : 'rounded-2xl'}`} role="tablist">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                    className={`flex items-center justify-center gap-1.5 py-2 text-sm font-semibold transition-colors ${pill} ${
                      tab === id ? 'bg-accent text-black shadow-md' : 'text-text-secondary hover:text-text-primary'}`}>
              <Icon className="w-4 h-4" />{label}
            </button>
          ))}
        </div>

        {tab !== 'medallero' ? (
          <>
            <Stepper label={monthLabel(month)} sub={isNow ? tr('Este mes') : tr('Mes anterior')}
                     onPrev={() => setMonth(m => shiftMonth(m, -1))} onNext={() => setMonth(m => shiftMonth(m, 1))}
                     prevOk={month > FIRST_MONTH} nextOk={month < nowMonth} />

            {/* Mi puesto (solo en el mes actual) */}
            {isNow && visible !== undefined && (
              <div className={`${card} space-y-2`}>
                <div className="flex items-center gap-3">
                  {place && place <= 3 && (myDays > 0) ? <Medal place={place} size={34} /> : <Trophy className="w-6 h-6 text-amber-500 shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-text-primary">
                      {myDays === 0 ? tr('Aún no tienes días este mes')
                        : place ? tr('Vas #{a} con {b} días', { a: place, b: myDays })
                        : tr('Llevas {a} días este mes', { a: myDays })}
                    </p>
                    <p className="text-xs text-text-muted">
                      {place && place > 1 ? tr('Te faltan {a} días para subir un puesto · quedan {b} días del mes', { a: toNext, b: left })
                        : place === 1 ? tr('¡Vas primero! Quedan {a} días del mes', { a: left })
                        : tr('Registra algo hoy para sumar un día · quedan {a} días del mes', { a: left })}
                    </p>
                  </div>
                </div>
                <button type="button" disabled={saving} onClick={() => choose(!visible)}
                        className="flex items-center gap-1.5 text-xs text-text-secondary hover:text-text-primary">
                  {visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  {visible ? tr('Apareces en el ranking · toca para ocultarte') : tr('No apareces en el ranking · toca para participar')}
                </button>
              </div>
            )}

            {/* Lista */}
            <div className={card}>
              {shown === null ? (
                <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-accent" /></div>
              ) : error ? (
                <p className="text-sm text-text-muted text-center py-6">{tr('No se pudo cargar el ranking. Revisa tu conexión.')}</p>
              ) : shown.length === 0 ? (
                <div className="text-center py-6 space-y-3">
                  <p className="text-sm text-text-muted">
                    {tab === 'amigos' ? tr('Ninguno de tus amigos aparece en el ranking de este mes.')
                      : isNow ? tr('Todavía nadie aparece en el ranking de este mes. ¡Sé el primero!')
                      : tr('Nadie apareció en el ranking ese mes.')}
                  </p>
                  {tab === 'amigos' && (
                    <Link href="/amigos" className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold border border-accent/40 text-accent ${pill}`}>
                      <Users className="w-4 h-4" />{tr('Ir a Amigos')}
                    </Link>
                  )}
                </div>
              ) : (
                <ol className="space-y-1">
                  {shown.map((e, i) => {
                    const isMe = e.uid === user?.uid;
                    return (
                      <li key={e.uid} className={`flex items-center gap-3 py-2 px-2 -mx-2 ${isTech ? 'rounded-none' : 'rounded-xl'} ${isMe ? 'bg-accent/10' : ''}`}>
                        <span className="w-8 flex justify-center shrink-0"><Medal place={i + 1} size={28} /></span>
                        <Avatar p={{ name: e.name || '?', photo: e.photo }} size={38} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-text-primary truncate">{e.name || tr('Usuario')}{isMe ? ` · ${tr('Tú')}` : ''}</p>
                          <p className="text-[11px] text-text-muted truncate">{e.username ? `@${e.username} · ` : ''}{e.count === 1 ? tr('1 día') : tr('{a} días', { a: e.count })}</p>
                        </div>
                        {!isMe && <FriendActions uid={e.uid} isTech={isTech} compact />}
                      </li>
                    );
                  })}
                </ol>
              )}
              {tab === 'amigos' && shown && shown.length > 0 && (
                <p className="text-[11px] text-text-muted text-center mt-3">{tr('Solo salen los amigos que aceptaron aparecer en el ranking.')}</p>
              )}
            </div>
          </>
        ) : (
          <>
            <Stepper label={String(year)} sub={tr('Medallero')}
                     onPrev={() => setYear(y => y - 1)} onNext={() => setYear(y => y + 1)}
                     prevOk={year > Number(FIRST_MONTH.slice(0, 4))} nextOk={year < Number(nowMonth.slice(0, 4))} />

            {tally === null ? (
              <div className={`${card} flex justify-center py-8`}><Loader2 className="w-6 h-6 animate-spin text-accent" /></div>
            ) : tally.length === 0 ? (
              <div className={`${card} text-center py-6`}>
                <p className="text-sm text-text-muted">{tr('Todavía no se han entregado medallas este año. Las primeras se entregan el 1 del próximo mes.')}</p>
              </div>
            ) : (
              <>
                <p className="text-[11px] font-bold uppercase tracking-widest text-text-muted px-1">{tr('Medallas del año')}</p>
                <div className={`${card} space-y-1`}>
                  {tally.map(r => (
                    <div key={r.uid} className={`flex items-center gap-3 py-2 px-2 -mx-2 ${isTech ? 'rounded-none' : 'rounded-xl'} ${r.uid === user?.uid ? 'bg-accent/10' : ''}`}>
                      <Avatar p={{ name: r.name || '?', photo: r.photo }} size={36} />
                      <p className="flex-1 min-w-0 text-sm font-semibold text-text-primary truncate">{r.name || tr('Usuario')}</p>
                      {[r.gold, r.silver, r.bronze].map((n, k) => (
                        <span key={k} className={`flex items-center gap-1 text-sm font-bold ${n ? 'text-text-primary' : 'text-text-muted opacity-40'}`}>
                          <Medal place={k + 1} size={20} />{n}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>

                <p className="text-[11px] font-bold uppercase tracking-widest text-text-muted px-1">{tr('Podio por mes')}</p>
                {[...awards!].sort((a, b) => b.month.localeCompare(a.month)).map(m => (
                  <div key={m.month} className={`${card} space-y-2`}>
                    <p className="text-xs font-bold uppercase tracking-widest text-accent">{monthLabel(m.month, false)}</p>
                    {[...(m.winners || [])].sort((a, b) => a.place - b.place).map(w => (
                      <div key={w.uid} className="flex items-center gap-3">
                        <Medal place={w.place} size={26} />
                        <p className="flex-1 min-w-0 text-sm font-semibold text-text-primary truncate">{w.name || tr('Usuario')}{w.username ? <span className="text-text-muted font-normal"> · @{w.username}</span> : null}</p>
                        <span className="text-xs text-text-secondary shrink-0">{tr('{a} días', { a: w.days })}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </main>
      <BottomNav />
    </div>
  );
}
