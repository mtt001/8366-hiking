# 連結預覽卡（LINE og:*）自動換成下一次行程

LINE 等 App 的預覽卡讀的是 `docs/index.html` 的 `og:*` meta，爬蟲不執行 JavaScript，所以 HTML 檔本身必須正確。

## 運作方式

`python3 tools/set_og_card.py --auto [--today YYYY-MM-DD]`

1. 從 `docs/index.html` 找出所有 `<section class="plan" data-date=...>`，選第一個日期 >= 今天（Asia/Taipei）的行程。
2. 文字：`docs/plans/og-cards.json` 有該日期就用裡面的 `title` / `desc`；沒有就自動產生，例如
   `12/16 桃林鐵道/虎頭山｜8366 Go Hiking!`，說明用日期、時間與集合地點。日期和主題放最前面，因為 LINE 會截斷標題。
3. 圖片：沿用 `docs/plans/og-<MMDD>.png`。缺圖時合成；旁邊的 `.json` 記錄日期及活動圖路徑與 SHA-1，來源或日期改變時才重建。舊圖第一次遇到缺少 sidecar 時只補記錄，不重新渲染。合成只用該活動的專用圖（`data-art`），填滿中央正方形，因為 LINE 的小圖只取中央。LINE 預覽不播放動畫，所以輸出靜止畫面。
4. 改寫 `docs/index.html` 的 og 標籤並寫出 `docs/preview/<MMDD>.html`（分享用頁面，轉址到首頁）。
5. `og:image` 加上圖片位元組 SHA-1 前八碼的 `?v=`，讓 LINE 在圖片更新後重新抓取。沒有任何變更就不寫檔，印出 `no change`，結束碼 0（可重複執行）。

只用 Python 標準庫與 macOS `sips`。

## 自訂卡片文字

編輯 `docs/plans/og-cards.json`，以日期為 key：

```json
{
  "2026-12-09": { "title": "12/9 淡江大橋・八里水岸｜8366 Go Hiking!", "desc": "9:00 紅樹林站 2 號出口集合，船渡淡水" }
}
```

想換圖片就先放好自己的 `docs/plans/og-<MMDD>.png`（1200x630），腳本會直接使用。

## 排程（zsh 腳本，不耗 token）

`tools/og_autoupdate.sh`：在 `~/Sidekick-AI/lead/HIKING-OG-AUTO/repo`（專用 clone，不碰工作目錄）更新 main，執行 `--auto`；有變更就開分支、commit、push、`gh pr create`、`gh pr merge --merge`。日誌在 `~/Sidekick-AI/lead/HIKING-OG-AUTO/log.txt`。

`tools/launchd/ai.mt.8366-og-card.plist` 是每天 06:00 與 21:00 的範本（尚未安裝）。安裝：把 `REPO_PATH` 換成實際路徑，複製到 `~/Library/LaunchAgents/`，再 `launchctl load`。

## 讓 LINE 重新抓預覽

LINE 依網址快取預覽。分享 `https://mtt001.github.io/8366-hiking/preview/<MMDD>.html?v=N`，換卡片後把 `N` 加 1 即可強制重抓。

首頁會自動在網址加上 `?d=<MMDD>-<代碼>`（由 og 圖片、標題、說明算出），分享按鈕也用同一個網址，所以卡片一換，從網頁分享出去的網址就跟著換，LINE 會重新抓取。只有手動貼上不帶 `?d=` 的舊網址，才可能看到舊卡片。
