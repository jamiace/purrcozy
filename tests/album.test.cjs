// 成長相簿（js/album.js）的規則測試：node --test tests/album.test.cjs
// 對照企劃 v1.2 第 07 節的驗收情境。
const test = require('node:test'), assert = Object.assign({}, require('node:assert'), { deepStrictEqual: (a, b, m) => require('node:assert').deepStrictEqual(JSON.parse(JSON.stringify(a)), b, m) }), fs = require('fs'), vm = require('vm'), path = require('path');

function load(today) {
  const S = { album: null, savedAt: 1, lvl: 3, vocab: { a: [1] }, items: [], zoo: { pets: [] } };
  const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Promise, Error, Set, Map, RegExp,
    window: {}, document: { hidden: false, body: { classList: { contains: () => false } } },
    Learn: { dayNum: () => ctx.__today, review() { }, answer() { } }, Game: { S, save() { ctx.__saves = (ctx.__saves || 0) + 1; }, replaceState() { } },
    ITEMS: {}, VOCAB: [], VIDX: {}, I18n: { t: k => k } };
  ctx.__today = today; ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'album.js'), 'utf8') + '\n;globalThis.X={ALBUM,AlbumDate,AlbumRules,Album};', ctx, { filename: 'album.js' });
  return Object.assign(ctx.X, { ctx, S });
}
const { AlbumDate: D, AlbumRules: R, ALBUM } = load(0);
const day = k => D.fromKey(k);

test('dates: weeks start on Monday, months on the 1st, keys and ranges', () => {
  assert.strictEqual(D.wkey(day('2026-12-27')), 'w2026-12-21');          // Sunday belongs to the week that started Monday 12/21
  assert.strictEqual(D.wkey(day('2026-12-28')), 'w2026-12-28');
  assert.strictEqual(D.mkey(day('2026-12-31')), 'm2026-12');
  const P = D.period('m2026-12'); assert.strictEqual(D.key(P.from), '2026-12-01'); assert.strictEqual(D.key(P.to), '2027-01-01');
  const W = D.period('w2026-12-28'); assert.strictEqual(W.to - W.from, 7);
  assert.strictEqual(D.period('w2026-12-28-t').key, 'w2026-12-28');      // tester copies use the same period
});

test('36 months: the December issue published 2027/01/01 08:00 expires 2030/01/01 08:00', () => {
  const pub = D.pubTs(D.period('m2026-12').to), d = new Date(pub);
  assert.deepStrictEqual([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()], [2027, 1, 1, 8]);
  const e = new Date(D.expTs(pub)); assert.deepStrictEqual([e.getFullYear(), e.getMonth() + 1, e.getDate(), e.getHours()], [2030, 1, 1, 8]);
});

test('同日拼錯後重試十次：保留首次表現，不產生跨日拼對', () => {
  const W = {}; const d = day('2027-01-03');
  const first = R.spell(W, 'window', d, 'no'); assert.ok(first.counted);
  for (let i = 0; i < 10; i++) assert.ok(R.spell(W, 'window', d, 'ok').dup);
  assert.strictEqual(W.window.l, 0); assert.strictEqual(W.window.s, 0); assert.strictEqual(W.window.a, 0);
});

test('12/28 與 1/5 兩次有效拼對：只計入 1 月，12 月不回填', () => {
  const W = {}; R.spell(W, 'cat', day('2026-12-28'), 'ok'); const r = R.spell(W, 'cat', day('2027-01-05'), 'ok');
  assert.ok(r.achieved);
  const dec = D.period('m2026-12'), jan = D.period('m2027-01');
  assert.strictEqual(R.crossIn(W, dec.from, dec.to).length, 0);
  assert.deepStrictEqual(R.crossIn(W, jan.from, jan.to).map(x => x.w), ['cat']);
});

test('連續 8 個曆日每天都獨立拼對：第 8 日達標', () => {
  const W = {}, d0 = day('2027-01-01'); let got = 0;
  for (let i = 0; i < 8; i++) if (R.spell(W, 'dog', d0 + i, 'ok').achieved) got = d0 + i;
  assert.strictEqual(got, d0 + 7); assert.strictEqual(W.dog.s, d0);     // 中間繼續答對不移動起點
});

test('1/1 對、1/5 錯、1/8 對、1/15 對：1/15 達標，1/8 不提前算入', () => {
  const W = {};
  R.spell(W, 'bird', day('2027-01-01'), 'ok'); R.spell(W, 'bird', day('2027-01-05'), 'no');
  assert.ok(!R.spell(W, 'bird', day('2027-01-08'), 'ok').achieved);
  assert.ok(R.spell(W, 'bird', day('2027-01-15'), 'ok').achieved); assert.strictEqual(W.bird.a, day('2027-01-15'));
});

test('沒有練習的日子不影響；當天第一次用了提示，該日不算，重試不能補位', () => {
  const W = {};
  R.spell(W, 'fish', day('2027-01-01'), 'ok');
  const h = R.spell(W, 'fish', day('2027-01-09'), 'hint'); assert.ok(!h.counted && h.hint);
  assert.ok(R.spell(W, 'fish', day('2027-01-09'), 'ok').dup);            // same day: no second chance
  assert.strictEqual(W.fish.a, 0);
  assert.ok(R.spell(W, 'fish', day('2027-01-10'), 'ok').achieved);       // the gap days never reset the start
});

test('「以前會卡住」與「後來又卡住了」', () => {
  const W = {};
  R.spell(W, 'window', day('2026-12-03'), 'no');
  R.spell(W, 'window', day('2026-12-06'), 'ok'); R.spell(W, 'window', day('2026-12-14'), 'ok');
  const dec = D.period('m2026-12');
  assert.deepStrictEqual(R.stuckIn(W, dec.from, dec.to).map(x => x.w), ['window']);
  R.spell(W, 'window', day('2026-12-20'), 'no');
  assert.strictEqual(R.stuckIn(W, dec.from, dec.to).length, 0);          // 達標後又拼錯：不當作目前穩定會的例字
  assert.strictEqual(R.crossIn(W, dec.from, dec.to)[0].a, day('2026-12-14')); // 首次達標日保留
  assert.ok(R.crossIn(W, dec.from, dec.to)[0].x);
  // 日後重達不算新字
  R.spell(W, 'window', day('2026-12-21'), 'ok'); const again = R.spell(W, 'window', day('2026-12-29'), 'ok');
  assert.ok(!again.achieved);
});

test('還在練習：選得出來、最近一次拼錯', () => {
  const W = {}; R.choice(W, 'because', 100, true); R.spell(W, 'because', 101, 'no'); R.spell(W, 'apple', 101, 'no');
  assert.deepStrictEqual(R.practicing(W).map(x => x.w), ['because']);
});

test('同難度比較：兩期各至少 20 題才給百分點', () => {
  const rows = R.compare({ 1: [14, 20], 2: [3, 9] }, { 1: [18, 20], 2: [8, 10] });
  assert.strictEqual(rows.find(r => r.l === 1).pts, 20);
  assert.strictEqual(rows.find(r => r.l === 2).pts, null);
});

test('週記選材：每類最多一張，第一次 → 突破 → 改變，事件編號去重', () => {
  const evs = [{ id: 'e1', t: 'furn', d: 3 }, { id: 'e2', t: 'trick', d: 4 }, { id: 'e3', t: 'pet', d: 2 }, { id: 'e4', t: 'word', d: 1 }, { id: 'e4', t: 'word', d: 1 }];
  assert.deepStrictEqual(R.pickCards(evs).map(e => e.id), ['e2', 'e4', 'e1']);
  assert.deepStrictEqual(R.pickCards([{ id: 'x', t: 'lvl', d: 1 }]).map(e => e.id), ['x']); // 只有一件事就一張
});

test('跨年週在 1/4 補選 12/31 照片：12 月刊新增，改選時移出舊月', () => {
  const pick = { ev: 'e9', d: day('2026-12-31') };
  assert.deepStrictEqual(R.repick(null, pick), { add: 'm2026-12', remove: null });
  let dec = R.monthPicks([], 'w2026-12-28', pick); assert.strictEqual(dec.length, 1);
  dec = R.monthPicks(dec, 'w2026-12-28', pick); assert.strictEqual(dec.length, 1);           // 同一事件不重複
  const jan = { ev: 'e10', d: day('2027-01-02') };
  assert.deepStrictEqual(R.repick(pick, jan), { add: 'm2027-01', remove: 'm2026-12' });
  assert.strictEqual(R.monthPicks(dec, 'w2026-12-28', null).length, 0);
});

test('當月改題兩次，次月沒有月刊：只收到最後一題，仍可收信', () => {
  const X = load(day('2027-01-10')), A = X.Album.A;
  A.ph.push({ id: 'p1', d: day('2026-12-20') }, { id: 'p2', d: day('2027-01-05') });
  X.Album.setQuiz({ key: 'w2026-12-14', ph: 'p1', d: day('2026-12-20'), box: [.1, .1, .2, .2] });
  X.Album.setQuiz({ key: 'w2027-01-05', ph: 'p2', d: day('2027-01-05'), box: [.3, .3, .2, .2] });
  assert.strictEqual(A.quiz.cur.m, 'm2027-01');                          // 以出題日計算
  X.Album.deliverQuiz(); assert.strictEqual(X.Album.letters().length, 0); // 同一個月還沒寄出
  X.ctx.__today = day('2027-02-01'); X.Album.deliverQuiz();
  assert.deepStrictEqual(X.Album.letters().map(q => q.ph), ['p2']);
});

test('1 月許願、3 月完成：保留兩個日期，2 月未完成不扣分', () => {
  const X = load(day('2027-01-08')), A = X.Album.A;
  X.Album.setWish({ ph: 'p1', d: day('2027-01-08'), text: 0 });
  X.ctx.__today = day('2027-02-08'); X.Album.wishState('wait');
  assert.ok(A.wish && A.wish.st === 'open');
  X.ctx.__today = day('2027-03-08'); X.Album.wishState('done', 'p3');
  assert.strictEqual(A.wish, null); const w = A.wishes[A.wishes.length - 1];
  assert.strictEqual(w.at, day('2027-01-08')); assert.strictEqual(w.end, day('2027-03-08')); assert.strictEqual(w.st, 'done');
});

test('發刊：沒有活動的期間不製造空刊；有活動才發', () => {
  const X = load(day('2027-01-12')), A = X.Album.A; A.start = day('2026-12-20');
  const due = X.Album.due(); assert.ok(due.includes('w2027-01-04') && due.includes('m2026-12'));
  assert.ok(!X.Album.active(D.period('w2027-01-04')));
  A.st['w2027-01-04'] = { n: 3, r: 2, days: {}, sp: {}, hx: 0, sn: 0, sr: 0 };
  assert.ok(X.Album.active(D.period('w2027-01-04')));
});
