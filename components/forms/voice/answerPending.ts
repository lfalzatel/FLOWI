import { parseMultiVoiceTransaction, cleanReminderTitle, type ParsedVoiceItem, type ParsedVoiceResult, type ParsedVoiceCommand } from '@/lib/voiceParser';
import type { useCategories } from '@/hooks/useCategories';
import { tr } from '@/lib/i18n';

export type PendingAction = 'create_reminder' | 'create_note' | 'create_income' | 'create_expense';

// FLOWI preguntó algo ("¿Qué quieres recordar?", "¿Qué ingreso?"…): arma lo que se dijo como respuesta.
// Recordatorio: fecha (hoy o mañana), frecuencia y hora dichas; nota: título y contenido.
export function answerPending(action: PendingAction, text: string, allCategories: ReturnType<typeof useCategories>['allCategories'],
                              localizeResults: (rs: ParsedVoiceItem[]) => ParsedVoiceItem[]): ParsedVoiceItem[] {
  if (action === 'create_income') {
    const results = localizeResults(parseMultiVoiceTransaction(text, allCategories));
    results.forEach(r => {
      if (!('kind' in r) || r.kind === 'transaction') {
        const tx = r as ParsedVoiceResult;
        tx.type = 'ingreso';
        tx.isFixed = false;
        if (tx.category === 'Arriendo') {
          tx.category = 'Arriendo recibido';
        }
      }
    });
    return results;
  }

  if (action === 'create_expense') {
    const results = localizeResults(parseMultiVoiceTransaction(text, allCategories));
    results.forEach(r => {
      if (!('kind' in r) || r.kind === 'transaction') {
        const tx = r as ParsedVoiceResult;
        tx.type = 'gasto';
      }
    });
    return results;
  }

  if (action === 'create_reminder') {
    let dueDate = new Date().toISOString().split('T')[0];
    if (/\bmañana\b/i.test(text)) {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      dueDate = tomorrow.toISOString().split('T')[0];
    }

    // Detección de Frecuencia por Voz
    let frequency: 'once' | 'daily' | 'weekly' | 'monthly' = 'once';
    if (/\b(diario|diaria|cada d[íi]a|todos los d[íi]as)\b/i.test(text)) {
      frequency = 'daily';
    } else if (/\b(semanal|cada semana|todas las semanas)\b/i.test(text)) {
      frequency = 'weekly';
    } else if (/\b(mensual|cada mes|todos los meses)\b/i.test(text)) {
      frequency = 'monthly';
    }

    // Detección de Hora por Voz
    let time = '08:00';
    const timeMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|de la mañana|de la tarde|de la noche)?\b/i);
    if (timeMatch) {
      let hour = parseInt(timeMatch[1], 10);
      const min = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
      const period = timeMatch[3]?.toLowerCase();
      if (period && (period.includes('pm') || period.includes('tarde') || period.includes('noche')) && hour < 12) {
        hour += 12;
      } else if (period && (period.includes('am') || period.includes('mañana')) && hour === 12) {
        hour = 0;
      }
      if (hour >= 0 && hour <= 23 && min >= 0 && min <= 59) {
        time = `${hour.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
      }
    }

    const cleanTitle = cleanReminderTitle(text);

    const reminderCmd: ParsedVoiceCommand = {
      kind: 'command',
      action: 'create_reminder',
      targetUrl: '/servicios/recordatorios',
      title: tr('Nuevo Recordatorio 🔔'),
      content: cleanTitle,
      dueDate,
      time,
      frequency,
      label: tr('Guardar Recordatorio'),
      rawText: text
    };
    return [reminderCmd];
  }

  if (action === 'create_note') {
    let title = '';
    let content = text;

    const titleMatch = text.match(/\b(?:t[íi]tulo|asunto)\s*[:\-]?\s*(.+?)(?:\s+(?:contenido|nota|texto|cuerpo)\s*[:\-]?\s*(.+)|$)/i);
    if (titleMatch) {
      title = titleMatch[1].trim();
      if (titleMatch[2]) content = titleMatch[2].trim();
    } else {
      const parts = text.split(/[:\-–—]/);
      if (parts.length > 1 && parts[0].trim().length < 30) {
        title = parts[0].trim();
        content = parts.slice(1).join('-').trim();
      } else {
        const words = text.split(/\s+/);
        title = words.length <= 4 ? text : words.slice(0, 3).join(' ');
      }
    }

    title = title.charAt(0).toUpperCase() + title.slice(1);
    content = content.charAt(0).toUpperCase() + content.slice(1);

    const noteCmd: ParsedVoiceCommand = {
      kind: 'command',
      action: 'create_note',
      targetUrl: '/servicios/notas',
      title,
      content,
      label: tr('Guardar Nota'),
      rawText: text
    };
    return [noteCmd];
  }
  return [];
}
