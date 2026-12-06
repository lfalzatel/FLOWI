'use client';
import { AccountPicker } from '@/components/accounts/AccountPicker';
import { formatMoneyInput, parseMoneyInput } from '@/components/accounts/AccountModals';
import { CalcAmountInput } from '@/components/forms/CalcAmountInput';
import type { Account } from '@/lib/firestore';
import { investmentValue, kindOf } from '@/lib/investments';
import { tr } from '@/lib/i18n';
import type { useVoiceInvest } from './useVoiceInvest';

// Pasos del depósito en una inversión, para tocar en vez de hablar: tipo, cuál, cuánto, cuenta y Guardar
export function VoiceInvestPanel({ invest, accounts, activeAccounts }: {
  invest: ReturnType<typeof useVoiceInvest>;
  accounts: Account[];
  activeAccounts: Account[];
}) {
  const { investFlow, setInvestFlow, investAccount, setInvestAccount, investSaving, activeInv, invName, investKinds, investOptions,
          kindName, fmtMoney, closeInvest, chooseInvest, saveInvest } = invest;
  if (!investFlow) return null;
  const inv = investFlow.invId ? activeInv.find(i => i.id === investFlow.invId) : undefined;
  const optBtn = `w-full flex items-center gap-3 px-3 py-2.5 text-left text-sm border transition-colors active:scale-[0.98] rounded-xl border-glass-border text-text-primary hover:bg-white/10 t-sq t-line-40 t-acc`;
  const num = (i: number) => <span className={`w-6 h-6 shrink-0 flex items-center justify-center text-xs font-bold bg-accent/15 text-accent rounded-full t-sq`}>{i + 1}</span>;
  return (
    <div className="w-full mt-1 mb-2 space-y-2 text-left normal-case">
      <p className={`text-sm font-bold text-text-primary t-acc t-up`}>
        {investFlow.step === 'kind' ? tr('¿En qué quieres depositar?')
          : investFlow.step === 'pick' ? tr('¿En cuál?')
          : investFlow.step === 'amount' ? tr('¿Cuánto quieres depositar en {a}?', { a: inv ? invName(inv) : '' })
          : tr('Depositar en {a}', { a: inv ? invName(inv) : '' })}
      </p>
      {investFlow.step === 'kind' && investKinds.map((k, i) => (
        <button key={k} type="button" onClick={() => chooseInvest({ kind: k, invId: null })} className={optBtn}>
          {num(i)}<span className="font-semibold">{kindName(k)}</span>
          <span className="ml-auto text-[11px] text-text-muted">{investOptions(k).length}</span>
        </button>
      ))}
      {investFlow.step === 'pick' && investOptions(investFlow.kind).map((o, i) => (
        <button key={o.id} type="button" onClick={() => chooseInvest({ invId: o.id as string })} className={optBtn}>
          {num(i)}<span className="font-semibold truncate">{invName(o)}</span>
          <span className="ml-auto text-[11px] text-text-muted tabular-nums">{fmtMoney(investmentValue(o).value)}</span>
        </button>
      ))}
      {(investFlow.step === 'amount' || investFlow.step === 'confirm') && (
        <CalcAmountInput id="voice-invest-amount" label={tr('¿Cuánto?')}
                         value={investFlow.amount ? formatMoneyInput(investFlow.amount) : ''}
                         onType={(raw) => setInvestFlow(f => f && ({ ...f, amount: parseMoneyInput(formatMoneyInput(raw)) || null, step: 'confirm' }))}
                         onValue={(n) => setInvestFlow(f => f && ({ ...f, amount: n || null, step: 'confirm' }))} toNum={parseMoneyInput}
                         className={`w-full bg-glass border px-4 py-3 font-bold text-text-primary focus:outline-none border-glass-border rounded-xl focus:border-accent t-line-30 t-sq`} />
      )}
      {investFlow.step === 'confirm' && (<>
        <AccountPicker accounts={accounts} value={investAccount} onChange={setInvestAccount}
                       label={tr('¿De qué cuenta sale?')} noneLabel={tr('No descontar')}
                       hint={tr('Lo descuento de la cuenta y de lo que puedes gastar este mes (es ahorro, no gasto).')} />
        {inv && kindOf(inv) === 'cdt' && (
          <p className="text-[11px] text-text-muted">{tr('En un CDT el depósito se suma al capital del periodo.')}</p>
        )}
        <button type="button" onClick={saveInvest}
                disabled={!investFlow.amount || investSaving || (activeAccounts.length > 0 && investAccount === undefined)}
                className={`w-full py-3 font-bold disabled:opacity-50 rounded-xl bg-accent text-white t-edge t-cta t-sq t-acc t-up`}>
          {investSaving ? tr('Guardando...') : tr('Guardar')}
        </button>
      </>)}
      <div className="flex justify-between pt-1">
        {investFlow.step !== 'kind' && investKinds.length > 1 ? (
          <button type="button" onClick={() => chooseInvest(investFlow.step === 'pick' ? { kind: null, invId: null } : { invId: null })}
                  className="text-xs text-text-muted">← {tr('Volver')}</button>
        ) : <span />}
        <button type="button" onClick={closeInvest} className="text-xs text-text-muted">{tr('Cancelar')}</button>
      </div>
    </div>
  );
}
