'use client';
import { useEffect, useState } from 'react';
import { Sparkles, ChevronRight, ChevronDown, ChevronUp, Volume2, Music } from 'lucide-react';
import { useThemeKind } from '@/components/ui';
import { tr, trTech } from '@/lib/i18n';
import { ManageSoundModal, SoundActionType } from '@/components/forms/ManageSoundModal';
import { AnimationTesters } from '@/components/settings/AnimationTesters';
import { getSoundName } from '@/components/settings/soundNames';

type SoundKey = Exclude<SoundActionType, 'notification'>;
// Sonido de cada acción: clave en localStorage y el que trae por defecto
const SOUND_SLOTS: Record<SoundKey, { key: string; def: string }> = {
  ingreso: { key: 'sound_ingreso', def: 'synth' },
  gasto: { key: 'sound_gasto', def: 'synth' },
  edicion: { key: 'sound_edicion', def: 'synth' },
  eliminacion: { key: 'sound_eliminacion', def: 'synth' },
  ui_nav: { key: 'sound_ui_nav', def: 'pop' },
  particles: { key: 'sound_particles', def: 'crystal' },
};
// Interruptores de animación y voz (localStorage: encendidos salvo que digan 'false')
const ANIM_KEYS = { card: 'anim_card_enabled', confetti: 'anim_confetti_enabled', burst: 'anim_burst_enabled', speech: 'sound_speech_enabled' } as const;
type AnimKey = keyof typeof ANIM_KEYS;

// Configuración → Sonidos y animaciones: probadores, sonido por acción, navegación y animaciones/voz
export function SoundsSection({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { isTech: isTechTheme } = useThemeKind(); // solo para los textos tech
  const [sounds, setSounds] = useState<Record<SoundKey, string>>(() =>
    Object.fromEntries(Object.entries(SOUND_SLOTS).map(([k, v]) => [k, v.def])) as Record<SoundKey, string>);
  const [anims, setAnims] = useState<Record<AnimKey, boolean>>({ card: true, confetti: true, burst: true, speech: true });
  const [modal, setModal] = useState<SoundKey | null>(null);
  const [openSoundSubSections, setOpenSoundSubSections] = useState({ acciones: true, navegacion: false, animaciones: false });
  const toggleSoundSubSection = (key: keyof typeof openSoundSubSections) => setOpenSoundSubSections(prev => ({ ...prev, [key]: !prev[key] }));

  useEffect(() => {
    setSounds(Object.fromEntries(Object.entries(SOUND_SLOTS).map(([k, v]) => [k, localStorage.getItem(v.key) || v.def])) as Record<SoundKey, string>);
    setAnims(Object.fromEntries(Object.entries(ANIM_KEYS).map(([k, key]) => [k, localStorage.getItem(key) !== 'false'])) as Record<AnimKey, boolean>);
  }, []);

  const selectSound = (k: SoundKey, val: string) => { setSounds(p => ({ ...p, [k]: val })); localStorage.setItem(SOUND_SLOTS[k].key, val); };
  const toggleAnim = (k: AnimKey) => setAnims(p => { const v = !p[k]; localStorage.setItem(ANIM_KEYS[k], String(v)); return { ...p, [k]: v }; });

  // Nombres que usa el diseño de abajo
  const { ingreso: soundIngreso, gasto: soundGasto, edicion: soundEdicion, eliminacion: soundEliminacion, ui_nav: soundUINav, particles: soundParticles } = sounds;
  const { card: animCardEnabled, confetti: animConfettiEnabled, burst: animBurstEnabled, speech: soundSpeechEnabled } = anims;
  const toggleAnimCard = () => toggleAnim('card');
  const toggleAnimConfetti = () => toggleAnim('confetti');
  const toggleAnimBurst = () => toggleAnim('burst');
  const toggleSoundSpeech = () => toggleAnim('speech');
  const setSoundModalAction = (k: SoundKey) => setModal(k);

  return (
    <>
        {/* 1.8 SECCIÓN DEDICADA: Sonidos y Animaciones (Organizada en Acordeones) */}
        <section className="space-y-3" data-tour="cfg-sonidos">
          <button 
            onClick={onToggle}
            className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
          >
            <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Sonidos y Animaciones')}</h2>
            {open ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
          </button>

          {open && (
            <div className="space-y-3 animate-fade-in">
              {/* Todos los probadores de animaciones (antes al final de Servicios) */}
              <AnimationTesters />
              {/* ACORDEÓN 1: Sonidos por Acción */}
              <div className={`overflow-hidden border transition-all ${
                'glass-card rounded-2xl t-sq t-flat'
              }`}>
                <button data-tour="set-son-acciones" 
                  onClick={() => toggleSoundSubSection('acciones')}
                  className={`w-full flex items-center justify-between p-4 text-left transition-colors ${
                    openSoundSubSections.acciones ? 'bg-glass border-b border-glass-border' : 'hover:bg-glass'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-emerald-500/10 t-sq`}>
                      <Music className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div>
                      <p className={`text-sm font-bold t-title t-mono`}>{tr('Sonidos por Acción')}</p>
                      <p className={`text-[10px] text-text-muted t-mono t-muted`}>{tr('Ingresos, Gastos, Ediciones y Eliminaciones')}</p>
                    </div>
                  </div>
                  {openSoundSubSections.acciones ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
                </button>

                {openSoundSubSections.acciones && (
                  <div className="divide-y divide-glass-border bg-glass">
                    <button 
                      onClick={() => setSoundModalAction('ingreso')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-glass transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-emerald-400 t-mono t-up`}>{tr('Ingresos y Abonos')}</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundIngreso)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>

                    <button 
                      onClick={() => setSoundModalAction('gasto')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-glass transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-rose-400 t-mono t-up`}>{tr('Gastos')}</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundGasto)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>

                    <button 
                      onClick={() => setSoundModalAction('edicion')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-glass transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-purple-400 t-mono t-up`}>{tr('Ediciones')}</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundEdicion)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>

                    <button 
                      onClick={() => setSoundModalAction('eliminacion')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-glass transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-red-400 t-mono t-up`}>{tr('Eliminaciones')}</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundEliminacion)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>
                  </div>
                )}
              </div>

              {/* ACORDEÓN 2: Navegación y Efectos Auditivos */}
              <div className={`overflow-hidden border transition-all ${
                'glass-card rounded-2xl t-sq t-flat'
              }`}>
                <button data-tour="set-son-nav" 
                  onClick={() => toggleSoundSubSection('navegacion')}
                  className={`w-full flex items-center justify-between p-4 text-left transition-colors ${
                    openSoundSubSections.navegacion ? 'bg-glass border-b border-glass-border' : 'hover:bg-glass'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-cyan-500/10 t-sq`}>
                      <Volume2 className="w-4 h-4 text-cyan-400" />
                    </div>
                    <div>
                      <p className={`text-sm font-bold t-title t-mono`}>{tr('Navegación y Efectos')}</p>
                      <p className={`text-[10px] text-text-muted t-mono t-muted`}>{tr('Menú inferior y partículas voladoras')}</p>
                    </div>
                  </div>
                  {openSoundSubSections.navegacion ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
                </button>

                {openSoundSubSections.navegacion && (
                  <div className="divide-y divide-glass-border bg-glass">
                    <button 
                      onClick={() => setSoundModalAction('ui_nav')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-glass transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-cyan-400 t-mono t-up`}>Menú Inferior & Navegación (PAE)</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundUINav)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>

                    <button 
                      onClick={() => setSoundModalAction('particles')}
                      className="w-full flex items-center justify-between p-3.5 sm:px-5 hover:bg-glass transition-colors text-left"
                    >
                      <div>
                        <p className={`text-xs font-bold text-purple-400 t-mono t-up`}>{tr('Partículas Voladoras')}</p>
                        <p className="text-[11px] text-text-muted mt-0.5">{getSoundName(soundParticles)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-text-muted" />
                    </button>
                  </div>
                )}
              </div>

              {/* ACORDEÓN 3: Animaciones Visuales y Voz */}
              <div className={`overflow-hidden border transition-all ${
                'glass-card rounded-2xl t-sq t-flat'
              }`}>
                <button data-tour="set-son-anim" 
                  onClick={() => toggleSoundSubSection('animaciones')}
                  className={`w-full flex items-center justify-between p-4 text-left transition-colors ${
                    openSoundSubSections.animaciones ? 'bg-glass border-b border-glass-border' : 'hover:bg-glass'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-amber-500/10 t-sq`}>
                      <Sparkles className="w-4 h-4 text-amber-400" />
                    </div>
                    <div>
                      <p className={`text-sm font-bold t-title t-mono`}>{tr('Animaciones Visuales y Voz')}</p>
                      <p className={`text-[10px] text-text-muted t-mono t-muted`}>{tr('Tarjeta 3D, confeti, explosiones y asistente')}</p>
                    </div>
                  </div>
                  {openSoundSubSections.animaciones ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
                </button>

                {openSoundSubSections.animaciones && (
                  <div className="p-4 space-y-3 bg-glass border-t border-glass-border">
                    {/* Toggle Tarjeta 3D Central */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-glass border border-glass-border">
                      <div className="text-left pr-2">
                        <p className={`text-xs font-bold t-hi t-mono t-up`}>Tarjeta 3D Central (Power Card)</p>
                        <p className="text-[10px] text-text-muted">{tr('Efecto 3D holográfico en la tarjeta principal')}</p>
                      </div>
                      <button 
                        onClick={toggleAnimCard}
                        className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${animCardEnabled ? 'bg-accent' : 'bg-gray-600'}`}
                      >
                        <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${animCardEnabled ? 'translate-x-5 bg-black' : 'translate-x-0 bg-gray-300'}`} />
                      </button>
                    </div>

                    {/* Toggle Celebración y Confeti 🎉 */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-glass border border-glass-border">
                      <div className="text-left pr-2">
                        <p className={`text-xs font-bold text-purple-400 t-mono t-up`}>{tr('Celebración y Confeti 🎉')}</p>
                        <p className="text-[10px] text-text-muted">{tr('Lluvia de confeti al guardar registros')}</p>
                      </div>
                      <button 
                        onClick={toggleAnimConfetti}
                        className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${animConfettiEnabled ? 'bg-purple-500' : 'bg-gray-600'}`}
                      >
                        <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${animConfettiEnabled ? 'translate-x-5 bg-black' : 'translate-x-0 bg-gray-300'}`} />
                      </button>
                    </div>

                    {/* Toggle Explosión de Partículas ✨ */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-glass border border-glass-border">
                      <div className="text-left pr-2">
                        <p className={`text-xs font-bold text-cyan-400 t-mono t-up`}>{tr('Explosión de Partículas ✨')}</p>
                        <p className="text-[10px] text-text-muted">{tr('Trayectoria voladora hacia el menú y saldo')}</p>
                      </div>
                      <button 
                        onClick={toggleAnimBurst}
                        className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${animBurstEnabled ? 'bg-cyan-500' : 'bg-gray-600'}`}
                      >
                        <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${animBurstEnabled ? 'translate-x-5 bg-black' : 'translate-x-0 bg-gray-300'}`} />
                      </button>
                    </div>

                    {/* Toggle Voz Hablada de Confirmación 🔊 */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-glass border border-glass-border">
                      <div className="text-left pr-2">
                        <p className={`text-xs font-bold text-emerald-400 t-mono t-up`}>{tr('Voz Hablada de Confirmación 🔊')}</p>
                        <p className="text-[10px] text-text-muted">{tr('Respuesta por voz al procesar comandos')}</p>
                      </div>
                      <button 
                        onClick={toggleSoundSpeech}
                        className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${soundSpeechEnabled ? 'bg-emerald-500' : 'bg-gray-600'}`}
                      >
                        <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${soundSpeechEnabled ? 'translate-x-5 bg-black' : 'translate-x-0 bg-gray-300'}`} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      {modal && (
        <ManageSoundModal actionType={modal} currentValue={sounds[modal]} onClose={() => setModal(null)}
          onSelect={(val) => selectSound(modal, val)} />
      )}
    </>
  );
}
