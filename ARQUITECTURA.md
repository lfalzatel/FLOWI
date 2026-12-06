# FLOWI — Guía del código

Guía para quien trabaje en FLOWI: dónde está cada cosa, cómo se publica y las reglas para que el
código siga ordenado. Si algo de aquí deja de ser cierto, actualízalo en el mismo cambio.

## 1. Qué es

FLOWI es una PWA de finanzas personales (gastos, ingresos, deudas, cuentas, metas, amigos).

- **Next.js 14** (App Router) exportado como sitio estático (`next build` → `out/`).
- **Firebase** (proyecto `flowi-9af82`): inicio de sesión, Firestore, Cloud Messaging y Cloud Functions.
- **Hosting**: sitio `flowi-gastos` en el proyecto `tienda-38d40` → https://flowi-gastos.web.app
- **Tailwind CSS** con variables de color por tema (`app/globals.css`).
- **Android**: TWA generada con Bubblewrap en `android/` (abre la web con `?source=play`).

## 2. Carpetas

| Carpeta | Qué va ahí | Qué NO va ahí |
|---|---|---|
| `app/` | Una carpeta por pantalla (`page.tsx`). Arma la pantalla con componentes. | Cálculos de plata, acceso directo a Firestore repetido |
| `components/` | Piezas de pantalla, agrupadas por tema (`dashboard/`, `forms/`, `settings/`, `tour/`…) | Lógica de negocio larga |
| `components/ui/` | Kit de diseño: piezas genéricas reutilizables (tarjeta, botón, ventana…) | Nada específico de una pantalla |
| `lib/` | Lógica sin pantalla: cálculos, reglas, voz, planes, formatos, acceso a datos (`firestore.ts`) | JSX / componentes |
| `hooks/` | Datos en vivo para las pantallas (`useExpenses`, `useAccounts`…) | Dibujar nada |
| `functions/` | Cloud Functions (pagos, recordatorios push) | Código del navegador |
| `scripts/` | Pruebas automáticas (`test-*.mjs`), revisión de traducciones, utilidades | — |
| `public/` | Íconos, manifiesto, sonidos, `.well-known/assetlinks.json` | — |
| `android/` | Proyecto TWA (Bubblewrap). La llave de firma NUNCA va a git | — |

Archivos clave:

- `lib/i18n.tsx` + `lib/i18n-en.ts`: textos. Todo texto visible va con `tr('…')` (o `t('…')`) en español,
  y su inglés en `i18n-en.ts`. `node scripts/check-i18n.mjs` avisa si falta alguno.
- `components/ThemeProvider.tsx`: tema activo (`<html data-theme>`), menú rápido y color de las barras del celular.
- `app/globals.css`: variables de color de cada tema (`[data-theme='…'] { --accent… }`).
- `components/layout/MotionManager.tsx`: animaciones globales (ventanas que nacen del toque, brillo de
  tarjetas, arrastrar para cerrar). Nivel en `<html data-motion>`.
- `components/tour/`: tutoriales. Contenido en `tours.ts`; el componente `AppTour` los muestra;
  `PageTourButton` es el botón "Tutorial" de cada página. Las partes a señalar se marcan con `data-tour="…"`.

## 3. Cómo se publica (siempre con el sitio de pruebas primero)

1. El cambio se sube a la rama **`staging`** → GitHub Actions corre las pruebas y lo publica en el
   **sitio de pruebas**: https://flowi-gastos--staging-3s3phtyi.web.app (canal privado; las personas no lo ven).
2. Se revisa ahí (celular y computador).
3. Si está bien, se pasa a **`main`** → se corren las pruebas otra vez y se publica en https://flowi-gastos.web.app

Si una prueba falla, no se publica. Comandos locales:

```bash
npm test                                   # todas las pruebas + traducciones
NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p .   # tipos
```

Las reglas de Firestore y las Cloud Functions NO se publican con esto: se despliegan aparte y solo con
autorización del dueño.

## 4. Reglas para mantener el orden

1. **Una pantalla, un archivo corto.** Si un archivo pasa de ~400 líneas, se divide en componentes.
2. **Lógica en `lib/`, pantallas en `app/` y `components/`.** Si un cálculo se puede probar sin pantalla, va en `lib/` con su prueba en `scripts/`.
3. **Los temas solo cambian variables de color.** Nada de `theme === 'carbon' ? … : …` en las pantallas:
   el estilo de cada tema se define en `globals.css` (o en el kit `components/ui/`).
4. **Usa el kit de `components/ui/`** antes de crear un botón, tarjeta o ventana nueva.
5. **Todo texto visible con `tr()`** y su inglés en `i18n-en.ts`.
6. **Cada tutorial en `tours.ts`**, señalando con `data-tour` (no con clases de estilo, que cambian).
7. **Nada de datos personales en el código** ni llaves secretas (la llave de Android, la del webhook de Paddle…).
8. **Comentarios en español** explicando el *porqué*, no el *qué*.

## 5. Estado del orden (plan en curso)

- [x] Sitio de pruebas (staging) antes de publicar.
- [~] Kit de componentes en `components/ui/` + estilos por tema en `app/ui-kit.css`: listo `Sheet`, `Button`, `OptionRow`, `Card`,
  `AlertDialog` (ventana de aviso: ícono, etiqueta, título, mensaje y botones; `tone` danger/accent/warning) y `useThemeKind()`.
  `Sheet` acepta `backdrop="theme"` para poner detrás las partículas del tema (`ModalBackdrop`).
  Migradas: `InvestmentKindSheet`, `ConfirmDialog` y `NotificationDialog` (las dos sobre `AlertDialog`; en Cyber/Kilo
  solo cambian sus textos «[ EXEC // … ]»), `PhotoSourceSheet`, `MoneyInfoModal`, `BalanceInfoModal`, `BankPickerSheet`, `GoalMovementSheet`, `GoalFormModal`, `SupportModal`, `AiConnectGuide`, `MarkPaidDialog`, `MyDataRows`, `AppLockSettings`, `ManageSoundModal`, `SpendingHistoryModal`, `CategoryPickerSheet`, `NextActionCard`, `NetWorthCard`, `MonthCloseCard`, `AccountModals` (su `Shell` de formulario y el selector de cuenta),
  `ReminderFormModal`, `ManageCategoriesModal`, `ExportReportModal`, `BudgetProjection` e «Instalar aplicación» de `ProfileCapsule` (sobre `Sheet`; anchos `ui-lg`, `ui-wide` y `ui-xl`).
  Con ventanas una encima de otra, Escape cierra solo la de arriba.
  Se quedan con diseño propio (no son ventanas comunes): el menú del perfil, `QuickActionsSheet` (menú de abajo con brillo),
  las celebraciones y animaciones, `AppTour`, `LangMenu` y la calculadora de `CalcAmountInput`.
  `Sheet` también acepta `dragClose` (cerrar arrastrando) y la clase `ui-bare` (sin relleno, para encabezado + cuerpo + pie propios).
  Faltan las demás ventanas y botones.
- [x] Temas solo por variables (quitar las ramas `theme === …` / `isTech ? … : …` de las pantallas).
  Cómo: las clases `t-*` de `app/ui-kit.css` (lista al final de ese archivo) deciden el estilo según el tema:
  `rounded-xl t-sq` (recto en Cyber/Kilo), `t-mono`, `t-syne`, `t-title`, `t-hi`, `t-muted`, `t-up`, `t-wide`,
  `t-line`/`t-line-30`/`t-line-15` (bordes), `glass-card t-panel`, `t-deep`, `t-frame`, `t-cta`, `t-on-accent`, `t-ink`.
  Las props `isTech`/`light` que ya no se usan quedan opcionales y marcadas `@deprecated`; se quitan de quien las
  pasa cuando ese archivo se migra.
  Más: `glass-card t-flat` (tarjeta plana en Cyber/Kilo), `t-dialog` (ventana con borde de acento), `t-sub`, `t-hi2`,
  `t-line-40`, `t-tint` (franja de acento), `t-widest`.
  - Lote 1 listo: `Avatar`, `AmountKeypad`, `CalcAmountInput`, `FriendsCard`, `SaleCostsEditor`, `PlayPlans`,
    `MotionSetting`, `SettingsHub`, `SendToFriendSheet`.
  - Lote 2 listo: `TaxAmount`, `GoalsSummaryCard`, `ManualPaymentsReview`, `PremiumCelebration`, `servicios/productos`,
    `ChatExtras`, `NextActionCard`, `GuestBanner`. (`BalanceCard` queda aparte: cada tema tiene su degradado.)
  - Lote 3 listo: `NoteModal`, `AiConnectGuide`, `servicios/recibos`, `BalanceInfoModal`, `ManualPayModal`, `MyDataRows`,
    `IncomingShared` (clases nuevas `t-solid`, `t-bright`, `t-xs`). `WelcomeTour` usa `useThemeKind()` porque su
    texto cambia por tema («>_ CAMBIAR_TEMA»); sus colores siguen pendientes.
  - Lote 4 listo: `AccountPicker`, `ChatTourDemo`, `ReportsAdmin` y toda la carpeta `components/business/`
    (`BusinessSwitcher`, `BusinessTypePicker`, `CustomersOwing`, `OwedToBusinesses`, `ProductCatalog`, `SellSheet`).
    Las cajas de texto en Cyber/Kilo usan `t-line-30 t-sq t-mono`.
  - Lote 5 listo: `DateFilter`, `BizConversation`, `ReadingTips`, `SupportProject`, `PlanCard`, `TaxPrepSection`,
    `ExpenseChart`, `MonthSummaryCard`, `PowerAnimation` (clases nuevas `t-acc`, `t-edge`, `t-bb`, `t-bold`).
  - Lote 6 listo: `LangMenu`, `PhotoSourceSheet`, `FriendActions`, `FriendCelebration`, `SpendingHistoryModal`,
    `SharedPaymentModal`. `ConfirmDialog` y `NotificationDialog` quedan para el paso 2: en Cyber/Kilo tienen otro
    diseño y otros textos («[ EXEC // … ]», fondo rojo); se rehacen con la ventana común de `components/ui`.
  - Lote 7 listo: `CommitmentsCard`, `NetWorthCard`, `MoneyInfoModal`, `CategoryPickerSheet`, `BankPickerSheet`,
    `PageTourButton`, `servicios/calendario`, `deudas` (clases nuevas `t-soft`, `t-div`, `t-scrim`, `t-or`/`t-or7`/`t-or5`,
    `t-cut`). En `deudas` queda `useThemeKind()` solo para escribir el nombre como `NOMBRE_EN_MAYÚSCULAS`.
  - Lote 8 listo: páginas `ingresos`, `amigos`, `servicios/hormiga`, `servicios/compartidos`, `servicios/renta`,
    `servicios/importar`.
  - Lote 9 listo: páginas de inicio (`app/page`), `servicios`, `servicios/opiniones`, `servicios/notas`,
    `servicios/resumen`, `planes`. `servicios/resumen` todavía pasa `isTech` a `WeeklyMap` y `MonthStats` hasta que
    esos dos se migren.
  - Lote 10 listo: `MonthCloseCard`, `CategoryBudgets`, `GoalFormModal`, `GoalMovementSheet`. `MonthStats` (y su
    `WeeklyMap`) quedó a medias: las gráficas (recharts) reciben colores como valores, no clases; hay que leerlos de
    las variables CSS del tema (`getComputedStyle`) antes de quitarle `isTech`.
  - Lote 11 listo: `ManageSoundModal`, `AppTour`, `BottomNav`, `gastos`, `servicios/metas`, `servicios/recordatorios`
    (clases nuevas `t-scrim-strong` con la variable `--scrim-strong`, `t-blk`/`t-blk1`, `t-press`, `t-lbar`). El buscador
    de `gastos` ya usa los colores del tema (`bg-glass`, `text-text-primary`) en vez de blanco/negro fijos. `gastos` y
    `recordatorios` usan `useThemeKind()` solo para sus textos tech («SEARCH_QUERY >», «>_ TÍTULO»).
  - Lote 12 listo: `servicios/cuentas`, `servicios/negocio`, `AccountModals` (su `useStyles()` ya no devuelve
    `theme`/`isTech`).
  - Lote 13 listo: `amigos/chat` (se quitó el hook `useIsTech`) y `ManageCategoriesModal`.
  - Lote 14 listo: `BudgetProjection` (tarjetas, franja de aviso y las tres ventanas de detalle).
  - Lote 15 listo: `ProfileCapsule` (menú del perfil y ventana «Instalar aplicación»; clase nueva `t-noimg` para
    quitar el degradado en Cyber/Kilo). Usa `useThemeKind()` solo para sus textos tech («>_ OTRAS_CUENTAS»…).
  - Lote 16 listo: `ManageThemesModal` (ventana «Gestión de temas»). Sus colores blancos fijos pasaron a
    `bg-glass`/`border-glass-border`/`text-text-muted`. Los `theme === 'x'` que quedan solo marcan el tema elegido.
  - Lote 17 listo: `AddExpenseModal` (clase nueva `t-bline`). Los calendarios ya toman claro/oscuro de
    `color-scheme` en `globals.css` (antes Carbón y Obsidiana salían claros). Todavía pasa `isTech` a
    `ReceiptItemsList`, `ItemsByCategory` y `SharedExpenseEditor` hasta que se migren.
  - Lote 18 listo: `AddDebtModal`. El verde fijo `#00E5A0` pasó a `text-emerald-400` (acento en Cyber/Kilo).
    Sigue pasando `isTech` a `DictateButton` hasta que termine la sesión de voz.
  - Lote 19 listo: `configuracion/page`, ramas de tema (clases nuevas `t-flush`, `t-accbg`, `t-off`). En Cyber/Kilo los
    títulos de cada fila ahora son todos del color de acento (antes cada uno tenía su color). Queda para el lote 20:
    los blancos/negros fijos (`hover:bg-white/5`, `bg-black/20`…) y pasar `isTech` a `NotificationTest`,
    `AppLockSettings` y `AiAssistantSettings` hasta migrarlos.
  - Lote 20 listo: `configuracion/page` sin blancos/negros fijos (ahora `bg-glass`, `border-glass-border`),
    `NotificationTest` y `AppLockSettings` (su `isTechTheme` queda `@deprecated`). `AiAssistantSettings` queda para
    después: es del asistente de voz.
  - Lote 21 listo: `MarkPaidDialog`, `SupportModal`, `CommitmentsView`, `ReceiptItemsList`/`ItemsByCategory`,
    `SharedExpenseEditor` (ya `AddExpenseModal` no pasa `isTech`) y el estado vacío de `TransactionList` (su fila de
    Cyber/Kilo es otro diseño: queda para el final).
  - Lote 22 listo: `servicios/presupuestos` (el borde de la torta sigue con `isTech`: recharts) y `ProfileModal`,
    los dos sin blancos/negros fijos.
  - Lote 23 listo: `ReminderFormModal` (se quitaron `ToggleSwitch` y `neonClass`, que no se usaban),
    `ExportReportModal` (el reporte impreso mantiene sus colores: es un documento, no una pantalla) y
    `QuickActionsSheet` (clases nuevas `t-scrim-soft`, `t-hide`).
  - Lote 24 listo: `ManageBudgetModal`, `ServiceGrid` (clase nueva `t-clear`) y `SplashScreen`: los colores del
    logo pasaron a variables `--logo-outer`/`--logo-inner`/`--logo-dot` por tema en `app/ui-kit.css`.
  - Lote 25 listo: `BalanceCard` (degradado en la variable `--balance-grad` por tema, esquinas con `t-cut`, clase
    nueva `t-nolight`), `MonthStats`/`WeeklyMap` (las gráficas reciben `var(--chart-…)`; `isTech` solo decide si las
    barras son rectas), `WelcomeTour` y `servicios/resumen` (ya no pasa `isTech`). `TransactionList` usa
    `useThemeKind()` porque su fila de Cyber/Kilo es otro diseño (se rehace en el paso 2).
  - Lote 26 listo (2026-12-04, ya sin otras sesiones trabajando): inversiones (`servicios/inversiones`, `InvestmentFormModal`,
    `SavingsFormModal`, `InvestmentMovements`, `InvestmentsSummaryCard`) y `DictateButton`, sin ramas de tema y con sus
    ventanas sobre `Sheet`. Clases nuevas: `t-low` (minúsculas dentro de algo en mayúsculas) y `t-em` (botón verde de contorno).
  - Lote 27 listo: `ranking` (tarjetas con `t-panel`) y `ManageUsersModal` (sobre `Sheet`; queda `useThemeKind` solo para «>_ GESTION_USUARIOS»).
  - Lote 28 listo: `Header` (colores del logo con `--logo-*`, clase nueva `t-tagline`; queda `useThemeKind` solo para «>_FLOWI»,
    «[ 01_INICIO ]» y «>_ título»).
  - Lote 29 listo: voz (`VoiceAssistantModal` y `AiAssistantSettings`); el selector de categoría del asistente usa `Sheet`.
    La ventana principal del asistente se queda con su propio contenedor (fondo animado mientras lee la foto y aviso de éxito).
  - Paso terminado: lo que queda con el tema en el código son textos de Cyber/Kilo («>_ …», «SALIR») y formas de las gráficas.
- [x] Dividir los archivos más grandes: `VoiceAssistantModal`, `AddExpenseModal`, `configuracion/page`, `AddDebtModal`.
  - `configuracion/page` listo (~1.150 → ~235 líneas): la página solo arma los mosaicos, la dirección (#sección) y la ventana de temas. Cada sección vive en `components/settings/`: `AccountSection`, `NotificationsSection`, `AppLockSettings`, `SoundsSection`, `CategoriesSection`, `AppearanceSection`, `AiAssistantSettings`, `SupportProject`, `FinanceSection`, `PrivacySection`; cada una con su estado y sus ventanas.
  - `AddExpenseModal` listo (~1.300 → ~570 líneas): sus piezas viven en `components/forms/expense/`: `TypeAndShortcuts` (Gasto/Ingreso, Voz, Foto), `DateTimeRow`, `CategoryGrid`, `MerchantChips` (¿Dónde?), `PaymentSection` (Pagaste con y cuenta), `EditActions` (Eliminar, Pasar a deuda, Recordarme este pago), `SaveFooter`, `AmountField` (monto con cuentas), `ItemsSection` (productos), `ShareSection` (compartido y enviar a un amigo); la lógica en `useCategorySuggestions`, `useExpenseAccount`, `useSharedSplit` `saveTransaction` (qué se guarda y cómo) y `editValues` (qué se muestra al editar). Ojo: una ventana con su propio `<form>` dentro del formulario del gasto debe frenar su envío (ver `EditActions`), porque en React el envío sube por el portal.
  - `AddDebtModal` listo (~880 → ~400 líneas): piezas en `components/forms/debt/`: `useDebtForm` (datos, editar, copiar de un crédito, dictado y pantallazos con IA), `saveDebt` (guardar y abonos), `debtUtils` (tipos de deuda, tasas y estilos), y en pantalla `CopyFromCredit`, `InsuranceFields`, `BankFields`, `PeopleInstallments`, `DebtAccountPicker`, `DebtSummary`, `AbonoBox`, `PaymentHistory`.
  - `VoiceAssistantModal` listo (~1.740 → ~690 líneas): piezas en `components/forms/voice/`: `VoiceTxCard` (tarjeta de un movimiento leído: tipo, monto, categoría, fecha, productos, con qué pagaste, gasto fijo y su compromiso, enviar a un amigo), `VoiceCommandCard` (recordatorio, nota o ir a una página), `VoiceCategoryPicker` (buscador de categoría) y `saveVoiceItems` (guarda todo y lanza la animación), `useVoiceInvest` + `VoiceInvestPanel` (depositar en una inversión hablando), `answerPending` (respuesta cuando FLOWI preguntó "¿qué quieres recordar?" y similares) `NoAiKeyNotice` (aviso para conectar la IA), `useReceiptReader` (foto del recibo o pantallazo del banco con IA: límite del día, "Otra foto" gratis, borrador) y `useSpeechListener` (micrófono: escuchar, hablar y luego escuchar, apagar). En la ventana quedan el saludo, qué hacer con lo dictado (incluida la corrección por voz) y la pantalla.
- [x] Pruebas automáticas de pantallas (Playwright) con un usuario invitado: `npm run test:e2e` (carpeta `e2e/`, ver `e2e/README.md`). Entra como invitado, registra/edita/borra un gasto, dicta uno con la voz (micrófono simulado), abre Configuración y al final borra el invitado. Usa el Chrome del PC y necesita internet; no va en `npm test` ni en la publicación.
