// IA opcional con las cuentas GRATUITAS de cada persona (FLOWI no paga ni guarda nada en su servidor):
//  1) Gemini de Google: la persona pega su llave gratuita de Google AI Studio.
//  2) OpenRouter: la persona conecta su cuenta con un botón (OAuth PKCE).
// Las llaves quedan solo en este dispositivo. Cada consulta prueba Gemini y luego los modelos gratuitos de
// OpenRouter uno por uno, hasta que alguno responda (askAi). Para recibos, si todo falla, queda el lector
// del celular (lib/receiptOcr.ts).
import { sanitizeReceiptItems } from '@/lib/receiptItems';
import { BASE_CATEGORY_DEFS, normalizeText } from './categories';
import { readReceiptOffline } from './receiptOcr';
import { isFixedExpenseCategory } from './firestore';
import { categorizeText, type ParsedVoiceItem, type ParsedVoiceResult } from './voiceParser';

const KEY_STORAGE = 'flowi_openrouter_key';
const VERIFIER_STORAGE = 'flowi_openrouter_verifier';
const MODELS_CACHE = 'flowi_openrouter_free_models';
const VISION_MODELS_CACHE = 'flowi_openrouter_free_vision_models';
const RECEIPT_TIMEOUT_MS = 40_000;
// Un recibo con todos sus productos es una respuesta larga: los modelos gratuitos pueden tardar más
const RECEIPT_ITEMS_TIMEOUT_MS = 120_000; // recibos largos (20+ productos) tardan más
const MODELS_CACHE_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

export const AI_CALLBACK_PATH = '/configuracion';

function storageGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch {}
}
function storageRemove(key: string) {
  try { localStorage.removeItem(key); } catch {}
}

const GEMINI_KEY = 'flowi_gemini_key';
const GEMINI_MODELS_CACHE = 'flowi_gemini_models_2'; // _2: ahora incluye los "lite"
const GEMINI_SPENT = 'flowi_gemini_spent'; // modelos sin cupo hoy: { modelo: hasta cuándo }

export function getOpenRouterKey(): string | null {
  return storageGet(KEY_STORAGE);
}
export function getGeminiKey(): string | null {
  return storageGet(GEMINI_KEY);
}
/** ¿Hay alguna IA conectada en este dispositivo? (Gemini u OpenRouter) */
export function getAiKey(): string | null {
  return getGeminiKey() || getOpenRouterKey();
}

/** Desconecta OpenRouter */
export function disconnectAi() {
  storageRemove(KEY_STORAGE);
  storageRemove(MODELS_CACHE);
  storageRemove(VISION_MODELS_CACHE);
}
export function disconnectGemini() {
  storageRemove(GEMINI_KEY);
  storageRemove(GEMINI_MODELS_CACHE);
  storageRemove(GEMINI_SPENT);
}

// ── Gemini (Google AI Studio) con la llave gratuita de la persona ─────────
const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';

// Por qué no respondió la IA, para decírselo a la persona con sus palabras
export type AiWhyKind = 'quota' | 'bad-key' | 'busy' | 'timeout' | 'network' | 'no-model' | 'unreadable' | 'failed';
export interface AiWhy { ia: 'Gemini' | 'OpenRouter'; kind: AiWhyKind }
class AiHttpError extends Error { constructor(public kind: AiWhyKind) { super(kind); } }

async function failKind(res: Response): Promise<AiWhyKind> {
  if (res.status === 429 || res.status === 402) return 'quota';
  if (res.status >= 500) return 'busy';
  if (res.status === 401 || res.status === 403) return 'bad-key';
  // Gemini responde 400 (no 401) cuando la llave no sirve
  if (res.status === 400 && /api[ _]key/i.test(await res.text().catch(() => ''))) return 'bad-key';
  if (res.status === 404) return 'no-model';
  return 'failed';
}

// Los modelos de Google cambian: se consultan y se eligen los "flash" (rápidos y con cupo gratis amplio):
// primero los completos y estables más nuevos y después los "lite". Google da a cada modelo su propio cupo
// gratis: si a uno se le acaba, el siguiente todavía puede leer.
async function listGeminiModels(key: string): Promise<string[]> {
  const res = await fetch(`${GEMINI_API}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } });
  if (!res.ok) throw new AiHttpError(await failKind(res));
  const { models } = await res.json();
  const ids: string[] = (models || [])
    .filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m: any) => String(m.name).replace(/^models\//, ''))
    .filter((id: string) => /^gemini-/.test(id) && /flash/.test(id) && !/image|tts|audio|live|embedding|native|computer|robotics/.test(id));
  const version = (id: string) => (/flash-latest$/.test(id) ? 99 : Number(id.match(/^gemini-(\d+(?:\.\d+)?)/)?.[1] || 0));
  const score = (id: string) => (/lite/.test(id) ? 2000 : 0) + (/preview|exp/.test(id) ? 1000 : 0) - version(id);
  ids.sort((a, b) => score(a) - score(b));
  const lite = ids.filter(id => /lite/.test(id));
  return [...ids.filter(id => !/lite/.test(id)).slice(0, 3), ...lite.slice(0, 2)];
}

async function getGeminiModels(key: string): Promise<string[]> {
  const cached = storageGet(GEMINI_MODELS_CACHE);
  if (cached) {
    try {
      const { at, models } = JSON.parse(cached);
      if (Date.now() - at < MODELS_CACHE_MS && models?.length) return models;
    } catch {}
  }
  const models = await listGeminiModels(key);
  if (models.length) storageSet(GEMINI_MODELS_CACHE, JSON.stringify({ at: Date.now(), models }));
  return models;
}

// Cupo agotado (429): Google dice si es el del día o el del minuto, y cuánto esperar
export function readQuota(body: string): { day: boolean; waitMs?: number } {
  const day = /PerDay/i.test(body) || /limit:\s*0\b/.test(body);
  const s = body.match(/"retryDelay":\s*"([\d.]+)s"/)?.[1];
  return { day, ...(s ? { waitMs: Math.ceil(Number(s) * 1000) } : {}) };
}
// El cupo del día vuelve a medianoche del Pacífico: se anota para no perder tiempo con ese modelo
function spentGemini(): Record<string, number> {
  try {
    const all = JSON.parse(storageGet(GEMINI_SPENT) || '{}');
    return Object.fromEntries(Object.entries(all).filter(([, until]) => Number(until) > Date.now())) as Record<string, number>;
  } catch { return {}; }
}
function markGeminiSpent(model: string) {
  const la = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const left = 86_400_000 - (la.getHours() * 3600 + la.getMinutes() * 60 + la.getSeconds()) * 1000;
  storageSet(GEMINI_SPENT, JSON.stringify({ ...spentGemini(), [model]: Date.now() + left }));
}

/** Guarda la llave de Gemini si funciona (la prueba consultando los modelos) */
export async function connectGemini(raw: string): Promise<boolean> {
  const key = raw.trim();
  if (!/^[\w.-]{20,}$/.test(key)) return false; // "AIza…" o las nuevas "AQ.…"
  const models = await listGeminiModels(key).catch(() => null);
  if (!models?.length) return false;
  storageSet(GEMINI_KEY, key);
  storageRemove(GEMINI_SPENT);
  storageSet(GEMINI_MODELS_CACHE, JSON.stringify({ at: Date.now(), models }));
  return true;
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach(b => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Paso 1: enviar al usuario a OpenRouter para que autorice (crea su cuenta gratis si no tiene)
export async function startOpenRouterConnect() {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(48)));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  storageSet(VERIFIER_STORAGE, verifier);
  const callback = `${window.location.origin}${AI_CALLBACK_PATH}`;
  window.location.href = `https://openrouter.ai/auth?callback_url=${encodeURIComponent(callback)}&code_challenge=${base64Url(digest)}&code_challenge_method=S256`;
}

// Paso 2: al volver con ?code=..., cambiar el código por la clave del usuario
export async function completeOpenRouterConnect(code: string): Promise<boolean> {
  const verifier = storageGet(VERIFIER_STORAGE);
  if (!verifier) return false;
  const res = await fetch('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
  });
  storageRemove(VERIFIER_STORAGE);
  if (!res.ok) return false;
  const data = await res.json();
  if (!data?.key) return false;
  storageSet(KEY_STORAGE, data.key);
  return true;
}

// Los modelos gratuitos cambian con el tiempo: se consultan y se eligen los mejores disponibles
const PREFERRED_MODELS = ['llama-3.3-70b', 'gemini', 'deepseek', 'qwen', 'mistral-small', 'llama'];

async function getFreeModels(key: string): Promise<string[]> {
  const cached = storageGet(MODELS_CACHE);
  if (cached) {
    try {
      const { at, models } = JSON.parse(cached);
      if (Date.now() - at < MODELS_CACHE_MS && models?.length) return models;
    } catch {}
  }
  const res = await fetch('https://openrouter.ai/api/v1/models', { headers: { Authorization: `Bearer ${key}` } });
  if (!res.ok) return [];
  const { data } = await res.json();
  const free: string[] = (data || [])
    .filter((m: any) => String(m.id).endsWith(':free') || (m.pricing?.prompt === '0' && m.pricing?.completion === '0'))
    .map((m: any) => String(m.id));
  const rank = (id: string) => {
    const i = PREFERRED_MODELS.findIndex(p => id.includes(p));
    return i === -1 ? PREFERRED_MODELS.length : i;
  };
  const models = free.sort((a, b) => rank(a) - rank(b)).slice(0, 3);
  storageSet(MODELS_CACHE, JSON.stringify({ at: Date.now(), models }));
  return models;
}

// Solo se consulta la IA cuando el analizador local no quedó seguro
export function needsAiHelp(results: ParsedVoiceItem[]): boolean {
  const txs = results.filter(r => !('kind' in r) || r.kind === 'transaction') as ParsedVoiceResult[];
  if (!txs.length) return false;
  return txs.some(t => t.amount === null || (t.type !== 'deuda' && (t.category === 'Otros' || t.category === 'Otros ingresos')));
}

// Sin las de tipos de negocio (son de cada negocio; la IA no debe sugerirlas a todos)
const EXPENSE_LABELS = BASE_CATEGORY_DEFS.filter(c => c.type === 'gasto' && !c.biz).map(c => c.label);
const INCOME_LABELS = BASE_CATEGORY_DEFS.filter(c => c.type === 'ingreso' && !c.biz).map(c => c.label);

function buildPrompt(customLabels: string[]) {
  return `Eres un asistente que convierte frases dictadas (en español, inglés o portugués) en movimientos de dinero.
Responde SOLO con un JSON: {"movimientos":[{"type":"gasto"|"ingreso"|"deuda","amount":numero,"category":"...","description":"texto corto, en el mismo idioma en que habla la persona (si dicta en inglés o portugués, en ese idioma)","merchant":"comercio o null","debtDirection":"debo"|"me_deben"|null,"debtPerson":"nombre o null"}]}
Reglas:
- Cada monto con su concepto es un movimiento distinto. Solo suma si la persona dice "en total".
- "mil" = 1000, "millón" = 1000000, "1,5 millones" = 1500000. Cantidad × precio unitario cuando dice "a X cada uno".
- "me pagaron", "recibí", "sueldo", "vendí" = ingreso. "gasté", "pagué", "compré" = gasto.
- "le debo", "me prestaron" = deuda con debtDirection "debo". "me debe", "le presté" = deuda con debtDirection "me_deben".
- category de gasto debe ser exactamente una de: ${[...EXPENSE_LABELS, ...customLabels].join(', ')}.
- category de ingreso debe ser exactamente una de: ${INCOME_LABELS.join(', ')}.
- Para deudas usa category "Otros".`;
}

function extractJson(text: string): any {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

function matchCategory(label: string, type: 'gasto' | 'ingreso', customLabels: string[]): string {
  const options = type === 'ingreso' ? INCOME_LABELS : [...EXPENSE_LABELS, ...customLabels];
  const key = normalizeText(label || '');
  return options.find(o => normalizeText(o) === key) || (type === 'ingreso' ? 'Otros ingresos' : 'Otros');
}

// Pide a la IA gratuita que interprete la frase; devuelve null si no hay conexión o algo falla
export async function improveWithAi(text: string, categories: { label: string; isCustom?: boolean }[]): Promise<ParsedVoiceResult[] | null> {
  if (!getAiKey()) return null;
  const customLabels = categories.filter(c => c.isCustom).map(c => c.label);
  try {
    const ans = await askAi({ system: buildPrompt(customLabels), text, timeoutMs: REQUEST_TIMEOUT_MS * 2 });
    if (!ans.ok) return null;
    const parsed = extractJson(ans.content);
    const items: any[] = parsed?.movimientos;
    if (!Array.isArray(items) || !items.length) return null;

    const results: ParsedVoiceResult[] = [];
    for (const item of items) {
      const type = item?.type;
      const amount = Number(item?.amount);
      if (!['gasto', 'ingreso', 'deuda'].includes(type) || !Number.isFinite(amount) || amount <= 0) continue;
      if (type === 'deuda') {
        const direction = item.debtDirection === 'me_deben' ? 'me_deben' : 'debo';
        const person = typeof item.debtPerson === 'string' ? item.debtPerson.trim() : '';
        results.push({
          kind: 'transaction', type, amount: Math.round(amount), category: 'Otros', isFixed: false, rawText: text,
          description: direction === 'me_deben' ? (person ? `${person} me debe` : 'Me deben') : (person ? `Deuda con ${person}` : 'Deuda por voz'),
          debtPerson: person, debtDirection: direction,
        });
      } else {
        const category = matchCategory(item.category, type, customLabels);
        results.push({
          kind: 'transaction', type, amount: Math.round(amount), category, rawText: text,
          description: String(item.description || category).slice(0, 80),
          isFixed: type === 'gasto' && isFixedExpenseCategory(category),
          merchant: typeof item.merchant === 'string' && item.merchant.trim() ? item.merchant.trim() : undefined,
        });
      }
    }
    return results.length ? results : null;
  } catch {
    return null;
  }
}

// Corregir una transacción ya armada con lo que la persona dijo ("cámbialo a…"); null si falla
export async function correctWithAi(
  current: ParsedVoiceResult, instruction: string, categories: { label: string; isCustom?: boolean }[], payOptions: string[],
): Promise<ParsedVoiceResult | null> {
  if (!getAiKey()) return null;
  const customLabels = categories.filter(c => c.isCustom).map(c => c.label);
  const type = current.type === 'ingreso' ? 'ingreso' : 'gasto';
  const options = type === 'ingreso' ? INCOME_LABELS : [...EXPENSE_LABELS, ...customLabels];
  const system = `Corriges un movimiento de dinero según lo que dice la persona (español de Colombia).
Responde SOLO con el JSON corregido, mismas claves: {"type":"gasto"|"ingreso","amount":numero,"category":"...","description":"...","date":"AAAA-MM-DD","paymentMethod":"..."|null}
Cambia solo lo que la persona pide; lo demás queda igual. Hoy es ${new Date().toLocaleDateString('en-CA')}.
category debe ser exactamente una de: ${options.join(', ')}.
paymentMethod debe ser una de: ${payOptions.join(', ')} (o null).`;
  const now = { type: current.type, amount: current.amount, category: current.category, description: current.description, date: current.date || new Date().toLocaleDateString('en-CA'), paymentMethod: current.paymentMethod || null };
  try {
    const ans = await askAi({ system, text: `Movimiento: ${JSON.stringify(now)}\nLa persona dice: "${instruction}"`, timeoutMs: REQUEST_TIMEOUT_MS * 2 });
    if (!ans.ok) return null;
    const j = extractJson(ans.content);
    if (!j) return null;
    const newType: 'gasto' | 'ingreso' = j.type === 'ingreso' ? 'ingreso' : j.type === 'gasto' ? 'gasto' : type;
    const amount = Number(j.amount);
    const out: ParsedVoiceResult = { ...current, type: newType };
    if (Number.isFinite(amount) && amount > 0) out.amount = Math.round(amount);
    if (typeof j.category === 'string') out.category = matchCategory(j.category, newType, customLabels);
    if (typeof j.description === 'string' && j.description.trim()) out.description = j.description.trim().slice(0, 80);
    if (typeof j.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.date) && j.date !== now.date) { out.date = j.date; out.time = undefined; }
    if (typeof j.paymentMethod === 'string' && payOptions.includes(j.paymentMethod)) out.paymentMethod = j.paymentMethod;
    return out;
  } catch {
    return null;
  }
}

// ── Gasto por foto del recibo ─────────────────────────────────────────────
// La foto se reduce en el dispositivo y se envía solo al modelo gratuito para leerla; FLOWI no la guarda.

const PREFERRED_VISION = ['gemini', 'gemma-4-31b', 'gemma', '-vl', 'qwen', 'llama-4', 'llama-3.2', 'mistral-small', 'nemotron'];
// Modelos que aceptan imágenes pero no sirven para leer un recibo (música, clasificadores, experimentales)
const NOT_FOR_RECEIPTS = /safety|guard|lyria|stealth|^openrouter\//i;

async function getFreeVisionModels(key: string): Promise<string[]> {
  const cached = storageGet(VISION_MODELS_CACHE);
  if (cached) {
    try {
      const { at, models } = JSON.parse(cached);
      if (Date.now() - at < MODELS_CACHE_MS && models?.length) return models;
    } catch {}
  }
  const res = await fetch('https://openrouter.ai/api/v1/models', { headers: { Authorization: `Bearer ${key}` } });
  if (!res.ok) return [];
  const { data } = await res.json();
  const free: string[] = (data || [])
    .filter((m: any) => String(m.id).endsWith(':free') || (m.pricing?.prompt === '0' && m.pricing?.completion === '0'))
    .filter((m: any) => (m.architecture?.input_modalities || []).includes('image'))
    .filter((m: any) => (m.architecture?.output_modalities || ['text']).includes('text') && !NOT_FOR_RECEIPTS.test(String(m.id)))
    .map((m: any) => String(m.id));
  const rank = (id: string) => {
    const i = PREFERRED_VISION.findIndex(p => id.includes(p));
    return i === -1 ? PREFERRED_VISION.length : i;
  };
  const models = free.sort((a, b) => rank(a) - rank(b)).slice(0, 3);
  storageSet(VISION_MODELS_CACHE, JSON.stringify({ at: Date.now(), models }));
  return models;
}

// ── Una sola puerta para consultar la IA ─────────────────────────────────
// Prueba en orden: los modelos de Gemini de la persona y luego los gratuitos de OpenRouter, UNO POR UNO,
// hasta que alguno responda algo que sirva. Así un modelo ocupado, lento o retirado no deja a la persona
// sin respuesta. Devuelve el texto de la respuesta o la razón por la que nadie respondió.
export type AiFail = 'no-key' | 'no-model' | 'unreadable' | 'failed' | 'timeout' | 'busy';
interface AskArgs {
  system: string;
  text: string;
  images?: string[];     // fotos como data URL JPEG
  timeoutMs: number;     // tiempo máximo en total
  accept?: (content: string) => boolean; // ¿la respuesta sirve? (por defecto: trae un JSON)
}

async function askAi(a: AskArgs): Promise<{ ok: true; content: string } | { ok: false; reason: AiFail; why?: AiWhy }> {
  const gKey = getGeminiKey();
  const oKey = getOpenRouterKey();
  if (!gKey && !oKey) return { ok: false, reason: 'no-key' };
  const vision = !!a.images?.length;
  const accept = a.accept || ((c: string) => !!extractJson(c));
  const deadline = Date.now() + a.timeoutMs;
  const fails: AiWhy[] = [];
  const caught = (ia: AiWhy['ia']) => (e: unknown) => {
    fails.push({ ia, kind: e instanceof AiHttpError ? e.kind : 'network' });
    return [] as string[];
  };
  const tries: { ia: AiWhy['ia']; name: string; run: (signal: AbortSignal) => Promise<Response>; read: (data: any) => string; onGone?: () => void }[] = [];

  if (gKey) {
    const all = await getGeminiModels(gKey).catch(caught('Gemini'));
    const spent = spentGemini();
    const withQuota = all.filter(m => !spent[m]);
    for (const model of withQuota.length ? withQuota : all) {
      tries.push({
        ia: 'Gemini',
        name: model,
        run: signal => fetch(`${GEMINI_API}/models/${model}:generateContent`, {
          method: 'POST', signal,
          headers: { 'x-goog-api-key': gKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: a.system }] },
            contents: [{ role: 'user', parts: [
              { text: a.text },
              ...(a.images || []).map(url => ({ inline_data: { mime_type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) } })),
            ] }],
            generationConfig: { temperature: 0, responseMimeType: 'application/json' },
          }),
        }),
        read: data => (data?.candidates?.[0]?.content?.parts || []).filter((p: any) => !p.thought).map((p: any) => p.text || '').join(''),
        onGone: () => storageRemove(GEMINI_MODELS_CACHE),
      });
    }
  }
  if (oKey) {
    const models = await (vision ? getFreeVisionModels(oKey) : getFreeModels(oKey)).catch(caught('OpenRouter'));
    for (const model of models) {
      tries.push({
        ia: 'OpenRouter',
        name: model,
        run: signal => fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST', signal,
          headers: { Authorization: `Bearer ${oKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': window.location.origin, 'X-Title': 'FLOWI' },
          body: JSON.stringify({
            model, temperature: 0,
            messages: [
              { role: 'system', content: a.system },
              { role: 'user', content: vision
                ? [{ type: 'text', text: a.text }, ...a.images!.map(url => ({ type: 'image_url', image_url: { url } }))]
                : a.text },
            ],
          }),
        }),
        read: data => data?.choices?.[0]?.message?.content || '',
        onGone: () => storageRemove(vision ? VISION_MODELS_CACHE : MODELS_CACHE),
      });
    }
  }
  // La causa más útil de la IA principal de la persona (si tiene Gemini, la de Gemini)
  const why = (): AiWhy => {
    const ia = gKey ? 'Gemini' : 'OpenRouter';
    const mine = fails.filter(f => f.ia === ia).map(f => f.kind);
    const order: AiWhyKind[] = ['bad-key', 'quota', 'busy', 'network', 'timeout', 'unreadable', 'failed', 'no-model'];
    return { ia, kind: order.find(k => mine.includes(k)) || 'no-model' };
  };
  if (!tries.length) return { ok: false, reason: 'no-model', why: why() };

  let busy = false, slow = false, unreadable = false;
  // Los ocupados o con el cupo del minuto lleno tienen una segunda oportunidad, después de esperar un poco
  const first = tries.length;
  const again: { t: (typeof tries)[number]; waitMs: number }[] = [];
  for (let i = 0; ; i++) {
    if (i === first && again.length) {
      const next = again.sort((x, y) => x.waitMs - y.waitMs)[0];
      // Solo si la espera es corta y queda tiempo para leer
      if (next.waitMs <= 35_000 && deadline - Date.now() - next.waitMs > 10_000) {
        await new Promise(r => setTimeout(r, next.waitMs));
        tries.push(next.t);
      }
    }
    if (i >= tries.length) break;
    const left = deadline - Date.now();
    if (left < 3000) { slow = true; fails.push({ ia: tries[i].ia, kind: 'timeout' }); break; }
    // Cada modelo tiene su parte del tiempo, para que uno lento no se lo gaste todo
    const share = Math.max(Math.min(left, 20_000), Math.floor(left / (tries.length - i)));
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), share);
    try {
      const res = await tries[i].run(ctl.signal);
      if (!res.ok) {
        if (res.status === 429 || res.status >= 500) busy = true;
        if (res.status === 404 || res.status === 400) tries[i].onGone?.(); // modelo retirado: se vuelve a consultar la lista
        const quota = res.status === 429 ? readQuota(await res.clone().text().catch(() => '')) : null;
        if (quota?.day && tries[i].ia === 'Gemini') markGeminiSpent(tries[i].name);
        if (i < first && (res.status >= 500 || (quota && !quota.day && quota.waitMs))) again.push({ t: tries[i], waitMs: quota?.waitMs || 2500 });
        fails.push({ ia: tries[i].ia, kind: await failKind(res) });
        continue;
      }
      const content = tries[i].read(await res.json());
      if (content && accept(content)) return { ok: true, content };
      unreadable = true;
      fails.push({ ia: tries[i].ia, kind: 'unreadable' });
    } catch {
      if (ctl.signal.aborted) slow = true;
      fails.push({ ia: tries[i].ia, kind: ctl.signal.aborted ? 'timeout' : 'network' });
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, reason: unreadable ? 'unreadable' : busy ? 'busy' : slow ? 'timeout' : 'failed', why: why() };
}

// Prepara la foto del recibo para la IA. Antes se reducía a 1280 px por el lado largo y un recibo largo y
// angosto quedaba con letras ilegibles. Ahora:
//  - se limita por cantidad de píxeles (≈2,4 MP), no por el lado largo, para conservar el ancho;
//  - un recibo muy largo (más de 2,2 veces más alto que ancho) se parte en tramos que se superponen un
//    poco, y se mandan juntos en el mismo mensaje, de arriba hacia abajo.
const MAX_PIXELS = 2_400_000;
async function receiptImages(file: File): Promise<string[]> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const W = img.width, H = img.height;
    const draw = (sy: number, sh: number) => {
      const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (W * sh)), 2400 / Math.max(W, sh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(W * scale);
      canvas.height = Math.round(sh * scale);
      canvas.getContext('2d')!.drawImage(img, 0, sy, W, sh, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.85);
    };
    if (H / W <= 2.2) return [draw(0, H)];
    const parts = Math.min(4, Math.ceil(H / (W * 1.6)));
    const overlap = Math.round(H * 0.04);
    const step = Math.ceil(H / parts);
    const out: string[] = [];
    for (let k = 0; k < parts; k++) {
      const sy = Math.max(0, k * step - overlap);
      const end = Math.min(H, (k + 1) * step + overlap);
      out.push(draw(sy, end - sy));
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Reduce la foto (máx. 1280 px, JPEG) para que viaje rápido incluso con datos móviles
async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// "382.939" leído como 382,939 (el punto era de miles): con exactamente 3 decimales, en pesos son miles
// Hora impresa en el recibo o comprobante, en 24 horas ("10:37 p.m." → 22:37). Solo si es válida y no está en el futuro.
function printedTime(raw: unknown, date?: string): string | undefined {
  const tm = typeof raw === 'string' ? raw.trim().match(/^(\d{1,2}):(\d{2})\s*([ap])?\.?\s*m?/i) : null;
  if (!tm || Number(tm[1]) > 23 || Number(tm[2]) > 59) return undefined;
  let h = Number(tm[1]);
  if (tm[3]?.toLowerCase() === 'p' && h < 12) h += 12;
  if (tm[3]?.toLowerCase() === 'a' && h === 12) h = 0;
  const hhmm = `${String(h).padStart(2, '0')}:${tm[2]}`;
  const day = date || new Date().toLocaleDateString('en-CA');
  return new Date(`${day}T${hhmm}:00`) <= new Date() ? hhmm : undefined;
}

export function pesosFix(n: number): number {
  if (!Number.isFinite(n) || n <= 0 || n >= 1000) return n;
  const k = Math.round(n * 1000);
  return Math.abs(n * 1000 - k) < 1e-6 && k % 10 !== 0 ? k : n;
}

function receiptPrompt(customLabels: string[]) {
  return `Lees fotos de Colombia de dos tipos:
(A) un recibo, factura o tiquete de compra, o el comprobante o detalle de UNA sola operación en la app del banco (una compra con tarjeta, un pago, una transferencia): en ese caso el comercio o concepto es "merchant", el valor es "total" e "items" va vacío, o
(B) una captura de la app de un banco o billetera (Bancolombia, Nequi, Daviplata, BBVA...) con una LISTA DE MOVIMIENTOS.
Responde SOLO con un JSON.
Si es (A): {"kind":"recibo","total":numero_en_pesos,"merchant":"nombre del comercio o null","date":"YYYY-MM-DD o null","time":"HH:MM en formato 24 horas o null","category":"...","description":"texto corto de lo que se compró","items":[{"name":"producto como aparece","qty":cantidad,"unit":"kg o null","price":precio_unitario,"total":total_del_renglon,"category":"..."}]}
Si es (B): {"kind":"movimientos","bank":"banco o billetera o null","movimientos":[{"type":"ingreso"|"gasto","amount":numero_en_pesos,"date":"YYYY-MM-DD o null","time":"HH:MM en formato 24 horas o null","description":"texto corto y claro (ej. Transferencia de Luis Felipe, Cuota de manejo tarjeta débito)","category":"..."}]}
Reglas:
- En (A), "total" es el TOTAL A PAGAR (no el subtotal, ni el IVA, ni el cambio).
- Los bancos muestran las salidas de plata con signo menos ("$ -382.939,00"): los valores siempre van POSITIVOS. ",00" al final son centavos: "$ -382.939,00" = 382939.
- En (A), "items" son TODOS los productos del recibo, uno por renglón y en el mismo orden, aunque se repitan. "qty" puede tener decimales (0.845 kg). "total" del renglón es lo que costó ese renglón. No incluyas subtotales, IVA, cambio ni medios de pago. Si el recibo no detalla productos, usa "items":[]. "category" de cada producto es la categoría de gasto que le corresponde a ESE producto (ej. huevos → Mercado, cerveza → Licores y Bares, jabón → Aseo si existe) de la misma lista de categorías.
- En (B), cada movimiento es una fila: los valores en verde o con "+" son ingresos; en rojo o con "-" son gastos. No incluyas el saldo disponible.
- Separadores de miles: casi siempre en Colombia el punto separa miles ("$45.900" = 45900, "1.250.000" = 1250000). Pero muchas cajas registradoras imprimen al estilo inglés: coma para miles y punto para decimales ("10,450.00" = 10450, "$225,040" = 225040, "3,350.16" = 3350). Mira cómo están escritos los precios del recibo y usa la misma regla en todo el recibo. En pesos colombianos los totales casi nunca tienen centavos: si un total te queda con decimales (225.04), seguramente la coma era de miles.
- Si un renglón trae cantidad, unidad, precio unitario y total (ej. "0.690 KG  6,450.00  EX  4,450"), el total del renglón es el ÚLTIMO número; las letras como EX, 01, P son códigos de impuesto, no valores.
- category de un gasto debe ser exactamente una de: ${[...EXPENSE_LABELS, ...customLabels].join(', ')}.
- category de un ingreso debe ser exactamente una de: ${INCOME_LABELS.join(', ')}.
- No incluyas números de cuenta ni de tarjeta.
- Si no es ninguno de los dos o no se pueden leer los valores, responde {"total":null}.`;
}

// Fecha leída de una foto: solo si es reciente (la IA a veces lee mal el año: "10/11/25" → 2025).
// Si el día y el mes sirven con el año actual, se corrige el año; si no, queda sin fecha (hoy).
function recentDate(v: unknown): string | undefined {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const [, m, d] = v.split('-').map(Number);
  const now = new Date();
  const recent = (dt: Date) => dt.getMonth() === m - 1 && dt <= now && now.getTime() - dt.getTime() <= 45 * 86400000;
  for (const y of [Number(v.slice(0, 4)), now.getFullYear(), now.getFullYear() - 1]) {
    const when = new Date(y, m - 1, d, 12);
    if (recent(when)) return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return undefined;
}

export type ReceiptReadResult =
  | { ok: true; result: ParsedVoiceResult; results: ParsedVoiceResult[]; bank?: string; offline?: boolean; why?: AiWhy }
  | { ok: false; reason: AiFail; why?: AiWhy };

// Una o varias fotos del MISMO recibo (un recibo largo puede venir en 2 o más fotos, de arriba hacia abajo).
// Primero con la IA de la persona (Gemini y luego OpenRouter, modelo por modelo); si ninguna responde o no
// tiene IA conectada, con el lector del celular (total, fecha, comercio y los productos que reconozca, para que la persona revise).
export async function readReceiptWithAi(file: File | File[], categories: { label: string; isCustom?: boolean }[]): Promise<ReceiptReadResult> {
  const files = Array.isArray(file) ? file.slice(0, 4) : [file];
  const customLabels = categories.filter(c => c.isCustom).map(c => c.label);
  const ai = getAiKey() ? await readReceiptAi(files, customLabels) : ({ ok: false, reason: 'no-key', why: undefined } as const);
  if (ai.ok) return ai;
  const offline = await readReceiptOffline(files).catch(() => null);
  if (!offline?.total) return ai;
  const date = recentDate(offline.date);
  const guess = categorizeText(`${offline.description || ''} ${offline.merchant || ''}`.trim(), 'gasto', customLabels.map(label => ({ label, isCustom: true })));
  const category = matchCategory(guess.category, 'gasto', customLabels);
  const merchant = guess.merchant || offline.merchant;
  const items = sanitizeReceiptItems(offline.items).map(it => {
    const own = matchCategory(categorizeText(it.name, 'gasto', customLabels.map(label => ({ label, isCustom: true }))).category, 'gasto', customLabels);
    return { ...it, category: own === 'Otros' ? category : own };
  });
  const result: ParsedVoiceResult = {
    kind: 'transaction', type: 'gasto', amount: Math.round(offline.total), category,
    description: String(offline.description || merchant || category).slice(0, 80),
    isFixed: isFixedExpenseCategory(category), rawText: 'Recibo',
    ...(merchant ? { merchant } : {}),
    ...(date ? { date } : {}),
    ...(printedTime(offline.time, date) ? { time: printedTime(offline.time, date) } : {}),
    ...(items.length ? { items } : {}),
  };
  return { ok: true, result, results: [result], offline: true, why: ai.why };
}

async function readReceiptAi(files: File[], customLabels: string[]): Promise<ReceiptReadResult> {
  try {
    const images = (await Promise.all(files.map(receiptImages))).flat();
    const ans = await askAi({
      system: receiptPrompt(customLabels),
      text: files.length > 1
        ? `Lee este recibo. Son ${files.length} fotos del MISMO recibo largo, en orden de arriba hacia abajo (${images.length} imágenes en total), y pueden superponerse: no repitas los renglones que aparecen en dos fotos (guíate por el número de renglón si lo tiene). Da UN solo total: el que aparece al final del recibo.`
        : images.length > 1
        ? `Lee este recibo. Son ${images.length} partes de la MISMA foto, en orden de arriba hacia abajo, y se superponen un poco: no repitas los renglones que aparecen en dos partes (guíate por el número de renglón si lo tiene).`
        : 'Lee esta foto (recibo o movimientos del banco).',
      images,
      timeoutMs: RECEIPT_ITEMS_TIMEOUT_MS,
    });
    if (!ans.ok) return ans;
    const parsed = extractJson(ans.content);
    if (!parsed) return { ok: false, reason: 'unreadable' };

    // (B) Captura de movimientos del banco: un movimiento por fila
    if (Array.isArray(parsed.movimientos) && parsed.movimientos.length) {
      const bank = typeof parsed.bank === 'string' && parsed.bank.trim() && parsed.bank !== 'null' ? parsed.bank.trim().slice(0, 30) : undefined;
      const results: ParsedVoiceResult[] = [];
      for (const mv of parsed.movimientos.slice(0, 20)) {
        const amount = pesosFix(Math.abs(Number(mv?.amount)));
        if (!Number.isFinite(amount) || amount <= 0) continue;
        const type: 'gasto' | 'ingreso' = mv?.type === 'ingreso' ? 'ingreso' : 'gasto';
        const category = matchCategory(mv?.category, type, customLabels);
        const date = recentDate(mv?.date);
        const time = printedTime(mv?.time, date);
        results.push({
          kind: 'transaction', type, amount: Math.round(amount), category,
          description: String(mv?.description || category).slice(0, 80),
          isFixed: type === 'gasto' && isFixedExpenseCategory(category), rawText: 'Movimientos del banco',
          ...(date ? { date } : {}),
          ...(time ? { time } : {}),
        });
      }
      if (!results.length) return { ok: false, reason: 'unreadable' };
      return { ok: true, result: results[0], results, bank };
    }

    // (A) Recibo de compra
    let total = pesosFix(Math.abs(Number(parsed?.total)));
    if (!Number.isFinite(total) || total <= 0) return { ok: false, reason: 'unreadable' };
    // "225,040" leído como 225.04: si la suma de productos es ~1000 veces el total, la coma era de miles
    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    const itemsTotal = rawItems.reduce((acc: number, it: any) => acc + (Number(it?.total) || 0), 0);
    if (total < 1000 && itemsTotal > 0 && Math.abs(itemsTotal / (total * 1000) - 1) < 0.05) total = Math.round(total * 1000);
    const category = matchCategory(parsed.category, 'gasto', customLabels);
    const merchant = typeof parsed.merchant === 'string' && parsed.merchant.trim() && parsed.merchant !== 'null' ? parsed.merchant.trim().slice(0, 60) : undefined;
    const date = recentDate(parsed.date);
    // Cada producto con una categoría válida; si la IA no la dio, la del recibo
    const items = sanitizeReceiptItems(parsed.items).map(it => ({
      ...it, category: it.category ? matchCategory(it.category, 'gasto', customLabels) : category,
    })).map(it => (it.category === 'Otros' && category !== 'Otros' ? { ...it, category } : it));
    // Hora del recibo (solo si es válida y, si la compra es de hoy, no está en el futuro)
    const time = printedTime(parsed.time, date);
    const result: ParsedVoiceResult = {
      kind: 'transaction', type: 'gasto', amount: Math.round(total), category,
      description: String(parsed.description || merchant || category).slice(0, 80),
      isFixed: isFixedExpenseCategory(category), rawText: 'Recibo',
      ...(merchant ? { merchant } : {}),
      ...(date ? { date } : {}),
      ...(time ? { time } : {}),
      ...(items.length ? { items } : {}),
    };
    return { ok: true, result, results: [result] };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ── CDT desde capturas de la app del banco ────────────────────────────────
// Lee una o varias capturas (resumen y detalle) y devuelve los datos para llenar el formulario.
// Se pide ignorar números de CDT, de cuenta y nombres: FLOWI no los guarda.

export interface CdtReading {
  bank?: string;
  amount?: number;
  rateEA?: number;
  nominalRate?: number;
  startDate?: string;     // YYYY-MM-DD
  maturityDate?: string;  // YYYY-MM-DD
  bankInterest?: number;
  autoRenew?: boolean;
  termDays?: number;      // plazo en días según la captura (para revisar las fechas)
  isLoan?: boolean;       // las capturas son de un crédito (préstamo), no de un CDT
}

export type CdtReadResult =
  | { ok: true; data: CdtReading; found: number }
  | { ok: false; reason: 'no-key' | 'no-model' | 'unreadable' | 'failed' };

const CDT_PROMPT = `Eres un asistente que lee capturas de pantalla de la app de un banco colombiano sobre un CDT (certificado de depósito a término).
Pueden ser varias capturas del mismo CDT. Responde SOLO un JSON con estas claves (null si no aparece):
{"bank": nombre del banco, "amount": capital o monto invertido en pesos (número sin puntos), "rateEA": tasa efectiva anual en % (número, ej 9.9),
 "nominalRate": tasa nominal en % si aparece, "startDate": fecha de apertura o de inicio del periodo "YYYY-MM-DD",
 "maturityDate": fecha de vencimiento "YYYY-MM-DD" (cópiala tal cual aparece; no la calcules), "termDays": plazo en días si aparece (número),
 "bankInterest": intereses del periodo en pesos si aparecen, "autoRenew": true si dice que se renueva automáticamente,
 "isLoan": true si las capturas NO son de un CDT sino de un CRÉDITO o préstamo (dicen desembolso, cuota, seguro de vida deudor, deuda a la fecha, capital vigente, crédito de consumo)}
Las fechas pueden venir como "29 ene 2027" o "29/01/2027" (día/mes/año).
No incluyas números de CDT, de cuenta, de documento ni nombres de personas. Los montos colombianos usan punto de miles y coma decimal.`;

export async function readCdtWithAi(files: File[]): Promise<CdtReadResult> {
  if (!getAiKey()) return { ok: false, reason: 'no-key' };
  try {
    const images = await Promise.all(files.slice(0, 4).map(shrinkImage));
    const ans = await askAi({ system: CDT_PROMPT, text: `Estas son ${images.length} captura(s) de un CDT.`, images, timeoutMs: RECEIPT_TIMEOUT_MS * 2 });
    if (!ans.ok) return { ok: false, reason: ans.reason === 'unreadable' || ans.reason === 'no-key' || ans.reason === 'no-model' ? ans.reason : 'failed' };
    const p = extractJson(ans.content);
    if (!p) return { ok: false, reason: 'unreadable' };

    const num = (v: any) => {
      if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : undefined;
      if (typeof v !== 'string') return undefined;
      const n = Number(v.replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };
    const day = (v: any) => {
      if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
      const [y, m, d] = v.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      return dt.getMonth() === m - 1 && y > 2000 && y < 2100 ? v : undefined;
    };
    const rate = (v: any) => { const n = num(v); return n !== undefined && n < 60 ? Math.round(n * 100) / 100 : undefined; };
    const data: CdtReading = {
      bank: typeof p.bank === 'string' && p.bank.trim() && p.bank !== 'null' ? p.bank.trim().slice(0, 30) : undefined,
      amount: num(p.amount) ? Math.round(num(p.amount)!) : undefined,
      rateEA: rate(p.rateEA),
      nominalRate: rate(p.nominalRate),
      startDate: day(p.startDate),
      maturityDate: day(p.maturityDate),
      bankInterest: num(p.bankInterest) ? Math.round(num(p.bankInterest)!) : undefined,
      autoRenew: p.autoRenew === true ? true : undefined,
      termDays: num(p.termDays) && num(p.termDays)! < 4000 ? Math.round(num(p.termDays)!) : undefined,
    };
    const found = Object.values(data).filter(v => v !== undefined).length;
    // Si es un crédito, se avisa en vez de llenar el CDT con datos que no son
    const loanWords = /desembolso|seguro de vida|deuda a la fecha|capital vigente|cr[eé]dito de consumo|cuota/i.test(JSON.stringify(p));
    if (p.isLoan === true || (loanWords && !data.maturityDate)) return { ok: true, data: { ...data, isLoan: true }, found };
    if (!found) return { ok: false, reason: 'unreadable' };
    return { ok: true, data, found };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}


// ── Créditos desde capturas de la app del banco ───────────────────────────
// Lee lo que el banco muestra de un crédito (Crediágil, libre inversión…) para llenar la deuda.

export interface DebtReading {
  title?: string;             // nombre del producto ("Crediágil")
  amount?: number;            // valor desembolsado
  disbursementDate?: string;  // YYYY-MM-DD
  rateEA?: number;
  termMonths?: number;
  paymentDay?: number;        // día del mes del próximo pago
  installment?: number;       // cuota mensual si aparece
  capitalNow?: number;        // capital vigente (lo que falta de capital)
  interestNow?: number;       // intereses corrientes causados
  insuranceAccrued?: number;  // seguro causado a la fecha
  insuranceMonthly?: number;  // seguro mensual si aparece como parte de la cuota
}
export type DebtReadResult =
  | { ok: true; data: DebtReading; found: number }
  | { ok: false; reason: 'no-key' | 'no-model' | 'unreadable' | 'failed' };

const DEBT_PROMPT = `Eres un asistente que lee capturas de pantalla de la app de un banco colombiano sobre un CRÉDITO (préstamo de consumo, libre inversión, Crediágil, etc.).
Pueden ser varias capturas del mismo crédito. Responde SOLO un JSON con estas claves (null si no aparece):
{"title": nombre del producto o tipo de crédito (ej "Crediágil"), "amount": valor desembolsado o monto del crédito en pesos,
 "disbursementDate": fecha de desembolso "YYYY-MM-DD", "rateEA": tasa efectiva anual en % (número, ej 28.17),
 "termMonths": plazo en meses (número), "nextPaymentDate": fecha del próximo pago "YYYY-MM-DD",
 "installment": valor de la cuota mensual si aparece, "capitalNow": capital vigente o saldo de capital,
 "interestNow": intereses corrientes, "insuranceAccrued": valor del seguro de vida deudor que aparece en el detalle,
 "insuranceMonthly": seguro mensual solo si aparece explícitamente como parte de la cuota mensual}
Las fechas pueden venir como "5 Nov 2026" o "05/11/2026" (día/mes/año).
No incluyas números de crédito, de cuenta, de documento ni nombres de personas. Los montos colombianos usan punto de miles y coma decimal ("$ 700.000,00" = 700000).`;

export async function readDebtWithAi(files: File[]): Promise<DebtReadResult> {
  if (!getAiKey()) return { ok: false, reason: 'no-key' };
  try {
    const images = await Promise.all(files.slice(0, 4).map(shrinkImage));
    const ans = await askAi({ system: DEBT_PROMPT, text: `Estas son ${images.length} captura(s) de un crédito.`, images, timeoutMs: RECEIPT_TIMEOUT_MS * 2 });
    if (!ans.ok) return { ok: false, reason: ans.reason === 'unreadable' || ans.reason === 'no-key' || ans.reason === 'no-model' ? ans.reason : 'failed' };
    const p = extractJson(ans.content);
    if (!p) return { ok: false, reason: 'unreadable' };
    const num = (v: any) => {
      if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : undefined;
      if (typeof v !== 'string') return undefined;
      const n = Number(v.replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };
    const day = (v: any) => {
      if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
      const [y, m, d] = v.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      return dt.getMonth() === m - 1 && y > 2000 && y < 2100 ? v : undefined;
    };
    const money = (v: any) => (num(v) ? Math.round(num(v)!) : undefined);
    const rate = num(p.rateEA);
    const term = num(p.termMonths);
    const next = day(p.nextPaymentDate);
    const data: DebtReading = {
      title: typeof p.title === 'string' && p.title.trim() && p.title !== 'null' ? p.title.trim().slice(0, 40) : undefined,
      amount: money(p.amount),
      disbursementDate: day(p.disbursementDate),
      rateEA: rate !== undefined && rate < 200 ? Math.round(rate * 100) / 100 : undefined,
      termMonths: term !== undefined && term <= 360 ? Math.round(term) : undefined,
      paymentDay: next ? Number(next.slice(8, 10)) : undefined,
      installment: money(p.installment),
      capitalNow: money(p.capitalNow),
      interestNow: money(p.interestNow),
      insuranceAccrued: money(p.insuranceAccrued),
      insuranceMonthly: money(p.insuranceMonthly),
    };
    const found = Object.values(data).filter(v => v !== undefined).length;
    if (!found) return { ok: false, reason: 'unreadable' };
    return { ok: true, data, found };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/**
 * Seguro de vida deudor como % mensual del saldo, a partir de lo que el banco ya cobró:
 * ej. $233 en 7 días sobre $700.000 → 0,143 % mensual. null si no hay datos suficientes.
 */
export function insuranceRateFromAccrued(accrued: number, capital: number, fromDate: string, now = new Date()): number | null {
  const [y, m, d] = fromDate.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today.getTime() - start.getTime()) / 86400000);
  if (days < 1 || capital <= 0 || accrued <= 0) return null;
  const pct = (accrued / days) * 30 / capital * 100;
  return pct > 0 && pct < 5 ? Math.round(pct * 1000) / 1000 : null;
}

// ── Cajitas, fondos y pensión desde capturas ──────────────────────────────
// Lee el saldo o valor de la inversión, lo invertido (si aparece) y la tasa E.A.

export interface SavingsReading {
  bank?: string;
  balance?: number;   // saldo o valor actual
  invested?: number;  // lo aportado / invertido (fondos), si aparece
  rateEA?: number;    // tasa efectiva anual en %
}

export type SavingsReadResult =
  | { ok: true; data: SavingsReading; found: number }
  | { ok: false; reason: 'no-key' | 'no-model' | 'unreadable' | 'failed' };

const SAVINGS_KIND_TEXT: Record<string, string> = {
  ahorro: 'una cuenta de ahorro o "cajita" que paga intereses (Nu, Nequi, Lulo, Pibank, bancos)',
  fondo: 'un fondo de inversión, acciones o ETF (Trii, Tyba, fiduciarias, bancos)',
  pension: 'un fondo de pensión voluntaria u obligatoria (Porvenir, Protección, Colfondos, Skandia)',
};

// ── Fondos y acciones (Trii, tyba…): una captura puede traer varias inversiones ──
export interface FundReading {
  name?: string;        // "Acciones Dinámico", "CELSIA"
  bank?: string;        // plataforma
  assetType?: 'fondo' | 'acciones';
  invested?: number;    // lo depositado / total invertido
  value?: number;       // lo que vale hoy
  symbol?: string;
  units?: number;       // número de acciones
  dividends?: number;
  yearReturn?: number;  // rentabilidad último año en %
}
export type FundsReadResult =
  | { ok: true; items: FundReading[] }
  | { ok: false; reason: 'no-key' | 'no-model' | 'unreadable' | 'failed' };

export async function readFundsWithAi(files: File[]): Promise<FundsReadResult> {
  if (!getAiKey()) return { ok: false, reason: 'no-key' };
  const prompt = `Lees capturas de apps de inversión colombianas (Trii, tyba, fiduciarias, bancos) con fondos de inversión, acciones o ETF.
Una captura puede mostrar VARIAS inversiones (un portafolio): devuelve una por cada fondo o acción que aparezca.
Responde SOLO un JSON: {"items": [{"name": nombre del fondo o de la acción, "bank": app o entidad, "assetType": "fondo" o "acciones",
 "invested": lo depositado o total invertido en pesos, "value": lo que vale hoy en pesos, "symbol": símbolo si es acción (ej CELSIA),
 "units": número de acciones si aparece, "dividends": dividendos recibidos en pesos si aparecen, "yearReturn": rentabilidad del último año en % si aparece}]}
Usa null si un dato no aparece. Si solo se ve la ganancia y el valor, invested = valor − ganancia.
No incluyas números de cuenta, de documento ni nombres de personas. Los montos colombianos usan punto de miles y coma decimal.`;
  try {
    const images = await Promise.all(files.slice(0, 4).map(shrinkImage));
    const ans = await askAi({ system: prompt, text: `Estas son ${images.length} captura(s).`, images, timeoutMs: RECEIPT_TIMEOUT_MS * 2 });
    if (!ans.ok) return { ok: false, reason: ans.reason === 'unreadable' || ans.reason === 'no-key' || ans.reason === 'no-model' ? ans.reason : 'failed' };
    const p = extractJson(ans.content);
    const list: any[] = Array.isArray(p?.items) ? p.items : Array.isArray(p) ? p : p ? [p] : [];
    const num = (v: any) => {
      if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : undefined;
      if (typeof v !== 'string') return undefined;
      const n = Number(v.replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };
    const str = (v: any, max = 40) => (typeof v === 'string' && v.trim() && v !== 'null' ? v.trim().slice(0, max) : undefined);
    const items: FundReading[] = list.slice(0, 6).map(x => {
      const invested = num(x?.invested), value = num(x?.value), units = num(x?.units), yr = num(x?.yearReturn);
      return {
        name: str(x?.name), bank: str(x?.bank, 30),
        assetType: x?.assetType === 'acciones' || num(x?.units) || str(x?.symbol, 12) ? 'acciones' : 'fondo',
        invested: invested ? Math.round(invested) : undefined, value: value ? Math.round(value) : undefined,
        symbol: str(x?.symbol, 12)?.toUpperCase(), units: units ? Math.round(units * 10000) / 10000 : undefined,
        dividends: num(x?.dividends) ? Math.round(num(x?.dividends)!) : undefined,
        yearReturn: yr !== undefined && yr < 200 ? Math.round(yr * 100) / 100 : undefined,
      } as FundReading;
    }).filter(i => i.value || i.invested);
    if (!items.length) return { ok: false, reason: 'unreadable' };
    return { ok: true, items };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function readSavingsWithAi(files: File[], kind: string): Promise<SavingsReadResult> {
  if (!getAiKey()) return { ok: false, reason: 'no-key' };
  const prompt = `Eres un asistente que lee capturas de pantalla de la app de una entidad financiera colombiana sobre ${SAVINGS_KIND_TEXT[kind] || 'un ahorro o inversión'}.
Pueden ser varias capturas del mismo producto. Responde SOLO un JSON con estas claves (null si no aparece):
{"bank": nombre de la entidad o app, "balance": saldo total o valor actual en pesos (número sin puntos),
 "invested": total aportado o invertido en pesos si aparece separado del valor actual, "rateEA": tasa efectiva anual en % si aparece (número, ej 9.25)}
No incluyas números de cuenta, de documento ni nombres de personas. Los montos colombianos usan punto de miles y coma decimal.`;
  try {
    const images = await Promise.all(files.slice(0, 4).map(shrinkImage));
    const ans = await askAi({ system: prompt, text: `Estas son ${images.length} captura(s).`, images, timeoutMs: RECEIPT_TIMEOUT_MS * 2 });
    if (!ans.ok) return { ok: false, reason: ans.reason === 'unreadable' || ans.reason === 'no-key' || ans.reason === 'no-model' ? ans.reason : 'failed' };
    const p = extractJson(ans.content);
    if (!p) return { ok: false, reason: 'unreadable' };
    const num = (v: any) => {
      if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : undefined;
      if (typeof v !== 'string') return undefined;
      const n = Number(v.replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };
    const rate = num(p.rateEA);
    const data: SavingsReading = {
      bank: typeof p.bank === 'string' && p.bank.trim() && p.bank !== 'null' ? p.bank.trim().slice(0, 30) : undefined,
      balance: num(p.balance) ? Math.round(num(p.balance)!) : undefined,
      invested: num(p.invested) ? Math.round(num(p.invested)!) : undefined,
      rateEA: rate !== undefined && rate < 60 ? Math.round(rate * 100) / 100 : undefined,
    };
    const found = Object.values(data).filter(v => v !== undefined).length;
    if (!found) return { ok: false, reason: 'unreadable' };
    return { ok: true, data, found };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
