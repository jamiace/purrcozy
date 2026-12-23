/* 呼嚕小窩後台：數據計算（純函式，不碰畫面和 Firestore；tests/stat-core.test.cjs 直接測這個檔）。
   StatCore.build(day, src)  一個遊戲日的原始紀錄 → 每位玩家一列（rows）、每位訪客一列（vis）、全日數字（sum）。存進 stat_day/{day}_{i}。
   StatCore.model(days, users, opt)  把很多天的列和玩家摘要合起來，提供活躍、留存、英文轉換、金幣、品質等算法。
   公式以 docs/analytics-data.md 為準；改定義要把 V 加 1 並重算。遊戲日＝台灣時間 06:00 換日。

   玩家列 r（沒有的欄位省略）：
     u 帳號 · t 測試帳號 · g 批次 · rl adult|parent · gr 年級 · s [來源,形式,活動,素材] · d [裝置,系統,瀏覽器,桌面版 1] · ver · lang
     ns 沒有分享紀錄（只知道有上線） · hs 舊資料補算（沒有入口、活動順序）
     on 畫面開著分鐘 · ac 主動分鐘 · se 上線次數 · rm 進房間次數 · lm 進房間毫秒 · h {時:分鐘} · mu 音樂分鐘 · fo 番茄鐘分鐘
     a {活動:[次數,主動秒,有結果次數]} · fa 第一個活動 · la 最後一個活動 · p 第一次上線的前 5 步 · q1 進來 1 分鐘內離開
     e [開始,完成,題數,答對] 英文 · ek {種類:[開始,完成,題數,答對]} · eo {入口:[開始,完成]} · es {停在哪:次數} · em 英文分鐘
     x {入口|位置:[看到,點,答題,完成,看到後 1 分鐘內離開]} · f [上一件事,入口,種類,觸發] 當天第一次英文 · af {做完英文之後:次數}
     b {做完的事:[看到入口,1 分鐘內做,3 分鐘內做,10 分鐘內做]} 當天第一次英文之前 · tg {觸發:[看到,1,3,10]}
     ci {原因:得到} · co {原因:花掉} · bl 餘額 · lv 等級
     gs {商品:還差多少金幣（0 買得起、-1 等級不夠）} · by {商品:件} · pl {商品:件} · up {商品:件} · nk {缺的用品:次數}
     gc [抽,重複,重複後保留] · gt {稀有度:次數} · go {稀有度:每次抽時公告的千分比加總} · cp [得到,用掉,過期,省下]
     lu [主人升級,寵物升級,到幾級,註冊後第幾天] · lx [考,過] · ts [今天的任務] · td [做完] · tc [領獎] · ta 全部領完 · ah 成就
     so {種類:[成功,失敗]} · tm [[隊伍,類型,成功,出力,人數]] · ct [報名,打到,通過最高階] · st [開始,完成] · al [新一期,打開,看完,下載]
     gm {小遊戲:[局,過關,中途離開,秒]} · sh {分享:次數} · sp 求助次數 · er {錯誤:次數} · fps [平均,最低] · fc 番茄鐘 {start,pause,stop,done:次數, left:停掉時剩幾秒加總} · sg {歌:次數} · ot {其他動作:次數} · set {設定:值} · ck 裝置時間偏差（分）
   訪客列 v：有 opens 的日子每次打開一列（v＝這次打開的亂數，認不出是誰），以前的日子每位訪客一列。w new 第一次打開・re 打開過但沒登入過・known 登入過 · sec 停了幾秒 · ak 看到同意說明 · no 不同意 · v 訪客 · u 帳號 · s · d · ver · st 走到哪（0 打開 1 載入完 2 看到登入 3 登入 4 同意 5 進房間）· lp 載入到幾 % · ms 載入毫秒 · nw 新註冊 · ia 內建瀏覽器 · fl 登入失敗代碼 */
(function (root) {
const V = 2, MIN = 60e3, DAY = 864e5;
const gday = t => new Date(t + 2 * 36e5).toISOString().slice(0, 10);
const addDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const diff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
const dow = d => new Date(d + 'T00:00:00Z').getUTCDay();
const weekOf = d => addDay(d, -((dow(d) + 6) % 7));   // 週一開始
const inc = (o, k, n = 1) => { if (k !== '' && k != null) o[k] = (o[k] || 0) + n; };
const at = (o, k, n) => o[k] || (o[k] = Array(n).fill(0));
const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pctl = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]; };
const sum = a => a.reduce((x, y) => x + y, 0), R = Math.round;
const ENT_ACT = { room: 1 };   // 待在房間不算「做完一件事」
const SELF = { learn_menu: 1, practice: 1, again: 1, daily: 1, words: 1 };

// ---------- 一個遊戲日 ----------
// src: evts（evt 文件）、opens（opens 文件）、bday、lsess（都已經是這一天的）、users（Map uid → users_stat）、info（Map uid → {test,group}）、prev（上次算好的列）
function build(day, src) {
 const users = src.users || new Map(), info = src.info || new Map(), rows = new Map(), vis = new Map(), S = { day, v: V, ev: 0, batches: 0, errAnon: 0, pcu: 0, acu: 0 };
 const row = u => { let r = rows.get(u); if (!r) { r = { u }; const s = users.get(u), i = info.get(u); if ((s && s.test) || (i && i.test)) r.t = 1; if (i && i.group) r.g = i.group; if (s) { if (s.cwho) r.rl = s.cwho; if (s.grade) r.gr = s.grade; if (s.src || s.camp) r.s = [s.src || '', s.med || '', s.camp || '', s.cont || '']; if (s.lvl) r.lv = s.lvl; } rows.set(u, r); } return r; };
 // 同一批重送會是同一份文件；事件再用 e 去重
 const seen = new Set(), per = new Map(), minutes = new Map();
 for (const d of src.evts || []) {
  if (d.env && src.env && d.env !== src.env) continue; S.batches++;
  const skew = d.at && d.t1 ? R((d.t1 - d.at) / MIN) : 0;
  for (const e of d.ev || []) { if (seen.has(e.e)) continue; seen.add(e.e); S.ev++; const key = d.uid || 'v:' + d.vid, L = per.get(key) || (per.set(key, { uid: d.uid || '', vid: d.vid, d: [], ev: [] }).get(key)); L.ev.push(Object.assign({ sid: d.sid, vid: d.vid, D: d, dt: skew > 10 ? skew : 0 }, e)); }
  if (skew > 10 && d.uid) { const r = row(d.uid); r.ck = Math.max(r.ck || 0, skew); }
 }
 for (const L of per.values()) L.ev.sort((a, b) => a.t - b.t || a.q - b.q);
 // 訪客：同一個訪客編號一天一列，取走到最遠
 for (const L of per.values()) for (const e of L.ev) {
  if (!['page_open', 'load_step', 'gate_view', 'auth_result', 'consent', 'room_ready'].includes(e.k)) continue;
  const D = e.D; let v = vis.get(e.vid); if (!v) vis.set(e.vid, v = { v: e.vid, st: 0, lp: 0, s: [D.src, D.med, D.camp, D.cont], d: [D.dev, D.os, D.br, D.pwa ? 1 : 0], ver: D.ver }); if (D.test) v.t = 1; if (D.uid) v.u = D.uid;
  if (e.k === 'page_open') { if (e.inapp) v.ia = String(e.inapp); if (e.src) v.s = [e.src, e.med || '', e.camp || '', e.cont || '']; }
  if (e.k === 'load_step' && !e.fail) { v.lp = Math.max(v.lp, e.p || 0); if (e.p >= 100) { v.st = Math.max(v.st, 1); v.ms = v.ms ? Math.min(v.ms, e.ms || v.ms) : e.ms; } }
  if (e.k === 'load_step' && e.fail) v.lf = 1;
  if (e.k === 'gate_view') v.st = Math.max(v.st, 2);
  if (e.k === 'auth_result') { if (e.ok) { v.st = Math.max(v.st, 3); if (e.new) v.nw = 1; } else v.fl = e.code || 'fail'; }
  if (e.k === 'consent') { v.ak = 1; if (e.step === 'agree') v.st = Math.max(v.st, 4); }
  if (e.k === 'room_ready') v.st = 5;
 }
 if ((src.opens || []).length) { vis.clear(); openRows(src.opens, vis); }
 for (const L of per.values()) { if (!L.uid) { for (const e of L.ev) if (e.k === 'error') S.errAnon++; continue; } if (L.ev.some(e => e.k === 'room_ready' || e.k === 'activity_start' || e.k === 'english_start' || e.k === 'session_end')) person(row(L.uid), L.ev, minutes); }

 // 使用行為摘要：在線、主動、時段、音樂（分享開著的帳號才有）
 for (const b of src.bday || []) {
  const u = b.acct || b.pk; if (!u || /^anon:/.test(u)) continue; const r = row(u); if (b.tester || /^(test-|sim)/.test(b.dev || '')) r.t = 1;
  const v = b.v2 !== false && typeof b.vis === 'number' ? b.vis : b.min || 0; r._on = (r._on || 0) + v; r._ac = (r._ac || 0) + (b.min || 0); r._se = (r._se || 0) + (b.sess || 0);
  for (const h in b.h || {}) { r.h = r.h || {}; inc(r.h, h, b.h[h]); } if (b.mus) r.mu = (r.mu || 0) + b.mus; if (b.focus) r.fo = (r.fo || 0) + b.focus;
  if (!r.rm) { // 還沒有事件紀錄的日子：活動和小遊戲用摘要補
   r.hs = 1; const M = { learn: '', mini: 'mini', furn: 'furn', pet: 'pet', decor: 'decor', shop: 'shop', social: 'visit', tasks: 'tasks', focus: 'focus', music: 'music', avatar: 'avatar', settings: 'settings', room: 'room' };
   for (const k in b.wt || {}) { if (k === 'learn') { r.em = (r.em || 0) + b.wt[k]; continue; } const a = M[k]; if (a) { r.a = r.a || {}; const x = at(r.a, a, 3); x[0]++; x[1] += R(b.wt[k] * 60); } }
   for (const k in b.mini || {}) { r.gm = r.gm || {}; at(r.gm, k, 4)[0] += b.mini[k]; } for (const k in b.soc || {}) { r.so = r.so || {}; at(r.so, k, 2)[0] += b.soc[k]; }
   if (!r.ver && b.app) r.ver = b.app;
  }
 }
 // 學習紀錄：題數、答對率以它為準（關掉分享就沒有）
 const L0 = new Map();
 for (const s of src.lsess || []) {
  const u = s.acct || s.pk; if (!u || /^anon:/.test(u)) continue; const n = (s.ans || []).length || (s.typo || []).length || s.n || 0; const r = row(u); if (s.tester || /^(test-|sim)/.test(s.dev || '')) r.t = 1; if (!n) { if (!r.rm) r.hs = 1; continue; }
  const ok = (s.ans || []).filter(a => a.ok).length + (s.typo || []).filter(a => a.ok && !a.rv).length, k = s.kind || 'other', L = L0.get(u) || (L0.set(u, { e: [0, 0, 0, 0], ek: {}, es: {}, em: 0 }).get(u));
  const add = x => { x[0]++; if (s.done) x[1]++; x[2] += n; x[3] += ok; }; add(L.e); add(at(L.ek, k, 4)); L.em += Math.min(60, (s.dur || 0) / MIN); if (!s.done && s.stop) inc(L.es, String(s.stop).slice(0, 24));
  if (!r.ver && s.app) r.ver = s.app; if (!r.rm) r.hs = 1;
 }
 for (const [u, L] of L0) { const r = row(u), was = r.e; r.e = was ? [Math.max(was[0], L.e[0]), Math.max(was[1], L.e[1]), Math.max(was[2], L.e[2]), Math.max(was[3], L.e[3])] : L.e; if (!r.ek || L.e[0] >= (was ? was[0] : 0)) r.ek = L.ek; if (Object.keys(L.es).length) r.es = L.es; r.em = Math.max(r.em && !r.hs ? r.em : 0, L.em); }
 // 沒有分享紀錄的帳號：玩家摘要的最後上線日是今天，就知道他有來
 for (const [u, s] of users) if (s.lday === day && !rows.has(u)) { const r = row(u); r.ns = 1; }
 for (const p of src.prev || []) if (p.ns && !rows.has(p.u)) rows.set(p.u, p);
 for (const r of rows.values()) { r.on = R(Math.max(r.on || 0, r._on || 0) * 10) / 10; r.ac = R(Math.max(r.ac || 0, r._ac || 0) * 10) / 10; r.se = Math.max(r.se || 0, r._se || 0); delete r._on; delete r._ac; delete r._se; for (const k of ['mu', 'fo', 'em']) if (r[k]) r[k] = R(r[k] * 10) / 10; for (const h in r.h || {}) r.h[h] = R(r.h[h]); }
 const out = [...rows.values()], real = out.filter(r => !r.t);
 const conc = [...minutes.values()].map(s => s.size); S.pcu = conc.length ? Math.max(...conc) : 0; S.acu = conc.length ? R(sum(conc) / 1440 * 10) / 10 : 0;
 Object.assign(S, { n: out.length, dau: real.length, eng: real.filter(r => r.e && r.e[1]).length, reg: [...users].filter(([u, s]) => s.reg && gday(s.reg) === day && !s.test && !((info.get(u) || {}).test)).length, nv: vis.size });
 return { rows: out, vis: [...vis.values()], sum: S };
}

// 每次打開遊戲（opens）→ 走到最遠的一步
const OPEN_ST = { open: 0, load: 1, gate: 2, login: 3, agree: 4, room: 5 };
function openRows(docs, vis) {
 for (const d of docs) {
  let v = vis.get(d.o); if (!v) vis.set(d.o, v = { v: d.o, st: 0, lp: 0, s: [d.src, d.med, d.camp, d.cont], d: [d.dev, d.os, d.br, d.pwa ? 1 : 0], ver: d.ver, w: d.who, sec: 0 });
  v.st = Math.max(v.st, OPEN_ST[d.st] || 0); v.sec = Math.max(v.sec, d.sec || 0); if (d.ver) v.ver = d.ver; if (d.ia) v.ia = d.ia; if (d.test) v.t = 1; if (d.nw) v.nw = 1;
  if (d.st === 'load') v.ms = d.ms; v.lp = v.st >= 1 ? 100 : Math.max(v.lp, d.p || 0);
  if (d.st === 'fail') v.lf = 1; if (d.st === 'authfail') v.fl = d.code || 'fail'; if (d.st === 'ask') v.ak = 1; if (d.st === 'no') v.no = 1;
 }
}

// 一位玩家一天的事件 → 一列
function person(r, ev, minutes) {
 const D = ev[ev.length - 1].D; if (ev.some(e => e.D.test)) r.t = 1; if (D.role) r.rl = D.role; if (D.grade) r.gr = D.grade; if (D.src || D.camp) r.s = [D.src, D.med, D.camp, D.cont]; r.d = [D.dev, D.os, D.br, D.pwa ? 1 : 0]; r.ver = D.ver; if (D.lang) r.lang = D.lang;
 delete r.hs; const O = k => r[k] || (r[k] = {}), A = (k, n) => r[k] || (r[k] = Array(n).fill(0));
 const first = ev.find(e => e.k === 'english_start'), t1 = first ? first.t : Infinity, sids = new Set(), starts = {};
 for (let i = 0; i < ev.length; i++) {
  const e = ev[i]; sids.add(e.sid); starts[e.sid] = starts[e.sid] || e.t;
  if (!r.t && minutes && ['room_ready', 'activity_start', 'activity_end', 'english_start', 'english_end', 'session_end'].includes(e.k)) { const n = ev[i + 1], end = n && n.sid === e.sid && n.t - e.t < 30 * MIN ? n.t : e.t; for (let m = Math.floor(e.t / MIN); m <= Math.floor(end / MIN); m++) (minutes.get(m) || minutes.set(m, new Set()).get(m)).add(r.u); }
  switch (e.k) {
  case 'room_ready': r.rm = (r.rm || 0) + 1; if (!e.re && e.ms && !r.lm) r.lm = e.ms; break;
  case 'activity_start': { if (!r.fa && e.act !== 'room') r.fa = e.act; const p = r.p || (r.p = []); if (p.length < 5 && e.sid === ev[0].sid) p.push(e.act); break; }
  case 'activity_end': { const a = at(O('a'), e.act, 3); a[0]++; a[1] += e.on || 0; if (e.done) a[2]++; if (e.act !== 'room') r.la = e.act; r._s = (r._s || 0) + (e.on || 0);
   if (!ENT_ACT[e.act] && e.t <= t1 + 1000) lead(O('b'), e.act, e.t - (e.dur || 0) * 1000, e.t, ev, first); break; }
  case 'trigger': if (e.t <= t1) lead(O('tg'), e.kind, e.t, e.t, ev, first); break;
  case 'entry_show': case 'entry_click': { const x = at(O('x'), e.en + '|' + (e.pos || ''), 5); if (e.k === 'entry_click') { x[1]++; break; } x[0]++; for (let j = i + 1; j < ev.length && ev[j].t - e.t < MIN; j++) if (ev[j].sid === e.sid && ev[j].k === 'session_end') { x[4]++; break; } break; }
  case 'english_start': { const x = A('e', 4); x[0]++; at(O('ek'), e.kind || 'other', 4)[0]++; at(O('eo'), e.en || 'other', 2)[0]++; if (e.en && e.en !== 'other') at(O('x'), e.en + '|' + (e.pos || ''), 5)[2]++; if (e === first) r.f = [e.prev || '', e.en || 'other', e.kind || '', e.trig || '']; break; }
  case 'english_end': { const x = A('e', 4), k = at(O('ek'), e.kind || 'other', 4); if (e.done) { x[1]++; k[1]++; at(O('eo'), e.en || 'other', 2)[1]++; const s = ev.find(z => z.k === 'english_start' && z.rid === e.rid); if (s && s.en && s.en !== 'other') at(O('x'), s.en + '|' + (s.pos || ''), 5)[3]++; } else if (e.stop) inc(O('es'), String(e.stop).slice(0, 24)); x[2] += e.n || 0; x[3] += e.ok || 0; k[2] += e.n || 0; k[3] += e.ok || 0; r.em = (r.em || 0) + (e.dur || 0) / 60;
   if (e.done) { let nx = 'leave'; for (let j = i + 1; j < ev.length; j++) { const z = ev[j]; if (z.sid !== e.sid || z.k === 'session_end') break; if (z.k === 'english_start') { nx = 'again'; break; } if (z.k === 'activity_start' && z.act !== 'room') { nx = z.act; break; } } inc(O('af'), nx); } break; }
  case 'session_end': r._on = Math.max(r._on || 0, 0); r._d = (r._d || 0) + (e.dur || 0); if (e.on != null) r._a = (r._a || 0) + e.on; if ((e.dur || 0) < 60) r.q1 = (r.q1 || 0) + 1; break;
  case 'focus': inc(O('fc'), e.step); if (e.step === 'stop') inc(O('fc'), 'left', e.left || 0); break; case 'song': inc(O('sg'), e.id || e.type); break; case 'todo': case 'memo': case 'install': inc(O('ot'), e.k + '_' + e.step); break; case 'lore': case 'trick': inc(O('ot'), e.k); break;
  case 'coin': inc(O(e.amt > 0 ? 'ci' : 'co'), e.why || 'other', Math.abs(e.amt || 0)); r.bl = e.bal; r.lv = e.lvl || r.lv; break;
  case 'goods_seen': for (const k in e.ids || {}) { const g = O('gs'); if (Object.keys(g).length < 150 || k in g) g[k] = e.ids[k]; } break;
  case 'buy': inc(O('by'), e.kind + ':' + e.id, e.n || 1); break;
  case 'place': inc(O('pl'), e.id); break; case 'unplace': inc(O('up'), e.id); break; case 'lack': inc(O('nk'), e.what); break;
  case 'gacha': { const g = A('gc', 3); g[0]++; if (e.dup) g[1]++; inc(O('gt'), e.tier); for (const k in e.odds || {}) inc(O('go'), k, e.odds[k]); break; } case 'gacha_dup': if (e.keep) A('gc', 3)[2]++; break;
  case 'coupon': { const c = A('cp', 4); if (e.step === 'got') c[0]++; if (e.step === 'used') { c[1]++; c[3] += e.save || 0; } if (e.step === 'expired') c[2] += e.n || 1; break; }
  case 'level_up': { const l = A('lu', 4); if (e.who === 'owner') { l[0]++; l[2] = e.lvl; l[3] = e.days || 0; r.lv = e.lvl; } else l[1]++; break; } case 'level_exam': { const l = A('lx', 2); l[0]++; if (e.pass) l[1]++; break; }
  case 'task_set': r.ts = Object.keys(e.ks || {}); break; case 'task_done': (r.td = r.td || []).includes(e.id) || r.td.push(e.id); break; case 'task_claim': (r.tc = r.tc || []).includes(e.id) || r.tc.push(e.id); break; case 'task_all': r.ta = 1; break; case 'achieve': r.ah = (r.ah || 0) + 1; break;
  case 'social': { at(O('so'), e.kind, 2)[e.ok ? 0 : 1] += e.kind === 'helped' ? e.n || 1 : 1; if (e.kind === 'team_end') (r.tm = r.tm || []).push([e.team, e.type, e.ok ? 1 : 0, e.mine || 0, e.n || 0]); break; }
  case 'contest': { const c = A('ct', 3); if (e.step === 'join') c[0]++; if (e.step === 'level') { c[1] = Math.max(c[1], e.lvl || 0); if (e.pass) c[2] = Math.max(c[2], e.lvl || 0); } if (e.step === 'open') r.cs = 1; break; }
  case 'story': { const s = A('st', 2); if (e.step === 'start') s[0]++; if (e.step === 'done') s[1]++; break; }
  case 'album': { const a = A('al', 4), i = ['new', 'open', 'read', 'download'].indexOf(e.step); if (i >= 0) a[i]++; break; }
  case 'game': { const g = at(O('gm'), e.id, 4); g[0]++; if (e.res === 'win') g[1]++; if (e.res === 'quit') g[2]++; g[3] += e.sec || 0; break; }
  case 'share': inc(O('sh'), e.what); break; case 'support': r.sp = (r.sp || 0) + 1; if (e.step === 'open') inc(O('ot'), 'report'); break; case 'error': inc(O('er'), e.kind || 'other'); break; case 'perf': r.fps = [e.fps || 0, e.low || 0]; break; case 'setting': O('set')[e.id] = e.v; break;
  }
 }
 // 沒有送到「離開」的那幾次（分頁還開著、被系統關掉）：用最後一個事件的時間
 const ended = new Set(ev.filter(e => e.k === 'session_end').map(e => e.sid)); for (const sid of sids) if (!ended.has(sid)) { const l = ev.filter(e => e.sid === sid); r._d = (r._d || 0) + (l[l.length - 1].t - l[0].t) / 1000; }
 r.se = sids.size; r.on = (r._d || 0) / 60; r.ac = Math.max(r._a || 0, r._s || 0) / 60; for (const k of ['_d', '_a', '_s', '_on']) delete r[k];
}
// 做完一件事（或觸發）之後，有沒有看到入口、1／3／10 分鐘內有沒有開始當天第一次英文
function lead(o, k, t0, t, ev, first) { if (!k) return; const x = at(o, k, 4); if (ev.some(e => e.k === 'entry_show' && e.t >= t0 && e.t <= t + 3 * MIN)) x[0] = 1; const g = first ? first.t - t : Infinity; if (g > -1000) { if (g <= MIN) x[1] = 1; if (g <= 3 * MIN) x[2] = 1; if (g <= 10 * MIN) x[3] = 1; } }

// 存進 Firestore 前切成幾份（一份文件最多 1 MB）
function pack(day, B, max = 600e3) {
 const size = s => new TextEncoder().encode(s).length, parts = []; let cur = [], n = 0;
 for (const r of B.rows) { const l = size(JSON.stringify(r)) + 1; if (n + l > max && cur.length) { parts.push(cur); cur = []; n = 0; } cur.push(r); n += l; } parts.push(cur);
 const V2 = [[]]; n = 0; for (const r of B.vis) { const l = size(JSON.stringify(r)) + 1; if (n + l > max && V2[V2.length - 1].length) { V2.push([]); n = 0; } V2[V2.length - 1].push(r); n += l; }
 const N = parts.length + V2.length; return [...parts.map(p => ['r', p]), ...V2.map(p => ['v', p])].map(([kind, p], i) => ({ id: day + '_' + i, doc: { v: V, day, i, parts: N, kind, n: p.length, data: JSON.stringify(p), sum: i ? {} : B.sum } }));
}
function unpack(docs) { const D = new Map(); for (const d of docs) { let x = D.get(d.day); if (!x) D.set(d.day, x = { day: d.day, rows: [], vis: [], sum: {}, at: 0, got: 0, parts: 0 }); x.got++; if (!d.i) { x.parts = d.parts; x.sum = d.sum || {}; } x.at = Math.max(x.at, d.at || 0); } for (const d of docs) { const x = D.get(d.day); if (d.i >= (x.parts || 99)) continue; let p = []; try { p = JSON.parse(d.data); } catch (e) { } (d.kind === 'v' ? x.vis : x.rows).push(...p); } return D; }

// ---------- 很多天 ----------
// days: Map 日 → {rows, vis, sum}；users: Map uid → users_stat；opt.filter(r, day) 篩選
function model(days, users, opt = {}) {
 const keys = [...days.keys()].sort(), lo = keys[0] || '', hi = keys[keys.length - 1] || '', keep = opt.filter || (() => true), M = { keys, lo, hi, days, users };
 const idx = new Map(), D = new Map(), seen = new Map();   // uid → {日: 列}；日 → 列；uid → 第一次出現日
 for (const d of keys) { for (const r of days.get(d).rows) { if (!seen.has(r.u)) seen.set(r.u, d); (idx.get(r.u) || idx.set(r.u, {}).get(r.u))[d] = r; } }
 // 註冊日：玩家摘要有就用它；還沒補到的舊帳號先用第一次出現的日子（est）
 const reg = new Map(); for (const [u, s] of users) if (s.reg) reg.set(u, { d: gday(s.reg), est: 0, how: s.how || '', s }); for (const [u, d] of seen) if (!reg.has(u)) reg.set(u, { d, est: 1, how: '', s: null });
 const isTest = u => { const s = users.get(u), h = idx.get(u); return !!(s && s.test) || !!(h && Object.values(h).some(r => r.t)) || !!(opt.test && opt.test(u)); }, tcache = new Map(), test = u => { if (!tcache.has(u)) tcache.set(u, isTest(u)); return tcache.get(u); };
 const okU = u => (opt.who === 'test') === test(u) || opt.who === 'all';
 M.reg = u => reg.get(u); M.test = test; M.hist = u => idx.get(u) || {};
 for (const d of keys) D.set(d, days.get(d).rows.filter(r => okU(r.u) && keep(r, d, reg.get(r.u))));
 M.rows = d => D.get(d) || []; M.vis = d => ((days.get(d) || {}).vis || []).filter(v => (opt.who === 'all' || (opt.who === 'test') === !!(v.t || (v.u && test(v.u)))) && (!opt.vfilter || opt.vfilter(v)));
 const eng = r => !!(r.e && r.e[1]); M.eng = eng;
 const lastRow = u => { const h = idx.get(u); if (!h) return null; const k = Object.keys(h).sort(); return h[k[k.length - 1]]; };
 // 某天往前 n 天不重複人數
 const setOf = (d, n, f) => { const s = new Set(); for (let i = 0; i < n; i++) for (const r of M.rows(addDay(d, -i))) if (!f || f(r)) s.add(r.u); return s; }; M.setOf = setOf;
 const full = (d, n) => lo && addDay(d, -(n - 1)) >= lo;   // 資料夠不夠 n 天
 M.active = (d, f) => ({ dau: setOf(d, 1, f).size, wau: setOf(d, 7, f).size, dwau: setOf(d, 14, f).size, mau: setOf(d, 30, f).size, full: { wau: full(d, 7), dwau: full(d, 14), mau: full(d, 30) } });
 M.newOn = d => [...reg].filter(([u, x]) => x.d === d && okU(u) && passU(u)).map(x => x[0]);
 // 註冊的人用篩選：有列就用列，沒有列就用玩家摘要湊一列
 const passU = u => { if (!opt.filter) return true; const r = lastRow(u); if (r) return keep(r, '', reg.get(u)); const s = users.get(u) || {}; return keep({ u, s: [s.src || '', s.med || '', s.camp || '', s.cont || ''], gr: s.grade || 0, rl: s.cwho || '', ver: s.ver || '', lang: s.lang || '' }, '', reg.get(u)); }; M.passU = passU;
 M.regs = (a, b) => [...reg].filter(([u, x]) => x.d >= a && x.d <= b && okU(u) && passU(u)).map(([u, x]) => Object.assign({ u }, x));
 M.total = () => [...reg.keys()].filter(u => okU(u) && passU(u)).length; M.est = () => [...reg].filter(([u, x]) => x.est && okU(u) && passU(u)).length;
 // 留存：第 N 天當天來過 ÷ 已滿 N 天的人（那一天有彙總才算）
 M.retain = (list, n, f) => { let base = 0, k = 0; for (const x of list) { const d = addDay(x.d, n); if (d > opt.now || !days.has(d) || x.d < lo) continue; base++; const r = (idx.get(x.u) || {})[d]; if (r && (!f || f(r))) k++; } return { k, n: base }; };
 M.retainRange = (list, a, b, f) => { let base = 0, k = 0; for (const x of list) { if (addDay(x.d, b) > opt.now || !days.has(addDay(x.d, b)) || x.d < lo) continue; base++; const h = idx.get(x.u) || {}; for (let i = a; i <= b; i++) { const r = h[addDay(x.d, i)]; if (r && (!f || f(r))) { k++; break; } } } return { k, n: base }; };
 M.rolling = (list, n) => { let base = 0, k = 0; for (const x of list) { const d = addDay(x.d, n); if (d > opt.now || x.d < lo) continue; base++; if (Object.keys(idx.get(x.u) || {}).some(z => z >= d)) k++; } return { k, n: base }; };
 // 上週來過這週沒來…：每週人數的組成
 M.weekFlow = d => { const a = setOf(d, 7), b = setOf(addDay(d, -7), 7), nw = new Set(M.regs(addDay(d, -6), d).map(x => x.u)); let both = 0, back = 0, fresh = 0, lost = 0; for (const u of a) if (b.has(u)) both++; else if (nw.has(u)) fresh++; else back++; for (const u of b) if (!a.has(u)) lost++; return { both, back, fresh, lost, wau: a.size, full: full(d, 14) }; };
 // 玩家狀態（H）
 M.states = d => { const o = { fresh: 0, current: 0, back7: 0, back30: 0, risk: 0, dozing: 0, asleep: 0, never: 0 }, who = {}; for (const [u, x] of reg) { if (!okU(u) || x.d > d || !passU(u)) continue; const h = Object.keys(idx.get(u) || {}).filter(k => k <= d).sort(), l = h[h.length - 1]; let s;
  if (!l) s = x.s && x.s.lday && x.s.lday >= addDay(d, -29) ? 'dozing' : x.s && !x.s.days ? 'never' : 'asleep'; else { const g = diff(l, d); if (g === 0) { const p = h[h.length - 2], pg = p ? diff(p, d) : -1; s = x.d === d ? 'fresh' : p == null ? (diff(x.d, d) >= 30 ? 'back30' : diff(x.d, d) >= 7 ? 'back7' : 'current') : pg <= 6 ? 'current' : pg <= 29 ? 'back7' : 'back30'; } else s = g <= 6 ? 'risk' : g <= 29 ? 'dozing' : 'asleep'; } o[s]++; (who[s] = who[s] || []).push(u); } return { n: o, who }; };
 M.days3 = d => { let k = 0, n = 0; for (const u of setOf(d, 7)) { n++; let c = 0; for (let i = 0; i < 7; i++) { const r = (idx.get(u) || {})[addDay(d, -i)]; if (r && eng(r)) c++; } if (c >= 3) k++; } return { k, n }; };
 M.visitDays = (d, n) => { const o = Array(n + 1).fill(0); for (const u of setOf(d, n)) { let c = 0; for (let i = 0; i < n; i++) if ((idx.get(u) || {})[addDay(d, -i)]) c++; o[c]++; } return o; };
 M.curr = d => { const y = addDay(d, -1); let k = 0, n = 0; for (const r of M.rows(y)) { const h = idx.get(r.u) || {}; let was = false; for (let i = 1; i <= 6; i++) if (h[addDay(y, -i)]) was = true; if (!was) continue; n++; if (h[d]) k++; } return { k, n }; };
 M.range = (a, b) => { const o = []; for (let d = a; d <= b; d = addDay(d, 1)) o.push(d); return o; };
 M.each = (a, b, fn) => { for (const d of M.range(a, b)) for (const r of M.rows(d)) fn(r, d); };
 // C2：每人每天走到哪一格
 M.stages = (a, b) => { const o = [0, 0, 0, 0, 0]; let skip = 0; M.each(a, b, r => { if (r.ns || r.hs) { if (r.hs && r.e) { o[eng(r) ? 4 : 3]++; } else skip++; return; } const x = Object.values(r.x || {}); o[eng(r) ? 4 : r.e && r.e[0] ? 3 : x.some(v => v[1]) ? 2 : x.some(v => v[0]) ? 1 : 0]++; }); return { n: o, skip }; };
 // C3：做完這件事 → 接著做英文
 M.leads = (a, b, key = 'b') => { const o = {}; let direct = 0, days1 = 0; M.each(a, b, r => { if (r.ns || r.hs) return; for (const k in r[key] || {}) { const x = o[k] || (o[k] = { k, n: 0, saw: 0, c1: 0, c: 0, c10: 0 }), v = r[key][k]; x.n++; x.saw += v[0]; x.c1 += v[1]; x.c += v[2]; x.c10 += v[3]; } if (r.f) { days1++; if (!r.f[0]) direct++; } });
  const L = Object.values(o), N = sum(L.map(x => x.n)), avg = N ? sum(L.map(x => x.c)) / N : 0; for (const x of L) { x.rate = x.c / x.n; x.rate1 = x.c1 / x.n; x.rate10 = x.c10 / x.n; x.sawRate = x.saw / x.n; x.gain = x.rate < avg ? x.n * (avg - x.rate) : 0; x.few = x.n < 30; } const rk = f => [...L].filter(x => !x.few).sort((p, q) => q[f] - p[f]).map(x => x.k), r1 = rk('rate1'), r10 = rk('rate10'); for (const x of L) x.shaky = !x.few && Math.abs(r1.indexOf(x.k) - r10.indexOf(x.k)) >= 3;
  return { list: L.sort((p, q) => q.gain - p.gain || q.n - p.n), avg, n: N, c: sum(L.map(x => x.c)), direct, first: days1 }; };
 // C4：每個入口（人日）。next＝用這個入口做完的人隔天又做英文
 M.entries = (a, b, byPos) => { const o = {}; M.each(a, b, (r, d) => { const T = {}; for (const k in r.x || {}) { const id = byPos ? k : k.split('|')[0], v = r.x[k], t = T[id] || (T[id] = [0, 0, 0, 0, 0]); for (let i = 0; i < 5; i++) t[i] += v[i]; } for (const id in T) { const x = o[id] || (o[id] = { k: id, show: 0, click: 0, ans: 0, done: 0, leave: 0, times: 0, nx: 0, nxN: 0 }), v = T[id]; x.times += v[0]; if (v[0]) x.show++; if (v[1]) x.click++; if (v[2]) x.ans++; if (v[3]) { x.done++; const m = addDay(d, 1); if (days.has(m) && m <= opt.now) { x.nxN++; const z = (idx.get(r.u) || {})[m]; if (z && eng(z)) x.nx++; } } if (v[4]) x.leave++; } }); return Object.values(o).sort((p, q) => q.show - p.show); };
 M.tally = (a, b, key) => { const o = {}; M.each(a, b, r => { for (const k in r[key] || {}) { const x = o[k] || (o[k] = { k, n: 0, u: new Set(), d: 0 }), v = r[key][k]; x.n += Array.isArray(v) ? v[0] : v; x.d++; x.u.add(r.u); x.v = x.v || []; if (Array.isArray(v)) v.forEach((y, i) => x.v[i] = (x.v[i] || 0) + y); } }); return Object.values(o).map(x => Object.assign(x, { u: x.u.size, us: x.u })).sort((p, q) => q.n - p.n); };
 M.count = (a, b, f) => { const u = new Set(); let d = 0; M.each(a, b, r => { if (f(r)) { d++; u.add(r.u); } }); return { u: u.size, d, us: u }; };
 return M;
}
const API = { V, gday, addDay, diff, dow, weekOf, med, pctl, sum, build, pack, unpack, model, SELF };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.StatCore = API;
})(typeof window !== 'undefined' ? window : globalThis);
