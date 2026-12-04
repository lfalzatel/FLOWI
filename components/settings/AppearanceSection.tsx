'use client';
import { ChevronRight, ChevronDown, ChevronUp, Palette, Languages, Type } from 'lucide-react';
import { useThemeKind } from '@/components/ui';
import { useT, tr, trTech, LANGS, LANG_NAMES } from '@/lib/i18n';
import { MotionSetting } from '@/components/settings/MotionSetting';

// Configuración → Apariencia: temas, idioma, movimiento y tamaño de texto (pronto)
export function AppearanceSection({ open, onToggle, onOpenThemes }: { open: boolean; onToggle: () => void; onOpenThemes: () => void }) {
  const { t, lang, setLang } = useT();
  const { isTech: isTechTheme } = useThemeKind(); // solo para los textos tech («MI_PERFIL», «TEMAS»…)

  return (
    <>
    <section className="space-y-3" data-tour="cfg-apariencia">
      <button 
        onClick={onToggle}
        className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
      >
        <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Apariencia')}</h2>
        {open ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
      </button>

      {open && (
        <div className={`overflow-hidden transition-all glass-card rounded-2xl animate-fade-in t-flat`}>
        
        {/* Botón de Temas */}
        <button data-tour="set-temas" onClick={onOpenThemes} className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b t-line-15`}>
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-pink-500/10 t-sq`}>
              <Palette className="w-4 h-4 text-pink-400" />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('TEMAS', 'Temas') : tr('Temas')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('TEMA_ACTIVO_Y_MENU_DESPLEGABLE', 'Tema activo y menú desplegable') : tr('Tema activo y menú desplegable')}</p>
            </div>
          </div>
          <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
        </button>

        {/* Idioma: rotulado en los dos idiomas para que se encuentre aunque la app esté en el otro */}
        <div data-tour="set-idioma" className={`w-full p-4 border-b t-line-15`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-8 h-8 shrink-0 flex items-center justify-center rounded-xl bg-sky-500/10 t-sq`}>
              <Languages className="w-4 h-4 text-sky-400" />
            </div>
            <div className="text-left min-w-0">
              <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{tr('Idioma · Language')}</p>
              <p className={`text-[10px] normal-case text-text-muted t-mono t-muted`}>{t('Se guarda en este celular')}</p>
            </div>
          </div>
          {/* Botones debajo del título (al lado se encimaban con el texto en celulares) */}
          <div className="grid grid-cols-2 gap-1.5 mt-3">
            {LANGS.map(code => [code, LANG_NAMES[code]] as const).map(([code, name]) => (
              <button key={code} type="button" onClick={() => setLang(code)} aria-pressed={lang === code}
                      className={`py-2 text-xs font-semibold border normal-case rounded-lg t-sq ${lang === code ? 'border-accent bg-accent/15 text-accent' : 'border-glass-border text-text-secondary'}`}>
                {name}
              </button>
            ))}
          </div>
        </div>

        <MotionSetting />

        {/* Tamaño de texto */}
        <div className="w-full flex items-center justify-between p-4 opacity-50 cursor-not-allowed">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-orange-500/10 t-sq`}>
              <Type className="w-4 h-4 text-orange-400" />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('TAMANO_DE_TEXTO', 'Tamaño de texto') : tr('Tamaño de texto')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('COMPACTO_/_NORMAL_/_GRANDE', 'Tamaño: Compacto / Normal / Grande') : tr('Tamaño: Compacto / Normal / Grande')}</p>
            </div>
          </div>
          <span className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider bg-glass-strong text-text-muted t-mono`}>{tr('Pronto')}</span>
        </div>
      </div>
      )}
    </section>
    </>
  );
}
