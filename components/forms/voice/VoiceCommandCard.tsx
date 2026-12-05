'use client';
import { Bell, Compass, StickyNote } from 'lucide-react';
import { DateInput, TimeInput } from '@/components/ui/DateTimePicker';
import type { ParsedVoiceCommand } from '@/lib/voiceParser';
import { tr } from '@/lib/i18n';

// Tarjeta de un comando dictado: recordatorio (frecuencia, fecha, hora), nota o ir a una página
export function VoiceCommandCard({ cmd, update, onFocusField }: {
  cmd: ParsedVoiceCommand;
  update: (key: string, val: any) => void;
  onFocusField: () => void; // al tocar un campo se apaga el micrófono
}) {
  return (
    <div>
      {cmd.action === 'create_reminder' ? (
        <div className="space-y-2.5 mt-1">
          <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-amber-400">
            <Bell className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            <span>{tr('RECORDATORIO DETECTADO')}</span>
          </div>

          {/* Frecuencia Selectors */}
          <div>
            <label className="text-[9px] font-bold text-text-muted uppercase block mb-1">{tr('Frecuencia')}</label>
            <div className="grid grid-cols-4 gap-1">
              {[
                { key: 'once', label: tr('Una vez') },
                { key: 'daily', label: tr('Diario') },
                { key: 'weekly', label: tr('Semanal') },
                { key: 'monthly', label: tr('Mensual') },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => update('frequency', f.key)}
                  className={`py-1 px-1 rounded-lg text-[9px] font-bold transition-all ${
                    (cmd.frequency || 'once') === f.key
                      ? 'bg-amber-500/25 border border-amber-500 text-amber-400'
                      : 'bg-white/5 border border-white/10 text-text-muted hover:bg-white/10'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Hora y Fecha */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Hora')}</label>
              <TimeInput autoComplete="off"
                value={cmd.time || '08:00'}
                onFocus={onFocusField}
                onChange={(e) => update('time', e.target.value)}
                className={`w-full px-2 py-1.5 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-400 bg-black/40 border border-white/20 text-white t-mono`}
              />
            </div>
            <div>
              <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Fecha')}</label>
              <DateInput autoComplete="off"
                value={cmd.dueDate || ''}
                onFocus={onFocusField}
                onChange={(e) => update('dueDate', e.target.value)}
                className={`w-full px-2 py-1.5 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-400 bg-black/40 border border-white/20 text-white t-mono`}
              />
            </div>
          </div>

          {/* Detalle */}
          <div>
            <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Título / Recordar')}</label>
            <input autoComplete="off"
              type="text"
              value={cmd.content || ''}
              onFocus={onFocusField}
              onChange={(e) => update('content', e.target.value)}
              placeholder={tr('Escribe el detalle...')}
              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium focus:outline-none focus:border-amber-400 bg-black/40 border border-white/20 text-text-primary t-mono`}
            />
          </div>
        </div>
      ) : cmd.action === 'create_note' ? (
        <div className="space-y-2.5 mt-1">
          <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-purple-400">
            <StickyNote className="w-3.5 h-3.5 text-purple-400 animate-pulse" />
            <span>{tr('NOTA IMPORTANTE DETECTADA')}</span>
          </div>

          {/* Título de la Nota */}
          <div>
            <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Título de la Nota')}</label>
            <input autoComplete="off"
              type="text"
              value={cmd.title || ''}
              onFocus={onFocusField}
              onChange={(e) => update('title', e.target.value)}
              placeholder={tr('Ej: Citas médicas, Lista de compras...')}
              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold focus:outline-none focus:border-purple-400 bg-black/40 border border-white/20 text-white t-mono`}
            />
          </div>

          {/* Contenido / Nota */}
          <div>
            <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Contenido / Nota')}</label>
            <textarea
              rows={3}
              value={cmd.content || ''}
              onFocus={onFocusField}
              onChange={(e) => update('content', e.target.value)}
              placeholder={tr('Escribe o corrige el contenido...')}
              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium focus:outline-none focus:border-purple-400 leading-relaxed resize-none bg-black/40 border border-white/20 text-text-primary t-bright t-mono`}
            />
          </div>
        </div>
      ) : (
        <div>
          <div className="flex items-center gap-1.5 mb-1 text-[9px] font-bold uppercase tracking-wider text-amber-400">
            {cmd.action === 'navigate' ? <Compass className="w-3 h-3 text-blue-400" /> : <Bell className="w-3 h-3 text-amber-400 animate-pulse" />}
            <span>
              {cmd.action === 'ask_followup' 
                ? (cmd.prompt?.includes('anotar') ? tr('📝 NUEVA NOTA (ESCUCHANDO DETALLES)') : tr('🔔 NUEVO RECORDATORIO (ESCUCHANDO DETALLES)'))
                : tr('COMANDO DE VOZ IA')}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
              {cmd.action === 'navigate' ? <Compass className="w-5 h-5 text-blue-400" /> : <Bell className="w-5 h-5 text-amber-400" />}
            </div>
            <div className="flex-1 truncate">
              <p className={`text-xs font-bold truncate text-text-primary t-acc`}>
                {cmd.title}
              </p>
              <p className="text-[11px] text-amber-300 font-medium truncate">
                {cmd.action === 'ask_followup' ? tr(cmd.prompt || '') : (cmd.content || cmd.rawText)}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
