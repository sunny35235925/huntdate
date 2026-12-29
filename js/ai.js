// DeepSeek-powered quest continuation. The browser asks the local Node server
// (/api/ai/continue) first so the key can come from DEEPSEEK_API_KEY and CORS is
// never an issue; when deployed as a pure static site it falls back to calling
// DeepSeek directly with the key stored in this browser.

import { CATEGORIES, CATEGORY_KEYS } from './model.js';

export const AI_STORAGE_KEY = 'huntdate:ai:v1';
export const DEFAULT_AI_MODEL = 'deepseek-flash';
export const DEFAULT_AI_ENDPOINT = 'https://api.deepseek.com/chat/completions';
const AI_REQUEST_TIMEOUT_MS = 30000;

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function getStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch (error) {
    return null;
  }
}

function normalizeKey(value) {
  return cleanText(value).replace(/^Bearer\s+/i, '');
}

export function getAiSettings() {
  const fallback = { apiKey: '', model: DEFAULT_AI_MODEL };
  const storage = getStorage();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(AI_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      apiKey: normalizeKey(parsed.apiKey),
      model: cleanText(parsed.model) || DEFAULT_AI_MODEL
    };
  } catch (error) {
    return fallback;
  }
}

export function saveAiSettings(next = {}) {
  const current = getAiSettings();
  const saved = {
    apiKey: next.apiKey !== undefined ? normalizeKey(next.apiKey) : current.apiKey,
    model: cleanText(next.model) || current.model || DEFAULT_AI_MODEL
  };
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(AI_STORAGE_KEY, JSON.stringify(saved));
    } catch (error) {
      // Private mode / full storage: keep the key only in memory via the return.
    }
  }
  return saved;
}

export function clearAiSettings() {
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(AI_STORAGE_KEY);
    } catch (error) {
      // Nothing to clear.
    }
  }
  return { apiKey: '', model: DEFAULT_AI_MODEL };
}

export function hasLocalAiKey() {
  return Boolean(getAiSettings().apiKey);
}

export function aiError(code, message, status = 0) {
  const error = new Error(message || code);
  error.code = code;
  error.status = status;
  return error;
}

export function describeAiError(error) {
  const code = error && error.code ? error.code : '';
  switch (code) {
    case 'AI_EMPTY_INPUT':
      return '先寫幾個字，例如：買菜';
    case 'NO_API_KEY':
      return '未設定 DeepSeek API Key：請到「公會設定 → AI 續寫」填入，或用環境變數 DEEPSEEK_API_KEY 啟動 npm start。';
    case 'AI_UNAUTHORIZED':
      return 'DeepSeek API Key 無效或沒有權限，請到「公會設定 → AI 續寫」檢查。';
    case 'AI_INSUFFICIENT_BALANCE':
      return 'DeepSeek 帳戶餘額不足，請先到 DeepSeek 平台充值。';
    case 'AI_RATE_LIMITED':
      return '請求太頻繁，等幾秒再試一次。';
    case 'AI_TIMEOUT':
      return 'AI 回應超時，請再試一次。';
    case 'AI_NETWORK':
      return '連不到 DeepSeek 或本機伺服器，請檢查網絡後再試。';
    case 'AI_BAD_JSON':
    case 'AI_INVALID_RESULT':
      return 'AI 回覆格式未如預期，請再試一次。';
    case 'AI_EMPTY_RESPONSE':
      return 'AI 沒有回應內容，請再試一次。';
    case 'AI_SERVER':
      return 'DeepSeek 暫時未能回應，請稍後再試。';
    case 'AI_BAD_REQUEST':
      return (error && error.message) || 'AI 請求格式有誤，請再試一次。';
    default:
      return (error && error.message) || 'AI 續寫暫時未能完成，請再試一次。';
  }
}

const CATEGORY_HINTS = Object.freeze({
  food: /食|飯|餐|街市|買菜|買餸|餸|飲茶|茶餐廳|甜品|糖水|咖啡|蛋糕|火鍋|燒肉|麵|粥|煮|煲|糧|食材|超市/,
  stroll: /散步|行街|海旁|公園|漫步|日落|街拍|市集|河邊|海濱|逛街|櫥窗/,
  play: /玩|睇戲|電影|遊戲|打機|唱|卡拉|展覽|博物館|樂園|演唱會|攝影|影相|打卡|桌遊|燈會/,
  adventure: /行山|山|遠足|露營|獨木舟|攀|越野|旅程|旅行|遊|探險|遠征|離島|船|纜車|郊遊/,
  daily: /日常|買|整理|清潔|還書|繳費|處理|預約|剪髮|睇牙|辦事/
});

function inferCategory(text) {
  const source = cleanText(text);
  if (!source) return 'daily';
  for (const key of ['food', 'adventure', 'play', 'stroll', 'daily']) {
    if (CATEGORY_HINTS[key].test(source)) return key;
  }
  return 'daily';
}

function stripGuildPrefix(title) {
  return cleanText(title).replace(
    /^【(?:物資補給|巡遊委託|遊興委託|緊急委託|日常委託)】\s*(?:調達|巡遊|行樂|討伐|處理)[：:]\s*/u,
    ''
  );
}

export function normalizeAiQuest(raw, fallback = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw aiError('AI_INVALID_RESULT', 'AI 回覆不是有效的委託 JSON');
  }
  let title = stripGuildPrefix(cleanText(raw.title || raw.name));
  if (!title) throw aiError('AI_INVALID_RESULT', 'AI 沒有給出委託名稱');
  const rawNotes = cleanText(raw.notes || raw.note || raw.description || '');
  const categoryInput = cleanText(raw.category).toLowerCase();
  const category = CATEGORY_KEYS.includes(categoryInput)
    ? categoryInput
    : inferCategory(`${title} ${rawNotes}`);
  const fallbackDifficulty = Number(fallback.difficulty);
  const rawDifficulty = Number(raw.difficulty);
  const difficultySource = Number.isFinite(rawDifficulty)
    ? rawDifficulty
    : Number.isFinite(fallbackDifficulty)
      ? fallbackDifficulty
      : 2;
  const difficulty = Math.min(5, Math.max(1, Math.round(difficultySource)));
  let notes = rawNotes.replace(/\s+/g, ' ').trim();
  if (!notes) {
    notes = `照住「${title}」的念頭出發；出發前記得確認時間、地點與同行者。`;
  }
  if (title.length > 40) title = title.slice(0, 40).trim();
  if (notes.length > 200) notes = notes.slice(0, 200).trim();
  return { title, category, difficulty, notes };
}

export function buildQuestMessages(input = {}) {
  const original = cleanText(input.title || input.text);
  if (!original) throw aiError('AI_EMPTY_INPUT', '先寫幾個字，例如：買菜');
  const requestedCategory = CATEGORY_KEYS.includes(input.category) ? input.category : '';
  const requestedCategoryLabel = requestedCategory ? `${CATEGORIES[requestedCategory].label}（${requestedCategory}）` : '未指定';
  const requestedDifficulty = Number(input.difficulty);
  const difficultyHint = Number.isInteger(requestedDifficulty) && requestedDifficulty >= 1 && requestedDifficulty <= 5
    ? `${requestedDifficulty} 星`
    : '未指定';
  const existingNotes = cleanText(input.notes);

  const system = [
    '你是「任務清單」公會的公會文書，負責把使用者隨手寫的念頭，續寫成一張完整、可執行的委託。',
    '請用香港繁體中文，語氣自然、帶一點冒險公會的幽默感，但不要浮誇，也不要堆砌遊戲術語。',
    '你必須只輸出一個合法的 json 物件，不要 markdown、不要註解、不要其他文字。格式如下：',
    '{"title":"委託名稱","category":"food|stroll|play|adventure|daily","difficulty":2,"notes":"委託備註"}',
    '規則：',
    '- title：8 至 30 個中文字，具體而有趣，保留使用者原意；不要自行加【】前綴或「討伐：」等動詞，系統會自動加。',
    '- category：必須是 food、stroll、play、adventure、daily 其中一個。',
    '- difficulty：1 至 5 的整數，按準備工夫與體力消耗判斷。',
    '- notes：40 至 140 個中文字，寫成出發前給同行者的簡短提醒，包含一兩個實用細節；不要虛構具體地址、電話或營業時間。',
    '- 使用者已選的類別或難度可以參考，但以內容合理為先。不要輸出其他欄位。'
  ].join('\n');

  const userLines = [
    `使用者寫下的委託念頭：${original}`,
    `目前已選類別：${requestedCategoryLabel}`,
    `目前已選難度：${difficultyHint}`
  ];
  if (existingNotes) userLines.push(`目前已填備註（可整合或改寫）：${existingNotes}`);
  userLines.push('請續寫成完整的委託 json。');
  return [
    { role: 'system', content: system },
    { role: 'user', content: userLines.join('\n') }
  ];
}

export function parseQuestCompletion(content) {
  const text = typeof content === 'string' ? content.trim() : '';
  if (!text) throw aiError('AI_EMPTY_RESPONSE', 'AI 沒有回應內容，請再試一次。');
  let cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  let raw;
  try {
    raw = JSON.parse(cleaned);
  } catch (error) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start === -1 || end <= start) {
      throw aiError('AI_BAD_JSON', 'AI 回覆不是有效的 JSON');
    }
    try {
      raw = JSON.parse(cleaned.slice(start, end + 1));
    } catch (innerError) {
      throw aiError('AI_BAD_JSON', 'AI 回覆不是有效的 JSON');
    }
  }
  return normalizeAiQuest(raw);
}

function mapHttpError(status, data) {
  const apiError = data && typeof data === 'object' && data.error && typeof data.error === 'object' ? data.error : {};
  const apiCode = cleanText(apiError.code);
  const apiMessage = cleanText(apiError.message);
  if (apiCode === 'NO_API_KEY') {
    return aiError('NO_API_KEY', apiMessage || '尚未設定 DeepSeek API Key', status);
  }
  if (['AI_TIMEOUT', 'AI_NETWORK', 'AI_SERVER', 'AI_RATE_LIMITED', 'AI_UNAUTHORIZED'].includes(apiCode)) {
    return aiError(apiCode, apiMessage || apiCode, status);
  }
  if (status === 401 || status === 403) return aiError('AI_UNAUTHORIZED', apiMessage, status);
  if (status === 402) return aiError('AI_INSUFFICIENT_BALANCE', apiMessage, status);
  if (status === 429) return aiError('AI_RATE_LIMITED', apiMessage, status);
  if (status >= 500) return aiError('AI_SERVER', apiMessage, status);
  if (status === 400 || status === 422) return aiError('AI_BAD_REQUEST', apiMessage || 'AI 請求格式有誤', status);
  return aiError('AI_SERVER', apiMessage || `AI 請求失敗（${status}）`, status);
}

function extractAiQuest(data) {
  const content =
    data && Array.isArray(data.choices) && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content
      : '';
  if (typeof content !== 'string' || !content.trim()) {
    throw aiError('AI_EMPTY_RESPONSE', 'AI 沒有回應內容，請再試一次。');
  }
  return parseQuestCompletion(content);
}

async function postJson(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || AI_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, { ...options, signal: controller.signal });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (error) {
      data = null;
    }
    return { response, data };
  } catch (error) {
    if (error && error.name === 'AbortError') {
      throw aiError('AI_TIMEOUT', 'AI 回應超時');
    }
    throw aiError('AI_NETWORK', '連不到 AI 服務');
  } finally {
    clearTimeout(timer);
  }
}

export async function requestQuestContinuation(input, options = {}) {
  const messages = buildQuestMessages(input);
  const settings = getAiSettings();
  const apiKey = normalizeKey(options.apiKey !== undefined ? options.apiKey : settings.apiKey);
  const model = cleanText(options.model) || settings.model || DEFAULT_AI_MODEL;
  const fetchImpl =
    typeof options.fetch === 'function'
      ? options.fetch
      : typeof globalThis.fetch === 'function'
        ? globalThis.fetch.bind(globalThis)
        : null;
  if (!fetchImpl) throw aiError('AI_NETWORK', '這個環境不支援網絡請求');

  const useDirect = Boolean(options.direct);
  const proxyUrl = options.proxyUrl !== undefined ? options.proxyUrl : './api/ai/continue';
  if (!useDirect && proxyUrl) {
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const { response, data } = await postJson(
      fetchImpl,
      proxyUrl,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ model, messages, temperature: 0.85, max_tokens: 600 })
      },
      options.timeoutMs
    );
    // A static host has no /api/ai/continue route; fall back to a direct call.
    if (![404, 405, 501].includes(response.status)) {
      if (!response.ok) throw mapHttpError(response.status, data);
      return extractAiQuest(data);
    }
  }

  if (!apiKey) throw aiError('NO_API_KEY', '尚未設定 DeepSeek API Key');
  const directUrl = cleanText(options.directUrl) || DEFAULT_AI_ENDPOINT;
  const payload = {
    model,
    messages,
    temperature: 0.85,
    max_tokens: 600,
    response_format: { type: 'json_object' },
    thinking: { type: 'disabled' },
    stream: false
  };
  const { response, data } = await postJson(
    fetchImpl,
    directUrl,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload)
    },
    options.timeoutMs
  );
  if (!response.ok) throw mapHttpError(response.status, data);
  return extractAiQuest(data);
}
