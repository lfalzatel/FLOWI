'use client';
import { ModalBackdrop } from '@/components/effects/ModalBackdrop';
import { MAX_LISTEN_MS, SILENCE_MS, transcriptFromEvent } from '@/lib/speechInput';
import { currentLocale, tr } from '@/lib/i18n';
import { PhotoSourceSheet, openPhotoPicker } from '@/components/forms/PhotoSourceSheet';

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
import { Mic, MicOff, X, Sparkles, Check, RefreshCw, Keyboard, AlertCircle, Trash2, Layers, Camera } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import { useAuth } from '@/hooks/useAuth';
import { useCategories } from '@/hooks/useCategories';
import { detectUserLocaleAndCurrency } from '@/lib/geoUtils';
import { parseMultiVoiceTransaction, ParsedVoiceResult, ParsedVoiceItem, ParsedVoiceCommand, speakText, appSpeechLang, appSpeechLocale } from '@/lib/voiceParser';
import { englishDescription, englishToParserText, setVoiceEnglish } from '@/lib/voiceEnglish';
import { portugueseDescription, portugueseToParserText, setVoicePortuguese } from '@/lib/voicePortuguese';
import { useCommitments } from '@/hooks/useCommitments';
import { correctWithAi, getAiKey, improveWithAi, needsAiHelp, readReceiptWithAi } from '@/lib/aiAssist';
import { formatCurrency } from '@/lib/format';
import { SendToFriendSheet } from '@/components/shared/SendToFriendSheet';
import { useInAppNotifications } from '@/hooks/useInAppNotifications';
import { cleanItems as cleanReceiptItems } from '@/lib/receiptItems';
import { VoiceDraft, clearDraft, clearReceiptPhotos, saveDraft, saveReceiptPhotos } from '@/lib/drafts';
import { methodsOf } from '@/lib/accounts';
import { detectInvestDeposit } from '@/lib/voiceInvest';
import { VoiceCommandCard } from './voice/VoiceCommandCard';
import { VoiceTxCard } from './voice/VoiceTxCard';
import { VoiceCategoryPicker } from './voice/VoiceCategoryPicker';
import { saveVoiceItems } from './voice/saveVoiceItems';
import { useVoiceInvest } from './voice/useVoiceInvest';
import { VoiceInvestPanel } from './voice/VoiceInvestPanel';
import { answerPending, type PendingAction } from './voice/answerPending';
import { NoAiKeyNotice } from './voice/NoAiKeyNotice';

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

  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [parsedResults, setParsedResults] = useState<ParsedVoiceItem[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savingBulk, setSavingBulk] = useState(false);
  const [showSuccessAnim, setShowSuccessAnim] = useState(false);
  const [showCategoryPickerIdx, setShowCategoryPickerIdx] = useState<number | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  // Depositar en una inversión por voz (voice/useVoiceInvest)
  const invest = useVoiceInvest({
    currency: profile?.currency, activeAccounts,
    stopListening: () => stopListening(), speakThenListen: (t) => speakThenListen(t),
    setErrorMsg, setTranscript: (t) => setTranscript(t),
    onSaved: () => setShowSuccessAnim(true),
    onDone: () => { if (onSuccessBulk) onSuccessBulk(); onClose(); },
  });
  const { investFlow, investments, answerInvest, goInvest, setInvestAccount } = invest;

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
      // El recibo cuenta en el límite del día apenas la IA lo lee bien (se guarde o no). No cuentan
      // las lecturas que fallan (cámaras malas, poca luz) ni "Otra foto" (hasta 3 por apertura).
      if (free) freeRetakesRef.current++;
      else if (me.uid) updateUserProfile(me.uid, { receiptUsage: { day: dayKeyNow(), count: used + 1 } }).catch(() => {});
      const nowUsed = free ? used : used + 1;
      setReceiptsLeft(isPremium(me.p) ? null : Math.max(0, limit - nowUsed));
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
        setParsedResults(answerPending(pendingAction, text, allCategories, localizeResults));
        setPendingAction(null);
        setTranscript('');
        return;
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
      const spokenMsg = await saveVoiceItems({ userId: user.uid, items: parsedResults, currency: profile?.currency, pendingCommitments,
                                               navigate: (url) => router.push(url) });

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
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 t-mono`}>
      {/* Backdrop (mientras la IA lee la foto: el fondo animado del tema) */}
      {receiptStatus === 'loading' ? <ReadingBackdrop /> : (
        <ModalBackdrop onClick={onClose} />
      )}

      <div 
        className={`voice-modal w-full max-w-md relative z-10 animate-fade-in-up p-6 glass-dropdown flex flex-col items-center text-center overflow-hidden rounded-3xl shadow-2xl t-edge t-sq t-deep t-up`}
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
          className={`absolute top-4 right-4 p-2 rounded-xl transition-colors text-text-muted hover:text-text-primary hover:bg-white/10 t-acc`}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="w-5 h-5 text-accent animate-pulse" />
          <h2 className={`font-bold text-lg text-text-primary font-syne t-acc t-mono`}>
            {tr('Asistente de Voz IA')}
          </h2>
        </div>

        {/* Selector de foto (sirve para la primera foto y para "Otra foto") */}
        <PhotoSourceSheet open={photoAsk} onClose={() => setPhotoAsk(false)}
                          onPick={(src) => { setPhotoAsk(false); openPhotoPicker(receiptInputRef.current, src); }} />
        <input ref={receiptInputRef} type="file" accept="image/*" multiple className="hidden"
               onChange={(e) => { const retake = retakeNextRef.current; retakeNextRef.current = false; const fs = Array.from(e.target.files || []).slice(0, 4); handleReceiptFile(fs.length > 1 ? fs : fs[0], retake); e.target.value = ''; }} />

        {!reviewing && (<>
        {!investFlow && <p className={`text-xs max-w-xs mb-4 text-text-muted t-muted`}>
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
            <span className={`text-xs font-bold animate-pulse text-accent t-acc`}>
              🎙️ {tr('Escuchando...')} {investFlow ? (investFlow.step === 'kind' ? tr('Di "CDT" o "la 1"') : investFlow.step === 'pick' ? tr('Di "la 2" o el nombre') : tr('Di "200 mil"')) : context === 'ingreso' ? tr('Di "Me pagaron 500 mil"') : context === 'deuda' ? tr('Di "Le presté 100 mil a Juan"') : context === 'gasto' ? tr('Di "Almuerzo 20 mil y tinto 3 mil"') : tr('Di "Estadísticas" o "Gasté 9000 en cerveza"')}
            </span>
          ) : transcript ? (
            <span className={`text-xs font-medium italic max-w-xs text-text-primary t-acc`}>
              "{transcript}"
            </span>
          ) : (
            <span className={`text-xs font-semibold text-text-muted t-muted`}>
              {tr('Toca el micrófono para hablar')}
            </span>
          )}
        </div>

        {investFlow && <VoiceInvestPanel invest={invest} accounts={accounts} activeAccounts={activeAccounts} />}

        {/* Gasto por foto del recibo */}
        {!investFlow && <button
          type="button"
          onClick={() => getAiKey() ? setPhotoAsk(true) : setReceiptStatus('no-key')}
          className={`mb-1 px-4 py-2 text-xs font-semibold flex items-center gap-2 border transition-colors rounded-xl border-glass-border text-text-primary hover:bg-white/10 t-sq t-line-40 t-acc t-mono t-up`}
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
                      className={`py-2.5 px-2 text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors disabled:opacity-60 ${isListening ? 'border-red-500/60 bg-red-500/15 text-red-400' : 'border-glass-border text-text-primary hover:bg-white/10 t-line-40 t-acc'} rounded-xl t-sq t-mono t-up`}>
                {isListening ? <MicOff className="w-4 h-4 animate-pulse" /> : correcting === 'ai' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4 text-accent" />}
                {isListening ? tr('Escuchando…') : correcting === 'ai' ? tr('Corrigiendo…') : canCorrect ? tr('Corregir con la voz') : tr('Dictar de nuevo')}
              </button>
              <button type="button"
                      onClick={() => { if (!getAiKey()) { setReceiptStatus('no-key'); return; } retakeNextRef.current = receiptStatus === 'done'; setPhotoAsk(true); }}
                      className={`py-2.5 px-2 text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors rounded-xl border-glass-border text-text-primary hover:bg-white/10 t-sq t-line-40 t-acc t-mono t-up`}>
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
        {receiptStatus === 'loading' && <ReadingTips />}
        {receiptStatus === 'no-key' && <NoAiKeyNotice onConnect={() => { onClose(); router.push('/configuracion#ia'); }} />}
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
                    ? tr(' Este era tu último recibo de hoy; mañana se renuevan.')
                    : (receiptsLeft === 1 ? tr(' Te queda 1 recibo hoy.') : tr(' Te quedan {n} recibos hoy.', { n: receiptsLeft })))}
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
                  className={`w-full p-3 text-left transition-all relative bg-white/5 border border-white/10 rounded-2xl t-tint t-line-40 t-mono`}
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
                    <VoiceCommandCard cmd={cmd} update={(k, v) => handleUpdateItem(idx, k, v)} onFocusField={stopListening} />
                  ) : res ? (
                    /* Renderizado de Transacciones Estándar */
                    <VoiceTxCard res={res} update={(k, v) => handleUpdateItem(idx, k, v)} hl={hl} onFocusField={stopListening}
                                 onPickCategory={() => { stopListening(); setShowCategoryPickerIdx(idx); }}
                                 match={abonoMatch(res)}
                                 onAbono={() => {
                                   const m = abonoMatch(res);
                                   if (!m) return;
                                   const when = res.date ? new Date(`${res.date}T${(res as any).time || '12:00'}:00`) : new Date();
                                   setAbono({ tx: m.entry.tx, index: m.entry.index, amount: res.amount || 0, when });
                                   handleRemoveResult(idx);
                                 }}
                                 onSend={user && !user.isAnonymous ? () => setSendIdx(idx) : undefined}
                                 fromReceipt={receiptStatus === 'done' && readKind === 'recibo'} currency={profile?.currency}
                                 payOptions={payOptions} pendingCommitments={pendingCommitments} transactions={transactions} allCategories={allCategories} />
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
              className={`w-full py-3.5 px-4 font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] bg-gradient-to-r from-accent to-accent-dim text-black rounded-xl shadow-lg shadow-accent/25 hover:opacity-90 font-syne t-edge t-cta t-acc t-mono t-up t-wide`}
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
            className={`w-full py-2.5 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 text-text-muted hover:text-text-primary t-muted t-mono`}
          >
            <Keyboard className="w-4 h-4" />
            <span>{tr('Cambiar a entrada manual con teclado')}</span>
          </button>
        </div>
      </div>
    </div>

    {/* Selector de categoría de la tarjeta */}
    {showCategoryPickerIdx !== null && (
      <VoiceCategoryPicker
        current={(() => { const r = parsedResults[showCategoryPickerIdx]; return r && !('kind' in r && r.kind === 'command') ? (r as ParsedVoiceResult).category : ''; })()}
        allCategories={allCategories} onFocusField={stopListening} onClose={() => setShowCategoryPickerIdx(null)}
        onPick={(label) => { handleUpdateItem(showCategoryPickerIdx, 'category', label); setShowCategoryPickerIdx(null); }} />
    )}
    {sendIdx !== null && (() => {
      const r = parsedResults[sendIdx] as any;
      if (!r) return null;
      const d = r.date || new Date().toLocaleDateString('en-CA');
      const [yy, mm, dd] = d.split('-').map(Number);
      const [hh, mi] = (r.time || new Date().toTimeString().slice(0, 5)).split(':').map(Number);
      return (
        <SendToFriendSheet money={(n) => formatCurrency(n, profile?.currency)} onClose={() => setSendIdx(null)}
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
