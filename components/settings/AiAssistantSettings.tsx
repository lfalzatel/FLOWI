'use client';
import { tr } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Sparkles, Check, Unplug, ChevronDown, ChevronUp, PlayCircle, ExternalLink, ClipboardPaste } from 'lucide-react';
import { AiConnectGuide } from './AiConnectGuide';
import { GeminiConnectGuide } from './GeminiConnectGuide';
import { AI_CALLBACK_PATH, completeOpenRouterConnect, connectGemini, disconnectAi, disconnectGemini, getGeminiKey, getOpenRouterKey, startOpenRouterConnect } from '@/lib/aiAssist';

// Llave de Gemini copiada en el portapapeles: las de antes empiezan por "AIza", las nuevas por "AQ."
const GEMINI_KEY_RE = /(AIza[\w-]{30,}|AQ\.[\w.-]{20,})/;
const GEMINI_PENDING = 'flowi_gemini_pending'; // la persona fue a Google a crear la llave y todavía no vuelve
async function keyFromClipboard(): Promise<string | null> {
  try { return (await navigator.clipboard.readText()).match(GEMINI_KEY_RE)?.[1] || null; } catch { return null; }
}

// Tarjeta de Configuración para conectar la IA gratuita (cuenta OpenRouter del propio usuario)
export function AiAssistantSettings({ open = true, onToggle }: { /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTechTheme?: boolean; open?: boolean; onToggle?: () => void }) {
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'error' | 'success'>('idle');
  const [showGuide, setShowGuide] = useState(false);
  // Gemini de Google con la llave gratuita de la persona (va primero; OpenRouter queda de respaldo)
  const [gemini, setGemini] = useState(false);
  const [geminiKey, setGeminiKey] = useState('');
  const [geminiStatus, setGeminiStatus] = useState<'idle' | 'checking' | 'error' | 'success'>('idle');
  // Al volver de Google con la llave copiada: se ofrece pegarla con un toque (o se pega sola si el
  // celular ya dio permiso para leer lo copiado)
  const [waitingPaste, setWaitingPaste] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [showGeminiGuide, setShowGeminiGuide] = useState(false);
  const saveGemini = async (raw = geminiKey) => {
    if (!raw.trim()) return false;
    setGeminiStatus('checking');
    const ok = await connectGemini(raw).catch(() => false);
    setGemini(ok);
    setGeminiStatus(ok ? 'success' : 'error');
    if (ok) {
      setGeminiKey('');
      setWaitingPaste(false);
      try { localStorage.removeItem(GEMINI_PENDING); } catch {}
    }
    return ok;
  };
  const pasteGemini = async () => {
    const key = await keyFromClipboard();
    if (!key) { setGeminiStatus('error'); setShowManual(true); return; }
    // La llave no se deja en el portapapeles, donde otra app la podría leer
    if (await saveGemini(key)) navigator.clipboard.writeText('').catch(() => {});
  };
  const goCreateKey = () => {
    try { localStorage.setItem(GEMINI_PENDING, '1'); } catch {}
    setGeminiStatus('idle');
    window.open('https://aistudio.google.com/apikey', '_blank', 'noopener');
  };
  useEffect(() => {
    const onBack = async () => {
      if (document.visibilityState !== 'visible') return;
      let pending = false;
      try { pending = localStorage.getItem(GEMINI_PENDING) === '1'; } catch {}
      if (!pending || getGeminiKey()) return;
      setWaitingPaste(true);
      const perm = await (navigator.permissions?.query({ name: 'clipboard-read' as PermissionName }).catch(() => null));
      if (perm?.state === 'granted') {
        const key = await keyFromClipboard();
        if (key) saveGemini(key);
      }
    };
    onBack();
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    return () => { document.removeEventListener('visibilitychange', onBack); window.removeEventListener('focus', onBack); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const STEPS = [
    tr('Toca «Conectar Gemini gratis»: se abre Google con tu cuenta del celular.'),
    tr('Allá toca «Crear clave de API» y después «Copiar clave».'),
    tr('Vuelve a FLOWI y toca «Pegar la llave copiada». ¡Listo!'),
  ];

  useEffect(() => {
    setConnected(!!getOpenRouterKey());
    setGemini(!!getGeminiKey());
    // Regreso desde OpenRouter con ?code=...
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (!code) return;
    window.history.replaceState(null, '', AI_CALLBACK_PATH);
    setStatus('connecting');
    completeOpenRouterConnect(code)
      .then(ok => {
        setConnected(ok);
        setStatus(ok ? 'success' : 'error');
      })
      .catch(() => setStatus('error'));
  }, []);

  const handleDisconnect = () => {
    disconnectAi();
    setConnected(false);
    setStatus('idle');
  };

  const mono = 't-mono';

  return (
    <section id="ia" data-tour="cfg-ia" className="space-y-3 scroll-mt-20">
      {onToggle ? (
        <button onClick={onToggle} className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}>
          <h2 className={`font-syne font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Asistente de voz con IA')}</h2>
          {open ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
        </button>
      ) : (
      <h2 className={`font-syne font-semibold text-sm text-text-secondary ml-2 t-syne t-mono t-hi2 t-bold t-up t-wide t-flush t-bb`}>
        {tr('Asistente de voz con IA')}
      </h2>
      )}
      {(!onToggle || open) && (
      <div className={`p-4 space-y-3 glass-card rounded-2xl t-panel`}>
        <div className="flex items-start gap-3">
          <div className={`w-8 h-8 shrink-0 flex items-center justify-center rounded-xl bg-accent/10 t-soft`}>
            <Sparkles className="w-4 h-4 text-accent" />
          </div>
          <div className={`text-left ${mono}`}>
            <p className="text-sm font-medium text-text-primary normal-case">
              {connected ? tr('IA conectada') : tr('Mejora el dictado con IA gratis (opcional)')}
            </p>
            <p className="text-[11px] text-text-muted normal-case leading-relaxed mt-0.5">
              {connected
                ? tr('Cuando el asistente no entienda una frase, la consultará con modelos gratuitos usando tu cuenta de OpenRouter. Siempre podrás revisar antes de guardar. Es gratis: FLOWI solo usa modelos gratuitos y nunca te pedirá pagar por esto.')
                : tr('Conecta tu cuenta gratuita de OpenRouter (puedes crearla con Google en un minuto). Es gratis hoy y después de configurarla: solo se usan modelos gratuitos y la conexión queda guardada solo en este dispositivo.')}
            </p>
          </div>
        </div>

        {status === 'connecting' && <p className={`text-[11px] text-text-secondary ${mono}`}>{tr('Conectando…')}</p>}
        {status === 'success' && <p className={`text-[11px] text-emerald-400 ${mono}`}>{tr('Listo: tu IA quedó conectada.')}</p>}
        {status === 'error' && <p className={`text-[11px] text-red-400 ${mono}`}>{tr('No se pudo conectar. Inténtalo de nuevo.')}</p>}

        {connected ? (
          <div className="flex items-center justify-between gap-2">
            <span className={`flex items-center gap-1.5 text-[11px] text-emerald-400 ${mono}`}>
              <Check className="w-3.5 h-3.5" /> {tr('Activa en este dispositivo')}
            </span>
            <button
              type="button"
              onClick={handleDisconnect}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold border border-glass-border text-text-secondary hover:text-text-primary rounded-lg t-sq t-mono`}
            >
              <Unplug className="w-3.5 h-3.5" /> {tr('Desconectar')}
            </button>
          </div>
        ) : (
          <>
          <button data-tour="set-ia-conectar"
            type="button"
            onClick={() => startOpenRouterConnect()}
            className={`w-full py-2.5 text-sm font-bold bg-accent/15 border border-accent text-accent hover:bg-accent/25 transition-colors rounded-xl t-sq t-mono t-up t-wide`}
          >
            {tr('Conectar IA gratis')}
          </button>
          <p className={`text-[10px] text-text-muted normal-case leading-relaxed ${mono}`}>
            {tr('Si OpenRouter te pide una tarjeta, no la pongas: baja y toca "Later" o "Skip". Sin tarjeta no hay forma de que te cobren.')}
          </p>
          </>
        )}
        <button data-tour="set-ia-guia"
          type="button"
          onClick={() => setShowGuide(true)}
          className={`w-full py-2.5 text-sm font-semibold flex items-center justify-center gap-2 border border-glass-border text-text-primary hover:bg-white/5 transition-colors rounded-xl t-sq t-mono t-up t-wide t-xs`}
        >
          <PlayCircle className="w-4 h-4 text-accent" /> {connected ? tr('Ver el paso a paso con voz') : tr('¿Cómo se conecta? Ver paso a paso con voz')}
        </button>
        {showGuide && <AiConnectGuide onClose={() => setShowGuide(false)} />}

        {/* Gemini de Google: llave gratuita de Google AI Studio */}
        <div className={`pt-3 mt-1 border-t border-glass-border space-y-2 ${mono}`}>
          <p className="text-sm font-medium text-text-primary normal-case">
            {gemini ? tr('Gemini de Google conectado') : tr('Gemini de Google (recomendado para recibos)')}
          </p>
          <p className="text-[11px] text-text-muted normal-case leading-relaxed">
            {gemini
              ? tr('FLOWI le pregunta primero a Gemini; si no responde, usa OpenRouter y, para los recibos, el lector del celular.')
              : tr('Gratis, con tu misma cuenta de Google y en 3 toques. Lee los recibos completos, con cada producto.')}
          </p>
          {gemini ? (
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                <Check className="w-3.5 h-3.5" /> {tr('Activa en este dispositivo')}
              </span>
              <button type="button" onClick={() => { disconnectGemini(); setGemini(false); setGeminiStatus('idle'); }}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold border border-glass-border text-text-secondary hover:text-text-primary rounded-lg t-sq t-mono">
                <Unplug className="w-3.5 h-3.5" /> {tr('Desconectar')}
              </button>
            </div>
          ) : (
            <>
              <ol className="space-y-1.5">
                {STEPS.map((step, i) => (
                  <li key={i} className="flex gap-2 text-[11px] text-text-secondary normal-case leading-snug">
                    <span className="shrink-0 w-5 h-5 rounded-full grid place-items-center text-[10px] font-bold bg-accent/15 text-accent">{i + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              {waitingPaste ? (
                <button type="button" onClick={pasteGemini} disabled={geminiStatus === 'checking'}
                        className="w-full py-2.5 text-sm font-bold flex items-center justify-center gap-2 bg-accent/15 border border-accent text-accent hover:bg-accent/25 disabled:opacity-50 rounded-xl t-sq t-mono t-up">
                  <ClipboardPaste className="w-4 h-4" /> {geminiStatus === 'checking' ? tr('Probando…') : tr('Pegar la llave copiada')}
                </button>
              ) : null}
              <button type="button" onClick={goCreateKey}
                      className={`w-full py-2.5 text-sm font-bold flex items-center justify-center gap-2 rounded-xl t-sq t-mono t-up ${waitingPaste ? 'border border-glass-border text-text-primary hover:bg-white/5' : 'bg-accent/15 border border-accent text-accent hover:bg-accent/25'}`}>
                <ExternalLink className="w-4 h-4" /> {waitingPaste ? tr('Abrir Google otra vez') : tr('Conectar Gemini gratis')}
              </button>
              <button type="button" onClick={() => setShowGeminiGuide(true)}
                      className="w-full py-2.5 text-sm font-semibold flex items-center justify-center gap-2 border border-glass-border text-text-primary hover:bg-white/5 transition-colors rounded-xl t-sq t-mono t-up t-wide t-xs">
                <PlayCircle className="w-4 h-4 text-accent" /> {tr('Ver el paso a paso con fotos')}
              </button>
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => setShowManual(v => !v)} className="text-[11px] text-text-muted underline">
                  {tr('Pegarla yo mismo')}
                </button>
              </div>
              {showManual && (
                <div className="flex gap-2">
                  <input value={geminiKey} onChange={e => { setGeminiKey(e.target.value); setGeminiStatus('idle'); }}
                         placeholder={tr('Pega aquí tu llave')} autoComplete="off" spellCheck={false} aria-label={tr('Llave de Gemini')}
                         className="flex-1 min-w-0 px-3 py-2 text-xs bg-transparent border border-glass-border rounded-xl text-text-primary placeholder:text-text-muted t-sq" />
                  <button type="button" onClick={() => saveGemini()} disabled={!geminiKey.trim() || geminiStatus === 'checking'}
                          className="shrink-0 px-3 py-2 text-xs font-bold bg-accent/15 border border-accent text-accent hover:bg-accent/25 disabled:opacity-50 rounded-xl t-sq t-mono t-up">
                    {geminiStatus === 'checking' ? tr('Probando…') : tr('Guardar')}
                  </button>
                </div>
              )}
            </>
          )}
          {showGeminiGuide && <GeminiConnectGuide onClose={() => setShowGeminiGuide(false)} onStart={goCreateKey} />}
          {geminiStatus === 'success' && <p className="text-[11px] text-emerald-400">{tr('Listo: Gemini quedó conectado.')}</p>}
          {geminiStatus === 'error' && <p className="text-[11px] text-red-400">{tr('No encontré una llave que funcione. En Google toca «Copiar clave» y vuelve a intentarlo.')}</p>}
          <p className="text-[10px] text-text-muted normal-case leading-relaxed">
            {tr('Privacidad: en el plan gratis de Gemini, Google puede usar lo que le envías (frases y fotos) para mejorar sus productos. La llave queda guardada solo en este dispositivo.')}
          </p>
        </div>

        <p className={`text-[10px] text-text-muted normal-case leading-relaxed ${mono}`}>
          {tr('Privacidad: al usar la IA, la frase dictada se envía al modelo gratuito elegido por OpenRouter, que podría usarla para mejorar sus servicios. Si no la conectas, todo se procesa en tu dispositivo.')}
        </p>
      </div>
      )}
    </section>
  );
}
