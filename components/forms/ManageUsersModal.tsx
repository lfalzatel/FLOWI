'use client';
import { currentLocale, tr } from '@/lib/i18n';
import { AnimatedNumber } from '@/components/dashboard/AnimatedNumber';
import { DateFilter, type FilterType } from '@/components/dashboard/DateFilter';
import { getISOWeekString, getLocalDateString } from '@/lib/dateUtils';
import { formatCurrency } from '@/lib/format';
import type { Transaction } from '@/lib/firestore';
import { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { X, Shield, User as UserIcon, ChevronLeft, Search, LifeBuoy } from 'lucide-react';
import Link from 'next/link';
import { FriendActions } from '@/components/friends/FriendActions';
import { getPublicProfile } from '@/lib/friends';
import Image from 'next/image';
import { useTheme } from '@/components/ThemeProvider';
import { updateUserProfile } from '@/lib/firestore';
import { loadAdminUsers, peekAdminUsers, type AdminUser } from '@/lib/adminUsers';
import { ModalBackdrop } from '@/components/effects/ModalBackdrop';

// @usuario de cada persona (fl_profiles), para buscar y mostrarlo; se guarda mientras la app está abierta
const handleCache = new Map<string, string>();

// Nombre visible de cada sección de Servicios (mismo texto de su tarjeta) para el resumen de uso
const SERVICE_LABEL: Record<string, string> = {
  cuentas: 'Cuentas y patrimonio',
  hormiga: 'Suscripciones y gastos hormiga',
  amigos: 'Amigos',
  recordatorios: 'Recordatorios',
  calendario: 'Calendario de tu plata',
  resumen: 'Resumen y estadísticas',
  presupuestos: 'Presupuestos',
  metas: 'Metas',
  inversiones: 'Ahorro e inversiones',
  negocio: 'Mi negocio',
  productos: '¿Cuánto gasto en…?',
  recibos: 'Mis recibos',
  importar: 'Importar extracto',
  notas: 'Notas',
  compartidos: 'Gastos compartidos',
  opiniones: 'Comentarios y sugerencias',
  configuracion: 'Configuración',
  perfil: 'Mi perfil',
};

interface Props {
  onClose: () => void;
  currentUserEmail?: string;
}

export function ManageUsersModal({ onClose, currentUserEmail }: Props) {
  const { theme } = useTheme();
  const isTechTheme = theme === 'cyberpunk' || theme === 'kiloCode';
  const [users, setUsers] = useState<AdminUser[]>(() => peekAdminUsers()?.users || []);
  const [fromAuth, setFromAuth] = useState(() => peekAdminUsers()?.fromAuth ?? true);
  const [loading, setLoading] = useState(() => !peekAdminUsers());
  const [savingId, setSavingId] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [query, setQuery] = useState('');
  const [handles, setHandles] = useState<Record<string, string>>(() => Object.fromEntries(handleCache));
  useEffect(() => {
    const missing = users.filter(u => !u.isGuest && !u.noProfile && !handleCache.has(u.id)).map(u => u.id);
    if (!missing.length) return;
    let alive = true;
    Promise.all(missing.map(id => getPublicProfile(id).then(pp => { handleCache.set(id, pp?.username || ''); }).catch(() => {})))
      .then(() => { if (alive) setHandles(Object.fromEntries(handleCache)); });
    return () => { alive = false; };
  }, [users]);
  
  const [userStats, setUserStats] = useState<{gastos: number, ingresos: number, deudas: number, loading: boolean, error?: boolean, txCount?: number, txDays?: number, firstTx?: Date | null, lastTx?: Date | null}>({
    gastos: 0, ingresos: 0, deudas: 0, loading: false
  });

  useEffect(() => {
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = 'auto'; };
  }, []);

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    try {
      // Se pinta lo que ya haya (perfiles o la lista anterior) y luego se actualiza
      const { users: data, fromAuth: ok } = await loadAdminUsers(first => {
        setUsers(first.users);
        setLoading(false);
      });
      setUsers(data);
      setFromAuth(ok);
    } catch (error) {
      console.error('Error fetching users:', error);
    } finally {
      setLoading(false);
    }
  };

  // Movimientos y deudas del usuario abierto, para filtrar por todo / mes / semana / día como en Inicio
  const [userTx, setUserTx] = useState<Transaction[]>([]);
  const [userDebt, setUserDebt] = useState(0);
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [filterValue, setFilterValue] = useState('');

  const loadUserStats = async (userId: string) => {
    setUserStats(prev => ({ ...prev, loading: true, error: false }));
    try {
      const { getUserTransactions, getUserDebts, calculateDebtInterest } = await import('@/lib/firestore');
      const [gastosTx, ingresosTx, deudas] = await Promise.all([
        getUserTransactions(userId, 'gasto'),
        getUserTransactions(userId, 'ingreso'),
        getUserDebts(userId)
      ]);
      const totalGastos = gastosTx.reduce((acc, t) => acc + t.amount, 0);
      const totalIngresos = ingresosTx.reduce((acc, t) => acc + t.amount, 0);
      const totalDeudas = deudas.filter(d => d.status === 'pending' && d.direction !== 'me_deben').reduce((acc, d) => acc + Math.max(0, d.totalAmount - d.paidAmount) + calculateDebtInterest(d).accumulatedInterest, 0);
      
      // Actividad calculada desde sus movimientos (el administrador puede leerlos)
      const dates = [...gastosTx, ...ingresosTx]
        .map(t => ((t.date as any)?.toDate ? (t.date as any).toDate() : new Date(t.date as any)))
        .filter((d: Date) => !isNaN(d.getTime()) && d.getTime() <= Date.now());
      const days = new Set(dates.map((d: Date) => d.toDateString()));
      const times = dates.map((d: Date) => d.getTime());
      setUserTx([...gastosTx, ...ingresosTx]);
      setUserDebt(totalDeudas);
      setFilterType('all');
      setFilterValue('');
      setUserStats({
        gastos: totalGastos, ingresos: totalIngresos, deudas: totalDeudas, loading: false,
        txCount: gastosTx.length + ingresosTx.length, txDays: days.size,
        firstTx: times.length ? new Date(Math.min(...times)) : null,
        lastTx: times.length ? new Date(Math.max(...times)) : null,
      });
    } catch (error) {
      console.error('Error loading stats:', error);
      setUserStats(prev => ({ ...prev, loading: false, error: true }));
    }
  };

  // Al abrir un usuario se guarda dónde estaba la lista y al volver se regresa ahí (no al inicio)
  const scrollBoxRef = useRef<HTMLDivElement>(null);
  const listScrollRef = useRef(0);
  useLayoutEffect(() => {
    const box = scrollBoxRef.current;
    if (box) box.scrollTop = selectedUser ? 0 : listScrollRef.current;
  }, [selectedUser?.id, loading]);

  const handleSelectUser = (u: AdminUser) => {
    listScrollRef.current = scrollBoxRef.current?.scrollTop ?? 0;
    setSelectedUser(u);
    loadUserStats(u.id!); // el administrador puede leer los totales de cada usuario
  };

  const periodTx = userTx.filter(t => {
    if (filterType === 'all') return true;
    const d = (t.date as any)?.toDate ? (t.date as any).toDate() : new Date(t.date as any);
    const day = getLocalDateString(d);
    if (filterType === 'month') return day.startsWith(filterValue);
    if (filterType === 'week') return getISOWeekString(d) === filterValue;
    return day === filterValue;
  });
  const periodIngresos = periodTx.filter(t => t.type === 'ingreso').reduce((a, t) => a + t.amount, 0);
  const periodGastos = periodTx.filter(t => t.type === 'gasto').reduce((a, t) => a + t.amount, 0);
  const periodDays = new Set(periodTx.map(t => getLocalDateString((t.date as any)?.toDate ? (t.date as any).toDate() : new Date(t.date as any)))).size;
  const money = (n: number) => formatCurrency(n, 'COP');

  const handleChangeRole = async (userId: string, newRole: string) => {
    setSavingId(userId);
    try {
      await updateUserProfile(userId, { role: newRole });
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, role: newRole } : u));
      if (selectedUser && selectedUser.id === userId) {
        setSelectedUser(prev => prev ? { ...prev, role: newRole } : null);
      }
    } catch (error) {
      console.error('Error updating role:', error);
      alert('Error al actualizar el rol.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 ${isTechTheme ? 'font-mono uppercase text-sm' : ''}`}>
      <ModalBackdrop onClick={onClose} />
      <div 
        ref={scrollBoxRef}
        className={`w-full max-w-md relative z-10 animate-fade-in-up max-h-[95vh] overflow-y-auto glass-dropdown ${isTechTheme ? 'rounded-none border border-accent/50' : 'rounded-3xl'}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Encabezado fijo (no se va con el scroll): flecha para volver (a Configuración o a la lista),
            título y, en la lista, el buscador */}
        <div className={`sticky top-0 z-20 px-4 pt-4 pb-3 space-y-3 border-b backdrop-blur-2xl backdrop-saturate-150 ${isTechTheme ? 'border-accent/30' : 'border-glass-border'}`}
             style={{ background: 'linear-gradient(180deg, rgb(var(--accent) / 0.14), rgb(var(--accent) / 0.05)), color-mix(in srgb, var(--glass) 55%, transparent)' }}>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => { if (selectedUser) setSelectedUser(null); else onClose(); }}
              aria-label={selectedUser ? tr('Volver a la lista') : tr('Volver')}
              className={`w-9 h-9 shrink-0 flex items-center justify-center border transition-colors ${isTechTheme ? 'rounded-none border-accent/40 text-accent' : 'rounded-full border-glass-border bg-glass text-text-primary hover:bg-glass-hover'}`}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1">
              <h2 className={`truncate ${isTechTheme ? 'font-mono font-bold text-accent uppercase tracking-widest text-base' : 'font-syne font-bold text-text-primary text-lg'}`}>
                {isTechTheme ? '>_ GESTION_USUARIOS' : tr('Gestión de Usuarios')}
              </h2>
              <p className={`text-xs truncate ${isTechTheme ? 'font-mono text-accent/50' : 'text-text-muted'}`}>
                {selectedUser ? tr('Detalle del usuario') : tr('Administra el acceso y roles')}
              </p>
            </div>
            <Shield className="w-5 h-5 text-accent shrink-0" />
          </div>
          {!selectedUser && !loading && (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off"
                     placeholder={tr('Buscar por nombre, correo o @usuario')} aria-label={tr('Buscar usuario')}
                     className={`w-full bg-glass border py-2 pl-9 pr-9 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent ${isTechTheme ? 'border-accent/30 rounded-none font-mono normal-case' : 'border-glass-border rounded-xl'}`} />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label={tr('Borrar búsqueda')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-text-muted hover:text-text-primary">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="px-6 pb-6 pt-4">
        {!selectedUser ? (
          <>

            {loading ? (
              <div className="flex justify-center items-center py-12">
                <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <div className="space-y-3">
                {/* Qué se usa más en Servicios (sumando a todas las personas) e invitados */}
                {(() => {
                  const sum: Record<string, number> = {};
                  let people = 0;
                  for (const u of users as any[]) {
                    const us = u.servicesUsage as Record<string, number> | undefined;
                    if (!us) continue;
                    people++;
                    for (const [k, v] of Object.entries(us)) sum[k] = (sum[k] || 0) + (v || 0);
                  }
                  const topUse = Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 8);
                  const guests = users.filter(u => u.isGuest).length;
                  const accounts = users.length - guests;
                  return (
                    <div className={`p-3 text-xs ${isTechTheme ? 'border border-accent/20 rounded-none font-mono' : 'bg-glass border border-glass-border rounded-xl'}`}>
                      <p className="font-semibold text-text-primary mb-1.5">
                        {accounts} {accounts === 1 ? tr('cuenta') : tr('cuentas')} · {guests} {guests === 1 ? tr('invitado') : tr('invitados')}
                      </p>
                      {!fromAuth && <p className="text-amber-500 mb-1.5 leading-snug">{tr('No se pudo leer la lista completa de cuentas: se muestran solo los perfiles guardados.')}</p>}
                      {topUse.length > 0 && (
                        <>
                          <p className="font-semibold text-text-primary mb-1">{tr('Secciones de Servicios más abiertas')} <span className="font-normal text-text-muted">({people} {people === 1 ? tr('persona') : tr('personas')})</span></p>
                          <div className="flex flex-wrap gap-1.5">
                            {topUse.map(([k, v]) => <span key={k} className="px-2 py-0.5 rounded-full bg-accent/10 text-accent">{tr(SERVICE_LABEL[k] || (k.charAt(0).toUpperCase() + k.slice(1)))} · {v} {v === 1 ? tr('vez') : tr('veces')}</span>)}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}
                {(() => {
                  const q = query.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
                  const list = !q ? users : users.filter(u => [u.name, u.email, u.phone, handles[u.id] ? '@' + handles[u.id] : '', u.isGuest ? tr('Invitado') : '']
                    .some(v => (v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q)));
                  if (q && list.length === 0) return <p className="text-sm text-text-muted text-center py-6">{tr('Nadie coincide con «{a}».', { a: query.trim() })}</p>;
                  return list.map(u => {
                  const displayName = u.isGuest ? tr('Invitado') : (u.name || (u.email ? u.email.split('@')[0] : tr('Usuario')));
                  const initials = displayName
                    .split(' ')
                    .map(n => n[0])
                    .join('')
                    .substring(0, 2)
                    .toUpperCase();
                  
                  // Generar un color de fondo consistente basado en el nombre
                  const colors = ['bg-[#FF5B5B]/20 text-[#FF5B5B]', 'bg-[#F5A623]/20 text-[#F5A623]', 'bg-[#A855F7]/20 text-[#A855F7]', 'bg-[#00E5A0]/20 text-[#00E5A0]', 'bg-[#3B82F6]/20 text-[#3B82F6]', 'bg-[#EC4899]/20 text-[#EC4899]'];
                  const colorIndex = displayName.length % colors.length;
                  const avatarColorClass = colors[colorIndex];

                  return (
                    <button 
                      key={u.id} 
                      onClick={() => handleSelectUser(u)}
                      className={`w-full text-left ${isTechTheme ? 'bg-black border border-accent/20 rounded-none hover:bg-accent/10' : 'bg-glass rounded-xl border border-glass-border hover:bg-glass-hover'} p-3 flex items-center gap-3 transition-colors`}
                    >
                      <div className={`relative w-10 h-10 overflow-hidden flex-shrink-0 flex items-center justify-center font-bold text-sm ${isTechTheme ? 'rounded-none border border-accent/30' : 'rounded-full'} ${!u.photoURL ? avatarColorClass : ''}`}>
                        {u.photoURL ? (
                          <Image src={u.photoURL} alt={displayName} fill className="object-cover" />
                        ) : (
                          <span>{initials}</span>
                        )}
                      </div>
                      
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-semibold truncate ${isTechTheme ? 'font-mono text-white' : 'text-text-primary'}`}>{displayName}</p>
                        <p className={`text-[10px] truncate ${isTechTheme ? 'font-mono text-accent/50' : 'text-text-muted'}`}>{u.isGuest ? tr('Sin cuenta de Google') : <>{handles[u.id] ? <span className="text-accent">@{handles[u.id]} · </span> : null}{u.email}</>}</p>
                        {(u.activeDays ?? 0) > 0 && (
                          <p className={`text-[10px] ${isTechTheme ? 'font-mono text-accent' : 'text-accent'}`}>📅 {u.activeDays} {u.activeDays === 1 ? 'día' : 'días'} de uso{typeof u.txCount === 'number' ? ` · ${u.txCount} registros` : ''}{u.lastActiveDay ? ` · último: ${new Date(u.lastActiveDay + 'T12:00:00').toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' })}` : ''}</p>
                        )}
                      </div>

                      <div className="flex-shrink-0">
                        {u.isGuest ? (
                          <span className={`text-[10px] px-2 py-1 uppercase tracking-widest ${isTechTheme ? 'font-mono border border-amber-400/40 text-amber-300' : 'border border-amber-400/40 text-amber-500 rounded-lg'}`}>{tr('Invitado')}</span>
                        ) : u.email === currentUserEmail ? (
                          <span className={`text-[10px] px-2 py-1 uppercase tracking-widest font-bold ${isTechTheme ? 'font-mono text-black bg-accent rounded-none' : 'rounded-full bg-accent text-black'}`}>{tr('Tú')}</span>
                        ) : (
                          <span className={`text-[10px] px-2 py-1 uppercase tracking-widest ${isTechTheme ? 'font-mono border border-accent/30 text-accent' : 'bg-glass border border-glass-border text-text-primary rounded-lg'}`}>
                            {u.role === 'admin' ? 'ADMIN' : 'USUARIO'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })})()}
              </div>
            )}
          </>
        ) : (
          <>
            {(() => {
              const displayName = selectedUser.isGuest ? tr('Invitado') : (selectedUser.name || (selectedUser.email ? selectedUser.email.split('@')[0] : tr('Usuario')));
              const initials = displayName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
              const colors = ['bg-[#FF5B5B]/20 text-[#FF5B5B]', 'bg-[#F5A623]/20 text-[#F5A623]', 'bg-[#A855F7]/20 text-[#A855F7]', 'bg-[#00E5A0]/20 text-[#00E5A0]', 'bg-[#3B82F6]/20 text-[#3B82F6]', 'bg-[#EC4899]/20 text-[#EC4899]'];
              const avatarColorClass = colors[displayName.length % colors.length];
              const box = `p-3 ${isTechTheme ? 'border border-accent/20 bg-accent/5' : 'bg-glass rounded-2xl border border-glass-border'}`;
              const lbl = `text-[10px] uppercase tracking-wider ${isTechTheme ? 'font-mono text-white/50' : 'text-text-muted'}`;
              const val = `text-sm font-semibold ${isTechTheme ? 'font-mono' : ''}`;
              const isMe = selectedUser.email === currentUserEmail;
              const isAdmin = selectedUser.role === 'admin';
              const roleChip = (on: boolean) => `px-3 py-1.5 text-xs font-semibold border transition-all active:scale-95 disabled:opacity-50 ${isTechTheme ? 'rounded-none font-mono uppercase' : 'rounded-xl'} ${
                on ? 'bg-accent/15 border-accent text-accent' : 'border-glass-border text-text-secondary hover:text-text-primary'}`;
              const fmtDay = (d?: Date | null) => d ? d.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
              const last = userStats.lastTx ?? (selectedUser.lastTxDay ? new Date(selectedUser.lastTxDay + 'T12:00:00') : null);
              const periodLabel = filterType === 'all' ? tr('Todo el tiempo') : filterType === 'month' ? tr('Este periodo (mes)') : filterType === 'week' ? tr('Este periodo (semana)') : tr('Este día');

              return (
                <div className="space-y-3">
                  {/* Encabezado compacto: volver, foto, nombre y datos en una fila */}
                  <div className="flex items-center gap-3">
                    <div className={`relative w-12 h-12 shrink-0 overflow-hidden flex items-center justify-center font-bold ${isTechTheme ? 'rounded-none border border-accent/50' : 'rounded-full'} ${!selectedUser.photoURL ? avatarColorClass : ''}`}>
                      {selectedUser.photoURL ? <Image src={selectedUser.photoURL} alt={displayName} fill className="object-cover" /> : <span>{initials}</span>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className={`text-sm font-semibold truncate ${isTechTheme ? 'font-mono text-white' : 'text-text-primary'}`}>{displayName}</h3>
                      <p className={`text-[11px] truncate ${isTechTheme ? 'font-mono text-accent/70' : 'text-text-muted'}`}>{selectedUser.email}</p>
                      {selectedUser.phone && <p className="text-[10px] text-text-muted">{selectedUser.phone}</p>}
                    </div>
                  </div>

                  {!selectedUser.isGuest && !selectedUser.noProfile && <FriendActions uid={selectedUser.id} isTech={isTechTheme} />}
                  {/* Soporte FLOWI: el administrador le escribe aunque no sean amigos (le llega como "Soporte FLOWI") */}
                  {!selectedUser.isGuest && !isMe && (
                    <Link href={`/amigos/chat?u=${selectedUser.id}`} onClick={onClose}
                          className={`w-full flex items-center justify-center gap-2 py-2.5 text-sm font-semibold border border-glass-border bg-glass text-text-primary hover:bg-glass-hover ${isTechTheme ? 'rounded-none' : 'rounded-xl'}`}>
                      <LifeBuoy className="w-4 h-4 text-accent" />{tr('Escribir como Soporte FLOWI')}
                    </Link>
                  )}

                  {/* Rol con botones (sin la lista blanca del sistema) */}
                  <div className={`${box} flex items-center justify-between gap-2`}>
                    <span className={lbl}>{tr('Rol')}</span>
                    {selectedUser.noProfile ? (
                      <span className="text-[11px] text-text-muted text-right leading-snug">{tr('Aún no tiene perfil en FLOWI (no ha terminado de entrar).')}</span>
                    ) : isMe ? (
                      <span className={`text-xs px-2 py-1 uppercase tracking-widest font-bold ${isTechTheme ? 'font-mono text-black bg-accent rounded-none' : 'rounded-full bg-accent text-black'}`}>{tr('Tú (Administrador)')}</span>
                    ) : (
                      <div className="flex gap-1.5">
                        <button type="button" disabled={savingId === selectedUser.id || !isAdmin} onClick={() => handleChangeRole(selectedUser.id!, 'Usuario')} className={roleChip(!isAdmin)}>{tr('Usuario')}</button>
                        <button type="button" disabled={savingId === selectedUser.id || isAdmin} onClick={() => handleChangeRole(selectedUser.id!, 'admin')} className={roleChip(isAdmin)}>{tr('Administrador')}</button>
                      </div>
                    )}
                  </div>

                  {/* Filtro igual al de Inicio */}
                  <DateFilter inline filterType={filterType} filterValue={filterValue} transactions={userTx}
                              onChangeType={setFilterType} onChangeValue={setFilterValue} />

                  {/* Finanzas del periodo */}
                  <div className={box}>
                    <p className={`${lbl} mb-2`}>Finanzas · {periodLabel}</p>
                    {userStats.error ? (
                      <p className="text-xs text-amber-500 leading-snug">{tr('No hay acceso a los montos de este usuario. Falta publicar la regla de Firestore que permite al administrador leerlos.')}</p>
                    ) : userStats.loading ? (
                      <div className="flex justify-center py-3"><div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" /></div>
                    ) : (
                      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                        <div><p className={lbl}>{tr('Ingresos')}</p><p className={`${val} text-green-400`}><AnimatedNumber value={periodIngresos} format={money} /></p></div>
                        <div><p className={lbl}>{tr('Gastos')}</p><p className={`${val} text-red-400`}><AnimatedNumber value={periodGastos} format={money} /></p></div>
                        <div><p className={lbl}>{tr('Balance')}</p><p className={`${val} text-accent`}>{periodIngresos - periodGastos < 0 ? '−' : ''}<AnimatedNumber value={Math.abs(periodIngresos - periodGastos)} format={money} /></p></div>
                        <div><p className={lbl}>{tr('Deudas hoy')}</p><p className={`${val} text-orange-400`}><AnimatedNumber value={userDebt} format={money} /></p></div>
                      </div>
                    )}
                  </div>

                  {/* Actividad */}
                  <div className={box}>
                    <p className={`${lbl} mb-2`}>{tr('Actividad')}</p>
                    <div className="grid grid-cols-3 gap-x-2 gap-y-2">
                      <div><p className={lbl}>{tr('Registros')}</p><p className={`${val} text-text-primary`}>{userStats.loading ? '…' : (filterType === 'all' ? (userStats.txCount ?? '—') : periodTx.length)}</p></div>
                      <div><p className={lbl}>{tr('Días con registros')}</p><p className={`${val} text-text-primary`}>{userStats.loading ? '…' : (filterType === 'all' ? (userStats.txDays ?? '—') : periodDays)}</p></div>
                      <div><p className={lbl}>{tr('Días en la app')}</p><p className={`${val} text-text-primary`}>{selectedUser.activeDays ?? '—'}</p></div>
                      <div><p className={lbl}>{tr('Primer registro')}</p><p className={`${val} text-text-primary text-xs`}>{fmtDay(userStats.firstTx)}</p></div>
                      <div><p className={lbl}>{tr('Último registro')}</p><p className={`${val} text-text-primary text-xs`}>{fmtDay(last)}</p></div>
                      <div><p className={lbl}>{tr('Último uso')}</p><p className={`${val} text-text-primary text-xs`}>{selectedUser.lastActiveDay ? fmtDay(new Date(selectedUser.lastActiveDay + 'T12:00:00')) : '—'}</p></div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </>
        )}
        </div>
      </div>
    </div>
  );
}
