// 事件走一遍（js/events-more.js）：用假的資料庫在瀏覽器裡實際操作，檢查該有的事件都送得出來、內容沒有個資。
// 先在專案根目錄開 http server（port 8123），再執行：node tests/events-walk.cjs
const { chromium } = require('playwright');
const init = (o) => {
  window.NOOK_TEST = 1;
  const load = () => { try { return JSON.parse(localStorage.getItem('__db') || '{}'); } catch (e) { return {}; } };
  let me = null, cbs = []; const S = v => v === '__now__' ? Date.now() : v; const save = d => localStorage.setItem('__db', JSON.stringify(d));
  const stamp = x => { const r = {}; for (const k in x) r[k] = S(x[k]); return r; };
  window.__log = [];
  const put = (p, x, up) => { if (window.__down) throw Object.assign(Error('down'), { code: 'unavailable' }); const d = load(); if (up && !d[p]) throw Object.assign(Error('nf'), { code: 'not-found' }); d[p] = up ? Object.assign({}, d[p], stamp(x)) : stamp(x); save(d); window.__log.push([up ? 'upd' : 'set', p]); };
  window.__put = put; window.__load = load;
  const get = async p => load()[p] || null, off = () => {};
  const users = JSON.parse(localStorage.getItem('__users') || '{}');
  const mk = n => { let isNew = false; if (!users[n]) { isNew = true; users[n] = { uid: 'u_' + n, email: n + '@t.test', displayName: n, providerData: [{ providerId: 'google.com' }], metadata: { creationTime: new Date(Date.now() - (window.__age || 0)).toUTCString() } }; localStorage.setItem('__users', JSON.stringify(users)); } return { user: users[n], isNew }; };
  if (localStorage.getItem('__me')) me = users[localStorage.getItem('__me')];
  window.NOOK_FIREBASE_MOCK = { persistence: 'local', onAuth: cb => { cbs.push(cb); setTimeout(() => cb(me), 50); return off; }, redirectResult: async () => null, isNew: r => r.isNew,
    google: async () => { if (window.__authFail) throw { code: 'auth/popup-closed-by-user' }; const r = mk(window.__who || 'amy'); me = r.user; localStorage.setItem('__me', window.__who || 'amy'); cbs.forEach(c => c(me)); return r; },
    signOut: async () => { me = null; localStorage.removeItem('__me'); cbs.forEach(c => c(null)); }, get: async uid => get('saves/' + uid), set: async (uid, d) => put('saves/' + uid, d), backup: async () => ({}), watchSave: () => off, backups: async () => [], probe: {},
    store: { get, set: async (p, d) => put(p, d), update: async (p, d) => put(p, d, true), del: async p => { const d = load(); delete d[p]; save(d); }, add: async (p, d) => put(p + '/' + Math.random(), d), list: async () => [], query: async () => [], top: async () => [], watch: () => off, newId: () => 'id' + Math.random(), batch: async ops => { for (const [o, p, d] of ops) put(p, d, o === 'update'); }, tx: async fn => fn({ get, set: put, update: (p, d) => put(p, d, true), del() {} }) } };
};
const F = () => { LearnLog.lid = 'anon1'; LearnLog.db = {}; LearnLog.ready = async () => !window.__down; const setDoc = async (p, d) => { if (window.__load()[p] && /^evt/.test(p)) throw { code: 'permission-denied' }; window.__put(p, d); };
  LearnLog.F = { doc: (db, ...p) => p.join('/'), setDoc, serverTimestamp: () => Date.now(), writeBatch: () => { const o = []; return { set: (p, d) => o.push([p, d]), commit: async () => { for (const [p, d] of o) await setDoc(p, d); } }; } }; };
const start = async (opt = {}) => {
  const b = await chromium.launch(), ctx = await b.newContext(Object.assign({ viewport: { width: 1280, height: 800 }, locale: 'zh-TW' }, opt)); await ctx.addInitScript(init); await ctx.route(/gstatic|googletagmanager|google-analytics|youtube|jsdelivr/, r => r.abort());
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (/evt|consent|user-stat/.test(m.text())) console.log('  console:', m.text()); });
  p.boot = async (q = '') => { await p.goto('http://localhost:8123/index.html' + q); await p.waitForFunction(() => typeof Ev !== 'undefined' && Ev.S, null, { timeout: 90000 }); await p.evaluate(F); await p.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 }); };
  p.evs = () => p.evaluate(() => { const d = window.__load(), out = []; for (const k of Object.keys(d).filter(k => /^evt\//.test(k))) for (const e of d[k].ev) out.push(Object.assign({ uid: d[k].uid, sid: d[k].sid, day: d[k].day }, e)); const o = JSON.parse(localStorage.getItem('purr-cozy.evt.out') || 'null'); if (o) for (const e of o.doc.ev) out.push(Object.assign({ uid: o.doc.uid, sid: o.doc.sid, day: o.doc.day, Q: 2 }, e)); for (const e of Ev.list()) out.push(Object.assign({ uid: e._u, sid: e._s, day: e._d, Q: 1 }, e)); return out.sort((a, b) => a.t - b.t); });
  p.show = async () => { for (const e of await p.evs()) { const { e: _, _s, _u, _d, sid, uid, day, t, q, k, Q, ...r } = e; console.log(String(q).padStart(3), sid.slice(-4), uid, day, k.padEnd(15), JSON.stringify(r)); } };
  return { b, ctx, p };
};


const w = (p, ms) => p.waitForTimeout(ms); let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', t); };
(async () => {
 { const { b, p } = await start(); p.setDefaultTimeout(8000); await p.boot('?utm_source=line'); await p.click('.cl-google'); await p.click('text=我已滿 18 歲，同意'); await w(p, 9000);
 await p.evaluate(() => { for (const id in UI.wins) UI.closeWin(id); Game.S.coins = 5000; Game.S.lvl = 12; UI.hud(true); }); await w(p, 1500);
 await p.click('.dock-btn[data-id=shop]'); await w(p, 3500); await p.evaluate(() => { Game.buy('item', Object.keys(ITEMS).find(k => ITEMS[k].price > 50 && ITEMS[k].lvl <= 3 && ITEMS[k].price < 300 && !ITEMS[k].special)); Game.buy('wp', Object.keys(WALLPAPERS).find(k => WALLPAPERS[k].price && WALLPAPERS[k].lvl < 5)); Life.buySupply(Object.keys(SUPPLIES)[0], 2); UI.shopTab = 'gacha'; UI.refresh('shop'); Rewards.gacha(null, 0); }); await w(p, 2500);
 await p.evaluate(() => { UI.closeWin('shop'); Pets.adopt(Object.keys(PETS)[1]); const it = Object.keys(Game.S.inv).find(k => Game.S.inv[k] > 0 && ITEMS[k]); Game.place(it); const x = Game.S.items[Game.S.items.length - 1]; Game.storeItem(x); UI.setEdit(false); }); await w(p, 300);
 await p.evaluate(() => { UI.closeWin('pet'); Life.addNeed('cat_hungry', true); const n = Life.L.needs.find(n => NEED_DEFS[n.type].item); if (n) { Life.L.bag = {}; UI.needCard(n.id); } }); await w(p, 300);
 await p.evaluate(() => { for (const id in UI.wins) UI.closeWin(id); const t = Life.L.daily.tasks[0]; t.prog = t.need; Life.claimTask(0); Life.track('study', 50); Game.reward(0, Game.need(Game.S.lvl) * 1, 'raw'); Rewards.addCoupon(10); Contest.join(); const it = Game.S.items[0]; MiniTable.open(it, Object.keys(MiniTable.games)[0]); }); await w(p, 4500);
 await p.evaluate(() => { const s = MiniTable.session; MiniTable.win(s); MiniTable.end(s, { value: 33, lines: [] }); }); await w(p, 300); await p.evaluate(() => { UI.closeWin('cozygame'); CozyGames.open(Game.S.items[0], 'nosuch'); CozyGames.session.steps = 2; CozyGames.finish(); UI.closeWin('cozygame'); Furn.photo(Game.S.items[0], 50); EvMore.settings(); Game.S.settings.rain = !Game.S.settings.rain; EvMore.settings(); EvMore.taskSet(); Ev.S.on = 95e3; Report.open('stuck'); });
 await w(p, 7000); await p.evaluate(() => { Game.S.gifts.push({ uid: 1, x: 50, y: 150, lvl: 3 }); Game.openGift(Game.S.gifts[0]); LevelGate.finish; UI.openFriends && UI.openFriends(); }); await w(p, 800); 
 const E = await p.evs(), has = (k, f = () => 1) => E.some(e => e.k === k && f(e));
 for (const k of ['room_ready', 'coin', 'goods_seen', 'buy', 'gacha', 'place', 'unplace', 'task_set', 'task_claim', 'coupon', 'contest', 'game', 'setting', 'perf', 'support', 'prize']) ok(has(k), k);
 ok(has('coin', e => e.amt < 0 && e.why === 'gacha'), '抽扭蛋的花費記成 gacha'); ok(has('gacha', e => e.odds && Math.abs(Object.values(e.odds).reduce((a, x) => a + x, 0) - 1000) < 5), '抽的當下公告的機率加起來是 100%');
 const C = E.filter(e => e.k === 'coin'); let chain = 0; for (let i = 1; i < C.length; i++) if (C[i].bal - C[i].amt !== C[i - 1].bal) chain++; console.log('     金幣紀錄', C.length, '筆，接不起來', chain, '筆');
 ok(has('consent', e => e.step === 'agree'), '同意視窗'); const O = await p.evaluate(() => window.__opens || []); ok(O.length >= 5 && O.some(o => o.st === 'room') && O.some(o => o.st === 'ask') && !/@|amy|uid|vid/.test(JSON.stringify(O)), '打開紀錄 ' + O.map(o => o.st + (o.code ? ':' + o.code : '')).join(' '));
 ok(!/@|amy/.test(JSON.stringify(E.map(({ uid, ...e }) => e))), '事件裡沒有 email 或名字'); ok(!p.errs.length, '沒有程式錯誤 ' + p.errs.join('|').slice(0, 300)); await b.close(); }
 { const { b, p } = await start(); p.setDefaultTimeout(8000); await p.boot(); await p.click('.cl-google'); await p.click('text=我已滿 18 歲，同意'); await w(p, 9000);
 const r = await p.evaluate(async () => { const o = {}; const T = async (n, f) => { try { o[n] = String(await f()); } catch (e) { o[n] = 'ERR ' + e.message; } };
  for (const id in UI.wins) UI.closeWin(id); Game.S.lvl = 12; const p0 = Date.now();
  await T('story', () => { Story.start(0); return Learn.sess && Learn.sess.kind; }); await T('storyend', () => Story.finish(Learn.sess));
  await T('album', () => { Album.announce(['w2026-12-21']); }); await T('albumopen', () => AlbumUI.open('w2026-12-21'));
  await T('contest', () => Contest.open()); await T('sup', () => 1); return o; }); 
 await p.evaluate(() => { for (const id in UI.wins) UI.closeWin(id); Pets.adopt(Object.keys(PETS)[1]); const q = Pets.list()[0]; q.lv = 1; q.xp = Pets.xpNeed(1); Game.S.xp = Game.need(Game.S.lvl); for (const [k, id] of [['owner', null], ['pet', q.id]]) { LevelGate.start(k, id); LevelGate.finish(Learn.sess, 8, 8); Learn.sess.step = 'result'; } });
 await p.evaluate(() => { Game.start(); Game.pause(); Game.T().remain -= 60; Game.resetTimer(); Game.addTodo('秘密文字'); Game.toggleTodo(Game.S.todos[Game.S.todos.length - 1].id); Game.addMemo('秘密文字'); });
 await w(p, 6000); const E = await p.evs(), has = (k, s) => E.some(e => e.k === k && (!s || e.step === s)); for (const [k, s] of [['story', 'start'], ['story', 'done'], ['album', 'new'], ['album', 'open'], ['contest'], ['focus', 'start'], ['focus', 'stop'], ['todo', 'add'], ['todo', 'done'], ['memo']]) ok(has(k, s), k + ' ' + (s || '')); for (const who of ['owner', 'pet']) ok(E.some(e => e.k === 'level_up' && e.who === who) && E.some(e => e.k === 'level_exam' && e.who === who && e.pass && e.n === 8), '升級與升級考 ' + who); ok(!p.errs.length, '沒有程式錯誤 ' + p.errs.join('|').slice(0, 300)); await b.close(); }
 process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e.message.slice(0, 600)); process.exit(1); });
