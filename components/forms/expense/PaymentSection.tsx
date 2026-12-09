'use client';
import { useEffect, useState, type RefObject } from 'react';
import { CategoryIcon } from '@/components/CategoryIcon';
import { AccountFormModal } from '@/components/accounts/AccountModals';
import { BankPickerSheet, BankLogo } from '@/components/accounts/BankPickerSheet';
import { findCatalogEntry, PAYMENT_METHODS } from '@/lib/categories';
import { paymentLabel } from '@/lib/accounts';
import { useT, tr } from '@/lib/i18n';
import { chipClass, labelClass, VISIBLE_PAYMENTS } from './styles';
import type { ExpenseAccount } from './useExpenseAccount';

const NO_ACCOUNTS_HINT_KEY = 'flowi_no_accounts_hint_off';
// Formas de pago de todos los países (Efectivo, Tarjeta, Transferencia): no sirven de ejemplo de banco
const GENERAL_PAYMENTS = new Set(PAYMENT_METHODS.filter(p => !p.langs).map(p => p.label));

// "Pagaste con" / "Lo recibiste en": formas de pago, a qué cuenta va y, si no hay cuenta, crearla
export function PaymentSection({ boxRef, step, type, paymentMethod, acct }: {
  boxRef: RefObject<HTMLDivElement>;
  step: string | null;
  type: 'gasto' | 'ingreso';
  paymentMethod: string;
  acct: ExpenseAccount;
}) {
  const { t } = useT();
  const { accounts, activeAccounts, accountMethods, accountOfMethod, mainAccount, targetAccount, beforeBase, countBefore, setCountBeforeChoice, choosePayment, guessKind, paymentOptions } = acct;
  const [showAllPayments, setShowAllPayments] = useState(false);
  const [creatingAccount, setCreatingAccount] = useState(false);
  const visiblePayments = paymentOptions.slice(0, VISIBLE_PAYMENTS);
  // Sin ninguna cuenta: se avisa que, si la crea, el saldo se mueve solo. Los ejemplos son los bancos de su
  // región (los mismos botones de arriba: Bancolombia y Nequi en Colombia, Santander y BBVA en España…)
  const [hintOff, setHintOff] = useState(true);
  useEffect(() => { try { setHintOff(localStorage.getItem(NO_ACCOUNTS_HINT_KEY) === '1'); } catch { setHintOff(false); } }, []);
  const banks = paymentOptions.filter(l => !GENERAL_PAYMENTS.has(l)).slice(0, 2);
  const showNoAccounts = accounts.length === 0 && !hintOff;
  const hideHint = () => { setHintOff(true); try { localStorage.setItem(NO_ACCOUNTS_HINT_KEY, '1'); } catch { /* sin almacenamiento */ } };

  return (
    <div ref={boxRef} data-tour="exp-account" className={`scroll-mt-2 ${step === 'payment' ? 'outline outline-1 outline-accent/60 outline-offset-4' : ''}`}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className={labelClass}>
          {type === 'gasto' ? t('Pagaste con') : t('Lo recibiste en')} <span className="opacity-70">{t('(opcional)')}</span>
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {visiblePayments.map(label => {
          const meta = findCatalogEntry(label);
          return (
            <button key={label} type="button" onClick={() => choosePayment(paymentMethod === label ? '' : label)} className={`${chipClass(paymentMethod === label)} normal-case`}>
              {meta ? <CategoryIcon icon={meta.icon} label={label} className="w-4 h-4 text-sm flex items-center justify-center" />
                    : <BankLogo label={label} className="w-4 h-4 text-sm flex items-center justify-center" />}
              {paymentLabel(label, activeAccounts) === label ? tr(label) : paymentLabel(label, activeAccounts)}
            </button>
          );
        })}
        <button type="button" onClick={() => setShowAllPayments(true)} className={`${chipClass(false)} normal-case`}>
          {t('Más…')}
        </button>
        {showAllPayments && (
          <BankPickerSheet title={type === 'gasto' ? t('¿Con qué pagaste?') : t('¿Dónde lo recibiste?')}
                           selected={paymentMethod ? [paymentMethod] : []} favorites={accountMethods}
                           onChange={(v) => choosePayment(v[0] || '')} onClose={() => setShowAllPayments(false)} />
        )}
      </div>
      {activeAccounts.length > 0 && (
        paymentMethod && !accountOfMethod ? (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-text-secondary normal-case">
            <span className="flex-1">{t('Aún no tienes una cuenta para {m}', { m: paymentMethod })}{mainAccount ? t('; iría a {a}', { a: mainAccount.name }) : ''}.</span>
            <button type="button" onClick={() => setCreatingAccount(true)} className="shrink-0 font-semibold text-accent">{t('Crear cuenta')}</button>
          </div>
        ) : (accountOfMethod || mainAccount) ? (
          <p className="mt-2 text-[11px] text-text-muted normal-case">
            {type === 'gasto' ? t('Se descuenta de') : t('Se suma a')} <b className="text-text-secondary">{(accountOfMethod || mainAccount)!.name}</b>
            {!paymentMethod ? ` ${t('(tu cuenta principal)')}` : ''}.
            {beforeBase && (
              <label className="mt-1.5 flex items-start gap-2 cursor-pointer text-text-secondary">
                <input type="checkbox" checked={countBefore} onChange={(e) => setCountBeforeChoice(e.target.checked)} className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--accent)]" />
                <span>{t('Es de antes de que creaste o ajustaste {a}: el saldo que escribiste ya lo incluye, así que no se vuelve a restar. Márcalo solo si ese saldo no lo incluía.', { a: targetAccount!.name })}</span>
              </label>
            )}
          </p>
        ) : null
      )}
      {showNoAccounts && (
        <div className="mt-2 p-2.5 flex items-start gap-2 text-[11px] text-text-secondary normal-case border border-accent/25 bg-accent/5 rounded-xl t-sq">
          <span className="text-sm leading-none">💡</span>
          <div className="flex-1 min-w-0">
            <p>
              {paymentMethod
                ? (type === 'gasto'
                    ? t('Crea tu cuenta de {m} con su saldo de hoy y cada gasto se descontará solo de ella.', { m: paymentMethod })
                    : t('Crea tu cuenta de {m} con su saldo de hoy y cada ingreso se sumará solo a ella.', { m: paymentMethod }))
                : banks.length
                  ? t('Crea tus cuentas ({a}…) con su saldo de hoy y cada gasto o ingreso moverá su saldo solo. Así tu Dinero disponible será la plata real que tienes.', { a: banks.join(', ') })
                  : t('Crea tus cuentas con su saldo de hoy y cada gasto o ingreso moverá su saldo solo. Así tu Dinero disponible será la plata real que tienes.')}
            </p>
            <div className="mt-1.5 flex items-center gap-3">
              <button type="button" onClick={() => setCreatingAccount(true)} className="font-semibold text-accent">
                {paymentMethod ? t('Crear cuenta de {m}', { m: paymentMethod }) : t('Crear cuenta')}
              </button>
              <button type="button" onClick={hideHint} className="text-text-muted">{t('No volver a mostrar')}</button>
            </div>
          </div>
        </div>
      )}
      {creatingAccount && (
        <AccountFormModal
          accounts={accounts}
          initial={paymentMethod ? { name: paymentMethod, kind: guessKind(paymentMethod), methods: [paymentMethod] } : undefined}
          onClose={() => setCreatingAccount(false)}
        />
      )}
    </div>
  );
}
