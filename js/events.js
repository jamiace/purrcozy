/* 0.95.0 Purr Cozy: play events for the back office funnels (which entries to English are seen, what players do before it).
   Stored in batches, evt/{batch id}: common fields once, then ev: [{ e: event id, k: name, t, q: order, ...own fields }].
   Written by the learning log's anonymous account, create only. Common fields: v by vid uid sid day · role grade src med camp
   cont · dev os br pwa · ver lang env test · n t0 t1 at exp (deleted after 14 months by a Firestore TTL policy on exp).
   Events:
     page_open {src med camp cont ref inapp}      load_step {p ms | fail code}       gate_view            auth_result {ok how new code}
     consent {step ask|agree|no who sec}   room_ready {ms (own waiting only, js/purr-boot.js spent) all lms re}  re: '' first, back = after 30 min away, day = the game day changed while playing
     onboard_step {step s}   activity_start {act from prev}   activity_end {act dur on idle n done res how}
     trigger {kind obj short}   entry_show / entry_click / entry_close {en pos act nth}
     english_start {rid kind sub en pos prev gap trig total first} (on the first answer)   english_end {rid kind sub en done stop n ok type coins xp dur first}
     session_end {on dur first last eng how}      error {kind code ms act}
   activities: decor shop pet train mini furn music focus visit team avatar album story contest tasks settings room
     ('english' is never reported as an activity: it has its own events.)
   People who leave before signing in or agreeing never send these events: opens/ (js/purr-boot.js) counts them without any identifier.
   The rest (coins, goods, levels, tasks, friends, contest …) is in js/events-more.js.
   Entries are the buttons marked data-en; shop buttons that are off because of missing coins carry data-short (how many).
   Nothing is recorded while "share play records" is off, before the account has agreed (kept on the device until then),
   and no name, e-mail or typed text is ever put into an event. */
const Ev = {
 V: 1, KEY: 'purr-cozy.evt.q', KEY_S: 'purr-cozy.evt.s', KEY_OUT: 'purr-cozy.evt.out', KEY_D: 'purr-cozy.evt.d', KEY_BOOT: 'purr-cozy.evt.boot',
 IDLE: 30 * 60e3, SEND: 30e3, BATCH: 60, MAX: 800, DAYMAX: 3000, REST: 60e3, PREV: 3 * 60e3,
 q: null, S: null, seg: null, prev: null, click: null, trig: null, lastAct: Date.now(), from: '', pulse: null, shown: {}, rounds: new WeakMap(), busy: false, ready: false, loginAt: 0,
 WIN: { shop: 'shop', merchant: 'shop', gacha: 'shop', prize: 'shop', storage: 'decor', themeask: 'decor', need: 'pet', cozygame: 'mini', furnplay: 'furn', device: 'furn', friends: 'visit', visit: 'visit', card: 'visit', gift: 'visit',
  cowork: 'focus', timer: 'focus', todo: 'focus', memo: 'focus', tasks: 'tasks', music: 'music', avatar: 'avatar', album: 'album', story: 'story', lorebook: 'story', contest: 'contest', settings: 'settings', account: 'settings', more: 'settings',
  cloudpick: 'settings', dev: 'settings', learn: 'english', study: 'english', words: 'english', catstypo: 'english', typodesk: 'english', placement: 'english', swap: 'english' },

 get(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } },
 put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
 rid(n = 10) { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(x => (x % 36).toString(36)).join(''); },
 str(v, n = 40) { return String(v == null ? '' : v).slice(0, n); },
 on() { return window.NOOK_ENV !== 'artifact' && UserStat.share(); },
 vid() { let v = this.get('purr-cozy.vid', ''); if (!v) { v = 'v' + Date.now().toString(36) + this.rid(8); this.put('purr-cozy.vid', v); } return v; },
 uid() { return typeof Cloud !== 'undefined' && Cloud.mode === 'firebase' && Cloud.user ? Cloud.user.uid : ''; },

 // ---------- this visit ----------
 session() { return { sid: Date.now().toString(36) + this.rid(6), t0: Date.now(), last: Date.now(), on: 0, seq: 0, b: 0, first: '', end: '', eng: 0, room: false }; },
 open() {
  const old = this.get(this.KEY_S, null);
  // the last visit was cut off (tab killed, phone switched off): close it with what is known
  if (old && old.sid && !old.over && Date.now() - old.last > 60e3) { this.S = old; this.endSession('lost', old.last); }
  this.S = this.session(); this.put(this.KEY_S, this.S);
 },
 endSession(how, t) {
  const s = this.S; if (!s || s.over) return; if (this.seg) this.endSeg(how === 'lost' ? 'leave' : how, t);
  if (s.room) this.ev('session_end', { on: Math.round(s.on / 1000), dur: Math.max(0, Math.round((t - s.t0) / 1000)), first: s.first, last: s.end, eng: s.eng, how }, t);
  s.over = true; this.put(this.KEY_S, s);
 },
 // the player did something: after 30 quiet minutes this is a new visit
 touch() {
  const now = Date.now();
  if (this.S && (this.S.over || now - this.lastAct > this.IDLE)) { const was = this.S.room; this.endSession('idle', this.lastAct); this.lastAct = now; this.S = this.session(); this.shown = {}; this.prev = this.click = this.trig = null; if (was) this.room('back'); }
  this.lastAct = now; if (this.S) this.S.last = now; if (this.seg) this.seg.n++;
 },

 // ---------- queue ----------
 list() { if (!this.q) { const q = this.get(this.KEY, []); this.q = Array.isArray(q) ? q : []; } return this.q; },
 day() { const d = UserStat.day(); let r = this.D || this.get(this.KEY_D, null); if (!r || r.day !== d) r = { day: d, n: 0, show: {}, eng: 0 }; return this.D = r; },
 ev(k, p = {}, t = Date.now()) {
  try {
   if (!this.on() || !this.S) return; const D = this.day(); if (D.n >= this.DAYMAX) return; D.n++; this.dirtyD = true;
   const o = { e: Date.now().toString(36) + this.rid(6), k, t: Math.round(t), q: ++this.S.seq, _s: this.S.sid, _u: this.uid() || this.S.uid || '', _d: UserStat.day(t) };
   for (const f in p) { if (f in o) continue; const v = p[f]; if (v == null || v === '' || v === false) continue; o[f] = v === true ? 1 : typeof v === 'number' ? (isFinite(v) ? Math.round(v) : 0) : typeof v === 'object' ? v : this.str(v, 80); }
   const q = this.list(); q.push(o); if (q.length > this.MAX) q.splice(0, q.length - this.MAX);
   clearTimeout(this.saveT); this.saveT = setTimeout(() => this.save(), 1500);
  } catch (e) { }
 },
 save() { clearTimeout(this.saveT); if (this.q) this.put(this.KEY, this.q.length ? this.q : null); if (this.S) this.put(this.KEY_S, this.S); if (this.dirtyD) { this.dirtyD = false; this.put(this.KEY_D, this.D); } },
 wipe() { this.q = []; this.put(this.KEY, null); this.put(this.KEY_OUT, null); this.put(this.KEY_BOOT, null); },
 // device, browser and account facts, the same for every event of a batch
 common() {
  const S = Game.S || {}, g = S.grade || {}, A = (S.acq && S.acq.first) || (window.PURR_UTM && PURR_UTM.first) || {}, D = UserStat.doc || {};
  return { v: this.V, vid: this.vid(), role: this.str(D.cwho, 12), grade: g.theta != null ? Math.max(1, Math.min(12, Math.round(g.theta))) : g.declared | 0,
   src: this.str(A.src, 100), med: this.str(A.med, 100), camp: this.str(A.camp, 100), cont: this.str(A.cont, 100),
   ...PurrBoot.device(),
   ver: this.str((window.PURR_BUILD || {}).version, 16), lang: this.str(typeof I18n !== 'undefined' && I18n.lang, 8), env: window.PurrEnv ? PurrEnv.env : 'prod', test: !!(S.flags && (S.flags.tester || S.flags.dev)) };
 },
 // The next batch is fixed (id and content) before it is sent and kept until the server has it, so sending twice changes nothing.
 pack() {
  let out = this.get(this.KEY_OUT, null); if (out && out.id && out.doc) return out;
  const q = this.list(); if (!q.length) return null;
  const a = q[0], part = []; for (const e of q) { if (part.length >= this.BATCH || e._s !== a._s || e._u !== a._u || e._d !== a._d) break; part.push(e); }
  const id = a._s + '_' + part[0].q + '_' + this.rid(5);
  out = { id, doc: Object.assign(this.common(), { uid: a._u, sid: a._s, day: a._d, n: part.length, t0: part[0].t, t1: part[part.length - 1].t, ev: part.map(({ _s, _u, _d, ...e }) => e) }) };
  this.put(this.KEY_OUT, out); if (!this.get(this.KEY_OUT, null)) return null;   // storage is full or blocked: keep the events in memory
  q.splice(0, part.length); this.save(); return out;
 },
 async flush(now) {
  if (this.busy || navigator.onLine === false || !this.S) return;
  if (!this.on()) { this.wipe(); return; }
  if (!Consent.ok()) return;
  const q = this.list(), waiting = this.get(this.KEY_OUT, null); if (!q.length && !waiting) return;
  if (!now && !waiting && q.length < 10 && Date.now() - q[0].t < 120e3) return;   // a quiet minute does not need its own write
  this.busy = true;
  try {
   if (!(await LearnLog.ready())) return; const F = LearnLog.F; let out;
   while ((out = this.pack())) {
    const exp = new Date(out.doc.t1); exp.setMonth(exp.getMonth() + 14);
    try { await F.setDoc(F.doc(LearnLog.db, 'evt', out.id), Object.assign({}, out.doc, { by: LearnLog.lid, at: F.serverTimestamp(), exp })); }
    catch (e) { if (!e || e.code !== 'permission-denied') throw e; console.warn('[evt] refused', out.id); }   // create only: refused = the server has it already
    this.put(this.KEY_OUT, null);
   }
  } catch (e) { console.warn('[evt] later', e && (e.code || e.message)); }
  finally { this.busy = false; }
 },

 // ---------- entering the room ----------
 // events from the loading screen (js/purr-boot.js) belong to this visit
 // (earlier openings that never got this far are visits of their own: people who left while it was loading)
 boot() {
  const b = this.get(this.KEY_BOOT, []), mine = this.S; this.put(this.KEY_BOOT, null); if (!Array.isArray(b)) return;
  const at = b.map((e, i) => e && e.k === 'page_open' ? i : -1).filter(i => i >= 0), last = at.length ? at[at.length - 1] : 0;
  b.forEach((e, i) => { if (!e || !e.k) return; if (i === last) this.S = mine; else if (i < last && (i === 0 || e.k === 'page_open')) this.S = this.session(); this.ev(this.str(e.k, 20), e.p || {}, e.t || Date.now()); });
  this.S = mine;
 },
 tryRoom() {
  if (!this.S || this.S.room || typeof Gate === 'undefined' || !Gate.ready || Gate.need() || !this.uid() || !Consent.ok()) return;
  const s = this.S.sid, u = this.uid(); for (const e of this.list()) if (!e._u && e._s === s) e._u = u;   // what this visit did before signing in is this account's
  this.room('');
 },
 room(re) {
  if (!this.uid()) return; this.S.room = true; this.S.uid = this.uid(); this.S.day = UserStat.day();
  this.ev('room_ready', re ? { re } : { ms: PurrBoot.spent(), all: performance.now(), lms: this.loginAt ? Date.now() - this.loginAt : 0 });
  UserStat.seen(); UserStat.step('room'); if (!re) { clearInterval(PurrBoot.clock); PurrBoot.open('room'); }
 },

 // ---------- activities ----------
 visible(id) { const w = UI.wins && UI.wins[id]; return !!(w && w.el && !w.el.hidden); },
 kind() {
  if (typeof Visit !== 'undefined' && Visit.active) return 'visit';
  if (typeof Room !== 'undefined' && Room.edit) return 'decor';
  const id = ActLog.fg;
  if (id !== 'room' && this.visible(id)) {
   if (id === 'pet' || id === 'need') return id === 'pet' && UI.petTab === 'train' ? 'train' : 'pet';
   if (id === 'tasks' && UI.tasksTab === 'team') return 'team';
   if (id === 'furnplay' && typeof FurnPlay !== 'undefined' && FurnPlay.session && FurnPlay.session.profile === 'instrument') return 'mini';
   return this.WIN[id] || 'room';
  }
  if (typeof PetPlay !== 'undefined' && PetPlay.held) return 'pet';
  if (this.pulse && Date.now() - this.pulse.t < 8000) return this.pulse.k;
  return typeof Game !== 'undefined' && Game.focusing && Game.focusing() ? 'focus' : 'room';
 },
 startSeg(k) { this.seg = { k, t0: Date.now(), on: 0, idle: 0, n: 0, res: {}, from: this.from, sent: false }; },
 announce() { const g = this.seg; if (!g || g.sent || g.k === 'english') return; g.sent = true; if (!this.S.first) this.S.first = g.k; this.S.end = g.k; this.ev('activity_start', { act: g.k, from: g.from, prev: this.prev && this.prev.k }, g.t0); },
 endSeg(how, t = Date.now()) {
  const g = this.seg; this.seg = null; if (!g || g.k === 'english') return; const dur = t - g.t0;
  if (!g.sent && dur >= (g.k === 'room' ? 10e3 : 3e3)) this.seg = g, this.announce(), this.seg = null;
  if (!g.sent) return; const done = Object.keys(g.res).length > 0;
  this.ev('activity_end', { act: g.k, dur: dur / 1000, on: g.on / 1000, idle: g.idle / 1000, n: g.n, done, res: done ? g.res : null, how }, t);
  if (g.k !== 'room') this.prev = { k: g.k, t };
 },
 // something came out of the current activity (fed, bought, placed, a game played …)
 result(kind, key, only) {
  if (!this.S) return; key = this.str(key, 24).replace(/[^\w-]/g, '_') || 'x';
  if (this.kind() === 'room' || (this.pulse && this.pulse.k === kind)) { this.pulse = { k: kind, t: Date.now() }; this.tick(); }
  const g = this.seg; if (g && (g.k === kind || !only) && (key in g.res || Object.keys(g.res).length < 12)) g.res[key] = (g.res[key] || 0) + 1;
 },
 tick() {
  const now = Date.now(), dt = Math.min(5000, Math.max(0, now - (this.lastTick || now))); this.lastTick = now;
  if (!this.S || this.S.over || !this.S.room || document.hidden) return;
  if (now - this.lastAct > this.IDLE) return this.endSession('idle', this.lastAct);
  const k = this.kind();
  if (!this.seg) this.startSeg(k); else if (this.seg.k !== k) { this.endSeg('switch'); this.startSeg(k); }
  const g = this.seg, live = now - this.lastAct < this.REST; if (live) { g.on += dt; this.S.on += dt; } else g.idle += dt;
  if (!g.sent && now - g.t0 >= (k === 'room' ? 10e3 : 3e3)) this.announce();
  if (live && this.S.day !== UserStat.day()) this.room('day');   // playing across 06:00 counts for the new day too
 },
 // what the player was doing just before: the running activity, else the last one that ended in the last 3 minutes
 before() { const g = this.seg, now = Date.now(); if (g && g.k !== 'room' && g.k !== 'english') return { k: g.k, gap: 0 }; const p = this.prev; return p && now - p.t < this.PREV ? { k: p.k, gap: Math.round((now - p.t) / 1000) } : { k: '', gap: 0 }; },
 trigger(kind, obj, short) { const k = kind + ':' + obj, now = Date.now(); if (this.trig && this.trig.id === k && now - this.trig.t < 60e3) return; this.trig = { id: k, k: kind, t: now }; this.ev('trigger', { kind, obj, short }); },

 // ---------- entries to English ----------
 pos(el) { const w = el.closest('.win[data-id]'); return w ? w.dataset.id : el.closest('.toast') ? 'toast' : el.closest('.dock-inner') ? 'dock' : el.closest('.mnav') ? 'tab' : el.closest('.mtoday') ? 'today' : 'room'; },
 scan() {
  if (document.hidden || !this.S || !this.S.room || this.S.over) return; const now = Date.now(), seen = new Set();
  for (const el of document.querySelectorAll('[data-en]')) {
   if (el.disabled) continue; const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
   const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
   const top = document.elementFromPoint(x, y); if (!top || !(el === top || el.contains(top))) continue;
   const en = el.dataset.en, pos = this.pos(el), key = en + '|' + pos; if (seen.has(key)) continue; seen.add(key);
   const s = this.shown[key] || (this.shown[key] = { en, pos, t: 0, last: 0, sent: 0, shows: 0 });
   if (now - s.last > 1600) s.t = now, s.live = false; s.last = now;
   if (!s.live && now - s.t >= 950) this.show(s, now);
  }
 },
 show(s, now) {
  s.live = true; s.clicked = false; s.rec = false;
  // always on screen (dock, tab bar): once per visit; the phone's today list: once per 10 minutes; others: once a minute
  const gap = s.pos === 'dock' || s.pos === 'tab' ? Infinity : s.pos === 'today' ? 600e3 : 60e3; if (s.sent && now - s.sent < gap) return;
  s.sent = now; s.rec = true; const D = this.day(), key = s.en + '|' + s.pos; D.show[key] = (D.show[key] || 0) + 1; this.dirtyD = true;
  this.ev('entry_show', { en: s.en, pos: s.pos, act: this.before().k, nth: D.show[key] });
 },
 clickEntry(el) {
  const en = el.dataset.en, pos = this.pos(el), key = en + '|' + pos, now = Date.now(), s = this.shown[key] || (this.shown[key] = { en, pos, t: now, last: now, sent: 0 });
  if (!s.sent) this.show(s, now); s.clicked = true;
  for (const o of Object.values(this.shown)) if (o.pos === pos) o.clicked = true;   // another entry of the same window was taken: not a "closed without using"
  this.click = { en, pos, t: now }; this.ev('entry_click', { en, pos, act: this.before().k, nth: this.day().show[key] || 1 });
 },
 closed(id) { for (const s of Object.values(this.shown)) if (s.pos === id && s.live) { s.live = false; if (!s.clicked && s.rec) this.ev('entry_close', { en: s.en, pos: s.pos, act: this.before().k, nth: this.day().show[s.en + '|' + s.pos] }); } },

 // ---------- English rounds ----------
 opened(rec, before, kind) {
  if (!rec || this.rounds.has(rec)) return; const now = Date.now(), c = this.click && now - this.click.t < this.PREV ? this.click : null, tr = this.trig && now - this.trig.t < this.PREV ? this.trig.k : '';
  this.rounds.set(rec, { en: c ? c.en : 'other', pos: c ? c.pos : '', prev: before.k, gap: before.gap, trig: tr, kind });
 },
 answered(rec, total) {
  const m = rec && this.rounds.get(rec); if (!m || m.on) return; m.on = true; const D = this.day(); m.first = !D.eng; D.eng++; this.dirtyD = true; if (this.S) this.S.eng++;
  this.ev('english_start', { rid: rec.id, kind: rec.kind, sub: rec.sub, en: m.en, pos: m.pos, prev: m.prev, gap: m.gap, trig: m.trig, total, first: m.first }); UserStat.step('eng_start');
 },
 roundEnd(rec, how) {
  const m = rec && this.rounds.get(rec); if (!m || !m.on || m.over) return; m.over = true; const a = rec.ans.length ? rec.ans : rec.typo, x = a[a.length - 1] || {};
  this.ev('english_end', { rid: rec.id, kind: rec.kind, sub: rec.sub, en: m.en, done: !!rec.done, stop: rec.done ? '' : this.str(how), n: a.length, ok: a.filter(r => r.ok && !r.rv).length, type: x.q || (rec.typo.length ? 'typo' : ''), coins: rec.coins, xp: rec.xp, dur: (Date.now() - rec.t0) / 1000, first: m.first });
  if (rec.done) UserStat.english();
 },
};

(function () {
 if (typeof UI === 'undefined' || typeof Game === 'undefined' || typeof LearnLog === 'undefined' || typeof ActLog === 'undefined') return;
 const E = Ev, wrap = (o, name, fn) => { if (!o || typeof o[name] !== 'function') return; const f = o[name]; o[name] = function () { return fn.call(this, f, arguments); }; };
 E.open(); E.boot();
 UserStat.onStep = (step, s) => E.ev('onboard_step', { step, s });

 // ---------- touches, where an activity was opened from, clicks on entries and on "not enough coins" ----------
 for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, () => E.touch(), { passive: true, capture: true });
 addEventListener('click', e => {
  const t = e.target; if (!t || !t.closest || !e.isTrusted && !window.NOOK_TEST) return;
  E.from = E.pos(t); const en = t.closest('[data-en]'); if (en && !en.disabled) return E.clickEntry(en);
  const box = t.closest('.card, .row, .win-b'); if (!box) return;
  for (const b of box.querySelectorAll('button[data-short]')) { const r = b.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { E.trigger('coins', E.pos(b), +b.dataset.short || 0); break; } }
 }, true);
 const css = document.createElement('style'); css.textContent = 'button[data-short]:disabled{pointer-events:none}'; document.head.append(css);   // a tap on a greyed-out buy button reaches the card, so it can be noticed

 // ---------- sign-in, room ----------
 wrap(Cloud, 'auth', async function (f, a) {
  const kind = a[0], had = E.uid(), r = await f.apply(this, a); if (kind === 'reset') return r; const how = kind === 'google' ? 'google' : 'email';
  if (E.uid() && E.uid() !== had) { E.ev('auth_result', { ok: true, how, new: !!this.lastNew }); PurrBoot.open('login', { nw: !!this.lastNew }); E.tryRoom(); }
  else if (!E.uid() && this.lastAuthErr) { E.ev('auth_result', { how, code: this.lastAuthErr }); PurrBoot.open('authfail', { code: this.lastAuthErr }); }
  return r;
 });
 wrap(Cloud, 'onUser', function (f, a) { if (a[0] && !E.uid()) E.loginAt = Date.now(); return f.apply(this, a); });
 wrap(Cloud, 'signOut', async function (f, a) { const s = E.S, had = E.uid(); if (had) { E.endSession('signout', Date.now()); E.flush(true); } const r = await f.apply(this, a); if (had && s === E.S) { if (E.uid()) s.over = false; else { E.S = E.session(); E.shown = {}; } } return r; });
 Consent.onDone = () => { E.tryRoom(); E.flush(); };
 wrap(UI, 'openWin', function (f, a) { const was = E.visible(a[0]), r = f.apply(this, a); if (!was && a[0] === 'logingate' && E.visible('logingate')) { E.ev('gate_view'); PurrBoot.open('gate'); } if (!was && a[0] === 'consent' && E.visible('consent')) { E.askAt = Date.now(); E.ev('consent', { step: 'ask' }); PurrBoot.open('ask'); } return r; });
 for (const [n, step] of [['agree', 'agree'], ['decline', 'no']]) wrap(Consent, n, function (f, a) { if (this.pending) { E.ev('consent', { step, who: step === 'agree' ? a[0] : '', sec: E.askAt ? (Date.now() - E.askAt) / 1000 : '' }); PurrBoot.open(step); } return f.apply(this, a); });
 wrap(UI, 'closeWin', function (f, a) { const was = E.visible(a[0]), r = f.apply(this, a); if (was) E.closed(a[0]); return r; });

 // ---------- English ----------
 wrap(Learn, 'start', function (f, a) { const b = E.before(), c0 = LearnLog.cur, r = f.apply(this, a), c = LearnLog.cur; if (c && c !== c0) { E.opened(c.rec, b); if (c.rec.kind === 'grade') UserStat.step('pl_start'); } return r; });
 wrap(Learn, 'answer', function (f, a) { const c = LearnLog.cur, r = f.apply(this, a); if (c && c.rec.ans.length) E.answered(c.rec, c.s.qs && c.s.qs.length); return r; });
 if (typeof CatsTypo !== 'undefined') {
  for (const n of ['start', 'openDaily']) wrap(CatsTypo, n, function (f, a) { const b = E.before(), t0 = LearnLog.typo, r = f.apply(this, a), t = LearnLog.typo; if (t && t !== t0) E.opened(t.rec, b); return r; });
  for (const n of ['submit', 'reveal']) wrap(CatsTypo, n, function (f, a) { const t = LearnLog.typo, r = f.apply(this, a); if (t && (t.rec.typo.length || (t.item && t.item.att))) E.answered(t.rec, t.s && t.s.words && t.s.words.length); return r; });
 }
 wrap(LearnLog, 'close', function (f, a) { const rec = a[0], open = rec && !rec.t1; if (open) { E.roundEnd(rec, a[1]); if (rec.done && rec.kind === 'grade') UserStat.step('pl_done'); } return f.apply(this, a); });
 if (typeof Placement !== 'undefined') wrap(Placement, 'later', function (f, a) { UserStat.step('pl_later'); return f.apply(this, a); });

 // ---------- what came out of the other activities ----------
 const LOG = { pet: 'pet', mini: 'mini', fp: 'furn', furn: 'furn', soc: 'visit' };
 wrap(ActLog, 'add', function (f, a) { if (LOG[a[0]] && a[1] !== 'meowtypo') { E.result(LOG[a[0]], a[1]); if (a[0] === 'pet') UserStat.step('care'); } return f.apply(this, a); });
 const spend = (o, name, key) => wrap(o, name, function (f, a) { const c = Game.S.coins, r = f.apply(this, a); if (Game.S.coins < c) { E.result('shop', key(a), true); if (name === 'buy') UserStat.step('buy'); } return r; });
 spend(Game, 'buy', a => 'buy_' + a[0]); spend(Game, 'buyTheme', () => 'buy_theme'); if (typeof Life !== 'undefined') spend(Life, 'buySupply', () => 'buy_supply');
 if (typeof Merchant !== 'undefined') spend(Merchant, 'buy', () => 'buy_merchant'); if (typeof Rewards !== 'undefined') spend(Rewards, 'gacha', () => 'gacha');
 wrap(Game, 'place', function (f, a) { const n = Game.S.items.length, r = f.apply(this, a); if (Game.S.items.length > n) { E.result('decor', 'place'); UserStat.step('place'); } return r; });
 wrap(Game, 'complete', function (f, a) { const m = Game.T().mode; if (m === 'focus' && !a[0]) E.result('focus', 'done'); return f.apply(this, a); });
 if (typeof Life !== 'undefined') wrap(Life, 'claimTask', function (f, a) { const t = this.L.daily && this.L.daily.tasks[a[0]], was = t && t.claimed, r = f.apply(this, a); if (t && !was && t.claimed) E.result('tasks', 'claim', true); return r; });

 // ---------- things that may lead to English ----------
 if (typeof Life !== 'undefined') wrap(Life, 'addNeed', function (f, a) { const r = f.apply(this, a); if (r && !a[1]) E.trigger('need', a[0]); return r; });
 if (typeof Feel !== 'undefined') wrap(Feel, 'launch', function (f, a) { const r = f.apply(this, a); E.trigger('friend', a[0] && a[0].need && a[0].need.type); return r; });
 if (typeof LevelGate !== 'undefined') for (const [n, k] of [['notifyOwner', 'owner'], ['notifyPet', 'pet']]) wrap(LevelGate, n, function (f, a) {
  const id = k === 'pet' ? a[0].id : null, g = () => this.pending(k, id) ? this.gate(k, id, this.level(k, this.subject(k, id)) + 1) : null, x = g(), was = x && x.notified, r = f.apply(this, a), y = g();
  if (y && y.notified && !was) E.trigger('levelup', k); return r; });
 if (typeof Trouble !== 'undefined') wrap(Trouble, 'note', function (f, a) { const r = f.apply(this, a); if (r && a[0] !== 'enter') E.ev('error', { kind: a[0], code: a[1] && a[1].code, ms: a[1] && a[1].ms, act: E.seg ? E.seg.k : '' }); return r; });

 // ---------- clock ----------
 setInterval(() => { E.tick(); E.scan(); }, 1000);
 setInterval(() => { E.save(); E.flush(); if (!document.hidden && E.S && E.S.room && !E.S.over && Date.now() - E.lastAct < E.REST) UserStat.seen(); if (typeof Social !== 'undefined' && Social.friends && Social.okFriends().length) UserStat.step('friend'); }, E.SEND);
 document.addEventListener('visibilitychange', () => {
  if (document.hidden) { E.hidAt = Date.now(); E.save(); E.flush(true); return; }
  // back after more than a minute: the activity ended when the game was left
  E.lastTick = Date.now(); if (E.seg && E.hidAt && Date.now() - E.hidAt > 60e3) E.endSeg('hide', E.hidAt); E.hidAt = 0;
 });
 addEventListener('pagehide', () => { E.endSession('leave', E.hidAt || Date.now()); E.save(); E.flush(true); });
 addEventListener('pageshow', e => { if (e.persisted && E.S && E.S.over) { const was = E.S.room; E.S = E.session(); E.lastAct = Date.now(); if (was) E.room('back'); } });
 addEventListener('online', () => setTimeout(() => E.flush(true), 3000));
})();
