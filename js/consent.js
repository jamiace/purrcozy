/* 0.95.0 Purr Cozy: privacy notice and consent.
   After signing in, every account answers once per version of the terms: 18 or older, or a parent / guardian has read them.
   Until then no other window opens; declining signs out. The answer is one append-only document,
     consent/{uid}/log/{id} = { v, ver, act (agree / share_on / share_off), who (adult / parent / ''), app, lang, t, at },
   plus users_stat (cv, cwho, cat). If the write fails the answer is kept on this device and sent later, so a bad connection
   never locks anyone out. The full text is privacy.html (linked from the login window, this window and Settings).
   Test accounts are not asked. Change VER when privacy.html changes in a way that needs a new answer. */
const Consent = {
 V: 1, VER: '2026-12', KEY: 'purr-cozy.consent.', KEY_Q: 'purr-cozy.consent.q', pending: false, checked: '', onDone: null,
 local(uid, rec) { try { if (rec) localStorage.setItem(this.KEY + uid, JSON.stringify(rec)); return JSON.parse(localStorage.getItem(this.KEY + uid) || 'null'); } catch (e) { return null; } },
 uid() { return typeof Cloud !== 'undefined' && Cloud.mode === 'firebase' && Cloud.user ? Cloud.user.uid : ''; },
 tester() { const S = Game.S; return !!(S && S.flags && S.flags.tester); },
 // true once this account's answer is known to be there
 ok() { const u = this.uid(); return !!u && this.checked === u && !this.pending; },
 async check() {
  const u = this.uid(); if (!u || this.checked === u || this.checking === u) return;
  if (!Gate.ready || Gate.need() || !['synced', 'saving', 'offline'].includes(Cloud.status)) return;
  this.checking = u;
  try {
   const L = this.local(u), read = await UserStat.load(); if (this.uid() !== u) return;
   if (this.tester() || (L && L.ver === this.VER) || (UserStat.doc && UserStat.doc.cv === this.VER)) {
    if (!L && UserStat.doc && UserStat.doc.cv) this.local(u, { ver: UserStat.doc.cv, who: UserStat.doc.cwho || '', t: UserStat.doc.cat || 0 });
    else if (read && L && L.ver === this.VER && UserStat.doc.cv !== L.ver) UserStat.patch({ cv: L.ver, cwho: L.who, cat: L.t });
    this.checked = u; this.send(); this.done();
   } else {
    this.checked = u; this.pending = true;
    for (const w of Object.values(UI.wins)) if (!w.el.hidden && !['consent', 'cloudpick'].includes(w.id)) { Gate.later.add(w.id); UI.closeWin(w.id); }
    UI.openWin('consent');
   }
  } finally { this.checking = ''; }
 },
 done() { if (this.onDone) try { this.onDone(); } catch (e) { } },
 agree(who) {
  const u = this.uid(); if (!u || !this.pending) return; const t = Date.now();
  this.local(u, { ver: this.VER, who, t }); this.pending = false; this.log('agree', who);
  UserStat.patch({ cv: this.VER, cwho: who, cat: t });
  UI.closeWin('consent'); this.done(); Gate.reopen();
 },
 async decline() { this.pending = false; this.checked = ''; UI.closeWin('consent'); Gate.later.clear(); await Cloud.signOut(); },
 // ---------- append-only log ----------
 queue(q) { try { if (q) localStorage.setItem(this.KEY_Q, JSON.stringify(q.slice(-50))); return JSON.parse(localStorage.getItem(this.KEY_Q) || '[]') || []; } catch (e) { return []; } },
 log(act, who = '') {
  const u = this.uid(); if (!u) return; const q = this.queue(), id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  q.push({ id, u, d: { v: this.V, ver: this.VER, act, who, app: String((window.PURR_BUILD || {}).version || '').slice(0, 16), lang: String(I18n.lang || '').slice(0, 8), t: Date.now() } });
  this.queue(q); this.send();
 },
 async send() {
  const st = UserStat.store(), u = this.uid(); if (!st || !u || this.sending || navigator.onLine === false) return; this.sending = true;
  try {
   for (const r of this.queue().filter(r => r.u === u)) {
    try { await st.set('consent/' + u + '/log/' + r.id, Object.assign({}, r.d, { at: '__now__' })); }
    catch (e) { if (!e || e.code !== 'permission-denied' || !r.n) { const q = this.queue(), x = q.find(y => y.id === r.id); if (x) x.n = (x.n || 0) + 1; this.queue(q); throw e; } }   // refused twice: it is already there
    this.queue(this.queue().filter(x => x.id !== r.id));
   }
  } catch (e) { console.warn('[consent] later', e && (e.code || e.message)); }
  finally { this.sending = false; }
 },
 link() { const a = h('a', { class: 'cs-link', href: 'privacy.html?lang=' + encodeURIComponent(I18n.lang || 'zh-TW'), target: '_blank', rel: 'noopener', text: I18n.t('consent.link') }); return a; },
};

(function () {
 UI.WIN.consent = { t: I18n.t('consent.title'), i: 'i_note', w: 440, at: ['c', 0], modal: true, noclose: true };
 UI.w_consent = () => [
  h('ul', { class: 'cs-list' }, ...['p1', 'p2', 'p3', 'p4'].map(k => h('li', { text: I18n.t('consent.' + k) }))),
  h('p', {}, Consent.link()),
  h('div', { class: 'cs-btns' },
   h('button', { class: 'chip big primary', onclick: () => Consent.agree('adult') }, I18n.t('consent.adult')),
   h('button', { class: 'chip big primary', onclick: () => Consent.agree('parent') }, I18n.t('consent.parent')),
   h('button', { class: 'chip', onclick: () => Consent.decline() }, I18n.t('consent.no')))];
 // other windows wait for the answer, as they do for the login
 const open = UI.openWin.bind(UI);
 UI.openWin = function (id) { if (Consent.pending && !['consent', 'logingate', 'cloudpick'].includes(id)) { Gate.later.add(id); return; } return open(...arguments); };
 const start = Gate.start.bind(Gate); Gate.start = function () { const r = start(); Consent.check(); return r; };
 const set = Cloud.set.bind(Cloud); Cloud.set = function () {
  const r = set(...arguments); if (Consent.checked && Consent.checked !== Consent.uid()) { Consent.checked = ''; if (Consent.pending) { Consent.pending = false; UI.closeWin('consent'); } }
  Consent.check(); return r;
 };
 window.addEventListener('online', () => setTimeout(() => Consent.send(), 3000));
 // Settings: the sharing card gets the notice link, and each change of the switch is logged
 const settings = UI.w_settings.bind(UI);
 UI.w_settings = function () {
  const out = settings(...arguments), card = Array.isArray(out) && out.find(e => e && e.classList && e.classList.contains('learnlog-card'));
  if (card) {
   const was = UserStat.share(), row = card.querySelector('.row');
   card.insertBefore(h('p', { class: 'hint' }, Consent.link()), row);
   row.addEventListener('click', () => { const now = UserStat.share(); if (now !== was) Consent.log(now ? 'share_on' : 'share_off'); });
  }
  return out;
 };
 const st = document.createElement('style');
 st.textContent = '.cs-list{margin:0;padding-left:1.3em;display:flex;flex-direction:column;gap:8px;line-height:1.6}.cs-link{color:inherit;font-weight:700;text-decoration:underline}.cs-btns{display:flex;flex-direction:column;gap:8px}.cs-btns .chip{justify-content:center;text-align:center;white-space:normal;height:auto;min-height:44px}';
 document.head.append(st);
})();
