#!/usr/bin/env node
/* ============================================================
   呼嚕小窩 0.93.22 壓力測試：很多個「DB 流量 bot」同時玩，照遊戲程式本身的存檔節奏讀寫 Firestore。
   - 每個 bot 是一個玩家：登入（匿名帳號，或 --accounts 的 Email 帳號）→ 開遊戲 → 一直玩 → 1–2 小時後關掉再開
     玩的內容：每日單字／自由練習／挑戰賽（每題 10–20 秒）、Meow Typo、小遊戲（3–5 分鐘）、商店／佈置／照顧貓、看排行榜
   - 讀寫的文件、欄位、頻率都照遊戲（js/cloud.js、social.js、contest.js、learn-log.js、activity-log.js）：
       存檔 saves：平常 90 秒合併一次，答完一輪 10 秒內；寫之前每 5 分鐘確認一次 sess（單一裝置）；每 10 分鐘拉一次雲端存檔
       學習紀錄 learnlog/{uid}/lsess（每回合一份）、使用行為 learnlog/{uid}/bday（每 15 分鐘）
       名片 profiles、排行榜 board、房間 rooms（每 10–30 分鐘）、幫忙紀錄 rooms/{uid}/help（每 15 分鐘）、挑戰賽 contest/{週}/test
     沒有模擬：好友互加、組隊（需要兩個人來回交易，這次不做）。
   - 所有資料寫在 env/<env>/ 底下（預設 env/load = 壓測區），不會碰到正式資料。
   - 每分鐘把數據寫到 env/<env>/stress/{runId}/m/…，後台「壓力測試」頁與自動警報讀這裡；後台按「停止」所有 bot 會在 1 分鐘內結束。

   node tools/stress/stress.cjs run --bots 10 --minutes 5 [--env load] [--run 名稱] [--ramp 1] [--accounts .stress/accounts.json]
   node tools/stress/stress.cjs run --config tools/stress/run.json --shard 0 --shards 10      （GitHub Actions：.github/workflows/stress.yml）
   ============================================================ */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const KEY = 'AIzaSyCZDorIT08dX1oqF4RZ8pTqDStl0pwWR_Q', PROJECT = 'pocket-nook', REF = 'https://purrcozy.ltrust.tw/';
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const argv = process.argv.slice(2), CMD = argv[0] || 'run';
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const CFG = Object.assign({ env: 'load', bots: 10, minutes: 5, ramp: 1, saveKB: 60, roomKB: 12, budgetUSD: 15, app: '0.93.22' },
  arg('config') ? JSON.parse(fs.readFileSync(arg('config'), 'utf8')) : {});
for (const k of ['env', 'run', 'accounts']) if (arg(k) != null) CFG[k] = arg(k);
for (const k of ['bots', 'minutes', 'ramp', 'saveKB', 'roomKB', 'budgetUSD']) if (arg(k) != null) CFG[k] = +arg(k);
const SHARD = +arg('shard', 0), SHARDS = +arg('shards', 1);
const RUN = CFG.run || ('r' + new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, ''));
const ENV = CFG.env === 'prod' ? '' : 'env/' + CFG.env + '/';
if (CFG.env === 'prod') { console.error('不能對正式資料壓測'); process.exit(1); }
const GROUP = n => CFG.env === 'prod' ? n : CFG.env + '_' + n;   // lsess / bday are renamed per environment (js/firebase-config.js)
const LOGDIR = path.resolve(arg('logdir', path.join(__dirname, '..', '..', '.stress', 'logs'))); fs.mkdirSync(LOGDIR, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
const T0 = Date.now(), END = T0 + CFG.minutes * 60e3;
let stopping = false, stopWhy = '';

// ---------- metrics ----------
const M = { ops: {}, err: {}, codes: {}, lat: {}, R: 0, W: 0, totR: 0, totW: 0, totOps: 0, totErr: 0 };
function note(op, ms, ok, code, reads, writes) {
  M.ops[op] = (M.ops[op] || 0) + 1; M.totOps++;
  (M.lat[op] || (M.lat[op] = [])).push(ms);
  if (!ok) { M.err[op] = (M.err[op] || 0) + 1; M.totErr++; const c = String(code || 'ERR').replace(/[^A-Za-z0-9_]/g, '_').slice(0, 40); M.codes[c] = (M.codes[c] || 0) + 1; }
  M.R += reads || 0; M.W += writes || 0; M.totR += reads || 0; M.totW += writes || 0;
}
const pct = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : 0;

// ---------- Firestore REST ----------
const enc = v => v === null || v === undefined ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const dec = v => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? +v.integerValue : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : 'nullValue' in v ? null : 'timestampValue' in v ? Date.parse(v.timestampValue) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)])) : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : null;
const fields = doc => Object.fromEntries(Object.entries((doc && doc.fields) || {}).map(([k, v]) => [k, dec(v)]));
const BYTOK = new Map();   // token -> bot, so a failed request can be pinned on the bot that sent it
const botErr = (tok, op, code) => { const b = tok && BYTOK.get(tok); if (b) { b.errN++; b.lastErr = op + ' ' + String(code || '').slice(0, 40); b.errAt = Date.now(); } };
async function http(op, method, url, body, tok, count) {
  const t = Date.now();
  try {
    const r = await fetch(url, { method, headers: Object.assign({ 'Content-Type': 'application/json', Referer: REF }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: body == null ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000) });
    const txt = await r.text(); let j = {}; try { j = txt ? JSON.parse(txt) : {}; } catch (e) { }
    const ms = Date.now() - t;
    if (r.status === 404 && method === 'GET') { note(op, ms, true, '', 1, 0); return { ok: true, status: 404, j: null }; }
    const e = Array.isArray(j) ? (j.find(x => x.error) || {}).error : j.error;
    if (!r.ok || e) { botErr(tok, op, (e && (e.status || e.message)) || ('HTTP' + r.status)); note(op, ms, false, (e && (e.status || e.message)) || ('HTTP' + r.status), method === 'GET' ? 1 : 0, 0); return { ok: false, status: r.status, code: (e && (e.status || e.message)) || ('HTTP' + r.status) }; }
    const [rd, wr] = count ? count(j) : [0, 0]; note(op, ms, true, '', rd, wr); return { ok: true, status: r.status, j };
  } catch (e) { botErr(tok, op, e.name === 'TimeoutError' ? 'TIMEOUT' : 'NET'); note(op, Date.now() - t, false, e.name === 'TimeoutError' ? 'TIMEOUT' : 'NET_' + (e.cause && e.cause.code || e.name), 0, 0); return { ok: false, status: 0, code: 'NET' }; }
}
const P = p => ENV + p;   // environment path
const fsGet = (op, tok, p) => http(op, 'GET', `${DOCS}/${P(p)}`, null, tok, () => [1, 0]);
const fsList = (op, tok, p, n) => http(op, 'GET', `${DOCS}/${P(p)}?pageSize=${n}`, null, tok, j => [Math.max(1, (j.documents || []).length), 0]);
const fsTop = (op, tok, parent, coll, field, n) => http(op, 'POST', `${DOCS}/${P(parent).replace(/\/$/, '')}:runQuery`.replace('documents/:runQuery', 'documents:runQuery'),
  { structuredQuery: { from: [{ collectionId: coll }], orderBy: [{ field: { fieldPath: field }, direction: 'DESCENDING' }], limit: n } }, tok, j => [Math.max(1, (Array.isArray(j) ? j : []).filter(x => x.document).length), 0]);
// one commit = one Firestore request; writes = [[path, data, stampField], …] ('at' / 'updated' become the server time like serverTimestamp())
const fsCommit = (op, tok, writes) => http(op, 'POST', `${DOCS}:commit`, { writes: writes.map(([p, data, stamp]) => Object.assign({ update: { name: `projects/${PROJECT}/databases/(default)/documents/${P(p)}`, fields: enc(data).mapValue.fields } }, stamp ? { updateTransforms: [{ fieldPath: stamp, setToServerValue: 'REQUEST_TIME' }] } : {})) }, tok, () => [0, writes.length]);

// ---------- game-shaped data ----------
const filler = kb => { const parts = []; let n = 0; while (n < kb * 1024) { const s = JSON.stringify({ k: 'it_' + crypto.randomBytes(3).toString('hex'), x: Math.floor(rnd(0, 320)), y: Math.floor(rnd(0, 200)), uid: n }); parts.push(s); n += s.length + 1; } return '[' + parts.join(',') + ']'; };
const SAVE_BODY = filler(CFG.saveKB), ROOM_BODY = filler(CFG.roomKB);
const tw = (ms = Date.now()) => new Date(ms + 8 * 3600e3);
const dayKey = () => tw(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
const weekKey = () => { const d = tw(Date.now() - 6 * 3600e3); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return 'w' + d.toISOString().slice(0, 10); };
const hm = () => tw().toISOString().slice(11, 16);
const KN = { daily: '每日任務', practice: '自由練習', grade: '年級題庫', need: '弱點加強', train: '特訓', chal: '挑戰關卡' };
const MINIS = ['街機', '卡牌', '樂器', '迷宮', '物理', '彈珠台', '桌遊', '投擲', '販賣機', '接線'];
const KINDS = ['daily', 'practice', 'practice', 'grade', 'need', 'train', 'chal'], QT = ['en2zh', 'zh2en', 'listen', 'spell', 'cloze'];

// ---------- accounts ----------
// 帳號：預設用事先建好的 stress0001@purrcozy.test …（"accounts": "emails"，密碼由 botpass.cjs 推導）；也可以給 accounts.json；"anon" = 每次建立匿名帳號
const BP = require('./botpass.cjs');
const ACCOUNTS = CFG.accounts === 'anon' ? [] : !CFG.accounts || CFG.accounts === 'emails' ? Array.from({ length: Math.max(CFG.bots, 1) + 1 }, (_, i) => ({ email: BP.email(i + 1), password: BP.pass(BP.email(i + 1)) }))
  : fs.existsSync(CFG.accounts) ? Object.values(JSON.parse(fs.readFileSync(CFG.accounts, 'utf8')).accounts || {}).filter(a => a.uid) : [];
async function signIn(b) {
  for (let i = 0; !stopping; i++) {
    const a = ACCOUNTS[b.n];
    const r = a ? await http('auth.signin', 'POST', `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`, { email: a.email, password: a.password, returnSecureToken: true })
      : await http('auth.signup', 'POST', `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { returnSecureToken: true });
    if (r.ok) { BYTOK.set(r.j.idToken, b); b.tok = r.j.idToken; b.refresh = r.j.refreshToken; b.uid = r.j.localId; b.tokAt = Date.now(); b.email = a ? a.email : ''; return true; }
    if (i === 0 || i % 10 === 0) console.log(`bot ${b.n + 1} 登入失敗（${r.code}），稍後再試`);
    await sleep(/TOO_MANY|QUOTA/.test(r.code || '') ? rnd(60e3, 180e3) : rnd(5e3, 20e3));
  }
  return false;
}
async function token(b) {
  if (Date.now() - b.tokAt < 50 * 60e3) return b.tok;
  const t = Date.now();
  try {
    const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: REF }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(b.refresh) });
    const j = await r.json(); note('auth.refresh', Date.now() - t, r.ok, r.ok ? '' : (j.error && j.error.message), 0, 0);
    if (r.ok) { BYTOK.set(j.id_token, b); b.tok = j.id_token; b.refresh = j.refresh_token; b.tokAt = Date.now(); }
  } catch (e) { note('auth.refresh', Date.now() - t, false, 'NET', 0, 0); }
  return b.tok;
}

// ---------- one bot ----------
class Bot {
  constructor(n) { this.n = n; this.rev = 0; this.dirty = false; this.due = 0; this.sessAt = 0; this.pullAt = 0; this.dayAt = 0; this.pubAt = 0; this.boardAt = 0; this.helpAt = 0; this.lvl = 1; this.coins = 50; this.xp = 0; this.online = false; this.sid = ''; this.dev = 'test-stress-' + crypto.randomBytes(4).toString('hex'); this.name = '壓測' + String(n + 1).padStart(4, '0'); this.skill = rnd(.5, .9); this.mins = 0; this.sess = 0; this.contest = { l: 0, a: 0, n: 0, tries: 0 }; this.act = '等待上線'; this.actAt = Date.now(); this.errN = 0; this.lastErr = ''; this.errAt = 0; this.qN = 0; this.mgN = 0; this.saveN = 0; }
  doing(a) { this.act = a; this.actAt = Date.now(); }
  // one row for the admin page (壓力測試 → bot 即時動態)
  // [編號, 在線, 正在做, 開始做的時間(秒), 等級, 金幣, 答題數, 小遊戲數, 存檔數, 開遊戲次數, 遊玩分鐘, 錯誤數, 最後錯誤, 最後錯誤時間(秒)]
  row() { return [this.n + 1, this.online ? 1 : 0, this.act, Math.round(this.actAt / 1000), this.lvl, this.coins, this.qN, this.mgN, this.saveN, this.sess, Math.round(this.mins), this.errN, this.lastErr, Math.round(this.errAt / 1000)]; }
  async T() { return token(this); }
  mark(soon) { this.dirty = true; const at = Date.now() + (soon ? 10e3 : 90e3); if (!this.due || at < this.due) this.due = at; }
  save(force) { const p = (this.saving || Promise.resolve()).then(() => this._save(force)); this.saving = p.catch(() => {}); return p; }   // one save at a time, or two saves pick the same rev and the second is refused
  async _save(force) {
    if (!this.dirty && !force) return; this.dirty = false; this.due = 0;
    if (Date.now() - this.sessAt > 5 * 60e3) { this.sessAt = Date.now(); await fsGet('sess.get', await this.T(), 'sess/' + this.uid); }
    const rev = this.rev + 1, d = { v: 1, schema: 5, rev, savedAt: Date.now(), device: this.dev, lvl: this.lvl, coins: this.coins, email: this.email || '', dev: false, sync: { stress: RUN }, data: SAVE_BODY };
    const r = await fsCommit('save.set', await this.T(), [['saves/' + this.uid, d, 'updated']]);
    if (r.ok) { this.rev = rev; this.saveN++; }
    else if (r.status === 403) { const g = await fsGet('save.get', await this.T(), 'saves/' + this.uid); if (g.ok && g.j) this.rev = fields(g.j).rev || this.rev; this.mark(true); }   // conflict: read back, write again
  }
  async open() {
    this.doing('開遊戲'); const tok = await this.T(); this.sess++;
    const g = await fsGet('save.get', tok, 'saves/' + this.uid); if (g.ok && g.j) this.rev = fields(g.j).rev || 0;
    await fsGet('ctrl.get', tok, 'ctrl/' + this.uid);
    await fsGet('players.get', tok, 'players/' + this.uid);
    await fsGet('sess.get', tok, 'sess/' + this.uid);
    this.sid = crypto.randomBytes(8).toString('hex'); await fsCommit('sess.set', tok, [['sess/' + this.uid, { sid: this.sid, device: this.dev, at: 0 }, 'at']]); this.sessAt = Date.now();
    if (!this.code) { this.code = Array.from({ length: 6 }, () => pick('ABCDEFGHJKMNPQRSTUVWXYZ23456789')).join(''); await fsCommit('code.set', tok, [['codes/' + this.code, { uid: this.uid, at: 0 }, 'at']]); }
    if (!this.rev) await this.save(true);
    await this.publish(true);
    await fsGet('contest.row', tok, `contest/${weekKey()}/test/${this.uid}`);
    this.pullAt = Date.now(); this.online = true;
  }
  async publish(force) {
    const tok = await this.T(), now = Date.now();
    if (force || now - this.pubAt > rnd(10, 30) * 60e3) {
      this.pubAt = now;
      await fsCommit('profile.set', tok, [['profiles/' + this.uid, { name: this.name, code: this.code || '', status: '', ava: { body: 1, hair: 2 }, lvl: this.lvl, pets: [{ id: 1, k: 'cat', n: '麻糬' }], wk: weekKey(), wm: Math.floor(this.mins), tm: Math.floor(this.mins), room: ROOM_BODY, dev: false, grade: '', at: 0 }, 'at']]);
      await fsCommit('room.set', tok, [['rooms/' + this.uid, { name: this.name, data: ROOM_BODY, at: 0 }, 'at']]);
    }
    if (force || now - this.boardAt > 3 * 3600e3) { this.boardAt = now; await fsCommit('board.set', tok, [['board/' + this.uid, { name: this.name, ava: { body: 1 }, lvl: this.lvl, lv: this.lvl, coins: this.coins, tm: Math.floor(this.mins), w: { [weekKey().replace(/-/g, '')]: Math.floor(this.mins) }, dev: false, at: 0 }, 'at']]); }
  }
  async lsess(kind, ans, typo) {
    const id = Date.now().toString(36) + '-' + crypto.randomBytes(7).toString('hex'), t1 = Date.now(), t0 = t1 - ans.length * 15000 - typo.length * 15000;
    const right = ans.filter(a => a.ok).length + typo.filter(a => a.ok).length;
    await fsCommit('learnlog.add', await this.T(), [[`learnlog/${this.uid}/${GROUP('lsess')}/${id}`, { v: 1, id, lid: this.uid, acct: this.uid, dev: this.dev, app: CFG.app, lang: 'zh-TW', kind, sub: '', t0, t1, dur: t1 - t0, done: true, stop: 'result', n: ans.length + typo.length, right, coins: right * 2, xp: right * 3, streak: 1, lv: '123', ans, rev: [], typo, at: 0 }, 'at']]);
  }
  async day() {
    const d = dayKey(), m = Math.min(1440, Math.floor(this.mins));
    await fsCommit('bday.set', await this.T(), [[`learnlog/${this.uid}/${GROUP('bday')}/${d}`, { v: 2, d, lid: this.uid, acct: this.uid, dev: this.dev, app: CFG.app, tester: true, min: m, vis: m, sess: Math.min(500, this.sess), h: { [String(tw().getUTCHours())]: m }, win: { study: m / 2 }, wt: { study: m / 2, room: m / 2 }, mini: {}, fp: {}, mus: 0, songs: 0, pet: {}, furn: {}, edit: 0, focus: 0, soc: {}, first: this.first || (this.first = hm()), last: hm(), at: 0 }, 'at']]);
  }
  // background timers of the game while it is open (checked every 15 s)
  async tick() {
    if (!this.online || this.busy) return; this.busy = true;
    try {
      const now = Date.now();
      if (this.dirty && now >= this.due) await this.save();
      if (now - this.pullAt > 10 * 60e3) { this.pullAt = now; await fsGet('save.pull', await this.T(), 'saves/' + this.uid); }
      if (now - this.dayAt > 15 * 60e3) { this.dayAt = now; await this.day(); }
      if (now - this.helpAt > 15 * 60e3) { this.helpAt = now; await fsList('help.list', await this.T(), `rooms/${this.uid}/help`, 60); }
      await this.publish(false);
    } finally { this.busy = false; }
  }
  async wait(ms) { const until = Date.now() + ms; while (!stopping && Date.now() < until) await sleep(Math.min(5000, until - Date.now())); this.mins += ms / 60e3; }
  async quiz(contest) {
    const n = contest ? 10 : Math.floor(rnd(6, 11)), ans = [], kind = contest ? 'contest' : pick(KINDS);
    for (let i = 0; i < n && !stopping; i++) { this.doing((contest ? '挑戰賽' : '答題・' + (KN[kind] || kind)) + ` 第 ${i + 1}/${n} 題`); const t = rnd(10e3, 20e3); await this.wait(t); this.qN++; const ok = Math.random() < this.skill; ans.push({ i: Math.floor(rnd(0, 7000)), t: pick(QT), ok: ok ? 1 : 0, ms: Math.round(t), p: +this.skill.toFixed(2), gr: Math.ceil(rnd(1, 12)) }); this.xp += ok ? 3 : 1; this.coins += ok ? 2 : 0; this.mark(false); }
    if (this.xp > this.lvl * 60) this.lvl++;
    this.mark(true); await sleep(1500); await this.lsess(kind, ans, []);
    if (contest) {
      const C = this.contest; C.tries++; C.n += ans.length; const pass = ans.filter(a => a.ok).length >= 8; if (pass && C.l < 6) C.l++; C.a = Math.round(1000 * this.skill);
      const tok = await this.T(); await fsCommit('contest.set', tok, [[`contest/${weekKey()}/test/${this.uid}`, { name: this.name, ava: { body: 1 }, grade: '', l: C.l, a: C.a, n: Math.min(2000, C.n), s: C.l * 1000 + C.a, tries: Math.min(500, C.tries), at: 0 }, 'at']]);
      await fsTop('contest.top', tok, `contest/${weekKey()}`, 'test', 's', 50);
    }
  }
  async typo() {
    const n = Math.floor(rnd(8, 16)), typo = [];
    for (let i = 0; i < n && !stopping; i++) { this.doing(`打字練習 第 ${i + 1}/${n} 字`); const t = rnd(10e3, 20e3); await this.wait(t); this.qN++; typo.push({ i: Math.floor(rnd(0, 7000)), ok: Math.random() < this.skill ? 1 : 0, ms: Math.round(t) }); this.mark(false); }
    this.mark(true); await sleep(1500); await this.lsess('typo', [], typo);
  }
  async life() {
    this.doing('登入中'); if (!await signIn(this)) return;
    while (!stopping) {
      await this.open();
      const sessEnd = Date.now() + rnd(60, 120) * 60e3;
      while (!stopping && Date.now() < sessEnd) {
        const r = Math.random();
        if (r < .42) await this.quiz(false);
        else if (r < .52) await this.quiz(true);
        else if (r < .62) await this.typo();
        else if (r < .82) { this.doing('小遊戲・' + pick(MINIS)); await this.wait(rnd(3, 5) * 60e3); this.mgN++; this.coins += 5; this.mark(true); }          // mini-game: 3–5 min, reward at the end
        else if (r < .95) { const what = pick(['逛商店', '佈置房間', '照顧貓咪']); for (let i = 0, k = Math.floor(rnd(2, 6)); i < k && !stopping; i++) { this.doing(what); await this.wait(rnd(5e3, 20e3)); this.mark(false); } }   // shop, decorating, cat care
        else { this.doing('看排行榜'); await fsTop('board.top', await this.T(), '', 'board', 'lvl', 30); await this.wait(rnd(10e3, 40e3)); }   // looking at the leaderboard
        if (Math.random() < .1) { this.doing('發呆（開著遊戲聽音樂）'); await this.wait(rnd(60e3, 180e3)); }   // a short break (music on, idle)
      }
      this.online = false; this.doing('關遊戲（存檔）'); await this.save(true); await this.day();   // closing the game
      this.doing('離線，等一下再開'); if (!stopping) await this.wait(rnd(5e3, 30e3));
    }
    this.online = false; if (this.uid) { await this.save(true).catch(() => { }); } this.doing('已結束');
  }
}

// ---------- the run ----------
async function main() {
  const per = Math.ceil(CFG.bots / SHARDS), mine = Math.max(0, Math.min(per, CFG.bots - SHARD * per));
  console.log(`壓測 ${RUN}｜環境 env/${CFG.env}｜這一組 ${mine} 個 bot（第 ${SHARD + 1}/${SHARDS} 組，共 ${CFG.bots}）｜${CFG.minutes} 分鐘，${CFG.ramp ? `前 ${CFG.ramp} 分鐘內陸續上線` : "全部同時上線"}`);
  const bots = Array.from({ length: mine }, (_, i) => new Bot(SHARD * per + i));
  // controller: the first bot's account creates the run document and reads the stop flag every minute
  const ctl = new Bot(ACCOUNTS.length ? ACCOUNTS.length - 1 : -1); if (!await signIn(ctl)) throw new Error('登入失敗');
  if (SHARD === 0) { const g = await fsGet('run.get', ctl.tok, 'stress/' + RUN); if (g.ok && !g.j) await fsCommit('run.set', ctl.tok, [['stress/' + RUN, { cfg: { env: CFG.env, bots: CFG.bots, minutes: CFG.minutes, ramp: CFG.ramp, shards: SHARDS, saveKB: CFG.saveKB, budgetUSD: CFG.budgetUSD, app: CFG.app }, by: 'stress.cjs', t0: T0, stop: false, at: 0 }, 'at']]); }
  const lives = bots.map((b, i) => sleep((i / Math.max(1, mine)) * CFG.ramp * 60e3 + rnd(0, 2000)).then(() => stopping ? null : b.life()).catch(e => console.error('bot', i, e)));
  const ticker = setInterval(() => { for (const b of bots) b.tick().catch(() => { }); }, 15e3);
  const lines = []; let minute = 0;
  const report = async () => {
    minute++; const online = bots.filter(b => b.online).length, want = Math.min(mine, Math.ceil(mine * Math.min(1, (Date.now() - T0) / (CFG.ramp * 60e3 + 1))));
    const lat = {}; for (const [op, a] of Object.entries(M.lat)) { a.sort((x, y) => x - y); lat[op] = { p50: pct(a, .5), p95: pct(a, .95), p99: pct(a, .99), max: a.at(-1) || 0 }; }
    const doc = { v: 1, shard: SHARD, t: minute, bots: online, want, ops: Object.assign({}, M.ops, { _R: M.R, _W: M.W }), err: M.err, codes: M.codes, lat: Object.assign(lat, { _bots: { b: JSON.stringify(bots.map(b => b.row())) } }), note: stopWhy, at: 0 };   // lat._bots = 每個 bot 的狀態（放在 lat 裡，舊版後台會略過）
    const cost = (M.totR * 0.03 + M.totW * 0.09) / 1e5;
    const line = `${tw().toISOString().slice(11, 19)} 第${minute}分 在線 ${online}/${mine}｜這分鐘 讀 ${M.R} 寫 ${M.W}，錯誤 ${Object.values(M.err).reduce((a, b) => a + b, 0)}｜存檔 p95 ${(lat['save.set'] || {}).p95 || 0}ms｜累計 讀 ${M.totR} 寫 ${M.totW} ≈ US$${cost.toFixed(3)}${Object.keys(M.codes).length ? '｜錯誤碼 ' + JSON.stringify(M.codes) : ''}`;
    console.log(line); lines.push(line);
    Object.assign(M, { ops: {}, err: {}, codes: {}, lat: {}, R: 0, W: 0 });
    await fsCommit('metrics.add', await ctl.T(), [[`stress/${RUN}/m/${SHARD}-${String(minute).padStart(4, '0')}`, doc, 'at']]);
    const g = await fsGet('run.get', await ctl.T(), 'stress/' + RUN); if (g.ok && g.j && fields(g.j).stop) { stopping = true; stopWhy = '後台按了停止'; }
    if (cost > CFG.budgetUSD / SHARDS) { stopping = true; stopWhy = `花費超過預算（這一組 US$${cost.toFixed(2)}）`; }
    if (Date.now() >= END) { stopping = true; stopWhy = stopWhy || '時間到'; }
  };
  while (!stopping) { await sleep(60e3 - ((Date.now() - T0) % 60e3)); await report().catch(e => console.error('report', e)); }
  console.log('停止：' + stopWhy + '，等 bot 存完檔…');
  await Promise.race([Promise.all(lives), sleep(90e3)]); clearInterval(ticker); await report().catch(() => { });
  const sum = `壓測 ${RUN} 第 ${SHARD + 1} 組結束（${stopWhy}）：${mine} 個 bot、${((Date.now() - T0) / 60e3).toFixed(1)} 分鐘、請求 ${M.totOps} 次（錯誤 ${M.totErr}）、讀 ${M.totR} 寫 ${M.totW} ≈ US$${((M.totR * 0.03 + M.totW * 0.09) / 1e5).toFixed(3)}`;
  console.log(sum); lines.push(sum);
  fs.writeFileSync(path.join(LOGDIR, `${RUN}-${SHARD}.txt`), lines.join('\n') + '\n');
  process.exit(0);
}
process.on('SIGINT', () => { if (stopping) process.exit(1); stopping = true; stopWhy = '手動停止（Ctrl+C）'; console.log('停止中…再按一次 Ctrl+C 直接結束'); });
if (CMD === 'run') main().catch(e => { console.error(e); process.exit(1); });
else console.log('用法：node tools/stress/stress.cjs run --bots 10 --minutes 5');
