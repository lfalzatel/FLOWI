'use client';
import { currentLocale, tr } from '@/lib/i18n';
import { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { getISOWeekString, formatFilterText, navigateFilter, getLocalDateString, getLocalMonthString } from '@/lib/dateUtils';
import { Transaction } from '@/lib/firestore';
import { Timestamp } from 'firebase/firestore';
import { useTheme } from '@/components/ThemeProvider';
import { usePlan } from '@/lib/plans';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/components/DataProvider';
import { freeCutoff, isLockedPeriod, lockedYear, showHistoryLock } from '@/lib/historyGate';

export type FilterType = 'all' | 'month' | 'week' | 'day';

interface Props {
  filterType: FilterType;
  filterValue: string;
  onChangeType: (type: FilterType) => void;
  onChangeValue: (value: string) => void;
  transactions?: Transaction[];
  inline?: boolean; // dentro de un modal: sin quedarse pegado arriba ni márgenes de página
  tight?: boolean;  // Inicio en el celular: más pegado a lo de arriba y lo de abajo
  hideAll?: boolean; // sin la pestaña TODO (p. ej. el calendario de tu plata)
}

export function DateFilter({ filterType, filterValue, onChangeType, onChangeValue, transactions = [], inline = false, tight = false, hideAll = false }: Props) {
  const [showCalendar, setShowCalendar] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const { theme } = useTheme();
  const isTechTheme = theme === 'cyberpunk' || theme === 'kiloCode';

  // Plan gratis: los años anteriores se ven con Premium (lib/historyGate.ts). Si se intenta ir a un
  // período bloqueado, sale el aviso (con descarga gratis en Excel) y el filtro no cambia.
  const { premium } = usePlan();
  const { transactions: allTx } = useData();
  const hasOlder = !premium && allTx.some(t => (t.date instanceof Date ? t.date : new Date(t.date as any)) < freeCutoff());
  const locked = (type: FilterType, value: string) => isLockedPeriod(premium, type, value, hasOlder);
  const tryValue = (type: FilterType, value: string) => {
    if (locked(type, value)) { showHistoryLock(lockedYear(type, value)); return false; }
    return true;
  };
  // Si quedó guardado un período bloqueado (p. ej. de cuando tenía Premium), se vuelve al mes actual
  const { profile } = useAuth();
  useEffect(() => {
    if (!profile) return; // hasta saber el plan no se cambia nada
    if (locked(filterType, filterValue)) { onChangeType('month'); onChangeValue(getLocalMonthString(new Date())); }
  }, [premium, hasOlder, !!profile]); // eslint-disable-line react-hooks/exhaustive-deps

  // El filtro se queda pegado bajo el encabezado al hacer scroll; al quedar pegado se compacta
  const rootRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (inline) return;
    const check = () => {
      const el = rootRef.current;
      if (!el) return;
      const headerH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 64;
      setStuck(el.getBoundingClientRect().top <= headerH + 1);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, []);

  const handleTypeChange = (type: FilterType) => {
    if (type === 'all' && !tryValue('all', '')) return;
    onChangeType(type);
    if (type === 'all') {
      setShowCalendar(false);
      return;
    }
    
    if (type === 'day') {
      setShowCalendar(true);
      setCalendarMonth(new Date()); // reset to current month
    } else {
      setShowCalendar(false);
    }
    
    const now = new Date();
    if (type === 'month') {
      onChangeValue(getLocalMonthString(now));
    } else if (type === 'week') {
      onChangeValue(getISOWeekString(now));
    } else if (type === 'day') {
      onChangeValue(getLocalDateString(now));
    }
  };

  const handlePrev = () => {
    if (filterType === 'all') return;
    const v = navigateFilter(filterType, filterValue, 'prev');
    if (tryValue(filterType, v)) onChangeValue(v);
  };

  const handleNext = () => {
    if (filterType === 'all') return;
    onChangeValue(navigateFilter(filterType, filterValue, 'next'));
  };

  // --- CALENDAR LOGIC ---
  const handleCalendarPrevMonth = () => {
    setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };
  
  const handleCalendarNextMonth = () => {
    setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const handleDaySelect = (d: Date) => {
    // Para evitar desfases por zona horaria al hacer toISOString
    const localStr = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;
    if (!tryValue('day', localStr)) return;
    onChangeType('day');
    onChangeValue(localStr);
    setShowCalendar(false);
  };

  const getDaysInMonth = (year: number, month: number) => {
    return new Date(year, month + 1, 0).getDate();
  };

  const getFirstDayOfMonth = (year: number, month: number) => {
    const day = new Date(year, month, 1).getDay();
    return day === 0 ? 6 : day - 1; // 0 = Lunes, 6 = Domingo
  };

  const currentYear = calendarMonth.getFullYear();
  const currentMonth = calendarMonth.getMonth();
  const daysInMonth = getDaysInMonth(currentYear, currentMonth);
  const firstDay = getFirstDayOfMonth(currentYear, currentMonth);

  const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const blanksArray = Array.from({ length: firstDay }, (_, i) => i);

  // Construir mapa de actividad para el heatmap
  const activityMap = new Map<string, { gastos: number, ingresos: number, total: number }>();
  let maxTotal = 1; // para evitar división por cero en el heatmap

  transactions.forEach(t => {
    const d = t.date instanceof Timestamp ? t.date.toDate() : new Date(t.date as any);
    if (d.getFullYear() === currentYear && d.getMonth() === currentMonth) {
      const dateKey = d.getDate().toString();
      const current = activityMap.get(dateKey) || { gastos: 0, ingresos: 0, total: 0 };
      if (t.type === 'gasto') current.gastos += t.amount;
      if (t.type === 'ingreso') current.ingresos += t.amount;
      current.total += t.amount;
      activityMap.set(dateKey, current);
      if (current.total > maxTotal) maxTotal = current.total;
    }
  });

  return (
    <div
      ref={rootRef}
      data-tour={inline ? undefined : 'filter'}
      className={`${inline ? 'relative mb-0' : `sticky top-[var(--header-h,64px)] z-40 -mx-4 px-4 ${tight ? 'max-md:!mt-2 max-md:!-mb-2' : 'mb-2'} md:mb-6 md:flex-row md:items-center md:justify-center`} flex flex-col transition-[padding,background-color,gap] duration-200 ${
        stuck
          // Fondo casi sólido del tema: "bg-deep/80" no funciona con colores por variable y quedaba transparente
          // (se veían la leyenda de la gráfica y las cifras detrás de las pestañas)
          ? `gap-1.5 py-2 bg-[color-mix(in_srgb,var(--bg-deep)_94%,transparent)] backdrop-blur-xl shadow-lg shadow-black/10 border-b ${isTechTheme ? 'border-accent/20' : 'border-glass-border'}`
          : 'gap-1.5 md:gap-3 py-0 border-b border-transparent'
      }`}
    >
      {/* Pestañas superiores */}
      <div 
        className={`relative flex items-center p-1 w-full max-w-sm mx-auto ${inline ? '' : 'md:mx-0'} shadow-2xl shadow-black/10 bg-glass backdrop-blur-3xl border border-glass-border ${isTechTheme ? 'rounded-none border-accent/30' : 'rounded-[28px]'}`}
      >
        <div className={`absolute inset-0 pointer-events-none overflow-hidden ${isTechTheme ? 'rounded-none' : 'rounded-[28px]'}`}>
          <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/20 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-[1px] bg-gradient-to-r from-transparent via-white/5 to-transparent" />
        </div>

        <div className="relative z-10 flex w-full gap-1">
          {((hideAll ? ['month', 'week', 'day'] : ['all', 'month', 'week', 'day']) as FilterType[]).map((type) => (
            <button
              key={type}
              onClick={() => {
                if (type === 'day' && filterType === 'day') {
                  setShowCalendar(true); // Toggle on
                } else {
                  handleTypeChange(type);
                }
              }}
              className={`flex-1 py-1.5 md:py-2 text-[11px] font-bold tracking-wide transition-all ${isTechTheme ? 'font-mono uppercase rounded-none tracking-widest' : 'rounded-[24px]'} ${
                filterType === type 
                  ? `bg-accent ${(theme === 'light' || theme === 'nova') ? 'text-white' : 'text-black'} shadow-md ${isTechTheme ? 'border border-accent' : ''}` 
                  : 'text-accent hover:opacity-80'
              }`}
            >
              {type === 'all' ? tr('TODO') : type === 'month' ? tr('MES') : type === 'week' ? tr('SEMANA') : tr('DÍA')}
            </button>
          ))}
        </div>
      </div>

      {/* Navegador inferior (oculto si es Todo) */}
      {filterType !== 'all' && (
        <div className={`flex items-center justify-between px-4 bg-card w-full max-w-sm mx-auto border border-glass-border shadow-sm transition-all ${stuck ? 'py-1.5' : `py-1.5 ${inline ? 'mt-1.5' : 'md:mt-0 md:py-2'}`} ${inline ? '' : 'md:mx-0 md:max-w-xs'} ${isTechTheme ? 'rounded-none border-accent/30' : 'rounded-full'}`}>
          <button 
            onClick={handlePrev}
            className={`p-1 hover:bg-glass-hover active:scale-95 transition-all text-text-secondary ${isTechTheme ? 'rounded-none' : 'rounded-full'}`}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          
          <span className={`font-semibold text-[13px] text-accent ${isTechTheme ? 'font-mono uppercase tracking-widest' : ''}`}>
            {formatFilterText(filterType, filterValue)}
          </span>

          <button 
            onClick={handleNext}
            className="p-1 rounded-full hover:bg-glass-hover active:scale-95 transition-all text-text-secondary"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Heatmap Calendar Modal */}
      {showCalendar && (
        <div className={`absolute top-[100%] left-0 right-0 z-50 mt-2 p-5 shadow-2xl border animate-fade-in-up ${inline ? '' : 'md:mx-auto md:max-w-sm'} ${
          isTechTheme 
            ? 'bg-deep rounded-none border-accent/40 shadow-[0_10px_50px_rgba(0,0,0,0.8)]' 
            : 'bg-deep rounded-3xl border-glass-border shadow-black/20'
        }`}>
          <div className="flex items-center justify-between mb-4">
            <button onClick={handleCalendarPrevMonth} className="p-2 rounded-full hover:bg-glass-hover text-text-primary">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h4 className="font-bold text-sm text-text-primary capitalize">
              {calendarMonth.toLocaleDateString(currentLocale(), { month: 'long', year: 'numeric' })}
            </h4>
            <div className="flex items-center gap-1">
              <button onClick={handleCalendarNextMonth} className="p-2 rounded-full hover:bg-glass-hover text-text-primary">
                <ChevronRight className="w-5 h-5" />
              </button>
              <button onClick={() => setShowCalendar(false)} className="p-2 rounded-full hover:bg-glass-hover text-text-secondary">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center mb-2">
            {['L','M','X','J','V','S','D'].map(day => (
              <div key={day} className="text-[10px] font-bold text-text-secondary">{day}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {blanksArray.map(b => <div key={`blank-${b}`} className="aspect-square"></div>)}
            
            {daysArray.map(day => {
              const activity = activityMap.get(day.toString());
              let bgOpacity = 0;
              if (activity) {
                // calculamos intensidad del 20% al 100% basada en el máximo del mes
                bgOpacity = 0.2 + (0.8 * (activity.total / maxTotal));
              }

              return (
                <button
                  key={day}
                  onClick={() => handleDaySelect(new Date(currentYear, currentMonth, day))}
                  className="relative aspect-square rounded-xl flex items-center justify-center text-xs font-semibold hover:ring-2 hover:ring-[#D10074] transition-all"
                  style={{
                    backgroundColor: activity ? `rgba(209, 0, 116, ${bgOpacity})` : 'var(--glass)',
                    color: activity && bgOpacity > 0.5 ? '#fff' : 'var(--text-primary)'
                  }}
                >
                  {day}
                  {activity && (
                    <div className="absolute bottom-1 flex gap-0.5">
                      {activity.ingresos > 0 && <div className="w-1 h-1 rounded-full bg-[#00E5A0]" />}
                      {activity.gastos > 0 && <div className="w-1 h-1 rounded-full bg-red-400" />}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
          
          <div className="mt-4 flex items-center justify-center gap-4 text-[10px] font-medium text-text-secondary">
            <div className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-accent" /> {tr('Ingresos')}</div>
            <div className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-[var(--red)]" /> {tr('Gastos')}</div>
          </div>
        </div>
      )}
    </div>
  );
}
