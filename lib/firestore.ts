import { db } from './firebase';
import type { ReceiptItem } from '@/lib/receiptItems';
import type { SharedInfo } from '@/lib/shared';
import { BASE_CATEGORY_DEFS, EXPENSE_CATEGORY_DEFS, INCOME_CATEGORY_DEFS } from './categories';
import { collection, query, where, getDocs, serverTimestamp, Timestamp, doc, arrayUnion, orderBy } from 'firebase/firestore';
import { addDoc, updateDoc, deleteDoc, setDoc, setNewDoc } from './db';

export interface Transaction {
  id?: string;
  type: 'gasto' | 'ingreso';
  amount: number;
  category: string;
  description?: string;
  date: Timestamp | Date;
  userId?: string;
  isFixed?: boolean;
  merchant?: string | null;
  paymentMethod?: string | null;
  accountId?: string | null; // cuenta exacta (gana sobre el medio de pago); ver lib/accounts.ts
  countBefore?: string | null; // id de la cuenta donde se cuenta aunque sea de antes de crearla (o del último ajuste)
  business?: boolean;        // "Es del negocio" (Modo negocio); si falta, se deduce de la categoría (lib/business.ts)
  items?: ReceiptItem[];     // productos del recibo escaneado (lib/receiptItems.ts)
  receiptId?: string;        // mismo valor en las partes de una compra repartida por categoría
  /** Solo en la app, nunca se guarda: lo que se registró como "tu parte" de un gasto compartido que pagaste tú.
   *  Mientras no te devuelven, `amount` cuenta también lo que te deben (lib/shared.ts → countUnpaidShares). */
  ownAmount?: number;
  commitmentKey?: string | null; // compromiso del mes que paga este gasto ("r:<recordatorio>", "c:<categoría>"; lib/commitments.ts)
  shared?: SharedInfo | null; // gasto compartido: amount es TU parte (lib/shared.ts)
  photoId?: string | null;  // foto de la factura en fl_receipt_photos (lib/receiptPhoto.ts)
  original?: import('./fx').OriginalAmount | null; // pagado en otra moneda (100 USD); amount sigue en la moneda de la persona
  sharedLinkId?: string | null; // te lo compartió un amigo de FLOWI (fl_shared_links)
  householdId?: string | null;  // gasto del hogar (lib/households.ts): se reparte solo entre los miembros
  saleId?: string;           // Mi negocio: une una venta (ingreso) con sus costos (gastos: producto, envío…)
  bizId?: string;            // Mi negocio: de cuál negocio es (si falta, del primero; lib/businesses.ts)
  delivery?: import('./bizDelivery').Delivery | null; // Mi negocio: entrega al cliente (lib/bizDelivery.ts)
  saleItems?: import('./bizProducts').SaleItem[]; // Mi negocio: productos vendidos (costo y precio por unidad)
  _partOf?: string;          // solo en informes (expandByItems): parte por categoría del gasto con este id; no se guarda
}

export interface CustomCategory {
  id?: string;
  label: string;
  icon: string;
  color: string;
  userId: string;
}

// Catálogo completo en lib/categories.ts (gastos, ingresos, comercios y medios de pago)
export const BASE_CATEGORIES = BASE_CATEGORY_DEFS;

export const FIXED_CATEGORIES = [
  'Arriendo', 'Administración', 'Agua', 'Luz', 'EPM', 'Gas natural', 'Efigas', 'Alcanos',
  'Claro Hogar', 'Claro Móvil', 'Netflix', 'Spotify', 'YouTube', 'YT Music', 'Google', 'Play Store', 'Google Play', 'Google AI Pro', 'Google One',
  'Cuota de crédito', 'Gimnasio', 'Empleada', 'Pensión', 'Matrícula', 'SOAT', 'Tecnomecánica',
  'Sura', 'Colsanitas', 'Compensar', 'Nueva EPS', 'FNA', 'Cesantías', 'Impuestos',
  'Internet', 'Medicina prepagada', 'Seguros', 'Cuota de manejo', 'Suscripciones', 'Apps e IA',
  'Música', 'Nube / almacenamiento', 'Natillera', 'Fondo de empleados', 'Cuota alimentaria'
];

export function isFixedExpenseCategory(category: string): boolean {
  if (!category) return false;
  const catLower = category.toLowerCase().trim();
  const isMatchInList = FIXED_CATEGORIES.some(fixed => {
    const fixedLower = fixed.toLowerCase();
    return catLower === fixedLower || catLower.includes(fixedLower) || fixedLower.includes(catLower);
  });
  if (isMatchInList) return true;
  return /servicio|arriendo|renta|suscripcio|suscripció|pension|pensió|matri|seguro|soat|impuesto|plan|fibra|celular|internet|tv|telef/i.test(catLower);
}

export const EXPENSE_CATEGORIES = EXPENSE_CATEGORY_DEFS;
export const INCOME_CATEGORIES = INCOME_CATEGORY_DEFS;

export async function getUserTransactions(userId: string, type?: 'gasto' | 'ingreso') {
  const expensesRef = collection(db, 'fl_expenses');
  let q = query(expensesRef, where('userId', '==', userId));
  
  if (type) {
    q = query(q, where('type', '==', type));
  }

  const querySnapshot = await getDocs(q);
  const transactions = querySnapshot.docs.filter(d => !d.get('deleted')).map(doc => {
    const data = doc.data();
    return {
      id: doc.id,
      ...data,
      date: data.date instanceof Timestamp ? data.date.toDate() : new Date(),
    };
  }) as Transaction[];

  // Ordenar en memoria por fecha descendente
  return transactions.sort((a, b) => {
    const dateA = a.date instanceof Date ? a.date : new Date();
    const dateB = b.date instanceof Date ? b.date : new Date();
    return dateB.getTime() - dateA.getTime();
  });
}

// ── Gastos e ingresos: "solo lo nuevo" (ver components/DataProvider.tsx) ──
// Cada cambio lleva updatedAt (hora del servidor) y borrar es marcar deleted: true. Así cada celular,
// que ya tiene sus movimientos guardados, solo le pide a Firebase lo que cambió desde la última vez.
// Como Firebase no muestra en esa consulta un cambio que todavía no confirmó el servidor, cada cambio
// también se avisa al instante a la pantalla con este evento (funciona igual sin internet).
export const TX_LOCAL_EVENT = 'flowi:tx-local';
export interface TxLocalChange { id: string; data: Record<string, any> | null; merge?: boolean }
function emitTx(change: TxLocalChange) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<TxLocalChange>(TX_LOCAL_EVENT, { detail: change }));
}

export async function addExpense(expense: Omit<Transaction, 'id'> & { userId: string }) {
  const d = doc(collection(db, 'fl_expenses'));
  const date = expense.date || new Date();
  emitTx({ id: d.id, data: { ...expense, date } });
  try {
    await setNewDoc(d, { ...expense, date: expense.date || serverTimestamp(), updatedAt: serverTimestamp() });
  } catch (e) {
    emitTx({ id: d.id, data: null }); // no se pudo guardar (p. ej. permiso negado): se quita de la pantalla
    throw e;
  }
  return { id: d.id, ...expense, date };
}

export async function updateExpense(id: string, expense: Partial<Transaction>) {
  emitTx({ id, data: expense as Record<string, any>, merge: true });
  const docRef = doc(db, 'fl_expenses', id);
  await updateDoc(docRef, { ...expense, updatedAt: serverTimestamp() });
}

export async function deleteExpense(id: string) {
  emitTx({ id, data: null });
  const docRef = doc(db, 'fl_expenses', id);
  await updateDoc(docRef, { deleted: true, updatedAt: serverTimestamp() });
}

// === DEUDAS ===

export interface Debt {
  id?: string;
  userId: string;
  title: string;
  totalAmount: number;
  paidAmount: number;
  status: 'pending' | 'paid';
  createdAt?: Timestamp | Date;
  description?: string;
  interestRate?: number; // Tasa efectiva anual (E.A. %) opcional
  monthlyInsurance?: number | null; // seguro que cobra el banco cada mes, valor fijo (opcional)
  insuranceRate?: number | null;    // o seguro como % mensual del saldo (ej. 0.1 = 0,1 % al mes)
  installment?: number | null;      // cuota fija mensual (opcional)
  termMonths?: number | null;       // plazo en meses (opcional)
  paymentDay?: number | null;       // día del mes en que se paga la cuota (opcional)
  // "debo" = yo le debo a alguien (por defecto); "me_deben" = alguien me debe a mí
  direction?: 'debo' | 'me_deben';
  // Crédito de un banco (con tasa, seguro y cuotas) o préstamo entre personas
  debtKind?: 'banco' | 'persona';
  // Cuenta vinculada: donde está la deuda (p. ej. la tarjeta) o de donde salió / a donde entró la plata
  accountId?: string | null;
  payments?: Array<{
    id: string;
    amount: number;
    date: Timestamp | Date;
    description?: string;
  }>;
}

export async function getUserDebts(userId: string) {
  const debtsRef = collection(db, 'fl_debts');
  const q = query(debtsRef, where('userId', '==', userId));
  const querySnapshot = await getDocs(q);
  
  const debts = querySnapshot.docs.map(doc => {
    const data = doc.data();
    const rawPayments = data.payments || [];
    
    // Mapear los pagos convirtiendo timestamps a Date locales
    const payments = rawPayments.map((p: any) => {
      let finalDate: Date;
      if (p.date instanceof Timestamp) {
        finalDate = p.date.toDate();
      } else if (p.date && typeof p.date === 'object' && 'seconds' in p.date) {
        // Manejar Timestamps serializados como objetos planos en arreglos
        finalDate = new Timestamp(p.date.seconds, p.date.nanoseconds).toDate();
      } else if (p.date) {
        finalDate = new Date(p.date);
      } else {
        finalDate = new Date();
      }
      return {
        ...p,
        date: finalDate,
      };
    });

    return {
      id: doc.id,
      ...data,
      payments,
      createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date(),
    };
  }) as Debt[];

  // Ordenar por fecha de creación descendente
  return debts.sort((a, b) => {
    const dateA = a.createdAt instanceof Date ? a.createdAt : new Date();
    const dateB = b.createdAt instanceof Date ? b.createdAt : new Date();
    return dateB.getTime() - dateA.getTime();
  });
}

export async function addDebt(debt: Omit<Debt, 'id'>) {
  const debtsRef = collection(db, 'fl_debts');
  const docRef = await addDoc(debtsRef, {
    ...debt,
    createdAt: debt.createdAt || serverTimestamp(),
  });
  return { id: docRef.id, ...debt, createdAt: debt.createdAt || new Date() };
}

export async function updateDebt(id: string, debt: Partial<Debt>) {
  const docRef = doc(db, 'fl_debts', id);
  await updateDoc(docRef, debt);
}

export async function deleteDebt(id: string) {
  const docRef = doc(db, 'fl_debts', id);
  await deleteDoc(docRef);
}

// Intereses (y seguro) causados día a día, como los liquidan los bancos colombianos:
//  - tasa E.A. → nominal mes vencido → tasa diaria comercial (÷ 360)
//  - cada abono paga primero los intereses y el seguro pendientes y luego el capital
//  - los centavos se truncan (el banco no redondea hacia arriba)
// accumulatedInterest = todo lo causado desde el inicio (intereses + seguro), de modo que
// lo que se debe hoy = totalAmount − paidAmount + accumulatedInterest.
export function calculateDebtInterest(debt: Debt, now = new Date()): {
  accumulatedInterest: number; interest: number; insurance: number; currentTotal: number; principalLeft: number;
  pendingInterest: number; pendingInsurance: number;
} {
  const base = Math.max(0, debt.totalAmount - debt.paidAmount);
  const defaultResult = { accumulatedInterest: 0, interest: 0, insurance: 0, currentTotal: base, principalLeft: base, pendingInterest: 0, pendingInsurance: 0 };
  const rate = debt.interestRate && debt.interestRate > 0 ? debt.interestRate : 0;
  const insuranceMonthly = debt.monthlyInsurance && debt.monthlyInsurance > 0 ? debt.monthlyInsurance : 0;
  const insurancePct = !insuranceMonthly && debt.insuranceRate && debt.insuranceRate > 0 ? debt.insuranceRate : 0;
  if (!rate && !insuranceMonthly && !insurancePct) return defaultResult;

  const createdDate = debt.createdAt instanceof Date
    ? debt.createdAt
    : (debt.createdAt && 'toDate' in (debt.createdAt as any) ? (debt.createdAt as any).toDate() : new Date());
  if (createdDate.getTime() >= now.getTime()) return defaultResult;

  const nominalMensual = Math.pow(1 + rate / 100, 1 / 12) - 1;
  const dailyRate = (nominalMensual * 12) / 360;
  const dailyInsurance = insuranceMonthly / 30;

  const toD = (v: any) => (v instanceof Date ? v : new Date(v));
  const paymentsByDay = new Map<string, number>();
  for (const p of debt.payments || []) {
    const k = toD(p.date).toLocaleDateString('sv-SE');
    paymentsByDay.set(k, (paymentsByDay.get(k) || 0) + p.amount);
  }
  // Abonos registrados antes de que existiera el historial (o el "monto pagado" inicial)
  const logged = Array.from(paymentsByDay.values()).reduce((s, n) => s + n, 0);
  let principal = Math.max(0, debt.totalAmount - Math.max(0, debt.paidAmount - logged));

  // Lo pendiente se lleva por separado (como lo muestra el banco); cada abono paga primero el seguro,
  // luego los intereses y al final el capital
  let interest = 0, insurance = 0, owedCharges = 0, owedIns = 0, owedInt = 0;
  const day = new Date(createdDate.getTime());
  day.setHours(0, 0, 0, 0);
  const target = new Date(now.getTime());
  target.setHours(0, 0, 0, 0);

  while (day.getTime() < target.getTime()) {
    const i = principal * dailyRate;
    // % del saldo: baja a medida que se paga el capital
    const ins = principal > 0 ? (insurancePct ? (principal * insurancePct) / 100 / 30 : dailyInsurance) : 0;
    interest += i;
    insurance += ins;
    owedCharges += i + ins;
    owedIns += ins;
    owedInt += i;
    day.setDate(day.getDate() + 1);
    const paid = paymentsByDay.get(day.toLocaleDateString('sv-SE')) || 0;
    if (paid > 0) {
      const toCharges = Math.min(paid, owedCharges);
      owedCharges -= toCharges;
      const toIns = Math.min(toCharges, owedIns);
      owedIns -= toIns;
      owedInt = Math.max(0, owedInt - (toCharges - toIns));
      principal = Math.max(0, principal - (paid - toCharges));
    }
  }

  interest = Math.floor(interest);
  insurance = Math.floor(insurance);
  const accumulatedInterest = interest + insurance;
  return {
    accumulatedInterest, interest, insurance,
    principalLeft: Math.floor(principal),
    pendingInterest: Math.floor(owedInt),
    pendingInsurance: Math.floor(owedIns),
    currentTotal: Math.max(0, debt.totalAmount - debt.paidAmount + accumulatedInterest),
  };
}

// Seguro de este mes en pesos (valor fijo, o el % sobre lo que falta de capital)
export function monthlyInsuranceOf(debt: Debt): number {
  if (debt.monthlyInsurance && debt.monthlyInsurance > 0) return debt.monthlyInsurance;
  if (debt.insuranceRate && debt.insuranceRate > 0) {
    return Math.round((calculateDebtInterest(debt).principalLeft * debt.insuranceRate) / 100);
  }
  return 0;
}

// Cuota fija mensual (sistema francés) para un crédito: capital, tasa E.A. y plazo en meses
export function estimateInstallment(amount: number, rateEA: number, months: number, monthlyInsurance = 0): number {
  if (amount <= 0 || months <= 0) return 0;
  const i = Math.pow(1 + (rateEA || 0) / 100, 1 / 12) - 1;
  const base = i > 0 ? (amount * i) / (1 - Math.pow(1 + i, -months)) : amount / months;
  return Math.round(base + monthlyInsurance);
}

// Próxima fecha de pago de la cuota (desde hoy, incluido). La primera cuota cae al menos
// 20 días después de tomar el crédito (si se tomó el 5 de nov y se paga los 15, la primera es el 15 de dic)
export function nextDebtPaymentDate(debt: Debt, now = new Date()): Date | null {
  if (!debt.paymentDay) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const created = debt.createdAt instanceof Date ? debt.createdAt
    : (debt.createdAt && 'toDate' in (debt.createdAt as any) ? (debt.createdAt as any).toDate() : null);
  const earliest = created ? new Date(created.getTime() + 20 * 86400000) : today;
  for (const o of [0, 1, 2]) {
    const y = today.getFullYear(), m = today.getMonth() + o;
    const last = new Date(y, m + 1, 0).getDate();
    const d = new Date(y, m, Math.min(debt.paymentDay, last));
    if (d >= today && d >= earliest) return d;
  }
  return null;
}

export interface UserProfile {
  id?: string;
  name?: string;
  email?: string;
  photoURL?: string;
  role?: string;
  phone?: string;
  currency?: string;
  createdAt?: Timestamp | Date;
  activeDays?: number;
  firstActiveDay?: string;
  lastActiveDay?: string;
  txCount?: number;
  lastTxDay?: string;
}

export async function getAllUsers() {
  const usersRef = collection(db, 'users');
  const querySnapshot = await getDocs(usersRef);
  return querySnapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data(),
    createdAt: doc.data().createdAt instanceof Timestamp ? doc.data().createdAt.toDate() : new Date(),
  })) as UserProfile[];
}

export async function updateUserProfile(userId: string, data: any) {
  const docRef = doc(db, 'users', userId);
  await setDoc(docRef, data, { merge: true });
}

export async function hideBaseCategory(userId: string, label: string) {
  const docRef = doc(db, 'users', userId);
  await setDoc(docRef, { hiddenCategories: arrayUnion(label) }, { merge: true });
}
// Omite un compromiso solo en un mes (entrada "YYYY-MM|clave", ver lib/commitments.ts)
export async function skipCommitment(userId: string, entry: string) {
  await setDoc(doc(db, 'users', userId), { commitmentSkips: arrayUnion(entry) }, { merge: true });
}
// Ya respondió si quiere recordatorio para este gasto fijo ("c:arriendo"): no se vuelve a preguntar
export async function answerReminderAsk(userId: string, key: string) {
  await setDoc(doc(db, 'users', userId), { reminderAsks: arrayUnion(key) }, { merge: true });
}
// Marca un mes (YYYY-MM) como cerrado, ver lib/monthClose.ts
export async function closeMonth(userId: string, month: string) {
  await setDoc(doc(db, 'users', userId), { closedMonths: arrayUnion(month) }, { merge: true });
}
export async function getCustomCategories(userId: string) {
  const categoriesRef = collection(db, 'fl_customCategories');
  const q = query(categoriesRef, where('userId', '==', userId));
  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as CustomCategory[];
}

export async function addCustomCategory(category: Omit<CustomCategory, 'id'>) {
  const categoriesRef = collection(db, 'fl_customCategories');
  const docRef = await addDoc(categoriesRef, category);
  return docRef.id;
}

export async function updateCustomCategory(id: string, category: Partial<CustomCategory>) {
  const docRef = doc(db, 'fl_customCategories', id);
  await updateDoc(docRef, category);
}

export async function deleteCustomCategory(id: string) {
  const docRef = doc(db, 'fl_customCategories', id);
  await deleteDoc(docRef);
}

// ─── REMINDERS (RECORDATORIOS) ──────────────────────────────────────────────
export interface ReminderAlert {
  id: string;
  value: number;
  unit: 'minutes' | 'hours' | 'days';
}

export interface Reminder {
  id?: string;
  userId: string;
  // true = pago (dinero); false = evento o tarea (reunión, cita…). Si falta, se deduce:
  // es pago si tiene valor, categoría o comercio (ver isPaymentReminder en lib/reminderDue.ts)
  isPayment?: boolean;
  title: string;               // "Pagar arriendo"
  description?: string;        // nota opcional
  category?: string;           // mismo tipo que Transaction.category
  type: 'once' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'budget_alert';
  time: string;                // "08:30" en formato HH:mm
  dayOfWeek?: number;          // 0-6 para weekly (0=Domingo, 1=Lunes...)
  dayOfMonth?: number;         // 1-31 para monthly
  budgetPercent?: number;      // solo si type === 'budget_alert' — ej: 80
  sound: boolean;
  pushEnabled: boolean;
  inAppEnabled: boolean;
  active: boolean;
  createdAt?: Timestamp | Date;
  lastTriggered?: Timestamp | Date | null;
  date?: string; // YYYY-MM-DD: la fecha de 'once', o el día y mes que se repite cada año en 'yearly'
  alerts?: ReminderAlert[]; // Alertas múltiples relativas al tiempo principal
  paidDates?: string[];     // Vencimientos ya pagados (YYYY-MM-DD de cada ocurrencia)
  everyMonths?: number;     // monthly: cada cuántos meses (1 por defecto; 3 = trimestral, p. ej. cambio de aceite)
  startMonth?: string | null; // monthly con everyMonths > 1: un mes en que sí toca (YYYY-MM)
  amount?: number | null;   // valor aproximado del pago (opcional)
  merchant?: string | null; // comercio dentro de la categoría (Claude en "Apps e IA"): separa pagos parecidos
}

export async function getUserReminders(userId: string): Promise<Reminder[]> {
  const ref = collection(db, 'fl_reminders');
  const q = query(ref, where('userId', '==', userId), orderBy('createdAt', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map(d => {
    const data = d.data();
    return {
      id: d.id,
      ...data,
      createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : data.createdAt,
      lastTriggered: data.lastTriggered instanceof Timestamp ? data.lastTriggered.toDate() : data.lastTriggered,
    };
  }) as Reminder[];
}

export async function addReminder(reminder: Omit<Reminder, 'id'>): Promise<string> {
  const ref = collection(db, 'fl_reminders');
  const docRef = await addDoc(ref, { 
    ...reminder, 
    createdAt: serverTimestamp(),
    lastTriggered: null 
  });
  return docRef.id;
}

export async function updateReminder(id: string, data: Partial<Reminder>) {
  const docRef = doc(db, 'fl_reminders', id);
  // Si mandamos un Date para lastTriggered, se guarda como Timestamp de Firebase
  await updateDoc(docRef, data);
}

// Marca como pagado un vencimiento puntual; el recordatorio sigue activo para los siguientes
export async function markReminderPaid(id: string, dueDateKey: string) {
  await updateDoc(doc(db, 'fl_reminders', id), { paidDates: arrayUnion(dueDateKey) });
}

export async function deleteReminder(id: string) {
  const docRef = doc(db, 'fl_reminders', id);
  await deleteDoc(docRef);
}

// ─── NOTAS (NOTES) ─────────────────────────────────────────────────────────

export interface Note {
  id?: string;
  userId: string;
  title: string;
  content: string;
  color: string; // Hex color or predefined color name for Google Keep style
  createdAt?: Timestamp | Date;
  updatedAt?: Timestamp | Date;
}

export async function getUserNotes(userId: string): Promise<Note[]> {
  const ref = collection(db, 'fl_notes');
  const q = query(ref, where('userId', '==', userId), orderBy('updatedAt', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map(d => {
    const data = d.data();
    return {
      id: d.id,
      ...data,
      createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : data.createdAt,
      updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : data.updatedAt,
    };
  }) as Note[];
}

export async function addNote(note: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const ref = collection(db, 'fl_notes');
  const docRef = await addDoc(ref, { 
    ...note, 
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return docRef.id;
}

export async function updateNote(id: string, data: Partial<Note>) {
  const docRef = doc(db, 'fl_notes', id);
  await updateDoc(docRef, {
    ...data,
    updatedAt: serverTimestamp()
  });
}

export async function deleteNote(id: string) {
  const docRef = doc(db, 'fl_notes', id);
  await deleteDoc(docRef);
}


// ─── METAS DE AHORRO (GOALS) ───────────────────────────────────────────────

export type GoalPriority = 'alta' | 'media' | 'baja';

export interface GoalMovement {
  amount: number;  // positivo = ahorro, negativo = retiro
  date: string;    // ISO
  note?: string;
}

export interface Goal {
  id?: string;
  userId: string;
  name: string;
  emoji: string;
  targetAmount: number;
  savedAmount: number;
  priority: GoalPriority;
  deadline?: string | null; // YYYY-MM
  movements?: GoalMovement[];
  completedAt?: string | null;
  createdAt?: Timestamp | Date;
  // Dónde está guardada la plata de la meta (una inversión: Cajita de Nu, CDT, fondo…).
  // Si está enlazada, lo ahorrado es el valor de esa inversión y no hace falta registrarlo a mano.
  linkedInvestmentId?: string | null;
  linkedName?: string; // solo en la app (no se guarda): nombre de la inversión enlazada
}

export async function addGoal(goal: Omit<Goal, 'id' | 'createdAt'>): Promise<string> {
  const docRef = await addDoc(collection(db, 'fl_goals'), { ...goal, createdAt: serverTimestamp() });
  return docRef.id;
}

export async function updateGoal(id: string, data: Partial<Goal>) {
  await updateDoc(doc(db, 'fl_goals', id), data);
}

export async function deleteGoal(id: string) {
  await deleteDoc(doc(db, 'fl_goals', id));
}

// Registra un ahorro (o retiro, con monto negativo) y actualiza el acumulado
export async function addGoalMovement(goal: Goal, amount: number, note?: string) {
  if (!goal.id) return;
  const savedAmount = Math.max(0, goal.savedAmount + amount);
  const movement: GoalMovement = { amount, date: new Date().toISOString(), ...(note ? { note } : {}) };
  const reached = savedAmount >= goal.targetAmount;
  await updateDoc(doc(db, 'fl_goals', goal.id), {
    savedAmount,
    movements: arrayUnion(movement),
    completedAt: reached ? (goal.completedAt || movement.date) : null,
  });
  return { savedAmount, reached };
}


// ─── INVERSIONES (CDT) ─────────────────────────────────────────────────────
// Plata guardada a plazo: no es un gasto ni cuenta en lo disponible del mes.
// Por privacidad no se guardan números de CDT, de cuenta ni nombres de titulares.

export interface InvestmentPeriod {
  startDate: string;     // YYYY-MM-DD
  maturityDate: string;  // YYYY-MM-DD
  amount: number;
  rateEA: number;
  interest: number;      // intereses brutos del periodo
  outcome: 'renovado' | 'pagado';
}

export interface Investment {
  id?: string;
  userId: string;
  // cdt: plazo fijo · ahorro: cuenta que paga intereses (Nu, Lulo, Pibank…) ·
  // fondo: acciones o fondos con valor que sube y baja (Trii, tyba, FIC) · pension: pensión voluntaria
  kind: InvestmentKind;
  bank: string;                // entidad o plataforma
  currentValue?: number | null; // fondo/pensión: valor actual que la persona actualiza
  valueAt?: string | null;      // cuándo se actualizó ese valor
  // Solo fondos y acciones (kind 'fondo'): no tienen tasa fija, su valor sube y baja
  assetType?: 'fondo' | 'acciones' | null;
  symbol?: string | null;       // acciones: símbolo (CELSIA, ECOPETROL, VOO…)
  units?: number | null;        // acciones: número de acciones
  dividends?: number | null;    // acciones: dividendos recibidos en total
  yearReturn?: number | null;   // fondos: rentabilidad del último año en % (solo de referencia, no se usa para calcular)
  amount: number;              // capital
  rateEA: number;              // tasa efectiva anual, en %
  nominalRate?: number | null; // tasa nominal que muestra el banco (opcional)
  // Ahorro: cada cuánto suma los intereses al saldo. 'dia' (por defecto: Nu, Lulo…) o al cerrar cada mes o trimestre (FNA)
  payEvery?: 'dia' | 'mes' | 'trimestre' | null;
  startDate: string;           // YYYY-MM-DD (apertura o última renovación)
  maturityDate: string;        // YYYY-MM-DD
  bankInterest?: number | null; // intereses del periodo según el banco; si falta, se estiman
  withholdingPct: number;      // retención en la fuente sobre los intereses, en %
  autoRenew?: boolean;
  note?: string;
  status: 'activo' | 'cerrado';
  closedAt?: string | null;
  history?: InvestmentPeriod[];
  // Plata que entró al CDT desde una cuenta (apertura, abono o renovación con más capital).
  // accountId null = ya estaba ahorrada: no se descuenta de ninguna cuenta.
  fundings?: InvestmentFunding[];
  // Plata que volvió a una cuenta (al pagarlo o al retirar parte al renovar)
  payouts?: InvestmentFunding[];
  // Ajustes de saldo hechos a mano (ahorros) o de valor (fondos), para el historial
  adjustments?: { at: string; from: number; to: number }[];
  // Ahorro programado (FNA, cuotas fijas): cada mes, el día `day`, la app registra sola un depósito de `amount`
  // desde `accountId` (null = no se descuenta de ninguna cuenta). Solo desde `since` (aaaa-mm-dd).
  // `skipped`: meses ('aaaa-mm') cuyo aporte la persona borró: no se vuelven a registrar.
  autoDeposit?: { amount: number; day: number; accountId: string | null; since: string; skipped?: string[] } | null;
  createdAt?: Timestamp | Date;
}

export interface InvestmentFunding {
  at: string;               // ISO
  amount: number;
  accountId: string | null;
  kind: 'apertura' | 'abono' | 'renovacion' | 'pago' | 'deposito' | 'retiro';
  auto?: string;            // aporte automático del mes 'aaaa-mm' (ver Investment.autoDeposit)
}

export type InvestmentKind = 'cdt' | 'ahorro' | 'fondo' | 'pension';

export async function addInvestment(inv: Omit<Investment, 'id' | 'createdAt'>): Promise<string> {
  const docRef = await addDoc(collection(db, 'fl_investments'), { ...inv, createdAt: serverTimestamp() });
  return docRef.id;
}

/** Agrega aportes sin repetir: los automáticos son idénticos en todos los celulares, así que arrayUnion no los duplica. */
export async function addInvestmentFundings(id: string, list: InvestmentFunding[]) {
  if (!list.length) return;
  await updateDoc(doc(db, 'fl_investments', id), { fundings: arrayUnion(...list) });
}

export async function updateInvestment(id: string, data: Partial<Investment>) {
  await updateDoc(doc(db, 'fl_investments', id), data);
}

export async function deleteInvestment(id: string) {
  await deleteDoc(doc(db, 'fl_investments', id));
}


// ─── CUENTAS Y TRANSFERENCIAS ──────────────────────────────────────────────
// El saldo de una cuenta parte del "saldo base" que la persona escribe (o ajusta) en una fecha,
// y desde ahí lo mueven los gastos/ingresos de esa cuenta y las transferencias. Ver lib/accounts.ts.
// Por privacidad no se guardan números de cuenta.

export type AccountKind = 'banco' | 'billetera' | 'efectivo' | 'credito';

export interface Account {
  id?: string;
  userId: string;
  name: string;              // "Bancolombia", "Nequi", "Efectivo"…
  kind: AccountKind;
  methods: string[];         // medios de pago que caen en esta cuenta ("Bancolombia", "Tarjeta débito")
  isDefault?: boolean;       // recibe los movimientos que no dicen con qué se pagaron
  purpose?: 'gastar' | 'ahorro'; // 'ahorro' no cuenta en "Hoy puedes gastar" (por defecto 'gastar')
  baseBalance: number;       // saldo en baseAt (en crédito: negativo = lo que se debe)
  creditLimit?: number;      // solo tarjetas de crédito: cupo total
  // Tarjetas: cómo se pagan. 'total' = todo cada mes; 'fijo' = un pago fijo al mes (cuotas o abono que eliges)
  payMode?: 'total' | 'fijo';
  payAmount?: number;        // con 'fijo': lo que pagas cada mes
  payDay?: number;           // día del mes en que pagas la tarjeta
  baseAt: string;            // ISO
  adjustments?: { at: string; from: number; to: number }[];
  // Movimientos marcados "contar aunque sea de antes" que un ajuste posterior ya incluyó ('tx:<id>' o 'tr:<id>'):
  // dejan de sumarse; si no, el saldo no quedaría en el número que la persona escribió.
  absorbed?: string[];
  confirmedAt?: string;     // última vez que la persona confirmó que el saldo cuadra con el banco
  archived?: boolean;
  createdAt?: Timestamp | Date;
}

export interface Transfer {
  id?: string;
  userId: string;
  fromId: string;
  toId: string;
  amount: number;
  date: string;              // ISO
  note?: string;
  countBefore?: boolean;     // contarlo aunque sea de antes de crear (o ajustar) las cuentas
  createdAt?: Timestamp | Date;
}

export async function addAccount(a: Omit<Account, 'id' | 'createdAt'>): Promise<string> {
  const ref = await addDoc(collection(db, 'fl_accounts'), { ...a, createdAt: serverTimestamp() });
  return ref.id;
}
export async function updateAccount(id: string, data: Partial<Account>) {
  await updateDoc(doc(db, 'fl_accounts', id), data);
}
export async function deleteAccount(id: string) {
  await deleteDoc(doc(db, 'fl_accounts', id));
}
export async function addTransfer(t: Omit<Transfer, 'id' | 'createdAt'>): Promise<string> {
  const ref = await addDoc(collection(db, 'fl_transfers'), { ...t, createdAt: serverTimestamp() });
  return ref.id;
}
export async function updateTransfer(id: string, data: Partial<Transfer>) {
  await updateDoc(doc(db, 'fl_transfers', id), data);
}
export async function deleteTransfer(id: string) {
  await deleteDoc(doc(db, 'fl_transfers', id));
}
