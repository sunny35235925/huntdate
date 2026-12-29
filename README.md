# 任務清單 · 雙人委託欄
綫上測試：https://sunny35235925.github.io/huntdate/

給兩個人一起用的公會委託欄 PWA：每日有天氣、趣味運勢與出勤注意事項；把想做的事寫成委託（或讓 DeepSeek 幫你續寫），在地圖上釘選出沒地點，一齊出發，再親手蓋上印章達成。

介面靈感來自冒險遊戲的任務板，但版面、角色、圖示、音效與文案都是這專案原創，沒有使用遊戲的商標、字體或素材。

## 預覽

| 首頁：今日出勤簡報（桌面） | 手機版首頁 |
|:--:|:--:|
| ![首頁桌面版](docs/screenshots/home.jpg) | ![手機版首頁](docs/screenshots/mobile-home.jpg) |

| 委託榜（桌面） | 手機版委託榜 |
|:--:|:--:|
| ![委託榜桌面版](docs/screenshots/desktop-list.jpg) | ![手機版委託榜](docs/screenshots/mobile-list.jpg) |

![委託地圖](docs/screenshots/map.jpg)

![蓋章完成動畫](docs/screenshots/seal.jpg)

![獎勵券面板](docs/screenshots/rewards.jpg)

## 目前已做到

- **今日出勤簡報**：首頁不再用空泛問候，改為實用的每日資訊——香港即時天氣（Open-Meteo，30 分鐘快取，離線時用舊資料或提示查看天文台）、依日期、獵人與生日星座決定的趣味運勢（宜／忌／幸運色／方位）、以及每日輪換的出勤注意事項。
- **生日與星座**：預設獵人 A 生日 `2000-06-20`（雙子座）、獵人 B `2001-01-31`（水瓶座）；可在公會設定修改生日，日期輸入旁會即時顯示星座與元素。舊資料沒有生日會按預設 id 自動補回。
- **運勢 API 預留（可選）**：預設不接任何運勢 API，用本地趣味運算；`fortune-api.json` 可把 provider 切換成 `http` 或 `deckaura`，接入自己的正規化 API 或免費 Deckaura 星座 API；遠端失敗、超時或 payload 不對會自動回落本地運勢。
- **可輪播的首頁插畫**：預設是一張原創「月下祈願 · 兔子」SVG 插畫。把圖片放進 `images/gallery/`，`npm start` 會自動列出並輪播；亦附 `images/gallery.json` 供靜態主機設定標題與輪播間隔。詳見「自訂首頁插畫」。
- **AI 續寫（DeepSeek）**：在委託表單寫幾個字（例如「買菜」），按「AI 續寫」即由 DeepSeek 補成完整委託——名稱、類別、難度與備註一次填好，再由你釘選地點後張貼。API Key 可在地設定頁儲存，或用 `DEEPSEEK_API_KEY` 環境變數。
- **紙本公會報配色**：由深綠金字改為暖紙、墨黑、朱砂紅、松綠與胡桃木的印刷年鑑風格；木質佈告板、羊皮紙卡、火漆章與印章動畫保留，但減少發光漸層與制式英文標籤。
- **沉浸儀式感**：完成委託不再只是打勾——紅色大印章從天而降「砰！」蓋在卡片上（`scale(2.5) → scale(1)` 回彈），手繪紅筆劃線掃過標題，墨點與金粉粒子四散，最後留下 `CLEAR!` 印記。
- **專屬音效**：以 **Web Audio API** 即時合成，零音檔、零網絡延遲。包括翻紙、張貼委託的解鎖鐘聲、蓋章重擊、D 大調達成和弦、升級號角、連擊提示與老式手機震動聲。右上角有靜音開關，偏好會保存。卡片 hover 自動音效已在 v0.5.1 移除（舊版高頻 tick 刺耳且會因節流／重繪時有時無）；`sfx.hover()` 仍保留為可選的柔和低音，供日後自訂接回。完成委託的蓋章重擊已於 v0.5.2 調柔和：降低 `stamp()` 音量並移除 2.4kHz 高頻噪聲層，保留低頻「砰」；達成和弦、連擊與取消 undo 不變。
- **世界觀文案**：委託會自動加上公會前綴與動詞，例如「【物資補給】調達：街市補給兩餸一湯」、「【緊急委託】討伐：季度財務報表」。表單、提示、對話框亦已統一成委託語氣。
- **質感與互動**：羊皮紙紋理（含雜訊顆粒）、木質公會佈告板、黃銅鉚釘、火漆等級徽章、襯線字體；卡片微微傾斜，懸停時浮起並轉正紙張陰影。
- **物理拖拽排序**：滑鼠可拖整張卡片，觸控與鍵盤可用左上角提手；拖拽時有紙張陰影跟手、原位置留虛線空位、其餘卡片平滑讓位。次序寫入本機儲存，重新整理後仍在；亦可在選取提手後用方向鍵／Home／End 移動。
- **角色狀態欄**：顯示目前獵人的等級火漆章、稱號、EXP 條（`width 0.5s ease-out` 平滑增長）、獎勵分（點擊打開獎勵券）、已達成數與今日連擊；升級時有全螢幕 `LEVEL UP!` 閃光與號角。
- **連擊系統**：同一日連續完成多項委託時，右上角會顯示 `2x COMBO!`、`3x COMBO!`……火焰徽章並帶脈衝動畫。
- **完成 30 天自動收進「歷史」**：已完成超過 30 天的委託會自動標記為歷史，不再佔用主列表、地圖圖釘或公會完成度；歷史仍會計入 EXP、等級、獎勵分與已達成總數。主列表每次只顯示 30 張，底部有「再顯示 30 張」按鈕，另有「歷史」分頁；歷史卡可按「重新開啟」移回待出發（復原會重新歸檔）。排序只在目前列表生效，歷史卡不可拖拽。
- **二人獎勵券**：狀態欄的「獎勵分」與 EXP 分開計算——完成委託按難度賺獎勵分（1 星 10 分、5 星 50 分），EXP 只管等級。任一位獵人都可以寫獎勵券給對方（例如 A 寫「請你飲珍珠奶茶」10 分給 B；B 也可以寫券給 A）；對方用自己賺到的獎勵分兌換，兌換只扣獎勵分、不影響 EXP；未兌換的券可由送出者收回，已兌換的會留在紀錄。開啟方式：狀態欄的獎勵分按鈕，或切換使用者後再開同一按鈕。
- **雙人身份**：兩位獵人可以各自改名；每一張委託都會標明由誰張貼、由誰達成。
- **委託管理**：張貼委託（名稱、類別、難度 1–5 星、地點、出發時間、備註）、詳情、編輯、刪除、完成／改回待出發、復原。
- **地圖標記**：Leaflet 地圖、點擊或拖動圖釘選點、地點搜尋、使用目前位置；地圖頁可篩選、點圖釘看摘要、直接蓋章完成。
- **篩選與進度**：全部／待出發／已完成／歷史，以及以目前委託計算的公會完成度圓環與統計。
- **PWA 準備**：Manifest、Service Worker、主畫面圖示，可離線開啟 App 外殼（地圖底圖除外）。
- **本機儲存與備份**：委託、稱呼、使用者、排序、`archived` 標記與獎勵券存在 `localStorage`；EXP、等級、獎勵分、連擊由委託紀錄即時推算。匯出備份會包含歷史旗標與獎勵券；舊備份沒有 `rewards` 欄位也可匯入並自動補空清單。
- **流暢的觸控版面**：手機優先，以 Android、iPhone 與華為瀏覽器為目標；不依賴 Google 服務、外部字體或 CDN。

第一次打開會有 4 張範例委託，方便立即看到列表、地圖與狀態欄的效果。你可以到「公會設定」改成兩位的稱呼，再清除範例委託，開始貼自己的委託。

## 立即運行

只需要 Node.js 16 或以上，**不需要 `npm install`，也不需要建置**。

在專案根目錄開啟終端機後：

```powershell
npm start
```

然後打開 <http://127.0.0.1:4173>。

### 啟用 AI 續寫

先在 [DeepSeek 平台](https://platform.deepseek.com/api_keys) 申請 API Key，二選一：

1. **在網頁設定**：右上角齒輪 → 「AI 續寫（DeepSeek）」→ 貼上 Key → 儲存。Key 只存在這部裝置的瀏覽器（`huntdate:ai:v1`），不會寫入備份或專案檔。
2. **用環境變數**（PowerShell）：

```powershell
$env:DEEPSEEK_API_KEY = "sk-你的key"
npm start
```

模型預設為 `deepseek-flash`，可用 `$env:DEEPSEEK_MODEL = "deepseek-v4-pro"` 覆蓋。預設透過本機 `npm start` 的 `/api/ai/continue` 代理轉發，避免瀏覽器 CORS 問題；若把網站放上純靜態主機，會改用瀏覽器直接呼叫 DeepSeek（需要在設定頁填 Key，且受該公司 CORS 政策影響）。編輯程式或拉取新版本後，記得先按 Ctrl+C 再重新 `npm start`，新的 `/api/...` 路由才會生效。

想換 port：

```powershell
$env:PORT=8080; npm start   # PowerShell
```

```bash
PORT=8080 npm start         # bash
```

自動測試：

```powershell
npm test
```

## 放到網上，給三種手機使用

這是一套純靜態網站，整個資料夾可以直接放到任何靜態主機（Cloudflare Pages、Netlify、Vercel、GitHub Pages、Firebase Hosting，或自己的靜態伺服器）。不需要後端。

1. 把專案資料夾上傳／連接至主機。
2. 用 **HTTPS** 網址開啟（PWA 安裝、Service Worker 和定位都需要 HTTPS；本機 `localhost` 例外）。
3. **iPhone / iPad**：用 Safari 打開 → 分享按鈕 → 「加入主畫面」。
4. **Android / 華為**：用瀏覽器打開 → 選單 → 「安裝應用程式」或「加入主畫面」（不同瀏覽器的字眼略有不同）。

> 目前是**單機網頁版**：放到網上之後，你和她可以在各自的電話打開，但**兩部電話的委託資料未會自動同步**。要真正共用同一個委託欄，下一步是接上雲端資料庫；已預留的位置和建議做法見 [docs/FUTURE.md](docs/FUTURE.md)。

### 部署小提醒

- 所有路徑都是相對路徑，放在網域根目錄或子資料夾都可以。
- 更新網頁檔案後，請把 `sw.js` 內的 `CACHE_NAME` 版本號加一（目前是 `huntdate-shell-v18`），讓已安裝的 PWA 換新快取。
- Service Worker 對同源檔案採用**網絡優先、離線才用快取**；由舊版本升級時會自動喚回已開啟的分頁，所以啟動 `npm start` 後重新整理即可看到最新版本，不必手動清除快取。
- 地圖底圖與地點搜尋由第三方 OpenStreetMap 提供，用家需要連網；詳情見下面的「第三方服務」。
- 音效由瀏覽器即時合成，無需額外檔案；若瀏覽器不支援 Web Audio，會自動靜默，不影響操作。首次互動前，瀏覽器可能禁止播放聲音，屬正常現象。

## 目前限制（請先看）

- **本機儲存**：委託、稱呼、目前使用者與排序只存在這部裝置的瀏覽器（`localStorage`）。換裝置、換瀏覽器、換網址或清除網站資料後不會自動帶走，請用「匯出備份」保存。音效偏好另存在 `huntdate:sfx:v1`，AI Key 存在 `huntdate:ai:v1`，天氣快取在 `huntdate:weather:v1`；這些都不屬於匯出備份。
- **未會跨機同步**：沒有帳戶系統、沒有後端、沒有即時同步。這是下一階段的工作。
- **地圖需要連線**：App 外殼（列表、表單、委託操作、音效與蓋章動畫）可離線使用，但地圖底圖、地點搜尋和目前位置需要網絡。
- **地點搜尋**：只在你按下搜尋按鈕時，才把搜尋文字送到 OpenStreetMap 的 Nominatim 服務，不會在打字時逐字送出。
- **私隱**：資料沒有加密；請不要放敏感個人資料（如密碼、身份證號碼）。地圖會向 OpenStreetMap 伺服器發出請求，對方會看到你的 IP 位址。
- **沒有推送通知**：提醒功能未包含在這一版。
- **AI 續寫需要 DeepSeek API Key 及網絡**，費用由用家的 DeepSeek 帳戶承擔；沒有 Key 或離線時只會顯示錯誤提示，不影響其他功能。AI 生成內容屬草稿，張貼前請自行檢查。
- **實機測試範圍**：已用 Chromium 桌面版（1280×800）及 390×800／360×780 手機 iframe 視口測試；未在 iPhone、華為或其他實體手機逐一測試。安裝提示、定位權限和「加到主畫面」的實際字眼可能因瀏覽器版本而異。

## 日常使用

1. 打開「公會設定」，輸入兩位的稱呼，選好這部裝置目前由誰使用。
2. 回到委託榜，按「張貼新委託」（或底部中間的紅色印章）。
3. 填好委託名稱、類別和難度；在地圖上釘選出沒地點；需要時設定出發時間。標題會自動加上公會委託前綴。
4. 選擇「由哪位獵人張貼」，張貼委託。
5. 想達成時，按卡片上的「蓋章完成」，或打開詳情按「蓋章完成」。紅色印章蓋下後，卡片會留下 `CLEAR!` 印記與紅筆劃線，EXP、獎勵分與今日連擊同步更新。
6. 右上角喇叭按鈕可隨時靜音；點選卡片左上角提手可用方向鍵移動次序，或在桌面用滑鼠直接拖曳卡片。
7. 在「地圖」頁可以點選圖釘、看委託摘要、直接蓋章完成，或打開詳情。

### 歷史與列表上限

- 已完成（`status === 'done'`）而且完成時間超過 **30 天**的委託，會在開啟 App、分頁回到前景、每小時檢查或匯入舊備份後自動標記 `archived: true`。剛好 30 天不會歸檔，超過 1 毫秒才歸檔。
- 主列表（全部／待出發／已完成）只會列出未歸檔的近況，每次最多顯示 **30 張**；底部「再顯示 30 張（尚餘 N 張）」會再載入下一批，切換篩選會重設為 30。這樣 DOM 不會一次畫出幾百張卡。
- 「歷史」分頁按完成日期新至舊顯示已歸檔委託，沒有拖拽提手；卡片可按「重新開啟」移回待出發，復原會放回歷史。歷史卡的詳情不會顯示「地圖」連結（地圖只顯示目前委託）。
- 歷史只係從目前列表與地圖隱藏，**不會刪除**，仍計入 EXP、等級、獎勵分與已達成總數；公會完成度圓環、待出發／已完成／總委託統計和地圖圖釘則只計目前（未歸檔）委託。

### 獎勵券與獎勵分

- **獎勵分**與 EXP 分開：EXP 只用來升等級；獎勵分在完成委託時按難度賺取（1 星 10 分、2 星 20 分、3 星 30 分、4 星 40 分、5 星 50 分），歷史委託照樣計入已賺分數。
- 狀態欄的「獎勵分」數字其實是一個按鈕；按下去會打開獎勵券面板。面板會顯示你與對方的可用分數（已賺／已用）。
- **A 寫券給 B**：以目前使用者（例如 A）名義，在「禮物／獎勵內容」填「請你飲珍珠奶茶」，「所需獎勵分」填 10，按「寫給對方」。B 會在「送給你的券」看到它；如果 B 用自己的獎勵分餘額夠 10 分，就可以按「用 10 分兌換」。
- **B 寫券給 A**：在右上角或設定切換目前使用者為 B，再打開獎勵券面板，方向會變成「以 B 名義，寫給 A」。A、B 的獎勵分各自計算，不會互相扣分；A 寫券時不會扣 A 的分。
- 兌換只會扣兌換者（收券者）的獎勵分，不會改動 EXP、等級或委託紀錄。每張券只能兌換一次；未兌換的券可由送出者「收回」，已兌換的會留在「已兌換紀錄」（方便提醒對方送禮）。
- 若日後取消／改回一項已完成委託，該委託已賺的獎勵分會即時減少；可用餘額以 0 為下限，已用分數仍會顯示，可能出現「已賺 < 已用」的情況（例如已完成 20 分、已換 10 分，再取消該完成項）。

### 自訂首頁插畫輪播

1. 把圖片（`.jpg`、`.jpeg`、`.png`、`.webp`、`.gif`、`.svg`、`.avif`）放進 `images/gallery/`。
2. 用 `npm start` 開啟時，`/api/gallery` 會自動列出資料夾內的圖片，首頁插畫會定時輪播；可用圖片下方的 ‹ › 按鈕手動切換。
3. 想自訂標題、替代文字或輪播間隔，編輯 `images/gallery.json`（`intervalMs` 範圍 3000–60000）：

```json
{
  "intervalMs": 8000,
  "images": [
    { "file": "rabbit.svg", "caption": "月下祈願 · 兔子", "alt": "月下兔子插畫" },
    { "file": "sunset.jpg", "caption": "海旁日落", "alt": "海旁日落相片" }
  ]
}
```

純靜態主機沒有 `/api/gallery`，請同時把圖片檔名加入上面 `images` 陣列；只放檔案不改 JSON 的話，靜態主機不會自動發現新圖。圖片會以 4:3 裁切顯示，建議用橫向圖片。預設只在 `prefers-reduced-motion` 關閉自動輪播，手動切換仍可用。

### AI 續寫是怎樣運作

- 表單按「AI 續寫」時，會把表單上的名稱、已選類別／難度與備註送到 DeepSeek；生成的 JSON 會經過 `normalizeAiQuest()` 檢查及截斷（名稱最多 40 字、備註最多 200 字），再填入表單。
- 系統提示要求使用香港繁體中文、只輸出 JSON，名稱不要自行加【】前綴，類別限五個既有類別，難度 1–5 星，備註 40–140 字。
- 請求由 `js/ai.js` 的 `requestQuestContinuation()` 發出：先試 `/api/ai/continue`（由 `scripts/serve.mjs` 用 Node `https` 轉發，Key 可來自請求標頭或環境變數），回 404／405／501 才視為靜態環境直接呼叫 DeepSeek。代理會固定加上 `response_format: { "type": "json_object" }` 與 `thinking: { "type": "disabled" }`，模型是 `deepseek-flash`（可用 `DEEPSEEK_MODEL` 切換至 `deepseek-v4-pro`）。
- 錯誤會轉成中文提示（無 Key、Key 無效、餘額不足、限流、超時、網絡不通等），不會讓表單卡死。

### 生日與運勢 API 接口

- 目前沒有硬綁任何外部運勢 API；預設的運勢是 `js/daily.js` 的本地 8 組趣味文案，按日期、獵人 id 與生日決定，所以兩人、每日的結果不同但可重現。運勢卡標明「趣味」，不是專業占星或醫療／投資建議。
- 生日存於 `state.settings.profiles[].birthday`（`YYYY-MM-DD`），星座由 `getZodiacSign()` 計算；A `2000-06-20` → 雙子座（風象），B `2001-01-31` → 水瓶座（風象）。
- 想接真實運勢 API，編輯專案根目錄的 `fortune-api.json`：

```json
{
  "provider": "deckaura",
  "endpoint": "https://horoscope.deckaura.com/api/daily/{sign}",
  "format": "standard",
  "headers": {},
  "timeoutMs": 8000
}
```

  - `provider`：`local`（預設）、`http`（你自己的正規化 API）、`deckaura`（免費公開星座 API，回應為英文概述、幸運數字／顏色與 1–5 評分，系統會映射成中文等級與本地宜忌，失敗時回落本地）。
  - `endpoint` 支援佔位符 `{sign}`（如 `gemini`）、`{date}`（`YYYY-MM-DD`）、`{profile}`、`{birthday}`；沒有佔位符時會自動加 query string `?sign=...&date=...&profile=...&birthday=...`。
  - 正規化 `http` API 回應需為 JSON：`level`、`line`（運勢句子）、`good`（宜）、`bad`（忌）、`color`（幸運色）、`direction`（方位），可選 `luckyNumber`。欄位會截斷及缺少時用本地值補上；`provider` 與 `source` 只用於顯示／除錯。
  - 接口適配在 `js/fortune.js`：`localFortuneProvider`、`createFortuneHttpProvider()`、`providerFromConfig()`、`normalizeRemoteFortune()`、`resolveDailyFortune()`。`fortune-api.json` 載入失敗、HTTP 非 2xx、超時（預設 8 秒）或 JSON 格式錯誤，UI 會繼續顯示本地運勢，不會卡住或報錯。
  - **不要把私密 API Key 放入公開的前端 `fortune-api.json` 或 `headers`**；若 API 需要 Key，應自建同源代理再讓 `endpoint` 指向該代理。Deckaura 免費、免 Key，但屬第三方服務，穩定性、CORS、內容語言與私隱要自行衡量；免費 API 隨時可能更改。
- 免費公開星座 API 例子（第三方，未預設啟用）：[Deckaura Horoscope API](https://horoscope.deckaura.com/api/daily/gemini)（2026-12 測試可回應 HTTP 200，英文 overview/love/career/lucky_number/lucky_color/rating）。

### 備份

- **匯出備份**：下載 `huntdate-backup-YYYY-MM-DD.json`。
- **匯入備份**：會取代這部裝置目前的委託、歷史、獎勵券和稱呼設定，匯入前有確認。
- 備份檔案帶有資料格式版本（目前是 v1）；更新版本時要在 `js/model.js` 加入相應的遷移。
- 等級、EXP、獎勵分與連擊不是獨立欄位，而是由備份內的委託狀態、難度與完成時間即時推算；獎勵券（含已兌換紀錄）與 `archived` 旗標則直接保存在狀態內。還原舊版備份（沒有 `rewards`）會自動補一個空獎勵券陣列。

## 專案結構

```text
.
├─ index.html                 版面、SVG 圖示與各對話框
├─ manifest.webmanifest       PWA 名稱、圖示、主畫面捷徑
├─ sw.js                      App 外殼離線快取
├─ css/app.css                手機優先的介面樣式（含木框、印章、升級、連擊動畫）
├─ js/
│  ├─ ai.js                   DeepSeek 續寫：提示詞、結果正規化、代理／直連請求
│  ├─ daily.js                天氣代碼、趣味運勢與注意事項的純函數
│  ├─ fortune.js              生日星座、本地運勢 provider、HTTP／Deckaura adapter 與 fallback
│  ├─ gallery.js              首頁插畫載入、自動輪播與按鈕控制
│  ├─ model.js                純資料邏輯、驗證、排序、EXP/等級/連擊、30 天歸檔、獎勵券與獎勵分
│  ├─ repository.js           本機儲存（日後可換成雲端版本）
│  ├─ map.js                  Leaflet 地圖、圖釘、地點選擇器
│  ├─ sfx.js                  Web Audio API 合成音效與靜音偏好
│  ├─ sortable.js             Pointer／鍵盤拖拽排序控制器
│  └─ app.js                  介面、事件、對話框、PWA 安裝
├─ vendor/                    Leaflet 1.9.4（BSD-2-Clause，附授權檔）
├─ icons/                     PWA 圖示、Apple touch icon、favicon
├─ scripts/
│  ├─ serve.mjs               零依賴本機靜態伺服器
│  └─ generate_icons.py       重新生成圖示（Pillow + numpy）
├─ images/
│  ├─ gallery.json            插畫標題、替代文字、輪播間隔（靜態主機用）
│  └─ gallery/rabbit.svg      預設原創兔子插畫
├─ fortune-api.json           運勢 provider 設定（預設 local；可選 http／deckaura）
├─ tests/
│  ├─ model.test.mjs          資料層自動測試（36 項）
│  └─ features.test.mjs       每日簡報、AI 提示／解析、畫廊合併、生日星座與運勢 provider 等測試（15 項）
├─ HANDOFF.md                 本次工作交接記錄（新會話先看）
├─ docs/
│  ├─ FUTURE.md               雙人同步與 App 包裝的預留方案
│  └─ screenshots/            介面預覽圖
└─ README.md
```

圖示已經生成並提交，平時不需要重新執行 `generate_icons.py`。要重做圖示才需要 Python、Pillow 和 numpy。

## 資料設計

所有日期以 UTC ISO 字串儲存，顯示時轉回裝置的本地時區。委託欄位包括：

`id`、`title`、`category`、`difficulty`、`notes`、`location{name, lat, lng}`、`scheduledAt`、`status`、`createdBy`、`createdAt`、`updatedAt`、`completedBy`、`completedAt`、`archived`、`isSample`。

`archived` 只會出現在 `status === 'done'` 的委託；由 `archiveOldCompleted(state, now)` 按 30 天門檻設定，`setQuestStatus()` 改回待出發或重新完成時會清為 `false`。`SCHEMA_VERSION` 仍是 1，舊資料沒有 `archived` 會正規化為 `false`。

獎勵券存在 `state.rewards.coupons`，每張欄位為 `id`、`gift`、`cost`、`giverId`、`receiverId`、`createdAt`、`redeemedAt`、`redeemedBy`。`createRewardCoupon()` 驗證禮物 1–40 字與整數分數 1–9999；`redeemRewardCoupon()` 只准收券者用自己餘額兌換；`deleteRewardCoupon()` 只准送出者收回未兌換的券。`getRewardPointsEarned()` = 該獵人所有已完成委託（包括歷史）的 `難度 × 10`；`getRewardPointsSpent()` = 該獵人已兌換獎勵券總分；`getRewardBalance()` = 兩者相減，最低為 0。

排序以 `state.quests` 陣列次序為準：新委託置頂，拖拽或鍵盤移動後由 `reorderQuests()` 重排並持久化；在篩選檢視中排序會用 `applyVisibleOrder()` 把可見委託寫回原本佔用的位置，隱藏委託不受影響。

角色數值由 `getHunterProgress()` 即時推算：
- EXP：每項已完成委託按難度給予 `20 + 難度 × 20`（1 星 40、5 星 120）。
- 等級曲線：`getXpForLevel(n) = 25 × (n − 1) × (n + 2)`，Lv.1→2 需 100 EXP，之後每級遞增。
- 獎勵分：`難度 × 10`（與 EXP 分開，可用來兌換獎勵券）。
- 連擊：該獵人於本地「今日」完成的委託數目，達 2 項起顯示 `Nx COMBO!`。

設定的欄位包括兩位獵人（`id`、`name`、`tone`、`birthday`）和目前使用者。生日為 `YYYY-MM-DD` 或空字串；舊資料沒有生日時，`hunter-a`／`hunter-b` 會自動補上預設生日。所有 UI 操作都經由 `js/model.js` 的函數修改資料，再由 `LocalQuestRepository` 寫入瀏覽器。這個細小的 `load/save` 介面就是日後換成雲端同步的分界位。音效偏好（`huntdate:sfx:v1`）、AI Key（`huntdate:ai:v1`）與天氣快取（`huntdate:weather:v1`）獨立存於 `localStorage`，不屬於匯出資料版本；運勢 provider 設定在 `fortune-api.json`，不屬於匯出備份。

### 自動測試覆蓋

- 建立／驗證委託，包括缺欄位、超長文字、無效座標和時間；
- 新增、修改、刪除、完成／取消完成，以及復原所需的資料一致性；
- 稱呼與目前使用者的切換；
- 完成度與篩選；
- 日期、相對日期、問候語和頭像字；
- 委託前綴與動詞、難度 EXP／賞金、等級曲線、今日連擊、取消完成後的回退；
- 手動排序、篩選排序合併、錯誤排序資料的拒絕；
- 30 天歸檔：嚴格邊界、唯讀原始狀態、未完成不會歸檔、歷史仍計入 EXP／獎勵分、重新開啟會清 `archived`；
- 獎勵券：表單驗證、建立、方向限制、餘額不足、重複兌換、收回權限、兌換後 EXP 不變、A／B 分數獨立、舊資料與損壞獎勵券的正規化；
- 每日運勢與注意事項的決定性、天氣 WMO 代碼與描述、Open-Meteo 網址參數；
- 生日正規化、星座邊界日期、舊資料自動補生日、本地運勢包含星座、標準與 Deckaura payload 正規化、HTTP provider 的 URL 佔位符／headers、遠端失敗回落本地；
- AI 提示詞、結果清理／截斷、JSON 圍欄與前後雜訊解析、代理請求、代理缺席時直連、缺少 Key 的錯誤；
- 畫廊 API 檔案清單與 manifest 標題合併、靜態 manifest fallback、巡播間隔上下限；
- 儲存資料的洗牌、舊資料和損壞 JSON 的降級；
- 本機儲存層的載入、儲存、備份和無儲存空間時的記憶體模式。

## 第三方服務與授權

- **Leaflet 1.9.4**：BSD-2-Clause，已在本機 `vendor/` 內，不連 CDN；授權見 [vendor/LEAFLET-LICENSE.txt](vendor/LEAFLET-LICENSE.txt)。
- **OpenStreetMap 圖磚**：`tile.openstreetmap.org`，版權標示在地圖右下角。請遵守 OSM 的圖磚使用政策；如果日後流量變大，應改用商用圖磚方案或自架圖磚。
- **Nominatim 地點搜尋**：`nominatim.openstreetmap.org`，只在按下搜尋時查詢，每次最多取 5 個建議。正式大量使用前應改用合適的商用地理編碼服務或自架。
- **Open-Meteo 天氣**：`api.open-meteo.com`，開啟首頁時以香港座標查詢目前與當日天氣；結果快取 30 分鐘。不需要 API Key；天氣資料版權屬 Open-Meteo（CC BY 4.0），天氣卡已標示來源。私隱政策見 Open-Meteo 官網。
- **DeepSeek API**：只在按下「AI 續寫」時，把表單上的委託文字與提示詞送到 `api.deepseek.com`（或 `npm start` 本機代理再轉發）；不按就完全不會傳送。API Key 由用家自備，費用由用家帳戶承擔。請勿把 Key 寫入公開的版控或前端檔案。
- 其他介面圖示、文案、音效（Web Audio 即時合成）和動畫都是這專案自己撰寫／繪製的，沒有下載外部音效包、字體或 CDN 資源。

## 下一步

- 要把兩個人的電話真正連到同一個委託欄，需要加帳戶、配對房間和雲端資料庫。設計和資料表建議見 [docs/FUTURE.md](docs/FUTURE.md)。
- 之後要包成 Android、iPhone 與華為 App，也建議沿用同一套網頁資產，先以 PWA 方式共用，再按平台包裝；詳情同樣在 [docs/FUTURE.md](docs/FUTURE.md)。
- 可考慮加入更多公會委託種類、成就徽章、自訂稱號與季節性活動，但都要保留離線優先與零核心外部依賴。
- 首頁插畫目前是檔案輪播；日後可加「上傳圖片到 IndexedDB」或按季節自動換圖。
- AI 續寫可考慮加入地區／天氣條件（例如雨天建議室內行程）、語氣選項與「再生成一次」按鈕。
