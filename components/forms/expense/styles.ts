// Clases y medidas que comparten las piezas del formulario de gasto/ingreso (AddExpenseModal)
export const labelClass = `t-muted text-xs font-medium`;
export const chipClass = (active: boolean) => `shrink-0 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-all active:scale-95 rounded-full t-sq ${
  active
    ? 'bg-accent/15 border-accent text-accent'
    : 'border-glass-border text-text-secondary hover:text-text-primary hover:bg-glass'
}`;
export const VISIBLE_MERCHANTS = 8; // lugares a la vista antes de "+N más"
export const VISIBLE_PAYMENTS = 5;  // formas de pago a la vista antes de "Más…"
