// Chat con un NEGOCIO (Mi negocio), separado del chat entre amigos aunque sea la misma persona:
//  - fl_biz_chats/{bizKey}__{cliente}: la conversación entre el negocio (bizKey = "{dueño}_{negocio}") y un
//    cliente. Guarda el último mensaje para la lista y cuándo leyó cada uno.
//  - fl_biz_chats/{id}/messages/{m}: { from, text, image?, createdAt, expiresAt? }.
// Solo existe entre un negocio y un cliente con un fiado vinculado (fl_biz_debts): lo revisan las reglas.
// Así el dueño ve dos chats distintos con la misma persona: el de amigos (personal) y el de su negocio.
import { Timestamp, collection, doc, serverTimestamp, updateDoc, writeBatch, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { CHAT_IMAGE_TTL_MS } from '@/lib/chatImage';

export interface BizChat {
  id: string;
  owner: string; customer: string; users: string[];
  bizKey: string; bizName: string; customerName: string;
  debtId: string;
  lastText?: string; lastFrom?: string; lastAt?: Timestamp | null;
  read?: Record<string, Timestamp | null>;
}

export interface BizMessage {
  id: string;
  from: string;
  text: string;
  image?: string;
  createdAt: Timestamp | null;
  expiresAt?: Timestamp | null;
}

export const bizChatId = (bizKey: string, customerUid: string) => `${bizKey}__${customerUid}`;
const ms = (t?: Timestamp | null) => (t && typeof t.toMillis === 'function' ? t.toMillis() : 0);
export const bizChatTime = ms;
export const bizChatUnread = (c: BizChat, me: string) => !!c.lastFrom && c.lastFrom !== me && ms(c.lastAt) > ms(c.read?.[me]);
/** Cómo se llama la conversación para mí: el negocio (si soy cliente) o "Negocio · cliente" (si soy el dueño). */
export const bizChatTitle = (c: Pick<BizChat, 'owner' | 'bizName' | 'customerName'>, me: string) =>
  c.owner === me ? `${c.bizName} · ${c.customerName}` : c.bizName;

export type BizChatBase = Omit<BizChat, 'id' | 'lastText' | 'lastFrom' | 'lastAt' | 'read'>;

/** Envía un mensaje (texto y/o foto ya comprimida) y actualiza el último mensaje de la conversación. */
export async function sendBizMessage(base: BizChatBase, me: string, raw: string, image?: string) {
  const text = raw.trim().slice(0, 1000);
  if (!text && !image) return;
  const id = bizChatId(base.bizKey, base.customer);
  const chatRef = doc(db, 'fl_biz_chats', id);
  const msgRef = doc(collection(chatRef, 'messages'));
  const batch = writeBatch(db);
  batch.set(chatRef, {
    ...base,
    lastText: text ? text.slice(0, 140) : '📷 Foto',
    lastFrom: me,
    lastAt: serverTimestamp(),
    read: { [me]: serverTimestamp() },
  }, { merge: true });
  batch.set(msgRef, {
    from: me, text, createdAt: serverTimestamp(),
    ...(image ? { image, expiresAt: Timestamp.fromMillis(Date.now() + CHAT_IMAGE_TTL_MS) } : {}),
  });
  await batch.commit();
}

export const markBizChatRead = (id: string, me: string) =>
  updateDoc(doc(db, 'fl_biz_chats', id), { [`read.${me}`]: serverTimestamp() }).catch(() => {});

export const deleteBizMessage = (chatId: string, msgId: string) => deleteDoc(doc(db, 'fl_biz_chats', chatId, 'messages', msgId));
