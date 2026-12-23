// 每日彙總與指標（tools/stat-core.js）：node --test tests/stat-core.test.cjs
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { TextEncoder, console }; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '../tools/stat-core.js'), 'utf8'), ctx);
const C = ctx.StatCore, J = x => JSON.parse(JSON.stringify(x)), T = (d, h, m = 0, s = 0) => Date.parse(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}+08:00`);
let seq = 0; const D = '2026-12-28';
const E = (k, t, o = {}) => Object.assign({ e: 'e' + ++seq, k, t, q: seq }, o);
const doc = (uid, ev, o = {}) => Object.assign({ uid, vid: 'v-' + uid, sid: 's-' + uid, day: D, role: 'child', grade: 3, src: 'line', med: 'social', camp: '', cont: '', dev: 'phone', os: 'ios', br: 'safari', ver: '0.96.0', test: false, t0: ev[0].t, t1: ev[ev.length - 1].t, at: ev[ev.length - 1].t, ev }, o);
const row = (B, u) => B.rows.find(r => r.u === u);

test('遊戲日 06:00 換日、週一開始', () => {
  assert.equal(C.gday(T('2026-12-28', 5, 59)), '2026-12-27'); assert.equal(C.gday(T('2026-12-28', 6)), '2026-12-28'); assert.equal(C.weekOf('2026-12-27'), '2026-12-21'); assert.equal(C.diff('2026-12-28', '2027-01-11'), 14);
});
test('做完一件事 → 英文：看到入口、1／3／10 分鐘，第一次英文之後的不算', () => {
  const ev = [E('room_ready', T(D, 10), { ms: 4000 }), E('activity_start', T(D, 10, 1), { act: 'mini' }), E('activity_end', T(D, 10, 3), { act: 'mini', dur: 120, on: 110 }),
    E('entry_show', T(D, 10, 3, 20), { en: 'card', pos: 'room' }), E('entry_click', T(D, 10, 5), { en: 'card', pos: 'room' }), E('english_start', T(D, 10, 5, 5), { rid: 'r1', en: 'card', pos: 'room', kind: 'daily', prev: 'mini', trig: '' }),
    E('english_end', T(D, 10, 9), { rid: 'r1', kind: 'daily', en: 'card', done: 1, n: 10, ok: 8, dur: 235 }), E('activity_start', T(D, 10, 9, 5), { act: 'shop' }), E('activity_end', T(D, 10, 10), { act: 'shop', dur: 55, on: 50 }), E('session_end', T(D, 10, 11), { dur: 660, on: 600 })];
  const B = C.build(D, { evts: [doc('a', ev), doc('a', ev)] }), r = J(row(B, 'a'));   // 同一批重送
  assert.deepEqual(r.b, { mini: [1, 0, 1, 1] }); assert.deepEqual(r.f, ['mini', 'card', 'daily', '']); assert.deepEqual(r.x['card|room'], [1, 1, 1, 1, 0]); assert.deepEqual(r.e, [1, 1, 10, 8]); assert.deepEqual(r.af, { shop: 1 });
  assert.equal(r.on, 11); assert.equal(r.ac, 10); assert.equal(r.rm, 1); assert.equal(B.sum.dau, 1); assert.equal(B.sum.pcu, 1);
  const M = C.model(new Map([[D, B]]), new Map(), { now: D }), L = J(M.leads(D, D)); assert.equal(L.list[0].k, 'mini'); assert.equal(L.list[0].c, 1); assert.equal(L.direct, 0); assert.deepEqual(J(M.stages(D, D).n), [0, 0, 0, 0, 1]);
});
test('事件名稱都有收進列裡：金幣、商品、扭蛋、社交、相簿', () => {
  const t = T(D, 12), ev = [E('room_ready', t), E('coin', t + 1e3, { amt: 50, why: 'en_daily', bal: 80, lvl: 2 }), E('coin', t + 2e3, { amt: -30, why: 'shop', bal: 50, lvl: 2 }), E('goods_seen', t + 3e3, { win: 'shop', ids: { 'furn:bed': 20, 'furn:rug': 0 } }), E('buy', t + 4e3, { kind: 'furn', id: 'rug', price: 30 }), E('place', t + 5e3, { id: 'rug' }),
    E('gacha', t + 6e3, { id: 'x', tier: 'r', dup: 1 }), E('social', t + 7e3, { kind: 'help', ok: true }), E('social', t + 8e3, { kind: 'visit' }), E('album', t + 9e3, { step: 'open' }), E('game', t + 1e4, { id: 'rain', res: 'win', sec: 30 }), E('session_end', t + 3e4, { dur: 30 })];
  const r = J(row(C.build(D, { evts: [doc('b', ev)] }), 'b')); assert.deepEqual(r.ci, { en_daily: 50 }); assert.deepEqual(r.co, { shop: 30 }); assert.equal(r.bl, 50); assert.deepEqual(r.gs, { 'furn:bed': 20, 'furn:rug': 0 }); assert.deepEqual(r.by, { 'furn:rug': 1 }); assert.deepEqual(r.gc, [1, 1, 0]); assert.deepEqual(r.so, { help: [1, 0], visit: [0, 1] }); assert.deepEqual(r.al, [0, 1, 0, 0]); assert.deepEqual(r.gm, { rain: [1, 1, 0, 30] }); assert.equal(r.q1, 1);
});
test('舊資料回補：摘要和學習紀錄合成一列；測試帳號不算人數；沒有分享的帳號用最後上線日', () => {
  const users = new Map([['c', { lday: D, reg: T('2026-12-01', 12), days: 3 }], ['z', { lday: D, reg: T('2026-12-28', 12) }], ['q', { lday: D, test: true }]]);
  const B = C.build(D, { bday: [{ acct: 'c', vis: 30, min: 20, sess: 2, h: { 10: 20 }, wt: { shop: 5 }, mini: { rain: 2 } }], lsess: [{ acct: 'c', kind: 'daily', done: true, ans: [{ ok: true }, { ok: false }], dur: 120000 }, { acct: 'anon:1', done: true, ans: [{ ok: true }] }], users });
  const r = J(row(B, 'c')); assert.equal(r.hs, 1); assert.equal(r.on, 30); assert.equal(r.ac, 20); assert.deepEqual(r.e, [1, 1, 2, 1]); assert.deepEqual(r.a, { shop: [1, 300, 0] }); assert.equal(row(B, 'z').ns, 1); assert.equal(B.sum.dau, 2); assert.equal(B.sum.eng, 1); assert.equal(B.sum.reg, 1); assert.equal(B.rows.length, 3);
});
test('訪客漏斗走到最遠的一步', () => {
  const t = T(D, 9), a = doc('', [E('page_open', t), E('load_step', t + 1e3, { p: 60 })], { vid: 'v1' }), b = doc('', [E('page_open', t), E('load_step', t + 5e3, { p: 100, ms: 5000 }), E('gate_view', t + 6e3)], { vid: 'v2' }), c = doc('n', [E('auth_result', t + 9e3, { ok: true, new: true }), E('room_ready', t + 2e4)], { vid: 'v2' });
  const V = J(C.build(D, { evts: [a, b, c] }).vis), g = Object.fromEntries(V.map(v => [v.v, v])); assert.equal(g.v1.st, 0); assert.equal(g.v1.lp, 60); assert.equal(g.v2.st, 5); assert.equal(g.v2.nw, 1); assert.equal(g.v2.ms, 5000);
});
test('留存分母只算滿 N 天的人；DWAU＝14 天不重複；玩家狀態', () => {
  const days = new Map(), users = new Map(), R = (...u) => ({ rows: u.map(x => ({ u: x, e: [1, 1, 5, 5] })), vis: [], sum: {} });
  for (let i = 0; i < 20; i++) days.set(C.addDay('2026-12-01', i), R(...(i === 0 ? ['a', 'b'] : i === 1 ? ['a'] : i === 10 ? ['b'] : i === 14 ? ['a'] : i === 19 ? ['n'] : [])));
  users.set('a', { reg: T('2026-12-01', 12) }); users.set('b', { reg: T('2026-12-01', 12) }); users.set('n', { reg: T('2026-12-20', 12) });
  const M = C.model(days, users, { now: '2026-12-20' }), L = M.regs('2026-12-01', '2026-12-20');
  assert.deepEqual(J(M.retain(L, 1)), { k: 1, n: 2 }); assert.deepEqual(J(M.retain(L, 14)), { k: 1, n: 2 }); assert.deepEqual(J(M.retain(L, 30)), { k: 0, n: 0 }); assert.deepEqual(J(M.rolling(L, 7)), { k: 2, n: 2 });
  const A = M.active('2026-12-20'); assert.equal(A.dau, 1); assert.equal(A.wau, 2); assert.equal(A.dwau, 3); assert.equal(A.full.mau, false); assert.equal(A.full.dwau, true);
  const s = J(M.states('2026-12-20').n); assert.equal(s.fresh, 1); assert.equal(s.risk, 1); assert.equal(s.dozing, 1);
});
test('切份、合回來一樣；殘留的舊份不會混進來', () => {
  const B = { rows: Array.from({ length: 50 }, (_, i) => ({ u: 'u' + i, x: '貓'.repeat(20) })), vis: [{ v: 'v' }], sum: { dau: 50 } }, P = C.pack(D, B, 1000); assert.ok(P.length > 3); for (const p of P) assert.ok(Buffer.byteLength(p.doc.data) <= 1100);
  const U = C.unpack([...P.map(p => J(p.doc)), { day: D, i: 90, parts: 91, kind: 'r', data: '[{"u":"old"}]' }]).get(D); assert.equal(U.rows.length, 50); assert.equal(U.vis.length, 1); assert.equal(U.sum.dau, 50);
});
test('打開遊戲的紀錄：每次打開算一個，走到最遠的一步', () => {
  const O = (o, st, x = {}) => Object.assign({ v: 1, o, st, day: D, who: 'new', p: 100, ms: 5000, sec: 3, src: 'fb', dev: 'phone', os: 'ios', br: 'safari' }, x);
  const V = J(C.build(D, { evts: [], opens: [O('a', 'open'), O('a', 'load'), O('a', 'gate'), O('b', 'open'), O('c', 'open', { who: 'known' }), O('c', 'room')] }).vis); assert.equal(V.length, 3);
  assert.deepEqual(V.map(v => v.st).sort(), [0, 2, 5]);
});
