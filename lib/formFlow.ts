// "Siguiente" en los formularios: como al registrar un gasto, al terminar un campo se pasa solo al que sigue.
// Aplica dentro de cualquier contenedor con `data-form-flow` (las ventanas de Sheet tipo diálogo lo traen;
// los formularios de inversión, metas, deudas y recordatorios lo ponen en su <form>).
//  - Campos de texto: la tecla Enter/"Siguiente" del teclado salta al próximo campo.
//  - Monto con el teclado de FLOWI (CalcAmountInput): su botón dice "Siguiente" y abre el campo que sigue.
//  - Fecha/hora (DateInput…): si son el siguiente campo, se abre su calendario o reloj.
// En el último campo no se hace nada especial (Enter guarda como siempre).

const FIELDS = [
  'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=search]):not([disabled])',
  'textarea:not([disabled])',
  '[data-flow="open"]:not([disabled])',
].join(',');

function visible(el: HTMLElement): boolean {
  return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
}

function nextOf(from: HTMLElement): HTMLElement | null {
  const scope = from.closest<HTMLElement>('[data-form-flow]');
  if (!scope) return null;
  const list = Array.from(scope.querySelectorAll<HTMLElement>(FIELDS))
    .filter(el => el === from || (visible(el) && !el.closest('[data-flow-skip]') && !(el as HTMLInputElement).readOnly));
  const i = list.indexOf(from);
  return i >= 0 ? list[i + 1] || null : null;
}

export function hasNextField(from: HTMLElement | null): boolean {
  return !!from && !!nextOf(from);
}

/** Pasa al campo que sigue. Devuelve false si no hay otro (el que llama decide qué hacer). */
export function goNextField(from: HTMLElement | null): boolean {
  if (!from) return false;
  const next = nextOf(from);
  if (!next) return false;
  if (next.dataset.flow === 'open') next.click();
  else {
    next.focus();
    if (next instanceof HTMLInputElement && next.value) { try { next.select(); } catch { /* tipos sin selección */ } }
  }
  return true;
}

/** Se instala una vez (components/FormFlow.tsx). */
export function installFormFlow(): () => void {
  const isText = (t: EventTarget | null): t is HTMLInputElement | HTMLTextAreaElement =>
    (t instanceof HTMLInputElement && t.matches(FIELDS)) || false;
  // El teclado del celular muestra "Siguiente" si hay otro campo después
  const onFocus = (e: FocusEvent) => {
    const t = e.target;
    if (!isText(t) || !t.closest('[data-form-flow]')) return;
    if (t.hasAttribute('enterkeyhint') && t.dataset.flowHint !== '1') return; // el campo ya eligió el suyo
    t.setAttribute('enterkeyhint', nextOf(t) ? 'next' : 'done');
    t.dataset.flowHint = '1';
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.shiftKey) return;
    const t = e.target;
    if (!isText(t) || !t.closest('[data-form-flow]')) return;
    if (goNextField(t)) e.preventDefault();
  };
  document.addEventListener('focusin', onFocus);
  document.addEventListener('keydown', onKey);
  return () => { document.removeEventListener('focusin', onFocus); document.removeEventListener('keydown', onKey); };
}
