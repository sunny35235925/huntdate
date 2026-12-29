// Birthday/zodiac helpers and the pluggable fortune provider.
// The default provider is local and deterministic (no network, no API key).
// To connect a real horoscope API, set "provider": "http" (or "deckaura") in
// fortune-api.json; failed remote calls automatically fall back to local.

import { normalizeBirthday } from './model.js';
import { getDailyFortune, getDayKey } from './daily.js';

const ZODIAC_STARTS = Object.freeze([
  Object.freeze({ month: 1, day: 20, key: 'aquarius', name: '水瓶座', element: '風象' }),
  Object.freeze({ month: 2, day: 19, key: 'pisces', name: '雙魚座', element: '水象' }),
  Object.freeze({ month: 3, day: 21, key: 'aries', name: '白羊座', element: '火象' }),
  Object.freeze({ month: 4, day: 20, key: 'taurus', name: '金牛座', element: '土象' }),
  Object.freeze({ month: 5, day: 21, key: 'gemini', name: '雙子座', element: '風象' }),
  Object.freeze({ month: 6, day: 21, key: 'cancer', name: '巨蟹座', element: '水象' }),
  Object.freeze({ month: 7, day: 23, key: 'leo', name: '獅子座', element: '火象' }),
  Object.freeze({ month: 8, day: 23, key: 'virgo', name: '處女座', element: '土象' }),
  Object.freeze({ month: 9, day: 23, key: 'libra', name: '天秤座', element: '風象' }),
  Object.freeze({ month: 10, day: 23, key: 'scorpio', name: '天蠍座', element: '水象' }),
  Object.freeze({ month: 11, day: 22, key: 'sagittarius', name: '射手座', element: '火象' }),
  Object.freeze({ month: 12, day: 22, key: 'capricorn', name: '摩羯座', element: '土象' })
]);

const CAPRICORN = Object.freeze({ key: 'capricorn', name: '摩羯座', element: '土象' });
const FORTUNE_API_DEFAULT_TIMEOUT_MS = 8000;

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function validDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (value === null || value === undefined || value === '') return new Date();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

export function getZodiacSign(birthday) {
  const normalized = normalizeBirthday(birthday);
  if (!normalized) return null;
  const [, month, day] = normalized.split('-').map(Number);
  let matched = CAPRICORN;
  for (const sign of ZODIAC_STARTS) {
    if (month > sign.month || (month === sign.month && day >= sign.day)) {
      matched = sign;
    } else {
      break;
    }
  }
  return { key: matched.key, name: matched.name, element: matched.element };
}

export function formatBirthday(birthday) {
  const normalized = normalizeBirthday(birthday);
  if (!normalized) return '';
  const [, month, day] = normalized.split('-').map(Number);
  return `${month}月${day}日`;
}

/** Local, deterministic "fun" fortune including the active hunter's sign. */
export function getLocalFortune(context = {}) {
  const now = validDate(context.now);
  const profile = context.profile && typeof context.profile === 'object' ? context.profile : {};
  const sign = getZodiacSign(profile.birthday);
  const base = getDailyFortune(now, profile.id || 'hunter-a', normalizeBirthday(profile.birthday));
  return {
    ...base,
    signKey: sign ? sign.key : '',
    signName: sign ? sign.name : '',
    signElement: sign ? sign.element : '',
    source: 'local',
    provider: 'local'
  };
}

export const localFortuneProvider = Object.freeze({
  id: 'local',
  label: '本地趣味運勢',
  async fetchDaily(context = {}) {
    return getLocalFortune(context);
  }
});

/**
 * Normalise an external response into the same shape as the local fortune.
 * Contract for "standard": { level, line, good, bad, color, direction,
 * luckyNumber? }. Deckaura (overview/lucky_number/lucky_color/rating) is also
 * adapted so the free public API can be tried without a wrapper server.
 */
export function normalizeRemoteFortune(payload, context = {}, format = 'standard') {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('FORTUNE_INVALID_PAYLOAD');
  }
  const local = getLocalFortune(context);
  const useDeckaura =
    format === 'deckaura' || (cleanText(payload.overview) && payload.line === undefined);
  let mapped;
  if (useDeckaura) {
    const rating = Number(payload.rating);
    const level =
      Number.isFinite(rating) && rating >= 5
        ? '大吉'
        : Number.isFinite(rating) && rating >= 4
          ? '中吉'
          : Number.isFinite(rating) && rating >= 3
            ? '吉'
            : local.level;
    const luckyNumber = Number(payload.lucky_number);
    mapped = {
      level,
      line: payload.overview,
      good: local.good,
      bad: local.bad,
      color: payload.lucky_color || local.color,
      direction: local.direction,
      luckyNumber: Number.isFinite(luckyNumber) ? luckyNumber : null
    };
  } else {
    const luckyNumber = Number(payload.luckyNumber !== undefined ? payload.luckyNumber : payload.lucky_number);
    mapped = {
      level: payload.level,
      line: payload.line !== undefined ? payload.line : payload.overview,
      good: payload.good,
      bad: payload.bad,
      color: payload.color !== undefined ? payload.color : payload.luckyColor !== undefined ? payload.luckyColor : payload.lucky_color,
      direction: payload.direction,
      luckyNumber: Number.isFinite(luckyNumber) ? luckyNumber : null
    };
  }
  const lucky = Number(mapped.luckyNumber);
  return {
    ...local,
    level: cleanText(mapped.level).slice(0, 12) || local.level,
    line: cleanText(mapped.line).slice(0, 200) || local.line,
    good: cleanText(mapped.good).slice(0, 24) || local.good,
    bad: cleanText(mapped.bad).slice(0, 24) || local.bad,
    color: cleanText(mapped.color).slice(0, 24) || local.color,
    direction: cleanText(mapped.direction).slice(0, 24) || local.direction,
    luckyNumber: Number.isFinite(lucky) ? Math.round(lucky) : null,
    source: 'remote',
    provider: useDeckaura ? 'deckaura' : 'http'
  };
}

export function buildFortuneUrl(endpoint, context = {}) {
  const template = cleanText(endpoint);
  if (!template) throw new Error('FORTUNE_ENDPOINT_REQUIRED');
  const now = validDate(context.now);
  const profile = context.profile && typeof context.profile === 'object' ? context.profile : {};
  const sign = getZodiacSign(profile.birthday);
  const replacements = {
    '{sign}': sign ? sign.key : '',
    '{date}': getDayKey(now),
    '{profile}': profile.id || '',
    '{birthday}': normalizeBirthday(profile.birthday)
  };
  let url = template;
  let replaced = false;
  for (const [token, value] of Object.entries(replacements)) {
    if (url.includes(token)) {
      replaced = true;
      url = url.split(token).join(encodeURIComponent(value));
    }
  }
  if (replaced) return url;
  const params = new URLSearchParams({
    sign: sign ? sign.key : '',
    date: getDayKey(now),
    profile: profile.id || '',
    birthday: normalizeBirthday(profile.birthday)
  });
  return `${url}${url.includes('?') ? '&' : '?'}${params.toString()}`;
}

export function createFortuneHttpProvider(config = {}) {
  const endpoint = cleanText(config.endpoint);
  if (!endpoint) throw new Error('FORTUNE_ENDPOINT_REQUIRED');
  const format = cleanText(config.format) || 'standard';
  const headers = config.headers && typeof config.headers === 'object' ? { ...config.headers } : {};
  const timeoutMs = Number.isFinite(Number(config.timeoutMs))
    ? Math.max(1000, Number(config.timeoutMs))
    : FORTUNE_API_DEFAULT_TIMEOUT_MS;
  const customFetch = typeof config.fetch === 'function' ? config.fetch : null;
  return {
    id: 'http',
    label: 'HTTP 運勢 API',
    format,
    endpoint,
    async fetchDaily(context = {}) {
      const fetchImpl = customFetch || (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
      if (!fetchImpl) throw new Error('FORTUNE_FETCH_UNAVAILABLE');
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      try {
        const response = await fetchImpl(buildFortuneUrl(endpoint, context), {
          method: 'GET',
          headers,
          cache: 'no-store',
          signal: controller ? controller.signal : undefined
        });
        if (!response || !response.ok) throw new Error(`FORTUNE_HTTP_${response ? response.status : 'ERROR'}`);
        return normalizeRemoteFortune(await response.json(), context, format);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  };
}

/** Build a provider from fortune-api.json; falls back to local by default. */
export function providerFromConfig(config = {}, options = {}) {
  if (!config || typeof config !== 'object') return localFortuneProvider;
  const provider = cleanText(config.provider).toLowerCase();
  if ((provider === 'http' || provider === 'deckaura') && cleanText(config.endpoint)) {
    return createFortuneHttpProvider({
      endpoint: config.endpoint,
      headers: config.headers,
      format: provider === 'deckaura' ? 'deckaura' : cleanText(config.format) || 'standard',
      timeoutMs: config.timeoutMs,
      fetch: options.fetch
    });
  }
  return localFortuneProvider;
}

/** Resolve a fortune with a guaranteed local fallback. */
export async function resolveDailyFortune(context = {}, provider = localFortuneProvider) {
  const local = getLocalFortune(context);
  if (!provider || provider.id === 'local' || typeof provider.fetchDaily !== 'function') return local;
  try {
    const remote = await provider.fetchDaily(context);
    if (!remote || typeof remote !== 'object') throw new Error('FORTUNE_INVALID_PAYLOAD');
    const lucky = Number(remote.luckyNumber);
    return {
      ...local,
      ...remote,
      level: cleanText(remote.level) || local.level,
      line: cleanText(remote.line) || local.line,
      good: cleanText(remote.good) || local.good,
      bad: cleanText(remote.bad) || local.bad,
      color: cleanText(remote.color) || local.color,
      direction: cleanText(remote.direction) || local.direction,
      luckyNumber: Number.isFinite(lucky) ? Math.round(lucky) : null,
      signKey: local.signKey,
      signName: local.signName,
      signElement: local.signElement,
      dateKey: local.dateKey,
      source: 'remote',
      provider: remote.provider || provider.id
    };
  } catch (error) {
    return { ...local, fallback: true, error: error && error.message ? error.message : 'FORTUNE_API_FAILED' };
  }
}
