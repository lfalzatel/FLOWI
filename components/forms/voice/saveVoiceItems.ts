import { addExpense, addDebt, addNote, addReminder, markReminderPaid, isFixedExpenseCategory } from '@/lib/firestore';
import { newPhotoId, saveReceiptPhoto } from '@/lib/receiptPhoto';
import { triggerPowerAnimation, triggerConfettiWithSynth } from '@/components/dashboard/PowerAnimation';
import { detectUserLocaleAndCurrency } from '@/lib/geoUtils';
import { ParsedVoiceItem, ParsedVoiceResult, ParsedVoiceCommand, speakText } from '@/lib/voiceParser';
import { Commitment, linkFields } from '@/lib/commitments';
import { dateKey } from '@/lib/reminderDue';
import { groupByCategory, splitTotal } from '@/lib/receiptItems';
import { tr } from '@/lib/i18n';

// Guarda todo lo leído: comandos (ir a, nota, recordatorio), deudas, gastos repartidos por categoría y
// movimientos sueltos (unidos al compromiso que pagan). Lanza la animación y devuelve la frase para decir en voz alta.
export async function saveVoiceItems({ userId, items, currency, pendingCommitments, navigate, photo }: {
  userId: string;
  items: ParsedVoiceItem[];
  currency?: string;
  pendingCommitments: Commitment[];
  navigate: (url: string) => void;
  photo?: string | null; // foto del recibo para guardarla con el gasto (lib/receiptPhoto.ts)
}): Promise<string> {
  // La foto se guarda primero; si no se puede, los gastos se guardan igual sin foto
  let photoId: string | null = null;
  if (photo && items.some(r => !('kind' in r && r.kind === 'command') && (r as ParsedVoiceResult).type === 'gasto')) {
    photoId = newPhotoId();
    try { await saveReceiptPhoto(userId, photoId, photo); }
    catch (err) { console.error('No se pudo guardar la foto:', err); photoId = null; }
  }
  const withPhoto = photoId ? { photoId } : {};
  for (const res of items) {
    // Manejo de Comandos por Voz (Navegación / Notas / Recordatorios)
    if ('kind' in res && res.kind === 'command') {
      const cmd = res as ParsedVoiceCommand;
      const locale = detectUserLocaleAndCurrency(currency);

      if (cmd.action === 'navigate' && cmd.targetUrl) {
        speakText(tr('Navegando a {a}', { a: cmd.label || cmd.title }), locale.language);
        navigate(cmd.targetUrl);
      } else if (cmd.action === 'create_note') {
        await addNote({
          userId: userId,
          title: cmd.title || tr('Nota por voz'),
          content: cmd.content || cmd.rawText,
          color: '#3B82F6',
        });
      } else if (cmd.action === 'create_reminder') {
        await addReminder({
          userId: userId,
          title: cmd.content || cmd.title || tr('Recordatorio por voz'),
          description: cmd.rawText,
          type: cmd.frequency || 'once',
          date: cmd.dueDate || undefined,
          // Mensual o semanal: se repite el día que se dijo ("el 15" → cada 15)
          ...(cmd.dueDate && cmd.frequency === 'monthly' ? { dayOfMonth: new Date(cmd.dueDate + 'T12:00').getDate() } : {}),
          ...(cmd.dueDate && cmd.frequency === 'weekly' ? { dayOfWeek: new Date(cmd.dueDate + 'T12:00').getDay() } : {}),
          ...(cmd.amount ? { amount: cmd.amount } : {}),
          time: cmd.time || '08:00',
          sound: true,
          pushEnabled: true,
          inAppEnabled: true,
          active: true,
        });
      }
      continue;
    }

    // Manejo de Transacciones Estándar (Gastos / Ingresos / Deudas)
    const tx = res as ParsedVoiceResult;
    if (!tx.amount || tx.amount <= 0) continue;

    if (tx.type === 'deuda') {
      await addDebt({
        userId: userId,
        title: tx.description || tr('Deuda con {a}', { a: tx.debtPerson || 'persona' }),
        totalAmount: tx.amount,
        interestRate: tx.interestRate || 0,
        direction: tx.debtDirection || 'debo',
        paidAmount: 0,
        status: 'pending',
      });
    } else if (tx.type === 'gasto' && tx.items?.length && (tx as any)._split === true
               && groupByCategory(tx.items, tx.category).length > 1) {
      // Compra repartida: un gasto por categoría, con sus productos, que juntos suman lo pagado
      const groups = groupByCategory(tx.items, tx.category);
      const amounts = splitTotal(groups, tx.amount);
      const receiptId = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const when = tx.time
        ? new Date(`${tx.date || new Date().toLocaleDateString('en-CA')}T${tx.time}:00`)
        : !tx.date || tx.date === new Date().toLocaleDateString('en-CA') ? new Date() : new Date(`${tx.date}T12:00:00`);
      const base = (tx.merchant || tx.description || tr('Compra')).slice(0, 40);
      for (let g = 0; g < groups.length; g++) {
        const names = groups[g].items.slice(0, 2).map(i => i.name.toLowerCase().replace(/^\w/, c => c.toUpperCase())).join(', ');
        await addExpense({
          userId: userId,
          amount: amounts[g],
          type: 'gasto',
          category: groups[g].category,
          description: `${base}: ${names}${groups[g].items.length > 2 ? '…' : ''}`.slice(0, 80),
          date: new Date(when.getTime() + g * 1000), // mismo momento, en orden
          isFixed: isFixedExpenseCategory(groups[g].category),
          ...(tx.merchant ? { merchant: tx.merchant } : {}),
          ...(tx.paymentMethod ? { paymentMethod: tx.paymentMethod } : {}),
          items: groups[g].items,
          receiptId,
          ...withPhoto,
        });
      }
    } else {
      // "Es un gasto fijo" con el compromiso que paga: queda unido y el compromiso pasa a pagado
      const paysKey = tx.type === 'gasto' && tx.isFixed ? (tx as any)._commitmentKey as string | undefined : undefined;
      const pays: Commitment | undefined = paysKey ? pendingCommitments.find(c => c.key === paysKey) : undefined;
      await addExpense({
        userId: userId,
        amount: tx.amount,
        type: tx.type,
        category: tx.category,
        description: tx.description,
        date: tx.time
          ? new Date(`${tx.date || new Date().toLocaleDateString('en-CA')}T${tx.time}:00`)
          : !tx.date || tx.date === new Date().toLocaleDateString('en-CA') ? new Date() : new Date(`${tx.date}T12:00:00`),
        isFixed: tx.isFixed,
        ...(tx.merchant ? { merchant: tx.merchant } : {}),
        ...(tx.paymentMethod ? { paymentMethod: tx.paymentMethod } : {}),
        ...(tx.type === 'gasto' && tx.items?.length ? { items: tx.items } : {}),
        ...(tx.type === 'gasto' ? withPhoto : {}),
        ...(pays ? linkFields(pays) : {}),
      });
      if (pays?.reminder?.id) {
        await markReminderPaid(pays.reminder.id, dateKey(pays.dueDate)).catch(err => console.error('Error marking reminder as paid:', err));
      }
    }
  }

  // Determinar animación de confeti + tarjeta 3D holográfica
  const isReminder = items.some(r => 'kind' in r && r.kind === 'command' && r.action === 'create_reminder');
  const isNote = items.some(r => 'kind' in r && r.kind === 'command' && r.action === 'create_note');
  const isMultipleTx = items.length > 1;

  if (isReminder) {
    triggerPowerAnimation(0, 'edicion', tr('RECORDATORIO AGENDADO'), tr('¡AGENDADO!'));
    triggerConfettiWithSynth(3.0);
  } else if (isNote) {
    triggerPowerAnimation(0, 'edicion', tr('NOTA GUARDADA'), tr('¡GUARDADA!'));
    triggerConfettiWithSynth(3.0);
  } else if (isMultipleTx) {
    triggerConfettiWithSynth(3.0);
  } else if (items.length === 1 && (!('kind' in items[0]) || items[0].kind === 'transaction')) {
    const tx = items[0] as ParsedVoiceResult;
    if (tx.amount && tx.amount > 0) {
      triggerPowerAnimation(tx.amount, tx.type === 'ingreso' ? 'ingreso' : 'gasto');
    }
  }

  let spokenMsg = tr('Transacciones guardadas con éxito');
  if (isReminder) spokenMsg = tr('Recordatorio agendado con éxito');
  else if (isNote) spokenMsg = tr('Nota guardada con éxito');
  return spokenMsg;
}
