/* 壓測 bot 帳號 stress0001@purrcozy.test … 的密碼：由 bot-key.txt 推導（每個帳號不同）。
   這些帳號沒有任何後台權限，能做的事和遊戲的匿名帳號一樣（只能寫自己的資料），所以鑰匙放在 repo 裡沒有關係。 */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const KEY = fs.readFileSync(path.join(__dirname, 'bot-key.txt'), 'utf8').trim();
const email = i => 'stress' + String(i).padStart(4, '0') + '@purrcozy.test';
const pass = e => crypto.createHmac('sha256', KEY).update(e).digest('base64url').slice(0, 20);
module.exports = { email, pass };
