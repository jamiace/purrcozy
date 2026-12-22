/* 0.95.0 Purr Cozy: one summary document per account, users_stat/{uid}, written with the player's own login.
   Fields: v · reg (account creation time from Firebase Auth, ms) · how (google / email) · old (the account already had
     progress when this document was first made, so its "first time" milestones are unknown and are not recorded)
     test · ver · lang · last (ms) · lday (last game day) · days (game days the room was entered)
     cv / cwho / cat: privacy terms version, who agreed (adult / parent) and when
     — only while "share play records" is on: src med camp cont ref (first source) · grade · lvl ·
       eday / edays (last game day and number of game days with a finished English round) ·
       ms { milestone: time } (room, pl_start, pl_done, pl_later, eng_start, eng_done, buy, place, care, friend, day2)
   One read per sign-in; writes are merged and go out 5 s after a change (usually 2–6 a day).
   Changes that could not be written wait in localStorage and are merged at the next sign-in. */
const UserStat = {
 V: 1, uid: '', doc: null, wait: null, timer: 0, busy: false, loading: null, onStep: null,
 OPT: ['src', 'med', 'camp', 'cont', 'ref', 'grade', 'lvl', 'eday', 'edays', 'ms'],

 share() { return !(typeof Game !== 'undefined' && Game.S && Game.S.settings && Game.S.settings.learnShare === false); },
 // game day in Taiwan time (changes at 06:00)
 day(t = Date.now()) { return new Date(t + 2 * 3600e3 + (window.NOOK_DAY_SHIFT || 0) * 86400e3).toISOString().slice(0, 10); },
 key(uid) { return 'purr-cozy.ustat.' + uid; },
 keep() { try { if (this.wait && Object.keys(this.wait).length) localStorage.setItem(this.key(this.uid), JSON.stringify(this.wait)); else localStorage.removeItem(this.key(this.uid)); } catch (e) { } },
 store() { return typeof Cloud !== 'undefined' && Cloud.mode === 'firebase' && Cloud.fb && Cloud.fb.store && Cloud.user ? Cloud.fb.store : null; },
 ready() { return !!(this.doc && typeof Cloud !== 'undefined' && Cloud.user && Cloud.user.uid === this.uid); },

 // called once the account's save is loaded; resolves true when the document could be read (or was made)
 load() {
  const u = typeof Cloud !== 'undefined' && Cloud.user, st = this.store(); if (!u || !st) return Promise.resolve(false);
  if (this.ready()) return Promise.resolve(true);
  if (this.loading && this.uid === u.uid) return this.loading;
  this.uid = u.uid; this.doc = null; this.wait = null;
  return this.loading = (async () => {
   try {
    const got = await st.get('users_stat/' + u.uid); if (!Cloud.user || Cloud.user.uid !== u.uid) return false;
    this.doc = got || {}; this.fresh = !got;
    let left = null; try { left = JSON.parse(localStorage.getItem(this.key(u.uid)) || 'null'); } catch (e) { }
    if (!got) this.patch(this.first(u));
    if (left && typeof left === 'object') { if (left.ms) left.ms = Object.assign({}, left.ms, this.doc.ms || {}); for (const k of ['v', 'reg', 'how', 'old']) if (got) delete left[k]; if (got && left.days) left.days = Math.max(left.days, got.days || 0); if (got && left.edays) left.edays = Math.max(left.edays, got.edays || 0); this.patch(left); }
    return true;
   } catch (e) { console.warn('[user-stat]', e && (e.code || e.message)); return false; }
   finally { this.loading = null; }
  })();
 },
 first(u) {
  const S = Game.S, A = (S.acq && S.acq.first) || (window.PURR_UTM && PURR_UTM.first) || {}, cut = (v, n = 100) => String(v || '').slice(0, n);
  return { v: this.V, reg: u.created || Date.now(), how: u.provider === 'google.com' ? 'google' : 'email', old: !isFreshSave(S), days: 0, last: 0, lday: '',
   src: cut(A.src), med: cut(A.med), camp: cut(A.camp), cont: cut(A.cont), ref: cut(A.ref), edays: 0, eday: '', ms: {} };
 },
 patch(o) {
  if (!this.doc) return; const share = this.share(), w = this.wait || (this.wait = {});
  for (const k in o) { if (!share && this.OPT.includes(k)) continue; this.doc[k] = o[k]; w[k] = o[k]; }
  this.keep(); clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 5000);
 },
 async flush() {
  const st = this.store(); if (!this.ready() || !st || this.busy || !this.wait || !Object.keys(this.wait).length || navigator.onLine === false) return false;
  const w = this.wait, path = 'users_stat/' + this.uid, all = Object.assign({}, this.doc); this.wait = {}; this.busy = true; clearTimeout(this.timer);
  try { if (this.fresh) { await st.set(path, Object.assign(all, { at: '__now__' })); this.fresh = false; } else await st.update(path, Object.assign({}, w, { at: '__now__' })); this.keep(); return true; }
  catch (e) { this.wait = Object.assign(w, this.wait); this.keep(); console.warn('[user-stat] later', e && (e.code || e.message)); return false; }
  finally { this.busy = false; }
 },

 // the player is in the room: counts the game day once
 seen() {
  if (!this.ready()) return; const S = Game.S, d = this.day(), B = window.PURR_BUILD || {}, D = this.doc, g = S.grade || {};
  const o = { last: Date.now() };
  if (D.lday !== d) {
   Object.assign(o, { lday: d, days: (D.days || 0) + 1, ver: String(B.version || '').slice(0, 16), lang: String((typeof I18n !== 'undefined' && I18n.lang) || '').slice(0, 8), test: !!(S.flags && (S.flags.tester || S.flags.dev)), lvl: S.lvl | 0,
    grade: g.theta != null ? Math.max(1, Math.min(12, Math.round(g.theta))) : g.declared | 0 });
   if (this.day(D.reg) === this.day(Date.now() - 86400e3)) this.step('day2');
  } else if (Date.now() - (D.last || 0) < 15 * 60e3) return;   // "last seen" is refreshed at most every 15 minutes
  this.patch(o);
 },
 // one finished English round: counts the game day once
 english() { if (!this.ready() || !this.share()) return; const d = this.day(); if (this.doc.eday !== d) this.patch({ eday: d, edays: (this.doc.edays || 0) + 1 }); this.step('eng_done'); },
 // first time this account does something
 step(k) {
  if (!this.ready() || !this.share() || this.doc.old) return; const m = this.doc.ms || {}; if (m[k]) return;
  this.patch({ ms: Object.assign({}, m, { [k]: Date.now() }) });
  if (this.onStep) this.onStep(k, Math.max(0, Math.round((Date.now() - this.doc.reg) / 1000)));
 },
};
document.addEventListener('visibilitychange', () => { if (document.hidden) UserStat.flush(); });
window.addEventListener('online', () => setTimeout(() => { UserStat.load().then(() => UserStat.flush()); }, 3000));
