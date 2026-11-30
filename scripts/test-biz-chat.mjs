// Prueba del chat con negocios y de las fotos del chat (lib/bizChat.ts, lib/chatImage.ts).
// Uso: node scripts/test-biz-chat.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const B = await loadTs('lib/bizChat.ts');
const I = await loadTs('lib/chatImage.ts');
const { eq, done } = tester();

eq('id: negocio + cliente (distinto del chat de amigos)', B.bizChatId('uidA_b1', 'uidC'), 'uidA_b1__uidC');
const c = { owner: 'A', bizName: 'Zapatería Lucía', customerName: 'Ana María' };
eq('el dueño ve negocio · cliente', B.bizChatTitle(c, 'A'), 'Zapatería Lucía · Ana María');
eq('el cliente ve el negocio', B.bizChatTitle(c, 'C'), 'Zapatería Lucía');
const ts = n => ({ toMillis: () => n });
eq('sin leer si escribió el otro después', B.bizChatUnread({ lastFrom: 'C', lastAt: ts(20), read: { A: ts(10) } }, 'A'), true);
eq('leído', B.bizChatUnread({ lastFrom: 'C', lastAt: ts(20), read: { A: ts(30) } }, 'A'), false);
eq('lo mío no cuenta', B.bizChatUnread({ lastFrom: 'A', lastAt: ts(20) }, 'A'), false);

eq('foto grande se achica', I.fitSize(4000, 3000, 1000), { w: 1000, h: 750 });
eq('foto vertical', I.fitSize(1080, 2400, 1000), { w: 450, h: 1000 });
eq('foto pequeña igual', I.fitSize(600, 400, 1000), { w: 600, h: 400 });
eq('foto válida', I.isChatImage('data:image/jpeg;base64,AAAA'), true);
eq('no otra cosa', [I.isChatImage('javascript:alert(1)'), I.isChatImage('data:text/html;base64,AA'), I.isChatImage(5)], [false, false, false]);
done();
