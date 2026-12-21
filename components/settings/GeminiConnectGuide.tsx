'use client';
import { pickAppVoice, appSpeechLang, appSpeechLocale } from '@/lib/voiceParser';
import { tr, lazyT } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Volume2, VolumeX, X } from 'lucide-react';
import { speechText } from '@/lib/speech';
import { Sheet } from '@/components/ui';

// Paso a paso para conectar Gemini, con capturas reales del celular (en /public/guia-gemini, con los
// datos personales tapados) y la voz del navegador. Si Google cambia sus pantallas, hay que retomarlas.

interface GuideStep { img: string; title: string; text: string; tip?: string }

const STEPS: GuideStep[] = lazyT(() => ([
  { img: '1', title: tr('1. Toca «Conectar Gemini gratis»'),
    text: tr('Está aquí mismo, en FLOWI. Se abre la página de Google con la cuenta de tu celular. Si es tu primera vez, Google puede pedirte que aceptes sus condiciones.') },
  { img: '2', title: tr('2. Toca «Crear clave de API»'),
    text: tr('Es el botón de arriba a la derecha. Si ya tienes llaves creadas no importa: crea una nueva para FLOWI.') },
  { img: '3', title: tr('3. Toca «Crear clave»'),
    text: tr('Puedes dejar el nombre como viene. En proyecto deja el que aparece, o escoge uno solo para FLOWI si tienes varios.'),
    tip: tr('El proyecto no importa: todos son gratis') },
  { img: '3b', title: tr('¿No aparece ningún proyecto?'),
    text: tr('Toca la lista de proyectos, después «Crear proyecto», ponle el nombre FLOWI y vuelve a tocar «Crear clave».') },
  { img: '4', title: tr('4. Copia la llave'),
    text: tr('Aparece tu llave nueva. Toca el botón de copiar que está a la derecha de la llave. No se la muestres ni se la envíes a nadie.'),
    tip: tr('Botón de copiar, junto a la llave') },
  { img: '5', title: tr('5. Vuelve a FLOWI y pégala'),
    text: tr('Regresa a FLOWI y toca «Pegar la llave copiada». Si el celular te pide permiso para pegar, toca Permitir.') },
  { img: '6', title: tr('6. ¡Listo!'),
    text: tr('Verás «Gemini quedó conectado». Desde ahí FLOWI lee tus recibos y fotos con Gemini, gratis. La llave queda guardada solo en este celular.') },
]));

const VOICE_KEY = 'flowi_ai_guide_voice';

export function GeminiConnectGuide({ onClose, onStart }: { onClose: () => void; onStart: () => void }) {
  const [i, setI] = useState(0);
  const [voice, setVoice] = useState(() => { try { return localStorage.getItem(VOICE_KEY) !== 'false'; } catch { return true; } });
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  // Lee cada paso en voz alta
  useEffect(() => {
    if (!canSpeak) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    if (!voice) return;
    const speak = () => {
      const u = new SpeechSynthesisUtterance(speechText(`${step.title.replace(/^\d+\.\s*/, '')}. ${step.text}`, appSpeechLang()));
      const v = pickAppVoice();
      if (v) u.voice = v;
      u.lang = v?.lang || appSpeechLocale();
      u.rate = 1;
      synth.speak(u);
    };
    if (synth.getVoices().length) speak();
    else synth.addEventListener('voiceschanged', speak, { once: true });
    return () => synth.cancel();
  }, [i, voice, canSpeak]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (canSpeak) window.speechSynthesis.cancel(); }, [canSpeak]);

  const toggleVoice = () => {
    const next = !voice;
    setVoice(next);
    try { localStorage.setItem(VOICE_KEY, String(next)); } catch { /* sin almacenamiento */ }
  };

  const start = () => {
    if (canSpeak) window.speechSynthesis.cancel();
    onClose();
    onStart();
  };

  const btn = 'rounded-xl text-sm t-sq t-mono t-up t-xs t-wide';
  return (
    <Sheet variant="dialog" onClose={onClose} z={120}>
        <div className="flex items-center justify-between mb-3">
          <span className="text-[10px] uppercase tracking-wider text-text-muted">{tr('Paso')} {i + 1} / {STEPS.length}</span>
          <div className="flex items-center gap-1">
            {canSpeak && (
              <button type="button" onClick={toggleVoice} aria-label={voice ? tr('Silenciar voz') : tr('Activar voz')}
                      className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-white/10">
                {voice ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            )}
            <button type="button" onClick={onClose} aria-label={tr('Cerrar la guía')} className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-white/10">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/guia-gemini/${step.img}.webp`} alt={step.title} width={700} height={500}
             className="w-full h-auto max-h-[42vh] object-contain rounded-xl border border-glass-border bg-black/40 mb-3" />
        <h3 className="text-base font-bold text-text-primary mb-1.5 t-wide t-syne t-up">{step.title}</h3>
        <p className="text-sm text-text-secondary leading-relaxed">{step.text}</p>
        {step.tip && (
          <p className="mt-3 inline-block text-xs font-bold px-2.5 py-1 bg-accent/15 text-accent border border-accent/40 rounded-full t-sq">{step.tip}</p>
        )}

        <div className="flex justify-center gap-1.5 my-4" aria-hidden="true">
          {STEPS.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? 'w-5 bg-accent' : 'w-1.5 bg-white/20'}`} />)}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}
                  className={`py-3 font-semibold border border-glass-border text-text-secondary disabled:opacity-40 flex items-center justify-center gap-1 ${btn}`}>
            <ChevronLeft className="w-4 h-4" /> {tr('Atrás')}
          </button>
          {last ? (
            <button type="button" onClick={start} className={`py-3 font-bold t-cta t-on-accent ${btn}`}>
              {tr('Conectar ahora')}
            </button>
          ) : (
            <button type="button" onClick={() => setI(i + 1)}
                    className={`py-3 font-bold flex items-center justify-center gap-1 t-cta t-on-accent ${btn}`}>
              {tr('Siguiente')} <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
        {/* Precarga la imagen siguiente para que no tarde al avanzar */}
        {!last && <link rel="prefetch" href={`/guia-gemini/${STEPS[i + 1].img}.webp`} />}
    </Sheet>
  );
}
