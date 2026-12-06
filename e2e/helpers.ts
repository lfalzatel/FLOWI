import { expect, type Page } from '@playwright/test';

// Micrófono y voz de mentiras: lo que se ponga en window.__say es lo que "se dicta", en orden.
// FLOWI habla con speechSynthesis; aquí termina de hablar al instante (y queda guardado en window.__spoken).
export const fakeSpeech = () => {
  const w = window as any;
  w.__say = [] as string[];
  w.__spoken = [] as string[];
  class FakeRecognition {
    lang = ''; continuous = false; interimResults = false;
    onstart: any; onresult: any; onerror: any; onend: any;
    start() {
      setTimeout(() => {
        this.onstart?.();
        const phrase = w.__say.shift();
        if (!phrase) return;
        setTimeout(() => {
          this.onresult?.({ results: [[{ transcript: phrase }]] });
          setTimeout(() => this.onend?.(), 300);
        }, 200);
      }, 50);
    }
    stop() { setTimeout(() => this.onend?.(), 10); }
    abort() { setTimeout(() => this.onend?.(), 10); }
  }
  w.SpeechRecognition = FakeRecognition;
  w.webkitSpeechRecognition = FakeRecognition;
  if ('speechSynthesis' in window) {
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      w.__spoken.push(u.text);
      setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 50);
    };
  }
};

// Ventanas que salen solas al entrar (ofrecer el recorrido, borradores…): se cierran si aparecen
export async function closePopups(page: Page) {
  for (let i = 0; i < 3; i++) {
    const skip = page.getByRole('button', { name: /^(Omitir|Ahora no|Descartar)$/ });
    if (await skip.first().isVisible().catch(() => false)) await skip.first().click();
    else break;
    await page.waitForTimeout(300);
  }
}

// Espera a que la app termine de cargar (la pantalla de "CARGANDO DATOS…" se va)
export async function waitApp(page: Page) {
  await expect(page.getByText(/^>_ (CARGANDO|RESTAURANDO|VERIFICANDO)/)).toHaveCount(0, { timeout: 60_000 });
}

// Abre "Nueva transacción" y escoge una opción del menú (Nuevo gasto, Dictarlo, Hablar…)
export async function openNew(page: Page, option: RegExp) {
  await closePopups(page);
  await page.getByRole('button', { name: 'Nueva transacción' }).first().click();
  const dialog = page.getByRole('dialog', { name: /¿Qué quieres registrar\?/ });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button').filter({ hasText: option }).first().click();
}
