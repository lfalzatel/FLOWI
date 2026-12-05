'use client';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { tr, currentLocale } from '@/lib/i18n';

// Calendario, reloj y selector de mes propios de FLOWI. Reemplazan los del celular, que no seguían
// el tema (salían blancos y azules) y en pantallas angostas se salían por el borde.
// Los valores son los mismos de los campos del navegador: 'YYYY-MM-DD', 'HH:MM' y 'YYYY-MM'.
// DateInput / TimeInput / MonthInput se usan igual que <input type="date|time|month">: su onChange
// recibe { target: { value } }, así cada ventana sigue con el mismo manejador de antes.

const pad = (n: number) => String(n).padStart(2, '0');
const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = (v?: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type ChangeEv = { target: { value: string } };
const ev = (value: string): ChangeEv => ({ target: { value } });

/** Ventana del selector: vidrio del tema, centrada y siempre dentro de la pantalla. */
function PickerShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 t-mono" role="dialog" aria-modal="true" aria-label={title}
         onClick={(e) => e.stopPropagation()}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className="relative w-full max-w-[340px] max-h-[calc(100dvh-2rem)] overflow-y-auto p-4 glass-dropdown rounded-3xl t-sq animate-fade-in-up">
        {children}
      </div>
    </div>,
    document.body,
  );
}

const navBtn = 'w-9 h-9 flex items-center justify-center rounded-full t-sq border border-glass-border text-text-primary hover:bg-accent/10 active:scale-95 transition disabled:opacity-30';
const footBtn = 'flex-1 py-2.5 text-sm font-bold rounded-xl t-sq active:scale-[0.98] transition';

// ─────────────── Calendario ───────────────
export function DatePickerSheet({ value, min, max, onPick, onClose, clearable }: {
  value?: string; min?: string; max?: string; onPick: (v: string) => void; onClose: () => void; clearable?: boolean;
}) {
  const selected = parseDate(value);
  const today = new Date();
  const [view, setView] = useState(() => { const d = selected || today; return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [years, setYears] = useState(false);
  const locale = currentLocale();

  // Encabezados de los días (domingo primero, como el calendario del celular en Colombia)
  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 7 + i).toLocaleDateString(locale, { weekday: 'narrow' }).toUpperCase()), [locale]);
  const cells: (Date | null)[] = [];
  const first = view.getDay();
  const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  for (let i = 0; i < first; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(new Date(view.getFullYear(), view.getMonth(), d));

  const out = (k: string) => (min && k < min) || (max && k > max);
  const pick = (k: string) => { if (!out(k)) { onPick(k); onClose(); } };
  const shift = (n: number) => setView(v => new Date(v.getFullYear(), v.getMonth() + n, 1));
  const big = selected ? cap(selected.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })) : tr('Elegir fecha');
  const minY = min ? +min.slice(0, 4) : today.getFullYear() - 10;
  const maxY = max ? +max.slice(0, 4) : today.getFullYear() + 10;

  return (
    <PickerShell title={tr('Elegir fecha')} onClose={onClose}>
      <p className="text-xs text-text-muted">{selected ? selected.getFullYear() : tr('Elegir fecha')}</p>
      <p className="text-xl font-bold text-text-primary mb-3 t-syne">{big}</p>

      <div className="flex items-center justify-between mb-2">
        <button type="button" onClick={() => setYears(y => !y)} className="px-2 py-1 -ml-2 text-sm font-semibold text-text-primary rounded-lg hover:bg-accent/10">
          {cap(view.toLocaleDateString(locale, { month: 'long', year: 'numeric' }))} ▾
        </button>
        {!years && (
          <div className="flex gap-2">
            <button type="button" onClick={() => shift(-1)} aria-label={tr('Mes anterior')} className={navBtn}><ChevronLeft className="w-4 h-4" /></button>
            <button type="button" onClick={() => shift(1)} aria-label={tr('Mes siguiente')} className={navBtn}><ChevronRight className="w-4 h-4" /></button>
          </div>
        )}
      </div>

      {years ? (
        <div className="grid grid-cols-4 gap-2 max-h-64 overflow-y-auto py-1">
          {Array.from({ length: maxY - minY + 1 }, (_, i) => minY + i).map(y => (
            <button key={y} type="button" onClick={() => { setView(new Date(y, view.getMonth(), 1)); setYears(false); }}
                    className={`py-2 text-sm rounded-xl t-sq transition ${y === view.getFullYear() ? 'bg-accent text-white font-bold' : 'text-text-primary hover:bg-accent/10'}`}>
              {y}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-text-muted mb-1">
            {weekdays.map((w, i) => <span key={i}>{w}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-y-1">
            {cells.map((d, i) => {
              if (!d) return <span key={i} />;
              const k = toKey(d);
              const isSel = value === k;
              const isToday = k === toKey(today);
              const dis = !!out(k);
              return (
                <button key={i} type="button" disabled={dis} onClick={() => pick(k)}
                        className={`mx-auto w-9 h-9 text-sm rounded-full t-sq transition ${
                          isSel ? 'bg-accent text-white font-bold shadow-lg shadow-accent/30'
                          : isToday ? 'border border-accent text-accent font-bold'
                          : 'text-text-primary hover:bg-accent/10'} ${dis ? 'opacity-25 pointer-events-none' : ''}`}>
                  {d.getDate()}
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="flex gap-2 mt-4">
        {clearable && value ? (
          <button type="button" onClick={() => { onPick(''); onClose(); }} className={`${footBtn} border border-glass-border text-text-secondary`}>{tr('Borrar')}</button>
        ) : (
          <button type="button" disabled={!!out(toKey(today))} onClick={() => pick(toKey(today))} className={`${footBtn} border border-glass-border text-text-primary disabled:opacity-30`}>{tr('Hoy')}</button>
        )}
        <button type="button" onClick={onClose} className={`${footBtn} bg-accent/15 text-accent`}>{tr('Cancelar')}</button>
      </div>
    </PickerShell>
  );
}

// ─────────────── Reloj ───────────────
export function TimePickerSheet({ value, onPick, onClose }: { value?: string; onPick: (v: string) => void; onClose: () => void }) {
  const init = /^(\d{2}):(\d{2})/.exec(value || '');
  const now = new Date();
  const [h24, setH] = useState(init ? +init[1] : now.getHours());
  const [m, setM] = useState(init ? +init[2] : now.getMinutes());
  const pm = h24 >= 12;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const setHour12 = (h: number) => setH((h % 12) + (pm ? 12 : 0));
  const setPm = (p: boolean) => setH(h => (h % 12) + (p ? 12 : 0));
  const bump = (n: number) => setM(x => (x + n + 60) % 60);
  const cell = (on: boolean) => `py-2 text-sm rounded-xl t-sq transition ${on ? 'bg-accent text-white font-bold' : 'text-text-primary border border-glass-border hover:bg-accent/10'}`;

  return (
    <PickerShell title={tr('Elegir hora')} onClose={onClose}>
      <div className="flex items-center justify-center gap-3 mb-4">
        <p className="text-5xl font-bold text-text-primary tabular-nums t-syne">{h12}:{pad(m)}</p>
        <div className="flex flex-col gap-1">
          {[false, true].map(p => (
            <button key={String(p)} type="button" onClick={() => setPm(p)}
                    className={`px-3 py-1 text-xs font-bold rounded-lg t-sq transition ${pm === p ? 'bg-accent text-white' : 'border border-glass-border text-text-secondary'}`}>
              {p ? tr('p. m.') : tr('a. m.')}
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11px] font-bold uppercase tracking-widest text-text-muted mb-1.5">{tr('Hora')}</p>
      <div className="grid grid-cols-6 gap-1.5 mb-3">
        {Array.from({ length: 12 }, (_, i) => i + 1).map(h => (
          <button key={h} type="button" onClick={() => setHour12(h)} className={cell(h === h12)}>{h}</button>
        ))}
      </div>

      <div className="flex items-center justify-between mb-1.5">
        <p className="text-[11px] font-bold uppercase tracking-widest text-text-muted">{tr('Minutos')}</p>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => bump(-1)} aria-label="-1" className={`${navBtn} !w-7 !h-7`}><Minus className="w-3.5 h-3.5" /></button>
          <span className="w-7 text-center text-sm font-bold text-text-primary tabular-nums">{pad(m)}</span>
          <button type="button" onClick={() => bump(1)} aria-label="+1" className={`${navBtn} !w-7 !h-7`}><Plus className="w-3.5 h-3.5" /></button>
        </div>
      </div>
      <div className="grid grid-cols-6 gap-1.5">
        {Array.from({ length: 12 }, (_, i) => i * 5).map(x => (
          <button key={x} type="button" onClick={() => setM(x)} className={cell(x === m)}>{pad(x)}</button>
        ))}
      </div>

      <div className="flex gap-2 mt-4">
        <button type="button" onClick={() => { const d = new Date(); setH(d.getHours()); setM(d.getMinutes()); }}
                className={`${footBtn} border border-glass-border text-text-primary`}>{tr('Ahora')}</button>
        <button type="button" onClick={onClose} className={`${footBtn} border border-glass-border text-text-secondary`}>{tr('Cancelar')}</button>
        <button type="button" onClick={() => { onPick(`${pad(h24)}:${pad(m)}`); onClose(); }} className={`${footBtn} bg-accent text-white`}>{tr('Aceptar')}</button>
      </div>
    </PickerShell>
  );
}

// ─────────────── Mes ───────────────
export function MonthPickerSheet({ value, onPick, onClose }: { value?: string; onPick: (v: string) => void; onClose: () => void }) {
  const cur = /^(\d{4})-(\d{2})$/.exec(value || '');
  const [year, setYear] = useState(cur ? +cur[1] : new Date().getFullYear());
  const locale = currentLocale();
  return (
    <PickerShell title={tr('Elegir mes')} onClose={onClose}>
      <div className="flex items-center justify-between mb-3">
        <button type="button" onClick={() => setYear(y => y - 1)} aria-label={tr('Año anterior')} className={navBtn}><ChevronLeft className="w-4 h-4" /></button>
        <p className="text-xl font-bold text-text-primary t-syne">{year}</p>
        <button type="button" onClick={() => setYear(y => y + 1)} aria-label={tr('Año siguiente')} className={navBtn}><ChevronRight className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 12 }, (_, i) => i).map(i => {
          const k = `${year}-${pad(i + 1)}`;
          return (
            <button key={k} type="button" onClick={() => { onPick(k); onClose(); }}
                    className={`py-2.5 text-sm rounded-xl t-sq transition ${value === k ? 'bg-accent text-white font-bold' : 'text-text-primary border border-glass-border hover:bg-accent/10'}`}>
              {cap(new Date(year, i, 1).toLocaleDateString(locale, { month: 'short' }).replace('.', ''))}
            </button>
          );
        })}
      </div>
      <button type="button" onClick={onClose} className={`${footBtn} w-full mt-4 bg-accent/15 text-accent`}>{tr('Cancelar')}</button>
    </PickerShell>
  );
}

// ─────────────── Campos que reemplazan a <input type="date|time|month"> ───────────────
type FieldProps = {
  value?: string;
  onChange?: (e: ChangeEv) => void;
  onFocus?: () => void;
  className?: string;
  id?: string;
  disabled?: boolean;
  required?: boolean;
  min?: string;
  max?: string;
  autoComplete?: string;
  'aria-label'?: string;
};

function Field({ kind, value, onChange, onFocus, className = '', id, disabled, required, min, max, ...rest }: FieldProps & { kind: 'date' | 'time' | 'month' }) {
  const [open, setOpen] = useState(false);
  const locale = currentLocale();
  let text = '';
  if (kind === 'date') { const d = parseDate(value); text = d ? d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(',', '') : ''; }
  else if (kind === 'time') { const t = /^(\d{2}):(\d{2})/.exec(value || ''); text = t ? new Date(2000, 0, 1, +t[1], +t[2]).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', hour12: true }) : ''; }
  else { const mm = /^(\d{4})-(\d{2})$/.exec(value || ''); text = mm ? cap(new Date(+mm[1], +mm[2] - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' })) : ''; }
  const empty = kind === 'date' ? tr('Elegir fecha') : kind === 'time' ? tr('Elegir hora') : tr('Elegir mes');
  const pick = (v: string) => onChange?.(ev(v));

  return (
    <>
      <button type="button" id={id} data-flow="open" disabled={disabled} aria-label={rest['aria-label']} onClick={() => { onFocus?.(); setOpen(true); }}
              className={`${className} text-left truncate`}>
        <span className={text ? '' : 'opacity-50'}>{text || empty}</span>
      </button>
      {open && kind === 'date' && <DatePickerSheet value={value} min={min} max={max} onPick={pick} onClose={() => setOpen(false)} />}
      {open && kind === 'time' && <TimePickerSheet value={value} onPick={pick} onClose={() => setOpen(false)} />}
      {open && kind === 'month' && <MonthPickerSheet value={value} onPick={pick} onClose={() => setOpen(false)} />}
    </>
  );
}

export const DateInput = (p: FieldProps) => <Field kind="date" {...p} />;
export const TimeInput = (p: FieldProps) => <Field kind="time" {...p} />;
export const MonthInput = (p: FieldProps) => <Field kind="month" {...p} />;
