/* ============================================================
   Purr Cozy: Google Analytics 4 / Google Tag Manager events (0.93.16)
   index.html loads GTM (or gtag.js) and keeps the UTM touches (window.PURR_UTM). This file sends the game's events.
   - GA4: gtag('event', ...) with every parameter, gtag('set', 'user_properties', ...) and user_id.
   - GTM: every event is also a dataLayer push { event, ...params }. Parameters not used by an event are reset to
     undefined so they do not leak into the next one (GTM keeps dataLayer values). User properties (up_*) and user_id stay.
   - Turned off together with the game's "share learning records" setting (settings.learnShare === false).
   - user_id is the Firebase account uid (never the e-mail or name).
   - The first campaign that brought this player is also saved in the cloud save (Game.S.acq).
   ============================================================ */
const PurrGA = {
  // every event parameter that any event below uses (GTM: one dataLayer variable each)
  KEYS: ['method', 'quiz_kind', 'question_type', 'correct', 'score', 'total', 'score_pct', 'value', 'virtual_currency_name', 'item_id',
    'item_name', 'item_category', 'source', 'level', 'window_id', 'game_name', 'pet_action', 'achievement_id', 'task_id', 'success',
    'rank', 'merchant_id', 'grade', 'chapter', 'team_type', 'error_kind', 'error_code', 'error_message', 'duration_sec', 'words', 'coins',
    'xp', 'first_time', 'mode', 'load_ms', 'browser_name', 'player_level'],
  up: {}, uid: '', lastWin: '', sent: 0, offSent: false,
  cfg() { return window.PURR_GA_CFG || {}; },
  on() {
    if (window.NOOK_ENV === 'artifact') return false;
    const S = typeof Game !== 'undefined' && Game.S;
    return !(S && S.settings && S.settings.learnShare === false);
  },
  clean(v) {
    if (v == null || v === '') return undefined;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) / 100 : undefined;
    return String(v).slice(0, 100);
  },
  // switch analytics off / on with the in-game setting (remembered so the next page load does not load GTM at all)
  sync() {
    const on = this.on();
    try { if (on) localStorage.removeItem('purr-cozy.ga.off'); else localStorage.setItem('purr-cozy.ga.off', '1'); } catch (e) { }
    if (on === !this.offSent) return on;
    this.offSent = !on; try { gtag('consent', 'update', { analytics_storage: on ? 'granted' : 'denied' }); } catch (e) { }
    return on;
  },
  track(name, p = {}) {
    try {
      if (!this.sync()) return;
      const C = this.cfg(), out = {};
      for (const k in p) { const v = this.clean(p[k]); if (v !== undefined) out[k] = v; }
      const S = typeof Game !== 'undefined' && Game.S;
      if (S) { out.player_level = S.lvl; }
      if (C.ga) gtag('event', name, out);
      const o = { event: name };
      for (const k of this.KEYS) o[k] = undefined;
      window.dataLayer.push(Object.assign(o, out));
      this.sent++;
    } catch (e) { }
  },
  // user properties and user_id (sent only when they change)
  setUser(props) {
    try {
      const C = this.cfg(), ch = {};
      for (const k in props) { const v = this.clean(props[k]); if (this.up[k] !== v) { this.up[k] = v; ch[k] = v; } }
      if (!Object.keys(ch).length) return;
      if (C.ga) { const { user_id, ...rest } = ch; if ('user_id' in ch) gtag('set', { user_id: user_id || null }); if (Object.keys(rest).length) gtag('set', 'user_properties', rest); }
      const o = {}; for (const k in ch) o[k === 'user_id' ? 'user_id' : 'up_' + k] = ch[k]; window.dataLayer.push(o);
    } catch (e) { }
  },
  refreshUser() {
    const S = typeof Game !== 'undefined' && Game.S; if (!S) return;
    const B = window.PURR_BUILD || window.PURR_EARLY_BUILD || {}, c = typeof Cloud !== 'undefined' ? Cloud : null, u = c && c.user;
    const g = S.grade, flags = S.flags || {};
    this.setUser({
      user_id: u && u.uid ? u.uid : '',
      login: u ? (u.provider === 'google.com' ? 'google' : u.provider === 'password' ? 'email' : u.provider || 'other') : 'guest',
      player_level: S.lvl, app_version: B.version || '', lang: (typeof I18n !== 'undefined' && I18n.lang) || '',
      grade: g && g.theta != null ? Math.max(1, Math.min(12, Math.round(g.theta))) : (g && g.declared) || '',
      tester: flags.tester ? 'yes' : 'no', traffic_type: flags.dev || flags.tester ? 'internal' : '',
      learn_streak: (typeof Learn !== 'undefined' && Learn.L && Learn.streakNow) ? Learn.streakNow() : '',
      pets: typeof Pets !== 'undefined' && Pets.list ? Pets.list().length : '',
    });
  },
  // the campaign that first brought this player, kept in the save (so it follows the account to other devices)
  keepAcq() {
    try {
      const S = Game.S, U = window.PURR_UTM; if (!S || !U || Game.outdated) return;
      const pick = t => t && { src: t.src, med: t.med, camp: t.camp, term: t.term, cont: t.cont, ref: t.ref, land: String(t.land || '').slice(0, 200), at: t.at };
      const A = S.acq || (S.acq = {});
      let changed = false;
      if (!A.first) { A.first = pick(U.first); changed = true; }
      if (U.landing && (!A.last || A.last.at !== U.session.at)) { A.last = pick(U.session); A.n = (A.n || 0) + 1; changed = true; }
      if (changed) Game.save();
      this.setUser({ first_source: A.first.src, first_medium: A.first.med, first_campaign: A.first.camp || '(none)' });
    } catch (e) { }
  },
};

(function () {
  if (typeof Game === 'undefined' || typeof UI === 'undefined') return;
  const G = PurrGA, T = (n, p) => G.track(n, p);
  const wrap = (obj, name, fn) => { if (!obj || typeof obj[name] !== 'function') return; const o = obj[name]; obj[name] = function () { return fn.call(this, o, arguments); }; };

  // ---------- ready, account ----------
  const ready = setInterval(() => {
    if (!Game.S || !Game.avatar) return; clearInterval(ready);
    G.refreshUser(); G.keepAcq();
    T('game_ready', { load_ms: Math.round(performance.now()), first_time: !Game.S.savedAt || (Game.S.stats && !Game.S.stats.sessions && Game.S.lvl <= 1) });
    setInterval(() => G.refreshUser(), 60e3);
  }, 1000);
  if (typeof Cloud !== 'undefined') {
    wrap(Cloud, 'auth', async function (o, a) {
      const kind = a[0], had = this.user && this.user.uid; const r = await o.apply(this, a);
      if (this.user && this.user.uid && this.user.uid !== had && kind !== 'reset') { T(this.lastNew ? 'sign_up' : 'login', { method: kind === 'google' ? 'google' : 'email' }); G.refreshUser(); }
      return r;
    });
    wrap(Cloud, 'onUser', async function (o, a) { const r = await o.apply(this, a); G.refreshUser(); if (a[0]) setTimeout(() => G.keepAcq(), 3000); return r; });
    wrap(Cloud, 'signOut', async function (o, a) { const was = !!this.user; const r = await o.apply(this, a); if (was && !this.user) { T('logout'); G.refreshUser(); } return r; });
  }

  // ---------- windows ----------
  wrap(UI, 'openWin', function (o, a) {
    const id = a[0], w = UI.wins && UI.wins[id], was = w && w.el && !w.el.hidden; const r = o.apply(this, a);
    const now = UI.wins && UI.wins[id];   // 0.95.0: windows held back by the login or consent window were counted too
    if (!was && id && now && now.el && !now.el.hidden) T('window_open', { window_id: id });
    return r;
  });
  wrap(UI, 'closeWin', function (o, a) {
    const id = a[0], s = typeof Learn !== 'undefined' && Learn.sess;
    if (id === 'study' && s && s.step === 'quiz' && !s.result && s.qs) T('quiz_abandon', { quiz_kind: s.kind, score: s.right, total: s.qs.length, words: s.qi });
    return o.apply(this, a);
  });

  // ---------- learning / quizzes (daily words, practice, challenges, story, team, contest, placement) ----------
  if (typeof Learn !== 'undefined') {
    wrap(Learn, 'start', function (o, a) { const r = o.apply(this, a); const s = this.sess; if (s && !s._ga) { s._ga = Date.now(); T('quiz_start', { quiz_kind: s.kind, words: (s.words || []).length, total: s.nq, mode: s.opts && s.opts.mode }); } return r; });
    wrap(Learn, 'toQuiz', function (o, a) { const r = o.apply(this, a); const s = this.sess; if (s && s.qs && !s._gaq) { s._gaq = 1; T('quiz_questions', { quiz_kind: s.kind, total: s.qs.length }); } return r; });
    wrap(Learn, 'answer', function (o, a) {
      const s = this.sess, before = s && s.ans; const q = s && s.qs && s.qs[s.qi]; const r = o.apply(this, a);
      if (s && !before && s.ans && q) T('quiz_answer', { quiz_kind: s.kind, question_type: q.type, correct: !!s.ans.ok, item_id: VOCAB[q.i] && VOCAB[q.i].w, item_category: VOCAB[q.i] && 'vocab_' + VOCAB[q.i].t });
      return r;
    });
    wrap(Learn, 'review', function (o, a) { const s = this.sess; const r = o.apply(this, a); if (s && s.step === 'review') T('word_review', { quiz_kind: s.kind, correct: !!a[0] }); return r; });
    wrap(Learn, 'finish', function (o, a) {
      const s = this.sess, had = s && s.result; const r = o.apply(this, a);
      if (s && !had && s.step === 'result') {
        const n = (s.qs || []).length, res = s.result || {};
        T('quiz_complete', { quiz_kind: s.kind, score: s.right, total: n, score_pct: n ? Math.round(s.right / n * 100) : 0, coins: res.coins, xp: res.xp,
          duration_sec: s._ga ? Math.round((Date.now() - s._ga) / 1000) : undefined, mode: s.opts && s.opts.mode });
        if (s.kind === 'grade' && typeof Placement !== 'undefined') { const g = Placement.S(); T('placement_complete', { grade: g.theta != null ? Placement.gnum(g.theta) : '', mode: s.run && s.run.mode, total: s.run && s.run.resp && s.run.resp.length }); }
        G.refreshUser();
      }
      return r;
    });
    wrap(Learn, 'swap', function (o, a) { const s = this.sess; T('quiz_swap', { quiz_kind: s && s.kind }); return o.apply(this, a); });
  }
  if (typeof CatsTypo !== 'undefined') wrap(CatsTypo, 'openDaily', function (o, a) { T('quiz_start', { quiz_kind: 'meowtypo_daily' }); return o.apply(this, a); });

  // ---------- coins, level, shop, rewards ----------
  wrap(Game, 'reward', function (o, a) {
    const r = o.apply(this, a), from = a[2] || 'other';
    if (r > 0 && from !== 'focus') T('earn_virtual_currency', { virtual_currency_name: 'coins', value: r, source: from, xp: a[1] });
    return r;
  });
  wrap(Game, 'levelUp', function (o, a) { const r = o.apply(this, a); T('level_up', { level: Game.S.lvl, source: 'owner' }); G.refreshUser(); return r; });
  wrap(Game, 'buy', function (o, a) {
    const [kind, id] = a, c0 = Game.S.coins, r = o.apply(this, a), spent = c0 - Game.S.coins;
    if (spent > 0 || (kind === 'pet' && r)) {
      const d = (kind === 'item' ? ITEMS : kind === 'wp' ? WALLPAPERS : kind === 'fl' ? FLOORS : kind === 'view' ? VIEWS : PETS)[id] || {};
      T('spend_virtual_currency', { virtual_currency_name: 'coins', value: spent, item_id: id, item_name: d.n, item_category: kind, source: 'shop' });
    }
    return r;
  });
  wrap(Game, 'place', function (o, a) { const had = Game.S.inv[a[0]]; const r = o.apply(this, a); if (had) T('furniture_place', { item_id: a[0], item_category: ITEMS[a[0]] && (ITEMS[a[0]].fam || ITEMS[a[0]].cat) }); return r; });
  wrap(Game, 'openGift', function (o, a) { T('gift_open', { level: a[0] && a[0].lvl }); return o.apply(this, a); });
  if (typeof Rewards !== 'undefined') {
    wrap(Rewards, 'grant', function (o, a) { const p = a[0] || {}; const r = o.apply(this, a); T('reward_grant', { item_category: p.type, item_id: p.id || (p.off ? 'coupon_' + p.off : undefined), value: p.n }); return r; });
    wrap(Rewards, 'gacha', function (o, a) { const c0 = Game.S.coins; const r = o.apply(this, a); if (Game.S.coins < c0) T('spend_virtual_currency', { virtual_currency_name: 'coins', value: c0 - Game.S.coins, item_name: 'gacha', item_category: 'gacha', source: 'gacha' }); return r; });
    wrap(Rewards, 'gachaKeep', function (o, a) { T('gacha_result', { item_id: this.W && this.W.pend && (this.W.pend.id || this.W.pend), success: !a[0] }); return o.apply(this, a); });
    wrap(Rewards, 'select', function (o, a) { T('coupon_select', { item_id: a[0] }); return o.apply(this, a); });
  }

  // ---------- travelling merchant & story ----------
  if (typeof Merchant !== 'undefined') {
    wrap(Merchant, 'open', function (o, a) { T('merchant_open', { merchant_id: this.id() }); return o.apply(this, a); });
    wrap(Merchant, 'buy', function (o, a) {
      const id = a[0], c0 = Game.S.coins, r = o.apply(this, a);
      if (Game.S.coins < c0) T('spend_virtual_currency', { virtual_currency_name: 'coins', value: c0 - Game.S.coins, item_id: id, item_name: ITEMS[id] && ITEMS[id].n, item_category: 'merchant', source: 'merchant', merchant_id: this.id() });
      return r;
    });
  }
  if (typeof Story !== 'undefined') {
    wrap(Story, 'start', function (o, a) { T('story_start', { chapter: (a[0] | 0) + 1, merchant_id: typeof Merchant !== 'undefined' ? Merchant.id() : '' }); return o.apply(this, a); });
    wrap(Story, 'finish', function (o, a) { const r = o.apply(this, a); const s = a[0] || {}; T('story_complete', { chapter: s.opts && s.opts.ch != null ? s.opts.ch + 1 : undefined, score: s.right, total: s.qs && s.qs.length }); return r; });
    wrap(Story, 'choose', function (o, a) { T('story_choose', { item_id: a[0] }); return o.apply(this, a); });
  }

  // ---------- daily tasks, achievements, challenges ----------
  if (typeof Life !== 'undefined') {
    wrap(Life, 'claimTask', function (o, a) { const t = this.L.daily.tasks[a[0]]; const ok = t && !t.claimed && t.prog >= t.need; const r = o.apply(this, a); if (ok) T('task_claim', { task_id: t.k, mode: t.tier }); return r; });
    wrap(Life, 'claimBonus', function (o, a) { const D = this.L.daily, ok = D && !D.bonus; const r = o.apply(this, a); if (ok && D.bonus) T('daily_bonus_claim'); return r; });
    wrap(Life, 'claimAch', function (o, a) { const before = (this.L.ach || {})[a[0]] || 0; const r = o.apply(this, a); const after = (this.L.ach || {})[a[0]] || 0; if (after > before) T('unlock_achievement', { achievement_id: a[0] + '_' + after }); return r; });
  }
  if (typeof Challenge !== 'undefined') wrap(Challenge, 'choose', function (o, a) { T('challenge_choose', { task_id: a[0], mode: a[1] }); return o.apply(this, a); });
  if (typeof Placement !== 'undefined') wrap(Placement, 'begin', function (o, a) { const r = o.apply(this, a); if (r) T('placement_start', { mode: a[0] }); return r; });

  // ---------- weekly contest ----------
  if (typeof Contest !== 'undefined') {
    wrap(Contest, 'join', function (o, a) { const r = o.apply(this, a); T('contest_join', { mode: this.Z && this.Z.wk, value: this.Z && this.Z.tries }); return r; });
    wrap(Contest, 'endLevel', function (o, a) {
      const r = o.apply(this, a);
      if (r) { T('contest_level_end', { level: r.lvl, success: r.pass, score: r.right, total: r.n, first_time: r.first, coins: r.coins }); if (r.best && r.top) T('post_score', { score: r.top.l, level: r.top.l, value: r.top.a / 10, source: 'contest' }); }
      return r;
    });
    wrap(Contest, 'claimRank', async function (o, a) { const rank = this.myRank && this.myRank(); const r = await o.apply(this, a); T('contest_rank_claim', { rank }); return r; });
  }
  if (typeof Weekly !== 'undefined') wrap(Weekly, 'claim', function (o, a) { const ok = this.ready && this.ready(a[0]); const r = o.apply(this, a); if (ok) T('weekly_claim', { task_id: a[0] }); return r; });

  // ---------- teams & friends ----------
  if (typeof Team !== 'undefined') {
    for (const [fn, ev] of [['start', 'team_create'], ['join', 'team_join'], ['leave', 'team_leave'], ['autoMatch', 'team_match'], ['invite', 'team_invite'], ['acceptInvite', 'team_invite_accept'], ['claim', 'team_reward_claim']])
      wrap(Team, fn, function (o, a) { const type = typeof a[0] === 'string' ? a[0] : a[0] && a[0].type; T(ev, { team_type: type }); return o.apply(this, a); });
    wrap(Team, 'complete', function (o, a) { T('team_complete', { team_type: a[0] }); return o.apply(this, a); });
  }
  if (typeof Social !== 'undefined') {
    for (const [fn, ev] of [['request', 'friend_request'], ['accept', 'friend_accept'], ['remove', 'friend_remove'], ['visit', 'friend_visit'], ['help', 'friend_help']])
      wrap(Social, fn, function (o, a) { T(ev); return o.apply(this, a); });
  }

  // ---------- room life: mini games, music, pets, furniture, focus timer ----------
  const tableGame = m => typeof MiniTable !== 'undefined' && MiniTable.games && MiniTable.games[m];
  if (typeof MiniTable !== 'undefined') wrap(MiniTable, 'open', function (o, a) { T('minigame_start', { game_name: a[1], item_id: a[0] && a[0].k }); return o.apply(this, a); });
  if (typeof CozyGames !== 'undefined') wrap(CozyGames, 'open', function (o, a) { const m = a[1]; if (!tableGame(m) && !(m === 'reaction' && tableGame('vending')) && m !== 'instrument') T('minigame_start', { game_name: m, item_id: a[0] && a[0].k }); return o.apply(this, a); });
  if (typeof FurnPlay !== 'undefined') wrap(FurnPlay, 'open', function (o, a) {
    const p = a[1], it = a[0];
    if (p === 'instrument') T('minigame_start', { game_name: 'instrument', item_id: it && it.k });
    else if (!(['reaction', 'puzzle', 'balance', 'weave'].includes(p) && tableGame(p))) T('furniture_activity', { game_name: p, item_id: it && it.k });
    return o.apply(this, a);
  });
  if (typeof CatsTypo !== 'undefined') wrap(CatsTypo, 'open', function (o, a) { T('minigame_start', { game_name: 'meowtypo' }); return o.apply(this, a); });
  if (typeof Music !== 'undefined') wrap(Music, 'playAt', function (o, a) { const r = o.apply(this, a); const c = this.cur || {}; T('music_play', { item_name: c.title, source: c.type }); return r; });
  if (typeof Pets !== 'undefined') {
    const pw = (name, key) => wrap(Pets, name, function (o, a) { const r = o.apply(this, a); if (r) T('pet_care', { pet_action: typeof key === 'function' ? key(...a) : key }); return r; });
    pw('feed', (pid, food) => food === 'cat_treat' ? 'treat' : 'food'); pw('brush', 'brush'); pw('bath', 'bath'); pw('medicine', 'medicine'); pw('play', (pid, toy) => 'play_' + toy);
    wrap(Pets, 'adopt', function (o, a) { const n = Pets.list().length, c0 = Game.S.coins; const r = o.apply(this, a); if (Pets.list().length > n) T('pet_adopt', { item_id: a[0], value: c0 - Game.S.coins }); return r; });
  }
  if (typeof Game.start === 'function') wrap(Game, 'start', function (o, a) { const t = Game.T(), was = t.running; const r = o.apply(this, a); if (!was && t.running) T('timer_start', { mode: t.mode, duration_sec: t.remain }); return r; });
  if (typeof Game.complete === 'function') wrap(Game, 'complete', function (o, a) { const t = Game.T(); T('timer_complete', { mode: t.mode, success: !a[0], value: t.mode === 'focus' ? t.focus : undefined }); return o.apply(this, a); });
  if (Game.interact) { let lastK = '', lastAt = 0; wrap(Game, 'interact', function (o, a) {
    const it = a[0]; try { const d = it && ITEMS[it.k]; if (d && !Room.edit && Room.state === Game.S && (it.k !== lastK || Date.now() - lastAt > 30e3)) { lastK = it.k; lastAt = Date.now(); T('furniture_interact', { item_id: it.k, item_category: d.fam || d.cat }); } } catch (e) { }
    return o.apply(this, a);
  }); }

  // ---------- problems ----------
  if (typeof Trouble !== 'undefined') wrap(Trouble, 'note', function (o, a) { const r = o.apply(this, a); if (r) T('app_error', { error_kind: a[0], error_code: a[1] && a[1].code, error_message: a[1] && a[1].msg, load_ms: a[1] && a[1].ms }); return r; });
  let errs = 0;
  window.addEventListener('error', e => { if (errs++ < 5) T('exception', { error_kind: 'js', error_message: (e.message || '') + ' @' + String(e.filename || '').split('/').pop().split('?')[0] + ':' + (e.lineno || 0) }); });
  window.addEventListener('unhandledrejection', e => { if (errs++ < 5) T('exception', { error_kind: 'promise', error_message: String(e.reason && (e.reason.code || e.reason.message) || e.reason || '') }); });

  // ---------- installed app (PWA) ----------
  window.addEventListener('beforeinstallprompt', () => T('pwa_prompt'));
  window.addEventListener('appinstalled', () => T('pwa_install'));
})();
