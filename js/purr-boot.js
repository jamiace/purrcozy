/* Runs before game scripts, so the room never flashes during startup. */
window.PurrBoot = {
  visibleSince: null, minVisibleMs: 3000,
  values: { pixel: 0, cloud: 0 }, high: 0,
  set(part, value) {
    this.values[part] = Math.min(1, Math.max(0, value));
    const v = this.values, percent = Math.floor((v.pixel * .95 + v.cloud * .05) * 100);   // assets, scripts and sprites 0–95 %, cloud sign-in 95–100 %
    this.high = Math.max(this.high, percent);
    const bar = document.getElementById('load-progress');
    bar.value = this.high;
    document.getElementById('load-percent').textContent = this.high + '%';
    while (this.step <= this.high && this.step < 100) { this.event('load_step', { p: this.step, ms: this.spent() }); this.step += 25; }
  },
  text(key,args=[]){let lang;try{lang=localStorage.getItem('purr-cozy.language')}catch{}const text=this.strings?.[key]?.[lang]??this.strings?.[key]?.['zh-TW']??key;return text.replace(/\{(\d+)\}/g,(_,i)=>args[i]??'')},
  async minimumDisplay() { await this.appearanceReady; await new Promise(resolve => setTimeout(resolve,Math.max(0,this.minVisibleMs-(performance.now()-this.visibleSince)))); },
  message(text) { if(this.failed)return;document.getElementById('load-status').textContent = text; },
  fail(text) { this.failed=true;this.event('load_step', { p: this.high, ms: this.spent(), fail: true, code: String(text || '').slice(0, 60) });this.open('fail', { code: String(text || '').slice(0, 60) });document.body.classList.remove('purr-save-choice'); document.getElementById('load-status').textContent=text; document.getElementById('load-retry').hidden = false; this.trouble('load', String(text||'').slice(0,60), text, Math.round(performance.now())); },
  // 0.93.12: the new build could not be prepared and the last complete one is started instead
  recover(text) { this.failed=false; document.getElementById('load-retry').hidden = true; if (text) this.message(text); },
  /* 0.93.12: problems found before the game scripts exist wait here (localStorage) and js/trouble.js sends them.
     Same fields as Trouble.note(): kind, code, msg, ms. */
  /* 0.95.0: opening the page and each quarter of the loading, for the funnel. They wait here (localStorage) for js/events.js,
     which sends them once the player has signed in and agreed; Google Analytics gets the loading steps directly. */
  step: 25,
  event(k, p) {
    try { if (localStorage.getItem('purr-cozy.ga.off') === '1') return;
      if (k === 'load_step' && window.gtag) gtag('event', k, { value: p.p, load_ms: p.ms, error_code: p.code });
      if (typeof Ev !== 'undefined' && Ev.S) return Ev.ev(k, p);
      const q = JSON.parse(localStorage.getItem('purr-cozy.evt.boot') || '[]').slice(-40); q.push({ k, p, t: Date.now() }); localStorage.setItem('purr-cozy.evt.boot', JSON.stringify(q)); } catch (e) { }
  },
  /* 0.97.0: seconds the player really waited: time on another tab and time spent on the save choice, login or consent window is left out. */
  own: 0, ownAt: 0,
  spent() {
    const now = performance.now(), b = document.body, busy = document.hidden || !!b && b.classList.contains('purr-save-choice') || [...document.querySelectorAll('.win[data-id="logingate"],.win[data-id="consent"],.win[data-id="cloudpick"]')].some(w => !w.hidden && w.offsetParent !== null);
    if (!busy) this.own += now - this.ownAt; this.ownAt = now; return Math.round(this.own);
  },
  /* 0.97.0: how far each opening of the game gets, also for people who leave before signing in (js/events.js can only send after consent).
     opens/{random number of this opening}_{step}, create only, written over REST so it works before the game scripts and without any account.
     Steps: open load gate login ask agree room · fail (could not load) · authfail · no (declined) · left (gone before the room; p = loaded %, sec).
     Holds no visitor, account or device number: the random number exists only while the page is open. Off together with "share play records". */
  O: { key: 'AIzaSyCZDorIT08dX1oqF4RZ8pTqDStl0pwWR_Q', project: 'pocket-nook', id: '', sent: {}, left: 0, who: '' },
  device() {
    const ua = navigator.userAgent || '', ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), phone = /iPhone|iPod|Android.*Mobile/.test(ua);
    return { dev: phone ? 'phone' : ipad || /Android/.test(ua) ? 'tablet' : 'desktop', os: ipad || /iPhone|iPod/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'windows' : /Macintosh/.test(ua) ? 'mac' : /CrOS/.test(ua) ? 'chromeos' : 'other',
      br: /Edg/.test(ua) ? 'edge' : /SamsungBrowser/.test(ua) ? 'samsung' : /OPR\//.test(ua) ? 'opera' : /Firefox|FxiOS/.test(ua) ? 'firefox' : /Chrome|CriOS/.test(ua) ? 'chrome' : /Safari/.test(ua) ? 'safari' : 'other',
      pwa: !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true };
  },
  open(step, p = {}) {
    try {
      const O = this.O, ls = localStorage; if (O.sent[step] || !/^https?:$/.test(location.protocol) || navigator.webdriver && !window.NOOK_TEST || window.NOOK_ENV === 'artifact' || /bot|crawl|spider|headless/i.test(navigator.userAgent) && !window.NOOK_TEST || ls.getItem('purr-cozy.ga.off') === '1') return;
      if (!O.id) {
        const a = new Uint8Array(12); crypto.getRandomValues(a); O.id = [...a].map(x => (x % 36).toString(36)).join(''); O.day = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
        const n = (+ls.getItem('purr-cozy.opens') || 0) + 1; ls.setItem('purr-cozy.opens', String(n)); O.who = ls.getItem('purr-cozy.vid') ? 'known' : n === 1 ? 'new' : 're';
      }
      O.sent[step] = 1; const u = (window.PURR_UTM || {}).session || {}, S = typeof Game !== 'undefined' && Game.S, cut = (v, n) => String(v == null ? '' : v).slice(0, n), now = new Date(), exp = new Date(now); exp.setMonth(exp.getMonth() + 14);
      const d = Object.assign({ v: 1, o: O.id, st: step.replace(/\d+$/, ''), day: O.day, who: O.who, p: this.high, ms: this.spent(), sec: Math.round(performance.now() / 1000), code: cut(p.code, 60), nw: !!p.nw,
        src: cut(u.src, 100), med: cut(u.med, 100), camp: cut(u.camp, 100), cont: cut(u.cont, 100), ia: cut(window.PURR_INAPP, 20), ver: cut((window.PURR_BUILD || window.PURR_EARLY_BUILD || {}).version, 16), test: !!(S && S.flags && (S.flags.tester || S.flags.dev)) }, this.device());
      const host = location.hostname.toLowerCase(), pre = /^purrcozy-uat\./.test(host) || host === 'localhost' || host === '127.0.0.1' ? 'env/uat/' : '', fields = { exp: { timestampValue: exp.toISOString() } };
      for (const k in d) fields[k] = typeof d[k] === 'boolean' ? { booleanValue: d[k] } : typeof d[k] === 'number' ? { integerValue: String(d[k]) } : { stringValue: d[k] };
      if (window.NOOK_TEST) return void (window.__opens = window.__opens || []).push(d);
      const base = 'projects/' + O.project + '/databases/(default)/documents';
      fetch('https://firestore.googleapis.com/v1/' + base + ':commit?key=' + O.key, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ writes: [{ update: { name: base + '/' + pre + 'opens/' + O.id + '_' + step, fields }, currentDocument: { exists: false }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }] }) }).catch(() => { });
    } catch (e) { }
  },
  gone() { if (!this.O.sent.room && this.O.left < 3) this.open('left' + ++this.O.left); },
  TQ: 'purr-cozy.trouble.q',
  trouble(kind, code, msg, ms) {
    if (kind === 'enter') { this.event('load_step', { p: 100, ms: Math.round(ms || 0) }); this.open('load'); }   // the bar itself can stop at 98 %: the room is there
    try { if (window.Trouble && Trouble.note) return Trouble.note(kind, { code, msg, ms });
      const q = JSON.parse(localStorage.getItem(this.TQ) || '[]'); if (q.length >= 30) return;
      if (kind !== 'enter' && q.some(r => r.kind === kind && Date.now() - r.t < 600e3)) return;
      q.push({ kind, code: String(code || '').slice(0, 60), msg: String(msg || '').slice(0, 300), ms: Math.max(0, Math.round(ms || 0)), n: 1, active: !document.hidden, t: Date.now(), ver: String((window.PURR_BUILD || window.PURR_EARLY_BUILD || {}).version || '').slice(0, 16) });
      localStorage.setItem(this.TQ, JSON.stringify(q)); } catch (e) { }
  },
};
{ const u = (window.PURR_UTM || {}).session || {}; PurrBoot.event('page_open', { src: u.src, med: u.med, camp: u.camp, cont: u.cont, ref: u.ref, inapp: window.PURR_INAPP || '' }); PurrBoot.open('open'); }
PurrBoot.clock = setInterval(() => PurrBoot.spent(), 250);   // stopped by js/events.js when the player is in the room
document.addEventListener('visibilitychange', () => { PurrBoot.spent(); if (document.hidden) PurrBoot.gone(); });
addEventListener('pagehide', () => PurrBoot.gone());
/*BOOT_STRINGS_START*/
PurrBoot.strings={"bootResourceBusy":{"zh-TW":"人有點多，排隊下載中，請稍等…","zh-CN":"人有点多，排队下载中，请稍等…","ja":"混み合っています。順番にダウンロード中です。少しお待ちください…","en":"Busy right now. Waiting in line to download…"},"bootResourceSecure":{"zh-TW":"素材預載需要 HTTPS 或 localhost，請透過網站開啟遊戲。","zh-CN":"素材预载需要 HTTPS 或 localhost，请通过网站打开游戏。","ja":"素材の事前読み込みには HTTPS または localhost が必要です。Web サイトからゲームを開いてください。"},"bootResourceHTTP":{"zh-TW":"下載素材失敗（HTTP {0}）","zh-CN":"下载素材失败（HTTP {0}）","ja":"素材のダウンロードに失敗しました（HTTP {0}）"},"bootResourceManifest":{"zh-TW":"素材清單驗證失敗，請重新載入。","zh-CN":"素材清单验证失败，请重新加载。","ja":"素材一覧の検証に失敗しました。再読み込みしてください。"},"bootResourceVersion":{"zh-TW":"素材版本不一致，請重新載入。","zh-CN":"素材版本不一致，请重新加载。","ja":"素材のバージョンが一致しません。再読み込みしてください。"},"bootResourceFile":{"zh-TW":"素材驗證失敗：{0}","zh-CN":"素材验证失败：{0}","ja":"素材の検証に失敗しました：{0}"},"bootResourceBundle":{"zh-TW":"素材包驗證失敗。","zh-CN":"素材包验证失败。","ja":"素材パッケージの検証に失敗しました。"},"bootResourceDecode":{"zh-TW":"準備畫面 {0}%","zh-CN":"准备画面 {0}%","ja":"画面を準備中 {0}%"},"bootResourceProgress":{"zh-TW":"下載遊戲素材 {0}%（第一次大約 1 分鐘，之後開啟會很快）","zh-CN":"下载游戏素材 {0}%（第一次大约 1 分钟，之后打开会很快）","ja":"ゲーム素材をダウンロード中 {0}%（初回は1分ほど。次からはすぐ開きます）"},"bootResourceMissing":{"zh-TW":"本機素材遺失：{0}","zh-CN":"本机素材丢失：{0}","ja":"端末内の素材が見つかりません：{0}"},"bootResourceUnlisted":{"zh-TW":"素材未列入清單：{0}","zh-CN":"素材未列入清单：{0}","ja":"素材一覧に登録されていません：{0}"},"bootResourceNoBuild":{"zh-TW":"無法讀取 version.json，請檢查網路後重試。","zh-CN":"无法读取 version.json，请检查网络后重试。","ja":"version.json を読み込めません。通信状況を確認して再試行してください。"},"bootResourceFormat":{"zh-TW":"版本或素材清單格式不正確。","zh-CN":"版本或素材清单格式不正确。","ja":"バージョン情報または素材一覧の形式が正しくありません。"},"bootResourceScript":{"zh-TW":"無法載入：{0}","zh-CN":"无法加载：{0}","ja":"読み込めません：{0}"},"bootResourceCss":{"zh-TW":"無法載入介面樣式：{0}","zh-CN":"无法加载界面样式：{0}","ja":"画面のスタイルを読み込めません：{0}"},"bootScriptFailure":{"zh-TW":"遊戲啟動未完成，請重新載入；若持續發生，請檢查網路連線。","zh-CN":"游戏启动未完成，请重新加载；如持续发生，请检查网络连接。","ja":"ゲームを起動できませんでした。再読み込みしても解決しない場合は、通信状況を確認してください。"},"bootResourceRepair":{"zh-TW":"正在修復舊版本素材快取……","zh-CN":"正在修复旧版本素材缓存……","ja":"旧バージョンの素材キャッシュを修復しています……"}};
/*BOOT_STRINGS_END*/
Object.assign(PurrBoot.strings,{"bootSlow":{"zh-TW":"（載入比平常久，可以按「重新載入」再試一次）","zh-CN":"（加载比平常久，可以按「重新加载」再试一次）","ja":"（いつもより時間がかかっています。「再読み込み」でやり直せます）","en":"(This is taking longer than usual. You can press Reload.)"},"bootOldBuild":{"zh-TW":"新版本暫時下載不到，先用上一版進入…","zh-CN":"新版本暂时下载不到，先用上一版进入…","ja":"新しいバージョンを取得できないため、前のバージョンで起動します…","en":"The new version is not available yet; starting the previous one…"}});
PurrBoot.appearanceReady = document.querySelector('.purr-splash img').decode().catch(() => {}).then(() => new Promise(resolve => requestAnimationFrame(() => { PurrBoot.visibleSince=performance.now(); resolve(); })));
/* 0.93.12: still on the loading screen after 60 s (11/12: players waited 30–49 minutes at 0%): offer the reload button
   while loading goes on, and note it once for the back office. */
setTimeout(() => { if (!document.body.classList.contains('purr-loading') || PurrBoot.failed) return;
  const r = document.getElementById('load-retry'); r.hidden = false; const s = document.getElementById('load-status'); s.textContent = s.textContent + ' ' + PurrBoot.text('bootSlow');
  PurrBoot.trouble('load', 'slow60', s.textContent, Math.round(performance.now())); }, 60000);
document.getElementById('load-retry').addEventListener('click', () => { const url=new URL(location.href);url.searchParams.set('refresh',String(Date.now()));location.replace(url.href); });
window.addEventListener('error', e => {
  if (!document.body.classList.contains('purr-loading')) return;
  if (e.target?.dataset?.retry) return;   // 0.93.6: bootstrap will load this script again (busy server)
  if (/^https:\/\/([\w-]+\.)*(youtube|googletagmanager|google-analytics|gstatic)\.com\//.test(e.target?.src || '')) return;   // 0.97.0: music and statistics blocked by a school network must not look like a failed start
  if (e.target?.tagName === 'SCRIPT' || e.error) PurrBoot.fail(PurrBoot.text('bootScriptFailure'));
}, true);
