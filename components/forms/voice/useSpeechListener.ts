import { useEffect, useRef, useState } from 'react';
import { MAX_LISTEN_MS, SILENCE_MS, transcriptFromEvent } from '@/lib/speechInput';
import { speakText, appSpeechLocale } from '@/lib/voiceParser';
import { detectUserLocaleAndCurrency } from '@/lib/geoUtils';
import { tr } from '@/lib/i18n';

// Micrófono del asistente: escuchar (con cierre por silencio), hablar y luego escuchar, y apagar.
// onBeforeStart limpia lo que la ventana necesite cada vez que se enciende el micrófono.
export function useSpeechListener({ currency, setErrorMsg, onBeforeStart }: {
  currency?: string;
  setErrorMsg: (msg: string | null) => void;
  onBeforeStart: () => void;
}) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const recognitionRef = useRef<any>(null);
  // FLOWI habla y al terminar enciende el micrófono. Si la persona la interrumpe tocando el micrófono,
  // callarla también cuenta como "terminó de hablar": sin este turno se encendía un segundo micrófono
  // encima del primero y en Android quedaba encendido pero sordo (había que tocarlo otra vez).
  const listenTokenRef = useRef(0);

  // Iniciar reconocimiento de voz de forma dinámica
  const startListening = () => {
    listenTokenRef.current++;
    // Interrupción INMEDIATA de cualquier voz parlante de FLOWI al encender el micrófono
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }

    setTranscript('');
    onBeforeStart();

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

    const locale = detectUserLocaleAndCurrency(currency);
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
    speakText(text, lang || detectUserLocaleAndCurrency(currency).language, () => {
      if (listenTokenRef.current === token) startListening();
    });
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

  // Al cerrar la ventana: callar a FLOWI y soltar el micrófono
  useEffect(() => () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch (e) {}
    }
  }, []);

  return { isListening, transcript, setTranscript, startListening, stopListening, speakThenListen };
}
