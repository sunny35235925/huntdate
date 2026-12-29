# 之後的路：雙人同步與 App 包裝

這份文件不是承諾功能，而是記錄「之後要用的東西」已經放在哪裡、還缺甚麼，以及建議的落地次序。目前的網頁版只做本機儲存，**未會自動同步到另一部電話**。

## 1. 目前已預留的基礎

| 已預留 | 位置 | 用途 |
|:--|:--|:--|
| PWA 設定 | `manifest.webmanifest`、`icons/` | 安裝到主畫面、顯示名稱、圖示、主畫面捷徑 |
| 離線 App 外殼 | `sw.js` | 快取 HTML、CSS、JS、Leaflet、圖示；地圖圖磚與地點搜尋不攔截 |
| 純資料邏輯 | `js/model.js` | 驗證、建立、修改、完成、篩選、格式化；可原樣搬到 App 或 Worker |
| 資料版本 | `SCHEMA_VERSION`、`normalizeState()` | 日後加欄位時可寫明確的遷移，而不是猜資料形狀 |
| 儲存分界 | `js/repository.js` | UI 只依賴 `load()` / `save()`；日後換成遠端版本不必重寫整個介面 |
| 穩定 ID 與時間戳 | 任務的 `id`、`createdAt`、`updatedAt`、`completedAt` | 遠端同步時辨識同一任務、處理衝突 |
| 備份格式 | 設定內的匯出／匯入 | 沒有雲端前的資料保存；也是之後遷移到資料庫的來源 |
| 多平台版面 | `css/app.css`、`js/map.js` | 不依賴 Google 服務或 CDN，覆蓋 iPhone、Android、華為的瀏覽器 |
| 自動測試 | `tests/model.test.mjs` | 現有的資料規則，換儲存層時仍可重用 |

## 2. 第一優先：雙人共用同一個任務板

### 使用情境

1. 其中一人建立「兩人的房間」，取得邀請碼或邀請連結。
2. 另一人登入，輸入邀請碼加入。房間只有兩個人。
3. 兩邊都看到同一份任務列表和地圖；發佈、完成、編輯、刪除都會同步。
4. 斷網時仍可操作，重連後把改動上傳。

### 為何不能只保留 localStorage

localStorage 是每個瀏覽器獨立的，不能跨裝置共用。要跨機同步，至少需要一個可公開連線的 API 與資料庫，以及登入／房間權限。

### 建議資料表（概念）

以下以關聯式資料庫為例；用 Supabase、自己的 Node/Python API 或 Firestore 之類都可以，重點是權限和同步語意。

```sql
rooms (
  id uuid primary key,
  name text not null,
  invite_code text unique not null,
  created_by uuid not null,
  created_at timestamptz not null default now()
)

room_members (
  room_id uuid references rooms(id) on delete cascade,
  user_id uuid not null,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
)

profiles (
  id uuid primary key,
  room_id uuid references rooms(id) on delete cascade,
  slot smallint not null check (slot in (1, 2)),
  display_name text not null check (char_length(display_name) between 1 and 12),
  tone text not null default 'gold',
  unique (room_id, slot)
)

quests (
  id uuid primary key,
  room_id uuid references rooms(id) on delete cascade,
  title text not null,
  category text not null check (category in ('food','stroll','play','adventure','daily')),
  difficulty smallint not null check (difficulty between 1 and 5),
  notes text not null default '',
  location_name text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  scheduled_at timestamptz,
  status text not null default 'open' check (status in ('open','done')),
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_by uuid references profiles(id),
  completed_at timestamptz,
  deleted_at timestamptz,
  is_sample boolean not null default false
)
```

與目前 `model.js` 的對應：

- `settings.profiles[0/1]` → `profiles` 的兩個 slot。
- `quests.location` → `location_name` + `lat` + `lng`。
- `createdBy` / `completedBy` 在遠端要對應房間內的 profile id，不再使用全域的 `hunter-a` / `hunter-b`。
- `scheduledAt` 在目前是本機時間轉成的 UTC ISO 字串；remote 版可直接存 `timestamptz`。
- 目前刪除是真正移除；同步版建議改用 `deleted_at`（tombstone），否則另一部裝置的本地副本不知道要刪除。

### 同步介面（建議）

把現在的 `load()` / `save()` 抽象延伸成非同步 repository，讓 `app.js` 不用知道後端是甚麼：

```js
class QuestRepository {
  async loadRoom(roomId) {}
  async upsertQuest(questInput) {}
  async setStatus(questId, done, profileId) {}
  async softDeleteQuest(questId) {}
  subscribeRoom(roomId, onChange) {} // 例如 Realtime / WebSocket
}
```

同步規則建議：

- 每張任務以 `updated_at` 做 last-write-wins；必要時加入 `version` 或 `revision` 避免舊寫覆蓋新寫。
- 同一時間只有很少的資料，最簡單可先「每次 mutation 立即送 API，收到 Realtime 事件後重新拉房間」。
- 離線佇列：把待上傳操作存在 IndexedDB；重連後按次序重播，失敗要顯示「未同步」而非假裝成功。
- 建立房間、加入房間、更新稱呼、任務 mutation 都應該由資料庫的權限規則（RLS）限制，只允許房間成員讀寫。
- 二人房間可以用邀請碼，但邀請碼要可重新生成；不要把服務帳戶金鑰（service role key）放到前端。若用 Supabase，前端只可使用 anon public key，並開啟 RLS。

### 登入方式

- 要避免依賴 Google 登入（華為裝置未必有 Google 服務），可選電郵一次性連結／OTP，或 Apple 登入加電郵。
- 如果暫時不想做帳戶系統，也可先做「低門檻私人房間」：房間 ID + 長隨機邀請碼，兩部裝置各自保管憑證。但這本質上是共享密碼，安全性較低，適合二人私人用途，且要在 UI 說明清楚。
- 不要在這一階段直接使用現有的本機 JSON 備份當同步資料；它沒有帳戶和衝突處理。

### 這個階段還要改的 UI

- 首頁加「建立房間／加入房間」流程，以及配對狀態。
- 任務列表和地圖加上同步狀態（已同步／同步中／離線待上傳）。
- 匯入備份時，若已在房間內，需要決定「只匯入新任務」或「覆蓋房間」；目前只有「取代本機」。
- 完成／編輯的 toast 要考慮遠端操作被拒絕時的錯誤顯示。

## 3. 第二階段：包成 App

### 共用原則

目前所有介面都是靜態 HTML/CSS/JS，沒有後端渲染框架。這個形狀對 PWA 和 WebView 包裝最有利：同一套檔案可以給網頁、Android、iOS 和華為的 Web 容器使用。

### PWA（今日已可用）

- iPhone：Safari「加入主畫面」。
- Android：Chrome／Edge／Samsung Internet 安裝。
- 華為：華為瀏覽器選單「加入主畫面」或「安裝應用程式」；不同版本支援程度不同，但網頁本身可照常使用。
- 需要 HTTPS，並保留目前的 `manifest.webmanifest`、Service Worker 和 192／512／maskable 圖示。

### Android 與 iOS（之後）

建議用 **Capacitor** 把現有網頁資產包成原生外殼，而不是另寫一套介面：

1. 加一個 `scripts/build-web.mjs`，只複製執行時需要的檔案（`index.html`、`css/`、`js/`、`vendor/`、`icons/`、`manifest.webmanifest`、`sw.js`）到 `www/`。
2. Capacitor 的 `webDir` 指向 `www/`。
3. Android 設定定位權限、狀態列和啟動畫面；iOS 在 `Info.plist` 加 `NSLocationWhenInUseUsageDescription`，並準備 App 圖示和啟動畫面。
4. 如果保留 PWA 的 Service Worker，Android WebView 未必會用它；Capacitor 原生環境可改用 App 內建的本機資料層或 Capacitor 的儲存外掛。網頁版仍可繼續用 Service Worker。
5. 要把資料存得比 WebView localStorage 更穩，可將 `LocalQuestRepository` 的後端換成 Capacitor Preferences／SQLite（介面保持不變）。
6. 發佈 Android 需要簽署金鑰；發佈 iOS 需要 Apple Developer 帳戶和 Mac／Xcode 建置環境。

### 華為 / HarmonyOS 的注意事項

- 在新款華為裝置上，**PWA／瀏覽器加到主畫面**是最省成本、可以立即使用的路線。
- 最新的 HarmonyOS NEXT 不是 Android，不能直接把 Android APK 放上去，也不一定能用 Capacitor 包。如果日後一定要在華為 AppGallery 上架，需要另外評估 HarmonyOS 原生殼（例如 ArkWeb 載入同一套本機網頁資產）或其他跨平台方案。
- 現有網頁已避免依賴 Google Fonts、Google Maps、Google Play Services 或 Google 登入，對華為裝置較友善。

## 4. 可以稍後才考慮的東西

- 推送通知／出發提醒（需要後端排程和 iOS/Android 權限）。
- 相片、評分或回憶記錄（會擴大資料表和儲存需求）。
- 離線地圖圖磚（OSM 圖磚的使用政策不適合大批預先下載；應改用適合的方案）。
- 路線規劃、多日行程、更多任務分類。
- 多房間／多於兩位成員。

## 5. 建議次序

1. 先部署目前 PWA，在你們兩部電話試用，確認介面、流程和文案。
2. 決定雲端方案（例如自架 Node + PostgreSQL，或 Supabase + email OTP），做房間、登入、RLS、任務同步和離線佇列。
3. 把目前 `LocalQuestRepository` 換成遠端 repository，保留 `model.js` 的驗證和格式化。
4. 最後才包 Android／iOS；華為先用 PWA，再按需要評估原生 HarmonyOS 殼。
