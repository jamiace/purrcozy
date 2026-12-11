/* 呼嚕小窩 — Firebase 設定（Google / Email 登入 + 雲端存檔）
 *
 * 留空 → 遊戲照常運作，進度只存在玩家自己的瀏覽器。
 * 填好 → 右上角出現「登入」，玩家登入後進度自動存到你的 Cloud Firestore。
 *
 * 去哪裡拿這些值：
 *   Firebase 主控台 → 專案設定（齒輪）→ 一般 → 你的應用程式 → 網頁應用程式 </>
 *   → 「SDK 設定和配置」選「設定」，把 firebaseConfig 的內容貼過來。
 *
 * 這些值本來就會出現在網頁原始碼裡，不是密碼，可以放心推到 GitHub。
 * 真正保護資料的是 firestore.rules（每個人只能讀寫自己的存檔），記得照 README 部署規則。
 * 完整步驟請看 README.md 的「雲端存檔（Firebase）」。
 */
window.NOOK_FIREBASE = {
  apiKey: 'AIzaSyCZDorIT08dX1oqF4RZ8pTqDStl0pwWR_Q',                                   // ← 貼上（AIza 開頭）
  authDomain: 'pocket-nook.firebaseapp.com',
  projectId: 'pocket-nook',
  storageBucket: 'pocket-nook.firebasestorage.app',
  messagingSenderId: '290029663226',                        // ← 貼上（一串數字）
  appId: '1:290029663226:web:f4377fda4325faa13eaa43',                                    // ← 貼上（1: 開頭）
};

/* 存檔政策
 * devSaves：保留給舊設定用。用過開發者模式的存檔和一般存檔完全一樣：可以匯入雲端、上排行榜、配對組隊，
 *          存檔裡只會留一個 dev 紀錄，不影響任何功能。
 */
window.NOOK_SAVE_POLICY = {
  devSaves: 'flag',
};

/* 0.93.16 環境：UAT 與正式版共用同一個 Firebase 專案，資料分開放。
 *   正式版  purrcozy.ltrust.tw（以及其他網址）               → Firestore 根目錄（和以前一樣）
 *   測試    localhost、127.0.0.1（本機開分支測試時）          → Firestore env/uat/ 底下，不會動到正式資料
 * 帳號（Firebase Auth）和後台權限（admins、staff、roles）兩邊共用。
 * lsess、bday 會被「全部玩家一起查」（collection group），UAT 改名為 uat_lsess、uat_bday，正式版的查詢才不會混到 UAT。
 * 後台（tools/admin.html）登入後可以切換環境，選擇存在 localStorage 'purr-admin.env'。 */
window.PurrEnv = (() => {
  const host = location.hostname.toLowerCase();
  const hostEnv = /^purrcozy-uat\./.test(host) || ['localhost', '127.0.0.1'].includes(host) ? 'uat' : 'prod';
  const SHARED = new Set(['admins', 'staff', 'roles']), GROUPS = new Set(['lsess', 'bday']);
  const E = {
    hostEnv, env: hostEnv,
    label(env = E.env) { return env === 'uat' ? 'UAT' : env === 'load' ? '壓測' : '正式'; },
    /* 回傳一個 Firestore 模組的替身：doc()、collection()、collectionGroup() 依環境換路徑，其他照舊。 */
    /* 0.93.22：也支援壓測區 env/load/（lsess、bday 叫 load_lsess、load_bday），給後台和 tools/stress/ 的壓力測試用；遊戲本身只會是正式或 UAT。 */
    wrap(F, db, env = E.env) {
      if (env !== 'uat' && env !== 'load') return F;
      const seg = p => GROUPS.has(p) ? env + '_' + p : p;
      const fix = (a, rest) => {
        const parts = rest.flatMap(p => typeof p === 'string' ? p.split('/').filter(Boolean) : [p]).map(seg);
        return a === db && parts.length && !SHARED.has(parts[0]) ? [a, 'env', env, ...parts] : [a, ...parts];
      };
      return Object.assign({}, F, {
        doc: (a, ...r) => r.length ? F.doc(...fix(a, r)) : F.doc(a),
        collection: (a, ...r) => F.collection(...fix(a, r)),
        collectionGroup: (a, id) => F.collectionGroup(a, seg(id)),
        __purrEnv: env,
      });
    },
  };
  return E;
})();
/* UAT 時左下角顯示一個小標籤，避免把測試站當成正式站 */
if (window.PurrEnv.env === 'uat' && typeof document !== 'undefined' && !/\/tools\//.test(location.pathname)) {
  const tag = () => { if (document.getElementById('purr-env-tag')) return; const el = document.createElement('div'); el.id = 'purr-env-tag'; el.textContent = 'UAT';
    el.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:2147483000;background:#e07b00;color:#fff;font:700 11px/1 system-ui,sans-serif;padding:4px 7px;border-radius:6px;opacity:.85;pointer-events:none';
    document.body.appendChild(el); };
  if (document.body) tag(); else document.addEventListener('DOMContentLoaded', tag);
}
