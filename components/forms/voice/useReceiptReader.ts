import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { useAuth } from '@/hooks/useAuth';
import type { useCategories } from '@/hooks/useCategories';
import { updateUserProfile, type Transaction } from '@/lib/firestore';
import { auth, db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { dayKeyNow, isPremium, receiptsDailyLimit, receiptsUsed, showLimit } from '@/lib/plans';
import { readReceiptWithAi, type AiWhy } from '@/lib/aiAssist';
import { normalizeText } from '@/lib/categories';
import { VoiceDraft, clearDraft, clearReceiptPhotos, saveDraft, saveReceiptPhotos } from '@/lib/drafts';
import type { ParsedVoiceItem } from '@/lib/voiceParser';
import { currentLocale, tr } from '@/lib/i18n';
import { compressReceiptPhoto } from '@/lib/receiptPhoto';

type Auth = ReturnType<typeof useAuth>;

// Por qué no leyó la IA: sin conectar (why vacío) o conectada pero falló, y la razón
export function aiWhyText(why: AiWhy | null): string {
  if (!why) return tr('Gemini no está conectado en este celular.');
  const ia = { ia: why.ia };
  switch (why.kind) {
    case 'quota': return tr('{ia} está conectado, pero llegó al límite gratis por ahora. Prueba más tarde.', ia);
    case 'bad-key': return tr('{ia} no aceptó tu llave: vuelve a conectarlo.', ia);
    case 'busy': return tr('{ia} está conectado, pero está ocupado ahora. Prueba en un minuto.', ia);
    case 'timeout': return tr('{ia} está conectado, pero se demoró demasiado.', ia);
    case 'network': return tr('{ia} está conectado, pero falló la conexión a internet.', ia);
    case 'unreadable': return tr('{ia} está conectado, pero no entendió la foto.', ia);
    case 'no-model': return tr('{ia} está conectado, pero ahora no tiene un modelo gratis que lea fotos.', ia);
    default: return tr('{ia} está conectado, pero no pudo leer la foto.', ia);
  }
}

// Gasto por foto del recibo (o pantallazo de movimientos del banco) leído con la IA gratuita:
// límite de recibos del día, "Otra foto" gratis, borrador por si la app se recarga y avisos de error.
export function useReceiptReader({ user, profile, allCategories, payOptions, transactions, parsedResults, setParsedResults, beforeRead }: {
  user: Auth['user'];
  profile: Auth['profile'];
  allCategories: ReturnType<typeof useCategories>['allCategories'];
  payOptions: string[];
  transactions: Transaction[];
  parsedResults: ParsedVoiceItem[];
  setParsedResults: Dispatch<SetStateAction<ParsedVoiceItem[]>>;
  beforeRead: () => void; // apagar el micrófono y limpiar lo dictado
}) {
  // Captura de movimientos del banco (varios a la vez) en vez de un recibo
  const [readKind, setReadKind] = useState<'recibo' | 'movimientos'>('recibo');
  // Gasto por foto del recibo (usa la misma IA gratuita, con un modelo que lee imágenes)
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const [photoAsk, setPhotoAsk] = useState(false); // ¿cámara o galería?
  const [receiptStatus, setReceiptStatus] = useState<'idle' | 'loading' | 'done' | 'no-key' | 'error'>('idle');
  const [receiptError, setReceiptError] = useState('');
  // Recibos que le quedan hoy (plan gratis); null = no mostrar
  const [receiptsLeft, setReceiptsLeft] = useState<number | null>(null);
  // Leído con el lector del celular (sin IA): total, fecha, comercio y, si se reconocen, productos
  const [readOffline, setReadOffline] = useState(false);
  const [aiWhy, setAiWhy] = useState<AiWhy | null>(null); // por qué no leyó la IA; null = no hay ninguna conectada
  // Foto del recibo achicada para guardarla con el gasto (solo recibos, no pantallazos del banco)
  const [receiptPhoto, setReceiptPhoto] = useState<string | null>(null);
  const [keepPhoto, setKeepPhoto] = useState(true);
  // Borrador de lo leído con IA: se guarda mientras se revisa y se borra al cerrar la ventana
  // (si la app se recarga, la ventana no alcanza a cerrarse y se puede recuperar al volver)
  useEffect(() => {
    if (receiptStatus === 'done' && parsedResults.length) saveDraft<VoiceDraft>('voice', { results: parsedResults, readKind });
  }, [receiptStatus, parsedResults, readKind]);
  useEffect(() => () => { clearDraft('voice'); clearReceiptPhotos().catch(() => {}); }, []);
  // "Otra foto" sobre un recibo ya leído no gasta otro recibo (hasta 3 veces por apertura)
  const retakeNextRef = useRef(false);
  const freeRetakesRef = useRef(0);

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
    beforeRead();
    setParsedResults([]);
    setReceiptPhoto(null);
    setReceiptStatus('loading');
    const firstFile = Array.isArray(file) ? file[0] : file;
    const photoP = compressReceiptPhoto(firstFile).catch(() => null);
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
      const kind = read.results.length > 1 || read.result.rawText === 'Movimientos del banco' ? 'movimientos' : 'recibo';
      setReadKind(kind);
      setReadOffline(!!read.offline);
      setAiWhy(read.why || null);
      if (kind === 'recibo') setReceiptPhoto(await photoP);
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
      read.why && (read.why.kind === 'quota' || read.why.kind === 'bad-key') ? aiWhyText(read.why)
      : read.reason === 'unreadable' ? tr('No pude leer el total en la foto. Prueba con más luz, el recibo derecho y completo en la imagen.')
      : read.reason === 'no-model' ? tr('Ahora no hay un modelo gratuito que lea imágenes. Inténtalo más tarde.')
      : read.reason === 'timeout' ? tr('La IA gratuita está lenta ahora y no alcanzó a leerlo. Inténtalo otra vez en un momento, o díctalo.')
      : read.reason === 'busy' ? tr('La IA gratuita está ocupada en este momento. Inténtalo en un minuto, o díctalo.')
      : tr('No pude conectar con la IA. Revisa tu conexión e inténtalo de nuevo.')
    );
  };

  return { readKind, setReadKind, receiptStatus, setReceiptStatus, receiptError, receiptsLeft, readOffline, aiWhy, photoAsk, setPhotoAsk,
           receiptInputRef, retakeNextRef, handleReceiptFile, receiptPhoto, keepPhoto, setKeepPhoto };
}
