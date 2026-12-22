/* ============================================================
   Game: state, economy, timer, saving, co-working, main loop
   ============================================================ */
const SAVE_KEY = 'pocketnook.save.v1';
// save schema: bump when the shape of Game.S changes and add a step to MIGRATIONS
//   1  original release
//   2  vocabulary progress keyed by the English word (was an index into the 500-word list)
//   3  several pets (S.zoo), flags (legacy / dev), sync records, rev-checked cloud writes
const SAVE_SCHEMA = 5;   // 5: persistent cat care and relationships, level-up quiz gates, ambient light and weather settings
const NOOK_VERSION = window.PURR_BUILD.version;
const Game = {
  S: null, avatar: null, pet: null, visitors: {}, bubbles: [], scale: 4, lastHud: 0, lastEnv: 0, passiveAcc: 0,
  need(l) { return 100 + 50 * (l - 1); },
  focusing() { const t = this.S && this.S.timer; return !!(t && t.running && t.mode === 'focus'); },
  newState() {
    const S = {
      v: 1, coins: 150, xp: 0, lvl: 1, nextUid: 1,
      items: [], inv: { rug_runner: 1, cushion: 1, books_stack: 1, calendar: 1 },
      ownWP: ['cream_stripe'], ownFL: ['wood_honey'], wp: 'cream_stripe', fl: 'wood_honey', view: 'city', ownViews: ['city'], themes: ['cozy'],
      music: { list: [], idx: -1, vol: 0.7, shuffle: false, repeat: 'all', ctx: 'list', lidx: -1, libAlbum: '' },
      pets: ['cat:ginger'], pet: 'cat:ginger', petName: I18n.s("u_cb9eb5933024"),
      avatar: Object.assign(defaultAvatar(), { hairFront: 'short', hairBack: 'bun', topColor: 'rose', bottomColor: 'navy' }), closet: {}, outfits: [],
      todos: [{ id: 1, t: I18n.s("u_08ab3930152c"), done: false, ex: true }, { id: 2, t: I18n.s("u_c166b28c3cad"), done: true, ex: true }],
      memos: [{ id: 1, text: I18n.s("u_72882e2035c7"), color: 'butter', pin: false, x: 40, y: 120 }],
      timer: { focus: 25, short: 5, long: 15, mode: 'focus', running: false, endsAt: 0, remain: 25 * 60, round: 0, credited: 0 },
      stats: { focusMin: 0, sessions: 0, todos: 0, todoDay: '', todoToday: 0 },
      settings: { timeMode: 'auto', rain: false, autoBreak: true, autoMusic: false, lyrics: true },
      gifts: [], say: null, savedAt: 0, seenIntro: false,
      life: Life.newState(), vocab: {}, learn: Learn.newState(), zoo: null, schema: SAVE_SCHEMA,
    };
    S.items = this.buildLayout(THEMES.cozy.layout, () => S.nextUid++, k => k.split('|')[0]);
    return S;
  },
  // build item instances from a theme layout; pick(key) resolves 'a|b' fallbacks (or returns null to skip)
  buildLayout(layout, nextUid, pick) {
    const items = [];
    for (const [key, x, y, o = {}] of layout) {
      const k = pick(key); if (!k || !ITEMS[k]) continue;
      const it = { uid: nextUid(), k, x, y }; if (ITEMS[k].toggle) it.on = o.on !== false; if (o.flip) it.flip = true; if (o.closed) it.closed = true; if (o.wall && ITEMS[k].layer === 'wall') it.wall = o.wall;
      items.push(it);
      const surf = ITEMS[k].surface; if (!surf) continue;
      for (const [ck, dx] of (o.kids || [])) {
        const kk = pick(ck); if (!kk || !ITEMS[kk]) continue;
        const cv = Room.itemCanvas({ k: kk }); const cy = y + surf.y - cv.height + 1;
        const c = { uid: nextUid(), k: kk, x: x + dx, y: cy, p: it.uid, dx, dy: cy - y }; if (ITEMS[kk].toggle) c.on = true; items.push(c);
      }
    }
    return items;
  },
  // ---------- themes ----------
  buyTheme(id) {
    const S = this.S, th = THEMES[id]; if (S.themes.includes(id)) return;
    if (S.lvl < th.lvl) return UI.toast(I18n.s("u_525d8ee78bc0", [th.lvl]), 'i_star');
    if (S.coins < th.price) return UI.toast(I18n.s("u_55ac75b47b82", [th.price - S.coins]), 'i_coin');
    S.coins -= th.price; S.themes.push(id);
    if (!S.ownWP.includes(th.wp)) S.ownWP.push(th.wp); if (!S.ownFL.includes(th.fl)) S.ownFL.push(th.fl); if (!S.ownViews.includes(th.view)) S.ownViews.push(th.view);
    for (const g of th.grants) S.inv[g] = (S.inv[g] || 0) + 1;
    UI.toast(I18n.s("u_d178f758fe49", [th.n]), 'i_theme', 5, { label: I18n.s("u_adb808fe46af"), fn: () => UI.themeConfirm(id) });
    UI.hud(true); UI.refresh('shop'); UI.refresh('storage'); this.save();
  },
  applyTheme(id, mode) {
    const S = this.S, th = THEMES[id]; if (!S.themes.includes(id)) return;
    S.wp = th.wp; S.fl = th.fl; S.view = th.view;
    if (mode === 'full') {
      if (this.avatar) this.avatar.stand();
      for (const it of S.items) S.inv[it.k] = (S.inv[it.k] || 0) + 1;
      const take = (key) => { for (const k of key.split('|')) if (ITEMS[k] && (S.inv[k] || 0) > 0) { S.inv[k]--; if (!S.inv[k]) delete S.inv[k]; return k; } return null; };
      S.items = this.buildLayout(th.layout, () => S.nextUid++, take);
      Room.state = S; Room.indexItems(); Room.sel = null;
      if (this.avatar) { this.avatar.x = 120; this.avatar.y = 152; this.avatar.state = 'idle'; this.avatar.timer = 1; }
      Pets.resetActors();
    }
    Room.buildBg(S.wp, S.fl); this.save(); UI.refresh('storage'); UI.refresh('shop');
    UI.toast(mode === 'full' ? I18n.s("u_74aa40e985e5", [th.n]) : I18n.s("u_d449380d3b8c", [th.n]), 'i_theme', 3.5);
  },
  applyView(id) { this.S.view = id; this.save(); UI.refresh('storage'); },
  fixPlacements() {
    Room.state = this.S; Room.indexItems();
    for (const it of this.S.items) if (it._place) {
      const p = Room.uidMap[it.p], s = p && Room.surfaceOf(p), cv = Room.itemCanvas(it);
      if (s) { it.y = s.y - cv.height + 1; it.dx = it.x - p.x; it.dy = it.y - p.y; } else delete it.p;
      delete it._place;
    }
  },
  restoreRoomItems(S) {
    const items = Array.isArray(S.items) ? S.items : [];
    const unavailable = Array.isArray(S.unavailableRoomItems) ? S.unavailableRoomItems : [];
    const all = [], seen = new Set();
    let nextUid = Math.max(1, Number.isSafeInteger(S.nextUid) ? S.nextUid : 1);
    for (const it of [...items, ...unavailable]) {
      if (!it || typeof it.k !== 'string' || seen.has(it.uid)) continue;
      seen.add(it.uid); all.push(it);
      if (Number.isSafeInteger(it.uid)) nextUid = Math.max(nextUid, it.uid + 1);
    }
    // Keep unavailable furniture and its mounted items in the save for a compatible client.
    const hidden = new Set(all.filter(it => !Object.hasOwn(ITEMS, it.k)).map(it => it.uid));
    for (let changed = true; changed;) {
      changed = false;
      for (const it of all) if (it.p != null && hidden.has(it.p) && !hidden.has(it.uid)) {
        hidden.add(it.uid); changed = true;
      }
    }
    S.items = all.filter(it => !hidden.has(it.uid));
    if (hidden.size) S.unavailableRoomItems = all.filter(it => hidden.has(it.uid));
    else delete S.unavailableRoomItems;
    S.nextUid = nextUid;
  },
  load(snapshot) {
    let S = snapshot || null;
    const first = this.loadedFp == null; let raw0 = null;
    if (!S) { try { const raw = localStorage.getItem(SAVE_KEY); if (raw) { S = JSON.parse(raw); raw0 = raw; } } catch (e) { S = null; } }
    if (first) { this.loadedFp = S ? saveHash(raw0 || JSON.stringify(S)) : ''; this.loadedSavedAt = (S && S.savedAt) || 0; }
    const base = this.newState();
    if (!S || S.v !== 1) S = base;
    // which schema the stored save was written with (saves from before versioning had none)
    const from = S === base ? SAVE_SCHEMA : (S.schema || (Object.keys(S.vocab || {}).some(k => /^\d+$/.test(k)) ? 1 : S.zoo ? 3 : 2));
    if (from > SAVE_SCHEMA) this.outdated = true;   // written by a newer version of the game: never migrate or overwrite it
    for (const k in base) if (!(k in S)) S[k] = base[k];
    for (const k in base.timer) if (!(k in S.timer)) S.timer[k] = base.timer[k];
    for (const k in base.settings) if (!(k in S.settings)) S.settings[k] = base.settings[k];
    S.avatar = migrateAvatar(S.avatar); grandfatherCloset(S);
    for (const k in base.learn) if (!(k in S.learn)) S.learn[k] = base.learn[k];
    if (!S.flags) S.flags = {};
    if (!this.outdated) {
      // MIGRATIONS — each step is idempotent and detects the old shape itself
      Learn.migrate(S);                                         // 1 → 2  vocabulary keyed by word (no-op when already converted)
      if (S.savedAt && !S.zoo) S.flags.legacy = true;
      Life.migrate(S); Pets.migrate(S);                         // 2 → 3  pets, supplies, flags
      // 0.93.12: the gacha machine is no longer furniture (the gacha is in the shop): take it out of the room and the box, no coins back
      { const gone = k => ITEMS[k] && ITEMS[k].act === 'gacha'; const n = (S.items || []).filter(i => gone(i.k)).length + Object.keys(S.inv || {}).filter(gone).reduce((a, k) => a + (S.inv[k] || 0), 0);
        if (n) { S.items = S.items.filter(i => !gone(i.k)); for (const k of Object.keys(S.inv || {})) if (gone(k)) delete S.inv[k]; S.flags.gachaMoved = (S.flags.gachaMoved || 0) + n; } }
      if (from < SAVE_SCHEMA) S.flags.migratedFrom = Math.min(S.flags.migratedFrom || from, from);
      S.schema = SAVE_SCHEMA; S.appVersion = NOOK_VERSION;
    }
    for (const list of [S.todos, S.memos]) { const seen = new Set(); for (const x of list || []) { while (seen.has(x.id)) x.id++; seen.add(x.id); } }
    this.restoreRoomItems(S);
    this.S = S; this.fixPlacements();
  },
  save() {
    if (this.outdated) return;
    this.S.savedAt = Date.now();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.S)); } catch (e) { }
    if (typeof Dev !== 'undefined') Dev.onSave();
    Cloud.schedule();
  },
  replaceState(S) {
    this.load(S); Room.state = this.S; Room.sel = null; Room.indexItems();
    Room.buildBg(this.S.wp, this.S.fl); Room.computeEnv(this.S.settings);
    if (this.avatar) { Game.pets = []; Pets.syncActors(); }
    Life.ensureDaily(); Learn.ensureDaily();
    UI.refreshAll(); UI.badges(); this.save();
  },
  // ---------- economy ----------
  // why: where the coins came from, for the coin records of the back office (js/events-more.js)
  reward(coins, xp, from, why) {
    const S = this.S;
    if (coins > 0 && from && from !== 'raw') coins = Math.round(coins * Life.coinMult());
    S.coins += coins; S.xp += xp; if (coins > 0 && S.life) S.life.stats.coins += coins;
    if (coins > 0 && from) this.popCoins(coins, from);
    while (S.xp >= this.need(S.lvl)) { if (typeof LevelGate !== 'undefined' && !LevelGate.allowed('owner', null, S.lvl + 1)) break; S.xp -= this.need(S.lvl); S.lvl++; this.levelUp(); }
    if (typeof LevelGate !== 'undefined') LevelGate.notifyOwner();
    UI.hud(true);
    return coins;
  },
  popCoins(n, from) {
    const a = this.avatar; if (!a) return; const [x, y] = a.headPos();
    Room.puff('p_coin', x - 2, y - 4, { vy: -12, max: 1.1 });
    UI.floatText('+' + n, x, y - 6);
  },
  levelUp() {
    const S = this.S; const [x, y] = freeFloorSpot(14, 12);
    S.gifts.push({ uid: S.nextUid++, x: Math.round(x - 6), y: Math.round(y), lvl: S.lvl, drop: 70 });
    UI.toast(I18n.s("u_60016516e5d2", [S.lvl]), 'i_star', 4.5);
    this.save();
  },
  openGift(g) {
    const S = this.S; S.gifts = S.gifts.filter(x => x !== g);
    const p = Rewards.roll({ pity: true, lvl: g.lvl }); Rewards.grant(p);
    for (let i = 0; i < 8; i++) Room.puff('p_spark', g.x + 6, g.y - 8, { vx: (Math.random() - 0.5) * 30, vy: -14 - Math.random() * 10, grav: 20, max: 1 });
    UI.prizeModal(p, I18n.s("u_aa3f01d20cb5")); UI.hud(true); this.save(); saveSoon();
  },
  // ---------- timer ----------
  T() { return this.S.timer; },
  modeLen(m) { const t = this.T(); return (m === 'focus' ? t.focus : m === 'short' ? t.short : t.long) * 60; },
  setMode(m) { const t = this.T(); t.mode = m; t.running = false; t.remain = this.modeLen(m); t.credited = 0; this.afterTimer(); },
  start() {
    const t = this.T(); if (t.running) return; if (t.remain <= 0) t.remain = this.modeLen(t.mode);
    const fresh = t.mode === 'focus' && !t.credited && t.remain >= this.modeLen('focus') - 1;
    t.endsAt = Date.now() + t.remain * 1000; t.running = true;
    if (fresh && typeof Ritual !== 'undefined') Ritual.start();
    const task = t.mode === 'focus' && this.S.todos.find(x => String(x.id) === String(this.S.focusTask) && !x.done);
    if (task && this.avatar) this.bubble(this.avatar, I18n.s("u_f553191e7ce5") + task.t.slice(0, 18), 3);
    if (t.mode === 'focus' && this.S.settings.autoMusic && !Music.playing && (this.S.music.list.length || Lib.tracks.length)) Music.toggle(true);
    this.afterTimer();
  },
  pause() { const t = this.T(); if (!t.running) return; t.remain = Math.max(0, Math.round((t.endsAt - Date.now()) / 1000)); t.running = false; this.afterTimer(); },
  resetTimer() { const t = this.T(); t.running = false; t.remain = this.modeLen(t.mode); t.credited = 0; this.afterTimer(); },
  skip() { const t = this.T(); t.running = false; this.complete(true); },
  afterTimer() { UI.refresh('timer'); UI.hud(true); Cowork.push(); this.save(); },
  tickTimer() {
    const t = this.T(); if (!t.running) return;
    const remain = Math.max(0, (t.endsAt - Date.now()) / 1000); t.remain = Math.ceil(remain);
    if (t.mode === 'focus') {
      const elapsed = this.modeLen('focus') - remain; const whole = Math.floor(elapsed / 60);
      let gained = 0; while (t.credited < whole && t.credited < t.focus) { t.credited++; gained++; this.S.stats.focusMin++; }
      if (gained) { this.reward(gained * 2, gained * 4, 'focus', 'focus'); Life.track('focusMin', gained); Social.addFocus(gained); this.save(); }
    }
    if (remain <= 0) this.complete(false);
  },
  complete(skipped) {
    const t = this.T(); t.running = false;
    if (t.mode === 'focus') {
      if (!skipped) {
        t.round++; this.S.stats.sessions++;
        const B = this.S.life.buff; let bonus = Math.round(t.focus * 0.4), bxp = Math.round(t.focus * 0.6), why = [];
        if (B.coin) { bonus += Math.round(t.focus * 2 * 0.3); delete B.coin; why.push(I18n.s("u_f45668769e16")); }
        if (B.xp) { bxp += Math.round(t.focus * 4 * 0.3); delete B.xp; why.push(I18n.s("u_720ec669f15b")); }
        bonus = this.reward(bonus, bxp, 'done', 'focus');
        if (typeof Ritual !== 'undefined') Ritual.end({ mins: t.focus, bonus, bxp, why });
        else UI.toast(I18n.s("u_ec6d0b75e668", [bonus, bxp]) + (why.length ? I18n.s("u_356db9d72650", [why.join('、')]) : ''), 'i_tomato', 4);
        if (Math.random() < 0.45) setTimeout(() => Life.addNeed(Math.random() < 0.5 ? 'ava_sleepy' : 'ava_hungry'), 5000);
        if (this.avatar && typeof Ritual === 'undefined') { this.avatar.happy = 3; this.avatar.hop = 0.45; Game.bubble(this.avatar, I18n.s("u_c0b7a1dad8f6"), 3); }
        UI.flashTitle(I18n.s("u_d32dbbb08fdd"));
      }
      const next = t.round > 0 && t.round % 4 === 0 ? 'long' : 'short';
      t.mode = next; t.remain = this.modeLen(next); t.credited = 0;
      if (!skipped && this.S.settings.autoBreak) { t.endsAt = Date.now() + t.remain * 1000; t.running = true; }
    } else {
      if (!skipped) { UI.toast(I18n.s("u_f63798269722"), 'i_bell', 4); UI.flashTitle(I18n.s("u_754f16d16a18")); }
      t.mode = 'focus'; t.remain = this.modeLen('focus'); t.credited = 0;
    }
    this.afterTimer();
  },
  // ---------- shop & storage ----------
  buy(kind, id) {
    if (kind === 'pet') return Pets.adopt(id);
    const S = this.S; let d, price;
    if (kind === 'item') d = ITEMS[id]; else if (kind === 'wp') d = WALLPAPERS[id]; else if (kind === 'fl') d = FLOORS[id]; else if (kind === 'view') d = VIEWS[id]; else d = PETS[id];
    const cat = kind; price = Rewards.price(d.price, cat);
    if (S.lvl < d.lvl) return UI.toast(I18n.s("u_490cb58ce666", [d.lvl]), 'i_star');
    if (S.coins < price) return UI.toast(I18n.s("u_55ac75b47b82", [price - S.coins]), 'i_coin');
    S.coins -= price; Rewards.consume(d.price, cat, d.n);
    if (kind === 'item') { S.inv[id] = (S.inv[id] || 0) + 1; UI.toast(I18n.s("u_da6f656c455b", [d.n]), 'i_box', 3.2, { label: I18n.s("u_6a1f209d5ec4"), fn: () => this.place(id) }); }
    else if (kind === 'wp') { S.ownWP.push(id); this.applyWP(id); UI.toast(I18n.s("u_f2b2137b339a", [d.n]), 'i_wall'); }
    else if (kind === 'fl') { S.ownFL.push(id); this.applyFL(id); UI.toast(I18n.s("u_861b207a1c58", [d.n]), 'i_floor'); }
    else if (kind === 'view') { S.ownViews.push(id); this.applyView(id); UI.toast(I18n.s("u_2db8b4bf2668", [d.n]), 'i_view'); }
    Life.track('buy', 1, { kind, id });
    UI.hud(true); UI.refresh('shop'); UI.refresh('storage'); UI.refresh('pet'); this.save(); saveSoon();
  },
  applyWP(id) { this.S.wp = id; Room.buildBg(this.S.wp, this.S.fl); UI.refresh('storage'); this.save(); },
  applyFL(id) { this.S.fl = id; Room.buildBg(this.S.wp, this.S.fl); UI.refresh('storage'); this.save(); },
  setPet(id) { const p = Pets.list().find(x => x.sp === id); if (p) Pets.select(p.id); },
  place(id) {
    const S = this.S; if (!S.inv[id]) return; const d = ITEMS[id];
    S.inv[id]--; if (!S.inv[id]) delete S.inv[id];
    const it = { uid: S.nextUid++, k: id, x: 0, y: 0 }; if (d.toggle) it.on = true; S.items.push(it); Room.indexItems();
    const cv = Room.itemCanvas(it);
    if (d.layer === 'wall') { const [x, y] = freeWallSpot(cv.width, cv.height); it.x = x; it.y = y; Room.clampItem(it); }
    else if (d.layer === 'decor') {
      const surf = S.items.filter(o => o !== it && o.p == null && ITEMS[o.k].surface).map(o => Room.surfaceOf(o));
      const s = surf.find(s => s.x1 - s.x0 > cv.width + 2) || null;
      if (s) { it.x = Math.round(s.x0 + Math.random() * (s.x1 - s.x0 - cv.width)); it.y = s.y - cv.height + 1; Room.settleDecor(it); }
      else { const [x, y] = freeFloorSpot(cv.width, 10); it.x = Math.round(x - cv.width / 2); it.y = Math.round(y - cv.height); Room.clampItem(it); }
    } else if (d.layer === 'rug') { const [x, y] = freeFloorSpot(cv.width * 0.6, 6); it.x = Math.round(x - cv.width / 2); it.y = Math.round(y - cv.height / 2); Room.clampItem(it); }
    else { const [x, y] = freeFloorSpot(cv.width, 12); it.x = Math.round(x - cv.width / 2); it.y = Math.round(y - cv.height); Room.clampItem(it); }
    UI.setEdit(true); Room.sel = it; UI.editToolbar(); UI.refresh('storage');
    for (const n of this.S.life.needs) if (n.type === 'arrange') n.prog = 1;
    Life.track('place', 1); if (typeof PetAI !== 'undefined') PetAI.noticePlaced(it); this.save();
    UI.closeWin('storage'); UI.closeWin('shop');
  },
  storeItem(it) {
    const S = this.S; const kids = S.items.filter(o => o.p === it.uid);
    for (const o of [it, ...kids]) { S.inv[o.k] = (S.inv[o.k] || 0) + 1; }
    // food still in a bowl goes back to the bag (servings already started are finished off by nobody, so only whole ones return)
    let back = 0; if (it.bq) for (const q of it.bq) if (PET_FOODS[q.k] && q.left >= PET_FOODS[q.k].hunger - 0.5) { Life.give(q.k, 1); back++; }
    S.items = S.items.filter(o => o !== it && !kids.includes(o)); Room.state = S; Room.indexItems();
    if (Room.sel === it) Room.sel = null;
    UI.editToolbar(); UI.refresh('storage'); this.save();
    // the storage box only counts items, so a stored bowl forgets its owner
    const whose = it.pet != null && Pets.get(it.pet) ? I18n.s("u_21429005030f", [Pets.get(it.pet).name]) : '';
    UI.toast((kids.length ? I18n.s("u_334b895dcff0", [ITEMS[it.k].n]) : I18n.s("u_9c95a655cf85", [whose ? whose + ITEMS[it.k].n : '「' + ITEMS[it.k].n + '」'])) + (back ? I18n.s("u_d2bd17261abc", [back]) : '') + (whose ? I18n.s("u_6b5c27c52ed0") : ''), 'i_box', whose ? 3.6 : 2.4);
  },
  interact(it) {
    const d = ITEMS[it.k], A = this.avatar; const cv = Room.itemCanvas(it); const cx = it.x + cv.width / 2;
    it.shake = 0.25;
    const nd = Life.needOf('item', it.uid); if (nd && NEED_DEFS[nd.type].item) { UI.needCard(nd.id); return; }
    if (d.act && Fun[d.act]) return Fun[d.act](it, d, cx);
    if (it.k === 'guestbook') return UI.openFriends('guest');
    if (d.bowl) { const o = Pets.bowlOwner(it); if (o) Pets.Z.sel = o.id; UI.petBowl = it.uid; UI.petBowlPet = Pets.Z.sel; UI.petTab = 'care'; UI.openWin('pet'); UI.refresh('pet'); return; }
    if (d.toggle) { it.on = !it.on; Room.puff('p_spark', cx - 1, it.y - 2, { vy: -6, max: 0.7 }); this.save(); return; }
    if (d.window) { it.closed = !it.closed; this.save(); return; }
    if (d.bed) { if (this.focusing()) return this.bubbleAt(cx, it.y, I18n.s("u_e1c0165e548d")); A.stand(); A.goSleep(it); return; }
    if (d.seat) { if (this.focusing()) return this.bubbleAt(cx, it.y, I18n.s("u_829866099f13")); A.stand(); const [w, h] = itemSize(it); const sx = it.flip ? w - d.seat.x : d.seat.x; A.state = 'walk'; A.walkTo(it.x + sx, it.y + h + 3, () => { if (!Room.uidMap[it.uid]) { A.state = 'idle'; return; } A.state = 'sit'; A.seat = it; A.timer = 12; }); return; }
    if (d.desk || d.chair) { UI.openWin('timer'); return; }
    const r = d.react;
    if (r === 'water') return Fun.water(it, d, cx);
    if (r === 'word') return Fun.word(it, d, cx);
    if (r === 'rustle') { for (let i = 0; i < 3; i++) Room.puff('p_leaf', cx + (Math.random() - 0.5) * cv.width * 0.6, it.y + 4, { vx: (Math.random() - 0.5) * 14, vy: -6, grav: 14, wob: 8, max: 1.4 }); return; }
    if (r === 'notes') { for (let i = 0; i < 3; i++) Room.puff('p_note', cx - 2 + i * 3, it.y - 2, { vx: (i - 1) * 6, vy: -10 - i * 2, wob: 10, max: 1.8 }); return; }
    if (r === 'bubbles') { for (let i = 0; i < 4; i++) Room.puff('p_bubble', cx - 3 + Math.random() * 6, it.y + 3, { vx: 0, vy: -6 - Math.random() * 4, wob: 6, max: 1.2 }); return; }
    if (r === 'hearts') { Room.puff('p_heart', cx - 2, it.y - 3, { vy: -9 }); return; }
    if (r === 'time') { const n = new Date(); return this.bubbleAt(cx, it.y, I18n.s("u_9f987a17389a", [String(n.getHours()).padStart(2, '0'), String(n.getMinutes()).padStart(2, '0')])); }
    if (r === 'date') { const n = new Date(); return this.bubbleAt(cx, it.y, I18n.s("u_e20ffbdcb4b5", [n.getMonth() + 1, n.getDate(), I18n.s("u_006148fb6253")[n.getDay()]])); }
    if (r === 'spin') { Room.puff('p_spark', cx, it.y, { vy: -8 }); return; }
    if (d.steam) { for (let i = 0; i < 3; i++) Room.puff('p_steam', cx - 1, it.y - 2, { vy: -6 - i * 2, vx: (Math.random() - 0.5) * 3, max: 1.4, alpha: 0.7 }); return; }
  },
  // ---------- todos ----------
  uid(list) { return Math.max(Date.now(), ...list.map(x => (+x.id || 0) + 1)); },
  addTodo(t) { t = t.trim().slice(0, 140); if (!t) return; const S = this.S; S.todos = S.todos.filter(x => !x.ex); S.todos.unshift({ id: this.uid(S.todos), t, done: false }); if (S.todos.length > 100) S.todos.length = 100; UI.refresh('todo'); UI.refresh('timer'); this.save(); },
  toggleTodo(id) {
    const S = this.S, td = S.todos.find(x => x.id === id); if (!td) return; td.done = !td.done;
    if (td.done && !td.paid && !td.ex) {
      const today = gameDate().toDateString(); if (S.stats.todoDay !== today) { S.stats.todoDay = today; S.stats.todoToday = 0; }
      td.paid = true; S.stats.todos++;
      if (S.stats.todoToday < 15) { S.stats.todoToday++; this.reward(3, 5, 'todo', 'todo'); }
      Life.track('todo', 1);
      if (this.avatar) this.avatar.happy = 1.5;
    }
    UI.refresh('todo'); UI.refresh('timer'); this.save();
  },
  delTodo(id) { this.S.todos = this.S.todos.filter(x => x.id !== id); UI.refresh('todo'); UI.refresh('timer'); this.save(); },
  // ---------- memos ----------
  addMemo() { const S = this.S; if (S.memos.length >= 20) return UI.toast(I18n.s("u_0862de6c5cf5")); S.memos.unshift({ id: this.uid(S.memos), text: '', color: ['butter', 'rose', 'mint', 'sky', 'lilac'][S.memos.length % 5], pin: false, x: 60 + (S.memos.length % 5) * 24, y: 110 + (S.memos.length % 5) * 18 }); UI.refresh('memo'); this.save(); },
  // ---------- bubbles ----------
  bubble(actor, text, secs = 2) { UI.bubble({ actor }, text, secs); },
  bubbleAt(x, y, text, secs = 2.2) { UI.bubble({ x, y }, text, secs); },
  // ---------- loop ----------
  frameStep(key, fn) {
    try { return fn(); } catch (error) {
      const seen = this._frameErrors || (this._frameErrors = {}), now = Date.now();
      if (!seen[key] || now - seen[key] > 10000) { seen[key] = now; console.error('[room frame: ' + key + ']', error); }
    }
  },
  frame(ts) {
    requestAnimationFrame(t => this.frame(t));
    const now = ts / 1000; const dt = Math.min(0.05, Math.max(0, now - (this._last || now))); this._last = now;
    if (now - this.lastEnv > 1) { this.lastEnv = now; this.frameStep('environment', () => Room.computeEnv(this.S.settings)); }
    this.frameStep('timer', () => this.tickTimer());
    if (!document.hidden) { this.passiveAcc += dt; if (this.passiveAcc > 300) { this.passiveAcc = 0; this.reward(1 + Math.floor(Life.comfortLv() / 2), 0, 'raw', 'idle'); this.save(); } }
    this.frameStep('life', () => Life.tick(dt));
    for (const a of Room.actors) this.frameStep('actor:' + (a.pid || a.kind || a.constructor.name), () => a.update(dt));
    for (const g of this.S.gifts) if (g.drop == null) g.drop = 0;
    this.frameStep('render', () => Room.render(dt));
    this.frameStep('overlay', () => UI.tickOverlay(dt));
    if (now - this.lastHud > 0.25) { this.lastHud = now; this.frameStep('hud', () => UI.hud()); }
  },
};

// ---------- co-working via live presence ----------
const Cowork = {
  room: null, status: 'loading', peers: [], connected: false,
  async init() {
    try {
      const cl = window.claude; if (!cl || !cl.use) { this.status = 'off'; UI.refresh('cowork'); return; }
      const room = await cl.use('room'); if (!room) { this.status = 'off'; UI.refresh('cowork'); return; }
      this.room = room; this.status = 'on';
      room.onConnection(c => { this.connected = c; UI.refresh('cowork'); }, () => { this.status = 'off'; this.room = null; this.clear(); UI.refresh('cowork'); });
      room.onPeers(ch => this.sync(ch.peers), () => { });
      this.push(); UI.refresh('cowork');
    } catch (e) { this.status = 'off'; UI.refresh('cowork'); }
  },
  presenceObj() {
    const S = Game.S, t = S.timer, a = S.avatar;
    const st = t.running ? (t.mode === 'focus' ? 'focus' : 'break') : 'idle';
    const o = { nick: (a.name || '').slice(0, 16), ava: sanitizeAvatar(a), st, end: t.running ? t.endsAt : 0, lvl: S.lvl, pet: S.pet };
    if (S.say && Date.now() - S.say.ts < 20000) o.say = S.say; else o.say = null;
    return o;
  },
  push() { if (!this.room) return; this.room.presence(this.presenceObj()).catch(() => { }); },
  sync(peers) {
    const seen = new Set(); this.peers = [];
    for (const p of peers) {
      if (p.isMe || p.kind !== 'viewer') continue;
      this.peers.push(p); if (seen.size >= 6) continue; seen.add(p.peer);
      let v = Game.visitors[p.peer];
      if (!v) { v = Game.visitors[p.peer] = new Visitor(p); Room.actors.push(v); }
      else v.applyPresence(p.presence);
    }
    for (const k in Game.visitors) if (!seen.has(k)) { const v = Game.visitors[k]; Room.actors = Room.actors.filter(a => a !== v); delete Game.visitors[k]; UI.dropTag(v); }
    UI.refresh('cowork');
  },
  clear() { for (const k in Game.visitors) { const v = Game.visitors[k]; Room.actors = Room.actors.filter(a => a !== v); UI.dropTag(v); } Game.visitors = {}; this.peers = []; },
  say(text) {
    text = String(text || '').replace(/[\u0000-\u001f​-‏‪-‮⁠-⁤﻿]/g, '').trim().slice(0, 60); if (!text) return;
    Game.S.say = { t: text, ts: Date.now() }; Game.bubble(Game.avatar, text, 4); this.push();
  },
};

// ---------- input on the room canvas ----------
function setupInput(cv) {
  const toRoom = (e) => { const r = cv.getBoundingClientRect(), pt=[(e.clientX-r.left)/r.width*RW,(e.clientY-r.top)/r.height*RH]; return typeof PurrHands !== 'undefined' ? PurrHands.roomPoint(e,pt) : pt; };
  let down = null;
  cv.addEventListener('pointerdown', e => {
    const [x, y] = toRoom(e);
    if (Room.edit) {
      const h = Room.hit(x, y, { itemsOnly: true });
      // on a touch screen what you drag floats a little above the finger so you can see where it goes
      if (h && h.kind === 'item') { const it = h.it, lift = e.pointerType === 'touch' ? 10 : 0; Room.sel = it; Room.drag = { it, ox: x - it.x, oy: y - it.y + lift, sx: x, sy: y, moved: false }; cv.setPointerCapture(e.pointerId); }
      else Room.sel = null;
      UI.editToolbar(); e.preventDefault(); return;
    }
    // holding food, a brush or a toy: the click is used on the pet / the floor
    if (PetPlay.held) { cv.setPointerCapture(e.pointerId); PetPlay.move(x,y); const r=cv.getBoundingClientRect();PetPlay.down(x,y,[(e.clientX-r.left)/r.width*RW,(e.clientY-r.top)/r.height*RH]); down = null; e.preventDefault(); return; }
    down = { x, y, t: performance.now() };
  });
  cv.addEventListener('pointermove', e => {
    const [x, y] = toRoom(e);
    if (Room.edit && Room.drag) {
      const d = Room.drag, it = d.it, def = ITEMS[it.k];
      if (!d.moved && Math.hypot(x - d.sx, y - d.sy) > 1.5) { d.moved = true; if (it.p != null) { delete it.p; delete it.dx; delete it.dy; } UI.editToolbar(true); }
      if (!d.moved) return;
      it.x = Math.round(x - d.ox); it.y = Math.round(y - d.oy);
      if (def.layer === 'decor') { d.snap = Room.findSurface(it); if (!d.snap) Room.clampItem(it); }
      else Room.clampItem(it);
      return;
    }
    if (Room.edit) { const h = Room.hit(x, y, { itemsOnly: true }); Room.hover = h ? h.it : null; cv.style.cursor = h ? 'grab' : 'default'; return; }
    if (PetPlay.held) { PetPlay.move(x, y); UI.hoverIt = null; return; }
    const h = Life.hitBubble(x, y) || Room.hit(x, y); cv.style.cursor = h || (typeof Feel !== 'undefined' && Feel.hitPlane(x, y)) ? 'pointer' : 'default';
    UI.hoverIt = h && h.kind === 'item' ? h.it : null;
  });
  const end = (e) => {
    if (PetPlay.held || PetPlay.brushing) { PetPlay.up(); down = null; return; }
    if (Room.edit && Room.drag) {
      const d = Room.drag; if (d.moved) { const it = d.it; if (ITEMS[it.k].layer === 'decor') Room.settleDecor(it); else Room.clampItem(it); Room.indexItems(); Life.track('move', 1); Game.save(); }
      Room.drag = null; UI.editToolbar(); return;
    }
    if (UI.lpDone) { UI.lpDone = false; down = null; return; }   // a long press on the phone only shows what it is
    if (!down || Room.edit) return; const [x, y] = toRoom(e); const moved = Math.hypot(x - down.x, y - down.y) > 3; down = null; if (moved) return;
    const sm = typeof Social !== 'undefined' && Social.hitMark(x, y); if (sm) { Social.readMark(sm); return; }
    if (typeof Feel !== 'undefined' && Feel.hitPlane(x, y)) { Feel.openPlane(); return; }
    const nb = Life.hitBubble(x, y); if (nb) { UI.needCard(nb.id); return; }
    const h = Room.hit(x, y); if (!h) return;
    if (h.kind === 'actor') {
      const isPet = h.a instanceof Pet, who = isPet ? 'pet' : h.a === Game.avatar ? 'avatar' : null, nd = who && Life.needOf(who, isPet ? h.a.pid : undefined);
      if (nd && NEED_DEFS[nd.type].item) { UI.needCard(nd.id); return; }
      h.a.poke();
    } else if (h.kind === 'gift') Game.openGift(h.g); else Game.interact(h.it);
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', () => { Room.drag = null; down = null; PetPlay.up(); });
  cv.addEventListener('pointerleave', () => { Room.hover = null; UI.hoverIt = null; PetPlay.leave(); });
  // right click puts down what you are holding
  cv.addEventListener('contextmenu', e => { if (PetPlay.held) { e.preventDefault(); PetPlay.drop(); } });
}

// ---------- boot ----------
function boot(data) {
  Game.load(data && data.S);
  Room.init(document.getElementById('room'));
  Room.state = Game.S; Room.indexItems();
  Room.buildBg(Game.S.wp, Game.S.fl); Room.computeEnv(Game.S.settings);
  Game.avatar = new Avatar(() => Game.S.avatar); Game.avatar.x = 112; Game.avatar.y = 148;
  Room.actors = [Game.avatar]; Game.pets = []; Pets.syncActors(); Merchant.spawn(); setInterval(() => Merchant.check(), 30000);
  UI.init();
  Music.init();
  Dev.init(); Life.ensureDaily(); Learn.ensureDaily(); UI.badges();
  setupInput(document.getElementById('room')); PetPlay.renderTray();
  Game.startRendering = () => { if (Game.renderingStarted) return; Game.renderingStarted = true; requestAnimationFrame(t => Game.frame(t)); };
  setInterval(() => { if (document.hidden && Game.renderingStarted) { Game.tickTimer(); UI.hud(); } }, 1000);
  Cloud.init(); Cowork.init();
  window.claude?.hot?.snapshot?.(() => ({ S: Game.S }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { Game.save(); Cloud.flush(); } });
  if (Game.outdated) UI.toast(I18n.s("u_91e380c5e20e"), 'i_cloud', 10, { label: I18n.s("u_5f451c71b46a"), fn: () => location.reload() });
  window.addEventListener('pagehide', () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(Game.S)); } catch (e) { } });
}
