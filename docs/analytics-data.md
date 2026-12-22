# 數據紀錄與計算

遊戲 0.96.0、後台 0.6.0。給開發看；後台每個區塊旁的 i 是給使用者看的說明。

## 1. 資料流

| 步驟 | 位置 | 說明 |
|---|---|---|
| 事件 | `js/events.js`、`js/events-more.js` → `evt/{批次}` | 同意後才送；關閉分享就不記。欄位清單在兩個檔案開頭。14 個月後由 Firestore TTL（欄位 `exp`）刪除 |
| 玩家摘要 | `js/user-stat.js` → `users_stat/{uid}` | 註冊時間與方式、來源、里程碑、上線與做英文天數、同意狀態 |
| 同意紀錄 | `js/consent.js` → `consent/{uid}/log` | 只能新增 |
| 每日彙總 | `tools/admin-data.js` 的 `DT.job` → `stat_day/{日期}_{份}` | 後台監控分頁每天 06:30 後計算，重算最近 4 天。缺的日子在有「資料與匯出」修改權限的人打開數據頁時補上 |
| 頁面 | `tools/admin-data.js`、`tools/admin-data2.js` | 讀彙總和今天的事件，在瀏覽器裡計算。讀過的彙總存在瀏覽器快取 |

- 遊戲日：台灣時間 06:00 換日。
- 0.95.0 以前的日子由 `bday`、`lsess` 補算（列上有 `hs`），沒有入口、活動順序、金幣原因。
- 排除：`users_stat.test`、後台標成測試的帳號、壓力測試帳號。

## 2. stat_day

`{ v, day, i, parts, kind, n, data, sum, at }`。`kind` 為 `r`（玩家列）或 `v`（訪客列），`data` 是 JSON 字串，`sum` 是全日數字，只放在第 0 份。欄位說明在 `tools/stat-core.js` 開頭。

- 改公式：把 `V` 加 1，舊版本的日子會重算。
- 超過 14 個月（425 天）：只留 `sum`，玩家列清空。
- 刪除帳號：刪除 `evt`（uid）、`users_stat/{uid}`、`consent/{uid}`、`tickets`（uid）後，重算這個帳號上線過的日子，彙總裡就沒有他的列。

## 3. 公式

| 數字 | 算法 |
|---|---|
| DAU、WAU、DWAU、MAU | 最近 1、7、14、30 個遊戲日內進過房間的不重複帳號 |
| 有做英文 | 當天完成至少 1 回合英文 |
| D1、D3、D7、D14、D30、D60、D90 | 註冊日後第 N 天當天有上線 ÷ 註冊已滿 N 天的人 |
| 快流失、兩週以上沒來 | DWAU − WAU、MAU − DWAU |
| 每週學滿 3 天 | 最近 7 天有 3 天以上做英文 |
| 做了什麼才去做英文 | 當天第一次英文之前做完的每件事；3 分鐘內開始英文算轉換，另列 1 分鐘與 10 分鐘 |
| 看到入口 | 按鈕（`data-en`）在畫面上停留 1 秒以上 |
| 學會 | 第一次答對後，隔 7 天以上再遇到仍答對 |
| 成長率 | （新註冊 + 回流）÷ 流失 |
| 每個註冊成本 | 宣傳登記的花費 ÷ 同來源的註冊 |

分母不到 30 時，頁面顯示「N 人中 K 人」，不顯示百分比，也不下判斷。

## 4. 人工登記

| 集合 | 頁面 | 可以改的內建角色 |
|---|---|---|
| `milestones` | 實驗與大事記（`_conf` 存階段條件的人工確認） | 管理者、企劃 |
| `experiments` | 實驗與大事記 | 管理者、企劃 |
| `mkt_spend` | 宣傳 | 管理者、行銷 |
| `costs` | 財務 | 管理者、財務 |
| `tickets` | 客服 | 管理者、客服 |

## 5. 還沒有的功能

頁面顯示「尚未開始收集」。做功能時送出下面的事件或寫入集合，再在 `StatCore.build` 加上彙總。

| 功能 | 事件或集合 |
|---|---|
| 付費 | `offer_view`、`offer_open`、`parent_consent`、`checkout`、`pay_result`、`deliver`、`refund`、`sub_start`、`sub_renew`、`sub_cancel`；`orders`、`ledger`、`refunds`（只有伺服器能寫） |
| 家長 | `parent_view`、`parent_child`、`survey` |
| 班級 | `class_create`、`class_join`、`class_view` |
| 推播、邀請、活動 | `push_send`、`push_open`；`invite_send`、`invite_join`；`event_view`、`event_join`、`event_done` |

`orders` 至少要有 `state`（`paid` → `delivered`）和 `paidAt`，付款 5 分鐘後還沒發貨會發警報。

## 6. 警報

由監控分頁檢查，門檻在「自動警報」頁調整：每日彙總到 08:00 還沒完成、DAU 比上週同一天少 30%（上週至少 20 人）、每人事件量比前 7 天少 50%、費用到達預算 50%／80%／100%、付款後沒發貨。

## 7. 改版時

- 新的英文入口按鈕加 `data-en`；因為金幣不夠而不能按的購買按鈕加 `data-short`；商店裡的商品卡加 `data-goods`。
- 事件參數不能用 `e`、`k`、`t`、`q`（系統保留）。不能放姓名、Email、玩家輸入的文字。
- 新增商品或任務後執行 `node tools/build-item-names.cjs`，後台才有中文名稱。
- 測試：`node --test tests/events.test.cjs tests/stat-core.test.cjs`、`node tests/events-walk.cjs`、`node tests/admin-pages.cjs`、`npm run test:rules`。
