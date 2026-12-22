/* 產生 tools/item-names.json：後台「內容與金幣」用的商品名稱、任務名稱。
   新增商品或任務後執行一次（要先在專案根目錄開 http server）：node tools/build-item-names.cjs [http://localhost:8123] */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ locale: 'zh-TW' })).newPage(); await p.goto((process.argv[2] || 'http://localhost:8123') + '/index.html');
  await p.waitForFunction(() => { try { return ITEMS && PETS && TASK_DEFS && SUPPLIES && typeof Album !== 'undefined'; } catch (e) { return false; } }, null, { timeout: 90000 });
  const out = await p.evaluate(() => {
    const items = {}, tasks = {}, nm = d => d && (d.n || d.name) || '', put = (k, M) => { for (const id in M || {}) { const n = nm(M[id]); if (n) items[k + ':' + id] = String(n); } };
    put('item', ITEMS); put('wp', WALLPAPERS); put('fl', FLOORS); put('view', VIEWS); put('supply', SUPPLIES); put('pet', PETS); put('pettool', PET_TOOLS); put('petacc', PET_ACCS); if (typeof THEMES !== 'undefined') put('theme', THEMES);
    for (const k in TASK_DEFS) { let t = ''; for (const need of ['N', 5]) try { t = TASK_DEFS[k].t({ need, k }); if (t) break; } catch (e) { } if (t) tasks[k] = String(t); }
    return { items, tasks };
  });
  fs.writeFileSync(path.join(__dirname, 'item-names.json'), JSON.stringify(out)); console.log(Object.keys(out.items).length, 'items', Object.keys(out.tasks).length, 'tasks'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
