import { defineConfig } from '@playwright/test';

// Pruebas de pantallas con un usuario invitado ("Probar sin cuenta"). Ver e2e/README.md.
// Usa el Chrome instalado en el PC (no descarga navegadores) y el servidor de desarrollo en el puerto 3100;
// si ya está prendido, lo reutiliza.
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  use: {
    baseURL: 'http://localhost:3100',
    channel: 'chrome',
    viewport: { width: 1280, height: 860 },
    locale: 'es-CO',
    timezoneId: 'America/Bogota',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev -- -p 3100',
    url: 'http://localhost:3100',
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
