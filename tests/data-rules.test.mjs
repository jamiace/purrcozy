// 0.96.0 每日彙總、人工登記、付款資料、新角色的安全規則測試。npm run test:rules 會一起執行。
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { doc, getDoc, setDoc, addDoc, deleteDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore';
import test from 'node:test';
const env = await initializeTestEnvironment({ projectId: 'demo-data-rules', firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 } });
const as = email => env.authenticatedContext(email, { email, email_verified: true }).firestore(), kid = env.authenticatedContext('kid1').firestore();
const ROLES = { mgr: 'manager', ana: 'analyst', mkt: 'marketing', plan: 'planner', cs: 'support', fin: 'finance' }, at = k => as(k + '@gmail.com');
const VIEW = { milestones: ['mgr', 'ana', 'mkt', 'plan', 'cs', 'fin'], mkt_spend: ['mgr', 'ana', 'mkt', 'fin'], experiments: ['mgr', 'ana', 'plan'], costs: ['mgr', 'fin'], tickets: ['mgr', 'cs'], stat_day: ['mgr', 'ana', 'mkt', 'plan', 'cs', 'fin'], users_stat: ['mgr', 'ana', 'mkt', 'plan', 'cs', 'fin'], evt: ['mgr', 'ana', 'mkt', 'plan', 'cs', 'fin'], orders: ['mgr', 'fin'], ledger: ['mgr', 'fin'], refunds: ['mgr', 'fin'] };
const EDIT = { milestones: ['mgr', 'plan'], mkt_spend: ['mgr', 'mkt'], experiments: ['mgr', 'plan'], costs: ['mgr', 'fin'], tickets: ['mgr', 'cs'], stat_day: ['mgr'], orders: [], ledger: [], refunds: [] };
const DATA = {
  milestones: { d: '2026-12-28', kind: 'release', title: '0.96.0', note: '' }, mkt_spend: { d: '2026-12-28', d2: '2026-12-30', src: 'fb', med: 'ad', camp: '', cont: '', amt: 100, imp: 1, clk: 1, note: '' },
  experiments: { name: 'a', d: '2026-12-28', d2: '', hyp: 'b', place: '', metric: 'c', stop: '', share: 0, owner: '', result: '', dec: 'run' }, costs: { m: '2026-12', kind: 'host', amt: 1200, note: '' },
  tickets: { open: 1, ch: 'line', cat: 'enter', who: '', mail: '', uid: '', sev: '', dev: '', ver: '', say: 'x', first: 0, done: 0, res: '', comp: 0, ok: '' },
  orders: { state: 'paid' }, ledger: { amt: 1 }, refunds: { amt: 1 } };
const body = (c, k) => c === 'stat_day' ? { v: 1, day: '2026-12-28', i: 0, parts: 1, kind: 'r', n: 1, data: '[]', sum: { dau: 1 }, at: serverTimestamp() } : { ...DATA[c], by: k + '@gmail.com', at: serverTimestamp() };
await env.withSecurityRulesDisabled(async c => {
  const d = c.firestore(); await setDoc(doc(d, 'admins/boss@gmail.com'), { name: '' });
  for (const k in ROLES) await setDoc(doc(d, `staff/${k}@gmail.com`), { role: ROLES[k], active: true, name: '', note: '', createdBy: 'boss@gmail.com', createdAt: new Date(), updatedBy: 'boss@gmail.com', updatedAt: new Date() });
  for (const c2 in VIEW) await setDoc(doc(d, c2 + '/seed'), { x: 1 });
});
test('每個角色只讀得到自己頁面的資料；玩家都讀不到', async () => {
  for (const c in VIEW) { for (const k in ROLES) await (VIEW[c].includes(k) ? assertSucceeds : assertFails)(getDocs(collection(at(k), c))); await assertFails(getDocs(collection(kid, c))); await assertSucceeds(getDocs(collection(at('boss'), c))); }
});
test('每個角色只能改自己頁面的登記；訂單、帳本、退款連最高管理者都不能改', async () => {
  for (const c in EDIT) { for (const k in ROLES) await (EDIT[c].includes(k) ? assertSucceeds : assertFails)(setDoc(doc(at(k), `${c}/${k}`), body(c, k))); await assertFails(setDoc(doc(kid, c + '/kid'), body(c, 'kid'))); }
  for (const c of ['orders', 'ledger', 'refunds']) { await assertFails(setDoc(doc(at('boss'), c + '/b'), body(c, 'boss'))); await assertFails(deleteDoc(doc(at('boss'), c + '/seed'))); }
});
test('登記的格式：不能冒名、多欄位、負的金額', async () => {
  await assertFails(addDoc(collection(at('mkt'), 'mkt_spend'), { ...body('mkt_spend', 'mkt'), by: 'mgr@gmail.com' })); await assertFails(addDoc(collection(at('mkt'), 'mkt_spend'), { ...body('mkt_spend', 'mkt'), zz: 1 }));
  await assertFails(addDoc(collection(at('mkt'), 'mkt_spend'), { ...body('mkt_spend', 'mkt'), amt: -1 })); await assertFails(addDoc(collection(at('cs'), 'tickets'), { ...body('tickets', 'cs'), say: 'x'.repeat(1001) }));
  await assertSucceeds(addDoc(collection(at('mkt'), 'mkt_spend'), body('mkt_spend', 'mkt')));
});
test('每日彙總的格式', async () => {
  await assertFails(setDoc(doc(at('mgr'), 'stat_day/a'), { ...body('stat_day'), day: 'x' })); await assertFails(setDoc(doc(at('mgr'), 'stat_day/a'), { ...body('stat_day'), kind: 'z' })); await assertFails(setDoc(doc(at('mgr'), 'stat_day/a'), { ...body('stat_day'), name: 'x' }));
});
