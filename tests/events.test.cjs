// 事件紀錄（js/events.js）、玩家摘要（js/user-stat.js）、同意紀錄（js/consent.js）：node --test tests/events.test.cjs
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('node:crypto');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const only = name => { const t = read('firestore.rules'), i = t.indexOf('function ' + name + '(d)'); return new Set([...t.slice(i, t.indexOf('])', i)).matchAll(/'(\w+)'/g)].map(m => m[1])); };

function load() {
  const ls = new Map(), sent = {}, S = { lvl: 2, flags: {}, settings: {}, grade: { declared: 3 }, acq: { first: { src: 'line', med: 'social' } } };
  const ctx = { console: { warn() { } }, setTimeout: () => 0, clearTimeout() { }, crypto: crypto.webcrypto, navigator: { userAgent: 'iPhone', onLine: true, maxTouchPoints: 5 }, performance: { now: () => 1234 },
    localStorage: { getItem: k => ls.has(k) ? ls.get(k) : null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) },
    document: { hidden: false, addEventListener() { } }, addEventListener() { }, Game: { S }, isFreshSave: () => true, Consent: { ok: () => true }, Cloud: { mode: 'firebase', user: { uid: 'u1', provider: 'google.com', created: 1797000000000 } } };
  ctx.window = ctx; ctx.PurrBoot = { device: () => ({ dev: 'phone', os: 'ios', br: 'safari', pwa: false }), open() { }, spent: () => 1234, clock: 0 }; ctx.clearInterval = () => { }; ctx.PURR_BUILD = { version: '0.95.0' };
  ctx.LearnLog = { lid: 'anon', ready: async () => !ctx.down, F: { doc: (d, ...p) => p.join('/'), serverTimestamp: () => 'now', setDoc: async (p, d) => { if (sent[p]) throw { code: 'permission-denied' }; sent[p] = d; if (ctx.cut) throw { code: 'unavailable' }; } } };
  vm.createContext(ctx); vm.runInContext(read('js/user-stat.js') + read('js/events.js') + ';globalThis.X={UserStat,Ev};', ctx);
  return Object.assign(ctx.X, { ctx, ls, sent, S });
}

test('game day changes at 06:00 Taiwan time', () => {
  const { UserStat } = load(); assert.strictEqual(UserStat.day(Date.parse('2026-12-28T05:59:00+08:00')), '2026-12-27'); assert.strictEqual(UserStat.day(Date.parse('2026-12-28T06:00:00+08:00')), '2026-12-28');
});
test('batch documents and the account summary only hold fields the rules allow', async () => {
  const { Ev, UserStat, sent, ctx } = load(); Ev.open(); Ev.ev('gate_view'); await Ev.flush(true); const d = Object.values(sent)[0]; assert.ok(d);
  for (const k of Object.keys(d)) assert.ok(only('validEvt').has(k), k); assert.strictEqual(d.n, d.ev.length); assert.strictEqual(d.dev, 'phone'); assert.ok(!JSON.stringify(d).includes('@'));
  UserStat.uid = 'u1'; UserStat.doc = {}; UserStat.patch(UserStat.first(ctx.Cloud.user)); UserStat.seen(); UserStat.english(); for (const k of [...Object.keys(UserStat.doc), 'cv', 'cwho', 'cat', 'at']) assert.ok(only('validStat').has(k), k);
});
test('a batch whose answer was lost is sent again with the same id and stored once', async () => {
  const { Ev, sent, ctx } = load(); Ev.open(); for (let i = 0; i < 5; i++) Ev.ev('trigger', { kind: 'coins' });
  ctx.cut = true; await Ev.flush(true); ctx.cut = false; await Ev.flush(true); await Ev.flush(true);
  assert.strictEqual(Object.keys(sent).length, 1); assert.strictEqual(Object.values(sent)[0].ev.length, 5); assert.strictEqual(Ev.list().length, 0);
});
test('sharing off: nothing is recorded and what was waiting is thrown away', async () => {
  const { Ev, UserStat, S, sent, ctx } = load(); Ev.open(); Ev.ev('gate_view'); S.settings.learnShare = false; Ev.ev('gate_view'); assert.strictEqual(Ev.list().length, 1); await Ev.flush(true);
  assert.strictEqual(Ev.list().length, 0); assert.strictEqual(Object.keys(sent).length, 0);
  UserStat.uid = 'u1'; UserStat.doc = {}; UserStat.patch(UserStat.first(ctx.Cloud.user)); UserStat.english(); assert.strictEqual(UserStat.doc.src, undefined); assert.strictEqual(UserStat.doc.how, 'google');
});
test('openings that never finished loading are visits of their own', () => {
  const { Ev, ls } = load(); ls.set('purr-cozy.evt.boot', JSON.stringify([{ k: 'page_open', p: {}, t: 1 }, { k: 'load_step', p: { p: 25 }, t: 2 }, { k: 'page_open', p: {}, t: 3 }, { k: 'load_step', p: { p: 25 }, t: 4 }]));
  Ev.open(); Ev.boot(); const s = Ev.list().map(e => e._s); assert.strictEqual(s[0], s[1]); assert.notStrictEqual(s[1], s[2]); assert.strictEqual(s[2], Ev.S.sid); assert.strictEqual(s[3], Ev.S.sid);
});
test('打開遊戲的紀錄：欄位符合規則、沒有編號，金鑰和 firebase-config.js 一樣', () => {
  const boot = read('js/purr-boot.js'), conf = read('js/firebase-config.js'), get = (t, k) => (t.match(new RegExp(k + "['\"]?\\s*:\\s*['\"]([^'\"]+)")) || [])[1];
  assert.ok(get(conf, 'apiKey')); assert.strictEqual(get(boot, 'key'), get(conf, 'apiKey')); assert.strictEqual(get(boot, 'project'), get(conf, 'projectId'));
  const i = boot.indexOf('const d = Object.assign({ v: 1'), body = boot.slice(i, boot.indexOf('}, this.device())', i)); for (const [, k] of body.matchAll(/[{,]\s*(\w+):/g)) if (!['v'].includes(k)) assert.ok(only('validOpen').has(k), k);
  assert.ok(!/uid|vid|email/.test([...only('validOpen')].join()));
});
