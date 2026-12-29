# 方案 B：VPS + Node.js + PostgreSQL 後端實作計劃

- 專案：任務清單 · 雙人委託欄（專案根目錄）
- 計劃日期：2026-12-30
- 狀態：**規劃中，尚未實作**
- 前置文件：先讀 `HANDOFF.md`、`docs/FUTURE.md`、`README.md`
- 備註：目前 `sw.js` 已到 `huntdate-shell-v14`，`js/` 內亦有 `ai.js`、`daily.js`、`gallery.js`、`sfx.js`、`sortable.js` 等檔案；`HANDOFF.md` 部分內容可能滯後，動工前要重新核對。

---

## 1. 目標與非目標

### 目標
- 兩個人（香港／澳門的 iPhone、Android、華為手機）共用同一個私人任務板。
- 任務新增／修改／完成／刪除跨裝置同步；保留離線操作。
- 登入不依賴 Google（華為裝置可用）；使用 Email OTP。
- 保留現有 PWA UI 和 `model.js` 資料規則，不重寫整個前端。
- 部署在自己的 VPS；前後端分離（前端仍放 Cloudflare Pages）。
- 完成後可作為 CV 的個人全端／後端專案。

### 非目標（第一版不做）
- 公開社交、搜尋其他用戶、多於兩個成員的房間。
- 推送通知、照片、路線規劃、離線地圖圖磚。
- 原生 App 包裝（Capacitor / HarmonyOS）留到後端穩定之後。
- 多區域、高可用、Kubernetes、microservices。

---

## 2. 架構

```text
手機 PWA（iPhone / Android / 華為）
        │ HTTPS / JSON + Cookie session
        ▼
Cloudflare Pages：app.example.com（現有靜態 PWA）
        │ fetch https://api.example.com
        ▼
VPS（建議：香港／新加坡／東京；2 vCPU / 4GB RAM / 40GB SSD）
  Caddy（80/443，自動 Let's Encrypt HTTPS）
      │ reverse proxy
      ▼
  Node.js 26 LTS（Fastify + TypeScript）
      ├─ Better Auth（Email OTP / session）
      ├─ REST API /api/v1
      ├─ rate limit / validation / logging
      └─ 只連內網 PostgreSQL
             ▼
  PostgreSQL 19（或 18；Docker volume pgdata，不公開 port）
```

- 前端：現有 PWA 繼續以純靜態檔部署在 Cloudflare Pages。
- 後端：一個 Node 服務（可以與資料庫、Caddy 用 Docker Compose 管理）。
- 不使用 Google 登入；Email OTP 經 Resend／Postmark 發送。
- 初期用 REST + 10–15 秒 polling；SSE／WebSocket 留到有需要才加。

---

## 3. 技術選型（2026 年 12 月）

| 層 | 選擇 | 原因 |
|---|---|---|
| Runtime | **Node.js 26 LTS（Lithium，2026-10 進入 LTS）** | 最新 Active LTS；支援期長 |
| 語言 | TypeScript（strict） | 前後端型別一致；CV 可寫 |
| Web framework | **Fastify**（預設；Hono 為替代） | 成熟、schema validation、plugin、適合 VPS 長時間運行 |
| Database | **PostgreSQL 19**（若 VPS/映像未提供，用 18） | 2026-11-19 最新 major；transaction、constraint、index、RLS 能力 |
| ORM / migration | Drizzle ORM + drizzle-kit + postgres.js | TypeScript-first、貼近 SQL、migration 可審核 |
| 認證 | Better Auth + Email OTP（如套件有相容問題，fallback 自寫 OTP） | 自架、Email 登入、免 Google；可加 Passkey 作選項 |
| Email | Resend 或 Postmark（SMTP/API） | 不用自己架 mail server；送達率較好 |
| 驗證 | Zod | API input 與環境變數驗證 |
| Logging | pino（Fastify 內建） | JSON log、容易接監控 |
| 測試 | 現有 `node:test` 保留；後端用 Vitest 或 node:test；E2E 用 Playwright | 兩個 browser context 模擬兩人 |
| 反向代理 | Caddy 2 | 自動 HTTPS、設定短 |
| 容器 | Docker Engine + Docker Compose plugin | 可重現部署 |
| CI | GitHub Actions | lint、typecheck、測試 |
| 前端託管 | Cloudflare Pages | 已選定；CDN、HTTPS、自訂網域 |
| 備份 | pg_dump → Cloudflare R2 / S3 | offsite backup、可還原 |
| 監控 | Uptime Kuma +（可選）Sentry | `/healthz` 檢查與錯誤追蹤 |

---

## 4. 網域與網絡拓撲

- `app.example.com` → Cloudflare Pages（PWA）
- `api.example.com` → VPS 固定 IP → Caddy → Node `api:3000`
- Cloudflare DNS 管理；可選擇開 proxy（SSL mode 要 Full (strict)）；如果 proxy 開啟，Caddy 要設定 trusted proxies / real IP。
- 防火牆只開 22（最好限制來源 IP）、80、443；PostgreSQL 不 publish port。
- CORS 只允許 `https://app.example.com`（開發環境 allowlist localhost）。
- Cookie：HttpOnly、Secure、SameSite=Lax；`app.` 與 `api.` 同屬一個 registrable domain，對登入較簡單。

---

## 5. 資料庫設計

### 5.1 資料表

```sql
-- Better Auth 會管理 users / sessions / accounts / verifications 等表
-- 以下為應用表（概念）

rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null default '獵約公會',
  invite_code_hash text not null,        -- 存 hash，不存明文
  invite_expires_at timestamptz not null,
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

profiles (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references rooms(id) on delete cascade,
  user_id uuid not null references users(id),
  slot smallint not null check (slot between 1 and 2),
  display_name varchar(24) not null,
  tone text not null default 'gold',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_id, user_id),
  unique (room_id, slot)
);

quests (
  id uuid primary key,                    -- 前端 generated UUID，支援離線建立
  room_id uuid not null references rooms(id) on delete cascade,
  title varchar(80) not null,
  category text not null check (category in ('food','stroll','play','adventure','daily')),
  difficulty smallint not null check (difficulty between 1 and 5),
  notes text not null default '',
  location_name text not null default '',
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  scheduled_at timestamptz,
  status text not null default 'open' check (status in ('open','done')),
  created_by uuid not null references profiles(id),
  completed_by uuid references profiles(id),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,                 -- tombstone，同步刪除用
  is_sample boolean not null default false,
  revision integer not null default 1     -- 每次 mutation +1
);

create index quests_room_updated_idx on quests(room_id, updated_at);
create index quests_room_active_idx on quests(room_id) where deleted_at is null;
create unique index rooms_invite_hash_idx on rooms(invite_code_hash);
```

### 5.2 規則
- 每個房間最多兩個 `profiles`（app transaction + unique(room_id, slot)）。
- 邀請碼：至少 8–10 位 random（base32），只在建立／重設時回傳一次；只存 hash（SHA-256 + pepper 或 HMAC）。
- 邀請碼有效期預設 7 日，owner 可 rotate；join 失敗要做 rate limit。
- 刪除任務用 `deleted_at`，不要 hard delete；同步 API 要把 tombstone 傳給前端。
- `revision`：每次 update / status change / delete +1；update 帶 `baseRevision`，不符回 409（見下）。
- 日期全部用 UTC `timestamptz`；前端沿用 ISO 字串。
- 檢查 `room_id` 和 `user_id` 的存取權限：不可只靠前端傳 profileId。

### 5.3 與現有 localStorage state 的對應
- `state.settings.profiles[]` → `profiles`
- `state.quests[]` → `quests`
- `quest.location` → `location_name` + `lat` + `lng`
- `quest.createdBy` / `completedBy`：遠端要對應房間內 profile id；不要再用全域 hunter-a / hunter-b
- 現有 `SCHEMA_VERSION = 1`；前端 state 若改 shape，要在 `normalizeState()` 加 migration

---

## 6. 認證與權限

### 登入
- 使用 **Email OTP**（6 位數字，5–10 分鐘有效）；不使用 Google 登入。
- Better Auth 的 `emailOTP` plugin（或等效）：send OTP + verify OTP；session cookie。
- 建立兩個帳戶後可關閉公開註冊，或加 email allowlist，只允許兩人登入。
- 如果 Better Auth 版本插件不相容：fallback 自寫 `otp_codes`（hash、expires_at、attempts、consumed_at）+ session cookie；這個 fallback 要完整測試。

### 授權
- 所有 `/api/v1/rooms/:roomId/*` 先檢查 session → 查 `profiles` 是否屬該房 → 否則 403/404。
- 客人不能直接查任何 rooms；只能用 invite code 呼叫 `POST /rooms/join`。
- `slot` 1 = owner（建立者）；slot 2 = 第二位；已有兩人不接受第三人。
- 只有 owner 可 rotate invite code。
- 不可把 service key／DB 密碼放前端；前端只拿 session cookie。

### Rate limiting
- OTP send：每 email 3 次／10 分鐘，每 IP 限制。
- OTP verify：15 分鐘內最多 10 次。
- join room：每 IP／用戶每分鐘 5 次。
- 一般 API：基本 per-IP 限制；對兩人用不會影響正常操作。

---

## 7. API 合約（v1）

所有 API 以 `/api/v1` 開頭；Auth 由 Better Auth 處理（`/api/auth/*`）。

### Public
- `GET /healthz` → `{ok:true, db:'up'}`

### Auth / Session（Better Auth）
- `POST /api/auth/email-otp/send`（實際路徑依 Better Auth 版本）
- `POST /api/auth/email-otp/verify`
- `POST /api/auth/sign-out`
- `GET /api/auth/get-session`

### Room / Profile
- `POST /api/v1/rooms` — 建立房間；body `{name?, displayName}`；回傳 room、profile(slot 1)、inviteCode（只此一次）
- `POST /api/v1/rooms/join` — body `{inviteCode, displayName}`；成功加入 slot 2；已滿／過期回明確 error
- `POST /api/v1/rooms/:roomId/invite/rotate` — owner only；回傳新 inviteCode（只此一次）
- `GET /api/v1/me` — `{user, room, profile, membership}`
- `PATCH /api/v1/profiles/me` — `{displayName, tone}`

### Sync
- `GET /api/v1/rooms/:roomId/snapshot` — 房間、profiles、全部 quests（包括 tombstone flags）、serverTime
- `GET /api/v1/rooms/:roomId/changes?since=<ISO>` — 回傳 since 之後有變更的 profiles + quests（含 deleted）
  - 第一版前端 poll 10–15 秒（只在頁面可見時），或專注時立即 poll
  - 之後可加 SSE / WebSocket，不改 REST 合約

### Quest mutations
- `POST /api/v1/rooms/:roomId/quests` — body 包含 client 產生 `id`；新增任務
- `PATCH /api/v1/rooms/:roomId/quests/:questId` — body 包含可改欄位 + `baseRevision`；成功回傳新 `revision`, `updatedAt`
- `POST /api/v1/rooms/:roomId/quests/:questId/status` — `{status:'open'|'done', baseRevision}`；設定 completedBy/completedAt
- `DELETE /api/v1/rooms/:roomId/quests/:questId` — soft delete；idempotent；建議 body 或 header 帶 `baseRevision`（移除衝突可接受 last-write-wins）

### 衝突與 idempotency
- 建立：client-generated `id`，重送同 id 要回傳已存在資料（200/409 指標明確），不要重複建立。
- 更新：server 比較 `baseRevision`；唔 match 回 `409 { error:'conflict', quest:<latest> }`。
- 前端：收到 conflict 時用 server 版本，並提示「另一部裝置已修改」；避免盲目覆蓋。
- 刪除：tombstone 優先；如果一邊完成、一邊刪除，以 deleted_at 為準（UI 顯示已刪除）。
- 回應一律含 `revision`、`updatedAt`；前端 update local cache。

### Error format
```json
{ "error": { "code": "ROOM_FULL", "message": "房間已有兩位成員" } }
```

---

## 8. 前端改動

### 8.1 新增檔案（建議）
- `js/config.js` — API base URL（由 build/env 或 runtime config 提供）
- `js/auth.js` — Email OTP 流程、session 狀態、logout
- `js/remote-repository.js` — 實作非同步 RemoteQuestRepository
- `js/sync-queue.js` — IndexedDB 待上傳佇列、操作重播、去重
- `js/room.js` — 建立／加入房間、invite code、member profiles
- `後端與上線實作計劃_VPS_Node_PostgreSQL.md` — 本計劃

### 8.2 改動
- `app.js` 現在直接 `new LocalQuestRepository()`、同步 `repo.load()` / `repo.save()`。
  - 要改成 async bootstrap：先起 local cache，再載入 session/room snapshot。
  - 所有 mutation 改成 async；成功才更新 sync 狀態，失敗入 queue/顯示錯誤。
- `repository.js` 保持 LocalQuestRepository 作 guest/offline fallback；新增 `RemoteQuestRepository` 實作同一 group of methods（async）。
- 保留 `model.js` 純邏輯；把 validation 用於 server 和 client 兩邊（可共用純函數）。
- 新增 UI：
  - 登入頁（Email → 收 OTP → 驗證）
  - 建立房間／加入房間（邀請碼）
  - 同步狀態 chip：已同步／同步中／離線待上傳／衝突
  - 登出、重新連接
  - 匯入本機備份到房間（可選，僅 owner/首次）
- `sw.js`：
  - 保持不 cache API；若 API 在另一 origin（api.example.com）本身不會被 intercept。
  - 每次前端部署把 `CACHE_NAME` +1（目前 v14 → v15…）。
  - 不要把 OTP/session/API response 放入 cache。

### 8.3 離線同步流程
1. 用戶操作 → `model.js` 產生新 state → 立即寫 local cache（optimistic UI）。
2. 包成 operation `{opId, type, questId, payload, baseRevision, createdAt}` 放入 IndexedDB queue。
3. 上線時依序送出；成功後移除 queue 並更新 local cache/server revision。
4. 收到 409 conflict → 用 server 版本覆蓋 local 該項；若係自己先建立，保留 server 結果。
5. 每 10–15 秒或 focus / online event 做 `changes?since=`；並在每次 mutation 後立即更新。
6. 顯示「未同步」時，不要讓用戶以為已同步到另一部手機。

---

## 9. VPS 部署細節

### 9.1 VPS 規格
- 地區：香港／新加坡／東京（二人主要在香港／澳門；避免歐美）
- 規格：2 vCPU / 4GB RAM / 40GB SSD 起（PocketBase 可更小；Node+PG 建議 4GB）
- OS：Ubuntu LTS（支援年期內）
- 供應商：Hetzner（新加坡）、DigitalOcean（新加坡）、Vultr、或本地香港供應商；實際價格看官網

### 9.2 初始設定
```bash
# 只用 SSH key；停用密碼登入
sudo apt update && sudo apt upgrade -y
sudo ufw allow 22/tcp
sudo ufw allow 80,443/tcp
sudo ufw enable
# 安裝 Docker Engine + compose plugin（依官方文件）
```
- SSH 只允許 key；可限制 22 來源 IP（Cloudflare 或屋企 IP）。
- 啟用 unattended-upgrades。
- Docker log rotation：`json-file` max-size 10m max-file 3。

### 9.3 專案目錄（建議 monorepo）
```text
app/
  index.html / css / js / vendor / icons / ...   ← 現有 PWA
  server/
    src/ (Fastify app)
    drizzle/ (migrations)
    test/
    package.json
    tsconfig.json
    Dockerfile
  docker-compose.yml
  Caddyfile
  .env.example
  .github/workflows/ci.yml
```

### 9.4 Docker Compose（概念）
```yaml
services:
  db:
    image: postgres:19-alpine   # 以官方 available tag 為準；18 亦可
    restart: unless-stopped
    environment:
      POSTGRES_DB: huntdate
      POSTGRES_USER: huntdate
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U huntdate -d huntdate']
      interval: 10s
      timeout: 5s
      retries: 5
    # 不 publish port
  api:
    build: ./server
    restart: unless-stopped
    env_file: .env
    depends_on:
      db:
        condition: service_healthy
    healthcheck:
      test: ['CMD', 'wget', '-qO-', 'http://localhost:3000/healthz']
      interval: 15s
    # 不 publish port；由 Caddy 走內網
  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports: ['80:80', '443:443']
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on:
      - api
volumes:
  pgdata:
  caddy_data:
  caddy_config:
```

### 9.5 Caddyfile（概念）
```caddyfile
api.example.com {
  encode zstd gzip
  reverse_proxy api:3000
}
```
- Caddy 自動申請 Let's Encrypt 證書。
- 如開 Cloudflare proxy：SSL/TLS mode 用 Full (strict)；Caddy 可保留 HTTP-01 或改用 Cloudflare Origin Certificate。

### 9.6 環境變數（`.env`，不入 git）
```dotenv
NODE_ENV=production
PORT=3000
DATABASE_URL=postgres://huntdate:${POSTGRES_PASSWORD}@db:5432/huntdate
BETTER_AUTH_SECRET=<32+ bytes random>
BETTER_AUTH_URL=https://api.example.com
APP_ORIGIN=https://app.example.com
RESEND_API_KEY=...
EMAIL_FROM=獵約 <no-reply@example.com>
```

### 9.7 Cloudflare Pages（前端）
- Connect GitHub repo；Build command 留空；Output directory `/`。
- 設定環境變數 `API_BASE_URL=https://api.example.com`（依實際寫法）。
- 自訂網域 `app.example.com`；HTTPS 自動。
- 前端只放公開資料；不要把 DB 密碼、SMTP key、Better Auth secret 放入前端。

---

## 10. 備份、監控、CI/CD

### 備份
- 每日：`docker compose exec -T db pg_dump -U huntdate -Fc huntdate` → gzip → 加密／上傳 Cloudflare R2 或 S3。
- 保存：7 份 daily + 4 份 weekly；至少每月做一次還原測試。
- 備份範圍：PostgreSQL（必要）；`.env`／Caddy 設定可另行加密保存；不需要備份 Docker image。
- 不要在 VPS 同一磁碟只留一份備份。

### 監控 / Logging
- Uptime Kuma：監控 `https://api.example.com/healthz` 及前端網址。
- Sentry（可選）：前端和後端 error tracking；注意不要送 PII。
- Docker logs 有 rotation。

### CI/CD
- GitHub Actions：
  - existing app: `npm test`（model 測試）
  - server: `npm run typecheck`, `npm run lint`, `npm test`
  - 可選：build Docker image / push GHCR
- 第一版部署：SSH 入 VPS，`git pull` + `docker compose up -d --build`。
- 第二版：GitHub Actions 建 image → GHCR → VPS `docker compose pull && up -d`。
- 資料庫 migration 用 drizzle-kit，先 backup 再 migrate；migration 要版本化。

---

## 11. 里程碑（建議次序）

| 階段 | 內容 | 完成標準 | 約需時間 |
|---|---|---|---|
| M0 | 決定網域、VPS、Email provider、repo；安裝 Docker/Caddy 骨架 | VPS 可 SSH；DNS 設定好 | 0.5 日 |
| M1 | Fastify + TypeScript + healthcheck + Docker Compose + Postgres + Caddy | `https://api.example.com/healthz` 回 200 | 1 日 |
| M2 | Drizzle schema + migration + seed | migration 可由空 DB 重跑 | 0.5–1 日 |
| M3 | Better Auth Email OTP/session + rate limit | 可用 Gmail 收 OTP、登入/登出 | 1–1.5 日 |
| M4 | 建立房間／join／rotate invite／profiles + 權限 | 兩個帳戶可入同一房；第三人被拒 | 1 日 |
| M5 | Quests CRUD／status／tombstone／revision／changes API | API 測試全過；cross-room 存取被拒 | 1–2 日 |
| M6 | 前端 RemoteRepository + async app.js + 登入/房間 UI | 兩個 browser context 看到同一房間 | 1–2 日 |
| M7 | IndexedDB 離線 queue + 衝突／同步狀態 | 離線新增、重連自動同步；409 有提示 | 1–2 日 |
| M8 | 備份、還原測試、監控、CI、安全檢查 | 成功由備份還原；Uptime 監控正常 | 0.5–1 日 |
| M9 | Android/iPhone/華為 PWA 實測；更新 README/CV | 兩部真機可跨機同步 | 0.5 日 |

總計：約 **7–10 個專注工作日**（視熟練度、Better Auth 整合和 offline queue 複雜度）。

---

## 12. 測試清單

- 現有 `npm test` 25 個 model tests 必須保持全綠。
- Server unit/integration：
  - email OTP：錯碼、過期、重送限制、成功登入
  - unauth 回 401；非房間成員回 403/404；第三人不能加入
  - invite code 過期／rotate；join rate limit
  - quest 建立／更新／完成／取消完成／軟刪除；revision conflict 回 409
  - tombstone 不會在 snapshot 消失；重送 idempotent
  - CORS 只接受 APP_ORIGIN
- E2E（Playwright 兩個 context）：
  - A 建房間 → B 用邀請碼加入
  - A 新增任務 → B 看到（poll 之後）；B 完成 → A 看到
  - A 離線新增 → 重連後 B 看到；無重複
  - A 刪除 → B 見到消失；另一邊改任務 → 409 提示
- PWA 實機：Android Chrome、iPhone Safari、華為瀏覽器加入主畫面、定位權限、地圖載入。
- 備份還原演練：由 pg_dump 還原到新 DB，API 可讀回房間資料。

---

## 13. 主要風險與對策

| 風險 | 對策 |
|---|---|
| Offline 同步衝突複雜 | 第一版只做 LWW + revision 409；先確保不重複、可重試；複雜 CRDT 不做 |
| Email OTP 送不到 | Resend/Postmark + SPF/DKIM/DMARC；加 resend 冷卻與 log；必要時 fallback Magic Link |
| Better Auth API 變動 | 固定版本；先做小型 spike；若不穩定改自寫 OTP + session |
| Postgres 遺失 | 每日 offsite backup + 每月還原測試 |
| VPS 被攻擊 | SSH key only、UFW、fail2ban、DB 不公開、rate limit、定期更新 |
| VPS 單點故障 | 二人 App 可接受；文件記錄還原步驟；日後可換托管 |
| 地圖 OSM 使用政策 | 二人使用；日後公開多人要轉商用圖磚或自架 |
| PWA 舊 cache | 每次 deploy bump `CACHE_NAME`；API 不快取 |
| 時間／時區 | DB 用 timestamptz；API 回 ISO UTC；前端本地格式化 |

---

## 14. CV 寫法（完成及上線後才加入）

### 專案名稱
**獵約 — 雙人任務欄 PWA（個人專案）**

### 建議 CV bullets（完成後才用）
- 設計及實作 Node.js 26 LTS（TypeScript、Fastify）後端，以 PostgreSQL 19 + Drizzle ORM 管理資料模型與 migration；以 Docker Compose 部署於 VPS，Caddy 提供自動 HTTPS。
- 以 Better Auth + Email OTP 實作免 Google 依賴的登入，設計二人私人房間、邀請碼、角色權限及 rate limiting，確保房間資料隔離。
- 實作離線優先同步：IndexedDB 操作佇列、client-generated UUID、soft-delete tombstone、revision 衝突處理及定期 polling，支援 iPhone／Android／華為 PWA。
- 建立 CI 測試（Vitest／Playwright 雙 browser context）、每日 pg_dump → Cloudflare R2 備份、Uptime Kuma 監控及還原演練。
- 前端以 Cloudflare Pages 部署，保留 Leaflet 地圖及 Service Worker 離線 App 外殼；透過環境變數隔離 API base URL。

### 按職位調整
- **售前／技術支援／客戶經理**：先講問題、方案、限制和交付（例如「華為不能用 Google 登入 → 改用 Email OTP」「離線使用者 → queue + tombstone」），技術細節放後。
- **後端／技術工程職**：可展開 API 合約、schema、RLS/permission、revision conflict、Docker Compose、Caddy、backup、測試。

### 不要寫
- 唔好寫「production-scale」「microservices」「Kubernetes」「多租戶」──實際上只係兩個用戶。
- 未完成／未實測前不要放入 CV；完成後才用真實結果更新。
- 唔好把 PocketBase 和 Node 兩個方案都寫成已建；只寫真正 implement 的版本。

---

## 15. 開新會話時要做的第一件事
1. 讀 `HANDOFF.md`、`docs/FUTURE.md`、本文件。
2. 確認以下決策：
   - 網域（例：`example.com`）及子網域 `app.` / `api.`
   - VPS 供應商、地區、規格
   - Email provider（Resend／Postmark）
   - Better Auth vs 自寫 Email OTP（預設 Better Auth，失敗才 fallback）
   - 是否保留「未登入的本機模式」
   - 是否允許把現有本機備份匯入房間（由 owner 操作）
3. 從 M0 / M1 開始，先別改 UI；先把 server 骨架和 `/healthz` 上到 VPS。
4. 每完成一個 milestone 更新 `HANDOFF.md` 和 README，並 bump `sw.js` `CACHE_NAME`（如有前端改動）。

---

## 16. 待你決定（開工前）
- [ ] 網域名稱／子網域
- [ ] VPS 地區／供應商
- [ ] Email OTP 發送服務
- [ ] 使用 Better Auth 還是自寫 OTP
- [ ] 保留本機離線模式（建議保留）
- [ ] 是否需要把舊 localStorage 資料匯入雲端房間（建議提供）
