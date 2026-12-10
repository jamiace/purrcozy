// 警報發到 Telegram 群組（tools/admin.html 的 AM）：用假的 Firestore 和 Telegram 測綁定、發送、解除、超級群組升級。
// node --test tests/alert-tg-group.test.mjs
import { readFileSync } from 'fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const html = readFileSync(new URL(process.env.ADMIN_HTML || '../tools/admin.html', import.meta.url), 'utf8');
const a = html.indexOf('const AM_DEF='), b = html.indexOf('})();', html.indexOf('const AMD=(()=>{')) + 5;
const c = html.indexOf('const AM_VER='), d = html.indexOf('\n};', html.indexOf('const AM={')) + 3;
const ls = new Map();
function env() {
  const docs = new Map(), sent = [], mig = new Map();
  const ref = (...p) => ({ path: p.join('/') });
  const snap = (path) => { const v = docs.get(path); return { exists: () => v !== undefined, data: () => v, get: k => (v || {})[k], id: path.split('/').pop(), ref: { path } }; };
  const F = {
    doc: (db, ...p) => ref(...p), collection: (db, n) => ({ coll: n }), query: (c) => c, limit: () => 0, where: () => 0,
    getDoc: async r => snap(r.path),
    getDocs: async q => { const ds = [...docs.keys()].filter(k => k.startsWith(q.coll + '/')).map(snap); return { docs: ds, size: ds.length, forEach: f => ds.forEach(f) }; },
    setDoc: async (r, v, o) => { const cur = o && o.merge ? (docs.get(r.path) || {}) : {}; const out = { ...cur };
      for (const [k, x] of Object.entries(v)) out[k] = (o && o.merge && x && typeof x === 'object' && cur[k] && typeof cur[k] === 'object') ? { ...cur[k], ...x } : x; docs.set(r.path, out); },
    updateDoc: async (r, v) => docs.set(r.path, { ...docs.get(r.path), ...v }), deleteDoc: async r => docs.delete(r.path),
  };
  const fetch = async (url, o) => { const body = JSON.parse(o.body), method = url.split('/').pop();
    if (method === 'sendMessage') { if (mig.has(body.chat_id)) return { json: async () => ({ ok: false, description: 'Bad Request: group chat was upgraded to a supergroup chat', parameters: { migrate_to_chat_id: mig.get(body.chat_id) } }) };
      sent.push([String(body.chat_id), body.text]); }
    return { json: async () => ({ ok: true, result: method === 'getMe' ? { username: 'PurrCozyAlertBot' } : [] }) }; };
  const Admin = { me: { email: 'boss@x.com', role: 'super' } };
  const g = { localStorage: { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, v) }, $: () => null, firebase: async () => ({ F, db: {} }), msOf: v => v, fetch, Admin, ADMIN_VERSION: 'T' };
  const AM = new Function(...Object.keys(g), html.slice(c, d) + '\nreturn AM;')(...Object.values(g));
  ls.set('pc-alert-mon', JSON.stringify({ tg: '123456:' + 'A'.repeat(30) })); ls.delete('pc-alert-mon-st');
  AM.load(); AM.tgBot = 'PurrCozyAlertBot'; AM.say = () => {};
  docs.set('admins/boss@x.com', {}); docs.set('staff/staff@x.com', { active: true });
  docs.set('alertsub/boss@x.com', { on: true, min: 'warn', tgOn: true }); docs.set('alertlink/boss@x.com', { tg: '111' });
  // 跑一輪 tgLoop：餵一批 updates，之後停止
  AM.feed = async (ups) => { let n = 0; const ctl = new AbortController(); const orig = AM.tg.bind(AM);
    AM.tg = async (m, body, s) => { if (m === 'getUpdates') { if (n++) { ctl.abort(); throw Error('stop'); } return ups; } return orig(m, body, s); };
    await AM.tgLoop(ctl.signal); AM.tg = orig; };
  return { AM, docs, sent, mig };
}
const msg = (chat, text, extra = {}) => ({ update_id: Math.floor(Math.random() * 1e9), message: { chat: { id: chat, type: chat < 0 ? 'supergroup' : 'private', title: chat < 0 ? '呼嚕小窩警報' : undefined }, text, ...extra } });
const alert = { key: 'k1', level: 'warn', title: 'T', body: 'B', first: 1 };

test('群組：最高管理者的代碼綁定，私訊照舊，警報兩邊都收到', async () => {
  const { AM, docs, sent } = env();
  docs.set('alertcode/ABCD2345', { email: 'boss@x.com', at: Date.now() });
  await AM.feed([msg(-100777, '/start@PurrCozyAlertBot ABCD2345')]);
  assert.equal(docs.get('alertcfg/health').group.tg, '-100777');
  assert.equal(docs.get('alertlink/boss@x.com').tg, '111');            // 私訊綁定沒被改掉
  assert.match(sent.at(-1)[1], /綁定完成：這個群組/);
  sent.length = 0; const r = await AM.dispatch(alert, {});
  assert.deepEqual(sent.map(x => x[0]).sort(), ['-100777', '111']); assert.equal(r.tg, 2);
  sent.length = 0; await AM.dispatch({ ...alert, test: true }, {}, 'boss@x.com');   // 綁定的人按測試：群組也收到
  assert.equal(sent.length, 2);
  sent.length = 0; await AM.dispatch({ ...alert, test: true }, {}, 'staff@x.com');  // 別人按測試：群組不收
  assert.equal(sent.length, 0);
  assert.ok(AM.st.rcpt.some(x => x.group && x.link.tg === '-100777'));   // Firestore 掛掉時也能直接發
});
test('群組：一般聊天和給別的機器人的指令不回；/stop 解除', async () => {
  const { AM, docs, sent } = env();
  docs.set('alertcfg/health', { group: { tg: '-100777', by: 'boss@x.com' } }); await AM.recipients();
  await AM.feed([msg(-100777, '大家好'), msg(-100777, '/start@OtherBot X'), msg(-100777, 'ABCD2345')]);
  assert.equal(sent.length, 0);
  await AM.feed([msg(-100777, '/stop@PurrCozyAlertBot')]);
  assert.equal(docs.get('alertcfg/health').group, null); assert.match(sent.at(-1)[1], /已解除/);
  sent.length = 0; await AM.dispatch(alert, {}); assert.deepEqual(sent.map(x => x[0]), ['111']);
});
test('群組：非最高管理者的代碼不能綁群組', async () => {
  const { AM, docs, sent } = env();
  docs.set('alertcode/ZZZZ2345', { email: 'staff@x.com', at: Date.now() });
  await AM.feed([msg(-100777, '/start ZZZZ2345')]);
  assert.equal((docs.get('alertcfg/health') || {}).group, undefined); assert.match(sent.at(-1)[1], /只有最高管理者/);
});
test('私訊綁定照舊可用（含 /start@機器人）', async () => {
  const { AM, docs } = env();
  docs.set('alertcode/QQQQ2345', { email: 'staff@x.com', at: Date.now() });
  await AM.feed([msg(222, '/start QQQQ2345')]);
  assert.equal(docs.get('alertlink/staff@x.com').tg, '222');
});
test('群組升級成超級群組：發送時自動改用新 chat id', async () => {
  const { AM, docs, sent, mig } = env();
  docs.set('alertcfg/health', { group: { tg: '-5', by: 'boss@x.com', title: 'G' } }); mig.set('-5', -1009);
  const r = await AM.dispatch(alert, {}); assert.equal(r.err.length, 0);
  assert.equal(docs.get('alertcfg/health').group.tg, '-1009'); assert.equal(docs.get('alertcfg/health').group.title, 'G');
  assert.ok(sent.some(x => x[0] === '-1009'));
});
