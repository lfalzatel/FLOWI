'use client';
import { Check, ChevronDown, RefreshCw } from 'lucide-react';
import { DateInput, TimeInput } from '@/components/ui/DateTimePicker';
import { CategoryIcon } from '@/components/CategoryIcon';
import { CurrencySign } from '@/hooks/useCurrencySymbol';
import type { useCategories } from '@/hooks/useCategories';
import { ReceiptItemsList, ItemsByCategory } from '@/components/forms/ReceiptItemsList';
import { groupByCategory, splitTotal } from '@/lib/receiptItems';
import { suggestItemCategory } from '@/lib/txSuggest';
import { findRepeatedPayment, repeatedPaymentText } from '@/lib/repeatedPayment';
import { Commitment, commitmentWhen, rankCommitmentsFor } from '@/lib/commitments';
import type { PersonBalance, SharedEntry } from '@/lib/shared';
import type { Transaction } from '@/lib/firestore';
import type { ParsedVoiceResult } from '@/lib/voiceParser';
import { formatCurrency } from '@/lib/format';
import { currentLocale, tr } from '@/lib/i18n';

// Ingreso que nombra a alguien que te debe de un gasto compartido: puede ser su abono
export type AbonoMatch = { person: PersonBalance<Transaction>; entry: SharedEntry<Transaction> };

// Tarjeta de un movimiento leído (dictado o recibo): tipo, monto, categoría, descripción, fecha,
// productos, con qué pagaste, gasto fijo con su compromiso y "enviar a un amigo". Todo se edita aquí mismo.
export function VoiceTxCard({ res, update, hl, onFocusField, onPickCategory, match, onAbono, onSend, fromReceipt, currency,
                              payOptions, payLabel, pendingCommitments, transactions, allCategories }: {
  res: ParsedVoiceResult;
  update: (key: string, val: any) => void;
  hl: (key: string) => string;        // resalta el campo que la corrección por voz acaba de cambiar
  onFocusField: () => void;           // al tocar un campo se apaga el micrófono
  onPickCategory: () => void;
  match: AbonoMatch | null;
  onAbono: () => void;
  onSend?: () => void;                // solo con cuenta (no invitado)
  fromReceipt: boolean;               // la fecha vino del recibo
  currency?: string;
  payOptions: string[];
  payLabel?: (method: string) => string; // nombre de la cuenta para mostrar ("Visa Oro" en vez de "Tarjeta crédito")
  pendingCommitments: Commitment[];
  transactions: Transaction[];
  allCategories: ReturnType<typeof useCategories>['allCategories'];
}) {
  return (
    <div>
      <div className="flex flex-col items-start gap-1 mb-2 pr-8">
        {(() => {
          const m = match;
          if (!m) return null;
          const first = m.person.name.split(/\s+/)[0];
          return (
            <button type="button"
                    onClick={onAbono}
                    className={`w-full text-left mb-1 p-2.5 border-2 border-accent bg-accent/10 normal-case rounded-xl t-sq`}>
              <span className="block text-xs font-bold text-accent">🤝 {tr('¿Es un abono de {a}?', { a: first })}</span>
              <span className="block text-[11px] text-text-secondary">
                {tr('Te debe {a} de «{b}». Toca para registrarlo como abono.', { a: formatCurrency(m.entry.pending, 'COP'), b: m.entry.tx.description?.trim() || m.entry.tx.category })}
              </span>
            </button>
          );
        })()}
        <span className="text-[9px] text-amber-300 font-medium leading-tight">
          {(res as any)._dup && (
            <span className="block text-amber-400 font-semibold mb-0.5">⚠ {tr('Parece que ya lo registraste el {a}. Bórralo con 🗑 si es el mismo.', { a: (res as any)._dup })}</span>
          )}
          {!(res as any)._dup && (() => {
            const prev = findRepeatedPayment({ type: res.type, category: res.category, merchant: res.merchant, isFixed: res.isFixed,
              date: res.date ? new Date(`${res.date}T12:00:00`) : new Date() }, transactions);
            return prev ? <span className="block text-amber-400 font-semibold mb-0.5">⚠ {repeatedPaymentText(prev)} {tr('¿Es otro pago? Si no, bórralo con 🗑.')}</span> : null;
          })()}
          💡 {tr('Toca para convertir a')} {res.type === 'gasto' ? tr('Ingreso 🟢') : tr('Gasto 🔴')}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const nextType = res.type === 'gasto' ? 'ingreso' : res.type === 'ingreso' ? 'deuda' : 'gasto';
              update('type', nextType);
            }}
            title={tr('Toca para cambiar entre Gasto, Ingreso o Deuda')}
            className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border transition-all active:scale-95 flex items-center gap-1 cursor-pointer ${
              res.type === 'ingreso' 
                ? 'text-emerald-400 bg-emerald-500/15 border-emerald-500/40 hover:bg-emerald-500/25' 
                : res.type === 'deuda' 
                ? 'text-yellow-400 bg-yellow-500/15 border-yellow-500/40 hover:bg-yellow-500/25' 
                : 'text-red-400 bg-red-500/15 border-red-500/40 hover:bg-red-500/25'
            }`}
          >
            <span>{res.type === 'deuda' && res.debtDirection === 'me_deben' ? tr('ME DEBEN') : tr(res.type === 'gasto' ? 'Gasto' : res.type === 'ingreso' ? 'Ingreso' : 'Deuda').toUpperCase()} {tr('DETECTADO')}</span>
            <RefreshCw className="w-2.5 h-2.5 opacity-70" />
          </button>
          {res.isFixed && res.type === 'gasto' && (
            <span className="text-[8px] px-1.5 py-0.2 rounded bg-orange-500/20 text-orange-400 font-bold uppercase">
              {tr('Gasto Fijo')}
            </span>
          )}
        </div>
      </div>

      {/* Campos directamente editables en la tarjeta */}
      <div className="space-y-2 pt-1 border-t border-white/10">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Monto')}</label>
            <div className="relative flex items-center">
              <span className="absolute left-2 text-xs font-bold text-accent"><CurrencySign /></span>
              <input autoComplete="off" 
                type="number"
                value={res.amount || ''}
                onFocus={onFocusField}
                onChange={(e) => update('amount', parseFloat(e.target.value) || 0)}
                className={`w-full pl-6 pr-2 py-1.5 text-xs font-extrabold focus:outline-none focus:border-accent transition-shadow ${hl('amount')} rounded-xl bg-black/40 border border-white/20 text-accent t-sq t-line-40 t-acc t-mono`}
              />
            </div>
          </div>

          <div>
            <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Categoría')}</label>
            <button
              type="button"
              onClick={onPickCategory}
              className={`w-full flex items-center justify-between p-1.5 text-xs border truncate active:scale-95 transition-all ${hl('category')} rounded-xl bg-black/40 border border-white/20 text-text-primary t-sq t-line-40 t-acc t-mono`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <CategoryIcon icon={res.category} label={res.category} className="w-3.5 h-3.5 text-accent shrink-0" />
                <span className="truncate font-semibold">{res.category || tr('Seleccionar')}</span>
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0" />
            </button>
          </div>
        </div>

        <div>
          <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Descripción / Concepto')}</label>
          <input autoComplete="off" 
            type="text"
            value={res.description}
            onFocus={onFocusField}
            onChange={(e) => update('description', e.target.value)}
            placeholder={tr('Escribe la descripción...')}
            className={`w-full px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-accent transition-shadow ${hl('description')} rounded-xl bg-black/40 border border-white/20 text-text-primary t-sq t-line-40 t-acc t-mono`}
          />
        </div>
        {/* Fecha: si no es de hoy se destaca (si no, el gasto "desaparece" de la lista de hoy) y se puede cambiar */}
        {res.date && res.date !== new Date().toLocaleDateString('en-CA') ? (() => {
          const today = new Date().toLocaleDateString('en-CA');
          const days = Math.round((new Date(`${today}T12:00:00`).getTime() - new Date(`${res.date}T12:00:00`).getTime()) / 86400000);
          return (
            <div className={`p-2 border border-amber-400/50 bg-amber-400/10 normal-case space-y-1.5 ${hl('date')} rounded-xl t-sq`}>
              <p className="text-[11px] text-amber-300 font-semibold leading-snug">
                📅 {tr('Se guardará con fecha del')} {new Date(`${res.date}T12:00:00`).toLocaleDateString(currentLocale(), { weekday: 'long', day: 'numeric', month: 'long', ...(res.date.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) })}
                {days > 0 ? (days === 1 ? tr(' (hace 1 día)') : tr(' (hace {n} días)', { n: days })) : ''}{fromReceipt ? tr(', la que dice el recibo.') : '.'}
              </p>
              <div className="flex items-center gap-2">
                <DateInput autoComplete="off" value={res.date} max={today}
                       onChange={(e) => { if (e.target.value) { update('date', e.target.value); update('time', undefined); } }}
                       aria-label={tr('Cambiar la fecha')}
                       className={`flex-1 min-w-0 px-2 py-1 text-xs bg-black/40 border border-white/20 text-text-primary rounded-lg t-sq`} />
                <TimeInput autoComplete="off" value={res.time || '12:00'}
                       onChange={(e) => update('time', e.target.value || undefined)}
                       aria-label={tr('Cambiar la hora')}
                       className={`flex-1 min-w-0 px-2 py-1 text-xs bg-black/40 border border-white/20 text-text-primary rounded-lg t-sq`} />
              </div>
            </div>
          );
        })() : (
          // Hoy (o sin fecha leída, que se guarda hoy): siempre se ve y se puede cambiar la fecha y la hora
          <div className={`space-y-0.5 normal-case ${hl('date')}`}>
            <span className="text-[9px] font-bold text-text-muted uppercase block">{tr('Fecha y hora')}</span>
            <div className="flex items-center gap-2">
              <DateInput autoComplete="off" value={res.date || new Date().toLocaleDateString('en-CA')} max={new Date().toLocaleDateString('en-CA')}
                     onChange={(e) => { if (e.target.value) update('date', e.target.value); }}
                     aria-label={tr('Cambiar la fecha')}
                     className={`flex-1 min-w-0 px-2 py-1 text-xs bg-black/40 border border-white/20 text-text-primary rounded-lg t-sq`} />
              <TimeInput autoComplete="off" value={res.time || new Date().toTimeString().slice(0, 5)}
                     onChange={(e) => update('time', e.target.value || undefined)}
                     aria-label={tr('Cambiar la hora')}
                     className={`flex-1 min-w-0 px-2 py-1 text-xs bg-black/40 border border-white/20 text-text-primary rounded-lg t-sq`} />
            </div>
          </div>
        )}
        {res.type === 'gasto' && res.items?.length ? (
          <div className="space-y-2">
            <ReceiptItemsList items={res.items} total={res.amount}
                              fallbackCategory={res.category}
                              categories={allCategories.filter(c => !c.type || c.type === 'gasto')}
                              suggest={(n) => suggestItemCategory(n, transactions, allCategories.filter(c => !c.type || c.type === 'gasto'))}
                              onChange={(next) => update('items', next)}
                              onUseSum={(s) => update('amount', s)}
                              onAddToTotal={(v) => update('amount', (res.amount || 0) + v)} />
            <ItemsByCategory items={res.items} total={res.amount || 0} fallbackCategory={res.category}
                             split={false}
                             onSplit={(v) => update('_split', v)}
                             categories={allCategories}
                             amounts={splitTotal(groupByCategory(res.items, res.category), res.amount || 0)} />
          </div>
        ) : null}
        {(res.type === 'gasto' || res.type === 'ingreso') && (
          <div className="space-y-1">
            <span className="text-[10px] font-semibold text-text-muted uppercase tracking-wider">
              {res.type === 'gasto' ? tr('¿Con qué pagaste?') : tr('¿Dónde lo recibiste?')}
            </span>
            <div className={`flex flex-wrap gap-1.5 p-0.5 -m-0.5 ${hl('paymentMethod')}`}>
              {payOptions.map(m => {
                const on = (res as any).paymentMethod === m;
                return (
                  <button key={m} type="button" onClick={() => update('paymentMethod', on ? undefined : m)}
                          className={`px-2.5 py-1 text-[11px] font-semibold border transition-colors normal-case rounded-full t-sq ${on ? 'border-accent bg-accent/15 text-accent' : 'border-white/15 text-text-secondary hover:bg-white/5'}`}>
                    {payLabel ? payLabel(m) : m}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {res.type === 'gasto' && !(res as any)._split && (() => {
          // Gasto fijo: al leer un recibo del banco se puede decir qué compromiso del mes paga
          const options = res.isFixed ? rankCommitmentsFor(pendingCommitments, {
            amount: res.amount || 0, category: res.category, description: res.description, merchant: res.merchant,
            date: res.date ? new Date(`${res.date}T12:00:00`) : new Date(),
          }).slice(0, 5) : [];
          const chosen = (res as any)._commitmentKey as string | undefined;
          return (
            <div className={`space-y-1.5 p-2 border normal-case ${res.isFixed ? 'border-orange-400/40 bg-orange-500/5' : 'border-white/10'} rounded-xl t-sq`}>
              <button type="button" role="switch" aria-checked={!!res.isFixed}
                      onClick={() => { update('isFixed', !res.isFixed); if (res.isFixed) update('_commitmentKey', undefined); }}
                      className="w-full flex items-center justify-between gap-2 text-left">
                <span className="min-w-0">
                  <span className="block text-[11px] font-bold text-text-primary">📌 {tr('Es un gasto fijo')}</span>
                  <span className="block text-[10px] text-text-muted leading-snug">{tr('Arriendo, servicios, cuotas… lo que pagas cada mes.')}</span>
                </span>
                <span className={`relative w-9 h-5 shrink-0 rounded-full transition-colors ${res.isFixed ? 'bg-orange-400' : 'bg-white/20'}`}>
                  <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${res.isFixed ? 'left-[18px]' : 'left-0.5'}`} />
                </span>
              </button>
              {res.isFixed && options.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[10px] font-semibold text-text-muted uppercase tracking-wider">{tr('¿Qué compromiso pagaste?')}</span>
                  <div className="space-y-1">
                    {options.map(c => {
                      const on = chosen === c.key;
                      return (
                        <button key={c.key} type="button" onClick={() => update('_commitmentKey', on ? undefined : c.key)}
                                className={`w-full flex items-center gap-2 px-2 py-1.5 text-left border transition-colors rounded-lg t-sq ${on ? 'border-accent bg-accent/15' : 'border-white/10 hover:bg-white/5'}`}>
                          <span className={`w-3.5 h-3.5 shrink-0 rounded-full border flex items-center justify-center ${on ? 'border-accent bg-accent' : 'border-white/30'}`}>
                            {on && <Check className="w-2.5 h-2.5 text-white" />}
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className={`block text-[11px] font-semibold truncate ${on ? 'text-accent' : 'text-text-primary'}`}>{c.title}</span>
                            <span className="block text-[10px] text-text-muted">{commitmentWhen(c)}</span>
                          </span>
                          {c.amount ? <span className="text-[11px] font-semibold text-text-secondary shrink-0">{formatCurrency(c.amount, currency || 'COP')}</span> : null}
                        </button>
                      );
                    })}
                  </div>
                  <span className="block text-[10px] text-text-muted leading-snug">
                    {chosen ? tr('Al guardar, ese compromiso queda pagado.') : tr('Escoge uno para que quede pagado, o déjalo así si es otro gasto fijo.')}
                  </span>
                </div>
              )}
            </div>
          );
        })()}
        {res.type === 'gasto' && (res.amount || 0) > 0 && onSend && (
          <button type="button" onClick={onSend}
                  className="flex items-center gap-1.5 text-[11px] font-semibold text-accent normal-case">
            ✈️ {tr('¿Es de otra persona? Enviar a un amigo')}
          </button>
        )}
      </div>
    </div>
  );
}
