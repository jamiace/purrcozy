# 呼嚕小窩部署設定

這個 repo 只放部署設定，不放程式。程式在 [jamiace/html](https://github.com/jamiace/html) 的 `game/Purr_Cozy`。

- `deploy.json` 的 `ref`：要上線的 jamiace/html commit。改它並推上 main，GitHub Actions 就會部署。
- 發布流程：先改 UAT（jamiace/purrcozy-uat）→ 測完把同一個 `ref` 寫到正式（jamiace/purrcozy）。
- 退回：把 `ref` 改回上一版的 commit。

Pages 設定：Settings → Pages → Source 選 GitHub Actions，Custom domain 填 `deploy.json` 裡的 domain。
