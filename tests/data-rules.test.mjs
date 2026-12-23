// 0.96.0 每日彙總、人工登記、打開次數、新角色的安全規則測試。npm run test:rules 會一起執行。
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { doc, getDoc, setDoc, addDoc, deleteDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore';
import test from 'node:test';
const env = await initializeTestEnvironment({ projectId: 'demo-data-rules', firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 } });
const as = email => env.authenticatedContext(email, { email, email_verified: true }).firestore(), kid = env.authenticatedContext('kid1').firestore();
const ROLES = { mgr: 'manager', ana: 'analyst', mkt: 'marketing', plan: 'planner' }, at = k => as(k + '@gmail.com');
const VIEW = { milestones: ['mgr', 'ana', 'mkt', 'plan'], mkt_spend: ['mgr', 'ana', 'mkt'], opens: ['mgr', 'ana', 'mkt', 'plan'], stat_day: ['mgr', 'ana', 'mkt', 'plan'], users_stat: ['mgr', 'ana', 'mkt', 'plan'], evt: ['mgr', 'ana', 'mkt', 'plan'] };
const EDIT = { milestones: ['mgr', 'plan'], mkt_spend: ['mgr', 'mkt'], stat_day: ['mgr'] };
const DATA = {
  milestones: { d: '2026-12-28', kind: 'release', title: '0.96.0', note: '' }, mkt_spend: { d: '2026-12-28', d2: '2026-12-30', src: 'fb', med: 'ad', camp: '', cont: '', amt: 100, imp: 1, clk: 1, note: '' } };
const body = (c, k) => c === 'stat_day' ? { v: 1, day: '2026-12-28', i: 0, parts: 1, kind: 'r', n: 1, data: '[]', sum: { dau: 1 }, at: serverTimestamp() } : { ...DATA[c], by: k + '@gmail.com', at: serverTimestamp() };
await env.withSecurityRulesDisabled(async c => {
  const d = c.firestore(); await setDoc(doc(d, 'admins/boss@gmail.com'), { name: '' });
  for (const k in ROLES) await setDoc(doc(d, `staff/${k}@gmail.com`), { role: ROLES[k], active: true, name: '', note: '', createdBy: 'boss@gmail.com', createdAt: new Date(), updatedBy: 'boss@gmail.com', updatedAt: new Date() });
  for (const c2 in VIEW) await setDoc(doc(d, c2 + '/seed'), { x: 1 });
});
test('每個角色只讀得到自己頁面的資料；玩家都讀不到', async () => {
  for (const c in VIEW) { for (const k in ROLES) await (VIEW[c].includes(k) ? assertSucceeds : assertFails)(getDocs(collection(at(k), c))); await assertFails(getDocs(collection(kid, c))); await assertSucceeds(getDocs(collection(at('boss'), c))); }
});
test('每個角色只能改自己頁面的登記', async () => {
  for (const c in EDIT) { for (const k in ROLES) await (EDIT[c].includes(k) ? assertSucceeds : assertFails)(setDoc(doc(at(k), `${c}/${k}`), body(c, k))); await assertFails(setDoc(doc(kid, c + '/kid'), body(c, 'kid'))); }
});
test('登記的格式：不能冒名、多欄位、負的金額', async () => {
  await assertFails(addDoc(collection(at('mkt'), 'mkt_spend'), { ...body('mkt_spend', 'mkt'), by: 'mgr@gmail.com' })); await assertFails(addDoc(collection(at('mkt'), 'mkt_spend'), { ...body('mkt_spend', 'mkt'), zz: 1 }));
  await assertFails(addDoc(collection(at('mkt'), 'mkt_spend'), { ...body('mkt_spend', 'mkt'), amt: -1 }));
  await assertSucceeds(addDoc(collection(at('mkt'), 'mkt_spend'), body('mkt_spend', 'mkt')));
});
test('每日彙總的格式', async () => {
  await assertFails(setDoc(doc(at('mgr'), 'stat_day/a'), { ...body('stat_day'), day: 'x' })); await assertFails(setDoc(doc(at('mgr'), 'stat_day/a'), { ...body('stat_day'), kind: 'z' })); await assertFails(setDoc(doc(at('mgr'), 'stat_day/a'), { ...body('stat_day'), name: 'x' }));
});
const openDoc = { v: 1, o: 'abc123abc123', st: 'open', day: '2026-12-28', who: 'new', p: 0, ms: 0, sec: 1, code: '', nw: false, src: '', med: '', camp: '', cont: '', ia: '', ver: '0.97.0', test: false, dev: 'phone', os: 'ios', br: 'safari', pwa: false, exp: new Date(Date.now() + 425 * 864e5), at: serverTimestamp() };
test('打開遊戲的次數：沒登入也能新增，只能新增，欄位固定，玩家讀不到', async () => {
  const guest = env.unauthenticatedContext().firestore(), ref = doc(guest, 'opens/abc123abc123_open');
  await assertSucceeds(setDoc(ref, openDoc)); await assertFails(setDoc(ref, openDoc)); await assertFails(deleteDoc(ref)); await assertFails(getDoc(ref)); await assertFails(getDocs(collection(guest, 'opens')));
  for (const x of [{ uid: 'a' }, { st: 'zzz' }, { o: 'other0other0' }, { src: 'x'.repeat(200) }, { day: 'x' }]) await assertFails(setDoc(doc(guest, 'opens/abc123abc123_load'), { ...openDoc, ...x }));
});
