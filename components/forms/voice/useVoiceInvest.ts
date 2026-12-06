import { useState } from 'react';
import { useInvestments } from '@/hooks/useInvestments';
import { updateInvestment, type Account, type Investment, type InvestmentKind } from '@/lib/firestore';
import { KIND_INFO, depositPatch, kindOf } from '@/lib/investments';
import { INVEST_KIND_ORDER, detectInvestKind, pickOption, spokenAmount } from '@/lib/voiceInvest';
import { speakText } from '@/lib/voiceParser';
import { detectUserLocaleAndCurrency } from '@/lib/geoUtils';
import { triggerConfettiWithSynth } from '@/components/dashboard/PowerAnimation';
import { formatCurrency } from '@/lib/format';
import { tr } from '@/lib/i18n';

// Depositar en una inversión hablando: tipo (CDT, ahorro…) → cuál de ellas → cuánto → de qué cuenta sale.
// Cada paso se dice en voz alta y se escucha la respuesta; también se puede tocar la opción.
export function useVoiceInvest({ currency, activeAccounts, stopListening, speakThenListen, setErrorMsg, setTranscript, onSaved, onDone }: {
  currency?: string;
  activeAccounts: Account[];
  stopListening: () => void;
  speakThenListen: (text: string) => void;
  setErrorMsg: (msg: string | null) => void;
  setTranscript: (t: string) => void;
  onSaved: () => void;  // animación de éxito
  onDone: () => void;   // al terminar de hablar: refrescar y cerrar
}) {
  // Depositar en una inversión por voz: tipo (CDT, ahorro…) → cuál de ellas → cuánto → de qué cuenta sale
  type InvestFlow = { step: 'kind' | 'pick' | 'amount' | 'confirm'; kind: InvestmentKind | null; invId: string | null; amount: number | null };
  const [investFlow, setInvestFlow] = useState<InvestFlow | null>(null);
  const [investAccount, setInvestAccount] = useState<string | null | undefined>(undefined);
  const [investSaving, setInvestSaving] = useState(false);
  const { investments } = useInvestments();

  // ── Depositar en una inversión ──
  const activeInv = investments.filter(i => i.status !== 'cerrado' && i.id);
  const invName = (inv: Investment) => kindOf(inv) === 'cdt' ? `CDT ${inv.bank}` : inv.note ? `${inv.bank} · ${inv.note}` : inv.bank;
  const investKinds = INVEST_KIND_ORDER.filter(k => activeInv.some(i => kindOf(i) === k));
  const investOptions = (kind: InvestmentKind | null) => activeInv.filter(i => !kind || kindOf(i) === kind);
  const kindName = (k: InvestmentKind) => tr(KIND_INFO[k].short);
  const fmtMoney = (n: number) => formatCurrency(n, currency);
  const listText = (names: string[]) => names.map((n, i) => `${i + 1}, ${n}`).join('. ');
  const voiceLang = () => detectUserLocaleAndCurrency(currency).language;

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
      onSaved();
      triggerConfettiWithSynth(2.0);
      speakText(tr('Depósito guardado en {a}', { a: invName(inv) }), voiceLang(), () => {
        setTimeout(() => { onDone(); }, 400);
      });
    } catch (err) {
      console.error('Error guardando el depósito:', err);
      setErrorMsg(tr('Error al guardar. Intenta nuevamente.'));
    } finally {
      setInvestSaving(false);
    }
  };

  return {
    investFlow, setInvestFlow, investAccount, setInvestAccount, investSaving, investments,
    activeInv, invName, investKinds, investOptions, kindName, fmtMoney,
    goInvest, closeInvest, answerInvest, chooseInvest, saveInvest,
  };
}
