/* 0.96.0 Purr Cozy: the rest of the play events (content, coins, social, support, quality). They go through Ev (js/events.js),
   so they follow the same rules: only after the account has agreed, nothing while "share play records" is off, no typed text.
   Events:
     coin {amt why bal lvl}  every change of the coins (amt < 0: spent); why, earned: en_<round kind> contest contest_rank weekly task
       achieve need focus todo pet furn luck lore prize help helped team idle; spent: item wp fl view theme supply merchant closet
       pettool petacc pet gacha; other = changed by something not listed
     goods_seen {win ids:{kind:id → coins missing, 0 = can buy, -1 = level too low}}   a list of what was on screen for a second or more
     buy {kind id price base off}   place / unplace {id iid}   theme_apply {id full}   equip {slot id}
     gacha {id tier dup}   gacha_dup {id keep}   prize {src type id n off pity}   coupon {step got|used|expired off save n}
     level_up {who lvl days}   level_exam {who target pass ok n}
     task_set {ks:{task: target}}   task_done / task_claim {id tier}   task_all   achieve {id tier}   weekly {id}
     lack {what short}   the pet or room needs something the player has none of
     game {id res win|end|quit sec score rec}   one round of a mini game
     social {kind ok code type team n mine}   kind: friend_ask friend_yes friend_drop visit help helped team_new team_join team_leave
       team_invite team_full team_done team_claim team_end   (ok is set only when the server accepted it)
     contest {step join|level|rank|board lvl pass rank}   story {step start|done ch mk}   album {step new|open|read|download key kind}
     focus {step start|pause|stop|done min left}   todo {step add|done}   memo {step add}   song {type lib|own|yt id (built-in songs only)}
     lore {lvl mk ch}   trick {id}   install {step ask|done}   share {what how}   setting {id v}   support {step open|sent cat}   perf {fps low mem heap cores w h dpr}
   Reserved for features the game does not have yet (the back office already reads them; see docs/analytics-data.md):
     parent_view parent_child parent_consent · class_create class_join class_view · push_send push_open · invite_send invite_join
     event_view event_join event_done · offer_view offer_open checkout pay_result deliver refund sub_start sub_renew sub_cancel · survey */
const EvMore = {
 S: null, coins: 0, why: '', goods: null, live: {}, perfDone: '', sets: null,
 SETS: ['timeMode', 'rain', 'autoBreak', 'autoMusic', 'lyrics', 'chime', 'notify', 'learnShare', 'young'],
 ev(k, p) { try { Ev.ev(k, p); } catch (e) { } },

 // ---------- coins ----------
 // writes down the difference since the last look; anything that changed the coins outside the wrapped functions is "other"
 coin(why) {
  const S = Game.S; if (!S) return;
  if (S !== this.S) { this.S = S; this.coins = S.coins; return; }   // another save was loaded (sign-in, sync, another device)
  const d = S.coins - this.coins; if (!d) return; this.coins = S.coins; this.ev('coin', { amt: d, why, bal: S.coins, lvl: S.lvl });
 },

 // ---------- goods on screen ----------
 scanGoods() {
  if (document.hidden || !Ev.S || !Ev.S.room || Ev.S.over) return;
  const win = ['shop', 'merchant'].find(id => Ev.visible(id)); if (!win) return this.endGoods();
  const key = win + (win === 'shop' ? ':' + UI.shopTab : ''), G = this.goods && this.goods.key === key ? this.goods : (this.endGoods(), this.goods = { key, win: key, ids: {}, n: 0, one: {} }), now = {};
  for (const el of UI.wins[win].body.querySelectorAll('[data-goods]')) {
   const r = el.getBoundingClientRect(), y = r.top + r.height / 2, x = r.left + r.width / 2; if (!r.height || y < 0 || y > innerHeight || x < 0 || x > innerWidth) continue;
   const b = el.closest('.win-b, .scroll'), c = b && b.getBoundingClientRect(); if (c && (y < c.top || y > c.bottom)) continue;
   const id = el.dataset.goods; now[id] = 1; if (id in G.ids || !G.one[id]) continue;
   const s = el.querySelector('button[data-short]'); G.ids[id] = el.classList.contains('locked') ? -1 : s ? +s.dataset.short || 0 : 0; if (++G.n >= 40) { this.endGoods(); return; }
  }
  G.one = now;   // seen in two looks in a row = at least a second
 },
 endGoods() { const G = this.goods; this.goods = null; if (G && G.n) this.ev('goods_seen', { win: G.win, ids: G.ids }); },

 // ---------- how smoothly it runs, once per visit after a minute and a half in the room ----------
 perf() {
  const s = Ev.S; if (!s || !s.room || s.over || this.perfDone === s.sid || document.hidden || s.on < 90e3) return; this.perfDone = s.sid;
  let n = 0, t0 = 0, last = 0, low = Infinity, inSec = 0, sec = 0;
  const step = t => {
   if (document.hidden) return; if (!t0) { t0 = last = sec = t; return requestAnimationFrame(step); }
   n++; inSec++; if (t - sec >= 1000) { low = Math.min(low, inSec * 1000 / (t - sec)); inSec = 0; sec = t; } last = t;
   if (t - t0 < 5000) return requestAnimationFrame(step);
   const m = performance.memory; this.ev('perf', { fps: n * 1000 / (last - t0), low: isFinite(low) ? low : 0, mem: navigator.deviceMemory, heap: m && m.usedJSHeapSize / 1048576, cores: navigator.hardwareConcurrency, w: innerWidth, h: innerHeight, dpr: (window.devicePixelRatio || 1) * 100 });
  };
  requestAnimationFrame(step);
 },
 settings() {
  const st = Game.S && Game.S.settings; if (!st) return; const now = {}; for (const k of this.SETS) if (k in st) now[k] = st[k]; now.grade = (Game.S.grade || {}).declared | 0; now.lang = typeof I18n !== 'undefined' ? I18n.lang : '';
  const was = this.sets && this.sets.S === Game.S ? this.sets.v : null; this.sets = { S: Game.S, v: now }; if (!was) return;
  for (const k in now) if (now[k] !== was[k]) this.ev('setting', { id: k, v: typeof now[k] === 'boolean' ? (now[k] ? 'on' : 'off') : String(now[k]).slice(0, 12) });
 },
 // the tasks of the day, once a day: without them "how many were finished" has nothing to be compared with
 taskSet() {
  const D = Life.L && Life.L.daily; if (!D || !D.tasks || !Ev.S || !Ev.S.room) return; const d = Life.today(); if (Ev.get('purr-cozy.evt.tasks', '') === d + Ev.uid()) return; Ev.put('purr-cozy.evt.tasks', d + Ev.uid());
  this.ev('task_set', { ks: Object.fromEntries(D.tasks.map(t => [t.k, t.need])) });
 },
 days() { const r = UserStat.doc && UserStat.doc.reg; return r ? Math.max(0, Math.round((Date.now() - r) / 86400e3)) : ''; },
};

(function () {
 if (typeof Ev === 'undefined' || typeof UI === 'undefined' || typeof Game === 'undefined' || typeof ActLog === 'undefined') return;
 const M = EvMore, ev = (k, p) => M.ev(k, p);
 const wrap = (o, name, fn) => { if (!o || typeof o[name] !== 'function') return; const f = o[name]; o[name] = function () { return fn.call(this, f, arguments); }; };
 const has = n => { try { return !!(0, eval)('typeof ' + n + " !== 'undefined' && " + n); } catch (e) { return false; } };

 // ---------- coins ----------
 wrap(Game, 'reward', function (f, a) { M.coin('other'); const r = f.apply(this, a); M.coin(a[3] || (a[2] && a[2] !== 'raw' ? a[2] : 'other')); return r; });
 // buying: what, for how much, with which discount
 const buy = (o, name, info) => wrap(o, name, function (f, a) {
  M.coin('other'); const x = info.apply(this, a) || {}, c0 = Game.S.coins, r = f.apply(this, a), paid = c0 - Game.S.coins; if (paid > 0 || (x.free && x.free())) { M.coin(x.kind); ev('buy', { kind: x.kind, id: x.id, price: paid, base: x.base > paid ? x.base : '', n: x.n > 1 ? x.n : '' }); } return r; });
 const SETS = { item: () => ITEMS, wp: () => WALLPAPERS, fl: () => FLOORS, view: () => VIEWS };
 buy(Game, 'buy', (kind, id) => SETS[kind] ? { kind, id, base: (SETS[kind]()[id] || {}).price } : {});
 buy(Game, 'buyTheme', id => ({ kind: 'theme', id })); if (has('Life')) buy(Life, 'buySupply', (id, n) => ({ kind: 'supply', id, n }));
 if (has('Pets')) {
  buy(Pets, 'adopt', id => { const n = Pets.list().length; return { kind: 'pet', id, free: () => Pets.list().length > n }; });
  buy(Pets, 'buyTool', id => ({ kind: 'pettool', id, base: PET_TOOLS[id].price })); buy(Pets, 'buyAcc', id => ({ kind: 'petacc', id, base: PET_ACCS[id].price }));
  wrap(Pets, 'equip', function (f, a) { const r = f.apply(this, a), p = Pets.get(a[0]); if (p && p.acc[a[1]] === a[2]) ev('equip', { slot: 'pet_' + a[1], id: a[2] }); return r; });
 }
 if (has('Merchant')) buy(Merchant, 'buy', id => ({ kind: 'merchant', id }));
 buy(UI, 'avaBuy', () => { const t = UI.avaTry || {}; return { kind: 'closet', id: t.cat + ':' + t.id, base: t.cat ? partPrice(t.cat, t.id) : 0 }; });
 wrap(UI, 'avaWear', function (f, a) { const r = f.apply(this, a); ev('equip', { slot: a[0], id: a[1] }); return r; });

 // ---------- the room ----------
 wrap(Game, 'place', function (f, a) { const n = Game.S.items.length, r = f.apply(this, a), it = Game.S.items[Game.S.items.length - 1]; if (Game.S.items.length > n && it) ev('place', { id: it.k, iid: it.uid }); return r; });
 wrap(Game, 'storeItem', function (f, a) { const was = Game.S.items, r = f.apply(this, a), now = new Set(Game.S.items); for (const o of was) if (!now.has(o)) ev('unplace', { id: o.k, iid: o.uid }); return r; });
 wrap(Game, 'applyTheme', function (f, a) { const own = Game.S.themes.includes(a[0]), r = f.apply(this, a); if (own) ev('theme_apply', { id: a[0], full: a[1] === 'full' }); return r; });

 // ---------- gacha, gifts, coupons ----------
 if (has('Rewards')) {
  wrap(Rewards, 'gacha', function (f, a) { M.coin('other'); const c0 = Game.S.coins, odds = Object.fromEntries(this.gachaOdds().map(x => [x.k, Math.round(x.p * 1000)])), r = f.apply(this, a), id = UI.gachaSpin && UI.gachaSpin.id; if (Game.S.coins < c0 && id) { M.coin('gacha'); ev('gacha', { id, tier: Rewards.gachaTier(ITEMS[id]).k, dup: !!(Rewards.W.pend && Rewards.W.pend.id === id), odds }); } return r; });
  wrap(Rewards, 'gachaKeep', function (f, a) { const id = this.W.pend && this.W.pend.id, r = f.apply(this, a); if (id) ev('gacha_dup', { id, keep: !a[0] }); return r; });
  let src = 'other'; wrap(Game, 'openGift', function (f, a) { src = 'gift'; try { return f.apply(this, a); } finally { src = 'other'; } }); wrap(Rewards, 'openTicket', function (f, a) { src = 'ticket'; try { return f.apply(this, a); } finally { src = 'other'; } });
  wrap(Rewards, 'grant', function (f, a) { const p = a[0] || {}, r = f.apply(this, a); ev('prize', { src, type: p.type, id: p.id, n: p.n, off: p.off, pity: p.pity }); return r; });
  wrap(Rewards, 'addCoupon', function (f, a) { const r = f.apply(this, a); ev('coupon', { step: 'got', off: a[0] }); return r; });
  wrap(Rewards, 'consume', function (f, a) { const c = this.active(a[1]), r = f.apply(this, a); if (r > 0) ev('coupon', { step: 'used', off: c && c.off, save: r }); return r; });
  wrap(Rewards, 'prune', function (f, a) { const now = Date.now(), n = ((this.W || {}).coupons || []).filter(c => c.exp <= now).length, r = f.apply(this, a); if (n) ev('coupon', { step: 'expired', n }); return r; });
 }

 // ---------- levels ----------
 wrap(Game, 'levelUp', function (f, a) { const r = f.apply(this, a); ev('level_up', { who: 'owner', lvl: Game.S.lvl, days: M.days() }); return r; });
 if (has('Pets')) wrap(Pets, 'addXp', function (f, a) { const p = a[0], l = p && p.lv, r = f.apply(this, a); if (p && p.lv > l) ev('level_up', { who: 'pet', lvl: p.lv }); return r; });
 if (has('LevelGate')) wrap(LevelGate, 'finish', function (f, a) { const s = a[0], old = s._gateResult, o = s.opts, p = this.subject(o.kind, o.pid), l = p && this.level(o.kind, p), r = f.apply(this, a); if (!old && p) ev('level_exam', { who: o.kind, target: o.target, pass: this.level(o.kind, p) > l, ok: a[1] || 0, n: a[2] }); return r; });

 // ---------- tasks, needs ----------
 if (has('Life')) {
  wrap(Life, 'track', function (f, a) { const D = this.L && this.L.daily, open = D && D.tasks ? D.tasks.filter(t => t.prog < t.need) : [], r = f.apply(this, a); for (const t of open) if (t.prog >= t.need) ev('task_done', { id: t.k, tier: t.tier }); return r; });
  wrap(Life, 'claimTask', function (f, a) { const t = this.L.daily && this.L.daily.tasks[a[0]], was = t && t.claimed, r = f.apply(this, a); if (t && !was && t.claimed) ev('task_claim', { id: t.k, tier: t.tier }); return r; });
  wrap(Life, 'claimBonus', function (f, a) { const D = this.L.daily, was = D && D.bonus, r = f.apply(this, a); if (D && !was && D.bonus) ev('task_all'); return r; });
  wrap(Life, 'claimAch', function (f, a) { const n = this.L.ach[a[0]] || 0, r = f.apply(this, a); if ((this.L.ach[a[0]] || 0) > n) ev('achieve', { id: a[0], tier: n + 1 }); return r; });
  wrap(UI, 'needCard', function (f, a) { const r = f.apply(this, a), n = Life.L.needs.find(x => x.id === a[0]), it = n && NEED_DEFS[n.type] && NEED_DEFS[n.type].item; if (it && !Life.has(it)) ev('lack', { what: it, short: Math.max(0, SUPPLIES[it].price - Game.S.coins) }); return r; });
 }
 if (has('Weekly')) wrap(Weekly, 'claim', function (f, a) { const was = this.W.claimed[a[0]], r = f.apply(this, a); if (!was && this.W.claimed[a[0]]) ev('weekly', { id: a[0] }); return r; });

 // ---------- mini games: one event per round ----------
 const round = (s, res) => { if (!s || !s._t0 || s._sent) return; const sec = (Date.now() - s._t0) / 1000; if (res === 'quit' && sec < 3) return; s._sent = true; const x = s.result || {}; ev('game', { id: s.mode, res: s.won ? 'win' : res, sec, score: typeof x.value === 'number' ? x.value : '', rec: !!x.record }); };
 if (has('MiniTable')) {
  wrap(MiniTable, 'reset', function (f, a) { const s = a[0] || this.session; if (s) round(s, 'quit'); const r = f.apply(this, a); if (s) { s._t0 = Date.now(); s._sent = false; } return r; });
  wrap(MiniTable, 'end', function (f, a) { const was = a[0] && a[0].over, r = f.apply(this, a); if (!was) round(a[0], 'end'); return r; });
  wrap(MiniTable, 'close', function (f, a) { round(this.session, 'quit'); return f.apply(this, a); });
 }
 if (has('CozyGames')) {
  wrap(CozyGames, 'reset', function (f, a) { const s = this.session; if (s && s.steps) round(s, 'quit'); const r = f.apply(this, a); if (s) { s._t0 = Date.now(); s._sent = false; } return r; });
  wrap(CozyGames, 'finish', function (f, a) { const s = this.session, was = s && s.done, r = f.apply(this, a); if (s && !was) { s.won = true; round(s, 'win'); s.won = false; } return r; });
  wrap(UI, 'closeWin', function (f, a) { if (a[0] === 'cozygame') { const s = CozyGames.session; if (s && s.steps && !s.done) round(s, 'quit'); } return f.apply(this, a); });
 }

 // ---------- friends and teams: counted when the server has accepted it ----------
 if (has('Social')) {
  const rel = (name, kind, want) => wrap(Social, name, async function (f, a) { const was = this.rel(a[0]), r = await f.apply(this, a), now = this.rel(a[0]); if (was !== now) ev('social', { kind: now === 'ok' ? 'friend_yes' : kind, ok: want(now) }); return r; });
  rel('request', 'friend_ask', s => s === 'out' || s === 'ok'); rel('accept', 'friend_yes', s => s === 'ok'); rel('remove', 'friend_drop', s => s === 'none');
  wrap(Social, 'visit', async function (f, a) { const r = await f.apply(this, a), v = this.visitSt; if (v && v.fid === a[0] && !v.loading) ev('social', { kind: 'visit', ok: !!v.d, code: v.err ? 'error' : v.empty ? 'empty' : '' }); return r; });
  wrap(Social, 'doHelp', async function (f, a) { const n = this.Z.total || 0, r = await f.apply(this, a); ev('social', { kind: 'help', ok: (this.Z.total || 0) > n, type: NEED_HELP[a[0].need.type] }); return r; });
  wrap(Social, 'applyHelps', async function (f, a) { const g = this.Z.gid, r = await f.apply(this, a), n = this.Z.gid - g; if (n > 0) ev('social', { kind: 'helped', ok: true, n }); return r; });
 }
 if (has('Team')) {
  const id = t => { const st = Team.inTeam(t); return st ? st.id : ''; }, size = i => { const t = Team.teams[i]; return t ? (t.members || []).length : ''; };
  wrap(Team, 'mark', function (f, a) { const old = id(a[0]), r = f.apply(this, a); M.live['tm' + a[1]] = 1; if (old !== a[1]) setTimeout(() => { const t = this.teams[a[1]], n = size(a[1]); ev('social', { kind: t && t.by === this.uid() ? 'team_new' : 'team_join', ok: true, type: a[0], team: a[1], n }); if (t && n > 1 && n >= t.max) ev('social', { kind: 'team_full', ok: true, type: a[0], team: a[1], n }); }, 4000); return r; });
  wrap(Team, 'leave', async function (f, a) { const i = id(a[0]), r = await f.apply(this, a); if (r) ev('social', { kind: 'team_leave', ok: true, type: a[0], team: i }); return r; });
  wrap(Team, 'invite', async function (f, a) { const k = id(a[0]) + ':' + a[1], was = this.sent[k], r = await f.apply(this, a); if (!was) ev('social', { kind: 'team_invite', ok: !!this.sent[k], type: a[0], team: id(a[0]) }); return r; });
  wrap(Team, 'claim', async function (f, a) { const k = this.key(a[0], a[1]), was = this.T.claims[k], r = await f.apply(this, a); if (!was && this.T.claims[k]) ev('social', { kind: 'team_claim', ok: true, type: a[0], team: a[2] }); return r; });
  wrap(Team, 'complete', async function (f, a) { const i = id(a[0]), was = i && (this.teams[i] || {}).doneAt, r = await f.apply(this, a); if (i && !was && (this.teams[i] || {}).doneAt) ev('social', { kind: 'team_done', ok: true, type: a[0], team: i, n: size(i) }); return r; });
  // the period is over: did this player's team make it, and did this player do anything for it
  wrap(Team, 'rollover', function (f, a) { for (const t of ['d', 'w']) { const st = this.T && this.T[t]; if (st && st.p !== this.period(t) && st.id) { const tm = this.teams[st.id]; ev('social', { kind: 'team_end', ok: !!(tm && tm.doneAt), type: t, team: st.id, n: size(st.id), mine: Math.round(st.mine || (tm && tm.prog && tm.prog[this.uid()]) || 0) }); } } return f.apply(this, a); });
 }

 // ---------- contest, story, album ----------
 if (has('Contest')) {
  wrap(Contest, 'join', function (f, a) { const r = f.apply(this, a); ev('contest', { step: 'join', n: this.Z.tries }); return r; });
  wrap(Contest, 'endLevel', function (f, a) { const r = f.apply(this, a); if (r) ev('contest', { step: 'level', lvl: r.lvl, pass: r.pass, ok: r.right, n: r.n }); return r; });
  wrap(Contest, 'open', function (f, a) { const r = f.apply(this, a); ev('contest', { step: 'open', tab: this.tab }); return r; });
  wrap(Contest, 'claimRank', async function (f, a) { const c = this.Z.claim, r = await f.apply(this, a), l = this.Z.lastRank; if (c && !this.Z.claim && l && l.wk === c.wk) ev('contest', { step: 'rank', rank: l.rank }); return r; });
 }
 if (has('Story')) {
  wrap(Story, 'start', function (f, a) { const s0 = Learn.sess, r = f.apply(this, a); if (Learn.sess !== s0 && Learn.sess && Learn.sess.kind === 'story') ev('story', { step: 'start', ch: a[0] + 1, mk: this.week().mk }); return r; });
  wrap(Story, 'finish', function (f, a) { const c = this.week().ch[a[0].opts.ch], was = c.done, r = f.apply(this, a); ev('story', { step: c.done && !was ? 'done' : 'fail', ch: a[0].opts.ch + 1, mk: this.week().mk }); return r; });
 }
 if (has('Album') && has('AlbumUI')) {
  wrap(Album, 'announce', function (f, a) { for (const k of a[0] || []) ev('album', { step: 'new', key: k }); return f.apply(this, a); });
  wrap(AlbumUI, 'open', async function (f, a) { const r = await f.apply(this, a); if (a[0]) ev('album', { step: 'open', key: a[0] }); return r; });
  const read = {}; wrap(AlbumUI, 'rIssue', function (f, a) { const d = a[0], r = f.apply(this, a); if (d && !read[d.key] && this.page >= this.pages(d).length - 1) { read[d.key] = 1; ev('album', { step: 'read', key: d.key }); } return r; });
  wrap(AlbumUI, 'rCard', function (f, a) { const d = a[0], r = f.apply(this, a), b = r[r.length - 1] && r[r.length - 1].querySelector && r[r.length - 1].querySelector('button'); if (b) b.addEventListener('click', () => { const kind = this.cardKind || 'public'; ev('album', { step: 'download', key: d.key, kind }); ev('share', { what: 'album_card', how: 'download' }); }); return r; });
 }

 // ---------- sharing, asking for help ----------
 if (has('Furn')) wrap(Furn, 'photo', function (f, a) { const r = f.apply(this, a); ev('share', { what: 'room_photo', how: 'download' }); return r; });
 addEventListener('click', e => { const t = e.target && e.target.closest && e.target.closest('.win[data-id="friends"] .frcode + button'); if (t && !t.disabled) ev('share', { what: 'friend_code', how: 'copy' }); }, true);
 if (has('Report')) {
  wrap(Report, 'open', function (f, a) { ev('support', { step: 'open', cat: typeof a[0] === 'string' ? a[0] : '' }); return f.apply(this, a); });
  wrap(Report, 'submit', async function (f, a) { const v = this.view, r = await f.apply(this, a); if (v && v.step === 'done') ev('support', { step: 'sent', cat: v.cat }); return r; });
 }

 // ---------- focus timer, lists, music, reading, tricks, installing ----------
 const left = t => t.running ? Math.max(0, (t.endsAt - Date.now()) / 1000) : t.remain, foc = (step, t) => ev('focus', { step, min: t.focus, left: step === 'start' ? '' : left(t) });
 const begun = t => t.mode === 'focus' && (t.running || t.credited > 0 || left(t) < t.focus * 60 - 2);
 wrap(Game, 'start', function (f, a) { const t = this.T(), was = t.running, r = f.apply(this, a); if (!was && t.running && t.mode === 'focus') foc('start', t); return r; });
 wrap(Game, 'pause', function (f, a) { const t = this.T(); if (t.running && t.mode === 'focus') foc('pause', t); return f.apply(this, a); });
 for (const n of ['resetTimer', 'setMode', 'skip']) wrap(Game, n, function (f, a) { const t = this.T(); if (begun(t)) foc('stop', t); return f.apply(this, a); });
 wrap(Game, 'complete', function (f, a) { const t = this.T(); if (t.mode === 'focus' && !a[0]) ev('focus', { step: 'done', min: t.focus }); return f.apply(this, a); });
 wrap(Game, 'addTodo', function (f, a) { if (String(a[0] || '').trim()) ev('todo', { step: 'add' }); return f.apply(this, a); });
 wrap(Game, 'toggleTodo', function (f, a) { const r = f.apply(this, a), x = Game.S.todos.find(t => t.id === a[0]); if (x && x.done && !x.ex) ev('todo', { step: 'done' }); return r; });
 wrap(Game, 'addMemo', function (f, a) { const n = Game.S.memos.length, r = f.apply(this, a); if (Game.S.memos.length > n) ev('memo', { step: 'add' }); return r; });
 if (has('Music')) wrap(Music, 'playAt', function (f, a) { const r = f.apply(this, a), c = this.cur; if (c) ev('song', this.isLib(c) ? { type: 'lib', id: c.title } : { type: c.type === 'yt' ? 'yt' : 'own' }); return r; });
 if (has('Lore')) wrap(Lore, 'mark', function (f, a) { const was = f.apply(this, a); if (a[1] > was) ev('lore', { lvl: a[1], mk: a[0].mk, ch: a[0].i + 1 }); return was; });
 if (has('TrickShow')) wrap(TrickShow, 'start', function (f, a) { const r = f.apply(this, a); if (r) ev('trick', { id: a[1] }); return r; });
 addEventListener('beforeinstallprompt', () => ev('install', { step: 'ask' })); addEventListener('appinstalled', () => ev('install', { step: 'done' }));

 // ---------- clock ----------
 setInterval(() => { if (!Ev.S || !Ev.S.room) return; M.coin('other'); M.scanGoods(); M.perf(); }, 1000);
 setInterval(() => { if (Ev.S && Ev.S.room) { M.settings(); M.taskSet(); } }, 10e3);
 document.addEventListener('visibilitychange', () => { if (document.hidden) M.endGoods(); });
 addEventListener('pagehide', () => M.endGoods(), true);
})();
