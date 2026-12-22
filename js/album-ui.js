/* ============================================================
   0.94.0 成長相簿：畫面（相簿首頁、每週週記、每月相簿 5 跨頁、看看英文進步、留給下個月的我、心願、紀念卡）
   美術先用遊戲現有的像素素材與介面樣式畫，全部集中在這個檔與下方的 CSS，之後可以整套換掉。
   ============================================================ */
const at = (k, a) => I18n.t('al.' + k, a);
const AlbumUI = {
  view: 'home', key: '', page: 0, family: false, sel: null, edit: null, cmp: [], open1: null, ready: false, hideAns: true,

  // ---------- entry ----------
  async open(key, page) {
    this.view = key ? 'issue' : 'home'; this.key = key || ''; this.page = page || 0;
    UI.openWin('album');
    if (!Album.loaded) { await Album.load(); UI.refresh('album'); }
    if (key) { const d = Album.issues[key]; if (d && !page && d.pos) this.page = Math.min(d.pos, this.pages(d).length - 1); UI.refresh('album'); }
  },
  go(view, key, page) { this.view = view; if (key != null) this.key = key; this.page = page || 0; UI.refresh('album'); const b = UI.wins.album && UI.wins.album.body; if (b) b.scrollTop = 0; },
  badge() {
    const n = Album.unreadKeys.length + Album.letters().length + (Album.loaded ? Album.unread().length : 0);
    const b = UI.dockBtns && UI.dockBtns.album; if (b) { let el = b.querySelector('.badge-dot'); if (!n) { if (el) el.remove(); } else { if (!el) { el = h('span', { class: 'badge-dot' }); b.append(el); } el.textContent = '!'; } }
    const wrap = document.querySelector('.room-wrap'); if (!wrap) return;
    let chip = wrap.querySelector('.al-roomchip');
    if (!n) { if (chip) chip.remove(); return; }
    if (!chip) { chip = h('button', { class: 'al-roomchip', 'aria-label': at('newChip'), title: at('newChip'), onclick: () => this.openLatest() }, h('span', { class: 'al-roomchip-ph' }), h('span', { class: 'al-roomchip-t', text: at('newChipShort') })); wrap.append(chip); }
  },
  openLatest() {
    const k = Album.unreadKeys.find(k => k[0] === 'm') || Album.unreadKeys[Album.unreadKeys.length - 1];
    Album.unreadKeys = []; this.badge();
    if (k) this.open(k); else this.open();
  },

  // ---------- small parts ----------
  md(dn) { const [, m, d] = AlbumDate.ymd(dn); return at('md', [m, d]); },
  mdKey(k) { return this.md(AlbumDate.fromKey(k)); },
  wd(dn) { return at('wd' + AlbumDate.wday(dn)); },
  title(d) {
    const P = AlbumDate.period(d.key);
    if (d.kind === 'm') { const [y, m] = AlbumDate.ymd(P.from); return at('monthT', [y, m]); }
    return at('weekT', [this.md(P.from), this.md(P.to - 1)]);
  },
  scale(cv, k, cls) { const c = h('canvas', { class: cls || 'al-pix' }); c.width = cv.width * k; c.height = cv.height * k; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(cv, 0, 0, c.width, c.height); return c; },
  pet(sp, k = 4, pose = 'sit') { try { const [kind, col] = String(sp || 'cat:ginger').split(':'); return this.scale(petCanvas(kind, col, pose, 0, false, null), k, 'al-pix al-pet'); } catch (e) { return h('span', { class: 'al-ph-empty', text: '🐾' }); } },
  item(k, s = 3) { try { if (!ITEMS[k]) return null; return this.scale(Room.itemCanvas({ k }), s, 'al-pix al-item'); } catch (e) { return null; } },
  icon(name, size) { try { return ico(name, size || 40); } catch (e) { return h('span'); } },
  // a photo: this device → cloud; or the room drawn again from the layout saved that day (labelled); or an honest empty frame
  photo(ref, doc, opts = {}) {
    const box = h('div', { class: 'al-photo' + (opts.cls ? ' ' + opts.cls : '') });
    const empty = () => { box.classList.add('empty'); box.replaceChildren(h('span', { class: 'al-photo-empty', text: opts.emptyText || at('noPhoto') })); };
    if (!ref || !ref.id) { if (doc && doc.room && opts.layout !== false) this.layoutInto(box, doc.room); else empty(); return box; }
    box.append(h('span', { class: 'al-photo-wait' }));
    Album.src(ref.id).then(src => {
      if (src) { const img = h('img', { src, alt: opts.alt || at('roomOn', [this.md(ref.d)]), draggable: 'false' }); box.replaceChildren(img); if (opts.onload) img.onload = () => opts.onload(img); }
      else if (doc && doc.room && opts.layout !== false) this.layoutInto(box, doc.room);
      else empty();
    });
    return box;
  },
  layoutInto(box, room) {
    try { const cv = roomCanvas(room, 2, { cls: 'al-pix' }); box.replaceChildren(cv, h('span', { class: 'al-photo-tag', text: at('redrawn') })); }
    catch (e) { box.classList.add('empty'); box.replaceChildren(h('span', { class: 'al-photo-empty', text: at('noPhoto') })); }
  },
  stamp(dn) { const [y, m, d] = AlbumDate.ymd(dn); return h('span', { class: 'al-stamp', 'aria-label': at('stamped', [m, d]) }, h('b', { text: m + '.' + d }), h('small', { text: String(y) })); },
  btn(label, fn, cls = '', icon, en) { return h('button', { class: 'chip ' + cls, 'data-en': en, type: 'button', onclick: fn }, icon ? this.icon(icon, 20) : null, label); },
  evText(e) {
    const T = (typeof TRICKS !== 'undefined' && TRICKS.find(x => x.id === e.tid)) || null;
    switch (e.t) {
      case 'trick': return at('evTrick', [this.wd(e.d), e.pn, T ? T.n : e.tid]);
      case 'pet': return at('evPet', [this.md(e.d), e.pn]);
      case 'petlv': return at('evPetLv', [e.pn, e.lv]);
      case 'furn1': case 'furn': return at('evFurn', [this.md(e.d), (ITEMS[e.k] && ITEMS[e.k].n) || e.n]);
      case 'word': return at('evWord', [e.w]);
      case 'lvl': return at('evLvl', [e.l]);
      case 'grade1': return at('evGrade1', [this.md(e.d), Placement.label(e.g)]);
      case 'grade': return at('evGrade', [this.md(e.d), Placement.label(e.g)]);
      case 'contest1': case 'contest': return at('evContest', [e.l]);
      case 'theme': return at('evTheme', [e.n]);
    }
    return '';
  },
  evVisual(e, doc, big) {
    const k = big ? 5 : 3;
    switch (e.t) {
      case 'trick': case 'pet': case 'petlv': return h('div', { class: 'al-vis al-vis-pet' }, this.pet(e.sp, big ? 6 : 4, e.t === 'trick' ? 'sit' : 'sit'));
      case 'furn1': case 'furn': { const v = this.item(e.k, big ? 4 : 2); return h('div', { class: 'al-vis al-vis-item' }, v || h('b', { text: e.n })); }
      case 'word': return h('div', { class: 'al-vis al-vis-word' }, h('b', { lang: 'en', text: e.w }), h('span', { text: I18n.meaning ? I18n.meaning(e.w) : '' }));
      case 'contest1': case 'contest': return h('div', { class: 'al-vis al-vis-badge' }, typeof CtArt !== 'undefined' ? CtArt.html(CtArt.crest(Math.max(1, e.l || 1), 'done', big ? 96 : 56)) : this.icon('i_crown', 56));
      case 'lvl': return h('div', { class: 'al-vis al-vis-badge' }, this.icon('i_star', big ? 80 : 48), h('b', { class: 'num', text: 'Lv.' + e.l }));
      case 'grade1': case 'grade': return h('div', { class: 'al-vis al-vis-badge' }, this.icon('i_learn', big ? 80 : 48), h('b', { text: Placement.label(e.g) }));
      case 'theme': return h('div', { class: 'al-vis al-vis-badge' }, this.icon('i_theme', big ? 80 : 48));
    }
    return h('div', { class: 'al-vis' });
  },

  // ---------- pages of an issue ----------
  pages(d) {
    if (d.kind === 'm') return ['room', 'family', 'words', 'eng', 'keep'];
    const out = [], ev = id => (d.ev || []).find(e => e.id === id);
    const cards = (d.cards || []).map(ev).filter(Boolean);
    if (cards.length) out.push('head');
    else if (d.stats && d.stats.n) out.push('learnHead');
    if ((d.rec && (d.rec.kind === 'contest' || d.rec.n)) && (cards.length || d.rec.kind === 'contest')) out.push('rec');
    if (d.wish) out.push('wish');
    out.push('keep');
    return out;
  },

  // ---------- window ----------
  render() {
    if (!Album.loaded) { Album.load().then(() => UI.refresh('album')); return [h('p', { class: 'hint center al-loading', text: at('loading') })]; }
    const d = Album.issues[this.key];
    if (this.view === 'issue' && d) return this.rIssue(d);
    if (this.view === 'eng' && d) return this.rEng(d);
    if (this.view === 'quiz' && this.edit) return this.rQuizEdit();
    if (this.view === 'letter' && this.open1) return this.rLetter(this.open1);
    if (this.view === 'wishNew' && this.edit) return this.rWishNew();
    if (this.view === 'compare') return this.rCompare();
    if (this.view === 'card' && d) return this.rCard(d);
    this.view = 'home'; return this.rHome();
  },
  head(title, sub, back) {
    return h('div', { class: 'al-head' },
      back ? h('button', { class: 'chip sm al-back', type: 'button', onclick: back }, this.icon('i_back', 18), at('back')) : null,
      h('div', { class: 'grow' }, h('h3', { class: 'al-h', text: title }), sub ? h('div', { class: 'hint', text: sub }) : null),
      this.family ? h('span', { class: 'al-family-tag', text: at('familyOn') }) : null);
  },

  // ---------- home ----------
  rHome() {
    const all = Object.values(Album.issues).filter(d => Date.now() < Album.keepUntil(d)).sort((a, b) => b.pubTs - a.pubTs || (a.kind === 'm' ? -1 : 1));
    const A = Album.A, out = [h('p', { class: 'hint al-homesub', text: at('homeSub', [all.length]) })];
    // letters from last month's me
    for (const q of Album.letters()) out.push(h('button', { class: 'al-letter-card', type: 'button', onclick: () => { this.open1 = q; this.go('letter'); } }, h('span', { class: 'al-env' }), h('span', { class: 'grow' }, h('b', { text: at('letterFrom') }), h('span', { class: 'hint', text: at('letterHint', [this.mdKey(q.d ? AlbumDate.key(q.d) : AlbumDate.key(AlbumDate.today()))]) }))));
    const soon = Album.expiringSoon(); if (soon.length) out.push(h('div', { class: 'al-note warn' }, h('b', { text: at('expSoon', [soon.length]) }), h('span', { class: 'hint', text: soon.map(d => this.title(d)).join('、') }), h('div', { class: 'row wrap' }, ...soon.slice(0, 3).map(d => this.btn(at('download1', [this.title(d)]), () => this.go('card', d.key), 'sm')))));
    if (A && A.wish) out.push(h('div', { class: 'al-note' }, h('b', { text: at('wishNow') }), h('span', { text: this.wishText(A.wish) }), h('span', { class: 'hint', text: at('wishSince', [this.md(A.wish.at)]) })));
    if (!all.length) {
      const next = AlbumDate.weekStart(AlbumDate.today()) + 7;
      out.push(h('div', { class: 'al-empty' }, h('div', { class: 'al-empty-book' }), h('b', { text: at('emptyT') }), h('p', { class: 'hint', text: at('emptyD', [this.md(next)]) })));
      if (Album.loadErr) out.push(h('p', { class: 'hint center', text: at('syncErr') }), this.btn(at('retry'), () => { Album.loading = null; Album.load(true).then(() => UI.refresh('album')); }, 'sm'));
      return out;
    }
    // the newest issue as a big cover; with a month and a week on the same day the month comes first, "看看上週" next to it
    const top = all[0], wk = all.find(d => d.kind === 'w');
    out.push(h('div', { class: 'al-latest' }, this.cover(top, true), h('div', { class: 'al-latest-t' }, h('span', { class: 'sub', text: at(top.kind === 'm' ? 'kindM' : 'kindW') }), h('b', { text: this.title(top) }), top.since ? h('span', { class: 'hint', text: at(top.newbie ? 'sinceNew' : 'since', [this.mdKey(top.since)]) }) : null,
      h('div', { class: 'row wrap' }, this.btn(at(top.seen ? 'reopen' : 'read'), () => this.open(top.key), 'primary', 'i_book'), top.kind === 'm' && wk && wk !== top ? this.btn(at('lastWeek'), () => this.open(wk.key), '') : null))));
    // shelves by year: 12 month covers; weeks of a month without its monthly issue yet are listed under it
    const byYear = {}; for (const d of all) { const [y] = AlbumDate.ymd(AlbumDate.period(d.key).from); (byYear[y] = byYear[y] || []).push(d); }
    for (const y of Object.keys(byYear).sort((a, b) => b - a)) {
      const grid = h('div', { class: 'al-shelf' });
      for (let m = 12; m >= 1; m--) {
        const mk = 'm' + y + '-' + String(m).padStart(2, '0'), md = Album.issues[mk], P = AlbumDate.period(mk);
        const weeks = all.filter(d => d.kind === 'w' && AlbumDate.mkey(AlbumDate.period(d.key).to - 1) === mk);
        const none = A && A.pub[mk] && A.pub[mk].none;
        if (!md && !weeks.length && !none) continue;
        grid.append(h('div', { class: 'al-tile' + (md ? '' : ' weeks') },
          h('button', { class: 'al-tile-cover', type: 'button', disabled: !md, onclick: () => md && this.open(mk), 'aria-label': at('monthT', [y, m]) }, md ? this.cover(md) : h('span', { class: 'al-tile-blank', text: none ? at('noneMonth') : at('inProgress') }), h('b', { class: 'al-tile-m', text: at('mShort', [m]) })),
          weeks.length ? h('div', { class: 'al-tile-weeks' }, ...weeks.sort((a, b) => a.pubTs - b.pubTs).map(w => h('button', { class: 'chip sm' + (w.seen ? '' : ' primary'), type: 'button', onclick: () => this.open(w.key) }, this.mdKey(w.from)))) : null));
      }
      out.push(h('div', { class: 'sub al-year', text: at('year', [y]) }), grid);
    }
    // ways back in time
    const first = all[all.length - 1], lastYear = Album.issues[AlbumDate.mkey(AlbumDate.monthStart(AlbumDate.monthStart(AlbumDate.today()) - 300))];
    out.push(h('div', { class: 'row wrap al-tools' },
      this.btn(first.first && first.newbie ? at('firstIssue') : at('earliest'), () => this.open(first.key), 'sm'),
      lastYear ? this.btn(at('lastYear'), () => this.open(lastYear.key), 'sm') : null,
      all.filter(d => d.kind === 'm').length >= 2 ? this.btn(at('compare'), () => { this.cmp = []; this.go('compare'); }, 'sm') : null,
      this.btn(this.family ? at('familyOff') : at('familyBtn'), () => { this.family = !this.family; UI.refresh('album'); }, 'sm')));
    out.push(h('p', { class: 'hint al-keep', text: at('keepNote') }));
    return out;
  },
  cover(d, big) {
    const c = d.cover || null, ph = c && c.ph ? { id: c.ph, d: c.d } : (d.ph || []).find(p => p.role === 'end') || (d.ph || [])[0];
    if (c && c.ev && !c.ph) { const e = (d.ev || []).find(x => x.id === c.ev) || (d.mp || []).find(x => x.ev === c.ev); if (e && e.t) return h('div', { class: 'al-cover' + (big ? ' big' : '') }, this.evVisual(e, d, big)); }
    return h('div', { class: 'al-cover' + (big ? ' big' : '') }, this.photo(ph, d, { emptyText: this.title(d) }));
  },

  // ---------- one issue ----------
  rIssue(d) {
    const pages = this.pages(d), i = Math.max(0, Math.min(pages.length - 1, this.page)), kind = pages[i];
    if (!d.seen || d.pos !== i) Album.readPos(d.key, i);
    if (Album.unreadKeys.includes(d.key)) { Album.unreadKeys = Album.unreadKeys.filter(k => k !== d.key); this.badge(); }
    const P = AlbumDate.period(d.key);
    const sub = d.since ? at(d.newbie ? 'sinceNewTo' : 'sinceTo', [this.mdKey(d.since), this.md(P.to - 1)]) : at(d.kind === 'm' ? 'kindM' : 'kindW');
    const stage = h('div', { class: 'al-stage', tabindex: '0', 'aria-roledescription': at('pager'), 'aria-label': at('pageOf', [i + 1, pages.length]) });
    stage.append(this['p_' + kind](d));
    this.swipe(stage, dir => this.turn(d, dir));
    stage.addEventListener('keydown', e => { if (e.key === 'ArrowRight') this.turn(d, 1); if (e.key === 'ArrowLeft') this.turn(d, -1); });
    const dots = h('div', { class: 'al-dots', role: 'tablist' }, ...pages.map((p, j) => h('button', { class: 'al-dot' + (j === i ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(j === i), 'aria-label': at('pageOf', [j + 1, pages.length]), onclick: () => { this.page = j; UI.refresh('album'); } })));
    const nav = h('div', { class: 'al-nav' },
      h('button', { class: 'chip al-arrow', type: 'button', disabled: i === 0, 'aria-label': at('prev'), onclick: () => this.turn(d, -1) }, '‹'), dots,
      i < pages.length - 1 ? h('button', { class: 'chip al-arrow', type: 'button', 'aria-label': at('next'), onclick: () => this.turn(d, 1) }, '›') : h('button', { class: 'chip al-arrow al-fin', type: 'button', onclick: () => this.go('home') }, at('done')));
    const out = [this.head(this.title(d), sub, () => this.go('home')), stage, nav];
    if (d.kind === 'm' && kind === 'keep') { const weeks = Object.values(Album.issues).filter(w => w.kind === 'w' && AlbumDate.mkey(AlbumDate.period(w.key).to - 1) === d.key).sort((a, b) => a.pubTs - b.pubTs); if (weeks.length) out.push(h('div', { class: 'al-weeks' }, h('span', { class: 'sub', text: at('weeksOfMonth') }), h('div', { class: 'row wrap' }, ...weeks.map(w => this.btn(this.title(w), () => this.open(w.key), 'sm'))))); }
    return out;
  },
  turn(d, dir) { const n = this.pages(d).length; const j = this.page + dir; if (j < 0) return; if (j >= n) return this.go('home'); this.page = j; UI.refresh('album'); const st = UI.wins.album && UI.wins.album.body.querySelector('.al-stage'); if (st) st.focus({ preventScroll: true }); },
  swipe(el, fn) {
    let x0 = null, y0 = 0;
    el.addEventListener('pointerdown', e => { if (e.target.closest('button,input,.al-cmp,.al-quiz-stage')) return; x0 = e.clientX; y0 = e.clientY; });
    el.addEventListener('pointerup', e => { if (x0 == null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) fn(dx < 0 ? 1 : -1); });
  },

  // weekly pages
  p_head(d) {
    const cards = (d.cards || []).map(id => (d.ev || []).find(e => e.id === id)).filter(Boolean), e = cards[0];
    const out = h('div', { class: 'al-page al-headline' }, h('span', { class: 'sub', text: at('headline') }), this.evVisual(e, d, true), h('h4', { class: 'al-big', text: this.evText(e) }));
    if (e.t === 'trick') {
      const p = typeof Pets !== 'undefined' && Pets.get(e.pid), a = p && Pets.actor(p);
      out.append(this.btn(at('again'), () => { if (!a || !Pets.knows(p, e.tid)) return UI.toast(at('againNo'), 'i_paw', 3); UI.closeWin('album'); setTimeout(() => a.doTrick(e.tid), 250); }, 'primary', 'i_play'));
    }
    if (cards.length > 1) out.append(h('div', { class: 'al-also' }, h('span', { class: 'sub', text: at('alsoThis') }), ...cards.slice(1).map(c => h('div', { class: 'al-also-row' }, this.evVisual(c, d), h('span', { text: this.evText(c) })))));
    return out;
  },
  p_learnHead(d) {
    const s = d.stats || {};
    return h('div', { class: 'al-page al-headline' }, h('span', { class: 'sub', text: at('headline') }), h('div', { class: 'al-vis al-vis-badge' }, this.icon('i_learn', 80)),
      h('h4', { class: 'al-big', text: s.sr ? at('learnHeadSpell', [s.sr]) : at('learnHead', [s.n, s.days]) }), s.sn ? h('p', { class: 'hint', text: at('learnHeadSub', [s.sn, s.sr]) }) : null);
  },
  p_rec(d) {
    const r = d.rec, out = h('div', { class: 'al-page al-rec' }, h('span', { class: 'sub', text: at('myRecord') }));
    if (r.kind === 'contest') {
      out.append(h('div', { class: 'al-vis al-vis-badge' }, typeof CtArt !== 'undefined' ? CtArt.html(CtArt.crest(Math.max(1, r.l || 1), 'done', 88)) : null));
      out.append(h('h4', { class: 'al-big', text: r.l ? at('recPass', [r.l, Math.round(r.a / 10)]) : at('recTried') }));
      if (r.prev) out.append(h('p', { text: at('recPrev', [this.mdKey(r.prev.wk.slice(1)), r.prev.l, Math.round(r.prev.a / 10)]) }));
      out.append(h('p', { class: 'hint', text: at('recSame') }));
      const rank = r.rank || this.liveRank(d.key);
      out.append(h('p', { class: 'al-rank hint', text: rank ? at('recRank', [rank]) : at('recRankWait') }));
    } else {
      out.append(h('dl', { class: 'al-facts' }, h('dt', { text: at('fDays') }), h('dd', { class: 'num', text: String(r.days) }), h('dt', { text: at('fAns') }), h('dd', { class: 'num', text: at('ofN', [r.r, r.n]) }), r.sn ? h('dt', { text: at('fSpell') }) : null, r.sn ? h('dd', { class: 'num', text: at('ofN', [r.sr, r.sn]) }) : null));
      out.append(h('p', { class: 'hint', text: at('recOnly') }));
    }
    return out;
  },
  liveRank(key) { try { const x = Game.S.contest.hist.find(h => h.wk === key); return x && x.rank ? x.rank : null; } catch (e) { return null; } },
  // the week's small photos: the cards + the room
  choices(d) {
    const out = [], ev = id => (d.ev || []).find(e => e.id === id);
    for (const id of d.cards || []) { const e = ev(id); if (e) out.push({ ev: e.id, d: e.d, t: e.t, e }); }
    const end = (d.ph || []).find(p => p.role === 'end') || (d.ph || [])[0];
    if (end || d.room) out.push({ ev: 'room:' + d.key, d: end ? end.d : AlbumDate.period(d.key).to - 1, t: 'room', ph: end ? end.id : null });
    return out.slice(0, 3);
  },
  thumb(c, d) {
    if (c.t === 'room') return this.photo(c.ph ? { id: c.ph, d: c.d } : null, d, { cls: 'sm' });
    return this.evVisual(c.e || c, d);
  },
  p_keep(d) {
    if (d.kind === 'm') return this.p_mkeep(d);
    const ch = this.choices(d), pick = d.pick, out = h('div', { class: 'al-page al-keep' }, h('span', { class: 'sub', text: at('keepT') }), h('h4', { class: 'al-big', text: ch.length > 1 ? at('keepQ') : at('keepOne') }));
    const row = h('div', { class: 'al-choices' });
    for (const c of ch) {
      const on = pick && pick.ev === c.ev;
      row.append(h('button', { class: 'al-choice' + (on ? ' on' : ''), type: 'button', 'aria-pressed': String(!!on), onclick: () => this.doPick(d, on ? null : c) }, h('span', { class: 'al-polaroid' }, this.thumb(c, d), on ? this.stamp(AlbumDate.today()) : null), h('span', { class: 'al-choice-t', text: c.t === 'room' ? at('roomOn', [this.md(c.d)]) : this.evText(c.e) })));
    }
    out.append(row);
    out.append(h('p', { class: 'hint', text: pick ? at('keepDone') : at('keepHint') }));
    // what next: a wish, a question for next month
    const A = Album.A, room = ch.find(c => c.t === 'room' && c.ph);
    out.append(h('div', { class: 'row wrap center al-extra' },
      this.btn(A.wish ? at('wishChange') : at('wishNew'), () => { this.edit = { kind: 'wish', key: d.key, ph: room ? room.ph : null, d: room ? room.d : AlbumDate.today(), text: 0, trick: null }; this.go('wishNew'); }, 'sm', 'i_heart'),
      room ? this.btn(A.quiz.cur ? at('quizEdit') : at('quizNew'), () => this.startQuiz(d, room), 'sm', 'i_mail') : null));
    return out;
  },
  async doPick(d, c) {
    const pick = c ? { ev: c.ev, d: c.d, t: c.t, ph: c.ph || null, txt: c.t === 'room' ? '' : this.evText(c.e), e: c.e ? { t: c.e.t, sp: c.e.sp || '', k: c.e.k || '', w: c.e.w || '', l: c.e.l || 0, g: c.e.g || 0, tid: c.e.tid || '', pn: c.e.pn || '', n: c.e.n || '', d: c.e.d } : null, at: Date.now() } : null;
    await Album.pick(d.key, pick); UI.refresh('album');
  },
  p_wish(d) {
    const w = d.wish, A = Album.A, live = A.wish && A.wish.id === w.id ? A.wish : null, end = (d.ph || []).find(p => p.role === 'end');
    const out = h('div', { class: 'al-page al-wish' }, h('span', { class: 'sub', text: at('wishT') }), h('h4', { class: 'al-big', text: this.wishText(w) }), h('p', { class: 'hint', text: at('wishSince', [this.md(w.at)]) }));
    out.append(h('div', { class: 'al-pair' }, h('figure', {}, this.photo(w.ph ? { id: w.ph, d: w.d } : null, null, { cls: 'sm' }), h('figcaption', { text: this.md(w.d || w.at) })), h('figure', {}, this.photo(end, d, { cls: 'sm' }), h('figcaption', { text: end ? this.md(end.d) : at('now') }))));
    const auto = live ? live.auto : w.auto; if (auto) out.append(h('p', { class: 'al-note ok', text: at('wishAuto', [this.md(auto)]) }));
    if (live) out.append(h('div', { class: 'row wrap center' }, this.btn(at('wDone'), () => { Album.wishState('done', end ? end.id : null); UI.refresh('album'); }, 'primary'), this.btn(at('wWait'), () => { Album.wishState('wait', end ? end.id : null); UI.toast(at('wWaitT'), 'i_heart', 3); UI.refresh('album'); }), this.btn(at('wChange'), () => { Album.wishState('change'); UI.refresh('album'); })));
    else { const old = A.wishes.find(x => x.id === w.id); if (old) out.append(h('p', { class: 'al-note', text: at(old.st === 'done' ? 'wishWasDone' : 'wishWasChanged', [this.md(old.end)]) })); }
    out.append(h('p', { class: 'hint', text: at('wishNoRush') }));
    return out;
  },
  wishText(w) {
    if (w.trick) { const T = TRICKS.find(x => x.id === w.trick.tid); return at('wishTrick', [w.trick.pn, T ? T.n : w.trick.tid]); }
    return at('wp' + (w.text || 0));
  },
  rWishNew() {
    const E = this.edit, out = [this.head(at('wishNewT'), at('wishNewSub'), () => this.go('issue', E.key, this.pages(Album.issues[E.key]).length - 1))];
    const d = Album.issues[E.key];
    out.push(h('div', { class: 'al-wishnew' }, this.photo(E.ph ? { id: E.ph, d: E.d } : null, d, { cls: 'sm' }),
      h('div', { class: 'al-opts', role: 'radiogroup' }, ...[0, 1, 2, 3, 4].map(i => h('button', { class: 'al-opt' + (!E.trick && E.text === i ? ' on' : ''), type: 'button', role: 'radio', 'aria-checked': String(!E.trick && E.text === i), onclick: () => { E.text = i; E.trick = null; UI.refresh('album'); } }, at('wp' + i))))));
    const tricks = []; for (const p of (Game.S.zoo && Game.S.zoo.pets) || []) for (const t of TRICKS) if (!Pets.knows(p, t.id)) { tricks.push({ p, t }); break; }
    if (tricks.length) out.push(h('div', { class: 'sub', text: at('wishOrTrick') }), h('div', { class: 'al-opts' }, ...tricks.slice(0, 4).map(({ p, t }) => h('button', { class: 'al-opt' + (E.trick && E.trick.pid === p.id ? ' on' : ''), type: 'button', onclick: () => { E.trick = { pid: p.id, pn: p.name, tid: t.id }; UI.refresh('album'); } }, this.pet(p.sp, 2), at('wishTrick', [p.name, t.n])))));
    out.push(h('p', { class: 'hint', text: at('wishRule') }), h('div', { class: 'row center' }, this.btn(at('wishSave'), () => { Album.setWish({ ph: E.ph, d: E.d, key: E.key, text: E.trick ? null : E.text, trick: E.trick }); UI.toast(at('wishSaved'), 'i_heart', 3); this.go('issue', E.key, this.pages(d).length - 1); }, 'primary', 'i_heart')));
    return out;
  },

  // monthly spreads
  p_room(d) {
    const s = (d.ph || []).find(p => p.role === 'start'), e = (d.ph || []).find(p => p.role === 'end'), out = h('div', { class: 'al-page al-roomsp' }, h('span', { class: 'sub', text: at('s1') }));
    if (s && e) {
      const wrap = h('div', { class: 'al-cmp', role: 'slider', tabindex: '0', 'aria-label': at('cmpAria'), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '50' });
      const back = this.photo(e, d), front = h('div', { class: 'al-cmp-front' }, this.photo(s, null, { layout: false })), bar = h('div', { class: 'al-cmp-bar' }, h('span', { class: 'al-cmp-knob' }));
      const set = v => { v = Math.max(0, Math.min(100, v)); front.style.width = v + '%'; bar.style.left = v + '%'; wrap.setAttribute('aria-valuenow', String(Math.round(v))); };
      wrap.append(back, front, bar, h('span', { class: 'al-cmp-l', text: this.md(s.d) }), h('span', { class: 'al-cmp-r', text: this.md(e.d) })); set(50);
      const move = ev => { const r = wrap.getBoundingClientRect(); set((ev.clientX - r.left) / r.width * 100); };
      wrap.addEventListener('pointerdown', ev => { wrap.setPointerCapture(ev.pointerId); move(ev); wrap.onpointermove = move; });
      wrap.addEventListener('pointerup', () => { wrap.onpointermove = null; });
      wrap.addEventListener('keydown', ev => { const v = +wrap.getAttribute('aria-valuenow'); if (ev.key === 'ArrowLeft') { set(v - 5); ev.stopPropagation(); } if (ev.key === 'ArrowRight') { set(v + 5); ev.stopPropagation(); } });
      out.append(wrap, h('p', { class: 'hint center', text: at('cmpHint') }));
    } else out.append(h('h4', { class: 'al-big', text: at('roomOn', [this.md((e || s || { d: AlbumDate.period(d.key).to - 1 }).d)]) }), this.photo(e || s, d));
    if ((d.furn || []).length) {
      const list = h('div', { class: 'al-newfurn' }, h('span', { class: 'sub', text: at('newFurn', [d.furn.length]) }));
      for (const f of d.furn.slice(0, 8)) { const v = this.item(f.k, 2); list.append(h('details', { class: 'al-furn' }, h('summary', {}, v, h('span', { text: (ITEMS[f.k] && ITEMS[f.k].n) || f.n })), h('p', { class: 'hint', text: at('furnFirst', [this.md(f.d)]) }))); }
      out.append(list);
    }
    return out;
  },
  p_family(d) {
    const pets = d.pets || [], out = h('div', { class: 'al-page al-family' }, h('span', { class: 'sub', text: at('s2') }));
    if (!pets.length) { out.append(h('p', { text: at('noPets') })); return out; }
    const sorted = pets.slice().sort((a, b) => (a.isNew ? 1 : 0) - (b.isNew ? 1 : 0));   // newcomers in front (drawn last)
    const photo = h('div', { class: 'al-group' + (pets.length === 1 ? ' solo' : '') });
    for (const p of sorted) photo.append(h('button', { class: 'al-member' + (p.isNew ? ' new' : '') + (this.sel === p.id ? ' on' : ''), type: 'button', onclick: () => { this.sel = this.sel === p.id ? null : p.id; UI.refresh('album'); } }, this.pet(p.sp, pets.length === 1 ? 8 : p.isNew ? 5 : 4), h('span', { class: 'al-member-n', text: p.n })));
    out.append(photo);
    const p = pets.find(x => x.id === this.sel) || (pets.length === 1 ? pets[0] : null);
    if (p) {
      const T = id => (TRICKS.find(x => x.id === id) || { n: id }).n;
      out.append(h('div', { class: 'al-note' }, h('b', { text: p.isNew ? at('petNew', [p.n]) : at('petLv', [p.n, p.lv]) }), p.tricks.length ? h('ul', { class: 'al-list' }, ...p.tricks.map(t => h('li', { text: at('petTrick', [this.md(t.d), T(t.tid)]) }))) : h('span', { class: 'hint', text: at('petNoTrick') })));
    } else out.append(h('p', { class: 'hint center', text: at('tapPet') }));
    return out;
  },
  p_words(d) {
    const E = d.eng || {}, list = E.stuck || [], out = h('div', { class: 'al-page al-words' }, h('span', { class: 'sub', text: at('s3') }));
    if (!list.length) {
      const c = (E.cross || []).length;
      out.append(h('h4', { class: 'al-big', text: c ? at('crossOnly', [c]) : at('noStuck') }), h('p', { class: 'hint', text: at('noStuckHint') }));
      if (c) out.append(h('div', { class: 'row wrap center' }, ...E.cross.slice(0, 10).map(r => h('span', { class: 'al-wchip', lang: 'en', text: r.w }))));
      return out;
    }
    const cur = list.find(r => r.w === this.word);
    if (!cur) {
      out.append(h('h4', { class: 'al-big', text: at('pickWord') }), h('p', { class: 'hint', text: at('pickWordHint') }));
      out.append(h('div', { class: 'al-wordgrid' }, ...list.map(r => h('button', { class: 'al-wordcard', type: 'button', onclick: () => { this.word = r.w; this.hideAns = true; UI.refresh('album'); } }, h('b', { text: I18n.meaning ? I18n.meaning(r.w) : '' }), h('span', { class: 'hint', text: at('wordTap') })))));
      return out;
    }
    const v = VIDX[cur.w] != null ? VOCAB[VIDX[cur.w]] : null, shown = !this.hideAns;
    out.append(h('div', { class: 'al-wordshow' },
      h('div', { class: 'al-clue' }, h('span', { class: 'sub', text: at('clue') }), h('b', { class: 'al-clue-zh', text: I18n.meaning ? I18n.meaning(cur.w) : '' }), v ? h('span', { class: 'hint', text: v.p }) : null),
      h('div', { class: 'al-answer' + (shown ? ' on' : '') }, shown ? h('b', { lang: 'en', text: cur.w }) : h('span', { class: 'al-mask', text: '_ '.repeat(Math.min(12, cur.w.length)).trim() })),
      shown ? h('ul', { class: 'al-list al-timeline' }, cur.e ? h('li', { text: at('tlWrong', [this.md(cur.e)]) }) : null, h('li', { text: at('tlRight2', [this.md(cur.s), this.md(cur.a)]) })) : null));
    out.append(h('div', { class: 'row wrap center' },
      shown ? this.btn(at('youQuiz'), () => { this.hideAns = true; UI.refresh('album'); }, 'primary') : this.btn(at('reveal'), () => { this.hideAns = false; UI.refresh('album'); }, 'primary'),
      v && typeof Learn !== 'undefined' ? this.btn(at('listen'), () => Learn.say(cur.w), '', 'i_speaker') : null,
      this.btn(at('another'), () => { const i = list.indexOf(cur); this.word = list[(i + 1) % list.length].w; this.hideAns = true; UI.refresh('album'); })));
    out.append(h('p', { class: 'hint center', text: at('oralNote') }));
    return out;
  },
  p_eng(d) {
    const E = d.eng || {}, g = E.grade, cross = (E.cross || []).length, cmp = (E.cmp || []).filter(r => r.pts != null), s = d.stats || {};
    let lead, example = null;
    if (g && g.inMonth && g.prev) lead = at(g.g !== g.prev.g ? 'eLeadGrade' : 'eLeadGradeSame', [Placement.label(g.prev.g), Placement.label(g.g)]);
    else if (cross) lead = at('eLeadCross', [cross]);
    else if (cmp.length) lead = at('eLeadCmp', [cmp[0].l, cmp[0].pts]);
    else if (s.n) lead = at('eLeadPractice', [s.n, s.days]);
    else lead = at('eLeadNone');
    if ((E.stuck || [])[0]) example = at('eExample', [E.stuck[E.stuck.length - 1].w]);
    else if ((E.cross || [])[0]) example = at('eExampleCross', [E.cross[0].w]);
    const pr = (E.practice || [])[0];
    return h('div', { class: 'al-page al-eng' }, h('span', { class: 'sub', text: at('s4') }), h('h4', { class: 'al-big', text: lead }), example ? h('p', { text: example }) : null,
      pr ? h('p', { class: 'hint', text: at('eAction', [pr.w]) }) : null,
      h('div', { class: 'row wrap center' }, this.btn(at('engBtn'), () => this.go('eng', d.key), 'primary', 'i_learn'), pr && typeof Learn !== 'undefined' ? this.btn(at('tryOne'), () => this.tryWord(pr.w), '', null, 'album') : null),
      h('p', { class: 'hint', text: at('engSep') }));
  },
  tryWord(w) { try { UI.closeWin('album'); Learn.start('practice'); } catch (e) { } },
  p_mkeep(d) {
    const mp = d.mp || [], cover = d.cover, out = h('div', { class: 'al-page al-keep' }, h('span', { class: 'sub', text: at('s5') }), h('h4', { class: 'al-big', text: mp.length ? at('mKeepQ') : at('mKeepNone') }));
    const end = (d.ph || []).find(p => p.role === 'end');
    const opts = mp.map(p => ({ key: p.ev, label: p.txt || at('roomOn', [this.md(p.d)]), make: () => p.t === 'room' ? this.photo(p.ph ? { id: p.ph, d: p.d } : null, null, { cls: 'sm' }) : this.evVisual(p.e || {}, d), cover: { ev: p.ev, ph: p.ph || null, d: p.d } }));
    opts.push({ key: 'default', label: at('defaultCover'), make: () => this.photo(end, d, { cls: 'sm' }), cover: null });
    const cur = cover ? cover.ev : 'default';
    out.append(h('div', { class: 'al-choices' }, ...opts.map(o => h('button', { class: 'al-choice' + (cur === o.key ? ' on' : ''), type: 'button', 'aria-pressed': String(cur === o.key), onclick: () => Album.setCover(d.key, o.cover).then(() => UI.refresh('album')) }, h('span', { class: 'al-polaroid' }, o.make()), h('span', { class: 'al-choice-t', text: o.label }), cur === o.key ? h('span', { class: 'al-cover-tag', text: at('coverTag') }) : null))));
    out.append(h('div', { class: 'row wrap center al-actions' },
      this.btn(this.family ? at('familyOff') : at('familyBtn'), () => { this.family = !this.family; this.hideAns = true; this.page = 2; UI.refresh('album'); }, '', 'i_people'),
      this.btn(at('saveCard'), () => this.go('card', d.key), 'primary', 'i_star'),
      this.lastWeekOf(d) ? this.btn(at('lastWeek'), () => this.open(this.lastWeekOf(d).key), '') : null,
      this.btn(at('backRoom'), () => UI.closeWin('album'), '')));
    return out;
  },

  lastWeekOf(d) { return Object.values(Album.issues).filter(w => w.kind === 'w' && Math.abs((w.pubTs || 0) - (d.pubTs || 0)) < 7 * 864e5).sort((a, b) => b.pubTs - a.pubTs)[0] || null; },
  // ---------- 看看英文進步 ----------
  rEng(d) {
    const E = d.eng || {}, g = E.grade, out = [this.head(at('engT'), this.title(d), () => this.go('issue', d.key, 3))];
    const box = h('div', { class: 'al-eng-detail' });
    // ability
    box.append(h('section', { class: 'al-sec' }, h('h4', { text: at('dGrade') }),
      g ? h('p', {}, g.prev && g.inMonth ? at('dGradeTwo', [this.mdKey(g.prev.d), Placement.label(g.prev.g), this.mdKey(g.d), Placement.label(g.g)]) : at('dGradeOne', [this.mdKey(g.d), Placement.label(g.g)])) : h('p', { text: at('dGradeNone') }),
      h('p', { class: 'hint', text: at('dGradeHow') })));
    // cross-day
    const cross = E.cross || [];
    box.append(h('section', { class: 'al-sec' }, h('h4', { text: at('dCross', [cross.length]) }), h('p', { class: 'hint', text: at('dCrossHow') }),
      cross.length ? h('table', { class: 'al-table' }, h('thead', {}, h('tr', {}, h('th', { text: at('thWord') }), h('th', { text: at('thFirst') }), h('th', { text: at('thDone') }))), h('tbody', {}, ...cross.map(r => h('tr', {}, h('td', { lang: 'en', text: r.w }), h('td', { class: 'num', text: this.md(r.s) }), h('td', { class: 'num', text: this.md(r.a) + (r.x ? ' · ' + at('stuckAgain') : '') }))))) : h('p', { text: at('dCrossNone') })));
    // same level
    const cmp = E.cmp || [];
    box.append(h('section', { class: 'al-sec' }, h('h4', { text: at('dCmp') }), h('p', { class: 'hint', text: at('dCmpHow', [ALBUM.MIN_CMP]) }),
      cmp.length ? h('table', { class: 'al-table' }, h('thead', {}, h('tr', {}, h('th', { text: at('thLevel') }), h('th', { text: at('thPrev') }), h('th', { text: at('thNow') }), h('th', { text: at('thChange') }))),
        h('tbody', {}, ...cmp.map(r => h('tr', {}, h('td', { text: 'L' + r.l }), h('td', { class: 'num', text: r.prev ? r.prev.r + '/' + r.prev.n : '—' }), h('td', { class: 'num', text: r.now ? r.now.r + '/' + r.now.n : '—' }), h('td', { class: 'num', text: r.pts == null ? at('tooFew') : (r.pts > 0 ? '+' : '') + r.pts + at('pts') })))))
        : h('p', { text: at('dCmpNone') }), d.stats && d.stats.hx ? h('p', { class: 'hint', text: at('dHint', [d.stats.hx]) }) : null));
    // still practising
    const pr = E.practice || [];
    box.append(h('section', { class: 'al-sec' }, h('h4', { text: at('dPractice') }), pr.length ? h('div', { class: 'row wrap' }, ...pr.map(r => h('span', { class: 'al-wchip', lang: 'en', text: r.w }))) : h('p', { text: at('dPracticeNone') }), pr.length ? h('div', { class: 'row' }, this.btn(at('tryOne'), () => this.tryWord(pr[0].w), 'sm', null, 'album')) : null));
    // months
    const range = this.range || 3, M = (E.months || []).slice(-range);
    const max = Math.max(1, ...M.map(m => m.n));
    box.append(h('section', { class: 'al-sec' }, h('div', { class: 'row between' }, h('h4', { text: at('dMonths') }), h('div', { class: 'row' }, ...[3, 6, 12].map(n => h('button', { class: 'chip sm' + (range === n ? ' on' : ''), type: 'button', disabled: (E.months || []).length < 2 && n > 3, onclick: () => { this.range = n; UI.refresh('album'); } }, at('nMonths', [n]))))),
      h('div', { class: 'al-bars', role: 'img', 'aria-label': at('dMonthsAria') }, ...M.map(m => h('div', { class: 'al-bar' + (m.has ? '' : ' gap') }, h('i', { style: 'height:' + (m.has ? Math.max(4, Math.round(m.n / max * 100)) : 0) + '%' }), h('span', { text: at('mShort', [+m.m.slice(6)]) })))),
      h('table', { class: 'al-table' }, h('thead', {}, h('tr', {}, h('th', { text: at('thMonth') }), h('th', { text: at('thAns') }), h('th', { text: at('thSpell') }), h('th', { text: at('thCross') }), h('th', { text: at('thDays') }))),
        h('tbody', {}, ...M.slice().reverse().map(m => h('tr', {}, h('td', { text: at('mShort', [+m.m.slice(6)]) }), m.has ? h('td', { class: 'num', text: String(m.n) }) : h('td', { class: 'hint', text: at('noData') }), h('td', { class: 'num', text: m.has && m.sn ? m.sr + '/' + m.sn : '—' }), h('td', { class: 'num', text: m.has ? String(m.cross) : '—' }), h('td', { class: 'num', text: m.has ? String(m.days) : '—' })))))));
    box.append(h('p', { class: 'hint', text: at('dFoot', [d.calc || 1]) }));
    out.push(box);
    return out;
  },

  // ---------- 留給下個月的我 ----------
  startQuiz(d, room) { const c = Album.A.quiz.cur; this.edit = { kind: 'quiz', key: d.key, ph: room.ph, d: room.d, box: c && c.ph === room.ph ? c.box.slice() : [.38, .4, .24, .3], preview: false }; this.go('quiz'); },
  rQuizEdit() {
    const E = this.edit, d = Album.issues[E.key], cur = Album.A.quiz.cur, out = [this.head(at('quizT'), at('quizSub'), () => this.go('issue', E.key, this.pages(d).length - 1))];
    const stage = h('div', { class: 'al-quiz-stage' + (E.preview ? ' preview' : '') }), img = this.photo({ id: E.ph, d: E.d }, d, { layout: false });
    const paw = h('div', { class: 'al-paw', tabindex: '0', role: 'img', 'aria-label': at('pawAria') }, h('span', { class: 'al-paw-grip', 'aria-hidden': 'true' }));
    const place = () => { const [x, y, w, hh] = E.box; Object.assign(paw.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: hh * 100 + '%' }); };
    place(); stage.append(img, paw);
    if (!E.preview) {
      let mode = null, sx = 0, sy = 0, b0 = null;
      paw.addEventListener('pointerdown', ev => { ev.preventDefault(); paw.setPointerCapture(ev.pointerId); const r = stage.getBoundingClientRect(); mode = ev.target.classList.contains('al-paw-grip') ? 'size' : 'move'; sx = ev.clientX; sy = ev.clientY; b0 = E.box.slice(); paw.onpointermove = m => { const dx = (m.clientX - sx) / r.width, dy = (m.clientY - sy) / r.height; if (mode === 'move') { E.box[0] = Math.max(0, Math.min(1 - b0[2], b0[0] + dx)); E.box[1] = Math.max(0, Math.min(1 - b0[3], b0[1] + dy)); } else { E.box[2] = Math.max(.08, Math.min(1 - b0[0], b0[2] + dx)); E.box[3] = Math.max(.08, Math.min(1 - b0[1], b0[3] + dy)); } place(); }; });
      paw.addEventListener('pointerup', () => { paw.onpointermove = null; });
      paw.addEventListener('keydown', ev => { const s = ev.shiftKey ? 'size' : 'move', st = .02; const k = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[ev.key]; if (!k) return; ev.preventDefault(); if (s === 'move') { E.box[0] = Math.max(0, Math.min(1 - E.box[2], E.box[0] + k[0])); E.box[1] = Math.max(0, Math.min(1 - E.box[3], E.box[1] + k[1])); } else { E.box[2] = Math.max(.08, Math.min(1 - E.box[0], E.box[2] + k[0])); E.box[3] = Math.max(.08, Math.min(1 - E.box[1], E.box[3] + k[1])); } place(); });
    }
    out.push(stage, h('p', { class: 'hint center', text: E.preview ? at('quizPrevHint') : at('quizHint') }));
    out.push(h('div', { class: 'row wrap center' },
      E.preview ? this.btn(at('quizBack'), () => { E.preview = false; UI.refresh('album'); }) : this.btn(at('quizPreview'), () => { E.preview = true; UI.refresh('album'); }, 'primary'),
      E.preview ? this.btn(at('quizSend'), () => { Album.setQuiz({ key: E.key, ph: E.ph, d: E.d, box: E.box.map(v => Math.round(v * 1000) / 1000) }); UI.toast(at('quizSaved'), 'i_mail', 4); this.go('issue', E.key, this.pages(d).length - 1); }, 'primary', 'i_mail') : null,
      cur ? this.btn(at('quizCancel'), () => { Album.setQuiz(null); UI.toast(at('quizCanceled'), 'i_mail', 3); this.go('issue', E.key, this.pages(d).length - 1); }, 'danger') : null));
    out.push(h('p', { class: 'hint', text: at('quizRule') }));
    return out;
  },
  rLetter(q) {
    const st = this.letterSt || (this.letterSt = { open: false, now: null }), out = [this.head(at('letterT'), at('letterSub', [this.md(q.d)]), () => { this.letterSt = null; this.go('home'); })];
    const stage = h('div', { class: 'al-quiz-stage letter' });
    if (st.now) stage.append(h('img', { src: st.now, alt: at('now') }));
    else { stage.append(this.photo({ id: q.ph, d: q.d }, null, { layout: false })); if (!st.open) { const [x, y, w, hh] = q.box; stage.append(h('div', { class: 'al-paw fixed', style: `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${hh * 100}%`, role: 'img', 'aria-label': at('pawAria') })); } }
    out.push(h('h4', { class: 'al-big center', text: st.open ? at('letterOpen') : at('letterQ') }), stage);
    out.push(h('div', { class: 'row wrap center' },
      !st.open ? this.btn(at('revealPhoto'), () => { st.open = true; q.open = 1; Game.save(); UI.refresh('album'); this.badge(); }, 'primary') : null,
      st.open ? this.btn(st.now ? at('seeThen') : at('seeNow'), () => { st.now = st.now ? null : Album.shoot(); UI.refresh('album'); }) : null,
      !st.open ? this.btn(at('later'), () => { this.letterSt = null; this.go('home'); }) : this.btn(at('done'), () => { this.letterSt = null; this.go('home'); })));
    out.push(h('p', { class: 'hint center', text: at('letterNote') }));
    return out;
  },

  // ---------- 選兩期比較 ----------
  rCompare() {
    const months = Object.values(Album.issues).filter(d => d.kind === 'm').sort((a, b) => b.pubTs - a.pubTs), out = [this.head(at('compareT'), at('compareSub'), () => this.go('home'))];
    out.push(h('div', { class: 'row wrap' }, ...months.map(d => h('button', { class: 'chip sm' + (this.cmp.includes(d.key) ? ' on' : ''), type: 'button', onclick: () => { const i = this.cmp.indexOf(d.key); if (i >= 0) this.cmp.splice(i, 1); else { this.cmp.push(d.key); if (this.cmp.length > 2) this.cmp.shift(); } UI.refresh('album'); } }, this.title(d)))));
    if (this.cmp.length === 2) {
      const [a, b] = this.cmp.map(k => Album.issues[k]).sort((x, y) => x.pubTs - y.pubTs), row = (label, f) => h('tr', {}, h('th', { text: label }), h('td', { class: 'num', text: f(a) }), h('td', { class: 'num', text: f(b) }));
      out.push(h('div', { class: 'al-pair' }, h('figure', {}, this.photo((a.ph || []).find(p => p.role === 'end'), a, { cls: 'sm' }), h('figcaption', { text: this.title(a) })), h('figure', {}, this.photo((b.ph || []).find(p => p.role === 'end'), b, { cls: 'sm' }), h('figcaption', { text: this.title(b) }))));
      out.push(h('table', { class: 'al-table' }, h('tbody', {}, row(at('thDays'), d => String(d.stats.days)), row(at('thAns'), d => String(d.stats.n)), row(at('thSpell'), d => d.stats.sn ? d.stats.sr + '/' + d.stats.sn : '—'), row(at('thCross'), d => String(((d.eng || {}).cross || []).length)), row(at('thPets'), d => String((d.pets || []).length)), row(at('thFurn'), d => String((d.furn || []).length)))));
      out.push(h('p', { class: 'hint', text: at('compareNote') }));
    }
    return out;
  },

  // ---------- 紀念卡 ----------
  rCard(d) {
    const kind = this.cardKind || 'public', out = [this.head(at('cardT'), this.title(d), () => this.go('issue', d.key, this.pages(d).length - 1))];
    out.push(h('div', { class: 'tabs' }, h('button', { class: 'tab' + (kind === 'public' ? ' on' : ''), onclick: () => { this.cardKind = 'public'; UI.refresh('album'); } }, at('cardPublic')), h('button', { class: 'tab' + (kind === 'private' ? ' on' : ''), onclick: () => { this.cardKind = 'private'; UI.refresh('album'); } }, at('cardPrivate'))));
    const holder = h('div', { class: 'al-card-prev' }, h('p', { class: 'hint center', text: at('loading') }));
    out.push(holder, h('p', { class: 'hint', text: kind === 'public' ? at('cardPublicNote') : at('cardPrivateNote') }));
    const dl = this.btn(at('download'), () => { }, 'primary', 'i_star'); dl.disabled = true; out.push(h('div', { class: 'row center' }, dl));
    (kind === 'public' ? this.cardPublic(d) : this.cardPrivate(d)).then(cv => {
      holder.replaceChildren(h('img', { src: cv.toDataURL('image/png'), alt: at('cardAlt'), class: 'al-card-img' }));
      dl.disabled = false; dl.onclick = () => cv.toBlob(b => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = (kind === 'public' ? 'PurrCozy-' : 'PurrCozy-private-') + d.key + '.png'; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }, 'image/png');
    }).catch(e => { console.warn('[album] card', e); holder.replaceChildren(h('p', { class: 'hint center', text: at('cardErr') })); });
    return out;
  },
  async img(src) { return new Promise(ok => { const im = new Image(); if (/^https?:/.test(src)) im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; }); },
  async roomImage(d, which = 'end') {
    const p = (d.ph || []).find(x => x.role === which) || (d.ph || [])[0];
    const src = p ? await Album.src(p.id) : null; const im = src ? await this.img(src) : null; if (im) return im;
    if (d.room) try { return roomCanvas(d.room, 2, {}); } catch (e) { }
    return null;
  },
  frame(c, W, H) {
    c.fillStyle = '#fff7ea'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#f5e8d3'; for (let y = 0; y < H; y += 24) c.fillRect(0, y, W, 2);
    c.strokeStyle = '#3b2a37'; c.lineWidth = 12; c.strokeRect(18, 18, W - 36, H - 36);
    c.strokeStyle = '#e3cfb4'; c.lineWidth = 4; c.strokeRect(36, 36, W - 72, H - 72);
  },
  paws(c, W, H) { c.fillStyle = '#d9566f'; for (const [x, y, s] of [[90, 90, 1], [W - 110, 120, .8], [W - 90, H - 100, 1], [100, H - 120, .7]]) { c.beginPath(); c.arc(x, y, 14 * s, 0, 7); c.fill(); for (const [dx, dy] of [[-16, -16], [-5, -24], [7, -24], [17, -15]]) { c.beginPath(); c.arc(x + dx * s, y + dy * s, 6 * s, 0, 7); c.fill(); } } },
  // public card: month, a picked room/pet picture, a fixed congratulation; no names, numbers, school, friends, account or links
  async cardPublic(d) {
    const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
    this.frame(c, W, H); this.paws(c, W, H);
    const [y, m] = AlbumDate.ymd(AlbumDate.period(d.key).from);
    c.fillStyle = '#3b2a37'; c.textAlign = 'center'; c.font = '700 64px ' + getComputedStyle(document.body).fontFamily; c.fillText(d.kind === 'm' ? at('cardMonth', [y, m]) : this.title(d), W / 2, 170);
    const cov = d.cover && d.cover.ph ? await Album.src(d.cover.ph) : null;
    const im = (cov && await this.img(cov)) || await this.roomImage(d); const pw = 860, ph = 645, px = (W - pw) / 2, py = 230;
    c.fillStyle = '#ffffff'; c.fillRect(px - 20, py - 20, pw + 40, ph + 110); c.fillStyle = 'rgba(46,34,48,.18)'; c.fillRect(px - 20, py + ph + 90, pw + 40, 10);
    if (im) c.drawImage(im, px, py, pw, ph); else { c.fillStyle = '#f5e8d3'; c.fillRect(px, py, pw, ph); }
    // pets of the issue drawn in front (no names)
    const pets = (d.pets || []).slice(0, 4); let x = W / 2 - (pets.length - 1) * 90;
    for (const p of pets) { try { const [k, col] = p.sp.split(':'), pc = petCanvas(k, col, 'sit', 0, false, null), s = 6; c.drawImage(pc, Math.round(x - pc.width * s / 2), py + ph - pc.height * s + 30, pc.width * s, pc.height * s); } catch (e) { } x += 180; }
    c.fillStyle = '#3b2a37'; c.font = '700 54px ' + getComputedStyle(document.body).fontFamily; c.fillText(at('cardLine' + (m % 3)), W / 2, 1060);
    c.font = '32px ' + getComputedStyle(document.body).fontFamily; c.fillStyle = '#7a657c'; c.fillText(at('cardBrand'), W / 2, 1230);
    return cv;
  },
  // private version: everything in the issue, clearly marked as containing learning records
  async cardPrivate(d) {
    const W = 1080, lines = this.privateLines(d), H = Math.max(1500, 860 + lines.length * 46 + 120), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
    const font = getComputedStyle(document.body).fontFamily; this.frame(c, W, H);
    c.fillStyle = '#d9566f'; c.fillRect(60, 60, W - 120, 64); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '700 34px ' + font; c.fillText(at('privateMark'), W / 2, 104);
    c.fillStyle = '#3b2a37'; c.font = '700 56px ' + font; c.fillText(this.title(d), W / 2, 200);
    const im = await this.roomImage(d); if (im) c.drawImage(im, 150, 240, 780, 585);
    c.textAlign = 'left'; let yy = 880;
    for (const [t, b] of lines) { c.font = (b ? '700 ' : '') + '34px ' + font; c.fillStyle = b ? '#3b2a37' : '#5a4658'; c.fillText(t, 90, yy); yy += 46; }
    return cv;
  },
  privateLines(d) {
    const L = [], s = d.stats || {};
    L.push([at('pvActivity'), 1], [at('pvActivityL', [s.days || 0, s.n || 0, s.r || 0]), 0]);
    if (s.sn) L.push([at('pvSpell', [s.sr, s.sn, s.hx || 0]), 0]);
    const ev = (d.ev || []).slice(0, 8); if (ev.length) { L.push([at('pvEvents'), 1]); for (const e of ev) L.push(['・' + this.md(e.d) + '　' + this.evText(e), 0]); }
    if (d.eng) { const E = d.eng; L.push([at('pvEng'), 1]); if (E.grade) L.push([at('dGradeOne', [this.mdKey(E.grade.d), Placement.label(E.grade.g)]), 0]); L.push([at('dCross', [(E.cross || []).length]) + (E.cross && E.cross.length ? '：' + E.cross.slice(0, 10).map(r => r.w).join(', ') : ''), 0]); if ((E.practice || []).length) L.push([at('dPractice') + '：' + E.practice.map(r => r.w).join(', '), 0]); }
    if (d.rec && d.rec.kind === 'contest') L.push([at('recPass', [d.rec.l, Math.round(d.rec.a / 10)]), 0]);
    return L;
  },
};

/* ---------------- window + entry points ---------------- */
(function () {
  if (typeof UI === 'undefined') return;
  UI.WIN.album = { t: at('title'), i: 'i_book', w: 720, at: ['c', 0], resize: { minW: 380, minH: 520, h: 780 } };
  UI.w_album = function () { return AlbumUI.render(); };
  if (typeof FULL_WINS !== 'undefined') FULL_WINS.add('album');
  if (typeof ActLog !== 'undefined' && ActLog.GROUP) ActLog.GROUP.album = 'album';
  // dock (desktop): after the pets
  const dock = UI.buildDock.bind(UI);
  UI.buildDock = function () {
    const r = dock(); const host = document.querySelector('.dock-inner'); if (!host || this.dockBtns.album) return r;
    const b = h('button', { class: 'dock-btn', 'data-id': 'album', onclick: () => this.wins.album && !this.wins.album.el.hidden ? this.closeWin('album') : AlbumUI.open() }, ico('i_book', 32), h('span', { text: at('dock') }));
    this.dockBtns.album = b; const after = this.dockBtns.pet; if (after && after.nextSibling) host.insertBefore(b, after.nextSibling); else host.append(b);
    return r;
  };
  if (document.querySelector('.dock-inner') && UI.dockBtns && !UI.dockBtns.album) { const host = document.querySelector('.dock-inner'); const b = h('button', { class: 'dock-btn', 'data-id': 'album', onclick: () => UI.wins.album && !UI.wins.album.el.hidden ? UI.closeWin('album') : AlbumUI.open() }, ico('i_book', 32), h('span', { text: at('dock') })); UI.dockBtns.album = b; host.append(b); }
  const badges = UI.badges.bind(UI); UI.badges = function () { const r = badges(); try { AlbumUI.badge(); } catch (e) { } return r; };
  // phone: a row that is always in the "today" panel, and the "more" sheet
  if (typeof Mobile !== 'undefined') {
    const rows = Mobile.rows.bind(Mobile);
    Mobile.rows = function () {
      const out = rows(); const n = Album.unreadKeys.length + Album.letters().length;
      out.push(h('button', { class: 'mrow' + (n ? ' need' : ''), onclick: () => n ? AlbumUI.openLatest() : AlbumUI.open() }, ico('i_book', 26), h('span', { class: 'mrow-t' }, h('b', { text: at('mobileRow') }), h('span', { class: 'hint', text: n ? at('mobileRowNew') : at('mobileRowSub') })), ico('i_chev', 16)));
      return out;
    };
    if (UI.w_more) { const wm = UI.w_more; UI.w_more = function () { const out = wm.call(this); const grid = out && out[0]; if (grid && grid.append) grid.prepend(h('button', { class: 'dock-btn', onclick: () => { this.closeWin('more'); AlbumUI.open(); } }, ico('i_book', 32), h('span', { text: at('dock') }))); return out; }; }
  }
  // dev panel: make this week / month now (testers only; stored as a separate test issue)
  if (typeof Dev !== 'undefined' && UI.w_dev) {
    const wd = UI.w_dev.bind(UI);
    UI.w_dev = function () {
      const out = wd(...arguments), list = Array.isArray(out) ? out : [out];
      list.push(h('div', { class: 'sub', text: at('devT') }), h('div', { class: 'row wrap' }, h('button', { class: 'chip sm', onclick: () => Album.devPublish('w') }, at('devWeek')), h('button', { class: 'chip sm', onclick: () => Album.devPublish('m') }, at('devMonth'))));
      return list;
    };
  }
  const css = document.createElement('style'); css.id = 'album-css'; css.textContent = `
.al-head{display:flex;align-items:center;gap:10px;min-width:0}.al-h{margin:0;font-size:20px;line-height:1.3}.al-back{flex:0 0 auto}
.al-family-tag{background:var(--honey);color:#2e2230;border-radius:999px;padding:2px 10px;font-size:13px;font-weight:700;white-space:nowrap}
.al-loading{padding:40px 0}
.al-note{display:grid;gap:4px;padding:10px 12px;border:2px dashed var(--line);border-radius:12px;background:var(--paper-2)}.al-note.warn{border-color:var(--honey)}.al-note.ok{border-color:var(--mint)}
.al-empty{display:grid;justify-items:center;gap:8px;padding:28px 10px;text-align:center}
.al-empty-book{width:96px;height:72px;border-radius:6px 10px 10px 6px;background:linear-gradient(90deg,#b5654f 0 12px,#d9566f 12px);box-shadow:inset -8px 0 0 rgba(0,0,0,.12),0 6px 0 rgba(46,34,48,.2);position:relative}.al-empty-book::after{content:'';position:absolute;left:28px;top:16px;width:46px;height:36px;background:#fff7ea;border-radius:3px;box-shadow:0 0 0 3px #fff}
.al-latest{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:14px;align-items:center;padding:12px;border-radius:14px;background:var(--paper-2)}
.al-latest-t{display:grid;gap:6px;min-width:0}.al-latest-t b{font-size:20px}
.al-cover{border-radius:6px;overflow:hidden;background:#fff;padding:8px 8px 22px;box-shadow:0 4px 0 rgba(46,34,48,.18);transform:rotate(-1.2deg)}.al-cover.big{transform:rotate(-1.6deg)}
.al-cover .al-vis{min-height:120px}
.al-year{margin-top:6px}
.al-shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:12px}
.al-tile{display:grid;gap:6px;align-content:start}
.al-tile-cover{position:relative;display:block;width:100%;aspect-ratio:4/3;padding:5px 5px 18px;border:0;border-radius:6px;background:#fff;box-shadow:0 3px 0 rgba(46,34,48,.18);cursor:pointer;color:inherit;font:inherit}
.al-tile-cover:disabled{cursor:default;background:var(--paper-2);box-shadow:none;border:2px dashed var(--line)}
.al-tile-cover .al-cover{padding:0;box-shadow:none;transform:none;height:100%}.al-tile-cover .al-photo{height:100%}
.al-tile-m{position:absolute;left:0;right:0;bottom:1px;font-size:13px;text-align:center}
.al-tile-blank{display:grid;place-items:center;height:100%;font-size:12px;color:var(--ink-2);text-align:center;padding:0 6px}
.al-tile-weeks{display:flex;flex-wrap:wrap;gap:4px}
.al-tools{border-top:2px dashed var(--line);padding-top:10px}.al-keep{text-align:center}
.al-photo{position:relative;display:grid;place-items:center;width:100%;aspect-ratio:4/3;background:#efe2cc;border-radius:3px;overflow:hidden}
.al-photo img,.al-photo canvas{width:100%;height:100%;object-fit:cover;image-rendering:pixelated;display:block}
.al-photo.empty{background:repeating-linear-gradient(45deg,#f5e8d3 0 10px,#efe2cc 10px 20px)}.al-photo-empty{font-size:13px;color:var(--ink-2);padding:8px;text-align:center}
.al-photo-wait{width:22px;height:22px;border-radius:50%;border:3px solid var(--line);border-top-color:var(--rose);animation:al-spin 1s linear infinite}
.al-photo-tag{position:absolute;right:6px;bottom:6px;background:rgba(46,34,48,.72);color:#fff;font-size:11px;padding:2px 6px;border-radius:6px}
@keyframes al-spin{to{transform:rotate(360deg)}}
.al-pix{image-rendering:pixelated}
.al-stage{position:relative;outline:none;border-radius:16px;background:var(--paper-2);padding:16px;min-height:360px;display:grid;grid-template-columns:minmax(0,1fr)}
.al-stage:focus-visible{box-shadow:0 0 0 3px var(--focus-ring)}
.al-page{display:grid;gap:10px;justify-items:center;align-content:start;text-align:center;min-width:0}
.al-big{margin:0;font-size:22px;line-height:1.45;max-width:30em}
.al-vis{display:grid;place-items:center;min-height:150px;width:100%}.al-vis canvas{max-width:100%;height:auto}
.al-vis-word{gap:2px;background:#fff;border-radius:10px;padding:14px;min-height:120px;box-shadow:inset 0 0 0 2px var(--line)}.al-vis-word b{font-size:30px;letter-spacing:.04em}
.al-vis-badge{gap:4px}.al-vis-badge b{font-size:20px}
.al-also{display:grid;gap:6px;width:100%;max-width:460px;text-align:left}.al-also-row{display:grid;grid-template-columns:72px 1fr;align-items:center;gap:10px;padding:6px 8px;border-radius:10px;background:var(--paper)}.al-also-row .al-vis{min-height:56px;padding:4px;overflow:hidden}.al-also-row .al-vis canvas{max-height:56px;width:auto}.al-also-row .al-vis-word b{font-size:15px}.al-also-row .al-vis-word span{font-size:11px}.al-also-row .al-vis-badge b{font-size:13px}.al-also-row .al-vis img{width:40px;height:40px}
.al-fin{font-size:15px;min-width:0;padding:2px 14px}.al-homesub{margin:-2px 0 0}.al-roomsp>.al-photo,.al-roomsp .al-cmp{max-width:560px}.al-roomsp>.al-photo{box-shadow:0 0 0 6px #fff,0 6px 0 6px rgba(46,34,48,.16);margin:6px 0 10px}
.al-nav{display:flex;align-items:center;justify-content:space-between;gap:8px}.al-arrow{min-width:52px;min-height:44px;justify-content:center;font-size:22px}
.al-dots{display:flex;gap:8px;justify-content:center;flex:1}.al-dot{width:14px;height:14px;padding:0;border-radius:50%;border:2px solid var(--ink-2);background:transparent;cursor:pointer}.al-dot.on{background:var(--rose);border-color:var(--rose)}
.al-facts{display:grid;grid-template-columns:auto auto;gap:6px 18px;margin:0;font-size:18px}.al-facts dt{color:var(--ink-2)}.al-facts dd{margin:0;font-weight:700;text-align:right}
.al-choices{display:flex;flex-wrap:wrap;gap:14px;justify-content:center;width:100%}
.al-choice{position:relative;display:grid;gap:6px;justify-items:center;width:min(190px,42%);padding:0;border:0;background:none;color:inherit;font:inherit;cursor:pointer}
.al-polaroid{position:relative;display:block;width:100%;background:#fff;padding:7px 7px 20px;border-radius:4px;box-shadow:0 4px 0 rgba(46,34,48,.18);transition:transform .15s}
.al-choice:nth-child(odd) .al-polaroid{transform:rotate(-2deg)}.al-choice:nth-child(even) .al-polaroid{transform:rotate(1.6deg)}
.al-choice.on .al-polaroid{box-shadow:0 0 0 4px var(--rose),0 4px 0 rgba(46,34,48,.18)}
.al-polaroid>.al-vis,.al-polaroid>.al-photo{aspect-ratio:4/3;min-height:0;overflow:hidden;border-radius:3px;background:#f9eedd}.al-choice .al-vis canvas{max-height:78%;width:auto}.al-choice .al-vis-word{box-shadow:none;padding:6px}.al-choice .al-vis-word b{font-size:22px}.al-choice .al-vis-badge img{width:56px;height:56px}
.al-choice-t{font-size:13px;line-height:1.35}
.al-cover-tag{position:absolute;top:-8px;left:50%;transform:translateX(-50%);background:var(--rose);color:#fff;font-size:12px;padding:1px 8px;border-radius:999px}
.al-stamp{position:absolute;right:-6px;bottom:-4px;display:grid;place-items:center;width:62px;height:62px;border-radius:50%;border:3px solid #c8324f;color:#c8324f;background:rgba(255,247,234,.88);transform:rotate(-14deg);font-family:var(--pix);line-height:1}
.al-stamp b{font-size:16px}.al-stamp small{font-size:10px}
.al-extra{border-top:2px dashed var(--line);padding-top:10px;width:100%}
.al-pair{display:grid;grid-template-columns:1fr 1fr;gap:12px;width:100%}.al-pair figure{margin:0;display:grid;gap:4px;background:#fff;padding:6px 6px 4px;border-radius:4px;box-shadow:0 3px 0 rgba(46,34,48,.16)}.al-pair figcaption{font-size:13px;text-align:center}
.al-cmp{position:relative;width:100%;max-width:560px;aspect-ratio:4/3;border-radius:6px;overflow:hidden;touch-action:none;cursor:ew-resize;background:#fff;box-shadow:0 0 0 6px #fff,0 6px 0 6px rgba(46,34,48,.16)}
.al-cmp>.al-photo{position:absolute;inset:0;height:100%}.al-cmp-front{position:absolute;left:0;top:0;bottom:0;overflow:hidden}.al-cmp-front .al-photo{width:560px;max-width:none;height:100%;aspect-ratio:auto}
.al-cmp-bar{position:absolute;top:0;bottom:0;width:4px;margin-left:-2px;background:#fff;box-shadow:0 0 0 1px rgba(46,34,48,.4)}.al-cmp-knob{position:absolute;top:50%;left:50%;width:30px;height:30px;margin:-15px;border-radius:50%;background:#fff;box-shadow:0 0 0 2px var(--ink)}
.al-cmp-l,.al-cmp-r{position:absolute;top:8px;background:rgba(46,34,48,.75);color:#fff;font-size:12px;padding:2px 8px;border-radius:6px}.al-cmp-l{left:8px}.al-cmp-r{right:8px}
.al-newfurn{display:grid;gap:6px;width:100%;max-width:520px;text-align:left}.al-furn summary{display:flex;align-items:center;gap:10px;cursor:pointer;padding:4px 6px;border-radius:8px;background:var(--paper)}.al-furn summary canvas{max-height:40px;width:auto}.al-furn p{margin:4px 0 0 12px}
.al-group{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:center;gap:6px 18px;padding:18px 12px 10px;border-radius:10px;background:linear-gradient(#f9eedd 0 62%,#d9b48a 62%);width:100%;box-shadow:inset 0 0 0 6px #fff}
.al-member{display:grid;justify-items:center;gap:2px;border:0;background:none;padding:4px;border-radius:10px;cursor:pointer;color:inherit;font:inherit}.al-member.on{background:rgba(217,86,111,.16)}.al-member-n{font-size:13px;background:#fff;border-radius:999px;padding:0 8px}
.al-member.new{order:9}.al-member.new .al-member-n{background:var(--honey)}
.al-list{margin:4px 0 0;padding-left:20px;text-align:left}
.al-wordgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;width:100%}
.al-wordcard{display:grid;gap:4px;padding:14px 8px;border-radius:12px;border:2px solid var(--line);background:#fff;cursor:pointer;color:inherit;font:inherit}.al-wordcard b{font-size:18px}
.al-wordshow{display:grid;gap:12px;justify-items:center;width:100%}.al-clue{display:grid;gap:2px;justify-items:center;padding:14px 22px;border-radius:12px;background:#fff;box-shadow:inset 0 0 0 2px var(--line)}.al-clue-zh{font-size:26px}
.al-answer{min-height:52px;display:grid;place-items:center;font-size:34px;letter-spacing:.06em}.al-mask{font-family:var(--pix);color:var(--ink-2)}
.al-wchip{display:inline-block;padding:3px 10px;border-radius:999px;background:#fff;border:2px solid var(--line);font-size:15px}
.al-eng-detail{display:grid;gap:12px}.al-sec{display:grid;gap:6px;padding:12px;border-radius:12px;background:var(--paper-2)}.al-sec h4{margin:0;font-size:17px}.al-sec p{margin:0}
.al-table{width:100%;border-collapse:collapse;font-size:14px}.al-table th,.al-table td{padding:5px 8px;border-bottom:1px solid var(--line);text-align:left}.al-table td.num{text-align:right}.al-table thead th{color:var(--ink-2);font-weight:400;font-size:13px}
.al-bars{display:flex;align-items:flex-end;gap:10px;height:120px;padding:6px 4px 0}.al-bar{flex:1;display:grid;grid-template-rows:1fr auto;height:100%;align-items:end;justify-items:center;gap:4px}.al-bar i{display:block;width:70%;max-width:42px;background:var(--rose);border-radius:4px 4px 0 0}.al-bar.gap i{background:none;border:2px dashed var(--line);height:20%!important}.al-bar span{font-size:12px;color:var(--ink-2)}
.al-quiz-stage{position:relative;width:100%;max-width:600px;margin:0 auto;border-radius:6px;background:#fff;padding:8px;box-shadow:0 4px 0 rgba(46,34,48,.18);touch-action:none}.al-quiz-stage>img{width:100%;display:block;image-rendering:pixelated;border-radius:3px}
.al-quiz-stage .al-photo{aspect-ratio:4/3}
.al-paw{position:absolute;margin:8px;box-sizing:border-box;border-radius:40% 40% 46% 46%;background:radial-gradient(circle at 50% 64%,#f0a6b4 0 26%,transparent 27%),radial-gradient(circle at 24% 30%,#f0a6b4 0 11%,transparent 12%),radial-gradient(circle at 42% 18%,#f0a6b4 0 11%,transparent 12%),radial-gradient(circle at 60% 18%,#f0a6b4 0 11%,transparent 12%),radial-gradient(circle at 77% 30%,#f0a6b4 0 11%,transparent 12%),#fff6ec;box-shadow:0 0 0 3px #3b2a37,0 4px 0 3px rgba(46,34,48,.25);cursor:grab;touch-action:none}
.al-paw:focus-visible{outline:3px solid var(--focus-ring);outline-offset:3px}.al-paw-grip{position:absolute;right:-10px;bottom:-10px;width:22px;height:22px;border-radius:50%;background:var(--honey);box-shadow:0 0 0 3px #3b2a37;cursor:nwse-resize}
.al-quiz-stage.preview .al-paw-grip,.al-paw.fixed .al-paw-grip{display:none}.al-paw.fixed{cursor:default}
.al-letter-card{display:flex;align-items:center;gap:12px;width:100%;padding:12px;border-radius:12px;border:2px solid var(--rose);background:#fff;color:inherit;font:inherit;cursor:pointer;text-align:left}
.al-env{flex:0 0 auto;width:54px;height:38px;background:#fff7ea;border:3px solid #3b2a37;border-radius:4px;position:relative;overflow:hidden}.al-env::before{content:'';position:absolute;left:-4px;right:-4px;top:-22px;height:40px;border:3px solid #3b2a37;transform:rotate(45deg) translate(6px,6px);transform-origin:center;background:#f0a6b4;width:30px;margin:auto}
.al-opts{display:grid;gap:8px;width:100%}.al-opt{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;border:2px solid var(--line);background:#fff;color:inherit;font:inherit;text-align:left;cursor:pointer;min-height:44px}.al-opt.on{border-color:var(--rose);background:rgba(217,86,111,.08)}
.al-wishnew{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:12px;align-items:start}
.al-weeks{display:grid;gap:6px}
.al-card-prev{display:grid;place-items:center;min-height:240px}.al-card-img{max-width:100%;max-height:60vh;border-radius:6px;box-shadow:0 4px 0 rgba(46,34,48,.18)}
.al-roomchip{position:absolute;left:10px;bottom:10px;z-index:5;display:flex;align-items:center;gap:6px;padding:4px 10px 4px 4px;border:0;border-radius:10px;background:#fff;box-shadow:0 0 0 3px #3b2a37,0 4px 0 3px rgba(46,34,48,.25);color:#3b2a37;font:inherit;font-size:13px;font-weight:700;cursor:pointer;transform:rotate(-3deg)}
.al-roomchip-ph{width:30px;height:24px;border-radius:2px;background:linear-gradient(#bfe0f4 0 55%,#d9b48a 55%);box-shadow:inset 0 0 0 3px #fff,0 0 0 1px #3b2a37}
@media (prefers-reduced-motion:no-preference){.al-roomchip{animation:al-nudge 1.2s ease-out 1}@keyframes al-nudge{0%{transform:translateX(-40px) rotate(-3deg);opacity:0}100%{transform:none rotate(-3deg);opacity:1}}}
body.lowmotion .al-roomchip{animation:none}
@media (max-width:640px){.al-latest{grid-template-columns:1fr}.al-wishnew{grid-template-columns:1fr}.al-big{font-size:19px}.al-stage{padding:12px;min-height:300px}.al-choice{width:min(170px,44%)}.al-cmp-front .al-photo{width:calc(100vw - 70px)}}
.al-family .al-member-n,.al-words .al-clue-zh{word-break:keep-all}
`;
  document.head.append(css);
})();

// tester tool: build the current (unfinished) week or month now, as a separate test issue "…-t"
Album.devPublish = async function (kind) {
  const today = AlbumDate.today(), key = (kind === 'w' ? AlbumDate.wkey(today) : AlbumDate.mkey(today)), P = AlbumDate.period(key);
  this.scan(); const ph = await this.photo(today); const doc = this.build(P, { room: this.layout(), ph });
  doc.key = key + '-t'; doc.test = true; await this.saveIssue(doc); this.unreadKeys = [doc.key]; AlbumUI.badge(); UI.closeWin('dev'); AlbumUI.open(doc.key);
};
