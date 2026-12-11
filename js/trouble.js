/* 0.93.12 Purr Cozy: automatic trouble events for the back office alerts.
   One document per event: trouble/{id}, written with the anonymous learning-log account (LearnLog.ready()), create only.
   Fields (agreed with the alert server and firestore.rules):
     v:1, by, acct, test, kind, code<=60, msg<=300, ms, n, active, ver<=16, dev (Report.device(), 11 keys), t, at
   kind: load (still loading after 60 s / failed / started the previous build) · enter (reached the room, ms = load time)
         save (3 failed saves in a row) · perm (write refused) · conflict (>3 merges in 10 min) · toobig (save too large)
         auth (sign-in failed) · jserr (script error, then the player tapped within 30 s) · net (offline >= 2 min while playing)
   Limits: one event per kind per 10 minutes (enter excepted), 20 a day per browser; offline events wait in localStorage.
   Events found before this script loads are queued by PurrBoot.trouble() under the same key.
   Switched off together with "share anonymous learning data" (Settings). */
const Trouble = {
 V: 1, KEY: 'purr-cozy.trouble.q', KEY_DAY: 'purr-cozy.trouble.day', GAP: 600e3, DAY_MAX: 20, QMAX: 30,
 lastTouch: Date.now(), busy: false, saveFails: 0, merges: [], authFails: 0,
 load() { try { const q = JSON.parse(localStorage.getItem(this.KEY) || '[]'); return Array.isArray(q) ? q : []; } catch (e) { return []; } },
 keep(q) { try { localStorage.setItem(this.KEY, JSON.stringify(q.slice(-this.QMAX))); } catch (e) { } },
 day() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); },
 dayCount(add) { let r; try { r = JSON.parse(localStorage.getItem(this.KEY_DAY) || 'null'); } catch (e) { } if (!r || r.d !== this.day()) r = { d: this.day(), n: 0, last: {} }; if (add) { r.n++; r.last[add] = Date.now(); try { localStorage.setItem(this.KEY_DAY, JSON.stringify(r)); } catch (e) { } } return r; },
 active() { return !document.hidden && Date.now() - this.lastTouch < 30e3; },
 note(kind, o = {}) {
  try {
   const r = this.dayCount(), q = this.load(); if (r.n + q.length >= this.DAY_MAX) return false;
   if (kind !== 'enter' && (Date.now() - (r.last[kind] || 0) < this.GAP || q.some(x => x.kind === kind && Date.now() - x.t < this.GAP))) return false;
   const B = window.PURR_BUILD || window.PURR_EARLY_BUILD || {};
   q.push({ kind, code: String(o.code || '').slice(0, 60), msg: String(o.msg || '').replace(/\s+/g, ' ').slice(0, 300), ms: Math.max(0, Math.round(o.ms || 0)), n: Math.max(1, o.n | 0),
    active: o.active != null ? !!o.active : this.active(), t: Date.now(), ver: String(B.version || '').slice(0, 16) });
   this.keep(q); setTimeout(() => this.flush(), 2000); return true;
  } catch (e) { return false; }
 },
 on() { return typeof LearnLog !== 'undefined' && LearnLog.enabled() && window.NOOK_ENV !== 'artifact'; },
 async flush() {
  if (this.busy || navigator.onLine === false) return; let q = this.load(); if (!q.length) return;
  if (typeof Game === 'undefined' || !Game.S) return;
  if (!this.on()) { this.keep([]); return; }
  this.busy = true;
  try {
   if (!(await LearnLog.ready())) return;
   const F = LearnLog.F, db = LearnLog.db, dev = typeof Report !== 'undefined' ? Report.device() : {}, test = !!(Game.S.flags && Game.S.flags.tester), acct = LearnLog.acct().slice(0, 128);
   while ((q = this.load()).length) {
    const r = q[0];
    try { await F.setDoc(F.doc(db, 'trouble', LearnLog.id()), { v: this.V, by: LearnLog.lid, acct, test, kind: r.kind, code: r.code, msg: r.msg, ms: r.ms | 0, n: r.n | 0, active: !!r.active, ver: r.ver, dev, t: r.t, at: F.serverTimestamp() }); }
    catch (e) { if (!e || e.code !== 'permission-denied') throw e; console.warn('[trouble] refused', r.kind); }   // rules not deployed yet: drop it
    this.dayCount(r.kind); this.keep(this.load().filter(x => x.t !== r.t || x.kind !== r.kind));
   }
  } catch (e) { console.warn('[trouble] send later', e && (e.code || e.message)); }
  finally { this.busy = false; }
 },
};

(function () {
 const T = Trouble;
 for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, () => { T.lastTouch = Date.now(); if (T.jsErr && Date.now() - T.jsErr.t < 30e3) { T.note('jserr', { code: T.jsErr.code, msg: T.jsErr.msg, active: true }); T.jsErr = null; } }, { capture: true, passive: true });
 // script errors count only when the player keeps trying to play (taps within 30 s): those are the ones that block someone
 const err = (code, msg) => { if (document.body.classList.contains('purr-loading')) return; T.jsErr = { t: Date.now(), code: String(code || 'error').slice(0, 60), msg: String(msg || '') }; };
 addEventListener('error', e => { if (e.target && e.target !== window) return; err(e.error && e.error.name || 'error', (e.message || '') + ' @' + String(e.filename || '').split('/').pop() + ':' + (e.lineno || 0)); });
 addEventListener('unhandledrejection', e => { const r = e.reason; if (r && /^(conflict|too-big)$/.test(r.code || '')) return; err(r && (r.code || r.name) || 'rejection', r && (r.message || r.code) || String(r)); });
 // offline while playing: sent when the connection is back
 let offAt = 0, offActive = false;
 addEventListener('offline', () => { offAt = Date.now(); offActive = T.active(); });
 addEventListener('online', () => { const ms = offAt ? Date.now() - offAt : 0; if (offAt && offActive && ms >= 120e3) T.note('net', { code: 'offline', ms, active: true }); offAt = 0; setTimeout(() => T.flush(), 3000); });
 // cloud save
 if (typeof Cloud !== 'undefined') {
  const write = Cloud.writeRemote.bind(Cloud);
  Cloud.writeRemote = async function (S) {
   try { const r = await write(S); T.saveFails = 0; T.permFails = 0; clearTimeout(T.permTimer); T.permTimer = 0; return r; }
   catch (e) {
    const code = e && e.code || 'unknown';
    if (code === 'too-big') T.note('toobig', { code, msg: 'save > 880000 chars' });
    // a single refusal that the next save fixes is not worth an alert: report only when no save has gone through 2 minutes later
    else if (code === 'permission-denied') { T.permFails = (T.permFails || 0) + 1; if (!T.permTimer) T.permTimer = setTimeout(() => { T.permTimer = 0; if (T.permFails) T.note('perm', { code, msg: 'players save write refused, not recovered after 2 min', n: T.permFails }); }, 120e3); }
    else if (code !== 'conflict' && navigator.onLine !== false && ++T.saveFails >= 3) T.note('save', { code: String(code).slice(0, 60), msg: e && e.message || '', n: T.saveFails });
    throw e;
   }
  };
  const conflict = Cloud.onConflict.bind(Cloud);
  Cloud.onConflict = function (e, depth = 0) { if (!depth) { const now = Date.now(); T.merges = T.merges.filter(t => now - t < 600e3); T.merges.push(now); if (T.merges.length > 3) T.note('conflict', { code: 'merge', n: T.merges.length }); } return conflict(e, depth); };
  const auth = Cloud.auth.bind(Cloud);
  Cloud.auth = async function (kind) {
   const before = this.authBusy; await auth(kind);
   const msg = this.form && this.form.msg, plain = [I18n.s('u_a3c575d5c84b'), I18n.s('u_acd3482a8732'), I18n.s('u_718be77f4134')];
   if (!before && kind !== 'reset' && !this.user && msg && !plain.includes(msg)) T.note('auth', { code: kind, msg, n: ++T.authFails });
   else if (this.user) T.authFails = 0;
  };
 }
 // send what earlier launches (or the loading screen) left behind
 setTimeout(() => T.flush(), 8000);
 addEventListener('visibilitychange', () => { if (document.hidden) T.flush(); });
})();
