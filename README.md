# 任務清單 · 雙人委託欄

給兩個人一起用的公會委託欄 PWA：天氣與每日運勢、委託清單、地圖釘選、蓋章完成、獎勵券、EXP／連擊與離線 App 外殼。

**Live site:** https://sunny35235925.github.io/huntdate/

## 功能

- 今日出勤簡報：香港即時天氣、每日趣味運勢與出勤注意事項
- 兩位獵人的委託板：新增、編輯、完成、刪除、搜尋、篩選、拖拽排序
- Leaflet 地圖：點擊或拖曳圖釘、地點搜尋、使用目前位置
- 蓋章完成儀式、Web Audio 合成音效、EXP／等級／連擊、獎勵券
- PWA：可加到 iPhone、Android、華為手機的主畫面，App 外殼支援離線開啟
- 本機儲存與 JSON 匯出／匯入備份

## 重要說明

- 目前是**單機版 PWA**：資料只存在各自裝置的瀏覽器（`localStorage`），兩部手機**未會自動同步**。
- 這個 repo 只包含網站執行所需的靜態檔案；個人 API Key 不會上傳，AI 續寫用的 DeepSeek Key 只會存在使用者的瀏覽器。
- 地圖圖磚與地點搜尋使用 OpenStreetMap；需要網絡。

## 部署

本 repo 透過 GitHub Pages 發佈（`main` branch / root）。

更新檔案後，如改動了任何 App 外殼檔案，請把 `sw.js` 的 `CACHE_NAME` 版本加一，讓已安裝的 PWA 更新快取。
