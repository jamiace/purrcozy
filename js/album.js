/* ============================================================
   0.94.0 Purr Cozy: 成長相簿（每週「小窩週記」與每月「一起長大的日子」）
   企劃：成長回顧活動企劃 v1.2。

   記錄（存在玩家自己的存檔 Game.S.album，跟著雲端存檔同步；和匿名學習紀錄 learn-log 無關，關掉分享也照樣記）
   - ev   事件：第一次擺進房間的家具、學會把戲、新貓入住、貓咪升級、遊戲升級、程度測驗、挑戰賽週成績、跨日拼對達標
          事件靠「比對上次看到的狀態」產生（scan），所以不用改各個系統的程式；上線當天看到的一切當作基準，不補發舊事件。
   - w    每個字的拼字紀錄（只記日期，不記每次作答）：
          d 最後一個樣本日 · s 連續拼對起點 · a 首次跨日拼對達標日 · x 達標後又拼錯的日期 · e 第一次獨立拼錯日
          l 最近一次獨立拼字結果 · c 最近一次選擇題答對日
          一天只看當天第一次正式拼字機會；那一次用了提示（遮字母、排字母、Meow Typo 看答案）或剛在單字卡看過，當天不算樣本，
          重試不能補位。獨立拼錯重置起點；答對且距起點滿 7 個曆日（遊戲日）就達標。
   - st   每週、每月的統計：答題數、答對數、有玩的日子、獨立拼字（依單字級別 L1–L6）、因提示排除的題數。
   一週＝週一 06:00 到下週一 06:00（和每日任務、挑戰賽同一個「遊戲日」），一個月＝1 日 06:00 到下個月 1 日 06:00。

   發刊
   - 玩家在房間（沒有在答題、挑戰賽、拜訪、視窗全關）時，檢查上一週、上個月有沒有發過；沒有就當場算好，固定下來。
     每期一份：Firestore saves/{uid}/album/{w2026-12-21 | m2026-12}（訪客模式只存在本機）。同一期只會有一份，
     先讀雲端，已經有了（別的裝置先發）就直接用。
   - 照片：發刊時拍一張房間照（480×360 JPEG，約 30 KB），先存在本機 IndexedDB；Cloud Storage 開好之後自動上傳到
     album/{uid}/{照片}.jpg（UAT 在 env/uat/ 底下）。另外存一份房間配置，照片拿不到時用當時的配置畫出來（標明是配置圖）。
   - 每期保留 36 個月（從預定發刊時間＝期末 08:00 起算）；月刊用到的週照片保留到月刊到期。
   ============================================================ */
const ALBUM = { V: 1, CALC: 1, KEEP_M: 36, NOTICE_D: 30, CROSS_D: 7, MIN_CMP: 20, EV_KEEP_D: 120, PH_W: 480, PH_H: 360, PH_MAX: 100000 };

// ---------- dates: day numbers are game days (06:00 local) since 1970-01-01 ----------
const AlbumDate = {
  today() { return typeof Learn !== 'undefined' && Learn.dayNum ? Learn.dayNum() : Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000 - 6 * 3600e3) / 864e5); },
  date(dn) { return new Date(dn * 864e5); },                        // read with getUTC*
  ymd(dn) { const d = this.date(dn); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; },
  key(dn) { const [y, m, d] = this.ymd(dn); return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); },
  fromKey(k) { const [y, m, d] = String(k).split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d || 1) / 864e5); },
  wday(dn) { return this.date(dn).getUTCDay(); },
  weekStart(dn) { return dn - ((this.wday(dn) + 6) % 7); },
  monthStart(dn) { const [y, m] = this.ymd(dn); return Math.round(Date.UTC(y, m - 1, 1) / 864e5); },
  nextMonth(dn) { const [y, m] = this.ymd(dn); return Math.round(Date.UTC(y, m, 1) / 864e5); },
  wkey(dn) { return 'w' + this.key(this.weekStart(dn)); },
  mkey(dn) { const [y, m] = this.ymd(dn); return 'm' + y + '-' + String(m).padStart(2, '0'); },
  // a period from its key: { kind, from, to (exclusive) }
  period(key) {
    key = String(key).replace(/-t$/, '');
    if (key[0] === 'w') { const from = this.fromKey(key.slice(1)); return { kind: 'w', key, from, to: from + 7 }; }
    const from = this.fromKey(key.slice(1) + '-01'); return { kind: 'm', key, from, to: this.nextMonth(from) };
  },
  // scheduled publish time: 08:00 local on the period's end day; kept 36 calendar months from there
  pubTs(endDn) { const [y, m, d] = this.ymd(endDn); return new Date(y, m - 1, d, 8, 0, 0, 0).getTime(); },
  expTs(pubTs) { const d = new Date(pubTs); d.setMonth(d.getMonth() + ALBUM.KEEP_M); return d.getTime(); },
  md(dn) { const [, m, d] = this.ymd(dn); return m + '/' + d; },
};

// ---------- pure rules (unit-tested in tests/album.test.cjs) ----------
const AlbumRules = {
  /* One spelling sample of a word on day dn. kind: 'ok' | 'no' | 'hint' (first chance used a hint) | 'seen' (just saw the card).
     Only the day's first formal chance counts; returns { counted, achieved } */
  spell(W, word, dn, kind) {
    const r = W[word] || (W[word] = { d: 0, s: 0, a: 0, x: 0, e: 0, l: -1, c: 0 });
    if (r.d === dn) return { counted: false, achieved: false, dup: true };
    r.d = dn;
    if (kind === 'hint' || kind === 'seen') return { counted: false, achieved: false, hint: kind === 'hint' };
    let achieved = false;
    if (kind === 'no') {
      r.s = 0; r.l = 0; if (!r.e) r.e = dn;
      if (r.a && !r.x) r.x = dn;                                   // 達標後又拼錯：保留達標日，標記「後來又卡住了」
    } else {
      r.l = 1;
      if (!r.s) r.s = dn;
      else if (!r.a && dn - r.s >= ALBUM.CROSS_D) { r.a = dn; achieved = true; }
      else if (r.a && r.x && dn - r.s >= ALBUM.CROSS_D) { r.x = 0; r.s2 = dn; }   // 重新達標：不算新字，只取消「又卡住」
    }
    return { counted: true, achieved, ok: kind === 'ok' };
  },
  choice(W, word, dn, ok) { if (!ok) return; const r = W[word] || (W[word] = { d: 0, s: 0, a: 0, x: 0, e: 0, l: -1, c: 0 }); r.c = dn; },
  // words that first met the cross-day rule inside [from, to)
  crossIn(W, from, to) { const out = []; for (const w in W) { const r = W[w]; if (r.a >= from && r.a < to) out.push({ w, a: r.a, s: r.s, e: r.e, x: r.x }); } return out.sort((p, q) => p.a - q.a || (p.w < q.w ? -1 : 1)); },
  // 以前會卡住：曾獨立拼錯，之後在 [from,to) 首次達標，且到 asOf 為止沒有又拼錯
  stuckIn(W, from, to) { return this.crossIn(W, from, to).filter(r => r.e && r.e < r.s && !r.x); },
  // 還在練習：選擇題答得出來、最近的獨立拼字是錯的（最多 n 個，越近越前面）
  practicing(W, n = 3, from = 0) { const out = []; for (const w in W) { const r = W[w]; if (r.l === 0 && r.c && r.d >= from) out.push({ w, d: r.d, c: r.c }); } return out.sort((p, q) => q.d - p.d).slice(0, n); },
  // 同難度拼字比較：同級、獨立拼字；兩期都要 ≥ 20 題才給百分點
  compare(a, b) {
    const rows = [];
    for (const l of ['1', '2', '3', '4', '5', '6']) {
      const p = a && a[l], q = b && b[l]; if (!p && !q) continue;
      const row = { l: +l, prev: p ? { r: p[0], n: p[1] } : null, now: q ? { r: q[0], n: q[1] } : null, pts: null };
      if (p && q && p[1] >= ALBUM.MIN_CMP && q[1] >= ALBUM.MIN_CMP) row.pts = Math.round(q[0] / q[1] * 100) - Math.round(p[0] / p[1] * 100);
      rows.push(row);
    }
    return rows;
  },
  // weekly picks: which month does a pick belong to (by its event day)
  monthOfPick(pick) { return pick && pick.d ? AlbumDate.mkey(pick.d) : ''; },
  // apply a (re)pick of week W: returns { add: monthKey|null, remove: monthKey|null }
  repick(oldPick, newPick) {
    const om = this.monthOfPick(oldPick), nm = this.monthOfPick(newPick);
    if (oldPick && newPick && oldPick.ev === newPick.ev) return { add: null, remove: null };
    return { add: newPick ? nm : null, remove: oldPick ? om : null };
  },
  // merge one weekly pick into a month's pick list (dedupe by event id; keep the order picks were made)
  monthPicks(list, wk, pick) {
    const out = (list || []).filter(p => p.wk !== wk && !(pick && p.ev === pick.ev));
    if (pick) out.push(Object.assign({ wk }, pick));
    return out;
  },
  // the cards of a week: one per category, first events → personal bests → changes the child made
  CAT: { trick: 1, pet: 1, furn1: 1, contest1: 1, grade1: 1, word: 2, contest: 2, grade: 2, lvl: 2, petlv: 2, furn: 3, theme: 3 },
  pickCards(evs) {
    const byCat = { 1: null, 2: null, 3: null }, seen = new Set();
    const order = { trick: 0, pet: 1, furn1: 2, contest1: 3, grade1: 4, word: 0, contest: 1, grade: 2, petlv: 3, lvl: 4, furn: 0, theme: 1 };
    const sorted = evs.slice().sort((a, b) => (this.CAT[a.t] || 9) - (this.CAT[b.t] || 9) || (order[a.t] ?? 9) - (order[b.t] ?? 9) || a.d - b.d);
    for (const e of sorted) { const c = this.CAT[e.t]; if (!c || byCat[c] || seen.has(e.id)) continue; byCat[c] = e; seen.add(e.id); }
    return [byCat[1], byCat[2], byCat[3]].filter(Boolean);
  },
};

// ---------- tiny IndexedDB store: issues (cache of every issue) and photos ----------
const AlbumDB = {
  db: null,
  open() {
    if (this.db) return this.db;
    this.db = new Promise((ok, fail) => {
      if (typeof indexedDB === 'undefined') return fail(Error('no indexedDB'));
      const r = indexedDB.open('purr-album', 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('issues')) d.createObjectStore('issues'); if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos'); };
      r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
    }).catch(e => { console.warn('[album] idb', e); this.db = null; return null; });
    return this.db;
  },
  async tx(store, mode, fn) { const d = await this.open(); if (!d) return null; return new Promise((ok, fail) => { const t = d.transaction(store, mode), s = t.objectStore(store); let out; Promise.resolve(fn(s)).then(v => { out = v; }); t.oncomplete = () => ok(out); t.onerror = () => fail(t.error); t.onabort = () => fail(t.error); }).catch(e => { console.warn('[album] idb', e); return null; }); },
  req(r) { return new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); }); },
  get(store, k) { return this.tx(store, 'readonly', s => this.req(s.get(k))); },
  put(store, k, v) { return this.tx(store, 'readwrite', s => this.req(s.put(v, k))); },
  del(store, k) { return this.tx(store, 'readwrite', s => this.req(s.delete(k))); },
  all(store) { return this.tx(store, 'readonly', s => this.req(s.getAll())); },
  keys(store) { return this.tx(store, 'readonly', s => this.req(s.getAllKeys())); },
};

const Album = {
  busy: false, issues: {}, loaded: false, loading: null, lastCheck: 0, storageOk: null, urls: {}, unreadKeys: [],

  // ---------- state ----------
  owner() { const S = Game.S; return (typeof Cloud !== 'undefined' && Cloud.mode === 'firebase' && Cloud.user && Cloud.user.uid) || ''; },
  on() { return !!(Game.S && !Game.outdated && window.NOOK_ENV !== 'artifact' && !(typeof Visit !== 'undefined' && Visit.active)); },
  get A() {
    const S = Game.S; if (!S) return null;
    if (!S.album || S.album.v !== ALBUM.V) S.album = this.fresh(S);
    return S.album;
  },
  fresh(S) {
    const today = AlbumDate.today();
    // a brand-new save (nothing learned, never saved) moves in today; everyone else "starts recording" today
    const newbie = !S.savedAt || (S.lvl <= 1 && !Object.keys(S.vocab || {}).length);
    return { v: ALBUM.V, start: today, startTs: Date.now(), newbie, nid: 1, base: null, ev: [], w: {}, st: {}, pub: {}, ph: [], picks: {}, wish: null, wishes: [], quiz: { cur: null, sent: [] }, seen: {}, firstPub: '' };
  },
  // the "known" snapshot that scan() compares against
  snap(S) {
    const pets = (S.zoo && S.zoo.pets) || [], tr = {}, pl = {};
    for (const p of pets) { pl[p.id] = p.lv || 1; for (const t of (typeof TRICKS !== 'undefined' ? TRICKS : [])) if ((p.tricks[t.id] || 0) >= t.need) tr[p.id + ':' + t.id] = 1; }
    const k = {}; for (const it of S.items || []) k[it.k] = 1;
    const g = S.grade && S.grade.hist ? S.grade.hist : [], c = S.contest && S.contest.hist ? S.contest.hist : [];
    return { k, tr, pl, lvl: S.lvl || 1, gh: g.length ? g[g.length - 1].d : '', ghn: g.length, ch: c.length ? c[0].wk : '', th: (S.themes || []).slice() };
  },
  add(type, data, dn) {
    const A = this.A; const e = Object.assign({ id: 'e' + (A.nid++), t: type, d: dn == null ? AlbumDate.today() : dn, ts: Date.now() }, data); A.ev.push(e); return e;
  },
  // compare the save with the last snapshot and turn the differences into events
  scan() {
    if (!this.on() || this._scanning) return; this._scanning = true;
    try {
      const S = Game.S, A = this.A, now = this.snap(S), b = A.base;
      if (!b) { A.base = now; return; }
      const today = AlbumDate.today(), pets = (S.zoo && S.zoo.pets) || [];
      for (const k in now.k) if (!b.k[k] && ITEMS[k]) this.add(A.seen.furn ? 'furn' : 'furn1', { k, n: ITEMS[k].n }), A.seen.furn = 1;
      for (const p of pets) {
        if (!(p.id in b.pl)) this.add('pet', { pid: p.id, pn: p.name, sp: p.sp });
        else if ((p.lv || 1) > b.pl[p.id]) this.add('petlv', { pid: p.id, pn: p.name, sp: p.sp, lv: p.lv });
      }
      for (const key in now.tr) if (!b.tr[key]) { const [pid, tid] = key.split(':'), p = pets.find(x => String(x.id) === pid); if (p) { this.add('trick', { pid: p.id, pn: p.name, sp: p.sp, tid }); this.wishTrick(p.id, tid, today); } }
      if (now.lvl > b.lvl) this.add('lvl', { l: now.lvl });
      for (const th of now.th) if (!b.th.includes(th) && typeof THEMES !== 'undefined' && THEMES[th]) this.add('theme', { id: th, n: THEMES[th].n });
      if (now.gh && now.gh !== b.gh && S.grade) {
        const H = S.grade.hist, last = H[H.length - 1], prev = H.length > 1 ? H[H.length - 2] : null, g = Math.max(1, Math.min(12, Math.round(last.t)));
        this.add(prev ? 'grade' : 'grade1', { g, pg: prev ? Math.max(1, Math.min(12, Math.round(prev.t))) : 0, gd: last.d }, AlbumDate.fromKey(last.d));
      }
      if (now.ch && now.ch !== b.ch && S.contest) {
        const H = S.contest.hist, h = H[0], prev = H[1] || null, wd = AlbumDate.fromKey(h.wk.slice(1)) + 6;
        this.add(A.seen.contest ? 'contest' : 'contest1', { wk: h.wk, l: h.l, a: h.a, pl: prev ? prev.l : -1, pa: prev ? prev.a : -1, pwk: prev ? prev.wk : '' }, wd); A.seen.contest = 1;
      }
      A.base = now;
      // keep the journal short
      const cut = today - ALBUM.EV_KEEP_D; if (A.ev.length && A.ev[0].d < cut) A.ev = A.ev.filter(e => e.d >= cut);
    } catch (e) { console.warn('[album] scan', e); }
    finally { this._scanning = false; }
  },
  stat(dn) {
    const A = this.A, out = [];
    for (const k of [AlbumDate.wkey(dn), AlbumDate.mkey(dn)]) { const s = A.st[k] || (A.st[k] = { n: 0, r: 0, days: {}, sp: {}, hx: 0, sn: 0, sr: 0 }); out.push(s); }
    return out;
  },
  // one answered question (any learning window); spelling decides the cross-day rule
  answer(word, typed, ok, hint, seen) {
    if (!this.on() || !word) return;
    const dn = AlbumDate.today(), A = this.A, V = typeof VIDX !== 'undefined' && VIDX[word] != null ? VOCAB[VIDX[word]] : null, lvl = V ? String(V.t || 0) : '0';
    for (const s of this.stat(dn)) { s.n++; if (ok) s.r++; s.days[dn] = 1; }
    if (!typed) { AlbumRules.choice(A.w, word, dn, ok); return; }
    const res = AlbumRules.spell(A.w, word, dn, seen ? 'seen' : hint ? 'hint' : ok ? 'ok' : 'no');
    for (const s of this.stat(dn)) {
      if (res.hint) s.hx++;
      if (res.counted) { const c = s.sp[lvl] || (s.sp[lvl] = [0, 0]); c[1]++; if (res.ok) c[0]++; s.sn++; if (res.ok) s.sr++; }
    }
    if (res.achieved) this.add('word', { w: word });
  },
  dayActive() { if (!this.on()) return; const dn = AlbumDate.today(); for (const s of this.stat(dn)) s.days[dn] = 1; },

  // ---------- periods to publish ----------
  due() {
    const A = this.A, today = AlbumDate.today(), out = [];
    // up to 8 weeks and 3 months back, never before recording started
    let w = AlbumDate.weekStart(today) - 7;
    for (let i = 0; i < 8 && w + 7 > A.start; i++, w -= 7) { const k = 'w' + AlbumDate.key(w); if (!A.pub[k]) out.push(k); }
    let m = AlbumDate.monthStart(AlbumDate.monthStart(today) - 1);
    for (let i = 0; i < 3 && AlbumDate.nextMonth(m) > A.start; i++, m = AlbumDate.monthStart(m - 1)) { const k = AlbumDate.mkey(m); if (!A.pub[k]) out.push(k); }
    // oldest first so months can use their weeks' picks; the newest of each kind is announced
    return out.sort((a, b) => AlbumDate.period(a).to - AlbumDate.period(b).to || (a[0] === 'w' ? -1 : 1));
  },
  active(P) {
    const A = this.A, s = A.st[P.key];
    return (s && s.n > 0) || A.ev.some(e => e.d >= P.from && e.d < P.to);
  },
  // the room as a layout (always) and a photo (when the room canvas can be read)
  layout() { try { return typeof Social !== 'undefined' && Social.roomPreview ? Social.roomPreview() : { wp: Game.S.wp, fl: Game.S.fl, view: Game.S.view, items: Game.S.items.map(i => ({ uid: i.uid, k: i.k, x: i.x, y: i.y, p: i.p, dx: i.dx, dy: i.dy, flip: i.flip, on: i.on })) }; } catch (e) { return null; } },
  shoot() {
    try {
      const cv = document.getElementById('room'); if (!cv || !cv.width) return '';
      const c = document.createElement('canvas'); c.width = ALBUM.PH_W; c.height = ALBUM.PH_H; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.fillStyle = '#fff7ea'; x.fillRect(0, 0, c.width, c.height); x.drawImage(cv, 0, 0, c.width, c.height);
      for (const q of [.86, .78, .68, .56]) { const d = c.toDataURL('image/jpeg', q); if (d.length * .75 <= ALBUM.PH_MAX) return d; }
    } catch (e) { console.warn('[album] photo', e); }
    return '';
  },
  async photo(dn) {
    const A = this.A, data = this.shoot(); if (!data) return null;
    const id = 'p' + AlbumDate.key(dn).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 7);
    await AlbumDB.put('photos', id, data); this.urls[id] = data;
    const rec = { id, d: dn, ts: Date.now(), up: 0, exp: 0 }; A.ph.push(rec); if (A.ph.length > 400) A.ph = A.ph.slice(-400);
    this.upload(rec);
    return rec;
  },
  // the photo of the room at (about) day dn: the latest one taken on or before it, within a week
  photoAt(dn, maxGap = 7) { const A = this.A; let best = null; for (const p of A.ph) if (p.d <= dn && dn - p.d <= maxGap && (!best || p.d >= best.d)) best = p; return best; },

  build(P, ctx) {
    const A = this.A, S = Game.S, evs = A.ev.filter(e => e.d >= P.from && e.d < P.to), st = A.st[P.key] || { n: 0, r: 0, days: {}, sp: {}, hx: 0, sn: 0, sr: 0 };
    const pubTs = AlbumDate.pubTs(P.to), doc = {
      v: ALBUM.V, calc: ALBUM.CALC, key: P.key, kind: P.kind, from: AlbumDate.key(P.from), to: AlbumDate.key(P.to), pubTs, readTs: Date.now(), exp: AlbumDate.expTs(pubTs),
      app: (window.PURR_BUILD && PURR_BUILD.version) || '', since: '', newbie: !!A.newbie,
      ev: evs.map(e => Object.assign({}, e)), stats: { n: st.n, r: st.r, days: Object.keys(st.days).length, sp: st.sp, hx: st.hx, sn: st.sn, sr: st.sr },
      room: ctx.room || null, ph: ctx.ph ? [{ id: ctx.ph.id, d: ctx.ph.d, role: 'end' }] : [], pick: null, cover: null, mp: [], missing: [],
    };
    if (A.start > P.from) doc.since = AlbumDate.key(A.start);
    if (!ctx.ph) doc.missing.push('photo');
    if (P.kind === 'w') this.buildWeek(P, doc, evs);
    else this.buildMonth(P, doc, evs);
    return doc;
  },
  buildWeek(P, doc, evs) {
    const S = Game.S, A = this.A;
    doc.cards = AlbumRules.pickCards(evs).map(e => e.id);
    // 自己的紀錄：挑戰賽（同一套規則）優先，否則本週學習
    const h = S.contest && S.contest.hist ? S.contest.hist.find(x => x.wk === P.key) : null;
    if (h) { const i = S.contest.hist.indexOf(h), prev = S.contest.hist[i + 1] || null; doc.rec = { kind: 'contest', l: h.l, a: h.a, rank: h.rank || null, prev: prev ? { wk: prev.wk, l: prev.l, a: prev.a } : null }; }
    else doc.rec = { kind: 'learn', n: doc.stats.n, r: doc.stats.r, sn: doc.stats.sn, sr: doc.stats.sr, days: doc.stats.days, hx: doc.stats.hx };
    // wish: shown on the next weekly issues while it is open
    if (A.wish && A.wish.at < P.from) doc.wish = Object.assign({}, A.wish);
  },
  buildMonth(P, doc, evs) {
    const S = Game.S, A = this.A, W = A.w;
    // 1 room then / now
    const start = this.photoAt(P.from, 9) || A.ph.find(p => p.d >= P.from && p.d <= P.to) || null;
    if (start && (!doc.ph[0] || start.id !== doc.ph[0].id)) doc.ph.unshift({ id: start.id, d: start.d, role: 'start' });
    doc.furn = evs.filter(e => e.t === 'furn' || e.t === 'furn1').map(e => ({ k: e.k, n: e.n, d: e.d }));
    // 2 family
    const pets = (S.zoo && S.zoo.pets) || [];
    doc.pets = pets.map(p => ({ id: p.id, n: p.name, sp: p.sp, lv: p.lv || 1, at: p.at ? AlbumDate.today() - Math.round((Date.now() - p.at) / 864e5) : 0,
      isNew: evs.some(e => e.t === 'pet' && e.pid === p.id), tricks: evs.filter(e => e.t === 'trick' && e.pid === p.id).map(e => ({ tid: e.tid, d: e.d })) }));
    // 3 + 4 English
    const cross = AlbumRules.crossIn(W, P.from, P.to), stuck = AlbumRules.stuckIn(W, P.from, P.to);
    const prevKey = AlbumDate.mkey(P.from - 1), prev = A.st[prevKey];
    doc.eng = {
      cross: cross.map(r => ({ w: r.w, a: r.a, s: r.s, e: r.e, x: r.x })),
      stuck: stuck.slice(-12).map(r => ({ w: r.w, a: r.a, s: r.s, e: r.e })),
      practice: AlbumRules.practicing(W, 3, P.from - 30).map(r => ({ w: r.w, d: r.d })),
      cmp: AlbumRules.compare(prev ? prev.sp : null, doc.stats.sp), prevKey,
      grade: this.gradeInfo(P), months: this.monthSeries(P, 12),
    };
    // 5 the child's chosen moments: weekly picks whose events fall in this month
    for (const wk in A.picks) { const pk = A.picks[wk]; if (pk && AlbumRules.monthOfPick(pk) === P.key) doc.mp = AlbumRules.monthPicks(doc.mp, wk, pk); }
  },
  gradeInfo(P) {
    const g = Game.S.grade, H = (g && g.hist) || []; const inOrBefore = H.filter(x => AlbumDate.fromKey(x.d) < P.to);
    if (!inOrBefore.length) return null;
    const last = inOrBefore[inOrBefore.length - 1], prev = inOrBefore.length > 1 ? inOrBefore[inOrBefore.length - 2] : null, gn = t => Math.max(1, Math.min(12, Math.round(t)));
    return { d: last.d, g: gn(last.t), n: last.n, r: last.r, inMonth: AlbumDate.fromKey(last.d) >= P.from, prev: prev ? { d: prev.d, g: gn(prev.t), n: prev.n } : null };
  },
  monthSeries(P, n) {
    const A = this.A, out = []; let m = P.from;
    for (let i = 0; i < n; i++) { const k = AlbumDate.mkey(m), s = A.st[k]; out.unshift({ m: k, has: !!s, n: s ? s.n : 0, sn: s ? s.sn : 0, sr: s ? s.sr : 0, days: s ? Object.keys(s.days).length : 0, cross: AlbumRules.crossIn(A.w, m, AlbumDate.nextMonth(m)).length }); m = AlbumDate.monthStart(m - 1); if (AlbumDate.nextMonth(m) <= A.start) break; }
    return out;
  },

  // ---------- publishing ----------
  canNow() {
    if (!this.on() || Game.outdated) return false;
    if (typeof Learn !== 'undefined' && Learn.sess && Learn.sess.step !== 'result') return false;
    if (typeof CatsTypo !== 'undefined' && CatsTypo.active) return false;
    if (typeof Room !== 'undefined' && Room.edit) return false;
    if (typeof UI !== 'undefined' && UI.wins && Object.values(UI.wins).some(w => !w.el.hidden)) return false;
    if (document.hidden || document.body.classList.contains('purr-loading')) return false;
    if (typeof Cloud !== 'undefined' && ['choose', 'loading'].includes(Cloud.status)) return false;
    return true;
  },
  async check(force) {
    if (this.busy || (!force && !this.canNow())) return;
    if (!force && Date.now() - this.lastCheck < 60e3) return;
    this.lastCheck = Date.now(); this.busy = true;
    try {
      if (typeof Contest !== 'undefined') try { void Contest.Z; } catch (e) { }
      this.scan(); this.deliverQuiz();
      const due = this.due(); if (!due.length) return;
      const A = this.A, today = AlbumDate.today(), room = this.layout();
      let ph = null, fresh = [];
      for (const key of due) {
        const P = AlbumDate.period(key);
        if (!this.active(P)) { A.pub[key] = { none: 1, at: Date.now() }; continue; }
        const remote = await this.cloudGet(key);
        if (remote) { this.issues[key] = remote; await AlbumDB.put('issues', key, remote); A.pub[key] = { at: remote.pubTs || Date.now() }; continue; }
        // only the newest period gets today's photo; older (missed) ones say there was no photo
        const newest = due.filter(k => k[0] === key[0]).pop() === key;
        if (newest && !ph) ph = await this.photo(today);
        const doc = this.build(P, { room: newest ? room : null, ph: newest ? ph : null });
        if (!A.firstPub) { A.firstPub = key; doc.first = true; }
        await this.saveIssue(doc);
        A.pub[key] = { at: Date.now() }; if (newest) fresh.push(key);
      }
      this.prune(); Game.save();
      if (fresh.length) { this.unreadKeys = fresh; this.announce(fresh); }
    } catch (e) { console.warn('[album] publish', e); }
    finally { this.busy = false; }
  },
  prune() {
    const A = this.A, today = AlbumDate.today();
    for (const k of Object.keys(A.st)) { const P = AlbumDate.period(k); if (A.pub[k] && today - P.to > (k[0] === 'w' ? 21 : 400)) delete A.st[k]; }
    for (const k of Object.keys(A.picks)) if (today - AlbumDate.period(k).to > 400) delete A.picks[k];
  },
  announce(keys) {
    if (typeof UI === 'undefined') return;
    const m = keys.find(k => k[0] === 'm'), k = m || keys[keys.length - 1];
    UI.badges && UI.badges(); AlbumUI.badge();
    UI.toast(I18n.t(m ? 'al.newMonth' : 'al.newWeek'), 'i_book', 7, { label: I18n.t('al.open'), fn: () => AlbumUI.open(k) });
  },

  // ---------- storage: Firestore issue documents ----------
  store() { const c = typeof Cloud !== 'undefined' ? Cloud : null; return c && c.mode === 'firebase' && c.fb && c.user && c.fb.store ? c.fb.store : null; },
  path(key) { return 'saves/' + this.owner() + '/album/' + key; },
  async cloudGet(key) { const st = this.store(); if (!st) return null; try { return await st.get(this.path(key)); } catch (e) { console.warn('[album] get', e && e.code); return null; } },
  async saveIssue(doc) {
    this.issues[doc.key] = doc; await AlbumDB.put('issues', doc.key, doc);
    const st = this.store(); if (!st) return;
    try { await st.set(this.path(doc.key), Object.assign({}, doc, { upd: Date.now(), owner: this.owner() })); } catch (e) { console.warn('[album] save', e && e.code); doc.unsynced = 1; await AlbumDB.put('issues', doc.key, doc); }
  },
  // only the fields a child can change after publishing (picks, cover, month picks, reading position)
  async patch(key, fields) {
    const doc = this.issues[key]; if (!doc) return; Object.assign(doc, fields); await AlbumDB.put('issues', key, doc);
    const st = this.store(); if (!st) return;
    try { await st.update(this.path(key), Object.assign({}, fields, { upd: Date.now() })); } catch (e) { try { await st.set(this.path(key), Object.assign({}, doc, { upd: Date.now(), owner: this.owner() })); } catch (e2) { console.warn('[album] patch', e2 && e2.code); } }
  },
  async load(force) {
    if (this.loading && !force) return this.loading;
    this.loading = (async () => {
      const local = (await AlbumDB.all('issues')) || []; const mine = this.owner();
      for (const d of local) if (d && d.key && (!d.owner || !mine || d.owner === mine)) this.issues[d.key] = d;
      const st = this.store();
      if (st) {
        try {
          const rows = await st.list('saves/' + mine + '/album', 400);
          for (const r of rows) { const old = this.issues[r.id]; if (!old || (r.upd || 0) >= (old.upd || 0) || old.unsynced) { const d = Object.assign({}, r); delete d.id; this.issues[r.id] = d; await AlbumDB.put('issues', r.id, d); } }
          for (const k in this.issues) if (this.issues[k].unsynced) { const d = this.issues[k]; delete d.unsynced; await this.saveIssue(d); }
        } catch (e) { console.warn('[album] list', e && e.code); this.loadErr = true; }
      }
      await this.expire();
      this.loaded = true;
      return this.issues;
    })();
    return this.loading;
  },
  // ---------- 36 months ----------
  keepUntil(doc) { return doc.exp || AlbumDate.expTs(doc.pubTs || Date.now()); },
  photoUntil(id) {
    let t = 0; for (const k in this.issues) { const d = this.issues[k]; if ((d.ph || []).some(p => p.id === id) || (d.mp || []).some(p => p.ph === id) || (d.pick && d.pick.ph === id) || (d.cover && d.cover.ph === id)) t = Math.max(t, this.keepUntil(d)); }
    return t;
  },
  async expire() {
    const now = Date.now(), A = this.A; let gone = 0;
    for (const k of Object.keys(this.issues)) {
      const d = this.issues[k]; if (this.keepUntil(d) > now) continue;
      delete this.issues[k]; await AlbumDB.del('issues', k); gone++;
      const st = this.store(); if (st) try { await st.del(this.path(k)); } catch (e) { }
    }
    if (!A) return;
    // photos no issue still needs (and that are older than a week, so a fresh one is never dropped)
    const keepPh = [];
    for (const p of A.ph) { const until = this.photoUntil(p.id); if (until > now || AlbumDate.today() - p.d < 7) keepPh.push(p); else { await AlbumDB.del('photos', p.id); this.removeRemote(p); } }
    A.ph = keepPh;
    // the sticker question disappears with its photo
    A.quiz.sent = A.quiz.sent.filter(q => A.ph.some(p => p.id === q.ph));
    if (A.quiz.cur && !A.ph.some(p => p.id === A.quiz.cur.ph)) A.quiz.cur = null;
    if (gone) Game.save();
  },
  expiringSoon() { const now = Date.now(), lim = now + ALBUM.NOTICE_D * 864e5; return Object.values(this.issues).filter(d => this.keepUntil(d) > now && this.keepUntil(d) <= lim).sort((a, b) => this.keepUntil(a) - this.keepUntil(b)); },

  // ---------- photos: local copy + Cloud Storage when it is available ----------
  spath(id) { const env = window.PurrEnv && PurrEnv.env !== 'prod' ? 'env/' + PurrEnv.env + '/' : ''; return env + 'album/' + this.owner() + '/' + id + '.jpg'; },
  async sdk() {
    if (this._sdk) return this._sdk;
    const base = 'https://www.gstatic.com/firebasejs/' + (typeof FIREBASE_SDK === 'string' ? FIREBASE_SDK : '10.12.2') + '/';
    const [A, ST] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-storage.js')]);
    const app = A.getApps().find(a => a.name === '[DEFAULT]') || A.getApps()[0]; if (!app) throw Error('no app');
    return (this._sdk = { ST, s: ST.getStorage(app) });
  },
  async upload(rec) {
    if (!rec || rec.up || !this.owner() || this.storageOk === false) return;
    try {
      const data = this.urls[rec.id] || await AlbumDB.get('photos', rec.id); if (!data) return;
      const { ST, s } = await this.sdk();
      await ST.uploadString(ST.ref(s, this.spath(rec.id)), data, 'data_url', { contentType: 'image/jpeg', cacheControl: 'private, max-age=31536000' });
      rec.up = 1; this.storageOk = true; Game.save();
    } catch (e) { const c = e && e.code || ''; if (/bucket-not-found|unknown|project-not-found|404/.test(c + (e && e.message || ''))) this.storageOk = false; console.warn('[album] upload later', c); }
  },
  async uploadPending() { const A = this.A; if (!A || !this.owner()) return; for (const p of A.ph.filter(p => !p.up).slice(-12)) await this.upload(p); },
  async removeRemote(p) { if (!p.up || !this.owner()) return; try { const { ST, s } = await this.sdk(); await ST.deleteObject(ST.ref(s, this.spath(p.id))); } catch (e) { } },
  // a usable src for a photo id: memory → this device → Cloud Storage; null when it cannot be found
  async src(id) {
    if (!id) return null; if (this.urls[id]) return this.urls[id];
    const local = await AlbumDB.get('photos', id); if (local) return (this.urls[id] = local);
    if (!this.owner()) return null;
    // from the cloud: keep a copy on this device (also keeps share cards drawable: a data URL never taints a canvas)
    try {
      const { ST, s } = await this.sdk(), r = ST.ref(s, this.spath(id));
      try {
        const blob = await ST.getBlob(r), data = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
        AlbumDB.put('photos', id, data).catch(() => { }); return (this.urls[id] = data);
      } catch (e) { return (this.urls[id] = await ST.getDownloadURL(r)); }
    } catch (e) { return null; }
  },

  // ---------- picks (weekly), cover (monthly), cross-month picks ----------
  async pick(weekKey, pick) {
    const A = this.A, old = A.picks[weekKey] || null;
    if (pick) A.picks[weekKey] = pick; else delete A.picks[weekKey];
    await this.patch(weekKey, { pick: pick || null });
    const ch = AlbumRules.repick(old, pick);
    if (ch.remove && ch.remove !== ch.add && this.issues[ch.remove]) await this.patch(ch.remove, { mp: AlbumRules.monthPicks(this.issues[ch.remove].mp, weekKey, null) });
    if (ch.add && this.issues[ch.add] && Date.now() < this.keepUntil(this.issues[ch.add])) await this.patch(ch.add, { mp: AlbumRules.monthPicks(this.issues[ch.add].mp, weekKey, pick) });
    Game.save();
  },
  async setCover(monthKey, cover) { await this.patch(monthKey, { cover: cover || null }); },
  async readPos(key, pos) { const d = this.issues[key]; if (!d) return; d.pos = pos; d.seen = 1; await AlbumDB.put('issues', key, d); clearTimeout(this._rp); this._rp = setTimeout(() => this.patch(key, { pos, seen: 1 }), 1500); },
  unread() { return Object.values(this.issues).filter(d => !d.seen).sort((a, b) => b.pubTs - a.pubTs); },

  // ---------- 留給下個月的我 ----------
  setQuiz(q) { const A = this.A; A.quiz.cur = q ? Object.assign({ m: AlbumDate.mkey(AlbumDate.today()), at: Date.now() }, q) : null; Game.save(); },
  deliverQuiz() {
    const A = this.A; if (!A) return; const c = A.quiz.cur; if (!c) return;
    if (AlbumDate.mkey(AlbumDate.today()) !== c.m) { A.quiz.sent.push(Object.assign({}, c, { open: 0 })); A.quiz.sent = A.quiz.sent.slice(-40); A.quiz.cur = null; Game.save(); }
  },
  letters() { const A = this.A; return A ? A.quiz.sent.filter(q => !q.open) : []; },

  // ---------- 願望 ----------
  setWish(w) {
    const A = this.A, dn = AlbumDate.today();
    if (A.wish) A.wishes.push(Object.assign({}, A.wish, { end: dn, st: 'change' }));
    A.wish = w ? Object.assign({ id: 'w' + (A.nid++), at: dn, st: 'open', log: [] }, w) : null; A.wishes = A.wishes.slice(-20); Game.save();
  },
  wishState(st, ph) {
    const A = this.A, w = A.wish; if (!w) return; const dn = AlbumDate.today();
    w.log.push({ d: dn, st, ph: ph || null });
    if (st === 'done' || st === 'change') { A.wishes.push(Object.assign({}, w, { end: dn, st })); A.wishes = A.wishes.slice(-20); A.wish = null; }
    Game.save();
  },
  wishTrick(pid, tid, dn) { const A = this.A, w = A && A.wish; if (w && w.trick && w.trick.pid === pid && w.trick.tid === tid) { w.auto = dn; } },
};

/* ---------------- hooks: answers, Meow Typo, scans ---------------- */
(function () {
  if (typeof Game === 'undefined') return;
  // every save compares the state (cheap: a few hundred keys)
  const save = Game.save.bind(Game);
  Game.save = function () { if (Album.on() && Game.S && !Game.outdated) Album.scan(); return save(); };
  const replace = Game.replaceState.bind(Game);
  Game.replaceState = function (S) { const r = replace(S); Album.issues = {}; Album.loaded = false; Album.loading = null; return r; };

  if (typeof Learn !== 'undefined') {
    // words shown on a review card today: the quiz right after is not an independent chance for them
    const review = Learn.review.bind(Learn);
    Learn.review = function (knew) {
      const s = this.sess, i = s && s.step === 'review' ? s.words[s.ri] : null;
      try { if (i != null && VOCAB[i] && Album.on()) { const A = Album.A, dn = AlbumDate.today(); if (!A.seenDay || A.seenDay.d !== dn) A.seenDay = { d: dn, w: {} }; A.seenDay.w[VOCAB[i].w] = 1; } } catch (e) { }
      return review(knew);
    };
    const answer = Learn.answer.bind(Learn);
    Learn.answer = function (val) {
      const s = this.sess; if (!s || s.step !== 'quiz' || s.ans) return answer(val);
      const q = s.qs[s.qi], i = q && q.i, typed = !!q && (q.type === 'spell' || q.type === 'listenspell');
      const r = answer(val);
      try {
        if (s.ans && VOCAB[i] && s.kind !== 'grade') {
          const w = VOCAB[i].w, A = Album.A, dn = AlbumDate.today();
          const seen = !!(A && A.seenDay && A.seenDay.d === dn && A.seenDay.w[w]);
          const hint = typed && (!!q.arrange || (!q.noHint && !!q.hint));   // the usual first letter is part of the question; masked / arranged letters are a hint
          Album.answer(w, typed, !!s.ans.ok, hint, seen);
        }
      } catch (e) { console.warn('[album] answer', e); }
      return r;
    };
  }
  if (typeof CatsTypo !== 'undefined') {
    // Meow Typo: the first submit of each word decides; the cat marking letters or showing the answer first is a hint
    const T = CatsTypo, tag = s => s.at + ':' + (T.current() ? T.current().w : '');
    const submit = T.submit.bind(T);
    T.submit = function () {
      const s = this.session, open = !!(s && this.active && !s.answered), v = open ? T.current() : null, first = open && s._alb !== tag(s), cat = (this.catFlags || []).some(Boolean);
      const r = submit();
      try { if (v && first) { s._alb = s.at + ':' + v.w; Album.answer(v.w, true, !!s.answered && !s.revealed, cat, false); } } catch (e) { }
      return r;
    };
    const reveal = T.reveal.bind(T);
    T.reveal = function () { const s = this.session, v = s && this.active ? T.current() : null; try { if (v && s._alb !== tag(s)) { s._alb = s.at + ':' + v.w; Album.answer(v.w, true, false, true, false); } } catch (e) { } return reveal(); };
  }
  // check for a new issue after the room is shown, then every minute (only acts when the player is idle in the room)
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('load', () => setTimeout(() => { Album.dayActive(); Album.check(); Album.uploadPending(); }, 6000));
    setInterval(() => Album.check(), 30e3);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { Album.dayActive(); setTimeout(() => Album.check(), 3000); } });
  }
})();
