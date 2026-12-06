# Pruebas de pantallas (Playwright)

Recorren la app como lo haría una persona, con un usuario **invitado** ("Probar sin cuenta"):

1. Entra como invitado.
2. Registra un gasto (monto con cuenta `20000+5000`, descripción y categoría), lo edita y lo borra.
3. Registra un gasto pagado en dólares (10 USD a una tasa escrita de 4.000), revisa que se vea en la lista y al editar, y lo borra.
4. Dicta un gasto con la voz (micrófono simulado) y lo guarda.
5. Abre las secciones de Configuración.
6. Elimina la cuenta del invitado (si algo falla antes, se intenta borrar igual al final), para que no queden invitados de prueba en Firebase.

En cada paso se revisa que no salga ningún error de JavaScript en la pantalla.

## Cómo correrlas

```
npm run test:e2e
```

- Usa el **Chrome instalado** en el PC (no descarga navegadores).
- Usa el servidor de desarrollo en el puerto 3100; si ya está prendido lo reutiliza, si no lo prende.
- Necesita internet: el invitado se crea en Firebase (proyecto flowi-9af82) y se borra al final.
- Si algo falla: el reporte queda en `playwright-report/` (`npx playwright show-report`) y la grabación paso a paso en `test-results/` (`npx playwright show-trace …/trace.zip`). Ninguna de las dos carpetas se sube a git.

No van en `npm test` (que es rápido y sin internet) ni en la publicación automática.

## Agregar una prueba

- Ayudas en `helpers.ts`: `waitApp` (espera a que cargue), `closePopups` (cierra el ofrecimiento del recorrido y similares), `openNew` (abre "Nueva transacción" y escoge una opción) y `fakeSpeech` (lo que se ponga en `window.__say` es lo que "se dicta").
- Las pruebas de `invitado.spec.ts` van en orden y comparten la sesión: agrega la nueva antes de "elimina la cuenta del invitado".
- Busca los elementos por su texto o rol (lo que ve la persona) o por `data-tour`, no por clases de estilo.
