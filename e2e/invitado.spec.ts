import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { fakeSpeech, closePopups, waitApp, openNew } from './helpers';

// Recorrido de un invitado ("Probar sin cuenta"): entra, registra/edita/borra un gasto, dicta otro con la voz,
// abre Configuración y al final elimina su cuenta (así no quedan invitados de prueba en Firebase).
// Las pruebas van en orden y comparten la misma sesión.
test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;
const pageErrors: string[] = [];

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext();
  await context.addInitScript(fakeSpeech);
  page = await context.newPage();
  page.on('pageerror', (err) => pageErrors.push(err.message));
});

test.afterEach(() => {
  // Ningún error de JavaScript sin atrapar en la pantalla
  expect(pageErrors, pageErrors.join('\n')).toEqual([]);
});

// Elimina la cuenta del invitado desde Configuración › Datos y privacidad
let deleted = false;
async function deleteGuest() {
  await page.goto('/configuracion#privacidad');
  await waitApp(page);
  await closePopups(page);
  await page.locator('[data-tour="set-datos-eliminar"]').click();
  await page.getByRole('textbox').last().fill('ELIMINAR');
  await page.getByRole('button', { name: 'Eliminar mi cuenta' }).last().click();
  await page.waitForURL(/\/login/, { timeout: 30_000 });
  deleted = true;
}

test.afterAll(async () => {
  // Si una prueba falló antes del final, igual se borra el invitado
  if (!deleted && page && !page.isClosed()) {
    const guest = await page.evaluate(() => !location.pathname.startsWith('/login')).catch(() => false);
    if (guest) await deleteGuest().catch((e) => console.warn('No se pudo borrar el invitado de prueba:', e));
  }
  await context?.close();
});

test('entra como invitado', async () => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Probar sin cuenta' }).first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  await waitApp(page);
  await closePopups(page);
  await expect(page.getByRole('heading', { name: /Invitado/ })).toBeVisible();
  await expect(page.getByText('Estás como invitado', { exact: false })).toBeVisible();
});

test('registra, edita y borra un gasto', async () => {
  await page.goto('/gastos');
  await waitApp(page);
  await openNew(page, /Nuevo gasto/);

  const amount = page.locator('#tx-amount');
  await expect(amount).toBeVisible();
  // El monto acepta cuentas y muestra el resultado
  await amount.fill('20000+5000');
  await expect(page.getByText('= $ 25.000')).toBeVisible();
  await page.locator('#tx-description').fill('Prueba e2e');
  await page.getByRole('button', { name: /Mercado$/ }).first().click();
  await page.getByRole('button', { name: 'Guardar gasto' }).click();

  const row = page.getByText('Prueba e2e').first();
  await expect(row).toBeVisible();

  // Editar: carga lo guardado y cambia el monto
  await row.click();
  await expect(page.getByRole('heading', { name: 'Editar Transacción' })).toBeVisible();
  await expect(amount).toHaveValue('25000');
  await amount.fill('30000');
  await page.getByRole('button', { name: 'Guardar Cambios' }).click();
  await expect(page.getByRole('heading', { name: 'Editar Transacción' })).toHaveCount(0);
  await expect(page.getByText('-$ 30.000').filter({ visible: true }).first()).toBeVisible();

  // Borrar
  await page.getByText('Prueba e2e').first().click();
  await page.locator('[data-tour="exp-delete"]').click();
  await page.getByRole('button', { name: 'Eliminar' }).last().click();
  await expect(page.getByText('Prueba e2e')).toHaveCount(0);
});

test('registra un gasto pagado en dólares', async () => {
  await page.goto('/gastos');
  await waitApp(page);
  await openNew(page, /Nuevo gasto/);

  await page.getByRole('button', { name: /Pagué en otra moneda/ }).click();
  await page.locator('#tx-foreign-amount').fill('10');
  // La tasa del día llega de internet; se escribe una fija para que el resultado no cambie
  await page.locator('#tx-foreign-rate').fill('4.000');
  await expect(page.locator('#tx-amount')).toHaveValue('40000');
  await page.locator('#tx-description').fill('Prueba dolares e2e');
  await page.getByRole('button', { name: /Mercado$/ }).first().click();
  await page.getByRole('button', { name: 'Guardar gasto' }).click();

  await expect(page.getByText('US$ 10,00', { exact: false }).filter({ visible: true }).first()).toBeVisible();

  // Al editar se carga lo pagado en dólares
  await page.getByText('Prueba dolares e2e').first().click();
  await expect(page.locator('#tx-foreign-amount')).toHaveValue('10');
  await page.locator('[data-tour="exp-delete"]').click();
  await page.getByRole('button', { name: 'Eliminar' }).last().click();
  await expect(page.getByText('Prueba dolares e2e')).toHaveCount(0);
});

test('dicta un gasto con la voz y lo guarda', async () => {
  await page.goto('/gastos');
  await waitApp(page);
  await page.evaluate(() => { (window as any).__say = ['gasté 12 mil en taxi']; });
  await openNew(page, /Dictarlo|Hablar/);

  await expect(page.getByRole('heading', { name: 'Asistente de Voz IA' })).toBeVisible();
  await expect(page.getByText('GASTO DETECTADO')).toBeVisible();
  await expect(page.locator('input[type=number]').first()).toHaveValue('12000');
  await expect(page.getByRole('button', { name: /Taxi/ }).first()).toBeVisible();

  await page.getByRole('button', { name: /Guardar transacción/ }).click();
  await expect(page.getByRole('heading', { name: 'Asistente de Voz IA' })).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByText('-$ 12.000').filter({ visible: true }).first()).toBeVisible();
});

test('abre las secciones de Configuración', async () => {
  await page.goto('/configuracion');
  await waitApp(page);
  await closePopups(page);
  for (const [hash, title] of [
    ['cuenta', 'Cuenta y perfil'], ['notificaciones', 'Notificaciones'], ['apariencia', 'Apariencia'],
    ['sonidos', 'Sonidos y animaciones'], ['finanzas', 'Finanzas'], ['gestion', 'Categorías'], ['privacidad', 'Datos y privacidad'],
  ]) {
    await page.evaluate((h) => { window.location.hash = h; }, hash);
    await expect(page.getByRole('heading', { name: title }).first()).toBeVisible();
  }
});

test('elimina la cuenta del invitado', async () => {
  await deleteGuest();
});
