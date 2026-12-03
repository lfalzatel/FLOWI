'use client';
import { ModalBackdrop } from '@/components/effects/ModalBackdrop';
import { MAX_LISTEN_MS, SILENCE_MS, transcriptFromEvent } from '@/lib/speechInput';
import { currentLocale, tr } from '@/lib/i18n';
import { PhotoSourceSheet, openPhotoPicker } from '@/components/forms/PhotoSourceSheet';

import { ReceiptItemsList, ItemsByCategory } from '@/components/forms/ReceiptItemsList';
import { groupByCategory, splitTotal } from '@/lib/receiptItems';
import { suggestItemCategory } from '@/lib/txSuggest';
import { findRepeatedPayment, repeatedPaymentText } from '@/lib/repeatedPayment';
import { isFixedExpenseCategory } from '@/lib/firestore';
import { useAccounts } from '@/hooks/useAccounts';
import { useData } from '@/components/DataProvider';
import { normalizeText } from '@/lib/categories';
import { ReadingTips, ReadingBackdrop } from '@/components/forms/ReadingTips';
import { updateUserProfile } from '@/lib/firestore';
import { auth, db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { dayKeyNow, isPremium, receiptsDailyLimit, receiptsUsed, showLimit, usePlan } from '@/lib/plans';
import { applyVoiceCorrection } from '@/lib/voiceCorrection';
import { personKey, sharedBalances } from '@/lib/shared';
import { SharedPaymentModal } from '@/components/shared/SharedPaymentModal';
import type { Transaction } from '@/lib/firestore';
import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useTheme } from '@/components/ThemeProvider';
import { Mic, MicOff, X, Sparkles, Check, RefreshCw, Keyboard, AlertCircle, Trash2, Layers, Compass, StickyNote, Bell, ArrowRight, Search, ChevronDown, Camera } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import { useAuth } from '@/hooks/useAuth';
import { useCategories } from '@/hooks/useCategories';
import { detectUserLocaleAndCurrency } from '@/lib/geoUtils';
import { parseMultiVoiceTransaction, ParsedVoiceResult, ParsedVoiceItem, ParsedVoiceCommand, speakText, cleanReminderTitle, appSpeechLang, appSpeechLocale } from '@/lib/voiceParser';
import { englishDescription, englishToParserText, setVoiceEnglish } from '@/lib/voiceEnglish';
import { portugueseDescription, portugueseToParserText, setVoicePortuguese } from '@/lib/voicePortuguese';
import { addExpense, addDebt, addNote, addReminder, markReminderPaid } from '@/lib/firestore';
import { useCommitments } from '@/hooks/useCommitments';
import { Commitment, commitmentWhen, linkFields, rankCommitmentsFor } from '@/lib/commitments';
import { dateKey } from '@/lib/reminderDue';
import { correctWithAi, getAiKey, improveWithAi, needsAiHelp, readReceiptWithAi } from '@/lib/aiAssist';
import { formatCurrency } from '@/lib/format';
import { SendToFriendSheet } from '@/components/shared/SendToFriendSheet';
import { useInAppNotifications } from '@/hooks/useInAppNotifications';
import { cleanItems as cleanReceiptItems } from '@/lib/receiptItems';
import { CategoryIcon } from '@/components/CategoryIcon';
import { triggerPowerAnimation, triggerConfettiWithSynth } from '@/components/dashboard/PowerAnimation';
import { AiConnectGuide } from '@/components/settings/AiConnectGuide';
import { VoiceDraft, clearDraft, clearReceiptPhotos, saveDraft, saveReceiptPhotos } from '@/lib/drafts';
import { CurrencySign } from '@/hooks/useCurrencySymbol';
import { methodsOf } from '@/lib/accounts';
import { useInvestments } from '@/hooks/useInvestments';
import { updateInvestment, type Investment, type InvestmentKind } from '@/lib/firestore';
import { KIND_INFO, depositPatch, investmentValue, kindOf } from '@/lib/investments';
import { INVEST_KIND_ORDER, detectInvestDeposit, detectInvestKind, pickOption, spokenAmount } from '@/lib/voiceInvest';
import { AccountPicker } from '@/components/accounts/AccountPicker';
import { formatMoneyInput, parseMoneyInput } from '@/components/accounts/AccountModals';
import { CalcAmountInput } from '@/components/forms/CalcAmountInput';

interface VoiceAssistantModalProps {
  onClose: () => void;
  onSelectParsed: (result: ParsedVoiceResult) => void;
  onOpenManual: () => void;
  onSuccessBulk?: () => void;
  // Recuperar lo que la IA ya había leído antes de una recarga (lib/drafts.ts)
  restore?: VoiceDraft | null;
  // La foto viene de un borrador: se vuelve a leer sin contar como un recibo más del día
  resumeRead?: boolean;
  // Desde el menú del botón flotante: abrir directo con la foto de un recibo (sin saludo ni micrófono)
  receipt?: File | File[] | 'no-key' | null;
  // Página desde donde se abrió: cambia el saludo, el ejemplo y lo que se asume si no se dice
  context?: 'gasto' | 'ingreso' | 'deuda' | null;
}

export function VoiceAssistantModal({ onClose, onSelectParsed, onOpenManual, onSuccessBulk, receipt = null, context = null, restore = null, resumeRead = false }: VoiceAssistantModalProps) {
  const router = useRouter();
  const { theme } = useTheme();
  const { user, profile } = useAuth();
  // Opciones de "¿Con qué pagaste?": las cuentas de la persona; si no tiene, las más comunes
  const { accounts } = useAccounts();
  const activeAccounts = accounts.filter(a => !a.archived);
  const payOptions = activeAccounts.length
    ? Array.from(new Set(activeAccounts.map(a => methodsOf(a)[0] || a.name))).slice(0, 8)
    : ['Efectivo', 'Nequi', 'Bancolombia', 'Daviplata', 'Tarjeta de crédito'];
  // La cuenta principal queda marcada por defecto; la persona la cambia si pagó con otra
  const mainAcc = activeAccounts.find(a => a.isDefault);
  const mainPay = mainAcc ? (methodsOf(mainAcc)[0] || mainAcc.name) : undefined;
  const { canAdd } = usePlan();
  const { transactions } = useData();
  // Compromisos del mes que faltan por pagar: el recibo puede ser el pago de uno de ellos
  const { pending: pendingCommitments } = useCommitments(transactions);
  // Captura de movimientos del banco (varios a la vez) en vez de un recibo
  const [readKind, setReadKind] = useState<'recibo' | 'movimientos'>('recibo');
  const { allCategories } = useCategories();
  const isTechTheme = theme === 'cyberpunk' || theme === 'kiloCode';

  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [parsedResults, setParsedResults] = useState<ParsedVoiceItem[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savingBulk, setSavingBulk] = useState(false);
  const [showSuccessAnim, setShowSuccessAnim] = useState(false);
  const [showCategoryPickerIdx, setShowCategoryPickerIdx] = useState<number | null>(null);
  const [categorySearch, setCategorySearch] = useState('');

  const [pendingAction, setPendingAction] = useState<'create_reminder' | 'create_note' | 'create_income' | 'create_expense' | null>(null);

  // Depositar en una inversión por voz: tipo (CDT, ahorro…) → cuál de ellas → cuánto → de qué cuenta sale
  type InvestFlow = { step: 'kind' | 'pick' | 'amount' | 'confirm'; kind: InvestmentKind | null; invId: string | null; amount: number | null };
  const [investFlow, setInvestFlow] = useState<InvestFlow | null>(null);
  const [investAccount, setInvestAccount] = useState<string | null | undefined>(undefined);
  const [investSaving, setInvestSaving] = useState(false);
  const { investments } = useInvestments();

  const recognitionRef = useRef<any>(null);
  // FLOWI habla y al terminar enciende el micrófono. Si la persona la interrumpe tocando el micrófono,
  // callarla también cuenta como "terminó de hablar": sin este turno se encendía un segundo micrófono
  // encima del primero y en Android quedaba encendido pero sordo (había que tocarlo otra vez).
  const listenTokenRef = useRef(0);
  // Respaldo con IA gratuita (solo si el usuario la conectó y el analizador local no quedó seguro)
  const [aiStatus, setAiStatus] = useState<'idle' | 'loading' | 'done' | 'failed'>('idle');
  const aiRequestRef = useRef(0);
  // Último dictado ya procesado: evita volver a analizarlo (y a consultar la IA) en cada redibujado
  const processedTranscriptRef = useRef<string | null>(null);
  // Gasto por foto del recibo (usa la misma IA gratuita, con un modelo que lee imágenes)
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const [photoAsk, setPhotoAsk] = useState(false); // ¿cámara o galería?
  const [receiptStatus, setReceiptStatus] = useState<'idle' | 'loading' | 'done' | 'no-key' | 'error'>('idle');
  const [showAiGuide, setShowAiGuide] = useState(false); // tutorial de cómo conectar la IA
  const [receiptError, setReceiptError] = useState('');
  // Recibos que le quedan hoy (plan gratis); null = no mostrar
  const [receiptsLeft, setReceiptsLeft] = useState<number | null>(null);
  // Borrador de lo leído con IA: se guarda mientras se revisa y se borra al cerrar la ventana
  // (si la app se recarga, la ventana no alcanza a cerrarse y se puede recuperar al volver)
  useEffect(() => {
    if (receiptStatus === 'done' && parsedResults.length) saveDraft<VoiceDraft>('voice', { results: parsedResults, readKind });
  }, [receiptStatus, parsedResults, readKind]);
  useEffect(() => () => { clearDraft('voice'); clearReceiptPhotos().catch(() => {}); }, []);
  // "Otra foto" sobre un recibo ya leído no gasta otro recibo (hasta 3 veces por apertura)
  const retakeNextRef = useRef(false);
  const freeRetakesRef = useRef(0);
  // El recibo leído se cuenta en el límite del día solo cuando se GUARDA: si se cierra sin guardar
  // (por error, o porque leyó mal), se puede volver a leer sin gastar otro
  const receiptToCountRef = useRef(false);
  // Corregir por voz la transacción en pantalla
  const correctingRef = useRef(false);
  const [correcting, setCorrecting] = useState<'idle' | 'listening' | 'ai'>('idle');
  const [flashKeys, setFlashKeys] = useState<string[]>([]);
  const parsedRef = useRef<ParsedVoiceItem[]>([]);

  // Perfil al día (al abrir con una foto, el de useAuth puede no haber cargado todavía)
  const freshProfile = async () => {
    if (profile) return { uid: user?.uid || auth.currentUser?.uid, p: profile };
    const uid = auth.currentUser?.uid;
    if (!uid) return { uid: undefined, p: null };
    const snap = await getDoc(doc(db, 'users', uid)).catch(() => null);
    return { uid, p: (snap?.data() as any) || null };
  };

  const handleReceiptFile = async (file: File | File[] | undefined, retake = false) => {
    if (!file || (Array.isArray(file) && !file.length)) return;
    const me = await freshProfile();
    const free = retake && freeRetakesRef.current < 3;
    const used = receiptsUsed(me.p);
    const limit = receiptsDailyLimit(me.p);
    if (!free && used >= limit) { showLimit('receipts'); return; }
    stopListening();
    correctingRef.current = false;
    setCorrecting('idle');
    setErrorMsg(null);
    setTranscript('');
    setParsedResults([]);
    setReceiptStatus('loading');
    aiRequestRef.current++; // descarta respuestas de IA de un dictado anterior
    setAiStatus('idle');
    // La foto queda guardada en el celular mientras la IA lee: si la app se recarga, se retoma sin volver a tomarla
    saveReceiptPhotos(Array.isArray(file) ? file : [file]).catch(() => {});
    const read = await readReceiptWithAi(file, allCategories);
    clearReceiptPhotos().catch(() => {});
    if (read.ok) {
      // Movimientos del banco: la cuenta del pantallazo queda marcada y se avisa lo que ya estaba registrado
      const bankKey = read.bank ? normalizeText(read.bank) : '';
      const bankPay = bankKey ? payOptions.find(o => { const k = normalizeText(o); return k.includes(bankKey) || bankKey.includes(k); }) : undefined;
      const toDay = (v: any) => (v?.toDate ? v.toDate() : new Date(v)).toLocaleDateString('en-CA');
      const items = read.results.map(r => {
        const day = r.date || new Date().toLocaleDateString('en-CA');
        const dup = transactions.find(t => t.type === r.type && Math.round(t.amount) === r.amount && toDay(t.date) === day);
        return {
          ...r,
          ...(bankPay ? { paymentMethod: bankPay, _payDefaulted: true } : {}),
          ...(dup ? { _dup: new Date(`${day}T12:00:00`).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' }) } : {}),
        } as any;
      });
      setReadKind(read.results.length > 1 || read.result.rawText === 'Movimientos del banco' ? 'movimientos' : 'recibo');
      setParsedResults(items);
      setReceiptStatus('done');
      if (free) freeRetakesRef.current++;
      receiptToCountRef.current = true;
      // Cuántos le quedarán hoy si guarda este
      setReceiptsLeft(isPremium(me.p) ? null : Math.max(0, limit - used - 1));
      return;
    }
    setReceiptStatus(read.reason === 'no-key' ? 'no-key' : 'error');
    setReceiptError(
      read.reason === 'unreadable' ? tr('No pude leer el total en la foto. Prueba con más luz, el recibo derecho y completo en la imagen.')
      : read.reason === 'no-model' ? tr('Ahora no hay un modelo gratuito que lea imágenes. Inténtalo más tarde.')
      : read.reason === 'timeout' ? tr('La IA gratuita está lenta ahora y no alcanzó a leerlo. Inténtalo otra vez en un momento, o díctalo.')
      : read.reason === 'busy' ? tr('La IA gratuita está ocupada en este momento. Inténtalo en un minuto, o díctalo.')
      : tr('No pude conectar con la IA. Revisa tu conexión e inténtalo de nuevo.')
    );
  };

  // Iniciar reconocimiento de voz de forma dinámica
  const startListening = () => {
    listenTokenRef.current++;
    // Interrupción INMEDIATA de cualquier voz parlante de FLOWI al encender el micrófono
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }

    setTranscript('');
    processedTranscriptRef.current = null;
    if (!correctingRef.current) {
      setReceiptStatus('idle');
      if (!pendingAction) setParsedResults([]);
    }
    setEditingIdx(null);
    setErrorMsg(null);

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setErrorMsg(tr('El micrófono nativo no está disponible en este navegador. Puedes usar el modo teclado.'));
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch (e) {}
    }

    const locale = detectUserLocaleAndCurrency(profile?.currency);
    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.interimResults = true;
    // El micrófono escucha en el idioma activo de la app (en-US, pt-PT, es-ES o es-CO)
    rec.lang = appSpeechLocale(locale.language || 'es-CO');

    // En iPhone el micrófono no se cierra solo: se cierra tras un silencio corto (o a los 15 s).
    // Cuando termina, se ignora todo lo que llegue después (en iPhone seguía llegando texto y
    // volvía a armar la lista, con registros repetidos que reaparecían al borrarlos).
    let finished = false;
    let silenceTimer: ReturnType<typeof setTimeout> | undefined;
    let maxTimer: ReturnType<typeof setTimeout> | undefined;
    const clearTimers = () => { clearTimeout(silenceTimer); clearTimeout(maxTimer); };
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimers();
      try { rec.stop(); } catch (e) {}
      setIsListening(false);
    };

    rec.onstart = () => {
      setIsListening(true);
      setErrorMsg(null);
      maxTimer = setTimeout(finish, MAX_LISTEN_MS);
    };

    rec.onresult = (event: any) => {
      if (finished || recognitionRef.current !== rec) return;
      setTranscript(transcriptFromEvent(event));
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(finish, SILENCE_MS);
    };

    rec.onerror = (event: any) => {
      console.warn('Error en voz:', event.error);
      if (recognitionRef.current !== rec) return;
      finished = true;
      clearTimers();
      setIsListening(false);
      if (event.error === 'no-speech') {
        setErrorMsg(tr('No se escuchó nada. Toca el micrófono y vuelve a hablar.'));
      } else if (event.error === 'not-allowed') {
        setErrorMsg(tr('Permiso de micrófono denegado en tu dispositivo.'));
      } else if (event.error !== 'aborted') {
        setErrorMsg(tr('Toca el botón de micrófono para comenzar a dictar.'));
      }
    };

    rec.onend = () => {
      if (recognitionRef.current !== rec) return;
      finished = true;
      clearTimers();
      setIsListening(false);
    };

    recognitionRef.current = rec;

    try {
      rec.start();
    } catch (err) {
      console.error('Error al iniciar micrófono:', err);
      setErrorMsg(tr('Toca el micrófono para iniciar el dictado.'));
    }
  };

  // Habla y luego escucha, salvo que la persona ya haya tocado el micrófono (o lo haya apagado) mientras hablaba
  const speakThenListen = (text: string, lang?: string) => {
    const token = ++listenTokenRef.current;
    speakText(text, lang || detectUserLocaleAndCurrency(profile?.currency).language, () => {
      if (listenTokenRef.current === token) startListening();
    });
  };

  // ── Depositar en una inversión ──
  const activeInv = investments.filter(i => i.status !== 'cerrado' && i.id);
  const invName = (inv: Investment) => kindOf(inv) === 'cdt' ? `CDT ${inv.bank}` : inv.note ? `${inv.bank} · ${inv.note}` : inv.bank;
  const investKinds = INVEST_KIND_ORDER.filter(k => activeInv.some(i => kindOf(i) === k));
  const investOptions = (kind: InvestmentKind | null) => activeInv.filter(i => !kind || kindOf(i) === kind);
  const kindName = (k: InvestmentKind) => tr(KIND_INFO[k].short);
  const fmtMoney = (n: number) => formatCurrency(n, profile?.currency);
  const listText = (names: string[]) => names.map((n, i) => `${i + 1}, ${n}`).join('. ');
  const voiceLang = () => detectUserLocaleAndCurrency(profile?.currency).language;

  // Avanza al siguiente paso que falte, lo dice en voz alta y escucha la respuesta
  const goInvest = (f: Omit<InvestFlow, 'step'>, retry = false) => {
    setErrorMsg(null);
    if (!activeInv.length) {
      setInvestFlow(null);
      const msg = tr('Aún no tienes inversiones. Créala primero en Inversiones y luego le depositas con la voz.');
      setErrorMsg(msg);
      speakText(msg, voiceLang());
      return;
    }
    const next = { ...f };
    let prefix = retry ? `${tr('No te entendí.')} ` : '';
    if (next.kind && !investOptions(next.kind).length) {
      prefix += `${tr('No tienes {a} activos.', { a: kindName(next.kind) })} `;
      next.kind = null;
    }
    // Lo que solo tiene una opción se elige solo
    if (!next.invId && !next.kind && investKinds.length === 1) next.kind = investKinds[0];
    if (!next.invId && next.kind) {
      const opts = investOptions(next.kind);
      if (opts.length === 1) next.invId = opts[0].id as string;
    }
    const inv = next.invId ? activeInv.find(i => i.id === next.invId) : undefined;
    let step: InvestFlow['step'];
    let say: string;
    if (!inv && !next.kind) {
      step = 'kind';
      say = `${tr('¿En qué quieres depositar?')} ${listText(investKinds.map(kindName))}`;
    } else if (!inv) {
      step = 'pick';
      say = `${tr('¿En cuál?')} ${listText(investOptions(next.kind).map(invName))}`;
    } else if (!next.amount) {
      step = 'amount';
      say = tr('¿Cuánto quieres depositar en {a}?', { a: invName(inv) });
    } else {
      step = 'confirm';
      say = tr('Vas a depositar {a} en {b}. Elige de qué cuenta sale y toca Guardar.', { a: fmtMoney(next.amount), b: invName(inv) });
    }
    setInvestFlow({ ...next, step });
    if (step === 'confirm') { stopListening(); speakText(prefix + say, voiceLang()); }
    else speakThenListen(prefix + say);
  };

  const closeInvest = () => {
    stopListening();
    setInvestFlow(null);
    setInvestAccount(undefined);
    setTranscript('');
  };

  // Respuesta dicha en el paso en que va
  const answerInvest = (text: string) => {
    const f = investFlow;
    if (!f) return;
    if (/\b(?:cancelar|cancela|cancel|salir|olvidalo|olvídalo)\b/i.test(text)) { closeInvest(); return; }
    if (f.step === 'kind') {
      const kind = detectInvestKind(text);
      const idx = kind ? null : pickOption(text, investKinds.map(kindName));
      const chosen = kind ?? (idx !== null ? investKinds[idx] : null);
      if (!chosen) { goInvest(f, true); return; }
      goInvest({ ...f, kind: chosen, amount: f.amount ?? spokenAmountAfterChoice(text) });
      return;
    }
    if (f.step === 'pick') {
      const opts = investOptions(f.kind);
      const idx = pickOption(text, opts.map(invName));
      if (idx === null) { goInvest(f, true); return; }
      goInvest({ ...f, invId: opts[idx].id as string });
      return;
    }
    const amount = spokenAmount(text);
    if (!amount) { goInvest(f, true); return; }
    goInvest({ ...f, amount });
  };
  // "CDT, 200 mil": el monto que venga junto con el tipo (no "la 2")
  const spokenAmountAfterChoice = (text: string) => {
    const a = spokenAmount(text);
    return a && a >= 1000 ? a : null;
  };

  // Elegir tocando en vez de hablar
  const chooseInvest = (patch: Partial<Omit<InvestFlow, 'step'>>) => {
    if (!investFlow) return;
    stopListening();
    goInvest({ kind: investFlow.kind, invId: investFlow.invId, amount: investFlow.amount, ...patch });
  };

  const saveInvest = async () => {
    const inv = investFlow?.invId ? activeInv.find(i => i.id === investFlow.invId) : undefined;
    const value = investFlow?.amount || 0;
    if (!inv?.id || value <= 0 || investSaving || (activeAccounts.length > 0 && investAccount === undefined)) return;
    setInvestSaving(true);
    stopListening();
    try {
      await updateInvestment(inv.id, depositPatch(inv, value, investAccount ?? null));
      setShowSuccessAnim(true);
      triggerConfettiWithSynth(2.0);
      speakText(tr('Depósito guardado en {a}', { a: invName(inv) }), voiceLang(), () => {
        setTimeout(() => { if (onSuccessBulk) onSuccessBulk(); onClose(); }, 400);
      });
    } catch (err) {
      console.error('Error guardando el depósito:', err);
      setErrorMsg(tr('Error al guardar. Intenta nuevamente.'));
    } finally {
      setInvestSaving(false);
    }
  };

  const isTx = (r: ParsedVoiceItem | undefined) => !!r && (!('kind' in r) || r.kind === 'transaction');
  const flash = (keys: string[]) => {
    setFlashKeys(keys);
    setTimeout(() => setFlashKeys([]), 2500);
  };
  const startCorrection = () => {
    correctingRef.current = true;
    setCorrecting('listening');
    startListening();
  };
  const applyCorrection = (text: string) => {
    const idx = parsedRef.current.findIndex(isTx);
    if (idx < 0) { setCorrecting('idle'); return; }
    const cur = parsedRef.current[idx] as ParsedVoiceResult;
    const replace = (item: ParsedVoiceResult, keys: string[]) => {
      setParsedResults(prev => prev.map((r, i) => (i === idx ? ({ ...item, _payDefaulted: true } as any) : r)));
      flash(keys);
    };
    const { item, changed } = applyVoiceCorrection(cur, text, allCategories, payOptions);
    if (changed.length) { replace(item, changed); setCorrecting('idle'); return; }
    if (!getAiKey()) {
      setErrorMsg(tr('No entendí qué cambiar. Prueba: "eran 25 mil", "ponlo en Nequi" o "fue ayer".'));
      setCorrecting('idle');
      return;
    }
    setCorrecting('ai');
    correctWithAi(cur, text, allCategories, payOptions)
      .then(out => {
        const keys = out ? (['amount', 'category', 'description', 'date', 'paymentMethod', 'type'] as const).filter(k => (out as any)[k] !== (cur as any)[k]) : [];
        if (out && keys.length) replace(out, [...keys]);
        else setErrorMsg(tr('No entendí qué cambiar. Prueba: "eran 25 mil", "ponlo en Nequi" o "fue ayer".'));
      })
      .catch(() => setErrorMsg(tr('La IA no respondió. Corrige el dato tocándolo.')))
      .finally(() => setCorrecting('idle'));
  };

  const stopListening = () => {
    listenTokenRef.current++;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }
    setIsListening(false);
  };

  useEffect(() => {
    const locale = detectUserLocaleAndCurrency(profile?.currency);
    const greetingText = context === 'gasto' ? tr('¿Qué gasto quieres registrar?')
      : context === 'ingreso' ? tr('¿Qué ingreso quieres registrar?')
      : context === 'deuda' ? tr('¿Qué deuda o abono quieres registrar?')
      : tr('¡Hola! ¿Qué deseas registrar hoy? Un gasto, un ingreso, una deuda, una nota o un recordatorio.');
    
    if (restore?.results?.length) {
      // Vuelve lo que la IA había leído (con las correcciones), tal cual quedó antes de la recarga
      setReadKind(restore.readKind);
      setParsedResults(restore.results as any);
      setReceiptStatus('done');
    } else if (receipt === 'no-key') setReceiptStatus('no-key');
    else if (receipt) handleReceiptFile(receipt, resumeRead);
    else {
      // Encender el micrófono ÚNICAMENTE cuando la voz parlante termine de hablar (0 solapamiento)
      speakThenListen(greetingText, locale.language);
    }

    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch (e) {}
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (e) {}
      }
    };
  }, []);

  // Al finalizar la transcripción de un dictado, parsear automáticamente
  useEffect(() => {
    if (transcript.trim() && !isListening) {
      const heard = transcript.trim();
      if (processedTranscriptRef.current === heard) return;
      processedTranscriptRef.current = heard;
      // Dictado en inglés o portugués: se pasa a la forma que entiende el analizador (montos, verbos, fechas en español)
      const speechLang = appSpeechLang();
      const english = speechLang === 'en';
      const portuguese = speechLang === 'pt';
      setVoiceEnglish(english);
      setVoicePortuguese(portuguese);
      const text = english ? englishToParserText(heard) : portuguese ? portugueseToParserText(heard) : heard;
      const localizeResults = (rs: ParsedVoiceItem[]): ParsedVoiceItem[] => (!english && !portuguese) ? rs : rs.map(r => {
        if ('kind' in r && r.kind !== 'transaction') return r;
        const tx = r as ParsedVoiceResult;
        return {
          ...tx,
          description: tx.description === tx.category
            ? tr(tx.category)
            : english ? englishDescription(tx.description) : portugueseDescription(tx.description),
        };
      });

      if (correctingRef.current) {
        correctingRef.current = false;
        applyCorrection(text);
        return;
      }

      // Depositar en una inversión: respuesta al paso en que va, o la frase que lo empieza
      if (investFlow) {
        answerInvest(text);
        return;
      }
      if (!pendingAction) {
        const intent = detectInvestDeposit(text);
        if (intent) {
          setParsedResults([]);
          setInvestAccount(undefined);
          goInvest({ kind: intent.kind, invId: null, amount: intent.amount });
          return;
        }
      }

      // Si había un estado conversacional pendiente (creación de recordatorio, nota, ingreso o gasto):
      if (pendingAction) {
        if (pendingAction === 'create_income') {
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
          setParsedResults(results);
          setPendingAction(null);
          setTranscript('');
          return;
        }

        if (pendingAction === 'create_expense') {
          const results = localizeResults(parseMultiVoiceTransaction(text, allCategories));
          results.forEach(r => {
            if (!('kind' in r) || r.kind === 'transaction') {
              const tx = r as ParsedVoiceResult;
              tx.type = 'gasto';
            }
          });
          setParsedResults(results);
          setPendingAction(null);
          setTranscript('');
          return;
        }

        if (pendingAction === 'create_reminder') {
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
          setParsedResults([reminderCmd]);
          setPendingAction(null);
          setTranscript('');
          return;
        }

        if (pendingAction === 'create_note') {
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
          setParsedResults([noteCmd]);
          setPendingAction(null);
          setTranscript('');
          return;
        }
      }

      const results = localizeResults(parseMultiVoiceTransaction(text, allCategories, context === 'ingreso' ? 'ingreso' : 'gasto'));
      setParsedResults(results);

      const requestId = ++aiRequestRef.current;
      setAiStatus('idle');
      if (getAiKey() && needsAiHelp(results)) {
        setAiStatus('loading');
        improveWithAi(heard, allCategories)
          .then(aiResults => {
            if (requestId !== aiRequestRef.current) return;
            if (aiResults) {
              setParsedResults(aiResults);
              setAiStatus('done');
            } else {
              setAiStatus('failed');
            }
          })
          .catch(() => { if (requestId === aiRequestRef.current) setAiStatus('failed'); });
      }

      // Si es una pregunta de seguimiento (ask_followup), APAGAR micrófono y LIMPIAR transcript para romper bucles
      if (results.length === 1 && 'kind' in results[0] && results[0].kind === 'command') {
        const cmd = results[0] as ParsedVoiceCommand;
        if (cmd.action === 'ask_followup' && cmd.prompt) {
          stopListening();
          setTranscript(''); // Limpiar la palabra clave para que no persista

          if (cmd.pendingAction) {
            setPendingAction(cmd.pendingAction);
          } else {
            const promptLower = cmd.prompt.toLowerCase();
            if (promptLower.includes('recordar')) setPendingAction('create_reminder');
            else if (promptLower.includes('anotar') || promptLower.includes('nota') || promptLower.includes('título')) setPendingAction('create_note');
            else if (promptLower.includes('ingreso')) setPendingAction('create_income');
            else if (promptLower.includes('gasto')) setPendingAction('create_expense');
          }

          const locale = detectUserLocaleAndCurrency(profile?.currency);
          speakThenListen(tr(cmd.prompt), locale.language);
        }
      }
    }
  }, [isListening, transcript, allCategories, profile, pendingAction, investFlow, investments]); // eslint-disable-line react-hooks/exhaustive-deps

  parsedRef.current = parsedResults;

  useEffect(() => {
    if (!isListening && correctingRef.current && !transcript.trim()) {
      correctingRef.current = false;
      setCorrecting('idle');
    }
  }, [isListening]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!mainPay) return;
    const needs = (r: ParsedVoiceItem) => isTx(r) && ['gasto', 'ingreso'].includes((r as any).type) && !(r as any)._payDefaulted;
    if (!parsedResults.some(needs)) return;
    setParsedResults(prev => prev.map(r => (needs(r) ? ({ ...r, paymentMethod: (r as any).paymentMethod || mainPay, _payDefaulted: true } as any) : r)));
  }, [parsedResults, mainPay]); // eslint-disable-line react-hooks/exhaustive-deps

  // Un ingreso que nombra a alguien que te debe de un gasto compartido (p. ej. "Transferencia de Leidy" en
  // un comprobante de Nequi) puede ser su abono: se ofrece registrarlo ahí en vez de como ingreso suelto.
  const owedPeople = useMemo(() => sharedBalances(transactions).filter(b => b.owesMe > 0), [transactions]);
  const abonoMatch = (r: any) => {
    if (r?.type !== 'ingreso' || !owedPeople.length) return null;
    const text = ` ${personKey(`${r.description || ''} ${r.merchant || ''} ${r.rawText || ''}`).replace(/[^a-z0-9ñ]+/g, ' ')} `;
    for (const b of owedPeople) {
      const first = personKey(b.name.split(/\s+/)[0]);
      if (first.length < 3 || !text.includes(` ${first} `)) continue;
      const entry = b.entries.filter(e => e.toMe && !e.settled).sort((a, c) => a.date.getTime() - c.date.getTime())[0];
      if (entry) return { person: b, entry };
    }
    return null;
  };
  const [abono, setAbono] = useState<{ tx: Transaction; index: number; amount: number; when: Date } | null>(null);
  // "Enviar a un amigo": el recibo es de otra persona; se le envía y se quita de esta lista (no se guarda aquí)
  const [sendIdx, setSendIdx] = useState<number | null>(null);
  const { push: pushInAppMsg } = useInAppNotifications();

  const handleRemoveResult = (index: number) => {
    setParsedResults(prev => prev.filter((_, i) => i !== index));
    if (editingIdx === index) setEditingIdx(null);
  };

  const handleUpdateItem = (index: number, key: string, val: any) => {
    setParsedResults(prev => {
      const copy = [...prev];
      const item = { ...copy[index] } as any;
      item[key] = val;
      if (key === 'type' && val === 'ingreso') {
        item.isFixed = false;
        if (item.category === 'Arriendo') {
          item.category = 'Arriendo recibido';
        }
      }
      copy[index] = item as ParsedVoiceItem;
      return copy;
    });
  };

  const handleConfirmSingle = () => {
    if (parsedResults.length === 1 && (!('kind' in parsedResults[0]) || parsedResults[0].kind === 'transaction')) {
      onSelectParsed(parsedResults[0] as ParsedVoiceResult);
    } else {
      onOpenManual();
    }
  };

  const handleSaveAllBulk = async () => {
    if (!user || parsedResults.length === 0) return;
    setSavingBulk(true);
    try {
      for (const res of parsedResults) {
        // Manejo de Comandos por Voz (Navegación / Notas / Recordatorios)
        if ('kind' in res && res.kind === 'command') {
          const cmd = res as ParsedVoiceCommand;
          const locale = detectUserLocaleAndCurrency(profile?.currency);

          if (cmd.action === 'navigate' && cmd.targetUrl) {
            speakText(tr('Navegando a {a}', { a: cmd.label || cmd.title }), locale.language);
            router.push(cmd.targetUrl);
          } else if (cmd.action === 'create_note') {
            await addNote({
              userId: user.uid,
              title: cmd.title || tr('Nota por voz'),
              content: cmd.content || cmd.rawText,
              color: '#3B82F6',
            });
          } else if (cmd.action === 'create_reminder') {
            await addReminder({
              userId: user.uid,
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
            userId: user.uid,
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
              userId: user.uid,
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
            });
          }
        } else {
          // "Es un gasto fijo" con el compromiso que paga: queda unido y el compromiso pasa a pagado
          const paysKey = tx.type === 'gasto' && tx.isFixed ? (tx as any)._commitmentKey as string | undefined : undefined;
          const pays: Commitment | undefined = paysKey ? pendingCommitments.find(c => c.key === paysKey) : undefined;
          await addExpense({
            userId: user.uid,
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
            ...(pays ? linkFields(pays) : {}),
          });
          if (pays?.reminder?.id) {
            await markReminderPaid(pays.reminder.id, dateKey(pays.dueDate)).catch(err => console.error('Error marking reminder as paid:', err));
          }
        }
      }

      // Ahora sí cuenta el recibo leído (una vez, aunque traiga varios movimientos)
      if (receiptToCountRef.current) {
        receiptToCountRef.current = false;
        const me = await freshProfile();
        if (me.uid) updateUserProfile(me.uid, { receiptUsage: { day: dayKeyNow(), count: receiptsUsed(me.p) + 1 } }).catch(() => {});
      }

      // Determinar animación de confeti + tarjeta 3D holográfica
      const isReminder = parsedResults.some(r => 'kind' in r && r.kind === 'command' && r.action === 'create_reminder');
      const isNote = parsedResults.some(r => 'kind' in r && r.kind === 'command' && r.action === 'create_note');
      const isMultipleTx = parsedResults.length > 1;

      if (isReminder) {
        triggerPowerAnimation(0, 'edicion', tr('RECORDATORIO AGENDADO'), tr('¡AGENDADO!'));
        triggerConfettiWithSynth(3.0);
      } else if (isNote) {
        triggerPowerAnimation(0, 'edicion', tr('NOTA GUARDADA'), tr('¡GUARDADA!'));
        triggerConfettiWithSynth(3.0);
      } else if (isMultipleTx) {
        triggerConfettiWithSynth(3.0);
      } else if (parsedResults.length === 1 && (!('kind' in parsedResults[0]) || parsedResults[0].kind === 'transaction')) {
        const tx = parsedResults[0] as ParsedVoiceResult;
        if (tx.amount && tx.amount > 0) {
          triggerPowerAnimation(tx.amount, tx.type === 'ingreso' ? 'ingreso' : 'gasto');
        }
      }

      let spokenMsg = tr('Transacciones guardadas con éxito');
      if (isReminder) spokenMsg = tr('Recordatorio agendado con éxito');
      else if (isNote) spokenMsg = tr('Nota guardada con éxito');

      const locale = detectUserLocaleAndCurrency(profile?.currency);
      
      // Cerrar y refrescar SOLAMENTE al terminar la voz hablada (cero interrupciones)
      speakText(spokenMsg, locale.language, () => {
        setTimeout(() => {
          if (onSuccessBulk) onSuccessBulk();
          onClose();
        }, 500);
      });
    } catch (err) {
      console.error('Error guardando por voz:', err);
      setErrorMsg(tr('Error al guardar. Intenta nuevamente.'));
    } finally {
      setSavingBulk(false);
    }
  };

  if (typeof document === 'undefined') return null;

  const reviewing = parsedResults.length > 0 || receiptStatus === 'loading';
  const canCorrect = parsedResults.length === 1 && isTx(parsedResults[0]) && !pendingAction;
  const hl = (k: string) => (flashKeys.includes(k) ? 'ring-2 ring-accent shadow-[0_0_12px_var(--accent)]' : '');

  return createPortal(
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 ${isTechTheme ? 'font-mono text-sm' : ''}`}>
      {/* Backdrop (mientras la IA lee la foto: el fondo animado del tema) */}
      {receiptStatus === 'loading' ? <ReadingBackdrop /> : (
        <ModalBackdrop onClick={onClose} />
      )}

      <div 
        className={`voice-modal w-full max-w-md relative z-10 animate-fade-in-up p-6 glass-dropdown flex flex-col items-center text-center overflow-hidden ${
          isTechTheme ? 'rounded-none border border-accent bg-deep uppercase' : 'rounded-3xl shadow-2xl'
        }`}
      >
        {/* Overlay Animado de Éxito 🎉 */}
        <AnimatePresence>
          {showSuccessAnim && (
            <motion.div
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-card backdrop-blur-md p-6 text-center"
            >
              <motion.div
                initial={{ scale: 0, rotate: -45 }}
                animate={{ scale: 1.25, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 14 }}
                className="w-20 h-20 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center text-emerald-400 mb-4 shadow-[0_0_35px_rgba(16,185,129,0.5)]"
              >
                <Check className="w-10 h-10 stroke-[3]" />
              </motion.div>
              <h3 className="text-2xl font-bold text-text-primary mb-1">{tr('¡Registrado con Éxito! 🎉')}</h3>
              <p className="text-emerald-500 text-sm font-medium">{tr('Tus datos financieros fueron guardados')}</p>
            </motion.div>
          )}
        </AnimatePresence>
        <div onClick={(e) => e.stopPropagation()} className="w-full">
        {/* Botón cerrar */}
        <button 
          type="button"
          onClick={onClose} 
          className={`absolute top-4 right-4 p-2 rounded-xl transition-colors ${
            isTechTheme ? 'text-accent hover:bg-accent/10' : 'text-text-muted hover:text-text-primary hover:bg-white/10'
          }`}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="w-5 h-5 text-accent animate-pulse" />
          <h2 className={`font-bold text-lg ${isTechTheme ? 'text-accent font-mono' : 'text-text-primary font-syne'}`}>
            {tr('Asistente de Voz IA')}
          </h2>
        </div>

        {/* Selector de foto (sirve para la primera foto y para "Otra foto") */}
        <PhotoSourceSheet open={photoAsk} isTech={isTechTheme} onClose={() => setPhotoAsk(false)}
                          onPick={(src) => { setPhotoAsk(false); openPhotoPicker(receiptInputRef.current, src); }} />
        <input ref={receiptInputRef} type="file" accept="image/*" multiple className="hidden"
               onChange={(e) => { const retake = retakeNextRef.current; retakeNextRef.current = false; const fs = Array.from(e.target.files || []).slice(0, 4); handleReceiptFile(fs.length > 1 ? fs : fs[0], retake); e.target.value = ''; }} />

        {!reviewing && (<>
        {!investFlow && <p className={`text-xs max-w-xs mb-4 ${isTechTheme ? 'text-accent/70' : 'text-text-muted'}`}>
          {tr('Dicta transacciones, comandos como "abrir estadísticas" o crea notas y recordatorios. También puedes registrar un gasto con la foto del recibo.')}
        </p>}

        {/* Animación del Micrófono */}
        <div className="relative my-4 flex items-center justify-center">
          {isListening && (
            <>
              <div className="absolute w-24 h-24 rounded-full bg-accent/20 animate-ping" />
              <div className="absolute w-20 h-20 rounded-full bg-accent/40 animate-pulse" />
            </>
          )}
          <button
            type="button"
            onClick={isListening ? stopListening : startListening}
            className={`relative z-10 w-20 h-20 rounded-full flex items-center justify-center transition-all duration-300 shadow-xl ${
              isListening
                ? 'bg-red-500 text-white scale-110 shadow-red-500/30'
                : 'bg-gradient-to-tr from-accent to-accent-dim text-black hover:scale-105 shadow-accent/30'
            }`}
          >
            {isListening ? (
              <MicOff className="w-9 h-9 animate-pulse" />
            ) : (
              <Mic className="w-9 h-9" />
            )}
          </button>
        </div>

        {/* Estado en Texto */}
        <div className="my-2 min-h-[2.5rem] flex flex-col items-center justify-center">
          {isListening ? (
            <span className={`text-xs font-bold animate-pulse ${isTechTheme ? 'text-accent' : 'text-accent'}`}>
              🎙️ {tr('Escuchando...')} {investFlow ? (investFlow.step === 'kind' ? tr('Di "CDT" o "la 1"') : investFlow.step === 'pick' ? tr('Di "la 2" o el nombre') : tr('Di "200 mil"')) : context === 'ingreso' ? tr('Di "Me pagaron 500 mil"') : context === 'deuda' ? tr('Di "Le presté 100 mil a Juan"') : context === 'gasto' ? tr('Di "Almuerzo 20 mil y tinto 3 mil"') : tr('Di "Estadísticas" o "Gasté 9000 en cerveza"')}
            </span>
          ) : transcript ? (
            <span className={`text-xs font-medium italic max-w-xs ${isTechTheme ? 'text-accent/90' : 'text-text-primary'}`}>
              "{transcript}"
            </span>
          ) : (
            <span className={`text-xs font-semibold ${isTechTheme ? 'text-accent/70' : 'text-text-muted'}`}>
              {tr('Toca el micrófono para hablar')}
            </span>
          )}
        </div>

        {investFlow && (() => {
          const inv = investFlow.invId ? activeInv.find(i => i.id === investFlow.invId) : undefined;
          const optBtn = `w-full flex items-center gap-3 px-3 py-2.5 text-left text-sm border transition-colors active:scale-[0.98] ${isTechTheme ? 'rounded-none border-accent/40 text-accent hover:bg-accent/10' : 'rounded-xl border-glass-border text-text-primary hover:bg-white/10'}`;
          const num = (i: number) => <span className={`w-6 h-6 shrink-0 flex items-center justify-center text-xs font-bold bg-accent/15 text-accent ${isTechTheme ? 'rounded-none' : 'rounded-full'}`}>{i + 1}</span>;
          return (
            <div className="w-full mt-1 mb-2 space-y-2 text-left normal-case">
              <p className={`text-sm font-bold ${isTechTheme ? 'text-accent uppercase' : 'text-text-primary'}`}>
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
                <CalcAmountInput id="voice-invest-amount" isTech={isTechTheme} label={tr('¿Cuánto?')}
                                 value={investFlow.amount ? formatMoneyInput(investFlow.amount) : ''}
                                 onType={(raw) => setInvestFlow(f => f && ({ ...f, amount: parseMoneyInput(formatMoneyInput(raw)) || null, step: 'confirm' }))}
                                 onValue={(n) => setInvestFlow(f => f && ({ ...f, amount: n || null, step: 'confirm' }))} toNum={parseMoneyInput}
                                 className={`w-full bg-glass border px-4 py-3 font-bold text-text-primary focus:outline-none ${isTechTheme ? 'border-accent/30 rounded-none focus:border-accent' : 'border-glass-border rounded-xl focus:border-accent'}`} />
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
                        className={`w-full py-3 font-bold disabled:opacity-50 ${isTechTheme ? 'rounded-none bg-accent/20 border border-accent text-accent uppercase' : 'rounded-xl bg-accent text-white'}`}>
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
        })()}

        {/* Gasto por foto del recibo */}
        {!investFlow && <button
          type="button"
          onClick={() => getAiKey() ? setPhotoAsk(true) : setReceiptStatus('no-key')}
          className={`mb-1 px-4 py-2 text-xs font-semibold flex items-center gap-2 border transition-colors ${
            isTechTheme ? 'rounded-none border-accent/40 text-accent hover:bg-accent/10 font-mono uppercase' : 'rounded-xl border-glass-border text-text-primary hover:bg-white/10'
          }`}
        >
          <Camera className="w-4 h-4 text-accent" />
          {tr('Registrar con foto del recibo')}
        </button>}
        </>)}

        {/* Revisando un resultado: lo importante son los datos; corregir con la voz u otra foto sin salir */}
        {reviewing && receiptStatus !== 'loading' && (
          <div className="w-full mb-1 mt-1 space-y-1.5">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={correcting === 'ai'}
                      onClick={isListening ? stopListening : (canCorrect ? startCorrection : startListening)}
                      className={`py-2.5 px-2 text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors disabled:opacity-60 ${isListening ? 'border-red-500/60 bg-red-500/15 text-red-400' : isTechTheme ? 'border-accent/40 text-accent hover:bg-accent/10' : 'border-glass-border text-text-primary hover:bg-white/10'} ${isTechTheme ? 'rounded-none font-mono uppercase' : 'rounded-xl'}`}>
                {isListening ? <MicOff className="w-4 h-4 animate-pulse" /> : correcting === 'ai' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4 text-accent" />}
                {isListening ? tr('Escuchando…') : correcting === 'ai' ? tr('Corrigiendo…') : canCorrect ? tr('Corregir con la voz') : tr('Dictar de nuevo')}
              </button>
              <button type="button"
                      onClick={() => { if (!getAiKey()) { setReceiptStatus('no-key'); return; } retakeNextRef.current = receiptStatus === 'done'; setPhotoAsk(true); }}
                      className={`py-2.5 px-2 text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${isTechTheme ? 'rounded-none border-accent/40 text-accent hover:bg-accent/10 font-mono uppercase' : 'rounded-xl border-glass-border text-text-primary hover:bg-white/10'}`}>
                <Camera className="w-4 h-4 text-accent" />
                {receiptStatus === 'done' ? tr('Otra foto') : tr('Usar foto')}
              </button>
            </div>
            {isListening && correctingRef.current && (
              <p className="text-[10px] text-accent normal-case text-center">{tr('Di qué cambiar: "eran 25 mil", "ponlo en Nequi", "fue ayer"…')}</p>
            )}
            {!isListening && transcript && correcting !== 'listening' && (
              <p className="text-[10px] text-text-muted normal-case italic text-center truncate">"{transcript}"</p>
            )}
          </div>
        )}
        {receiptStatus === 'loading' && <ReadingTips isTech={isTechTheme} />}
        {receiptStatus === 'no-key' && (
          // Sin IA no se leen recibos: aviso grande con el botón para conectarla ahí mismo
          <div className={`w-full max-w-xs mt-2 mb-1 p-4 text-left normal-case border-2 border-accent bg-accent/10 shadow-[0_0_24px_-6px_var(--accent)] ${isTechTheme ? 'rounded-none' : 'rounded-2xl'}`}>
            <div className="flex items-center gap-2 mb-1.5">
              <Sparkles className="w-5 h-5 text-accent shrink-0 animate-pulse" />
              <p className="text-sm font-bold text-text-primary">{tr('Activa la IA para leer recibos')}</p>
            </div>
            <p className="text-xs text-text-secondary mb-3">
              {tr('FLOWI lee el monto, el comercio, la fecha y los productos de tus recibos y comprobantes. Es gratis y tu clave queda solo en este celular.')}
            </p>
            <button
              type="button"
              onClick={() => { onClose(); router.push('/configuracion#ia'); }}
              className={`w-full py-3 text-sm font-bold bg-accent text-black flex items-center justify-center gap-2 hover:opacity-90 ${isTechTheme ? 'rounded-none uppercase font-mono' : 'rounded-xl'}`}
            >
              <Sparkles className="w-4 h-4" /> {tr('Conectar IA gratis')}
            </button>
            <button type="button" onClick={() => setShowAiGuide(true)}
                    className={`w-full mt-2 py-2.5 text-xs font-bold border border-accent/50 text-accent flex items-center justify-center gap-1.5 hover:bg-accent/10 ${isTechTheme ? 'rounded-none uppercase font-mono' : 'rounded-xl'}`}>
              <Compass className="w-4 h-4" /> {tr('Tutorial: cómo conectarla paso a paso')}
            </button>
            <p className="text-[10px] text-text-muted mt-2 text-center">{tr('Después vuelve a tomar o compartir la foto.')}</p>
            {showAiGuide && <AiConnectGuide onClose={() => setShowAiGuide(false)} />}
          </div>
        )}
        {receiptStatus === 'error' && (
          <p className="text-[11px] text-red-400 max-w-xs mb-1 normal-case">{receiptError}</p>
        )}

        {/* Mensaje de Error */}
        {errorMsg && (
          <div className="my-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center gap-2 w-full">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Vista previa de los Datos Parseados */}
        {parsedResults.length > 0 && (
          <div className={`w-full my-3 space-y-2 overflow-y-auto scrollbar-hide pr-1 ${reviewing ? 'max-h-[58vh]' : 'max-h-56'}`}>
            {aiStatus !== 'idle' && (
              <p className={`text-[10px] px-1 flex items-center gap-1.5 normal-case ${aiStatus === 'failed' ? 'text-text-muted' : 'text-accent'}`}>
                <Sparkles className={`w-3 h-3 ${aiStatus === 'loading' ? 'animate-pulse' : ''}`} />
                {aiStatus === 'loading' && tr('Consultando la IA para entender mejor…')}
                {aiStatus === 'done' && tr('Ajustado con IA. Revisa antes de guardar.')}
                {aiStatus === 'failed' && tr('La IA no respondió; se usa el resultado local.')}
              </p>
            )}
            {receiptStatus === 'done' && aiStatus === 'idle' && (
              <p className="text-[10px] px-1 flex items-center gap-1.5 normal-case text-accent">
                <Camera className="w-3 h-3 shrink-0" />
                <span>
                  {readKind === 'movimientos'
                    ? (parsedResults.length === 1 ? tr('Leí 1 movimiento de tu banco. Revisa y borra los que no quieras; la foto no se guarda.') : tr('Leí {n} movimientos de tu banco. Revisa y borra los que no quieras; la foto no se guarda.', { n: parsedResults.length }))
                    : tr('Leído del recibo con IA. Revisa el valor antes de guardar; la foto no se guarda.')}
                  {receiptsLeft !== null && (receiptsLeft === 0
                    ? tr(' Al guardarlo usas tu último recibo de hoy; si cierras sin guardar, no se cuenta.')
                    : (receiptsLeft === 1 ? tr(' Al guardarlo te queda 1 recibo hoy.') : tr(' Al guardarlo te quedan {n} recibos hoy.', { n: receiptsLeft })))}
                </span>
              </p>
            )}
            {parsedResults.length > 1 && (
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold text-accent flex items-center gap-1.5">
                  <Layers className="w-4 h-4" />
                  <span>{parsedResults.length} Elementos Detectados</span>
                </span>
                <span className="text-[10px] text-text-muted">{tr('Toca ✏️ para editar')}</span>
              </div>
            )}

            {parsedResults.map((item, idx) => {
              const isCommand = 'kind' in item && item.kind === 'command';
              const cmd = isCommand ? (item as ParsedVoiceCommand) : null;
              const res = isCommand ? null : (item as ParsedVoiceResult);

              return (
                <div 
                  key={idx} 
                  className={`w-full p-3 text-left transition-all relative ${
                    isTechTheme ? 'bg-accent/10 border border-accent/40 font-mono' : 'bg-white/5 border border-white/10 rounded-2xl'
                  }`}
                >
                  {/* Botón eliminar en la esquina */}
                  <div className="absolute top-2 right-2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleRemoveResult(idx)}
                      title={tr('Eliminar este elemento')}
                      className="p-1 text-red-400/60 hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Renderizado de Comandos por Voz (Navegación / Nota / Recordatorio) */}
                  {isCommand && cmd ? (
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
                                  onClick={() => handleUpdateItem(idx, 'frequency', f.key)}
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
                              <input autoComplete="off"
                                type="time"
                                value={cmd.time || '08:00'}
                                onFocus={() => stopListening()}
                                onChange={(e) => handleUpdateItem(idx, 'time', e.target.value)}
                                className={`w-full px-2 py-1.5 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-400 ${
                                  isTechTheme ? 'bg-black/60 border border-amber-500/40 text-amber-400 font-mono' : 'bg-black/40 border border-white/20 text-white'
                                }`}
                              />
                            </div>
                            <div>
                              <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Fecha')}</label>
                              <input autoComplete="off"
                                type="date"
                                value={cmd.dueDate || ''}
                                onFocus={() => stopListening()}
                                onChange={(e) => handleUpdateItem(idx, 'dueDate', e.target.value)}
                                className={`w-full px-2 py-1.5 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-400 ${
                                  isTechTheme ? 'bg-black/60 border border-amber-500/40 text-amber-400 font-mono' : 'bg-black/40 border border-white/20 text-white'
                                }`}
                              />
                            </div>
                          </div>

                          {/* Detalle */}
                          <div>
                            <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Título / Recordar')}</label>
                            <input autoComplete="off"
                              type="text"
                              value={cmd.content || ''}
                              onFocus={() => stopListening()}
                              onChange={(e) => handleUpdateItem(idx, 'content', e.target.value)}
                              placeholder={tr('Escribe el detalle...')}
                              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium focus:outline-none focus:border-amber-400 ${
                                isTechTheme ? 'bg-black/60 border border-amber-500/40 text-amber-400 font-mono' : 'bg-black/40 border border-white/20 text-text-primary'
                              }`}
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
                              onFocus={() => stopListening()}
                              onChange={(e) => handleUpdateItem(idx, 'title', e.target.value)}
                              placeholder={tr('Ej: Citas médicas, Lista de compras...')}
                              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold focus:outline-none focus:border-purple-400 ${
                                isTechTheme ? 'bg-black/60 border border-purple-500/40 text-purple-300 font-mono' : 'bg-black/40 border border-white/20 text-white'
                              }`}
                            />
                          </div>

                          {/* Contenido / Nota */}
                          <div>
                            <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Contenido / Nota')}</label>
                            <textarea
                              rows={3}
                              value={cmd.content || ''}
                              onFocus={() => stopListening()}
                              onChange={(e) => handleUpdateItem(idx, 'content', e.target.value)}
                              placeholder={tr('Escribe o corrige el contenido...')}
                              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium focus:outline-none focus:border-purple-400 leading-relaxed resize-none ${
                                isTechTheme ? 'bg-black/60 border border-purple-500/40 text-white font-mono' : 'bg-black/40 border border-white/20 text-text-primary'
                              }`}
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
                              <p className={`text-xs font-bold truncate ${isTechTheme ? 'text-accent' : 'text-text-primary'}`}>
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
                  ) : res ? (
                    /* Renderizado de Transacciones Estándar */
                    <div>
                      <div className="flex flex-col items-start gap-1 mb-2 pr-8">
                        {(() => {
                          const m = abonoMatch(res);
                          if (!m) return null;
                          const first = m.person.name.split(/\s+/)[0];
                          return (
                            <button type="button"
                                    onClick={() => {
                                      const when = res.date ? new Date(`${res.date}T${(res as any).time || '12:00'}:00`) : new Date();
                                      setAbono({ tx: m.entry.tx, index: m.entry.index, amount: res.amount || 0, when });
                                      handleRemoveResult(idx);
                                    }}
                                    className={`w-full text-left mb-1 p-2.5 border-2 border-accent bg-accent/10 normal-case ${isTechTheme ? 'rounded-none' : 'rounded-xl'}`}>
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
                              handleUpdateItem(idx, 'type', nextType);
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
                                onFocus={() => stopListening()}
                                onChange={(e) => handleUpdateItem(idx, 'amount', parseFloat(e.target.value) || 0)}
                                className={`w-full pl-6 pr-2 py-1.5 text-xs font-extrabold focus:outline-none focus:border-accent transition-shadow ${hl('amount')} ${
                                  isTechTheme ? 'rounded-none bg-black/60 border border-accent/40 text-accent font-mono' : 'rounded-xl bg-black/40 border border-white/20 text-accent'
                                }`}
                              />
                            </div>
                          </div>

                          <div>
                            <label className="text-[9px] font-bold text-text-muted uppercase block mb-0.5">{tr('Categoría')}</label>
                            <button
                              type="button"
                              onClick={() => {
                                stopListening();
                                setShowCategoryPickerIdx(idx);
                              }}
                              className={`w-full flex items-center justify-between p-1.5 text-xs border truncate active:scale-95 transition-all ${hl('category')} ${
                                isTechTheme ? 'rounded-none bg-black/60 border-accent/40 text-accent font-mono' : 'rounded-xl bg-black/40 border border-white/20 text-text-primary'
                              }`}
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
                            onFocus={() => stopListening()}
                            onChange={(e) => handleUpdateItem(idx, 'description', e.target.value)}
                            placeholder={tr('Escribe la descripción...')}
                            className={`w-full px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-accent transition-shadow ${hl('description')} ${
                              isTechTheme ? 'rounded-none bg-black/60 border border-accent/40 text-accent font-mono' : 'rounded-xl bg-black/40 border border-white/20 text-text-primary'
                            }`}
                          />
                        </div>
                        {/* Fecha: si no es de hoy se destaca (si no, el gasto "desaparece" de la lista de hoy) y se puede cambiar */}
                        {res.date && res.date !== new Date().toLocaleDateString('en-CA') ? (() => {
                          const today = new Date().toLocaleDateString('en-CA');
                          const days = Math.round((new Date(`${today}T12:00:00`).getTime() - new Date(`${res.date}T12:00:00`).getTime()) / 86400000);
                          return (
                            <div className={`p-2 border border-amber-400/50 bg-amber-400/10 normal-case space-y-1.5 ${hl('date')} ${isTechTheme ? 'rounded-none' : 'rounded-xl'}`}>
                              <p className="text-[11px] text-amber-300 font-semibold leading-snug">
                                📅 {tr('Se guardará con fecha del')} {new Date(`${res.date}T12:00:00`).toLocaleDateString(currentLocale(), { weekday: 'long', day: 'numeric', month: 'long', ...(res.date.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) })}
                                {days > 0 ? (days === 1 ? tr(' (hace 1 día)') : tr(' (hace {n} días)', { n: days })) : ''}{receiptStatus === 'done' && readKind === 'recibo' ? tr(', la que dice el recibo.') : '.'}
                              </p>
                              <div className="flex items-center gap-2">
                                <input autoComplete="off" type="date" value={res.date} max={today}
                                       onChange={(e) => { if (e.target.value) { handleUpdateItem(idx, 'date', e.target.value); handleUpdateItem(idx, 'time', undefined); } }}
                                       aria-label={tr('Cambiar la fecha')}
                                       className={`flex-1 min-w-0 px-2 py-1 text-xs bg-black/40 border border-white/20 text-text-primary ${isTechTheme ? 'rounded-none' : 'rounded-lg'}`} />
                                <input autoComplete="off" type="time" value={res.time || '12:00'}
                                       onChange={(e) => handleUpdateItem(idx, 'time', e.target.value || undefined)}
                                       aria-label={tr('Cambiar la hora')}
                                       className={`flex-1 min-w-0 px-2 py-1 text-xs bg-black/40 border border-white/20 text-text-primary ${isTechTheme ? 'rounded-none' : 'rounded-lg'}`} />
                              </div>
                            </div>
                          );
                        })() : res.date ? (
                          // Hoy: también se puede cambiar la fecha (antes solo la hora, y el campo cortaba "p. m.")
                          <div className={`space-y-0.5 normal-case ${hl('date')}`}>
                            <span className="text-[9px] font-bold text-text-muted uppercase block">{tr('Fecha y hora')}</span>
                            <div className="flex items-center gap-2">
                              <input autoComplete="off" type="date" value={res.date} max={new Date().toLocaleDateString('en-CA')}
                                     onChange={(e) => { if (e.target.value) handleUpdateItem(idx, 'date', e.target.value); }}
                                     aria-label={tr('Cambiar la fecha')}
                                     className={`flex-1 min-w-0 px-2 py-1 text-xs bg-black/40 border border-white/20 text-text-primary ${isTechTheme ? 'rounded-none' : 'rounded-lg'}`} />
                              <input autoComplete="off" type="time" value={res.time || new Date().toTimeString().slice(0, 5)}
                                     onChange={(e) => handleUpdateItem(idx, 'time', e.target.value || undefined)}
                                     aria-label={tr('Cambiar la hora')}
                                     className={`flex-1 min-w-0 px-2 py-1 text-xs bg-black/40 border border-white/20 text-text-primary ${isTechTheme ? 'rounded-none' : 'rounded-lg'}`} />
                            </div>
                          </div>
                        ) : null}
                        {res.type === 'gasto' && res.items?.length ? (
                          <div className="space-y-2">
                            <ReceiptItemsList items={res.items} total={res.amount} isTech={isTechTheme}
                                              fallbackCategory={res.category}
                                              categories={allCategories.filter(c => !c.type || c.type === 'gasto')}
                                              suggest={(n) => suggestItemCategory(n, transactions, allCategories.filter(c => !c.type || c.type === 'gasto'))}
                                              onChange={(next) => handleUpdateItem(idx, 'items', next)}
                                              onUseSum={(s) => handleUpdateItem(idx, 'amount', s)}
                                              onAddToTotal={(v) => handleUpdateItem(idx, 'amount', (res.amount || 0) + v)} />
                            <ItemsByCategory items={res.items} total={res.amount || 0} fallbackCategory={res.category} isTech={isTechTheme}
                                             split={false}
                                             onSplit={(v) => handleUpdateItem(idx, '_split', v)}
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
                                  <button key={m} type="button" onClick={() => handleUpdateItem(idx, 'paymentMethod', on ? undefined : m)}
                                          className={`px-2.5 py-1 text-[11px] font-semibold border transition-colors normal-case ${isTechTheme ? 'rounded-none' : 'rounded-full'} ${on ? 'border-accent bg-accent/15 text-accent' : 'border-white/15 text-text-secondary hover:bg-white/5'}`}>
                                    {m}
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
                            <div className={`space-y-1.5 p-2 border normal-case ${res.isFixed ? 'border-orange-400/40 bg-orange-500/5' : 'border-white/10'} ${isTechTheme ? 'rounded-none' : 'rounded-xl'}`}>
                              <button type="button" role="switch" aria-checked={!!res.isFixed}
                                      onClick={() => { handleUpdateItem(idx, 'isFixed', !res.isFixed); if (res.isFixed) handleUpdateItem(idx, '_commitmentKey', undefined); }}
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
                                        <button key={c.key} type="button" onClick={() => handleUpdateItem(idx, '_commitmentKey', on ? undefined : c.key)}
                                                className={`w-full flex items-center gap-2 px-2 py-1.5 text-left border transition-colors ${isTechTheme ? 'rounded-none' : 'rounded-lg'} ${on ? 'border-accent bg-accent/15' : 'border-white/10 hover:bg-white/5'}`}>
                                          <span className={`w-3.5 h-3.5 shrink-0 rounded-full border flex items-center justify-center ${on ? 'border-accent bg-accent' : 'border-white/30'}`}>
                                            {on && <Check className="w-2.5 h-2.5 text-white" />}
                                          </span>
                                          <span className="flex-1 min-w-0">
                                            <span className={`block text-[11px] font-semibold truncate ${on ? 'text-accent' : 'text-text-primary'}`}>{c.title}</span>
                                            <span className="block text-[10px] text-text-muted">{commitmentWhen(c)}</span>
                                          </span>
                                          {c.amount ? <span className="text-[11px] font-semibold text-text-secondary shrink-0">{formatCurrency(c.amount, profile?.currency || 'COP')}</span> : null}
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
                        {res.type === 'gasto' && (res.amount || 0) > 0 && user && !user.isAnonymous && (
                          <button type="button" onClick={() => setSendIdx(idx)}
                                  className="flex items-center gap-1.5 text-[11px] font-semibold text-accent normal-case">
                            ✈️ {tr('¿Es de otra persona? Enviar a un amigo')}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        {/* Acciones principales */}
        <div className="w-full space-y-2.5 mt-2">
          {parsedResults.length > 0 ? (
            <button
              type="button"
              onClick={handleSaveAllBulk}
              disabled={savingBulk}
              className={`w-full py-3.5 px-4 font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                isTechTheme
                  ? 'bg-accent/20 border border-accent text-accent hover:bg-accent/30 font-mono uppercase tracking-wider'
                  : 'bg-gradient-to-r from-accent to-accent-dim text-black rounded-xl shadow-lg shadow-accent/25 hover:opacity-90 font-syne'
              }`}
            >
              {savingBulk ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <Check className="w-5 h-5" />
                  <span>
                    {parsedResults.some(r => 'kind' in r && r.kind === 'command')
                      ? tr('Ejecutar Comando')
                      : (parsedResults.length === 1 ? tr('Guardar transacción') : tr('Guardar todas ({n})', { n: parsedResults.length }))}
                  </span>
                </>
              )}
            </button>
          ) : null}

          <button
            type="button"
            onClick={onOpenManual}
            className={`w-full py-2.5 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
              isTechTheme ? 'text-accent/60 hover:text-accent font-mono' : 'text-text-muted hover:text-text-primary'
            }`}
          >
            <Keyboard className="w-4 h-4" />
            <span>{tr('Cambiar a entrada manual con teclado')}</span>
          </button>
        </div>
      </div>
    </div>

    {/* Modal Selector de Categorías (Centrado y Adaptativo al Tema) */}
    {showCategoryPickerIdx !== null && (
      <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
        <ModalBackdrop onClick={() => { setShowCategoryPickerIdx(null); setCategorySearch(''); }} />
        <div 
          className={`w-full max-w-md h-[80vh] max-h-[85vh] p-5 flex flex-col shadow-2xl relative z-10 animate-scale-in overflow-hidden ${
            isTechTheme 
              ? 'bg-slate-950 border border-accent font-mono text-accent rounded-none' 
              : 'glass-dropdown text-text-primary rounded-3xl'
          }`}
        >
          {/* Header Modal */}
          <div className={`flex items-center justify-between pb-3 mb-3 border-b ${isTechTheme ? 'border-accent/30' : 'border-glass-border'}`}>
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-accent" />
              <h3 className={`font-bold ${isTechTheme ? 'text-sm uppercase tracking-wider' : 'text-base font-syne text-text-primary'}`}>{tr('Seleccionar Categoría')}</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowCategoryPickerIdx(null);
                setCategorySearch('');
              }}
              className={`p-1.5 transition-colors ${
                isTechTheme 
                  ? 'rounded-none border border-accent/40 bg-accent/10 text-accent hover:bg-accent/20' 
                  : 'rounded-xl text-text-muted hover:text-text-primary'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Buscador de Categorías */}
          <div className="relative mb-4">
            <Search className={`w-4 h-4 absolute left-3 top-3 ${isTechTheme ? 'text-accent/60' : 'text-text-muted'}`} />
            <input autoComplete="off"
              type="text"
              placeholder={tr('Buscar categoría...')}
              value={categorySearch}
              onChange={(e) => setCategorySearch(e.target.value)}
              onFocus={() => stopListening()}
              className={`w-full pl-9 pr-3 py-2.5 text-xs focus:outline-none focus:border-accent ${
                isTechTheme
                  ? 'rounded-none bg-black border border-accent text-accent font-mono placeholder:text-accent/40'
                  : 'rounded-xl bg-glass border border-glass-border text-text-primary placeholder:text-text-muted'
              }`}
            />
          </div>

          {/* Grid de 2 Columnas de Categorías (content-start evita que se estiren al buscar) */}
          <div className="flex-1 overflow-y-auto grid grid-cols-2 content-start auto-rows-max gap-2.5 pr-1 scrollbar-hide">
            {allCategories
              .filter(c => c.label.toLowerCase().includes(categorySearch.toLowerCase()))
              .map((cat) => {
                const currentCategory = parsedResults[showCategoryPickerIdx] && !('kind' in parsedResults[showCategoryPickerIdx]) 
                  ? (parsedResults[showCategoryPickerIdx] as ParsedVoiceResult).category 
                  : '';
                const isSelected = currentCategory === cat.label;

                return (
                  <button
                    key={cat.label}
                    type="button"
                    onClick={() => {
                      handleUpdateItem(showCategoryPickerIdx, 'category', cat.label);
                      setShowCategoryPickerIdx(null);
                      setCategorySearch('');
                    }}
                    className={`flex items-center gap-2.5 p-3 text-left text-xs transition-all ${
                      isTechTheme ? 'rounded-none font-mono' : 'rounded-xl font-semibold'
                    } ${
                      isSelected
                        ? isTechTheme
                          ? 'bg-accent/20 border-2 border-accent text-accent font-bold shadow-lg'
                          : 'bg-accent/25 border-2 border-accent text-accent font-bold shadow-lg'
                        : isTechTheme
                          ? 'bg-black/60 border border-accent/30 hover:bg-accent/10 text-accent/80'
                          : 'bg-glass border border-glass-border hover:border-accent/50 text-text-primary'
                    }`}
                  >
                    <div className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                      isTechTheme ? 'rounded-none bg-accent/10 border border-accent/30' : 'rounded-lg bg-accent/15'
                    }`}>
                      <CategoryIcon icon={cat.icon || cat.label} label={cat.label} className="w-4 h-4 text-accent" />
                    </div>
                    <span className="truncate font-semibold">{cat.label}</span>
                  </button>
                );
              })}
          </div>
        </div>
      </div>
    )}
    {sendIdx !== null && (() => {
      const r = parsedResults[sendIdx] as any;
      if (!r) return null;
      const d = r.date || new Date().toLocaleDateString('en-CA');
      const [yy, mm, dd] = d.split('-').map(Number);
      const [hh, mi] = (r.time || new Date().toTimeString().slice(0, 5)).split(':').map(Number);
      return (
        <SendToFriendSheet isTech={isTechTheme} money={(n) => formatCurrency(n, profile?.currency)} onClose={() => setSendIdx(null)}
          data={{ amount: r.amount || 0, category: r.category || 'Otros', description: r.description || '', merchant: r.merchant || '',
                  date: new Date(yy, mm - 1, dd, hh, mi).toISOString(), items: r.items?.length ? cleanReceiptItems(r.items) : undefined }}
          onSent={(msg) => {
            const i = sendIdx; setSendIdx(null);
            pushInAppMsg({ title: tr('Gasto enviado'), body: msg });
            if (parsedResults.length <= 1) onClose(); else handleRemoveResult(i);
          }} />
      );
    })()}
    {abono && (
      <SharedPaymentModal tx={abono.tx} index={abono.index} initialAmount={abono.amount} initialWhen={abono.when}
                          onClose={() => { setAbono(null); if (!parsedResults.length) onClose(); }} />
    )}
  </div>,
    document.body
  );
}
