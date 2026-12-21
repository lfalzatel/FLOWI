'use client';
import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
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
import { ReceiptItem, itemsSum, groupByCategory, cleanItems } from '@/lib/receiptItems';
import { findRepeatedPayment, repeatedPaymentText } from '@/lib/repeatedPayment';
import { SharedDraft, emptySharedDraft } from '@/components/forms/SharedExpenseEditor';
import { defaultCurrency, formatCurrency, hasCents, roundMoney } from '@/lib/format';
import { AmountKeypad } from '@/components/forms/AmountKeypad';
import { useFriends } from '@/components/FriendsProvider';
import { useSharedLinks } from '@/components/SharedLinksProvider';
import { evalAmount } from '@/lib/amountExpr';
import { Lock } from 'lucide-react';
import { SendToFriendSheet } from '@/components/shared/SendToFriendSheet';
import { useInAppNotifications } from '@/hooks/useInAppNotifications';
import { useT, tr } from '@/lib/i18n';
import { SaleCostsEditor, SaleCostDraft } from '@/components/forms/SaleCostsEditor';
import { ExpenseDraft, clearDraft, saveDraft } from '@/lib/drafts';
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
import { AmountField } from './expense/AmountField';
import { ItemsSection } from './expense/ItemsSection';
import { ShareSection } from './expense/ShareSection';
import { HouseholdSection } from './expense/HouseholdSection';
import { useHousehold } from '@/components/HouseholdProvider';
import { householdShares } from '@/lib/households';
import { remainingOf, type SharedInfo } from '@/lib/shared';
import { editValues, toTimeString } from './expense/editValues';
import { ForeignAmountBox, type ForeignDraft } from './expense/ForeignAmountBox';
import { ReceiptPhotoField, type PhotoDraft } from './expense/ReceiptPhotoField';
import { deletePhotoIfUnused, newPhotoId, saveReceiptPhoto } from '@/lib/receiptPhoto';
import { effectiveRate, parseRate } from '@/lib/fx';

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
  initialHousehold?: boolean; // abrir ya marcado "Del hogar" (desde la página Hogar)
  initialValues?: { amount?: number; description?: string; category?: string; date?: string }; // p. ej. desde un enlace compartido
}


export function AddExpenseModal({ onClose, onSuccess, transactionToEdit: editTarget, initialType = 'gasto', initialVoiceParsed, initialBusiness = false, bizId, initialShared = false, initialHousehold = false, initialValues, restoreDraft = null }: AddExpenseModalProps) {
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
  // Gasto del hogar: se reparte solo entre los miembros (en lugar del compartido a mano)
  const [inHousehold, setInHousehold] = useState(initialHousehold);
  const [merchant, setMerchant] = useState(restoreDraft?.merchant || '');
  const [sendOpen, setSendOpen] = useState(false); // "Enviar a un amigo": el gasto es de otra persona
  const { push: pushInApp } = useInAppNotifications();
  const [items, setItems] = useState<ReceiptItem[] | undefined>(undefined); // productos de la compra (undefined = sin lista)
  const [autoSum, setAutoSum] = useState(false); // el monto sigue a la suma de los productos
  // Mientras se agrega un producto, el pie muestra solo "Siguiente" (lo da ReceiptItemsList)
  const [draftNext, setDraftNext] = useState<(() => void) | null>(null);
  const [split, setSplit] = useState(false);     // un recibo es una sola compra: no se reparte en varios gastos
  const [paymentMethod, setPaymentMethod] = useState(restoreDraft?.paymentMethod || '');
  // Pagado en otra moneda (100 USD): el monto se llena solo con la tasa
  const [foreign, setForeign] = useState<ForeignDraft | null>(null);
  // Foto de la factura guardada con el gasto
  const [photo, setPhoto] = useState<PhotoDraft | null>(null);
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
    if (!transactionToEdit) return;
    const v = editValues(transactionToEdit, allTx, date, time);
    setType(v.type); setAmount(v.amount); setDescription(v.description); setCategory(v.category); setMerchant(v.merchant);
    setItems(v.items); setSaleCosts(v.saleCosts); setShared(v.shared); setAutoSum(v.autoSum); setPaymentMethod(v.paymentMethod);
    setIsFixed(v.isFixed); setIsBusiness(v.isBusiness); setDate(v.date); setTime(v.time); setForeign(v.foreign); setPhoto(v.photo);
    setInHousehold(!!transactionToEdit.householdId);
    // Cómo estaba al abrirlo (para saber si se cambió algo y guardar borrador)
    editBase.current = JSON.stringify(v.base);
    // Cambios que se estaban haciendo antes de una recarga
    if (restoreDraft?.editId && restoreDraft.editId === transactionToEdit.id) {
      setType(restoreDraft.type); setAmount(restoreDraft.amount); setDescription(restoreDraft.description);
      setCategory(restoreDraft.category); setMerchant(restoreDraft.merchant); setPaymentMethod(restoreDraft.paymentMethod);
      setIsFixed(restoreDraft.isFixed); setDate(restoreDraft.date); setTime(restoreDraft.time);
    }
  }, [transactionToEdit?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fmt = (n: number) => formatCurrency(n, profile?.currency);
  const currency = profile?.currency || defaultCurrency();
  const cents = hasCents(currency);
  const amountNum = roundMoney(evalAmount(amount) ?? 0, currency);
  // Valor en otra moneda que se guarda; la tasa es la efectiva (lo que quedó en el monto ÷ lo pagado)
  const foreignAmount = foreign ? parseRate(foreign.amount) : null;
  const foreignOriginal = foreign && foreignAmount && amountNum > 0
    ? { amount: foreignAmount, currency: foreign.currency, rate: effectiveRate(amountNum, foreignAmount) } : null;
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
  const manualSplit = useSharedSplit({ type, shared, amountNum, cents, currency, transactions, friends });
  const { peopleNames } = manualSplit;
  // Hogar: lo de cada miembro según el reparto del hogar (conserva los abonos que ya tenía al editar)
  const { household } = useHousehold();
  const canHousehold = !!household && household.members.length > 1 && type === 'gasto' && !friendCopy && !!user && !user.isAnonymous;
  const hhOn = canHousehold && inHousehold;
  const hhInfo = useMemo((): SharedInfo | null => {
    if (!hhOn || !household || !user || !(amountNum > 0)) return null;
    const prev = transactionToEdit?.shared?.paidByMe ? transactionToEdit.shared.people : [];
    const people = householdShares(household, user.uid, amountNum, cents).map(s => {
      const old = prev.find(p => p.friendUid === s.uid);
      const p = { ...(old || {}), name: household.names[s.uid] || tr('Miembro'), amount: s.amount, friendUid: s.uid };
      return { ...p, settledAt: old?.settledAt && remainingOf(p) <= 0 ? old.settledAt : null };
    });
    return { total: amountNum, paidByMe: true, people };
  }, [hhOn, household, user, amountNum, cents, transactionToEdit]);
  const sharedInfo = hhOn ? hhInfo : manualSplit.sharedInfo;
  const sharedMine = hhOn
    ? (hhInfo ? roundMoney(amountNum - hhInfo.people.reduce((acc, p) => acc + p.amount - (p.absorbed || 0), 0), currency) : amountNum)
    : manualSplit.sharedMine;

  const resetForNext = () => {
    setAmount(''); setDescription(''); setCategory(''); setMerchant(''); setItems(undefined); setAutoSum(false);
    setShared(null); setInHousehold(false); setSuggestedCat(null); setIsFixed(false); setIsBusiness(initialBusiness); setForeign(null); setPhoto(null);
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
      // Foto: se reusa el id de la guardada (al cambiarla se reemplaza) o se crea uno nuevo
      const photoId = photo && (photo.id || photo.changed) ? (photo.id || newPhotoId()) : null;
      const photoImage = photo?.changed ? photo.image : null;
      const prevPhotoId = transactionToEdit?.photoId || null;
      const { data, finalCategory, finalMerchant, finalDate } = buildTxData({
        userId: user.uid, type, amount: sharedInfo ? sharedMine : amountNum, description, category, merchant, paymentMethod,
        date, time, isFixed, isBusiness, bizId, transactionToEdit, sharedInfo,
        countBeforeId: beforeBase && countBefore && targetAccount?.id ? targetAccount.id : undefined,
        original: foreignOriginal, photoId, householdId: hhOn && household ? household.id : null,
      });

      recordUsage(usageBucket, finalCategory);
      if (finalMerchant) recordUsage(`merchant-${finalCategory}`, finalMerchant);
      if (paymentMethod) recordUsage('payment', paymentMethod);

      const numericAmount = data.amount;

      // ⚡ Respuesta optimista inmediata a 0ms
      triggerPowerAnimation(numericAmount, transactionToEdit?.id ? 'edicion' : type);
      if (again) resetForNext(); else onClose();

      if (photoId && photoImage) {
        // Si la foto no se pudo guardar, el gasto se guarda igual (sin foto nueva)
        try { await saveReceiptPhoto(user.uid, photoId, photoImage); }
        catch (err) {
          console.error('No se pudo guardar la foto:', err);
          const d = data as Record<string, unknown>;
          if (photoId === prevPhotoId) { /* queda la foto anterior */ } else if (prevPhotoId) d.photoId = prevPhotoId; else delete d.photoId;
        }
      }
      await saveTransaction({
        data, userId: user.uid, type, items, split, sharedInfo, description, finalMerchant, finalCategory, finalDate,
        numericAmount, transactionToEdit, transactions, isBusiness, saleCosts, bizId, paymentMethod,
      });
      // Se quitó la foto: se borra si ningún otro gasto (parte de la misma compra) la usa
      if (prevPhotoId && prevPhotoId !== photoId) await deletePhotoIfUnused(prevPhotoId, transactionToEdit!.id!, transactions);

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

          <AmountField boxRef={amountRef} label={shared ? (shared.paidByMe ? t('Total que pagaste') : t('Tu parte')) : t('Monto')}
                       amount={amount} setAmount={setAmount} isTouch={isTouch} active={step === 'amount'} fmt={fmt}
                       onTyped={(v) => { setAmount(v); if (items?.length) setAutoSum(false); }}
                       onActivate={() => setStep('amount')} onTap={() => goStep('amount')} />

          <ForeignAmountBox foreign={foreign} setForeign={setForeign} homeCurrency={currency} cents={cents} type={type}
                            onConverted={(v) => { setAmount(String(v)); if (items?.length) setAutoSum(false); }} />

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
            {type === 'gasto' && (
              <ItemsSection items={items} setItems={setItems} autoSum={autoSum} setAutoSum={setAutoSum} amountNum={amountNum} setAmount={setAmount}
                            changeItems={changeItems} setDraftNext={setDraftNext} mixed={mixed} split={split} setSplit={setSplit}
                            category={category} typedCategories={typedCategories} recentCategories={recentCategories} transactions={transactions} />
            )}
            {canHousehold && household && (
              <HouseholdSection household={household} on={inHousehold} info={hhInfo} mine={sharedMine} fmt={fmt}
                                setOn={(v) => { setInHousehold(v); if (v) setShared(null); }} />
            )}
            {type === 'gasto' && !hhOn && (
              <ShareSection shared={shared} setShared={setShared} amountNum={amountNum} peopleNames={peopleNames} friends={friends}
                            linkFor={linkFor} editId={transactionToEdit?.id} fmt={fmt} cents={cents}
                            canSend={!transactionToEdit && !!user && !user.isAnonymous} onSend={() => setSendOpen(true)} />
            )}
            <ReceiptPhotoField photo={photo} setPhoto={setPhoto} />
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
