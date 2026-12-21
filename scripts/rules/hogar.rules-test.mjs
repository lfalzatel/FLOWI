// Pruebas de las reglas del Hogar (fl_households, fl_household_invites) y de los gastos del hogar en fl_shared_links
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-flowi-hogar',
  firestore: { rules: fs.readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
});
let fails = 0;
const t = async (name, p) => { try { await p; console.log('✓', name); } catch (e) { fails++; console.log('✗', name, e.message?.slice(0, 160)); } };

// luis y ana son amigos; luis y sofi también; carl no es amigo de nadie
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'fl_friend_requests/luis_ana'), { from: 'luis', to: 'ana', users: ['luis', 'ana'], status: 'accepted' });
  await setDoc(doc(db, 'fl_friend_requests/sofi_luis'), { from: 'sofi', to: 'luis', users: ['sofi', 'luis'], status: 'accepted' });
  await setDoc(doc(db, 'fl_expenses/tx1'), { userId: 'luis', amount: 50000, type: 'gasto', category: 'Arriendo' });
});
const L = env.authenticatedContext('luis').firestore();
const A = env.authenticatedContext('ana').firestore();
const S = env.authenticatedContext('sofi').firestore();
const C = env.authenticatedContext('carl').firestore();

const home = (over = {}) => ({ name: 'Casa Alzate', owner: 'luis', members: ['luis'], names: { luis: 'Luis' }, split: null, ...over });
const invite = (to, over = {}) => ({ household: 'h1', householdName: 'Casa Alzate', from: 'luis', fromName: 'Luis', to, users: ['luis', to], status: 'pending', ...over });

// ── Crear ──
await t('crear mi hogar', assertSucceeds(setDoc(doc(L, 'fl_households/h1'), home())));
await t('no crearlo a nombre de otro', assertFails(setDoc(doc(C, 'fl_households/h2'), home())));
await t('no crearlo con otros miembros adentro', assertFails(setDoc(doc(C, 'fl_households/h3'), home({ owner: 'carl', members: ['carl', 'ana'], names: {} }))));
await t('no un nombre vacío', assertFails(setDoc(doc(C, 'fl_households/h4'), home({ owner: 'carl', members: ['carl'], name: '' }))));
await t('un extraño no lo ve', assertFails(getDoc(doc(C, 'fl_households/h1'))));

// ── Invitar ──
await t('invitar a una amiga', assertSucceeds(setDoc(doc(L, 'fl_household_invites/h1_ana'), invite('ana'))));
await t('no invitar a quien no es amigo', assertFails(setDoc(doc(L, 'fl_household_invites/h1_carl'), invite('carl'))));
await t('un extraño no invita a mi hogar', assertFails(setDoc(doc(C, 'fl_household_invites/h1_sofi'), invite('sofi', { from: 'carl', users: ['carl', 'sofi'] }))));
await t('la invitación no nace aceptada', assertFails(setDoc(doc(L, 'fl_household_invites/h1_sofi'), invite('sofi', { status: 'accepted' }))));
await t('la invitada ve la invitación', assertSucceeds(getDoc(doc(A, 'fl_household_invites/h1_ana'))));
await t('la invitada lista sus invitaciones', assertSucceeds(getDocs(query(collection(A, 'fl_household_invites'), where('users', 'array-contains', 'ana')))));
await t('la invitada ve el hogar', assertSucceeds(getDoc(doc(A, 'fl_households/h1'))));

// ── Entrar ──
await t('un extraño no se mete sin invitación', assertFails(updateDoc(doc(C, 'fl_households/h1'), { members: ['luis', 'carl'], names: { luis: 'Luis', carl: 'Carl' } })));
await t('la invitada no se pone de dueña al entrar', assertFails(updateDoc(doc(A, 'fl_households/h1'), { members: ['luis', 'ana'], owner: 'ana' })));
await t('la invitada no saca a nadie al entrar', assertFails(updateDoc(doc(A, 'fl_households/h1'), { members: ['ana'] })));
await t('la invitada entra', assertSucceeds(updateDoc(doc(A, 'fl_households/h1'), { members: ['luis', 'ana'], names: { luis: 'Luis', ana: 'Ana' }, split: null })));
await t('marca la invitación aceptada', assertSucceeds(updateDoc(doc(A, 'fl_household_invites/h1_ana'), { status: 'accepted' })));
await t('quien invitó no la acepta por ella', assertFails(updateDoc(doc(L, 'fl_household_invites/h1_ana'), { status: 'rejected' })));
await t('ya aceptada no se puede volver a usar', assertFails(updateDoc(doc(A, 'fl_household_invites/h1_ana'), { status: 'rejected' })));

// ── Cambiar ──
await t('un miembro cambia el reparto', assertSucceeds(updateDoc(doc(A, 'fl_households/h1'), { split: { luis: 60, ana: 40 } })));
await t('un miembro cambia el nombre', assertSucceeds(updateDoc(doc(A, 'fl_households/h1'), { name: 'Nuestra casa' })));
await t('un extraño no cambia nada', assertFails(updateDoc(doc(C, 'fl_households/h1'), { name: 'Mía' })));
await t('un miembro no se pone de dueño', assertFails(updateDoc(doc(A, 'fl_households/h1'), { owner: 'ana' })));

// ── Gasto del hogar en el enlace ──
const link = { owner: 'luis', friend: 'ana', users: ['luis', 'ana'], ownerName: 'Luis', friendName: 'Ana', txId: 'tx1',
  description: 'Arriendo', category: 'Arriendo', date: '2026-12-05T10:00:00Z', share: 25000, status: 'pending', payments: [], removed: [],
  absorbed: 0, friendTxId: null, household: 'h1', total: 50000 };
await t('compartir un gasto del hogar', assertSucceeds(setDoc(doc(L, 'fl_shared_links/tx1_ana'), link)));
await t('quien pagó cambia el total', assertSucceeds(updateDoc(doc(L, 'fl_shared_links/tx1_ana'), { total: 60000, share: 30000 })));
await t('la amiga lo acepta (entra solo)', assertSucceeds(updateDoc(doc(A, 'fl_shared_links/tx1_ana'), { status: 'accepted', friendTxId: 'ftx' })));
await t('la amiga no cambia el hogar del gasto', assertFails(updateDoc(doc(A, 'fl_shared_links/tx1_ana'), { household: null })));

// ── Salir ──
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'fl_households/h1'), home({ members: ['luis', 'ana'], names: { luis: 'Luis', ana: 'Ana' } }));
});
await t('un miembro no saca a otro', assertFails(updateDoc(doc(A, 'fl_households/h1'), { members: ['ana'], split: null })));
await t('un miembro sale', assertSucceeds(updateDoc(doc(A, 'fl_households/h1'), { members: ['luis'], split: null })));
await t('ya fuera, no lo ve', assertFails(getDoc(doc(A, 'fl_households/h1'))));
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'fl_households/h1'), home({ members: ['luis', 'ana'], names: { luis: 'Luis', ana: 'Ana' } }));
});
await t('el dueño saca a alguien', assertSucceeds(updateDoc(doc(L, 'fl_households/h1'), { members: ['luis'], split: null })));
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'fl_households/h1'), home({ members: ['luis', 'ana'], names: { luis: 'Luis', ana: 'Ana' } }));
});
await t('el dueño sale y se lo deja a Ana', assertSucceeds(updateDoc(doc(L, 'fl_households/h1'), { members: ['ana'], owner: 'ana', split: null })));
await t('con otros adentro no se borra', assertFails(deleteDoc(doc(S, 'fl_households/h1'))));
await t('la última persona lo borra', assertSucceeds(deleteDoc(doc(A, 'fl_households/h1'))));

// ── Máximo 6 ──
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'fl_households/full'), home({ members: ['luis', 'a', 'b', 'c', 'd', 'e'], names: {} }));
});
await t('no se invita a un hogar lleno', assertFails(setDoc(doc(L, 'fl_household_invites/full_ana'), invite('ana', { household: 'full' }))));

await env.cleanup();
console.log(fails ? `\n${fails} fallaron` : '\nTodas pasaron');
process.exit(fails ? 1 : 0);
