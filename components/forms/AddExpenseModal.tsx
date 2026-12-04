'use client';
import { useState, useEffect, useRef } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useCategories } from '@/hooks/useCategories';
import { useData } from '@/components/DataProvider';
import { getLocalDateString } from '@/lib/dateUtils';
import { Transaction, isFixedExpenseCategory } from '@/lib/firestore';
import { isBusinessCategory } from '@/lib/business';
import { suggestTxCategory } from '@/lib/txSuggest';
import { detectMerchantInText, recordUsage } from '@/lib/categories';
import { ManageCategoriesModal } from '@/components/forms/ManageCategoriesModal';
import { CategoryPickerSheet } from '@/components/forms/CategoryPickerSheet';
import { ConfirmDialog } from '@/components/layout/ConfirmDialog';
import { triggerPowerAnimation } from '@/components/dashboard/PowerAnimation';

import { ParsedVoiceResult } from '@/lib/voiceParser';
import { ReceiptItemsList } from '@/components/forms/ReceiptItemsList';
import { ReceiptItem, itemsSum, itemsCheck, groupByCategory, splitTotal, cleanItems } from '@/lib/receiptItems';
import { ItemsByCategory } from '@/components/forms/ReceiptItemsList';
import { suggestItemCategory } from '@/lib/txSuggest';
import { findRepeatedPayment, repeatedPaymentText } from '@/lib/repeatedPayment';
import { ReceiptText, Users } from 'lucide-react';
import { SharedExpenseEditor, SharedDraft, emptySharedDraft } from '@/components/forms/SharedExpenseEditor';
import { equalShares } from '@/lib/shared';
import { defaultCurrency, formatCurrency, hasCents, roundMoney } from '@/lib/format';
import { AmountKeypad } from '@/components/forms/AmountKeypad';
import { useFriends } from '@/components/FriendsProvider';
import { useSharedLinks } from '@/components/SharedLinksProvider';
import { cleanExpr, displayExpr, evalAmount, hasOperator } from '@/lib/amountExpr';
import { Lock, Send } from 'lucide-react';
import { SendToFriendSheet } from '@/components/shared/SendToFriendSheet';
import { useInAppNotifications } from '@/hooks/useInAppNotifications';
import { useT, tr } from '@/lib/i18n';
import { SaleCostsEditor, SaleCostDraft } from '@/components/forms/SaleCostsEditor';
import { ExpenseDraft, clearDraft, saveDraft } from '@/lib/drafts';
import { CurrencySign } from '@/hooks/useCurrencySymbol';
import { ModalBackdrop } from '@/components/effects/ModalBackdrop';
import { labelClass } from './expense/styles';
import { useCategorySuggestions } from './expense/useCategorySuggestions';
import { useExpenseAccount } from './expense/useExpenseAccount';
import { CategoryGrid } from './expense/CategoryGrid';
import { MerchantChips } from './expense/MerchantChips';
import { PaymentSection } from './expense/PaymentSection';
import { EditActions } from './expense/EditActions';
import { TypeAndShortcuts } from './expense/TypeAndShortcuts';
import { DateTimeRow } from './expense/DateTimeRow';
import { SaveFooter } from './expense/SaveFooter';
import { useSharedSplit } from './expense/useSharedSplit';
import { buildTxData, saveTransaction } from './expense/saveTransaction';

interface AddExpenseModalProps {
  onClose: () => void;
  onSuccess?: () => void;
  transactionToEdit?: Transaction;
  initialType?: 'gasto' | 'ingreso';
  initialVoiceParsed?: ParsedVoiceResult;
  // Gasto a medio llenar que se recupera después de una recarga (lib/drafts.ts)
  restoreDraft?: ExpenseDraft | null;
  initialBusiness?: boolean; // abrir ya marcado como del negocio (desde Mi negocio)
  bizId?: string;            // de cuál negocio (si la persona tiene varios; lib/businesses.ts)
  initialShared?: boolean;   // abrir ya con "Gasto compartido" (desde Cuentas compartidas)
  initialValues?: { amount?: number; description?: string; category?: string; date?: string }; // p. ej. desde un enlace compartido
}


function toTimeString(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function AddExpenseModal({ onClose, onSuccess, transactionToEdit: editTarget, initialType = 'gasto', initialVoiceParsed, initialBusiness = false, bizId, initialShared = false, initialValues, restoreDraft = null }: AddExpenseModalProps) {
  // Desde un informe puede llegar una parte de un recibo (expandByItems): se edita el gasto completo
  const { transactions: allTx } = useData();
  const transactionToEdit = editTarget?._partOf ? allTx.find(t => t.id === editTarget._partOf) || editTarget : editTarget;
  // Copia de un gasto que te compartió un amigo: lo principal lo maneja quien pagó (ver SharedLinksProvider)
  const { linkFor, links: sharedLinks } = useSharedLinks();
  // Solo mientras el enlace sigue activo (si quien pagó lo borró, el gasto ya es solo tuyo)
  const friendCopy = !!(editTarget && transactionToEdit?.sharedLinkId
    && sharedLinks.some(l => l.id === transactionToEdit.sharedLinkId && l.status === 'accepted'));
  const friendOwner = (transactionToEdit?.type === 'gasto' && transactionToEdit.shared?.people[0]?.name?.split(' ')[0]) || tr('tu amigo');
  const { user, profile } = useAuth();
  const { expenseCategories, incomeCategories } = useCategories();
  const { transactions } = useData();

  const [type, setType] = useState<'gasto' | 'ingreso'>(restoreDraft?.type || (initialVoiceParsed?.type === 'ingreso' ? 'ingreso' : initialType));
  const [amount, setAmount] = useState(restoreDraft?.amount || (initialVoiceParsed?.amount ? initialVoiceParsed.amount.toString() : initialValues?.amount ? String(initialValues.amount) : ''));
  const [description, setDescription] = useState(restoreDraft?.description || initialVoiceParsed?.description || initialValues?.description || '');
  const [category, setCategory] = useState(restoreDraft?.category || initialVoiceParsed?.category || initialValues?.category || '');
  // Mi negocio: costos de esta venta (producto, envío…); se guardan como gastos del negocio unidos a la venta
  const [saleCosts, setSaleCosts] = useState<SaleCostDraft[]>([]);
  // Gasto compartido (null = no se compartió)
  const [shared, setShared] = useState<SharedDraft | null>(initialShared ? emptySharedDraft() : null);
  const [merchant, setMerchant] = useState(restoreDraft?.merchant || '');
  const [sendOpen, setSendOpen] = useState(false); // "Enviar a un amigo": el gasto es de otra persona
  const { push: pushInApp } = useInAppNotifications();
  const [items, setItems] = useState<ReceiptItem[] | undefined>(undefined); // productos de la compra (undefined = sin lista)
  const [autoSum, setAutoSum] = useState(false); // el monto sigue a la suma de los productos
  // Mientras se agrega un producto, el pie muestra solo "Siguiente" (lo da ReceiptItemsList)
  const [draftNext, setDraftNext] = useState<(() => void) | null>(null);
  const [split, setSplit] = useState(false);     // un recibo es una sola compra: no se reparte en varios gastos
  const [paymentMethod, setPaymentMethod] = useState(restoreDraft?.paymentMethod || '');
  const [isFixed, setIsFixed] = useState(restoreDraft?.isFixed ?? (initialVoiceParsed?.isFixed || false));
  // Modo negocio: se marca solo con categorías de negocio (Venta, Inventario…) y se puede cambiar
  const [isBusiness, setIsBusiness] = useState(() => initialBusiness ||
    (initialVoiceParsed?.category ? isBusinessCategory(initialVoiceParsed.category, initialVoiceParsed.type === 'ingreso' ? 'ingreso' : initialType) : false));
  const [date, setDate] = useState(restoreDraft?.date || initialValues?.date || getLocalDateString());
  // Registro rápido en el celular: monto (teclado propio) → en qué fue (opcional) → categoría → con qué pagaste.
  // Cada paso lleva la pantalla a lo que toca. "Añadir" aparece al llegar a la forma de pago (ya con categoría),
  // para que no se guarden gastos sin categoría por tocarlo antes de tiempo.
  const [isTouch] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches);
  const prefilled = !!(editTarget || initialVoiceParsed?.amount || initialValues?.amount || restoreDraft?.amount);
  type Step = 'amount' | 'description' | 'category' | 'payment' | null;
  const [step, setStep] = useState<Step>(() => (isTouch && !prefilled ? 'amount' : null));
  const amountRef = useRef<HTMLDivElement>(null);
  const categoryRef = useRef<HTMLDivElement>(null);
  const paymentRef = useRef<HTMLDivElement>(null);
  const descRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const againRef = useRef(false);
  // Alto visible real: con el teclado del celular abierto, el formulario se acorta para que "Añadir" no quede debajo
  // Alto del teclado del celular (0 si está cerrado): el formulario se sube esa cantidad
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    // Solo cuenta cuando la parte visible es MÁS PEQUEÑA que la pantalla (teclado abierto); otras diferencias se ignoran
    const on = () => { const k = window.innerHeight - v.height - v.offsetTop; setKb(k > 80 ? Math.round(k) : 0); };
    v.addEventListener('resize', on);
    v.addEventListener('scroll', on);
    return () => { v.removeEventListener('resize', on); v.removeEventListener('scroll', on); };
  }, []);
  // Hora local "HH:MM"; por defecto la actual y editable para gastos pasados o futuros
  const [time, setTime] = useState(() => restoreDraft?.time || toTimeString(new Date()));

  // Borrador: si la app se recarga mientras se llena un gasto o ingreso (nuevo o editando uno que ya
  // existía), se puede recuperar al volver. Al cerrar el formulario (guardar o cancelar) se borra.
  // Al editar, solo se guarda si se cambió algo (editBase = como estaba al abrirlo).
  const editBase = useRef<string | null>(null);
  useEffect(() => {
    const now: ExpenseDraft = { type, amount, description, category, merchant, paymentMethod, isFixed, date, time };
    if (editTarget) {
      if (editBase.current === null || !transactionToEdit?.id) return; // todavía cargando los datos
      if (JSON.stringify(now) === editBase.current) { clearDraft('expense'); return; }
      saveDraft<ExpenseDraft>('expense', { ...now, editId: transactionToEdit.id });
      return;
    }
    if (!amount && !description.trim()) { clearDraft('expense'); return; }
    saveDraft<ExpenseDraft>('expense', now);
  }, [editTarget, type, amount, description, category, merchant, paymentMethod, isFixed, date, time]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearDraft('expense'), []);
  const [loading, setLoading] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  // Fuerza a recalcular las listas tras crear o gestionar categorías
  const [usageVersion, setUsageVersion] = useState(0);

  // ConfirmDialog states
  // Pago fijo que ya se registró este mes (agua, luz, arriendo…): se pregunta antes de guardarlo otra vez
  const [repeatWarn, setRepeatWarn] = useState<string | null>(null);
  const repeatOk = useRef(false);
  const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState(false);
  const [categoriesInitialView, setCategoriesInitialView] = useState<'list' | 'form'>('list');

  const { t, locale, lang } = useT();

  useEffect(() => {
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = '';
    };
  }, []);

  const { typedCategories, usageBucket, quickCategories, recentCategories, merchantSuggestions } = useCategorySuggestions({
    type, category, merchant, transactions, expenseCategories, incomeCategories, usageVersion, lang,
  });

  const acct = useExpenseAccount({
    paymentMethod, setPaymentMethod, date, time, transactionToEdit, editing: !!editTarget,
    initialVoicePayment: initialVoiceParsed?.paymentMethod, usageVersion, lang,
  });
  const { targetAccount, beforeBase, countBefore } = acct;

  // Productos: si el monto se suma solo, sigue a la suma
  const changeItems = (next: ReceiptItem[]) => {
    setItems(next);
    if (autoSum) { const t = itemsSum(next); setAmount(t ? String(t) : ''); }
  };
  const mixed = type === 'gasto' && !!items && groupByCategory(cleanItems(items), category || 'Otros').length > 1;
  const hideCategory = mixed && split;

  const selectCategory = (label: string, merchantLabel?: string) => {
    if (label !== category) {
      setMerchant(merchantLabel || '');
    } else if (merchantLabel) {
      setMerchant(merchantLabel);
    }
    setCategory(label);
    // Los productos que seguían la categoría del gasto se van con ella; los que se cambiaron a mano, no
    if (items?.length) setItems(items.map(it => (!it.category || it.category === category ? { ...it, category: label } : it)));
    if (type === 'gasto') setIsFixed(isFixedExpenseCategory(label));
    setIsBusiness(initialBusiness || isBusinessCategory(label, type));
  };

  const switchType = (next: 'gasto' | 'ingreso') => {
    if (transactionToEdit || next === type) return;
    setType(next);
    setCategory('');
    setMerchant('');
  };

  // Categoría sugerida por lo que se escribe en la descripción ("compré mercancía" → Inventario).
  // Si no se ha elegido categoría (o la eligió la sugerencia) se aplica sola; si la persona ya eligió
  // otra, se ofrece como botón para no cambiarle nada sin querer.
  const autoCategory = useRef('');
  const [suggestedCat, setSuggestedCat] = useState<string | null>(null);
  const suggestFromText = (value: string) => {
    if (transactionToEdit) return;
    const s = suggestTxCategory(value, type, transactions, typedCategories);
    if (!s || s === category) { setSuggestedCat(null); return; }
    if (!category || category === autoCategory.current) {
      autoCategory.current = s;
      selectCategory(s);
      setSuggestedCat(null);
    } else {
      setSuggestedCat(s);
    }
  };

  const handleDescriptionChange = (value: string) => {
    setDescription(value);
    if (type !== 'gasto' || merchant) { suggestFromText(value); return; }
    // "Mercado en jumbo" → Mercado · Jumbo
    const detected = detectMerchantInText(value);
    if (!detected) { suggestFromText(value); return; }
    if (!category || category === autoCategory.current) {
      const byText = suggestTxCategory(value, type, transactions, typedCategories);
      const suggested = (byText && detected.categories.includes(byText) ? byText : null)
        ?? detected.categories.find(c => expenseCategories.some(e => e.label === c));
      if (suggested) autoCategory.current = suggested;
      if (suggested) {
        selectCategory(suggested, detected.label);
      }
    } else if (detected.categories.includes(category)) {
      setMerchant(detected.label);
    }
  };

  useEffect(() => {
    if (transactionToEdit) {
      setType(transactionToEdit.type);
      setAmount(transactionToEdit.amount.toString());
      setDescription(transactionToEdit.description || '');
      setCategory(transactionToEdit.category);
      setMerchant(transactionToEdit.merchant || '');
      setItems(transactionToEdit.items);
      const sid = transactionToEdit.type === 'ingreso' ? transactionToEdit.saleId : undefined;
      setSaleCosts(sid ? allTx.filter(x => x.type === 'gasto' && x.saleId === sid && x.id)
        .map(x => ({ id: x.id, category: x.category, amount: String(x.amount) })) : []);
      const sh = transactionToEdit.type === 'gasto' ? transactionToEdit.shared : null;
      if (sh) {
        // Si pagaste tú, en Monto va el total; tu parte se calcula
        setAmount(String(sh.paidByMe ? sh.total : transactionToEdit.amount));
        const eq = equalShares(sh.total, sh.people.length);
        const equal = sh.paidByMe && sh.people.every((p, i) => p.amount === eq[i]);
        setShared({ paidByMe: sh.paidByMe, equal, people: sh.people.map(p => ({ name: p.name, amount: String(p.amount), settledAt: p.settledAt ?? null, payments: p.payments, absorbed: p.absorbed, friendUid: p.friendUid ?? null })) });
      } else {
        setShared(null);
      }
      setAutoSum(!!transactionToEdit.items?.length && itemsCheck(transactionToEdit.items, transactionToEdit.amount).ok);
      setPaymentMethod(transactionToEdit.paymentMethod || '');
      if (transactionToEdit.isFixed !== undefined) {
        setIsFixed(transactionToEdit.isFixed);
      } else {
        setIsFixed(isFixedExpenseCategory(transactionToEdit.category));
      }
      setIsBusiness(transactionToEdit.business ?? isBusinessCategory(transactionToEdit.category, transactionToEdit.type));

      let d0 = date, t0 = time;
      if (transactionToEdit.date) {
        const d = transactionToEdit.date instanceof Date ? transactionToEdit.date : transactionToEdit.date.toDate();
        d0 = getLocalDateString(d); t0 = toTimeString(d);
        setDate(d0);
        setTime(t0);
      }
      // Cómo estaba al abrirlo (para saber si se cambió algo y guardar borrador)
      const sh0 = transactionToEdit.type === 'gasto' ? transactionToEdit.shared : null;
      editBase.current = JSON.stringify({
        type: transactionToEdit.type,
        amount: sh0 ? String(sh0.paidByMe ? sh0.total : transactionToEdit.amount) : transactionToEdit.amount.toString(),
        description: transactionToEdit.description || '', category: transactionToEdit.category,
        merchant: transactionToEdit.merchant || '', paymentMethod: transactionToEdit.paymentMethod || '',
        isFixed: transactionToEdit.isFixed !== undefined ? transactionToEdit.isFixed : isFixedExpenseCategory(transactionToEdit.category),
        date: d0, time: t0,
      } as ExpenseDraft);
      // Cambios que se estaban haciendo antes de una recarga
      if (restoreDraft?.editId && restoreDraft.editId === transactionToEdit.id) {
        setType(restoreDraft.type); setAmount(restoreDraft.amount); setDescription(restoreDraft.description);
        setCategory(restoreDraft.category); setMerchant(restoreDraft.merchant); setPaymentMethod(restoreDraft.paymentMethod);
        setIsFixed(restoreDraft.isFixed); setDate(restoreDraft.date); setTime(restoreDraft.time);
      }
    }
  }, [transactionToEdit?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fmt = (n: number) => formatCurrency(n, profile?.currency);
  const currency = profile?.currency || defaultCurrency();
  const cents = hasCents(currency);
  const amountNum = roundMoney(evalAmount(amount) ?? 0, currency);
  const amountHasOp = hasOperator(amount);
  // El número se achica cuando la cuenta es larga, para que quepa completa
  const amountLen = displayExpr(amount).length;
  const amountSize = amountLen > 26 ? 'text-base' : amountLen > 20 ? 'text-lg' : amountLen > 14 ? 'text-xl' : amountLen > 10 ? 'text-2xl' : 'text-3xl';
  // Si aun así no cabe, se muestra el final (lo último que se escribió)
  useEffect(() => {
    const el = document.getElementById('tx-amount') as HTMLInputElement | null;
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = el.scrollWidth;
  }, [amount]);
  // Lleva a la vista la parte del formulario que toca (debajo queda el teclado o la lista)
  const reveal = (el: HTMLElement | null, block: ScrollLogicalPosition = 'start') => {
    // Dos veces: al tocar y cuando ya abrió el teclado del celular (que achica la pantalla)
    setTimeout(() => el?.scrollIntoView({ block }), 60);
    setTimeout(() => el?.scrollIntoView({ block }), 400);
  };
  const goStep = (next: Step) => {
    setStep(next);
    if (next === 'amount') reveal(amountRef.current, 'nearest');
    if (next === 'category') reveal(categoryRef.current);
    if (next === 'payment') { (document.activeElement as HTMLElement | null)?.blur?.(); reveal(paymentRef.current, 'end'); }
  };
  // Después del monto: "¿En qué fue?" arriba con el teclado abierto (el foco va dentro del mismo toque).
  // Debajo quedan las categorías: escribir es opcional, se puede tocar una categoría de una vez.
  const afterAmount = () => {
    setStep('description');
    descRef.current?.focus({ preventScroll: true });
    reveal(descRef.current?.parentElement || null, 'start');
  };
  // Elegir categoría dentro del registro rápido: se cierra el teclado y pasa a la forma de pago
  const afterCategory = () => { if (step && step !== 'payment') goStep('payment'); };
  const inFlow = step !== null;
  // Espacio al final solo del alto justo para que el paso que toca pueda subir hasta arriba. Antes era fijo
  // (60 % de la pantalla) y al bajar hasta "Pagaste con" se podía seguir bajando hasta que no se veía nada.
  const spacerRef = useRef<HTMLDivElement>(null);
  const [spacerH, setSpacerH] = useState(0);
  useEffect(() => {
    // En el monto no hace falta (se muestra con 'nearest'); solo en la descripción y la categoría
    if (!step || step === 'payment' || step === 'amount') { setSpacerH(0); return; }
    const calc = () => {
      const box = scrollRef.current, sp = spacerRef.current;
      const target = step === 'category' ? categoryRef.current : descRef.current?.parentElement;
      if (!box || !sp || !target) return;
      const top = box.getBoundingClientRect().top - box.scrollTop;
      const targetTop = target.getBoundingClientRect().top - top;
      const contentEnd = sp.getBoundingClientRect().top - top;
      setSpacerH(Math.max(0, Math.ceil(box.clientHeight - (contentEnd - targetTop))));
    };
    calc();
    const t = setTimeout(calc, 450); // cuando ya abrió el teclado del celular
    window.visualViewport?.addEventListener('resize', calc);
    return () => { clearTimeout(t); window.visualViewport?.removeEventListener('resize', calc); };
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pasado el monto, el pie siempre está: con categoría (elegida o sugerida al escribir) se guarda de una vez;
  // sin categoría, "Añadir" espera y se ofrece "Guardar sin categoría" (queda en Otros) para quien no quiere categorizar
  const showFooter = !inFlow || step !== 'amount';
  const needsCategory = !transactionToEdit && !hideCategory && !category.trim();
  const noCategoryOk = useRef(false);
  // Registro rápido (celular): mientras escribes en qué fue o eliges la categoría, el pie dice "Siguiente"
  // (descripción → categoría → cuenta); "Guardar" sale cuando llegas a la cuenta. Antes, si la descripción
  // sugería una categoría sola, salía "Guardar gasto" sin haber pasado por la categoría ni la cuenta.
  const flowNext = inFlow && !transactionToEdit && (step === 'description' || step === 'category')
    ? () => { descRef.current?.blur(); goStep(step === 'description' && !category && !hideCategory ? 'category' : 'payment'); }
    : null;
  // Tus amigos de FLOWI primero; luego las personas con las que ya compartiste
  const { friends } = useFriends();
  const { peopleNames, sharedInfo, sharedMine } = useSharedSplit({ type, shared, amountNum, cents, currency, transactions, friends });

  const resetForNext = () => {
    setAmount(''); setDescription(''); setCategory(''); setMerchant(''); setItems(undefined); setAutoSum(false);
    setShared(null); setSuggestedCat(null); setIsFixed(false); setIsBusiness(initialBusiness);
    autoCategory.current = '';
    noCategoryOk.current = false;
    setSaleCosts([]);
    if (date === getLocalDateString()) setTime(toTimeString(new Date()));
    setStep(isTouch ? 'amount' : null);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !(amountNum > 0)) return;
    if (needsCategory && !noCategoryOk.current) return;
    // "Guardar y otro" se recuerda si antes sale el aviso de pago repetido
    if (!transactionToEdit && !repeatOk.current) {
      const prev = findRepeatedPayment({ type, category: category.trim() || 'Otros', merchant, date: new Date(`${date}T12:00:00`), isFixed }, transactions);
      if (prev) { setRepeatWarn(repeatedPaymentText(prev)); return; }
    }
    repeatOk.current = false;
    const again = againRef.current;
    againRef.current = false;
    if (sharedInfo && sharedMine < 0) return;

    setLoading(true);
    try {
      const { data, finalCategory, finalMerchant, finalDate } = buildTxData({
        userId: user.uid, type, amount: sharedInfo ? sharedMine : amountNum, description, category, merchant, paymentMethod,
        date, time, isFixed, isBusiness, bizId, transactionToEdit, sharedInfo,
        countBeforeId: beforeBase && countBefore && targetAccount?.id ? targetAccount.id : undefined,
      });

      recordUsage(usageBucket, finalCategory);
      if (finalMerchant) recordUsage(`merchant-${finalCategory}`, finalMerchant);
      if (paymentMethod) recordUsage('payment', paymentMethod);

      const numericAmount = data.amount;

      // ⚡ Respuesta optimista inmediata a 0ms
      triggerPowerAnimation(numericAmount, transactionToEdit?.id ? 'edicion' : type);
      if (again) resetForNext(); else onClose();

      await saveTransaction({
        data, userId: user.uid, type, items, split, sharedInfo, description, finalMerchant, finalCategory, finalDate,
        numericAmount, transactionToEdit, transactions, isBusiness, saleCosts, bizId, paymentMethod,
      });

      onSuccess?.();
    } catch (error) {
      console.error('Error saving transaction:', error);
    } finally {
      setLoading(false);
    }
  };

  if (typeof document === 'undefined') return null;


  return (
    <>
      {createPortal(
        <div className={`fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 t-mono t-up`}
             style={kb ? { bottom: kb } : undefined}>
          <ModalBackdrop onClick={onClose} />
          <div
            // dvh = alto visible real en el celular (sin la barra del navegador). Ocupa casi toda la pantalla,
            // pero nunca sube hasta la cámara o la isla del celular (safe-area-inset-top + un respiro)
            className={`w-full max-w-md relative z-10 animate-fade-in-up max-h-[min(calc(100dvh_-_max(0.75rem,env(safe-area-inset-top))_-_0.5rem),100%)] sm:max-h-[90vh] flex flex-col overflow-hidden glass-dropdown rounded-t-3xl sm:rounded-3xl t-sq t-dialog`}
            onClick={(e) => e.stopPropagation()}
          >
        <div className={`shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 pt-4 pb-2 t-bline`}>
          <h2 className={`font-bold text-xl t-wide t-hi t-syne`}>
            {transactionToEdit ? t('Editar Transacción') : t('Nueva Transacción')}
          </h2>
          <button type="button" onClick={onClose} aria-label={tr('Cerrar')} className={`p-1 -mr-1 transition-colors text-text-secondary hover:text-text-primary t-acc`}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="flex-1 min-h-0 flex flex-col"
              // Si se escribe en otro campo (productos, nombre, nota…) se abre el teclado del celular:
              // la calculadora del monto se cierra para que no queden las dos abiertas a la vez
              onFocusCapture={(e) => {
                const el = e.target as HTMLElement;
                if (step === 'amount' && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !(el as HTMLInputElement).readOnly
                    && !['checkbox', 'radio', 'date', 'time', 'button'].includes((el as HTMLInputElement).type)))) setStep(null);
              }}>
          {/* Campos con scroll; el botón de guardar queda fijo abajo */}
          {/* En el registro guiado sobra espacio abajo, para que el paso que toca pueda quedar arriba de todo */}
          <div ref={scrollRef} className={`flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 pt-2 space-y-3 pb-5`}>
          <TypeAndShortcuts type={type} editing={!!transactionToEdit} shortcuts={!transactionToEdit && !initialVoiceParsed}
                            onSwitch={switchType} onClose={onClose} />

          {/* Gasto que te compartió un amigo: el valor, la fecha, la descripción y la categoría los maneja quien pagó
              (si se cambian aquí, FLOWI los vuelve a poner como los tiene él). Los abonos sí se registran aquí. */}
          {friendCopy && (
            <div className={`mb-3 flex items-start gap-2 p-3 text-xs border border-accent/30 bg-accent/10 text-text-secondary rounded-xl t-sq t-mono`}>
              <Lock className="w-4 h-4 text-accent shrink-0 mt-0.5" />
              <span>{t('Este gasto lo maneja {a}: el valor, la fecha, la descripción y la categoría solo los cambia {a}. Tú puedes registrar tus abonos.', { a: friendOwner })}</span>
            </div>
          )}
          <fieldset disabled={friendCopy} className={`contents ${friendCopy ? '[&_input]:opacity-60 [&_button]:opacity-60' : ''}`}>
          <DateTimeRow date={date} time={time} setDate={setDate} setTime={setTime} editing={!!transactionToEdit} />

          {/* Amount */}
          <div ref={amountRef}>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <label htmlFor="tx-amount" className={labelClass}>{shared ? (shared.paidByMe ? t('Total que pagaste') : t('Tu parte')) : t('Monto')}</label>
              {amountHasOp && (
                <span className="text-base font-bold text-accent normal-case tabular-nums">= {evalAmount(amount) !== null ? fmt(evalAmount(amount)!) : '…'}</span>
              )}
            </div>
            <div className="relative">
              <span className={`absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold t-sub`}><CurrencySign /></span>
              <input
                id="tx-amount"
                type="text"
                // En el celular se usa el teclado de FLOWI (con + − × ÷); en el computador se escribe normal
                inputMode={isTouch ? 'none' : 'decimal'}
                readOnly={isTouch}
                autoComplete="off"
                placeholder="0"
                value={isTouch ? displayExpr(amount) : amount}
                onFocus={() => { if (isTouch) setStep('amount'); }}
                onClick={() => { if (isTouch) goStep('amount'); }}
                onChange={(e) => {
                  if (isTouch) return;
                  setAmount(cleanExpr(e.target.value));
                  if (items?.length) setAutoSum(false); // escrito a mano: ya no se suma solo
                }}
                onBlur={() => { if (!isTouch && amountHasOp && evalAmount(amount) !== null) setAmount(String(evalAmount(amount))); }}
                className={`w-full bg-glass border py-2.5 pl-10 pr-4 font-bold ${amountSize} text-text-primary placeholder-text-muted focus:outline-none ${step === 'amount' ? 'border-accent' : ''} focus:border-accent rounded-xl t-sq t-line-30 t-mono`}
              />
            </div>

          </div>

          {/* Descripción: va debajo del monto para sugerir la categoría mientras se escribe */}
          <div>
            <label htmlFor="tx-description" className={`${labelClass} mb-1.5 block`}>{t('¿En qué fue? (opcional)')}</label>
            <input
              id="tx-description"
              ref={descRef}
              autoComplete="off"
              enterKeyHint="done"
              onFocus={() => { if (step === 'amount' || step === 'category') setStep('description'); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (inFlow) { descRef.current?.blur(); goStep(category ? 'payment' : 'category'); } } }}
              type="text"
              placeholder={type === 'gasto' ? t('Ej. Mercado en Jumbo, compré mercancía…') : t('Ej. Quincena, venta de 2 blusas…')}
              value={description}
              onChange={(e) => handleDescriptionChange(e.target.value)}
              className={`w-full bg-glass border py-3 px-4 text-text-primary placeholder-text-muted focus:outline-none focus:border-accent rounded-xl t-sq t-line-30 t-mono`}
            />
            {suggestedCat && (
              <button type="button" onClick={() => { autoCategory.current = suggestedCat; selectCategory(suggestedCat); setSuggestedCat(null); }}
                      className={`mt-2 text-[11px] font-semibold px-2.5 py-1 border border-accent/40 bg-accent/10 text-accent transition-all active:scale-95 rounded-full t-sq t-mono`}>
                💡 {t('¿Es «{cat}»? Toca para usarla', { cat: tr(suggestedCat) })}
              </button>
            )}
            {type === 'gasto' && (items ? (
              <div className="mt-2 space-y-2" data-tour="exp-items">
                <ReceiptItemsList items={items} total={amountNum} defaultOpen={!items.length}
                                  autoSum={autoSum}
                                  categories={typedCategories} recent={recentCategories} fallbackCategory={category || 'Otros'}
                                  suggest={(n) => suggestItemCategory(n, transactions, typedCategories)}
                                  onChange={changeItems}
                                  onDraftActive={(fn) => setDraftNext(() => fn)}
                                  onUseSum={(s) => { setAmount(String(s)); setAutoSum(true); }}
                                  onAutoSum={(on) => { setAutoSum(on); if (on) { const t = itemsSum(items); setAmount(t ? String(t) : ''); } }}
                                  onAddToTotal={(v) => setAmount(String(amountNum + v))} />
                {mixed && (
                  <ItemsByCategory items={cleanItems(items)} total={amountNum} fallbackCategory={category || 'Otros'}
                                   categories={typedCategories} split={split} onSplit={setSplit}
                                   amounts={splitTotal(groupByCategory(cleanItems(items), category || 'Otros'), amountNum)} />
                )}
              </div>
            ) : (
              <button type="button" data-tour="exp-items" onClick={() => {
                // En el mismo toque: se abre el cuadro y el cursor queda en el nombre del producto (abre el teclado)
                flushSync(() => { setItems([]); setAutoSum(!amountNum); });
                (document.getElementById('receipt-draft-name') as HTMLInputElement | null)?.focus();
              }}
                      className={`mt-2 flex items-center gap-1.5 text-xs font-semibold text-accent t-mono`}>
                <ReceiptText className="w-4 h-4" /> {t('Agregar productos (opcional)')}
              </button>
            ))}
            {type === 'gasto' && (shared ? (
              <div className="mt-2">
                <SharedExpenseEditor draft={shared} total={amountNum} knownNames={peopleNames}
                                     friends={friends} linkStatus={(fu) => (transactionToEdit?.id ? linkFor(transactionToEdit.id, fu)?.status : undefined)}
                                     fmt={fmt} cents={cents} onChange={setShared} onRemove={() => setShared(null)} />
              </div>
            ) : (
              <>
              <button type="button" onClick={() => setShared(emptySharedDraft())} data-tour="exp-shared"
                      className={`mt-2 flex items-center gap-1.5 text-xs font-semibold text-accent t-mono`}>
                <Users className="w-4 h-4" /> {t('Compartir este gasto (opcional)')}
              </button>
              {/* El gasto es 100 % de otra persona (p. ej. le escaneaste el recibo): se le envía sin guardarlo aquí */}
              {!transactionToEdit && user && !user.isAnonymous && (
                <button type="button" onClick={() => setSendOpen(true)} disabled={!(amountNum > 0)} data-tour="exp-send"
                        title={amountNum > 0 ? undefined : t('Primero escribe el monto')}
                        className={`mt-2 flex items-center gap-1.5 text-xs font-semibold text-accent disabled:opacity-40 t-mono`}>
                  <Send className="w-4 h-4" /> {t('¿Es de otra persona? Enviar a un amigo')}
                </button>
              )}
              </>
            ))}
            {type === 'ingreso' && isBusiness && (
              <div className="mt-2">
                <SaleCostsEditor costs={saleCosts} saleAmount={amountNum} fmt={fmt} onChange={setSaleCosts} />
              </div>
            )}
          </div>

          {/* Category: con productos de varias categorías la reemplaza el resumen "De esta compra" */}
          {!hideCategory && (
            <CategoryGrid boxRef={categoryRef} step={step} type={type} category={category} categories={quickCategories}
                          isBusiness={isBusiness} onToggleBusiness={() => setIsBusiness(!isBusiness)}
                          isFixed={isFixed} onToggleFixed={() => setIsFixed(!isFixed)}
                          onPick={(label) => { selectCategory(label); afterCategory(); }} onMore={() => setIsPickerOpen(true)} />
          )}
          </fieldset>

          {/* ¿Dónde? */}
          {type === 'gasto' && category && !hideCategory && (
            <MerchantChips key={category} suggestions={merchantSuggestions} merchant={merchant} onChange={setMerchant} />
          )}

          {/* Pagaste con / Lo recibiste en */}
          <PaymentSection boxRef={paymentRef} step={step} type={type} paymentMethod={paymentMethod} acct={acct} />

          {transactionToEdit && (
            <EditActions tx={transactionToEdit} type={type} busy={loading} amountNum={amountNum} amount={amount}
                         category={category} description={description} onClose={onClose} onSuccess={onSuccess} />
          )}
          {/* Espacio para que el paso que toca pueda subir hasta arriba (dentro del scroll: no estira el formulario) */}
          {inFlow && step !== 'payment' && <div ref={spacerRef} aria-hidden="true" className="!mt-0" style={{ height: spacerH }} />}
          </div>

          {sendOpen && (() => {
            const [yy, mm, dd] = date.split('-').map(Number);
            const [hh, mi] = (time || '12:00').split(':').map(Number);
            return (
              <SendToFriendSheet money={fmt} onClose={() => setSendOpen(false)}
                data={{ amount: amountNum, category: category.trim() || 'Otros', description: description.trim(), merchant: merchant.trim(),
                        date: new Date(yy, mm - 1, dd, hh, mi).toISOString(), items: items ? cleanItems(items) : undefined }}
                onSent={(msg) => { setSendOpen(false); pushInApp({ title: t('Gasto enviado'), body: msg }); onClose(); }} />
            );
          })()}
          {/* Submit siempre visible, con fondo sólido para que no se transparente la barra inferior de la app */}
          {showFooter && (
            <SaveFooter type={type} editing={!!transactionToEdit} loading={loading} amountOk={amountNum > 0} needsCategory={needsCategory}
                        sharedOver={!!sharedInfo && sharedMine < 0} flowNext={flowNext} draftNext={draftNext}
                        onNoCategory={() => { noCategoryOk.current = true; }} onAgain={() => { againRef.current = true; }} />
          )}
          {step === 'amount' && (
            <div data-tour="exp-keypad"><AmountKeypad value={amount} decimals={cents} nextLabel={t('Siguiente')}
                          onChange={(v) => { setAmount(v); if (items?.length) setAutoSum(false); }}
                          onNext={afterAmount} /></div>
          )}
            </form>
          </div>
        </div>,
        document.body
      )}

      {isPickerOpen && (
        <CategoryPickerSheet
          type={type}
          categories={typedCategories}
          selected={category}
          recent={recentCategories}
          onSelect={(label, merchantLabel) => {
            selectCategory(label, merchantLabel);
            setIsPickerOpen(false);
            afterCategory();
          }}
          onClose={() => setIsPickerOpen(false)}
          onCreate={() => {
            setIsPickerOpen(false);
            setCategoriesInitialView('form');
            setIsManageCategoriesOpen(true);
          }}
          onManage={() => {
            setIsPickerOpen(false);
            setCategoriesInitialView('list');
            setIsManageCategoriesOpen(true);
          }}
        />
      )}

      {/* Pago fijo que ya se registró este mes */}
      <ConfirmDialog
        isOpen={!!repeatWarn}
        onCancel={() => { againRef.current = false; setRepeatWarn(null); }}
        onConfirm={() => { repeatOk.current = true; setRepeatWarn(null); handleSubmit({ preventDefault() {} } as React.FormEvent); }}
        title={tr('¿Ya lo pagaste?')}
        message={`${repeatWarn || ''} ¿Es otro pago distinto y quieres registrarlo de nuevo?`}
        confirmText="Sí, es otro pago"
        cancelText="No, ya estaba"
      />

      {isManageCategoriesOpen && (
        <ManageCategoriesModal
          onClose={() => {
            setIsManageCategoriesOpen(false);
            setUsageVersion(v => v + 1);
          }}
          onCreated={(newLabel) => selectCategory(newLabel)}
          initialView={categoriesInitialView}
        />
      )}
    </>
  );
}
