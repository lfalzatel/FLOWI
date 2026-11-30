# Mejoras de FLOWI

Registro de todo lo que tiene FLOWI y de cómo se construyó, armado con el historial real del código
(unos 760 cambios desde mayo de 2026). Sirve para no depender de ninguna conversación: si una se archiva,
lo importante queda aquí.

- **Lo pendiente** está en [BACKLOG.md](BACKLOG.md).
- **La ficha de Google Play** está en [store/ficha-play.md](store/ficha-play.md).
- **Cómo está organizado el código** está en [ARQUITECTURA.md](ARQUITECTURA.md), y las reglas para publicar en [AGENTS.md](AGENTS.md).

Última actualización: 30 de noviembre de 2026.

---

## 1. Lo que hace FLOWI hoy (por tema)

### Registrar dinero
- Gastos e ingresos con un **teclado-calculadora** (suma montos como 12000+3500) y pasos guiados.
- **Dictar por voz** uno o varios gastos a la vez ("almuerzo veinte mil y tinto tres mil"), también deudas, CDT, ahorros, recordatorios y notas. Funciona en español, inglés y portugués.
- **Foto del recibo con IA**: lee la tienda, el total, la fecha, la hora y cada producto. También lee pantallazos y comprobantes del banco, varios movimientos a la vez y recibos largos o en varias fotos.
- **Compartir con FLOWI** desde otras apps (recibos y comprobantes).
- **Importar el extracto del banco** en CSV, Excel o PDF (incluido Nequi con clave).
- Productos de cada compra, con su categoría y el aviso de si la suma cuadra.
- El botón **+** muestra primero lo que corresponde a cada página.
- Funciona **sin internet**: guarda en el celular y sube después.
- El símbolo de la moneda en todos los campos de dinero (€, $, £…).

### Ver y entender
- **Inicio**: Dinero disponible, **Hoy puedes gastar**, Deudas pendientes, patrimonio neto, gráfica del mes, próximos compromisos y un carrusel con **Tu siguiente acción**.
- **Presupuestos** del mes y por categoría (regla 50/30/20), con proyección de cierre de mes.
- **Alertas inteligentes** al 80 % y al 100 % del presupuesto y por gasto raro, una vez por semana. Se ven centradas y quedan en la campanita.
- **Resumen del mes** y estadísticas con mapa semanal.
- **Calendario de tu plata**: cuánto tendrías cada día hasta fin de mes.
- **Gastos hormiga**, **suscripciones** y **¿Cuánto gasto en…?** (busca un producto en todos los recibos).
- **Reportes** para descargar en PDF, Excel, HTML o imagen.
- **Declaración de renta** (DIAN, UVT 2026) con topes; el detalle por cédula es Premium.

### Organizar
- **Cuentas** con saldo real, logos de bancos, transferencias entre cuentas y cuadre de saldos.
- **Tarjetas de crédito** con cupo, disponible, día de pago y abonos.
- **Deudas** de tres tipos (banco, me prestaron, presté), con intereses como los calcula el banco, seguro, cuota fija y lectura desde pantallazos.
- **Ahorro e inversiones**: CDT, cajitas, fondos, acciones y pensión, con historial e intereses.
- **Metas de ahorro** con progreso y fecha estimada.
- **Recordatorios** de pagos, citas y tareas (no solo pagos), con "Ya lo pagué", pagos del mes y avisos al celular con la app cerrada.
- **Notas**.
- **Mi negocio**: ventas, costos, ganancia, productos con su precio y ganancia por unidad, y 17 tipos de negocio.
- Categorías con íconos reales de comercios, bancos y medios de pago por país.

### Con otras personas
- **Amigos**: perfil público, buscador, solicitudes y **@usuario propio** que cada quien elige (también es su enlace).
- **Gastos compartidos**: le llegan al amigo para aceptarlos, con abonos sincronizados. El amigo ve bloqueados el valor, la fecha, la descripción y la categoría. Se elige al amigo con su foto o se busca por @usuario. Si quien pagó lo borra, al amigo le llega un aviso.
- **Chat** en tiempo real con bloqueo por PIN o huella, mensajes temporales, editar o borrar mensajes, y bloquear o denunciar contactos.

### Seguridad y privacidad
- Bloqueo con **PIN y huella o rostro**.
- **Descargar mis datos** (Excel y copia completa) siempre gratis, borrar lo registrado o eliminar la cuenta.
- Política de privacidad y términos de uso en español, inglés y portugués.

### Apariencia y ayuda
- Temas: Glass, Obsidiana, Nebulosa, Nova, Carbón y oro, Cyberpunk, Kilo y claros. Fondo de partículas, colores del dinero (verde, rojo, amarillo y azul) y animaciones Completas, Suaves o Apagadas.
- **Tutoriales** paso a paso en cada página, con voz opcional.
- Idiomas: **español (Colombia y España), inglés y portugués**, con un botón de idioma en el encabezado.
- En la app instalada: **deslizar entre páginas** y salir con **atrás dos veces**.
- **Ahorro de batería**: el fondo se queda quieto tras 8 segundos sin tocar la pantalla y pasa a modo suave con batería baja.

### Planes y negocio de FLOWI
- **Gratis**: casi todo, con límites amables (2 inversiones, 2 metas, 3 recibos al día) y el año en curso más diciembre del año anterior.
- **Premium**: sin límites y con los años anteriores. Se paga con Wompi (Colombia), transferencia con comprobante, Paddle (euros y dólares, preparado) o Google Play.
- **FLOWI Pro** (próximamente): gastos desde las notificaciones del banco y conexión con bancos. Ya guarda la lista de interesados.
- **Apoyar a FLOWI** con donaciones por llaves Bre-B (no aparece en la versión de Play Store).

### Por dentro (para cuidar costos y calidad)
- Proyecto propio de Firebase **flowi-9af82**. Cada vez que se sube a `main` se publica sola en flowi-gastos.web.app, y hay un sitio de pruebas en la rama `staging`.
- **"Solo lo nuevo"**: los gastos se leen del celular y Firebase solo envía lo que cambió, con una lectura completa una vez por semana. Así la capa gratis rinde mucho más.
- Pruebas automáticas (`npm test`) que corren antes de publicar.
- Paquete **Android** para Google Play (com.flowi.gastos), en prueba cerrada con testers.

---

## 2. Cómo se fue construyendo (por mes)

### Mayo 2026: el comienzo
Páginas de gastos e ingresos, editar movimientos, perfil con foto, logo animado, splash, menú inferior y primeras categorías propias.

### Junio 2026: temas y categorías
Filtro de fechas con flechas y calendario, temas (claro, Glass, Cyberpunk, Kilo), categorías con íconos y logos de marcas colombianas, datos en tiempo real, configuración centralizada, gestión de usuarios para el administrador, instalación como app, primer tutorial, gráficas y reportes PDF, Excel e imagen.

### Julio 2026: deudas y recordatorios
Historial de abonos, tasa efectiva anual, deudas pagadas aparte, recordatorios con alertas, notificaciones y campanita, hub de Servicios, varias monedas, proyección de cierre de mes y estadísticas.

### Agosto 2026: sonidos
Animaciones con sonido (partículas, tarjeta 3D) y perfiles de sonido en Configuración.

### Septiembre 2026: voz
Asistente de voz que entiende varios gastos a la vez, crea recordatorios y notas, habla las confirmaciones y celebra con confeti. Centro de Presupuestos con regla 50/30/20.

### Octubre 2026: IA y publicación automática
Selector de categorías, comercios y medios de pago; gráficas Acumulado y Por día; IA gratis opcional para el dictado; publicación automática en Firebase; Apoyar a FLOWI.

### Noviembre 2026: el gran salto (unos 370 cambios)
- **1–8**: proyecto propio de Firebase; metas; "Ya lo pagué"; Hoy puedes gastar; cerrar el mes; tutorial con voz; foto del recibo; importar extracto; portada; avisos push con la app cerrada; inversiones (CDT); cuentas y patrimonio; números animados; resumen del mes; **planes y Premium con Wompi**; Mi negocio; política de privacidad; bloqueo con PIN y huella; descargar o borrar mis datos; gastos hormiga y suscripciones.
- **9–17**: avisos del servidor cada 5 minutos; versión para Play Store sin pagos web; deudas de tres tipos; leer capturas del banco; productos de cada recibo; ¿Cuánto gasto en…?; gastos compartidos; registro rápido con calculadora; **FLOWI en inglés**.
- **22–26**: tarjetas de crédito; compartir con FLOWI desde otras apps; **Amigos** y gastos compartidos entre amigos; modo invitado; comentarios y sugerencias; inglés completo; fondo de partículas y temas nuevos (Nebulosa, Nova, Carbón y oro, Obsidiana); PDF de Nequi; Paddle; paquete Android; tutoriales en todas las páginas; funciona sin internet; calendario de tu plata; mudanza a la nueva dirección; **chat con amigos**; ficha de Google Play.
- **27–28**: portugués y español de España; catálogo de comercios por país; pantalla de error y sin conexión; alertas inteligentes de presupuesto; **Premium con Google Play**; avisos centrados que quedan en la campanita; gestos entre páginas; símbolo de la moneda en los campos.
- **29–30**: gasto compartido bloqueado para el amigo y elegir amigos con foto; aviso al borrar un gasto compartido; @usuario propio; tarjeta FLOWI Pro; ahorro de batería; **"solo lo nuevo"** para ahorrar lecturas; años anteriores con Premium (diciembre pasado siempre visible); ingresos por tipo de renta (DIAN) y declaración de renta; Mis productos en Mi negocio.

---

*Para actualizar este archivo: pedirle al asistente "actualiza MEJORAS.md con lo nuevo". Lo arma desde el historial del código (`git log`).*
