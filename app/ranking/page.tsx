'use client';
import { tr, currentLocale } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Trophy, Gift, Users, MessageCircle, Eye, EyeOff, Loader2 } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { BottomNav } from '@/components/layout/BottomNav';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/components/ThemeProvider';
import { useFriends } from '@/components/FriendsProvider';
import { Avatar } from '@/components/friends/Avatar';
import { FriendActions } from '@/components/friends/FriendActions';
import { currentMonth, loadMyRank, loadRanking, setRankingVisible } from '@/lib/ranking';
import { PRIZE_DAYS, PRIZE_PLACES, RankEntry, daysLeftInMonth, daysToNext, placeOf } from '@/lib/rankingCore';

// Ranking del mes: quién registró más días. Los 3 primeros ganan una semana de Premium (functions/ranking.js).
// Solo aparecen quienes aceptan; se ve nombre, foto, @usuario y días, nunca montos ni categorías.

const MEDAL = ['🥇', '🥈', '🥉'];

export default function RankingPage() {
  const { user, profile } = useAuth();
  const { theme } = useTheme();
  const isTech = theme === 'cyberpunk' || theme === 'kiloCode';
  const { friends } = useFriends();
  const [list, setList] = useState<RankEntry[] | null>(null);
  const [mine, setMine] = useState<RankEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const month = currentMonth();
  const visible = (profile as any)?.rankingVisible as boolean | undefined;

  const reload = () => {
    if (!user) return;
    setError(false);
    Promise.all([loadRanking(month), loadMyRank(user.uid, month)])
      .then(([l, m]) => { setList(l); setMine(m); })
      .catch(() => { setList([]); setError(true); });
  };
  useEffect(reload, [user?.uid, month]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = async (v: boolean) => {
    if (!user) return;
    setSaving(true);
    try { await setRankingVisible(user.uid, v, month); reload(); } finally { setSaving(false); }
  };

  const monthName = new Date(`${month}-15T12:00:00`).toLocaleDateString(currentLocale(), { month: 'long', year: 'numeric' });
  const myDays = mine?.count || 0;
  const place = list && user ? placeOf(list, user.uid) : null;
  const toNext = list && user ? daysToNext(list, user.uid) : 0;
  const left = daysLeftInMonth();
  const card = `p-4 ${isTech ? 'border border-accent/30 rounded-none bg-deep' : 'glass-card rounded-2xl'}`;

  return (
    <div className="relative min-h-screen flex flex-col bg-deep">
      <Header />
      <main className={`relative flex-1 pb-32 p-4 pt-2 max-w-2xl mx-auto w-full space-y-4 ${isTech ? 'font-mono' : ''}`}>
        <div className="flex items-center gap-3">
          <Link href="/" aria-label={tr('Volver')}
                className={`p-2 -ml-2 bg-glass border transition-colors ${isTech ? 'border-accent/30 rounded-none text-accent' : 'border-glass-border rounded-full text-text-primary'}`}>
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <div className="min-w-0">
            <h1 className={`text-2xl font-bold leading-tight ${isTech ? 'text-accent uppercase tracking-wider' : 'font-syne text-text-primary'}`}>{tr('Ranking del mes')}</h1>
            <p className="text-xs text-text-muted capitalize">{monthName}</p>
          </div>
        </div>

        {/* Premio */}
        <div className={`${card} flex items-center gap-3 border-amber-400/30`}>
          <div className="w-11 h-11 shrink-0 rounded-2xl bg-amber-400/15 flex items-center justify-center"><Gift className="w-6 h-6 text-amber-500" /></div>
          <p className="text-sm text-text-secondary leading-snug">
            {tr('Los {a} primeros del mes ganan {b} días de Premium. Cuenta cada día en que registras algo.', { a: PRIZE_PLACES, b: PRIZE_DAYS })}
          </p>
        </div>

        {/* Permiso para aparecer (la primera vez se pregunta) */}
        {visible === undefined ? (
          <div className={`${card} space-y-3`}>
            <p className="font-semibold text-text-primary">{tr('¿Quieres aparecer en el ranking?')}</p>
            <p className="text-xs text-text-secondary leading-relaxed">
              {tr('Otras personas de FLOWI verán tu nombre, tu foto, tu @usuario y cuántos días registraste este mes. Nunca tus montos ni tus categorías. Puedes cambiarlo cuando quieras.')}
            </p>
            <div className="flex gap-2">
              <button type="button" disabled={saving} onClick={() => choose(true)}
                      className={`flex-1 py-2.5 text-sm font-bold bg-accent text-black disabled:opacity-60 ${isTech ? 'rounded-none' : 'rounded-xl'}`}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : tr('Sí, quiero competir')}
              </button>
              <button type="button" disabled={saving} onClick={() => choose(false)}
                      className={`flex-1 py-2.5 text-sm font-semibold border border-glass-border text-text-secondary ${isTech ? 'rounded-none' : 'rounded-xl'}`}>
                {tr('Ahora no')}
              </button>
            </div>
          </div>
        ) : (
          /* Mi puesto */
          <div className={`${card} space-y-2`}>
            <div className="flex items-center gap-3">
              <Trophy className="w-6 h-6 text-amber-500 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-text-primary">
                  {myDays === 0 ? tr('Aún no tienes días este mes')
                    : visible && place ? tr('Vas #{a} con {b} días', { a: place, b: myDays })
                    : tr('Llevas {a} días este mes', { a: myDays })}
                </p>
                <p className="text-xs text-text-muted">
                  {visible && place && place > 1 ? tr('Te faltan {a} días para subir un puesto · quedan {b} días del mes', { a: toNext, b: left })
                    : visible && place === 1 ? tr('¡Vas primero! Quedan {a} días del mes', { a: left })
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
          {list === null ? (
            <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-accent" /></div>
          ) : error ? (
            <p className="text-sm text-text-muted text-center py-6">{tr('No se pudo cargar el ranking. Revisa tu conexión.')}</p>
          ) : list.length === 0 ? (
            <p className="text-sm text-text-muted text-center py-6">{tr('Todavía nadie aparece en el ranking de este mes. ¡Sé el primero!')}</p>
          ) : (
            <ol className="divide-y divide-glass-border">
              {list.map((e, i) => {
                const isMe = e.uid === user?.uid;
                return (
                  <li key={e.uid} className={`flex items-center gap-3 py-2.5 ${isMe ? 'bg-accent/5 -mx-2 px-2 rounded-xl' : ''}`}>
                    <span className={`w-7 text-center shrink-0 ${i < 3 ? 'text-xl' : 'text-sm font-bold text-text-muted'}`}>{i < 3 ? MEDAL[i] : i + 1}</span>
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
        </div>

        {/* Mis amigos y chat */}
        <div className={`${card} space-y-3`}>
          <div className="flex items-center justify-between">
            <p className="font-semibold text-text-primary flex items-center gap-2"><Users className="w-4 h-4 text-accent" />{tr('Tus amigos')}</p>
            <Link href="/amigos" className="text-xs text-accent font-semibold">{tr('Ver todos')}</Link>
          </div>
          {friends.length === 0 ? (
            <p className="text-xs text-text-muted">{tr('Agrega amigos desde el ranking o desde Amigos para chatear y compartir gastos.')}</p>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-hide">
              {friends.map(f => (
                <Link key={f.uid} href={`/amigos/chat?u=${f.uid}`} className="flex flex-col items-center gap-1 w-16 shrink-0">
                  <span className="relative">
                    <Avatar p={f} size={48} />
                    <MessageCircle className="absolute -bottom-1 -right-1 w-5 h-5 p-0.5 rounded-full bg-accent text-black" />
                  </span>
                  <span className="text-[11px] text-text-secondary truncate w-full text-center">{f.name.split(/\s+/)[0]}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>
      <BottomNav />
    </div>
  );
}
