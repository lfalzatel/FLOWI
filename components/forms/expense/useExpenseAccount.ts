import { useEffect, useMemo, useRef, useState } from 'react';
import { useAccounts } from '@/hooks/useAccounts';
import { methodsOf } from '@/lib/accounts';
import type { AccountKind, Transaction } from '@/lib/firestore';
import { getFrequent, getPaymentMethodsForLang, normalizeText, type CatalogLang } from '@/lib/categories';
import { VISIBLE_PAYMENTS } from './styles';

// Forma de pago y cuenta del movimiento: qué cuenta se mueve, si es de antes de crear la cuenta y las opciones a mostrar
export function useExpenseAccount({ paymentMethod, setPaymentMethod, date, time, transactionToEdit, editing, initialVoicePayment, usageVersion, lang }: {
  paymentMethod: string;
  setPaymentMethod: (m: string) => void;
  date: string;
  time: string;
  transactionToEdit?: Transaction;
  editing: boolean;              // al editar no se pone sola la cuenta principal
  initialVoicePayment?: string;  // forma de pago que dijo por voz
  usageVersion: number;
  lang: CatalogLang;
}) {
  const paymentTouched = useRef(editing);
  // Cuentas: los medios de pago que tienen cuenta salen primero, y al elegir uno que no tiene
  // cuenta se ofrece crearla (para que el movimiento sume o reste en Cuentas y patrimonio)
  const { accounts } = useAccounts();
  const activeAccounts = accounts.filter(a => !a.archived && a.id);
  const accountMethods = activeAccounts.flatMap(methodsOf);
  const norm = (x: string) => normalizeText(x);
  const accountOfMethod = paymentMethod ? activeAccounts.find(a => methodsOf(a).some(m => norm(m) === norm(paymentMethod))) : undefined;
  const mainAccount = activeAccounts.find(a => a.isDefault);
  // Un gasto anterior a cuando se creó (o ajustó) la cuenta no mueve su saldo, salvo que la persona lo pida
  const targetAccount = accountOfMethod || mainAccount;
  const [countBeforeChoice, setCountBeforeChoice] = useState<boolean | null>(null);
  const txWhen = (() => { const [y, mo, d] = date.split('-').map(Number); const [h, mi] = (time || '12:00').split(':').map(Number); return new Date(y, mo - 1, d, h, mi); })();
  const beforeBase = !!targetAccount && txWhen.getTime() < new Date(targetAccount.baseAt).getTime();
  // Por defecto NO: el saldo que se escribió al crear (o ajustar) la cuenta ya incluye lo anterior.
  // Así, corregir la cuenta de un gasto de meses pasados no cambia el saldo de hoy.
  const countBefore = countBeforeChoice ?? (transactionToEdit?.countBefore ? transactionToEdit.countBefore === targetAccount?.id : false);
  useEffect(() => {
    if (paymentTouched.current || paymentMethod || initialVoicePayment) return;
    const m = mainAccount ? methodsOf(mainAccount)[0] : undefined;
    if (m) setPaymentMethod(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainAccount?.id]);
  const choosePayment = (label: string) => {
    paymentTouched.current = true;
    setPaymentMethod(label);
  };
  const guessKind = (m: string): AccountKind => {
    const k = norm(m);
    if (k === 'efectivo') return 'efectivo';
    if (/tarjeta credito|addi|sistecredito/.test(k)) return 'credito';
    if (/nequi|daviplata|rappipay|bizum|mb way|paypal|apple pay|google pay|venmo|zelle|cash app|moey/.test(k)) return 'billetera';
    return 'banco';
  };

  const paymentOptions = useMemo(() => {
    // Primero tus cuentas (la principal de primera, una opción por cuenta), luego las más usadas y el catálogo
    const byAccount = [...activeAccounts].sort((a, b) => Number(!!b.isDefault) - Number(!!a.isDefault)).map(a => methodsOf(a)[0]).filter(Boolean);
    const labels = Array.from(new Set([...byAccount, ...accountMethods, ...getFrequent('payment'), ...getPaymentMethodsForLang(lang).map(p => p.label)]));
    if (paymentMethod && !labels.slice(0, VISIBLE_PAYMENTS).includes(paymentMethod)) {
      return [paymentMethod, ...labels.filter(l => l !== paymentMethod)];
    }
    return labels;
  }, [paymentMethod, usageVersion, activeAccounts.map(a => `${a.isDefault ? '*' : ''}${methodsOf(a)[0]}`).join('|'), accountMethods.join('|'), lang]); // eslint-disable-line react-hooks/exhaustive-deps

  return { accounts, activeAccounts, accountMethods, accountOfMethod, mainAccount, targetAccount, beforeBase, countBefore, setCountBeforeChoice, choosePayment, guessKind, paymentOptions };
}
export type ExpenseAccount = ReturnType<typeof useExpenseAccount>;
