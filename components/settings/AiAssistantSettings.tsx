'use client';
import { tr } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Sparkles, Check, Unplug, ChevronDown, ChevronUp, PlayCircle, ExternalLink } from 'lucide-react';
import { AiConnectGuide } from './AiConnectGuide';
import { AI_CALLBACK_PATH, completeOpenRouterConnect, connectGemini, disconnectAi, disconnectGemini, getGeminiKey, getOpenRouterKey, startOpenRouterConnect } from '@/lib/aiAssist';

// Tarjeta de Configuración para conectar la IA gratuita (cuenta OpenRouter del propio usuario)
export function AiAssistantSettings({ open = true, onToggle }: { /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTechTheme?: boolean; open?: boolean; onToggle?: () => void }) {
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'error' | 'success'>('idle');
  const [showGuide, setShowGuide] = useState(false);
  // Gemini de Google con la llave gratuita de la persona (va primero; OpenRouter queda de respaldo)
  const [gemini, setGemini] = useState(false);
  const [geminiKey, setGeminiKey] = useState('');
  const [geminiStatus, setGeminiStatus] = useState<'idle' | 'checking' | 'error' | 'success'>('idle');
  const saveGemini = async () => {
    if (!geminiKey.trim()) return;
    setGeminiStatus('checking');
    const ok = await connectGemini(geminiKey).catch(() => false);
    setGemini(ok);
    setGeminiStatus(ok ? 'success' : 'error');
    if (ok) setGeminiKey('');
  };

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
              : tr('Gratis con tu misma cuenta de Gmail: abre Google AI Studio, toca «Create API key», copia la llave y pégala aquí.')}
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
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer"
                 className="w-full py-2 text-xs font-semibold flex items-center justify-center gap-2 border border-glass-border text-text-primary hover:bg-white/5 rounded-xl t-sq t-mono t-up">
                <ExternalLink className="w-3.5 h-3.5 text-accent" /> {tr('Abrir Google AI Studio')}
              </a>
              <div className="flex gap-2">
                <input value={geminiKey} onChange={e => { setGeminiKey(e.target.value); setGeminiStatus('idle'); }}
                       placeholder={tr('Pega aquí tu llave')} autoComplete="off" spellCheck={false} aria-label={tr('Llave de Gemini')}
                       className="flex-1 min-w-0 px-3 py-2 text-xs bg-transparent border border-glass-border rounded-xl text-text-primary placeholder:text-text-muted t-sq" />
                <button type="button" onClick={saveGemini} disabled={!geminiKey.trim() || geminiStatus === 'checking'}
                        className="shrink-0 px-3 py-2 text-xs font-bold bg-accent/15 border border-accent text-accent hover:bg-accent/25 disabled:opacity-50 rounded-xl t-sq t-mono t-up">
                  {geminiStatus === 'checking' ? tr('Probando…') : tr('Guardar')}
                </button>
              </div>
            </>
          )}
          {geminiStatus === 'success' && <p className="text-[11px] text-emerald-400">{tr('Listo: Gemini quedó conectado.')}</p>}
          {geminiStatus === 'error' && <p className="text-[11px] text-red-400">{tr('Esa llave no funcionó. Revisa que la copiaste completa.')}</p>}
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
