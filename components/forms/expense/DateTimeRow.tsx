'use client';
import { useState } from 'react';
import { CalendarDays, ChevronDown, Clock } from 'lucide-react';
import { DatePickerSheet, TimePickerSheet } from '@/components/ui/DateTimePicker';
import { getLocalDateString } from '@/lib/dateUtils';
import { useT, tr } from '@/lib/i18n';

// Fecha y hora del movimiento: una línea arriba; se resalta si no es hoy para que no se guarde en otro
// día sin querer. Cada botón abre el calendario o el reloj de FLOWI (con los colores del tema)
export function DateTimeRow({ date, time, setDate, setTime, editing }: {
  date: string;  // AAAA-MM-DD
  time: string;  // HH:MM
  setDate: (v: string) => void;
  setTime: (v: string) => void;
  editing: boolean;
}) {
  const { t, locale } = useT();
  // Calendario o reloj propios abiertos (los del celular no seguían el tema y se salían de la pantalla)
  const [dtPicker, setDtPicker] = useState<null | 'date' | 'time'>(null);
  const isToday = date === getLocalDateString();
  const yesterday = getLocalDateString(new Date(Date.now() - 86_400_000));
  const [yy, mm, dd] = date.split('-').map(Number);
  const [hh, mi] = (time || '12:00').split(':').map(Number);
  const when = new Date(yy, mm - 1, dd, hh, mi);
  const full = when.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(',', '');
  const dayText = isToday ? `${t('Hoy')}, ${full}` : date === yesterday ? `${t('Ayer')}, ${full}` : full;
  const timeText = when.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', hour12: true });
  const odd = !isToday && !editing;
  return (
    <div className="mt-3">{/* margen propio: dentro del fieldset "contents" no llega el espacio del contenedor */}
      {/* Fecha y hora: cada botón abre el calendario o el reloj de FLOWI, con los colores del tema */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <button type="button" id="tx-date" aria-label={tr('Fecha')} onClick={() => setDtPicker('date')}
                className={`min-w-0 flex items-center gap-2 whitespace-nowrap text-xs font-semibold normal-case px-3 py-1.5 border rounded-full t-sq ${odd ? 'border-amber-400/60 bg-amber-400/10 text-amber-300' : 'border-glass-border text-text-secondary'}`}>
          <CalendarDays className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate flex-1 text-left">{dayText}</span>
          <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-60" />
        </button>
        <button type="button" id="tx-time" aria-label={tr('Hora')} onClick={() => setDtPicker('time')}
                className={`flex items-center gap-2 whitespace-nowrap text-xs font-semibold normal-case px-3 py-1.5 border rounded-full t-sq border-glass-border text-text-secondary`}>
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{timeText}</span>
        </button>
        {dtPicker === 'date' && <DatePickerSheet value={date} onPick={(v) => { if (v) setDate(v); }} onClose={() => setDtPicker(null)} />}
        {dtPicker === 'time' && <TimePickerSheet value={time} onPick={(v) => { if (v) setTime(v); }} onClose={() => setDtPicker(null)} />}
      </div>
    </div>
  );

}
