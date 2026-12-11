#!/usr/bin/env node
/* 呼嚕小窩壓測：建立 bot 帳號 stress0001@purrcozy.test …（Email／密碼，密碼由 botpass.cjs 推導）
   node tools/stress/accounts.cjs --from 1 --n 1000 [--file .stress/accounts.json] [--conc 4]
   已經存在的帳號（EMAIL_EXISTS）會用推導的密碼登入確認。GitHub Actions：推 stress-accounts/<名稱> 分支，10 台機器各建 100 個。
   可以重複執行：已建立的會略過。Firebase 每個 IP 每小時大約只能建 100 個帳號，遇到上限會停下並顯示已建立幾個。 */
const fs = require('fs'), path = require('path');
const KEY = 'AIzaSyCZDorIT08dX1oqF4RZ8pTqDStl0pwWR_Q', REF = 'https://purrcozy.ltrust.tw/';
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const N = +arg('n', 1000), FILE = path.resolve(arg('file', path.join(__dirname, '..', '..', '.stress', 'accounts.json'))), CONC = +arg('conc', 4), FROM = +arg('from', 1);
fs.mkdirSync(path.dirname(FILE), { recursive: true });
const db = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { accounts: {} };
const save = () => fs.writeFileSync(FILE, JSON.stringify(db, null, 1));
const { email, pass } = require('./botpass.cjs');
async function post(url, body) { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Referer: REF }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, j }; }
let made = 0, stop = '';
async function one(i) {
  const e = email(i); if (db.accounts[e] && db.accounts[e].uid) return;
  const pw = pass(e);
  db.accounts[e] = { email: e, password: pw };
  let r = await post(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { email: e, password: pw, returnSecureToken: true });
  if (!r.ok && /EMAIL_EXISTS/.test(JSON.stringify(r.j))) r = await post(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`, { email: e, password: pw, returnSecureToken: true });
  if (!r.ok) { const m = (r.j.error && r.j.error.message) || r.status; if (/TOO_MANY|QUOTA|RESOURCE/.test(String(m))) { console.log(e, '碰到上限，等 2 分鐘再試'); await new Promise(r => setTimeout(r, 120e3)); return one(i); } console.log(e, '失敗', m); return; }
  db.accounts[e].uid = r.j.localId; made++; if (made % 10 === 0) { save(); console.log(new Date().toISOString().slice(11, 19), '已建立', made); }
}
(async () => {
  const todo = []; for (let i = FROM; i < FROM + N; i++) if (!(db.accounts[email(i)] && db.accounts[email(i)].uid)) todo.push(i);
  console.log('要建立', todo.length, '個');
  await Promise.all(Array.from({ length: CONC }, async () => { while (todo.length && !stop) await one(todo.shift()); }));
  save(); const total = Object.values(db.accounts).filter(a => a.uid).length;
  console.log(stop ? `碰到上限（${stop}），先停。` : '完成。', '這次建立', made, '個，總共', total, '個 →', FILE);
})();
