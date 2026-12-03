'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronLeft, FileText, ShieldCheck } from 'lucide-react';
import { FREE_LIMITS, PLANS } from '@/lib/plans';
import { formatCurrency } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/hooks/useAuth';
import { Header } from '@/components/layout/Header';
import { BottomNav } from '@/components/layout/BottomNav';
import { UI_EN, UPDATED_EN, privacyEn, termsEn } from './content-en';
import { UI_PT, UPDATED_PT, privacyPt, termsPt } from './content-pt';

// Política de tratamiento de datos (Ley 1581 de 2012 y Decreto 1377 de 2013) y términos de uso.
// Página pública: se puede leer sin iniciar sesión (la enlaza la portada antes de entrar).

const UPDATED = '26 de noviembre de 2026';
const WHATSAPP = 'https://wa.me/573104604592';
const EMAIL = 'soporteflowiapp@gmail.com';

import type { Block } from './content-en';

const PRIVACY: Block[] = [
  {
    title: '1. Quién trata tus datos',
    body: [
      'FLOWI es una aplicación de finanzas personales hecha en Colombia por un desarrollador independiente, que es el responsable del tratamiento de tus datos.',
      'Para cualquier consulta, reclamo o solicitud sobre tus datos escríbenos al correo ' + EMAIL + ' o por WhatsApp al +57 310 460 4592 (también desde el botón de WhatsApp en la parte de arriba de la app).',
    ],
  },
  {
    title: '2. Qué datos guardamos',
    body: [[
      'De tu cuenta de Google: nombre, correo y foto de perfil. No conocemos tu contraseña de Google.',
      'Lo que tú registras: gastos, ingresos, deudas, cuentas (nombre del banco y saldo, nunca números de cuenta), inversiones y ahorros, metas, presupuestos, recordatorios, notas y ventas de tu negocio.',
      'Datos de uso: los días en que abres la app y tu racha, para mostrártelos y entender cómo se usa FLOWI.',
      'Notificaciones: un identificador de tu celular para enviarte recordatorios, si los activas.',
      'Amigos y chat: tu nombre, foto y @usuario (lo único que ven otras personas), tus amigos, los mensajes que envías y recibes en el chat, los chats que bloqueas con PIN, la duración de los mensajes temporales y los contactos que bloqueas.',
      'Ranking del mes: cuántos días registraste algo en el mes. Solo si aceptas aparecer, otras personas ven tu nombre, foto, @usuario y ese número de días; nunca tus montos ni tus categorías. Puedes ocultarte cuando quieras.',
      'Reportes: si reportas a alguien, guardamos el motivo, lo que escribas y los últimos mensajes que esa persona te envió, para revisarlo.',
      'Pagos: referencia, plan, valor, fecha y estado. FLOWI no ve ni guarda los datos de tu tarjeta o de tu cuenta bancaria; esos los maneja Wompi.',
      'Comprobantes de transferencia: si pagas por transferencia, guardamos la imagen que subes para poder verificar el pago.',
    ]],
  },
  {
    title: '3. Para qué los usamos',
    body: [[
      'Mostrarte tus finanzas, cálculos, resúmenes y recordatorios.',
      'Enviarte notificaciones que tú activaste (pagos próximos, resumen del día, vencimiento de tu plan).',
      'Activar y administrar tu plan Premium.',
      'Darte soporte, corregir errores y mejorar la app.',
    ], 'No vendemos, alquilamos ni compartimos tus datos con fines publicitarios. FLOWI no tiene publicidad.'],
  },
  {
    title: '4. Quién más puede verlos',
    body: [
      'Cada cuenta ve únicamente su propia información. El administrador de FLOWI puede consultar la información de las cuentas solo para dar soporte, revisar pagos y corregir errores, y la trata con total confidencialidad.',
      'Los mensajes del chat solo los ven las dos personas de la conversación. El administrador solo ve los mensajes que alguien le envía al hacer un reporte.',
      'Usamos estos proveedores, que tratan los datos por encargo nuestro:',
      [
        'Google Firebase: inicio de sesión, almacenamiento de los datos y notificaciones. Sus servidores pueden estar fuera de Colombia (por ejemplo, en Estados Unidos), lo que implica una transferencia internacional de datos que autorizas al usar FLOWI.',
        'Wompi (Bancolombia): procesa los pagos con tarjeta, Nequi, PSE o Bancolombia.',
        'Paddle (Paddle.com Market Limited): para pagos desde fuera de Colombia es el revendedor de FLOWI Premium; recibe tu correo, país y datos de pago para cobrar y emitir la factura, y FLOWI no ve tu tarjeta.',
        'OpenRouter: solo si conectas el asistente con IA. La frase que dictas o la foto del recibo se envía al modelo gratuito para entenderla; esas fotos no se guardan en FLOWI. La clave de conexión queda solo en tu celular.',
      ],
    ],
  },
  {
    title: '5. Tus derechos',
    body: [
      'Como titular de tus datos puedes, en cualquier momento:',
      [
        'Conocer, actualizar y corregir tus datos.',
        'Pedir prueba de la autorización que nos diste.',
        'Saber qué uso le hemos dado a tus datos.',
        'Revocar la autorización y pedir que borremos tus datos.',
        'Presentar quejas ante la Superintendencia de Industria y Comercio (SIC) si consideras que no se respetaron tus derechos.',
      ],
      'Escríbenos al correo ' + EMAIL + ' o por WhatsApp. Respondemos las consultas en máximo 10 días hábiles y los reclamos en máximo 15 días hábiles, como indica la ley.',
    ],
  },
  {
    title: '6. Cuánto tiempo los guardamos y cómo borrar tu cuenta',
    body: [
      'Mientras tengas tu cuenta en FLOWI. Si pides borrarla, eliminamos tus datos en máximo 15 días hábiles, salvo el registro de los pagos realizados, que se conserva el tiempo que exige la ley.',
      'Los mensajes temporales se borran solos cuando vence el tiempo elegido. Los reportes del chat se conservan mientras se revisan y para prevenir abusos.',
      'Para eliminar tu cuenta de FLOWI tú mismo:',
      [
        'Abre FLOWI e inicia sesión.',
        'Ve a Configuración → Datos y Privacidad.',
        'Toca "Eliminar mi cuenta" y confírmalo. Se borran al instante tu perfil, tus gastos, ingresos, deudas, cuentas, metas, ahorros, recordatorios, recibos, tus amigos y tus chats con todos sus mensajes.',
      ],
      'También puedes pedirlo sin entrar a la app escribiendo al correo ' + EMAIL + ' desde el correo con el que te registraste. Solo se conserva el registro de los pagos de Premium (fecha, valor y plan), sin tus otros datos, por el tiempo que exige la ley.',
    ],
  },
  {
    title: '7. Seguridad',
    body: [
      'La conexión con FLOWI va cifrada, el acceso es con tu cuenta de Google y la base de datos tiene reglas que impiden que una cuenta lea la información de otra. Aun así, ningún sistema es 100 % seguro: cuida el acceso a tu celular y a tu cuenta de Google.',
    ],
  },
  {
    title: '8. Menores de edad',
    body: ['FLOWI está pensada para mayores de 18 años. Si eres menor, úsala con la autorización de tu madre, padre o representante.'],
  },
  {
    title: '9. Cambios a esta política',
    body: ['Si cambiamos algo importante te avisaremos dentro de la app. Esta política rige desde el ' + UPDATED + '.'],
  },
];

const plansText = PLANS.map(p => `${p.label}: ${formatCurrency(p.price, 'COP')}`).join(' · ');

const TERMS: Block[] = [
  {
    title: '1. Qué es FLOWI',
    body: [
      'FLOWI es una herramienta para organizar tu plata. No es un banco, no mueve tu dinero, no se conecta a tus cuentas bancarias y no da asesoría financiera ni de inversión.',
      'Los cálculos (“Hoy puedes gastar”, intereses de CDT y deudas, proyecciones, resúmenes) son estimaciones a partir de lo que tú registras. Confirma siempre los valores oficiales con tu banco o entidad.',
    ],
  },
  {
    title: '2. Tu cuenta',
    body: ['Entras con tu cuenta de Google. Eres responsable de la información que registras y del acceso a tu celular y a tu cuenta.'],
  },
  {
    title: '3. Plan gratis',
    body: [
      'FLOWI es gratis para siempre, con estos límites:',
      [
        'Gastos, ingresos, deudas, cuentas, recordatorios y notas: ilimitados.',
        `Inversiones y ahorros activos: ${FREE_LIMITS.investments}.`,
        `Metas activas: ${FREE_LIMITS.goals}.`,
        `Recibos leídos con foto: ${FREE_LIMITS.receiptsPerDay} al día.`,
        'Mi negocio: solo el mes actual.',
      ],
      'Si algún día cambiamos estos límites te avisaremos antes, y nunca borraremos lo que ya registraste.',
    ],
  },
  {
    title: '4. FLOWI Premium',
    body: [
      `Premium quita los límites del plan gratis. Precios: ${plansText}.`,
      [
        'Es un pago único por el periodo que eliges. No es un cobro automático: no guardamos tu tarjeta y el plan no se renueva solo.',
        'Si renuevas antes de que termine, el nuevo periodo se suma al tiempo que te queda.',
        'Puedes pagar con Wompi (tarjeta, Nequi, PSE o Bancolombia), y Premium se activa apenas Wompi aprueba el pago. También puedes pagar por transferencia y subir el comprobante; en ese caso se activa cuando verificamos que llegó el dinero.',
        'Quienes ya usaban FLOWI antes del 9 de noviembre de 2026 reciben Premium de regalo hasta el 9 de diciembre de 2026.',
        'Fuera de Colombia, Premium se vende a través de Paddle (Paddle.com Market Limited), que actúa como revendedor y comerciante registrado: cobra en euros o dólares, incluye los impuestos de tu país (como el IVA) y su propia política de compra aplica a ese pago. Precios: mensual €4,99 / US$4,99 y anual €39,99 / US$39,99, pago único sin renovación automática.',
      ],
    ],
  },
  {
    title: '5. Cuando vence Premium',
    body: ['Te avisamos unos días antes. Si no renuevas, vuelves al plan gratis: tus datos siguen ahí y puedes verlos, solo no podrás agregar más de lo que permite el plan gratis.'],
  },
  {
    title: '6. Devoluciones',
    body: ['Si pagaste por error, se te cobró dos veces o el pago no activó Premium, escríbenos al correo ' + EMAIL + ' o por WhatsApp dentro de los 5 días hábiles siguientes al pago. Revisamos tu caso y, si corresponde, te devolvemos el dinero por el mismo medio o por transferencia. Esto no limita los derechos que te da el Estatuto del Consumidor (Ley 1480 de 2011).'],
  },
  {
    title: '7. Asistente con IA',
    body: ['Es opcional y gratuito, usa los modelos gratuitos de OpenRouter y está sujeto a sus condiciones. La IA puede equivocarse: revisa siempre lo que llena antes de guardar.'],
  },
  {
    title: '8. Disponibilidad y responsabilidad',
    body: ['Hacemos lo posible para que FLOWI funcione siempre, pero puede haber fallas o pausas por mantenimiento. FLOWI no responde por decisiones financieras tomadas con base en la app ni por pérdidas causadas por datos mal registrados o por fallas de terceros (Google, Wompi, OpenRouter, tu operador o tu banco).'],
  },
  {
    title: '9. Uso adecuado',
    body: [
      'No uses FLOWI para actividades ilegales ni intentes acceder a información de otras personas o afectar el funcionamiento de la app. Si pasa, podemos suspender la cuenta.',
      'Reglas del chat con amigos. No está permitido enviar:',
      [
        'Acoso, insultos, amenazas o discursos de odio.',
        'Estafas, cobros falsos, enlaces engañosos o pedidos de contraseñas o códigos.',
        'Contenido sexual, violento o que involucre a menores de edad.',
        'Spam, publicidad o cadenas.',
      ],
      'Puedes bloquear a cualquier persona (ninguno le podrá escribir al otro) y reportarla desde los tres puntos ⋮ del chat. Revisamos cada reporte y podemos borrar mensajes y suspender o eliminar la cuenta de quien no cumpla estas reglas. Si hay un peligro inmediato, comunícate con las autoridades.',
    ],
  },
  {
    title: '10. Cambios y ley aplicable',
    body: ['Si cambiamos estos términos te avisaremos dentro de la app. Se rigen por las leyes de Colombia. Vigentes desde el ' + UPDATED + '.'],
  },
];

function Section({ id, icon: Icon, title, intro, blocks, updated }: { id: string; icon: typeof ShieldCheck; title: string; intro: string; blocks: Block[]; updated: string }) {
  return (
    <section id={id} className="scroll-mt-40 glass-card rounded-3xl border border-glass-border p-5 md:p-7 space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-accent/15 flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5 text-accent" />
        </div>
        <div>
          <h2 className="text-xl md:text-2xl font-bold font-syne text-text-primary">{title}</h2>
          <p className="text-xs text-text-muted">{updated}</p>
        </div>
      </div>
      <p className="text-sm text-text-secondary leading-relaxed">{intro}</p>
      {blocks.map(b => (
        <div key={b.title} className="space-y-2">
          <h3 className="font-semibold text-accent">{b.title}</h3>
          {b.body.map((p, i) => Array.isArray(p) ? (
            <ul key={i} className="list-disc pl-5 space-y-1 text-sm text-text-secondary leading-relaxed marker:text-accent/60">
              {p.map(li => <li key={li}>{li}</li>)}
            </ul>
          ) : (
            <p key={i} className="text-sm text-text-secondary leading-relaxed">{p}</p>
          ))}
        </div>
      ))}
    </section>
  );
}

export default function LegalPage() {
  const { lang } = useT();
  const ui = lang === 'en' ? UI_EN : lang === 'pt' ? UI_PT : null;
  const privacy = lang === 'en' ? privacyEn(EMAIL) : lang === 'pt' ? privacyPt(EMAIL) : PRIVACY;
  const terms = lang === 'en' ? termsEn(EMAIL) : lang === 'pt' ? termsPt(EMAIL) : TERMS;
  const updated = lang === 'en' ? UI_EN.updated(UPDATED_EN) : lang === 'pt' ? UI_PT.updated(UPDATED_PT) : `Actualizada el ${UPDATED}`;
  // Con sesión iniciada se ve como el resto de la app (encabezado y menú de abajo); en la portada, sin ellos
  const { user } = useAuth();
  const inApp = !!user;
  // Como la barra de filtros de Inicio: sin fondo arriba (se ve el tema) y con el color del tema solo al bajar
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const back = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.href = '/';
  };

  return (
    <div className="relative min-h-screen flex flex-col bg-deep text-text-primary">
      {inApp && <Header />}
      <main className={`relative flex-1 max-w-3xl mx-auto w-full px-4 space-y-5 ${inApp ? 'pt-2 pb-32' : 'py-6 md:py-10'}`}>
        {/* Título con la flecha siempre visible al bajar (antes había que subir hasta arriba para volver) */}
        <div className={`sticky z-40 -mx-4 px-4 py-2 flex items-center gap-2 transition-[background-color,border-color] duration-200 border-b ${stuck ? 'bg-[color-mix(in_srgb,var(--bg-deep)_94%,transparent)] backdrop-blur-xl t-line' : 'border-transparent'} ${inApp ? 'top-[var(--header-h,64px)]' : 'top-0'}`}>
          <button type="button" onClick={back} aria-label={ui ? ui.back : 'Volver'}
                  className="w-9 h-9 rounded-full bg-glass border border-glass-border text-text-primary flex items-center justify-center">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-bold font-syne text-text-primary">{ui ? ui.heading : 'Privacidad y términos'}</h1>
        </div>

        <nav className="grid grid-cols-2 gap-2 text-sm">
          <a href="#privacidad" className="rounded-2xl bg-glass border border-glass-border text-text-primary px-4 py-3 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-accent" /> {ui ? ui.privacy : 'Política de privacidad'}
          </a>
          <a href="#terminos" className="rounded-2xl bg-glass border border-glass-border text-text-primary px-4 py-3 flex items-center gap-2">
            <FileText className="w-4 h-4 text-accent" /> {ui ? ui.terms : 'Términos de uso'}
          </a>
        </nav>

        {ui && <p className="text-xs text-text-muted px-1">{ui.note}</p>}

        <Section id="privacidad" icon={ShieldCheck} title={ui ? ui.privacy : 'Política de privacidad'} updated={updated}
                 intro={ui ? ui.privacyIntro : 'Así cuidamos tus datos personales, según la Ley 1581 de 2012 y el Decreto 1377 de 2013 de Colombia. Al crear tu cuenta en FLOWI autorizas el tratamiento de tus datos para lo que se explica aquí.'}
                 blocks={privacy} />

        <Section id="terminos" icon={FileText} title={ui ? ui.terms : 'Términos de uso'} updated={updated}
                 intro={ui ? ui.termsIntro : 'Las reglas para usar FLOWI y su plan Premium. Al usar la app aceptas estos términos.'}
                 blocks={terms} />

        <footer className="text-center text-xs text-text-muted space-y-2 pb-6">
          <p>
            {ui ? ui.questions : '¿Preguntas sobre tus datos o tu plan?'}{' '}
            <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="text-accent hover:opacity-80">{ui ? ui.whatsapp : 'Escríbenos por WhatsApp'}</a>
            {ui ? ui.orEmail : ' o al correo '}
            <a href={`mailto:${EMAIL}`} className="text-accent hover:opacity-80">{EMAIL}</a>
          </p>
          <p><Link href="/" className="hover:text-text-primary">{ui ? ui.backToApp : 'Volver a FLOWI'}</Link></p>
        </footer>
      </main>
      {inApp && <BottomNav />}
    </div>
  );
}
