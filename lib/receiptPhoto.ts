// Foto de la factura guardada con el gasto (garantías, reembolsos, soporte para la renta).
// La foto se achica en el celular (JPEG, hasta ~350 KB) y se guarda como texto en su propio documento
// fl_receipt_photos/{photoId}: así la lista de gastos no la descarga; solo se lee al abrir el gasto.
// El gasto guarda `photoId` (las partes de una compra repartida comparten la misma foto).
import { collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { deleteDoc, setDoc } from './db';
import { db } from '@/lib/firebase';
import { compressImage } from '@/lib/chatImage';

export const RECEIPT_PHOTO_MAX_CHARS = 350_000; // las reglas aceptan hasta 400 000

/** Achica la foto para guardarla (lado largo 1400 px o menos, que se lea el texto de la factura). */
export function compressReceiptPhoto(file: Blob): Promise<string> {
  return compressImage(file, RECEIPT_PHOTO_MAX_CHARS, [1400, 1200, 1000, 800]);
}

/** Id nuevo para una foto (se pone en el gasto antes de guardarla). */
export function newPhotoId(): string {
  return doc(collection(db, 'fl_receipt_photos')).id;
}

export async function saveReceiptPhoto(userId: string, photoId: string, image: string): Promise<void> {
  await setDoc(doc(db, 'fl_receipt_photos', photoId), { userId, image, createdAt: serverTimestamp() });
}

/** La foto (data URL) o null si ya no existe. */
export async function getReceiptPhoto(photoId: string): Promise<string | null> {
  const snap = await getDoc(doc(db, 'fl_receipt_photos', photoId));
  return snap.exists() ? (snap.get('image') as string) : null;
}

export async function deleteReceiptPhoto(photoId: string): Promise<void> {
  await deleteDoc(doc(db, 'fl_receipt_photos', photoId)).catch(() => { /* ya no estaba */ });
}

/** Borra la foto si ningún otro gasto vivo la usa (partes de una compra repartida). */
export async function deletePhotoIfUnused(photoId: string | null | undefined, exceptTxId: string, all: { id?: string; photoId?: string | null }[]) {
  if (!photoId) return;
  if (all.some(t => t.id !== exceptTxId && t.photoId === photoId)) return;
  await deleteReceiptPhoto(photoId);
}
