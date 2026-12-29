# 交接記錄：任務清單 · 雙人委託欄

- **最後更新：** 2026-12-30（Asia/Hong_Kong）
- **專案位置：** 專案根目錄（本文件所在資料夾）
- **原始工作位置：** 已整合到目前專案根目錄，不再保留其他副本。
- **目前狀態：** 可用的單機 PWA 網頁版（v0.5.2，已改名「任務清單」）；主要功能、沉浸式音效／蓋章儀式、拖拽排序、角色數值、紙本主題、今日出勤簡報、可輪播首頁插畫、DeepSeek AI 續寫、30 天自動歸檔／歷史、二人獎勵券、生日星座與運勢 API provider 已完成並測試（AI 以本機 mock 上游驗證，未用真實 API Key 實測）。未部署上網、未做雙人雲端同步、未包成原生 App、未在實體 iPhone／華為手機測試。
- **背景進程：** 第三／五／六／八輪啟動的測試伺服器（4174／4175）與 mock AI（4181）收工前已關閉；沒有背景進程或瀏覽器分頁需要清理。**用戶自己開的 4173 `npm start` 程序在第三輪開始時已在運行，不是本 agent 啟動的；如用戶未曾重開，舊伺服器程式不會有 `/api/gallery`、`/api/ai/continue` 路由，提醒 Ctrl+C 重開。**
- **舊有壓縮包：** 上一版 `huntdate-app.zip`（若仍存在）；本輪修改直接落在目前專案資料夾，未重新打包。

## 用戶的需求

1. 想做一個類似《魔物獵人》任務欄的私人工具，給兩個人使用。
2. 兩人都可以發佈委託；委託要在地圖上標示地點；可以標記完成與否。
3. 最終想做成 App，但兩人的手機涵蓋 Android、Apple 和華為；所以先做網頁，並要求保留日後做成 App 和擴充所需的東西。
4. 本輪指示：接手這個項目並修改網頁；依 `參考\參考.txt` 加入儀式感、音效、世界觀文案、羊皮紙／木框／火漆質感、拖拽排序、EXP／等級／連擊等遊戲化回饋。
5. 第三輪指示：配色太醜、AI 感重；首頁「夜深了，獵人 A／今日想一齊去邊？／把想做的事寫成委託…」沒用，改成天氣／運勢／注意事項；加入圖片（先放兔子參考）並開一個可丟圖片輪換的資料夾／檔案；委託表單加入「AI 續寫」，簡單寫「買菜」就生成完整委託，先用 DeepSeek API。

## 上一輪已完成（仍然有效）

### 介面與功能

- 原創品牌「任務清單 GUILD QUEST BOARD」風格，沒有使用遊戲商標、角色或素材；羊皮紙任務卡、星級、印章、地圖圖釘。
- 兩位獵人可各自改名；可選擇「這部裝置目前由誰使用」；委託會記錄張貼人及達成者。
- 委託列表：全部／待出發／已完成、完成度圓環與統計。
- 張貼委託：名稱、類別（美食／散步／玩樂／冒險／日常）、難度 1–5 星、說明、出發時間（可留空）、地點。
- 地圖選點：Leaflet 地圖、點擊或拖動圖釘、地點搜尋、使用目前位置。
- 地圖頁：圖釘顯示待出發／已完成、地圖篩選、圖釘點擊後顯示摘要、可直接完成或打開詳情。
- 委託詳情：完成／改回待出發、編輯、刪除（自訂確認對話框）、在地圖查看。
- 完成切換有「復原」toast；列表、進度環和地圖同步更新。
- 表單及設定驗證、錯誤訊息、字數計數、彈出層焦點限制、Esc 關閉、返回焦點。
- 設定：改名、切換使用者、離線／安裝說明、匯出 JSON 備份、匯入備份（有確認及格式驗證）、清除範例、清除全部。
- 首次開啟有 4 張範例委託（3 待出發、1 已完成）。
- 同源其他分頁透過 `BroadcastChannel` 及 `storage` 事件同步。
- PWA：Manifest、192／512／maskable 圖示、Apple touch icon、favicon、主畫面捷徑 `?action=new`、Service Worker 快取 App 外殼。
- 零第三方執行期依賴安裝：Leaflet 1.9.4 已放在 `vendor/`；沒有 Google 服務、外部字體或 CDN。

## 本輪新增（2026-12-30）

### 沉浸式互動

- **印章完成儀式**：列表卡片完成時，紅色大印章由上方落下，`scale(2.5) → scale(1)` 配 `cubic-bezier(0.2,1.55,0.35,1)` 回彈，卡片同步震一下；標題被手繪感紅筆劃線掃過；14 粒墨點／金粉粒子四散；最後留下旋轉的 `CLEAR!` 印記與靜態紅劃線。
- **非列表情境的蓋章**：在詳情面板、地圖摘要或篩選後卡片已隱藏的完成操作，會改用 `fxLayer` 上的全域蓋章（同樣有印章、砰！、粒子和橫向閃光），位置取自原本按鈕的畫面座標。
- **Web Audio 音效**：新增 `js/sfx.js`，全部即時合成、不下載音檔：懸停喀噠、翻紙、張貼解鎖、蓋章重擊、D 大調和弦、升級號角、連擊提示、復原、撕紙、老式手機震動。右上角新增喇叭靜音鈕，偏好存於 `localStorage` 的 `huntdate:sfx:v1`；首次手勢時解鎖 AudioContext；不支援時自動靜默。
- **手機觸覺**：完成或升級時如瀏覽器支援 `navigator.vibrate`，會短震；`prefers-reduced-motion` 下跳過粒子與大部分動效。
- **世界觀文案**：`CATEGORIES` 加入 `questType`／`verb`，卡片、詳情、地圖摘要的標題自動組成如「【物資補給】調達：街市補給兩餸一湯」、「【緊急委託】討伐：季度財務報表」。表單、提示、按鈕、toast 與設定文案同步改成委託語氣；實測張貼「季度財務報表」會顯示「【緊急委託】討伐：季度財務報表」。
- **質感**：羊皮紙加入 SVG 雜訊顆粒；委託列表包進木質佈告板（木紋漸層、黃銅鉚釘、內陰影）；等級徽章製成火漆印章；保留原有襯線字體系統，不載入外部字體。

### 角色數值與排序

- **狀態欄**：新增 `#hunterStatus`，顯示火漆章等級、稱號、EXP 條（`width 0.5s ease-out`）、賞金、已達成數、今日連擊。`#hunterLevel`、`#hunterExpFill` 等 DOM 已加入 cacheDom。
- **升級**：EXP 跨過門檻時，延遲約 1.05 秒（先讓蓋章完成）顯示全螢幕 `LEVEL UP!` 卡與閃光，約 2.7 秒後自動收起；取消完成會把等級／EXP／賞金／連擊即時退回。
- **連擊**：同一獵人今日完成的委託數；達 2 項起右上角固定顯示 `Nx COMBO!` 火焰徽章，完成時脈衝；第 3 項會有額外老式手機震動音。
- **拖拽排序**：新增 `js/sortable.js`（`QuestBoardSorter`）。滑鼠可拖整張卡，觸控與鍵盤用 `[data-drag-handle]` 提手；拖拽時 ghost 跟手旋轉放大、原位置成虛線空位、其餘卡片用 FLIP 平滑讓位；Esc／失焦會取消並還原；drop 後 toast「委託次序已更新」。
- **鍵盤排序**：提手聚焦後 `←/↑`、`→/↓`、`Home`、`End` 可移動，完成後焦點留在被移動卡片的提手並提示「已移到第 N 位」。
- **排序持久化**：以 `state.quests` 陣列次序為準，新委託置頂；`reorderQuests()`、`applyVisibleOrder()` 為純函數，後者讓篩選檢視排序只重排可見項目、保留隱藏項目位置。
- **數值持久化**：EXP／等級／賞金／連擊全部由 `getHunterProgress(quests, profileId, now)` 從委託狀態、難度、完成人與完成時間即時推算，不新增 schema 欄位；因此復原、刪除、匯入或跨分頁同步都不會數值漂移。`SCHEMA_VERSION` 維持 1，儲存 key 仍是 `huntdate:guild:v1`。

### 介面／響應式

- 頂欄加入音效鈕；窄螢幕（≤480px）收起稱號文字，只留頭像與下拉箭頭，避免四個控制項擠爆 360–390px 寬度。
- 狀態欄在 ≤820px 改為直向堆疊；驗證 390×800 與 360×780 無橫向溢出（iframe 模擬手機視口）。
- 桌面 1280×800 首屏可同時看到 hero、公會進度、獵人狀態欄與委託榜開頭；縮小了公會進度卡與區塊間距，讓卡片更早出現。

### 自動測試與實測

- `npm test`：**31 項**資料層測試全部通過。新增覆蓋：委託前綴、難度 EXP／賞金、等級曲線、今日連擊與取消完成回退、手動排序、篩選排序合併、拒絕重複／未知 ID。
- 測試檔尾加入 `process.exitCode = 1`（有失敗時），令 CI／npm 能正確收到失敗訊號。
- 靜態檢查：116 個 cacheDom ID 全部存在、SVG symbol 引用全部存在、CSS 大括號成對、Service Worker 清單檔案全部存在。
- 用瀏覽器實測（Chromium via 內建瀏覽器工具，1280×800）：
  - 首屏與委託榜版面、傾斜卡片、木框、狀態欄；
  - 點擊「蓋章完成」：印章置中於卡片、卡片不再被撐高（曾修過一個 `.quest-card > *` `position: relative` 蓋過印章 `absolute` 的 bug）；
  - 完成後 EXP 40 → 100、等級 1 → 2、`LEVEL UP!` 出現、`0 / 150`；取消完成即回退至 Lv.1、40 / 100；
  - 第二項完成顯示 `2x COMBO!` 火焰徽章，toast 附連擊提示；
  - 靜音鈕雙向切換、`aria-pressed`／圖示／label／localStorage 同步，console 無錯誤；
  - 以合成 PointerEvents 驗證滑鼠拖拽：`[market, promenade, peak, dessert]` → `[promenade, peak, market, dessert]`，DOM 與 localStorage 一致，ghost／placeholder 正確清理；
  - 鍵盤 ArrowRight 移動成功、焦點留在提手、toast 顯示「已移到第 2 位」；
  - 表單開啟、空表單驗證錯誤、張貼新委託全流程（地圖點擊選點 → 填地點 → 提交）成功，新卡排在首位並顯示「【緊急委託】討伐：季度財務報表」；
  - 詳情面板、地圖頁（OSM 圖磚可載入）、設定面板文案正常。
- 用 390×800、360×780 iframe 視口檢查手機版面與溢出；**未**在實體手機或真實觸控裝置上拖拽測試。
- 未重新做完整離線測試（上一輪已通過）；Service Worker 清單已加入 `js/sfx.js`、`js/sortable.js`，`CACHE_NAME` 升至 `huntdate-shell-v12`。

### 更新後仍見舊版問題的修正

- 原因：舊 Service Worker 之前對所有同源檔案使用 cache-first，即使 `npm start` 已讀到新檔案，舊分頁仍可能由舊快取供應；第一次重載後舊頁面亦未必即時換新。
- `sw.js` 已改為**網絡優先、失敗才回退快取**；導航請求成功時同步更新 `./index.html` 快取。
- 由舊 shell 快取升級到新版本時，`activate` 會刪除舊快取、`clients.claim()`，並對現有視窗分頁呼叫 `client.navigate(client.url)` 自動重新載入；首次安裝（沒有舊 shell 快取）不會重載。
- 本機伺服器 `scripts/serve.mjs` 對 `sw.js` 回傳 `Cache-Control: no-store`，其餘檔案 `no-cache`。
- 第二輪當時設定頁版本字串顯示 `任務清單 v0.2.0 · 資料格式 v1 · 本機儲存`；第三輪曾升至 v0.3.0，第四輪改名時升至 v0.3.1，第五輪加入歷史與獎勵券升至 v0.4.0，第六輪加入生日／運勢 API 升至 v0.5.0，第七輪修正 hover 音效升至 v0.5.1，第八輪把完成委託的蓋章音效調柔和升至 **v0.5.2**（`package.json`、`APP_VERSION`、HTML 初值三處同步），目前快取為 `huntdate-shell-v18`。
- 若用戶瀏覽器仍由更舊的 SW 控制：先確認終端機 `npm start` 仍在 4173、開啟 `http://127.0.0.1:4173`，然後重新整理一次（新 SW 安裝後會自動再載入）；仍不行才用 Ctrl+Shift+R 或 DevTools → Application → Service Workers → Unregister／Clear storage。
- 實測：在仍留有 v11 快取的瀏覽器環境開啟後，SW 更新至當時的 v12、caches 只剩 `huntdate-shell-v12`、console 無錯誤；`sw.js` 回應 `Cache-Control: no-store`。第三輪已再升 v13，網絡優先策略沿用。

## 第三輪新增（2026-12-30）

### 紙本公會報主題（取代深綠金字）

- 新增 CSS 主題層（`css/app.css` 末尾「Paper & ink theme」）：暖紙 `#ece2ce`、墨黑 `#2c2620`、朱砂 `#b0472f`、松綠 `#2f4a44`、胡桃木。深色只用於公會進度卡、獵人狀態列、底部導航、toast、地圖側欄與蓋章層，形成紙上印刷品的層次，而不是整頁發光漸層。
- 去除多數英文大寫小標（GUILD PROGRESS／HUNTER STATUS／CONTRACT LOG／NEW CONTRACT／GUILD SETTINGS／PIN THE PLACE 等）改為中文；按鈕由膠囊改成 12px 圓角平色朱砂；filter 改成墨色 active。品牌 icon-crest、favicon.svg 與 `generate_icons.py` 配色同步換成松綠／米白／朱砂並重新產生 PWA 圖示。
- 保留卡片傾斜、木質佈告板、羊皮紙噪點、印章、EXP、連擊、升級、拖拽等上一輪功能。

### 今日出勤簡報（取代空泛 hero 文案）

- 首頁不再顯示「夜深了，獵人 A／今日想 一齊去邊？／把想做的事寫成委託…」。新 hero：日期＋「獵人 A 的值勤簡報」、大標「今日 出勤簡報」、天氣卡、今日運勢卡（標明「趣味」）、注意事項卡、插畫畫廊、兩個主要按鈕；公會進度卡仍在右側。
- `js/daily.js` 提供純函數：`getDailyFortune(now, profileId)`（依日期與獵人 id 的 FNV-1a hash 決定，8 組運勢，含大吉／中吉／小吉／吉、宜、忌、幸運色、幸運方位、短句）、`getDailyNotice(now)`（10 條香港日常出勤提醒，按日期輪換）、`getWeatherInfo(code, isDay)`、`describeWeather(data)`、`buildWeatherUrl()`。
- 天氣：開啟首頁時向 Open-Meteo 查香港（22.3193, 114.1694）目前溫度、體感、WMO code、今日高低溫與降雨機會。結果快取 `localStorage` 的 `huntdate:weather:v1` 30 分鐘；離線／失敗時有舊資料用舊資料，否則顯示「未能取得即時天氣／請查看香港天文台」。卡片標示 Open-Meteo 來源。
- 運勢與注意事項在每次 `renderAll()`、切換使用者、回到頁面時重算；日期不會變時結果固定，兩部裝置看到同一運勢（只看日期與 profile id）。
- 響應式：≥1121px 左文字＋右 220px 畫廊；1120px 以下、≥900px 畫廊收窄至 188px、運勢／注意事項上下排；≤899px hero 單欄；≤640px `display: contents` 把順序改成 文字卡 → 兩個按鈕 → 畫廊（畫廊不再把 CTA 擠到摺線下）；≤560px 運勢／注意事項再上下排。

### 首頁插畫輪播

- 新增 `images/gallery/rabbit.svg`：原創 SVG 插畫（暮色山丘、滿月、柿子枝、圍紅圍巾的白兔、石頭、朱砂「約」印章），不含第三方素材。`images/gallery.json` 記標題「月下祈願 · 兔子」、alt 與 `intervalMs: 8000`。
- 新增 `js/gallery.js`：`resolveGalleryItems(apiFiles, manifest)`（把 dev server 檔案清單和 manifest 標題合併）、`prettyCaption()`、`normalizeGalleryInterval()`、`DailyGallery`（載入、切換、自動輪播、hover／focus／頁面隱藏時暫停、reduced-motion 不自動輪播、圖片壞掉自動跳過）。
- `scripts/serve.mjs` 新增 `GET /api/gallery`：用 `readdirSync(images/gallery)` 過濾 avif/gif/jpg/jpeg/png/svg/webp 並回傳 `{ images: [...] }`，回傳 `Cache-Control: no-store`。**用戶只要把圖片丟進 `images/gallery/`，用 `npm start` 載入首頁即自動輪播，不必改任何檔。** 純靜態主機沒有 API，改讀 `images/gallery.json` 的 `images` 陣列；自訂標題／alt／間隔也改這個檔。
- Service Worker 的 fetch handler 現在跳過同源 `/api/` 路徑（不攔截、不寫入 App 快取）。
- 手動切換有 ‹ › 按鈕與計數；只有一張圖時 controls 隱藏（`.daily-gallery.is-single`）。實測放入第二張暫存 SVG 後 `/api/gallery` 會列出兩張、計數 1 / 2、按下一張會切到 2 / 2、caption 變「zz · test」；測試後已刪除該暫存檔。

### AI 續寫（DeepSeek）

- 表單名稱欄下方新增「AI 續寫」按鈕與狀態文字；輸入「買菜」後按下去，會把名稱、現有類別／難度／備註送給 DeepSeek，成功後一次填入名稱、類別按鈕、難度星數、備註與字數計數，並提示「已續寫，請檢查內容，再釘選出沒地點就可以張貼」。不會自動提交，也不會自動填座標。空名稱會提示先寫幾個字。
- 新增 `js/ai.js`：
  - `buildQuestMessages({title, category, difficulty, notes})`：香港繁體中文系統提示＋使用者輸入；要求只輸出含 `title/category/difficulty/notes` 的 json；title 8–30 字、不可自行加【】前綴、category 限五類、difficulty 1–5、notes 40–140 字、不可虛構地址／電話／營業時間。
  - `parseQuestCompletion()`（容許 code fence／前後雜訊）、`normalizeAiQuest()`（剝除已知公會前綴、無效類別用關鍵字推斷、難度 clamp 1–5、title 截 40 字、notes 截 200 字並壓成單行、後備備註）、`describeAiError()`（中文錯誤訊息）。
  - `requestQuestContinuation(input, options)`：先 POST 相對路徑 `./api/ai/continue`（有本機 Key 就放 `Authorization: Bearer`），收到 404/405/501 才 fallback 直接 POST `https://api.deepseek.com/chat/completions`（`response_format:{type:'json_object'}`、`thinking:{type:'disabled'}`、`temperature:0.85`、`max_tokens:600`、`stream:false`）；30 秒超時。
  - Key 儲存：設定頁「AI 續寫（DeepSeek）」區塊可貼 Key、儲存／清除；存在 `localStorage` 的 `huntdate:ai:v1`（`{apiKey, model:'deepseek-flash'}`），不屬於匯入備份；密碼欄位。另可用環境變數 `DEEPSEEK_API_KEY`（或 `DEEPSEEK_KEY`），由伺服器端讀取。
- `scripts/serve.mjs` 新增 `POST /api/ai/continue`：本機代理。接受 `{model, messages, temperature, max_tokens}`，驗證 messages/roles/長度與 64KB body 上限；模型 allowlist 為 `deepseek-flash`／`deepseek-v4-pro`（預設 `deepseek-flash`，環境變數 `DEEPSEEK_MODEL` 優先）。用 Node `http`/`https`（相容 Node 16，不用 fetch）轉發到 `https://api.deepseek.com/chat/completions`（可用 `DEEPSEEK_API_URL` 覆蓋，方便 mock 測試），固定送 JSON mode 與關閉 thinking；Key 來自 request header 或環境變數；同源請求所以無 CORS 問題；錯誤回 JSON `{error:{code,message}}`（NO_API_KEY、BAD_REQUEST、AI_TIMEOUT、AI_NETWORK 等）。
- 現行 DeepSeek 官方文件（2026-12 查閱）：模型名為 `deepseek-flash`（DeepSeek-V4.1-Flash-1214）與 `deepseek-v4-pro`，端點 `https://api.deepseek.com`，OpenAI 格式 `/chat/completions`；JSON Output 需在提示中出現「json」及提供格式示例（本專案提示已包含）；thinking 預設開啟，本專案用 `{"thinking":{"type":"disabled"}}` 關閉以減少等待。
- 實測（本機 mock 上游，非真實 DeepSeek）：以 `DEEPSEEK_API_KEY=sk-mock-test`、`DEEPSEEK_API_URL=http://127.0.0.1:4181/chat/completions` 開 4175；UI 輸入「買菜」→ 按 AI 續寫 → 名稱變「街市補給：兩餸一湯大作戰」、類別美食、難度 2 星、備註填入 31 字、狀態 is-ok；mock 記錄到 `POST /chat/completions auth ok deepseek-flash json_object`；console 無錯誤。設定頁保存 Key 到 localStorage 也測過。**未用真實 DeepSeek Key 實測**，首次用家填入 Key 後如遇 401／餘額不足會顯示中文錯誤。
- 若用戶現有的 `npm start` 是第三輪之前啟動的，舊程序沒有新 API 路由：AI 仍可能經由瀏覽器直連 fallback（如靜態站），但建議 Ctrl+C 重新 `npm start`；畫廊 API 缺失時會退回 `images/gallery.json`，仍顯示預設兔子但不自動發現新丟入的圖。

### 本輪測試與實測

- `npm test`：當年第三輪時 **41 項**全部通過（`tests/model.test.mjs` 31 項 ＋ `tests/features.test.mjs` 10 項）；第五輪已增至 **46 項**（36 ＋ 10）。新增覆蓋：每日運勢／注意事項決定性與日期 key、天氣 WMO 映射／描述／URL、AI 提示詞與空輸入、AI 結果清理與截斷、JSON fence／雜文解析、中文錯誤訊息、代理請求使用指定 Bearer、代理 404 時直連 DeepSeek（檢查 response_format／thinking／Authorization）、缺 Key 不呼叫上游、畫廊 dev 清單與 manifest 合併／靜態 fallback／caption 清理／間隔上下限。
- 瀏覽器實測（Chromium，1280×800）：新主題首頁、Open-Meteo 即時天氣成功顯示「晴朗 16°C」、運勢與注意事項、兔子畫廊、公會進度、獵人狀態、木框委託榜；表單 AI 按鈕外觀與無 Key 錯誤提示；設定頁 AI Key 區塊外觀、Key 儲存／localStorage；有 mock 上游時 AI 續寫完整填入表單；390×800 iframe 手機視口：標題、天氣、運勢、注意事項、按鈕、兔子圖、無橫向溢出；360 寬度 topbar 仍不溢出；拖拽/鍵盤排序、蓋章儀式、音效/靜音等上一輪功能回歸正常（自動測試＋手動）。
- `node --check` 檢查 app/ai/daily/gallery/model/sfx/sortable/map/serve/sw 全部通過。第五輪最終 static check：cacheDom 154 個 ID 全部存在、SVG symbols 引用全部存在、CSS 大括號 848／848 成對、SW 清單檔案全部存在。Service Worker 升至 `huntdate-shell-v15`（快取清單不變）。
- 未做：真實 DeepSeek Key 付費呼叫、長時間斷網離線回歸、實體手機測試、Open-Meteo 長期可用性、AI CORS 直連實測（靜態站 fallback 可能受 DeepSeek CORS 限制）。

## 第五輪新增（2026-12-30）：30 天歸檔、歷史、獎勵券

### 資料模型（`js/model.js`）

- 新增 `ARCHIVE_AFTER_DAYS = 30`、`archived` 布林欄位；`createQuest()`／`setQuestStatus()` 預設 `archived:false`，`normalizeStoredQuest()` 只有 done 才接受 `archived:true`。`SCHEMA_VERSION` 維持 1，舊資料沒有 `archived`、`rewards` 會自動補安全預設。
- `archiveOldCompleted(state, now, days=30)`：只對 `status==='done'`、`archived!==true` 且完成時間嚴格早於 `now - 30 天` 的委託設 `archived=true`；不改原 state、不刪除。完成時間 fallback：completedAt → updatedAt → createdAt。剛好 30 天不歸檔。
- `filterQuests(quests, status)` 新語意：`all`／`open`／`done` 只回未歸檔；`archived` 回已歸檔；其他未知 filter 當 all。新增 `getActiveQuests()`、`getArchivedQuests()`。
- `getHunterProgress()` 仍計全部已完成（包括歷史）→ EXP、等級、獎勵分 earned、已達成總數、今日連擊不受歸檔影響；地圖、篩選 count、進度環、公會統計只計目前（未歸檔）。`getQuestStats()` 本身不變，由 UI 傳 active list。
- 獎勵券資料在 `state.rewards.coupons[]`：`{id, gift, cost, giverId, receiverId, createdAt, redeemedAt, redeemedBy}`。新增：
  - `validateRewardDraft({gift, cost})`：gift 1–40 字、cost 整數 1–9999。
  - `createRewardCoupon(state, draft, {giverId, receiverId?, now})`：省略 receiver 自動送給對方；不能送自己；錯誤碼 `REWARD_INVALID` 附 `errors.gift/cost/receiverId`。
  - `redeemRewardCoupon(state, couponId, redeemerId, now)`：只准 `receiverId` 本人用自己餘額兌換；不足擲 `REWARD_POINTS_INSUFFICIENT`（附 required/balance）；重複或錯人分別 `COUPON_ALREADY_REDEEMED`／`COUPON_NOT_FOR_YOU`。只改 coupon 的 redeemedAt/redeemedBy，不碰 quests → EXP 不變。
  - `deleteRewardCoupon(state, couponId, profileId)`：只准 giver 收回未兌換券；已兌換不可刪。
  - `getRewardPointsEarned(quests, profileId)` = 全部已完成（含歷史）`難度 × 10`；`getRewardPointsSpent(state, profileId)` = 自己作為 redeemedBy 的券總分；`getRewardBalance()` = max(0, earned − spent)；`getRewardBalanceDetails()` 回 `{earned, spent, balance}`。與 EXP 完全分開。
- `normalizeRewardCoupons()` 會忽略壞券、重複 id、自己送自己、缺 profile 的券；已兌換券的 redeemedBy 一律正規化為 receiverId。舊備份沒有 rewards → `{coupons:[]}`。

### 介面與互動（`index.html`／`js/app.js`／`css/app.css`）

- 篩選列新增「歷史」tab 與計數；`STATUS_FILTERS` 加入 `archived`。`ui.listLimit` 預設 30（`QUEST_PAGE_SIZE`）；全部／待出發／已完成／歷史列表都先 slice(0, listLimit)，有剩餘時卡片下方顯示 `.load-more-btn`「再顯示 30 張（尚餘 N 張）」，按下 listLimit += 30；切換 filter／新張貼／empty action 會重設 30。
- `renderQuests()` 用 `getActiveQuests` 算進度環／統計／filter count（all/open/done），`getArchivedQuests` 算歷史 count；全部／待出發／已完成沿用陣列手動次序，歷史按 completedAt 新至舊。空狀態新增歷史與「只有歷史、冇 active」文案。
- 歷史卡 class `quest-card--archived`：沒有拖拽提手、頂部有 `.archive-chip`「歷史」、meta 顯示「達成於 YYYY年M月D日 · 已收進歷史」、toggle 變成「重新開啟」；`QuestBoardSorter.handlePointerDown` 直接跳過 archived 卡。詳情隱藏 archived 卡的「地圖」連結並加「歷史紀錄」tag，主按鈕為「重新開啟 · 移回待出發」。
- `toggleQuestFromUi()`：重新開啟 archived 卡會 `setQuestStatus(...false)` → archived 清為 false；toast 文案「已重新開啟，移回『待出發』」，按復原會還原 done 並把 `archived=true` 放回歷史（已用瀏覽器實測）。
- 獎勵分顯示：原狀態欄「賞金」counter 改為可點擊按鈕 `#rewardOpenBtn`（`hunter-counter--reward`），`#rewardOpenBalance` 顯示目前 active profile 可用餘額（`getRewardBalance`），aria-label 為「獎勵分 N，點擊打開獎勵券」；`renderHunterStatus()` 每次 render 更新。`hunterBounty` DOM id 已移除。
- 新增 `#rewardSheet`（paper sheet、`sheet--rewards`）：內容有說明、兩張餘額卡（你的／對方的 `rewardBalanceMine/Theirs` + 已賺/已用 hint）、`#rewardForm`（`rewardGift` 文字、`rewardCost` number 1–9999、預設 50、錯誤訊息、按下寫給對方）、三區列表：送給你的券（可兌換／不足分 disabled 並顯示還差多少）、你送出的券（可收回）、已兌換紀錄（顯示日期與兌換人）。
- 方向：目前 active profile 永遠是 giver，另一位自動 receiver；切換使用者後 `renderRewardSheet()` 會更新方向、餘額、incoming/outgoing/history；同一分數 ledger 各自計。建立／兌換／收回全部經 model 純函數 + `commitState()`；state change 時 `renderAll()` 會 refresh 開著的 reward sheet。錯誤會顯示 inline 或中文 toast。
- 自動歸檔：`archiveStateIfNeeded(now)` 比較 archived flag，有變才 `commitState()`。在 init render 後、`reloadFromStorage()`、visibilitychange、`setInterval` 每小時（頁面 hidden 時跳過）、匯入備份後呼叫。舊分頁／其他分頁一樣會經 storage/BroadcastChannel 再觸發。
- `renderDataSection()` 改計 active stats 並顯示歷史數、獎勵券張數；清除全部改為「清除全部資料」：清 quests（含 archived）及 rewards.coupons，唔清 profiles；清除範例仍只清 isSample quests；匯入備份確認文案已包含歷史與獎勵券；`handleImportFile` after commit 會 `archiveStateIfNeeded()`。
- CSS：`.hunter-counter--reward`、`.archive-chip`、`.quest-card--archived`、`.load-more-btn`、`.sheet--rewards`、`.reward-*` 樣式與 ≤520px form 單欄。沿用暖紙主題。

### 本輪測試與實測

- `npm test`：**46 項**全部通過（`tests/model.test.mjs` 36 項、`tests/features.test.mjs` 10 項）。新增 5 項 model 測試：30 天歸檔與 EXP 不變、嚴格邊界與 open 不歸檔、reward draft 驗證、coupon 建立／方向／餘額不足／重兌／收回權限／EXP 不變、獎勵券 normalization 與舊資料相容。
- 瀏覽器實測（tmp server 4174、Chromium 1280×800）：
  - 注入 34 個近期 done + 3 個 32–34 天前 done + 原 seed：重載後 archivedInStorage=3，open=3、done=35、total=38，filter counts all 38/open 3/done 35/archived 3；畫面只畫 30 張，load more 顯示「再顯示 8 張（尚餘 8 張）」；按一次變 38 張並隱藏；歷史 tab 3 張、冇 drag handle、有 archive chip、toggle「重新開啟」；按重新開啟→ done→open、archived false、archived count 2；toast 復原→ archived true、count 3、cards 3（全部正確）。
  - Seed 新狀態：A 有 10 獎勵分；打開獎勵券面板方向「以 獵人 A 名義，寫給 獵人 B」，A/B 餘額 10/0；空表單提交顯示「請寫下禮物或獎勵內容」；填「請你飲珍珠奶茶」10 分建立成功，B 未賺分前不會有；切換 active profile 為 B，完成 sample-market（B 賺 20 分）→ B 獎勵分 20；打開面板 incoming 有券且「用 10 分兌換」可撳；兌換後 B balance 10、已賺 20/已用 10、incoming 空、history 顯示「由 獵人 B 兌換」、coupon.redeemedAt/redeemedBy 已寫入 localStorage；toast、方向文字同步。B 的 EXP 計算在 model 測試已確認 redemption 前後 deepEqual。
  - 上輪主題／每日簡報／兔子畫廊／AI 無 Key 錯誤提示等仍正常；新 UI 尚未在手機 iframe 重拍（只沿用上輪 mobile 佈局；reward sheet 有 ≤520px 單欄規則，但未用 390px 實測新 sheet）。
- 未做：極端大量 archived（例如 1000 張）效能測試、真實 DeepSeek 付費測試、跨裝置同步。390px iframe 已實測 `#rewardSheet`（sheet 390、scrollWidth=clientWidth=356、無橫向溢出；balance hint 會在窄 card 換行）。舊有 /api/gallery、/api/ai/continue 仍正常。

## 第六輪新增（2026-12-30）：生日、星座與運勢 API 預留

### 生日資料

- 用戶提供：獵人 A 生日 `2000-06-20`、獵人 B `2001-01-31`。已寫入 `DEFAULT_PROFILES` 的 `birthday` 欄位；`createEmptyState()`／`createSeedState()` 預設都有。
- `normalizeBirthday(value)`（`js/model.js`）：只接受 `YYYY-MM-DD`、年份 1900–2100、真實日曆日期，否則回 `''`。`normalizeV1()` 讀取 profile.birthday，無效或缺少時用 `DEFAULT_BIRTHDAYS[id]`（hunter-a → 2000-06-20、hunter-b → 2001-01-31），未知 id 回 `''`；舊資料／舊備份相容。
- `setProfileBirthdays(state, {profileId: value})`：只更新有提供的 profile，空值清為 `''`，不 mutate 原 state；設定頁一次提交會先 `setProfileNames()` 再 `setProfileBirthdays()`。
- 星座：`getZodiacSign(birthday)`（`js/fortune.js`）用標準日期界線回 `{key,name,element}`；A → `{key:'gemini', name:'雙子座', element:'風象'}`，B → `{key:'aquarius', name:'水瓶座', element:'風象'}`。`formatBirthday()` 回「6月20日」。`getDailyFortune(now, profileId, birthday)` 加入生日作 seed（有生日時 seed=`date|profileId|birthday`；無生日沿用舊 seed，舊測試不變）。
- 首頁運勢卡 `renderDailyBriefing()` 用 `getLocalFortune({now, profile})`，`fortuneSub` 顯示「星座 · 宜／忌／幸運色／方位（+ 遠端 luckyNumber）」；`fortuneLevel`／`fortuneMain` 不變。設定頁每位獵人現在有「稱呼＋生日」兩個欄位，date input 下面即時顯示「6月20日 · 雙子座（風象）」；`profileEditors` input listener 同時接受 `input[data-profile-id]` 與 `input[data-profile-birthday]`，會清 row invalid。`handleProfileSave` 驗證生日格式，錯誤訊息「請輸入有效的生日日期（YYYY-MM-DD）」；成功 toast「稱呼與生日已更新」。生日 date input max 為今日。
- CSS 末尾新增 `.profile-editor` grid（avatar + fields）、`.profile-editor__fields` 兩欄（名稱／生日）、`.profile-editor__zodiac` 提示；≤480px fields 單欄。

### 運勢 API 接口（預設仍本地）

- 原本（第五輪）運勢卡**沒有**接外部 API，只是本地 8 組趣味文案；本輪查過有免費公開星座 API，例如 Deckaura（`https://horoscope.deckaura.com/api/daily/{sign}`，2026-12 用 web_fetch 測 HTTP 200，回英文 overview/love/career/lucky_number/lucky_color/rating；第三方、非官方、可能變更）。另有收費 ShowAPI 等。**本專案沒有預設啟用任何外部運勢 API**，預設仍 `local`，避免依賴免費第三方／英文內容／私隱。未來要接只要改 `fortune-api.json`。
- 新增 `js/fortune.js`（純函數 ＋ provider）：
  - `getLocalFortune({now, profile})`：回本地 fortune + `signKey/signName/signElement/source:'local'/provider:'local'`。
  - `localFortuneProvider = {id:'local', async fetchDaily(context) { return getLocalFortune(context); }}`。
  - `normalizeRemoteFortune(payload, context, format='standard')`：正規化 `/level/line/good/bad/color/direction/luckyNumber`；缺欄位用本地；有 `overview` 或 `format='deckaura'` 時映射 Deckaura：rating 5→大吉、4→中吉、3→吉、other→本地等級；overview→line（英文原句）、lucky_color→color、lucky_number→luckyNumber、good/bad/direction 用本地。回 `source:'remote'`、`provider:'http'|'deckaura'`、保留本地星座欄位。
  - `buildFortuneUrl(endpoint, context)`：支援 `{sign}`、`{date}`、`{profile}`、`{birthday}` 佔位符（URL encoded）；若 endpoint 完全沒有佔位符，自動 append query string。例如 `https://example.test/api/{sign}/{date}` + A/NOW → `https://example.test/api/gemini/2026-12-30`。
  - `createFortuneHttpProvider({endpoint, format, headers, timeoutMs, fetch})`：GET JSON，8 秒 timeout，非 2xx / JSON 錯會 throw；可注入 fetch 做測試。
  - `providerFromConfig(config, options)`：config.provider 為 `http` 或 `deckaura` 且 endpoint 非空 → 建 HTTP provider；否則（含預設 local）回 `localFortuneProvider`。
  - `resolveDailyFortune(context, provider)`：先取本地，再 await provider；成功回 remote 並保留星座欄位、source remote；任何 throw 都回 `{...local, fallback:true}`，UI 永不因運勢 API 失敗而壞。
- 新增根目錄 `fortune-api.json`：預設 `{provider:'local', endpoint:'', format:'standard', headers:{}, timeoutMs:8000, _instructions:...}`。`app.js` init 時 `initFortuneProvider()` fetch `./fortune-api.json`（no-store）；若非 local provider，`renderDailyBriefing()` 先即刻顯示本地，再 async resolve，成功且 seq 未過期才 `applyFortuneDisplay(remote)`；key 用 `date|profileId|birthday`，換人／換生日／換日會重新請求；失敗靜默保留本地。**未把 key 放前端**；README 提醒如 API 要 key 應自建代理，`fortune-api.json` 只適合公開 endpoint（Deckaura 免 Key）。SW 已快取 `./js/fortune.js`、`./fortune-api.json`，cache 升 v16。
- `fortune-api.json` 未改動時，network 只會 fetch 本地檔案（同源），不會 call 任何外部運勢服務。

### 本輪測試與實測

- `npm test`：**51 項全部通過**（`model.test.mjs` 36 項、`features.test.mjs` 15 項；features 新增 5 項生日星座／provider 測試：生日預設與星座邊界、生日正規化／遷移／不可變、本地運勢含星座、標準與 Deckaura payload 正規化、URL 佔位符／headers／config／遠端失敗 fallback）。
- 瀏覽器實測（tmp server 4174，Chromium 1280×800）：v0.5.0 首頁讀本地 config provider=local；A 運勢顯示「雙子座 · 宜：互相幫忙 · 忌：自己硬撐 · 幸運色：米白 · 方位：西南」；設定頁有兩個 date input，值 `20/06/2000`、`31/01/2001`（browser 本地顯示格式），提示「6月20日 · 雙子座（風象）」「1月31日 · 水瓶座（風象）」；切換 active 為 B 後運勢 sub 變「水瓶座 · 宜：準時 · 忌：拖延…」、greeting「獵人 B 的值勤簡報」；把 A 生日改為 2000-07-01 即時提示「7月1日 · 巨蟹座（水象）」，儲存後 localStorage profile.birthday 更新；切回 A 運勢變「巨蟹座…」。之後已 localStorage.clear() 還原預設。
- 遠端 API 實測：暫時把 `fortune-api.json` 改 `provider:'deckaura', endpoint:'https://horoscope.deckaura.com/api/daily/{sign}'`，重載後瀏覽器直接 fetch（有 CORS）成功：A 卡顯示「大吉」、英文 overview「Today brings fresh energy for Gemini…」、sub 變成「雙子座 · 宜：互相幫忙 · 忌：自己硬撐 · 幸運色：Gold · 方位：西南 · 幸運數字 29」；console 無錯誤。測試後已還原 `fortune-api.json` 為 `provider:'local', endpoint:''`（最終 static check 確認 local/空）。外國 API 英文 line 照原樣顯示，其他宜忌沿用本地；如要全中文可日後用正規化 http endpoint。
- 最終 static check：cacheDom 154 個 ID 全部存在、SVG symbols 全部存在、CSS 大括號 860／860 成對、SW 清單檔案全部存在、cache `huntdate-shell-v16`。
- 未做：390px iframe 實測新設定頁生日欄版面（CSS 有 ≤480px 單欄 fields，但未截圖）、實機手機、長時間第三方 API 穩定性、Deckaura 內容準確性／私隱評估；`fortune-api.json` 如需 key 的 API 仍建議自建代理，未實作 server proxy。

## 第七輪修正（2026-12-30）：卡片 hover 刺耳音效

### 診斷

- 用戶提供影片 `2026-12-30 04-18-10.mkv`（6.53 秒，48000Hz 音軌）。以 ffmpeg 抽音軌及關鍵畫面分析：第一個異常音效在約 **1.40–1.45 秒**，峰值約 **1300→1120Hz**、音量約 -46／-52dB；對應畫面是滑鼠移到任務卡，實際由 `#questGrid` 的 `mouseover` listener 呼叫 `sfx.hover()`，不是按鈕 `tick()`。
- 舊 `hover()` 用 sine 1320→920Hz（0.042 秒）加上 highpass 2100Hz noise，所以高頻刺耳。時有時無的原因：listener 有 140ms throttle、只適用 `(hover: hover) and (pointer: fine)` 的桌面滑鼠，而且點擊後卡片重繪會改變 hover 命中。
- 影片約 1.9 秒較低音的第二次音效其實是按「已達成」改回待出發的 `sfx.undo()`；後面約 2.4 秒才是 `tick()` 與蓋章／和弦。

### 修正

- `js/app.js`：刪除 `lastHoverSfxAt` 及 `#questGrid` 的 `mouseover` 自動 hover 音效 listener；原位留下註解，說明如日後想自訂可自行接回 `sfx.hover()` 或自己的音效。
- `js/sfx.js`：保留 `hover()` 作為可選音效，但改為非常柔和的低音（bandpass 700Hz noise volume 0.018 + sine 380→300Hz volume 0.022）；**不再自動播放**。`tick()`、`paper()`、`unlock()`、`stamp()`、`chord()`、`undo()` 等其餘音效不變。
- 版本升至 **v0.5.1**（`APP_VERSION`、`package.json`、`index.html` 設定頁初值三處同步）；`sw.js` 快取升至 `huntdate-shell-v17`。README 音效說明與部署小提醒已更新。

### 本輪驗證

- `npm test`：**51 項全部通過**（36 項 model ＋ 15 項 features），EXIT=0。
- `node --check`：`js/app.js`、`js/sfx.js`、`js/model.js`、`js/fortune.js`、`js/daily.js`、`js/gallery.js`、`js/ai.js`、`sw.js`、`scripts/serve.mjs` 全部通過。
- 最終 static check：cacheDom 154 個 ID 全部存在、SVG symbols 全部存在、CSS 大括號 860／860 成對、SW 清單檔案全部存在、cache `huntdate-shell-v17`、`hasHoverListener:false`、`APP_VERSION:0.5.1`。
- 未重新做影片實錄／實機聽感測試；因自動 hover 音效已移除，正常操作預期不會再聽到第一個奇怪音效。臨時影片分析資料夾 `.tmp-video` 已刪除，沒有殘留測試伺服器或瀏覽器分頁。

## 第八輪修正（2026-12-30）：完成委託的蓋章音效柔和化

### 診斷與實測

- 用戶回報「聲音還是有」，並在 DevTools 的 click 中斷點找到 `dom.questGrid` 的 click handler；之後確認有問題的是完成委託的「蓋章下去」音效，取消／改回待出發的 undo 音效沒有問題。
- 以 Edge DevTools 實際操作：Sources → 事件接聽程式中斷點 → 滑鼠 → click；按「海旁散步」的「蓋章完成」後，Call Stack 停在 `(匿名) app.js:2957`，`event.target` 為 `button.quest-check`、`id` 為 `sample-promenade`。之後取消 click 中斷點並 Resume。
- 源碼追蹤：這個 click handler 本身不出聲；toggle 分支呼叫 `toggleQuestFromUi()`。完成 pending 委託時，`!wasDone` 分支會呼叫 `sfx.stamp()`（約 app.js:2002）、130ms 後 `sfx.chord()`（app.js:2003），combo ≥2 再 `sfx.combo()`（app.js:2013）；點已完成委託改回待出發則在 app.js:2056 呼叫 `sfx.undo()`。點卡片其他位置會經 `openDetail()`，在 app.js:1378 播放 `sfx.paper()`。用戶確認 `undo()` 沒有問題。

### 修正

- 用戶選擇將蓋章聲改成柔和版。`js/sfx.js` 的 `stamp()`：
  - sine 128→42Hz 音量 `0.55 → 0.34`
  - triangle 70→38Hz 音量 `0.22 → 0.13`
  - lowpass noise 音量 `0.3 → 0.16`
  - **移除** 2400Hz bandpass noise 高頻層
- `chord()`、`combo()`、`undo()` 及其他音效完全沒有改動。`toggleQuestFromUi()` 的流程和動畫也沒有改。
- 版本升至 **v0.5.2**（`APP_VERSION`、`package.json`、`index.html` 設定頁初值三處同步）；`sw.js` 快取升至 `huntdate-shell-v18`。README 音效說明與部署小提醒已更新。

### 本輪驗證

- `npm test`：**51 項全部通過**（36 項 model ＋ 15 項 features），EXIT=0。
- `node --check`：`js/sfx.js`、`js/app.js`、`sw.js` 全部通過。
- 靜態檢查：cacheDom 154 個 ID 全部存在、SVG symbols 全部存在、CSS 大括號 860／860 成對、SW 清單檔案全部存在、cache `huntdate-shell-v18`、版本 `0.5.2`、`hasHoverListener:false`、`stampHas2400:false`、stamp volumes `[0.34,0.13,0.16]`、`chordUnchanged:true`。
- 臨時伺服器 4174（實際 port）：頁面顯示 v0.5.2、快取 `huntdate-shell-v18`，載入 `js/sfx.js` 的 stamp 已移除 2400Hz 層；console 沒有錯誤。測試後已關閉臨時伺服器與瀏覽器分頁。
- 未做：實機／不同喇叭的主觀聽感測試；音量是否合適需由用戶試聽後再微調。

## 重要限制（不要誤以為已具備）

1. **沒有跨裝置同步。** 所有資料只存在當前瀏覽器的 `localStorage`，key 為 `huntdate:guild:v1`；兩部手機不會自動共享委託。
2. **沒有帳戶、後端或房間系統。**
3. **地圖底圖與地點搜尋需要網絡。** 圖磚來自 `tile.openstreetmap.org`，搜尋來自 `nominatim.openstreetmap.org`（只在按下搜尋時發出）。OSM 在某些網絡可能慢或不可用；Service Worker 不攔截外部圖磚／Nominatim。
4. **資料沒有加密，也沒有推送通知、離線地圖圖磚、相片或路線規劃。**
5. **尚未部署到公開 HTTPS 網址。** 整個資料夾是純靜態網站，可直接部署到 Cloudflare Pages、Netlify、Vercel、GitHub Pages 等。
6. **換網址、瀏覽器或裝置不會帶走本機資料。** 目前只能靠「匯出備份／匯入備份」。
7. **音效受瀏覽器自動播放政策限制**：首次點擊／按鍵後才會出聲；不支援 Web Audio 的環境會靜默。未在實體手機喇叭上主觀驗聽音量平衡。
8. **拖拽為自訂 Pointer Events 實作**，不是原生 HTML5 Drag & Drop；不依賴任何拖拽庫。若日後改卡片 DOM 結構，要保留 `.quest-card[data-quest-id]` 與 `[data-drag-handle]`。
9. **AI 續寫需要 DeepSeek API Key 及網絡**；Key 由用家自行申請及付費，未提供任何內建 Key。無 Key／餘額不足／限流／超時都會顯示中文錯誤，不影響其他功能。AI 輸出屬草稿，可能出錯，必須由用家檢查後才提交。
10. **天氣來自 Open-Meteo**（外部網絡）；卡上有來源標示，資料僅供參考。離線時只顯示 30 分鐘內的舊快取或提示查看香港天文台；本專案不改用香港天文台官方 API。
11. **首頁畫廊沒有後台或上傳介面**：`npm start` 時靠 `/api/gallery` 自動列出 `images/gallery/` 的圖片；純靜態主機要手動更新 `images/gallery.json`。圖片只在前端顯示，不會同步到另一部裝置；輪播順序目前跟檔名排序／manifest 次序。
12. **`js/ai.js` 的直連 fallback 未實測 DeepSeek CORS**：若純靜態部署直接呼叫失敗，請改回提供 `/api/ai/continue` 的伺服器（本專案 `npm start` 已內置，但只適合本機或自架小型後端；公開部署應自行加驗證／限流）。
13. **歷史唔係刪除**：`archived` 紀錄永久留在 `localStorage` 同備份，仍計 EXP／獎勵分；如要真的清走只能用「清除全部資料」或用匯入備份。`localStorage` 約 5MB，每張委託約 450–500 bytes，理論上幾千至一萬張；預設每次畫 30 張已避免一次 render 太多 DOM，但 localStorage 仍會隨歷史線性增長，未有自動封存／IndexedDB。
14. **獎勵券係單機內名譽制**：冇後端驗證雙方同意／送禮狀態、冇到期日、冇通知；已兌換只記錄在 localStorage，唔會真正扣減對方任何東西。若日後加雲端同步／微信，需把獎勵券加入同步 schema 並處理衝突。

## 如何執行

只需要 Node.js 16 或以上，不需要 `npm install`，也不需要建置。

在專案根目錄開啟終端機：

```powershell
npm start
```

開啟 <http://127.0.0.1:4173>。

AI 續寫（可選）：

```powershell
$env:DEEPSEEK_API_KEY = "sk-你的key"
# 可選：$env:DEEPSEEK_MODEL = "deepseek-v4-pro"
npm start
```

也可以在網頁右上角齒輪 →「AI 續寫（DeepSeek）」填入 Key（只存在本機瀏覽器）。**修改程式或拉取新版本後必須 Ctrl+C 重開 `npm start`**，新的 `/api/gallery` 與 `/api/ai/continue` 路由才會載入；已開著的舊伺服器即使靜態檔案讀到新檔，也不會有新 API。

```powershell
npm test
```

其他 port：`$env:PORT=8080; npm start`（PowerShell）。

## 關鍵檔案

| 檔案 | 用途 |
|:--|:--|
| `index.html` | 全部版面、SVG 圖示（含 sound/flame/grip/coin/天氣）、今日出勤簡報、畫廊、AI 按鈕與 AI 設定、表單與對話框 |
| `css/app.css` | 響應式視覺設計、木框、印章、粒子、EXP、連擊、升級、拖拽樣式、末尾「Paper & ink theme」新主題層 |
| `js/ai.js` | DeepSeek 續寫：`buildQuestMessages`、`parseQuestCompletion`、`normalizeAiQuest`、`describeAiError`、`requestQuestContinuation`、Key 偏好 |
| `js/daily.js` | 每日運勢／注意事項／WMO 天氣描述與 Open-Meteo URL |
| `js/fortune.js` | 生日星座、本地運勢 provider、HTTP／Deckaura adapter、fallback；`fortune-api.json` 設定 provider |
| `js/gallery.js` | `DailyGallery`、畫廊 API／manifest 合併、caption、間隔正規化 |
| `js/model.js` | 資料模型、驗證、委託前綴、EXP／等級／賞金／連擊推算、排序純函數、種子資料 |
| `js/repository.js` | 本機儲存分界（日後換雲端 repository 的位置） |
| `js/map.js` | Leaflet 地圖、圖釘及地點選擇器 |
| `js/sfx.js` | Web Audio 合成音效、AudioContext 解鎖、靜音偏好 |
| `js/sortable.js` | `QuestBoardSorter`：Pointer／鍵盤排序、ghost、placeholder、FLIP、click 抑制 |
| `js/app.js` | 介面事件、狀態渲染、對話框、蓋章儀式、升級／連擊、拖拽回呼、每日簡報／天氣、畫廊初始化、AI 續寫 UI、PWA 安裝 |
| `images/gallery/rabbit.svg`、`images/gallery.json` | 預設兔子插畫與畫廊 manifest |
| `manifest.webmanifest`、`sw.js`、`icons/`、`fortune-api.json` | PWA 安裝與 App 外殼離線快取（快取 v17，網絡優先；`icons/` 已用新配色重生成；`fortune-api.json` 預設 local） |
| `scripts/serve.mjs` | 零依賴本機伺服器 ＋ `GET /api/gallery` ＋ `POST /api/ai/continue` DeepSeek 代理 |
| `scripts/generate_icons.py` | 圖示產生器（需要 Pillow＋numpy） |
| `tests/model.test.mjs`、`tests/features.test.mjs` | 自動測試（36 ＋ 15 ＝ 51 項）；`npm test` 會順序執行兩個檔 |
| `README.md` | 使用、部署、限制與第三方服務說明 |
| `docs/FUTURE.md` | 雙人同步、資料表設計、Capacitor 包裝與華為注意事項 |

## 接手時的重要技術細節

- 資料格式 `SCHEMA_VERSION = 1`；三輪都沒有改動委託的儲存形狀（只新增由委託推算的純函數與獨立 localStorage key）。日後修改資料形狀時要在 `normalizeState()` 加入 migration。
- 改動任何被 Service Worker 快取的檔案後，要將 `sw.js` 的 `CACHE_NAME` 版本加一（目前是 `huntdate-shell-v18`）；否則已安裝 PWA 的離線快取會仍是舊檔。現時同源請求網絡優先，連線正常時會即時讀到新檔；升級時 SW 會自動重新載入舊分頁。快取的檔案包括 `js/ai.js`、`js/daily.js`、`js/fortune.js`、`js/gallery.js`、`images/gallery.json`、`images/gallery/rabbit.svg`、`fortune-api.json`。
- **版本字串**：`APP_VERSION = '0.5.2'` 在 `js/app.js`；`package.json` 亦為 `0.5.2`；設定頁底部顯示「任務清單 v0.5.2 · 資料格式 v1 · 本機儲存」。`index.html` 的 `#settingsVersion` 初值同步。日後改版本要三處一起改（HTML 初值、APP_VERSION、package.json）。
- **音效 hover**：第七輪已刪除 `app.js` 的 `mouseover` hover 音效 listener 及 `lastHoverSfxAt` 節流變數；`sfx.hover()` 保留但改為柔和低音（noise bandpass 700Hz + sine 380→300Hz，volume 0.018/0.022），不再自動播放。原因是影片音軌第一個尖叫聲（約 1.40–1.45s，1300→1120Hz）來自舊 `hover()` 的 sine 1320→920Hz + highpass noise 2100Hz；會時有時無是因為 140ms throttle、只限 hover/fine pointer、以及點擊後卡片重繪。`app.js` 在原本 listener 位置留有註解，如要自訂 hover 可自行加回；`tick()`（按鈕短音）未改。
- **名稱**：2026-12-30 第四輪依用戶要求把顯示名稱由「獵約」改為「任務清單」；品牌副標仍為 `GUILD QUEST BOARD`，內部 localStorage key（`huntdate:*`）與 PWA 開啟捷徑、Service Worker 作用域不變，以保留既有資料。README／HANDOFF 內舊稱呼已一併替換為「任務清單」。
- **歸檔／歷史**：`archived` 只可在 done 設 true；`setQuestStatus()` 任何手動狀態改動都會清 false。`filterQuests()` 現在回傳 active（all/open/done）或 archived；如日後有代碼由 raw `state.quests` 做統計，記得先 `getActiveQuests()`（除了 EXP／獎勵分／已達成總數要包含歷史）。UI 上限常數 `QUEST_PAGE_SIZE = 30` 在 `js/app.js`；列表狀態 `ui.listLimit`，切換 filter 或 empty action 要重設。`archiveStateIfNeeded()` 要在 init／reload／visibility／每小時 interval／import 後呼叫；不要在 `renderAll()` 內直接呼叫（會遞迴 commitState）。
- **獎勵券**：`state.rewards.coupons`；`renderRewardSheet()` 依 active profile 決定方向；獎勵分由 model 計算，唔可以另存 balance（避免同任務不同步）。`hunterBounty` DOM id 已取代表達式為 `rewardOpenBtn`／`rewardOpenBalance`；HTML、cacheDom、renderHunterStatus 三處要一致。清除全部資料會清 rewards；清除範例不會。備份／normalize 一定要保留 rewards，舊備份沒有就補 `{coupons:[]}`。
- **生日／星座**：`state.settings.profiles[].birthday`（`YYYY-MM-DD`，可空）；`normalizeBirthday()` 驗證真實日期，`normalizeV1` 對缺少／無效採 `DEFAULT_BIRTHDAYS[id]`。`setProfileBirthdays()` 只更新有 key 的 profile；`renderSettingsEditors()` 有 `input[data-profile-birthday]` 日期欄與 `.profile-editor__zodiac` 即時提示；`handleProfileSave()` 要同時保存 names 與 birthdays，並清理兩個 input 的 aria-invalid。`getLocalFortune({now,profile})` 用 `getDailyFortune(now, profile.id, profile.birthday)`，所以加生日會改變個人運勢；`renderDailyBriefing()` 用 `applyFortuneDisplay()` 顯示星座在 `#fortuneSub` 最前。
- **運勢 API**：`fortuneProvider` 預設 `localFortuneProvider`；`initFortuneProvider()` 讀 `./fortune-api.json`，`providerFromConfig()` 支援 `provider:'local'|'http'|'deckaura'` + `endpoint`（URL 佔位符 `{sign}/{date}/{profile}/{birthday}` 或自動 query）、`format`、`headers`、`timeoutMs`（≥1000，預設 8000）。`renderDailyBriefing()` 先同步畫本地，再 async `resolveDailyFortune()`；`fortuneRequestKey` 用 `date|profileId|birthday` 避免重複請求，`fortuneRequestSeq` 丟棄舊回應；remote 失敗回 `{...local, fallback:true}`，UI 不改。`normalizeRemoteFortune()` 標準欄位 level/line/good/bad/color/direction/luckyNumber；Deckaura 為 overview/love/career/lucky_number/lucky_color/rating（英文 line；rating 映射等級）。不要把帶 secret 的 endpoint/headers 放公開前端；`fortune-api.json` 預設 local，不會 call 外部運勢服務。Deckaura 於 2026-12 用 web_fetch 得 HTTP 200，但未做瀏覽器 CORS 實測；如要用先改 provider='deckaura', endpoint='https://horoscope.deckaura.com/api/daily/{sign}'。
- **微信公司問題（第五輪用戶問）**：已查官方／第三方資料並在對話回答，未實作任何微信功能。重點：內地個人可用身份證註冊「個人訂閱號」（一個身份證 1 個），被動回覆文字可用但唔可以微信認證、通常冇客服接口（只能 5 秒內被動回覆、主動能力有限）；要主動推送／支付／完整 API 通常要企業主體、認證（300 元/年等，視政策）同公開 HTTPS 伺服器。香港／境外主體目前主要開放**服務號**而非訂閱號（官方境外服務號註冊指引列香港），多數要公司商業登記資料、公眾號名稱、對公帳戶／認證費；如果用香港公司申請要先有公司／商業登記，個人身份證未必可申請；詳情以微信公眾平台最新指引為準。建議：先用內地個人訂閱號做「send 一句 → 被動回覆生成任務」MVP（要公開 HTTPS server + 雲端 DB），若要主動通知／小程序／支付再考慮開公司或個體戶。
- **主題**：`css/app.css` 末尾「Paper & ink theme」覆蓋舊深綠主題；新增 UI 要留意 `body` 淺色、`--ink-strong` 墨黑、`--persimmon` 朱砂、`--pine` 松綠。深色卡片（`.guild-card`、`.hunter-status`、`.map-side`、`.bottom-nav`、`.toast`、`.sheet--full`）仍用淺色系文字；不要在淺色頁面用 `--gold-100` 當文字色。`.hero` 內 `#greeting` 現在是「〈名字〉的值勤簡報」，不再用 `getGreeting()` 的「夜深了」問候。
- **每日簡報**：`renderDailyBriefing()` 只在每次 renderAll／切換使用者／回到頁面時重算運勢與注意事項；天氣由 `refreshWeather()` 在 init、online、visibility 時按 30 分鐘 TTL 更新；快取 `huntdate:weather:v1`。`#weatherIconUse` 的 href 會切換成 `#icon-sun/moon/cloud/rain/snow/storm`。測試相關純函數在 `js/daily.js`。
- **畫廊**：`DailyGallery` 建構時綁定 `#dailyGalleryImage`、`Caption`、`Counter`、`Prev`、`Next`、`dailyGallery`；`init()` fetch `./images/gallery.json`（caption/interval fallback）與 `./api/gallery`（dev 清單），`resolveGalleryItems()` 合併。用戶丟圖只需放 `images/gallery/`；若把專案部署到靜態主機，要在 `images/gallery.json` 手動加 `file` 項目。SW 跳過 `/api/` 路徑。
- **AI 續寫**：`handleAiContinue()` 在表單送出前只讀 `ui.form` 的 category/difficulty 與輸入欄位，用 `aiRequestSeq` 防舊請求覆蓋新表單；成功後只更新四個欄位（title/category/difficulty/notes），不會自動填地點或提交。`normalizeAiQuest()` 會把超出 40 / 200 字的內容截斷以符合 `validateQuestDraft()`。`requestQuestContinuation()` 先打 `./api/ai/continue`，404/405/501 才直連；`serve.mjs` 代理驗證 messages/roles/長度與 64KB body，Key 來源依序為 request `Authorization: Bearer`、`DEEPSEEK_API_KEY`、`DEEPSEEK_KEY`；上游 URL 可用 `DEEPSEEK_API_URL` 覆蓋（測試 mock 用），模型 `DEEPSEEK_MODEL` 或請求 model（限 deepseek-flash／deepseek-v4-pro），預設 `deepseek-flash`；固定加 `response_format:{type:'json_object'}` 與 `thinking:{type:'disabled'}`。Key 存在 `huntdate:ai:v1`，不匯出備份。`tests/features.test.mjs` 用 fake fetch 驗證代理／直連／NO_API_KEY，但未用真實 Key 做過付費測試。
- **清理**：本輪曾建立的 `tests/_mobile-preview.html`、`scripts/_mock-ai.mjs`、暫存 `images/gallery/zz-test.svg` 收工前已刪除；若再見到 `_` 開頭測試檔可安全刪除。
- 所有主要 UI 操作都經 `model.js` 的純函數，再經 `LocalQuestRepository.save()` 寫入；雲端化時盡量保留這個分界。
- **排序**：`state.quests` 陣列就是手動次序；`createQuest()` 會 `unshift` 置頂；`reorderQuests(state, orderedIds)` 要求完整 id 置換；篩選排序用 `applyVisibleOrder(allIds, visibleOrder)`。不要再在 UI 按 `createdAt` 重排（原本的 `sortQuests()` 已改為保留陣列次序）。
- **遊戲化**：不要另存 EXP／等級／連擊欄位；全部用 `getHunterProgress(quests, profileId, now)`。XP=`20+難度*20`、bounty=`難度*10`、等級門檻 `25*(n-1)*(n+2)`、連擊＝本地今日該獵人完成的委託數（≥2 顯示）。
- **音效**：`sfx` 模組全部方法都包在 `perform()` 內，失敗會靜默；`primeOnGesture` 在首次 `pointerdown`／`keydown` 呼叫 `primeAudio()`；偏好 key `huntdate:sfx:v1` 內容為 `'on'`／`'off'`（預設開啟）。音效不屬於資料匯入／匯出。
- **蓋章**：`.quest-card > *` 有 `position: relative` 通用規則，因此動態加入的 `.completion-seal`／`.seal-burst`／`.seal-impact` 必須用同優先度或更高優先度重新聲明 `position: absolute`（已在 CSS 用 `.quest-card > .completion-seal` 等覆蓋）。`playCardCompletion()` 只在列表可見且詳情未開時使用；其他情境走 `playGlobalCompletion()`。`prefers-reduced-motion` 時跳過兩者。
- **拖拽**：`QuestBoardSorter` 由 `setupBoardSorter()` 在 init 建立；`onReorder` 回傳目前可見 DOM 次序，`handleBoardReorder()` 合併回全域次序並 `commitState()`。Click 抑制器在拖拽後 320ms 內吃掉一次 click，避免拖完誤開詳情。卡片內 `[data-drag-handle]` 的 click 會被 `questGrid` click handler 直接忽略。
- **靜音按鈕**：`#soundToggle` 內 `<use id="soundToggleIcon">` 的 `href` 由 `syncSoundToggle()` 切換；`aria-pressed` 亦同步。
- 地圖預設中心為香港；搜尋結果來自 Nominatim，最多 5 個。
- 圖示是執行時期的 SVG `<symbol>`；`getProfileInitial()` 會把「獵人 A／B」顯示成 A／B，其餘名字用第一個字。
- **不需要重新安裝依賴**；目前沒有 `node_modules`，也不用 `npm install` 才可執行。
- 本輪曾建立的預覽／檢查臨時檔（如 `tests/_mobile-preview.html`、`scripts/_check.mjs`）收工前已刪除；若再見到可安全忽略／刪除。

## 未完成與下一步（建議次序）

1. **先確認遠端共享方案再動手：** 需要帳戶／登入、兩人房間（邀請碼）、雲端資料庫、權限規則、同步與離線佇列。可選自架 Node + PostgreSQL API，或 Supabase 等 BaaS；`docs/FUTURE.md` 有建議資料表、repository 介面與注意事項。
2. **登入方式要避開 Google 依賴：** 華為裝置未必有 Google 服務；可選電郵 OTP／一次性連結，或 Apple 登入＋電郵。
3. **離線處理：** 建議 IndexedDB 待上傳佇列、tombstone 刪除、last-write-wins 或版本欄位。排序次序同步時要決定以陣列位置還是獨立 order 欄位傳輸。
4. **部署 PWA：** 先上 HTTPS 靜態主機，在他們的 Android、iPhone、華為瀏覽器加入主畫面實測；特別要人手驗聽音效音量與延遲、用真實手指測試觸控拖拽。
5. **包原生 App：** Android／iOS 可考慮 Capacitor 包同一套靜態資產；華為 HarmonyOS NEXT 不能直接當 Android APK 處理，先用 PWA，日後另評估 ArkWeb 或其他方案。
6. **DeepSeek 實測：** 請用戶到平台申請 API Key，在設定頁貼上或在 PowerShell 設 `$env:DEEPSEEK_API_KEY` 後重開 `npm start`，實際試 2–3 次續寫，檢查額度／延遲／生成風格。不要提交或公開任何 Key。
7. **首頁插畫：** 請用戶把想用的照片放進 `images/gallery/`（用 `npm start`）並檢查 4:3 裁切；若是靜態部署，要手動補 `images/gallery.json`。可視需要調整 `intervalMs`。
8. **待用戶決定：** 雲端供應商／帳號、域名、是否公開發佈、App 名稱與圖示是否要改、願不願意用電郵登入、是否要新增更多委託類別／委託前綴、DeepSeek 模型與費用上限、天氣是否改為可選城市。

## 接手時不要重做

- 不要重新實作已完成的委託列表、表單、地圖、PWA 外殼、本機儲存、音效合成、蓋章動畫、拖拽排序、狀態欄與升級／連擊、每日簡報／天氣、畫廊、AI 續寫；先讀此檔及 `README.md`／`docs/FUTURE.md`，再從「同步／部署／包裝」或新功能方向延伸。
- 不要把目前的本機版說成已支援雙人同步。
- 不要假設已有後端、帳號或已部署網址。
- 不要把遊戲化數值另存成獨立欄位；它們是從委託紀錄推算的。
