import assert from 'node:assert/strict';
import {
  DEFAULT_AI_ENDPOINT,
  buildQuestMessages,
  describeAiError,
  normalizeAiQuest,
  parseQuestCompletion,
  requestQuestContinuation
} from '../js/ai.js';
import {
  FORTUNES,
  NOTICES,
  buildWeatherUrl,
  describeWeather,
  getDailyFortune,
  getDailyNotice,
  getDayKey,
  getWeatherInfo
} from '../js/daily.js';
import {
  DEFAULT_GALLERY,
  normalizeGalleryInterval,
  prettyCaption,
  resolveGalleryItems
} from '../js/gallery.js';
import {
  DEFAULT_PROFILES,
  createEmptyState,
  createSeedState,
  normalizeBirthday,
  normalizeState,
  setProfileBirthdays
} from '../js/model.js';
import {
  buildFortuneUrl,
  createFortuneHttpProvider,
  formatBirthday,
  getLocalFortune,
  getZodiacSign,
  localFortuneProvider,
  normalizeRemoteFortune,
  providerFromConfig,
  resolveDailyFortune
} from '../js/fortune.js';

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL  ${name}`);
  }
}

const NOW = new Date(2026, 11, 30, 12, 0, 0, 0);

function jsonResponse(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload)
  };
}

await test('daily fortune and notice are deterministic per day', () => {
  const first = getDailyFortune(NOW, 'hunter-a');
  const second = getDailyFortune(NOW, 'hunter-a');
  assert.deepEqual(first, second);
  assert.ok(FORTUNES.some((fortune) => fortune.level === first.level && fortune.line === first.line));
  assert.equal(getDayKey(NOW), '2026-12-30');
  const notice = getDailyNotice(NOW);
  assert.ok(NOTICES.includes(notice));
  assert.equal(notice, getDailyNotice(NOW));
  assert.ok(FORTUNES.every((fortune) => fortune.good && fortune.bad && fortune.color && fortune.direction));
});

await test('weather helpers map WMO codes and describe Open-Meteo data', () => {
  assert.equal(getWeatherInfo(0, true).icon, 'sun');
  assert.equal(getWeatherInfo(0, false).icon, 'moon');
  assert.equal(getWeatherInfo(61).icon, 'rain');
  assert.equal(getWeatherInfo(95).icon, 'storm');
  assert.equal(getWeatherInfo(71).icon, 'snow');
  assert.match(getWeatherInfo(999).label, /多雲|天氣/);
  const url = buildWeatherUrl();
  assert.match(url, /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?/);
  assert.match(url, /latitude=22\.3193/);
  assert.match(url, /timezone=Asia%2FHong_Kong/);

  const described = describeWeather({
    current: { temperature_2m: 24.6, apparent_temperature: 27.2, weather_code: 2, is_day: 1 },
    daily: { temperature_2m_max: [28.2], temperature_2m_min: [22.1], precipitation_probability_max: [35] }
  });
  assert.equal(described.icon, 'cloud');
  assert.equal(described.main, '部分多雲 25°C（體感 27°C）');
  assert.equal(described.sub, '今日 22–28°C · 降雨機會 35%');
  assert.equal(describeWeather(null), null);
  assert.equal(describeWeather({ current: { weather_code: 0 } }), null);
});

await test('AI prompt includes the raw idea, category hint and JSON contract', () => {
  const messages = buildQuestMessages({ title: '買菜', category: 'food', difficulty: 2 });
  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'system');
  assert.match(messages[0].content, /json/i);
  assert.match(messages[0].content, /"title"/);
  assert.match(messages[0].content, /food\|stroll\|play\|adventure\|daily/);
  assert.match(messages[1].content, /買菜/);
  assert.match(messages[1].content, /美食/);
  assert.match(messages[1].content, /2 星/);
  assert.throws(() => buildQuestMessages({ title: '   ' }), (error) => error.code === 'AI_EMPTY_INPUT');
});

await test('AI result normalisation strips prefixes and clamps fields', () => {
  const quest = normalizeAiQuest({
    title: '【物資補給】調達：街市補給：兩餸一湯材料',
    category: 'not-a-category',
    difficulty: 9,
    notes: '  早啲去街市揀新鮮食材，記得帶環保袋。  '
  });
  assert.equal(quest.title, '街市補給：兩餸一湯材料');
  assert.equal(quest.category, 'food');
  assert.equal(quest.difficulty, 5);
  assert.equal(quest.notes, '早啲去街市揀新鮮食材，記得帶環保袋。');

  const long = normalizeAiQuest({ title: '長'.repeat(60), category: 'adventure', difficulty: '3', notes: '字'.repeat(260) });
  assert.equal(long.title.length, 40);
  assert.equal(long.notes.length, 200);
  assert.equal(long.category, 'adventure');
  assert.equal(long.difficulty, 3);
  assert.throws(() => normalizeAiQuest({ title: '' }), (error) => error.code === 'AI_INVALID_RESULT');
});

await test('AI completion parsing accepts fences and surrounding prose', () => {
  const content = '```json\n{"title":"行山睇日落小遠征","category":"adventure","difficulty":4,"notes":"帶水、外套同電筒，預早少少出發，山頂風大要小心。"}\n```';
  const quest = parseQuestCompletion(content);
  assert.equal(quest.category, 'adventure');
  assert.equal(quest.difficulty, 4);
  assert.match(quest.title, /行山/);

  const withProse = '這是結果：{"title":"去海旁散步","category":"stroll","difficulty":1,"notes":"由星光大道慢慢行到鐘樓，黃昏時分記得影相。"} 完';
  assert.equal(parseQuestCompletion(withProse).category, 'stroll');
  assert.throws(() => parseQuestCompletion('  '), (error) => error.code === 'AI_EMPTY_RESPONSE');
  assert.throws(() => parseQuestCompletion('not json'), (error) => error.code === 'AI_BAD_JSON');
});

await test('AI errors have friendly Chinese messages', () => {
  assert.match(describeAiError({ code: 'NO_API_KEY' }), /API Key/);
  assert.match(describeAiError({ code: 'AI_UNAUTHORIZED' }), /無效/);
  assert.match(describeAiError({ code: 'AI_INSUFFICIENT_BALANCE' }), /餘額/);
  assert.match(describeAiError({ code: 'AI_TIMEOUT' }), /超時/);
  assert.equal(describeAiError(new Error('自訂錯誤')), '自訂錯誤');
});

await test('AI request uses the local proxy with the provided key', async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    return jsonResponse(200, {
      choices: [
        {
          message: {
            content: '{"title":"街市補給：兩餸一湯","category":"food","difficulty":2,"notes":"早啲去街市揀新鮮食材，記得帶環保袋同預留時間。"}'
          }
        }
      ]
    });
  };
  const result = await requestQuestContinuation(
    { title: '買菜', category: 'food', difficulty: 2 },
    { apiKey: 'sk-test-123', fetch: fakeFetch }
  );
  assert.equal(result.category, 'food');
  assert.equal(result.difficulty, 2);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, './api/ai/continue');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer sk-test-123');
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.model, 'deepseek-flash');
  assert.equal(body.messages.length, 2);
  assert.ok(body.max_tokens > 0);
});

await test('AI request falls back to DeepSeek directly when the proxy is absent', async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    if (url === './api/ai/continue') return jsonResponse(404, { error: 'not found' });
    return jsonResponse(200, {
      choices: [
        {
          message: {
            content: '{"title":"海旁黃昏散步","category":"stroll","difficulty":1,"notes":"由星光大道慢慢行到鐘樓，睇完日落再決定食乜，記得帶外套。"}'
          }
        }
      ]
    });
  };
  const result = await requestQuestContinuation({ title: '散步' }, { apiKey: 'sk-direct', fetch: fakeFetch });
  assert.equal(result.category, 'stroll');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, DEFAULT_AI_ENDPOINT);
  assert.equal(calls[1].options.headers.Authorization, 'Bearer sk-direct');
  const directBody = JSON.parse(calls[1].options.body);
  assert.deepEqual(directBody.response_format, { type: 'json_object' });
  assert.deepEqual(directBody.thinking, { type: 'disabled' });
});

await test('AI request surfaces a missing key without calling DeepSeek', async () => {
  let called = 0;
  const fakeFetch = async () => {
    called += 1;
    return jsonResponse(503, { error: { code: 'NO_API_KEY', message: 'missing' } });
  };
  await assert.rejects(
    () => requestQuestContinuation({ title: '買菜' }, { apiKey: '', fetch: fakeFetch }),
    (error) => error.code === 'NO_API_KEY'
  );
  assert.equal(called, 1);
});

await test('gallery merges dev listing with manifest captions', () => {
  const items = resolveGalleryItems(['rabbit.svg', 'cat.jpg'], {
    images: [{ file: 'rabbit.svg', caption: '月下祈願 · 兔子', alt: '月下兔子' }]
  });
  assert.equal(items.length, 2);
  assert.equal(items[0].caption, '月下祈願 · 兔子');
  assert.equal(items[0].src, './images/gallery/rabbit.svg');
  assert.equal(items[1].caption, 'cat');
  assert.equal(items[1].src, './images/gallery/cat.jpg');

  const staticItems = resolveGalleryItems(null, {
    images: [{ file: '到海邊走走.jpg', caption: '海邊', alt: '海邊相片' }]
  });
  assert.equal(staticItems[0].src, `./images/gallery/${encodeURIComponent('到海邊走走.jpg')}`);
  assert.equal(resolveGalleryItems([], null)[0].src, DEFAULT_GALLERY[0].src);
  assert.equal(prettyCaption('01-sunset_beach.JPG'), 'sunset · beach');
  assert.equal(normalizeGalleryInterval(50), 3000);
  assert.equal(normalizeGalleryInterval(999999), 60000);
  assert.equal(normalizeGalleryInterval('bad'), 8000);
});

await test('default birthdays are present and zodiac signs resolve at boundaries', () => {
  assert.equal(DEFAULT_PROFILES[0].birthday, '2000-06-20');
  assert.equal(DEFAULT_PROFILES[1].birthday, '2001-01-31');
  assert.deepEqual({ ...getZodiacSign('2000-06-20') }, { key: 'gemini', name: '雙子座', element: '風象' });
  assert.deepEqual({ ...getZodiacSign('2001-01-31') }, { key: 'aquarius', name: '水瓶座', element: '風象' });
  assert.equal(getZodiacSign('2000-06-21').name, '巨蟹座');
  assert.equal(getZodiacSign('2001-01-19').name, '摩羯座');
  assert.equal(getZodiacSign('2001-01-20').name, '水瓶座');
  assert.equal(getZodiacSign('2000-12-21').name, '射手座');
  assert.equal(getZodiacSign('2000-12-22').name, '摩羯座');
  assert.equal(getZodiacSign(''), null);
  assert.equal(getZodiacSign('2000-02-30'), null);
  assert.equal(normalizeBirthday('2000-6-20'), '');
  assert.equal(normalizeBirthday('2000-06-20'), '2000-06-20');
  assert.equal(formatBirthday('2000-06-20'), '6月20日');
});

await test('birthdays are normalised, editable and preserved through migrations', () => {
  const state = createEmptyState();
  assert.equal(state.settings.profiles[0].birthday, '2000-06-20');
  const changed = setProfileBirthdays(state, { 'hunter-a': '2000-06-21', 'hunter-b': 'not-a-date' });
  assert.equal(changed.settings.profiles[0].birthday, '2000-06-21');
  assert.equal(changed.settings.profiles[1].birthday, '');
  assert.equal(state.settings.profiles[0].birthday, '2000-06-20', 'source is immutable');

  const legacy = createSeedState(NOW);
  delete legacy.settings.profiles[0].birthday;
  legacy.settings.profiles[1].birthday = '2001-01-31';
  const restored = normalizeState(legacy, NOW);
  assert.equal(restored.settings.profiles[0].birthday, '2000-06-20');
  assert.equal(restored.settings.profiles[1].birthday, '2001-01-31');
});

await test('local fortune uses birthday sign and stays deterministic', async () => {
  const a = getLocalFortune({ now: NOW, profile: { id: 'hunter-a', birthday: '2000-06-20' } });
  const b = getLocalFortune({ now: NOW, profile: { id: 'hunter-b', birthday: '2001-01-31' } });
  assert.equal(a.signName, '雙子座');
  assert.equal(a.signKey, 'gemini');
  assert.equal(b.signName, '水瓶座');
  assert.equal(b.signKey, 'aquarius');
  assert.equal(a.source, 'local');
  assert.equal(a.provider, 'local');
  assert.deepEqual(a, getLocalFortune({ now: NOW, profile: { id: 'hunter-a', birthday: '2000-06-20' } }));
  assert.equal(getLocalFortune({ now: NOW, profile: { id: 'x' } }).signName, '');
  assert.equal((await localFortuneProvider.fetchDaily({ now: NOW, profile: { id: 'hunter-a', birthday: '2000-06-20' } })).line, a.line);
});

await test('remote fortune adapters normalise standard and Deckaura payloads', () => {
  const context = { now: NOW, profile: { id: 'hunter-a', birthday: '2000-06-20' } };
  const standard = normalizeRemoteFortune(
    { level: '大吉', line: '今日超順', good: '出門', bad: '遲到', color: '金色', direction: '東', luckyNumber: 7 },
    context
  );
  assert.equal(standard.source, 'remote');
  assert.equal(standard.provider, 'http');
  assert.equal(standard.level, '大吉');
  assert.equal(standard.luckyNumber, 7);
  assert.equal(standard.signName, '雙子座');

  const deckaura = normalizeRemoteFortune(
    { overview: 'Fresh energy', love: 'good', career: 'focus', lucky_number: 29, lucky_color: 'Gold', rating: 5 },
    { now: NOW, profile: { id: 'hunter-b', birthday: '2001-01-31' } }
  );
  assert.equal(deckaura.provider, 'deckaura');
  assert.equal(deckaura.level, '大吉');
  assert.equal(deckaura.line, 'Fresh energy');
  assert.equal(deckaura.color, 'Gold');
  assert.equal(deckaura.luckyNumber, 29);
  assert.equal(deckaura.signName, '水瓶座');
  assert.throws(() => normalizeRemoteFortune(null, context), /FORTUNE_INVALID_PAYLOAD/);
});

await test('fortune HTTP provider supports URL placeholders, config and fallback', async () => {
  const context = { now: NOW, profile: { id: 'hunter-a', birthday: '2000-06-20' } };
  assert.equal(
    buildFortuneUrl('https://example.test/api/{sign}/{date}', context),
    'https://example.test/api/gemini/2026-12-30'
  );
  assert.match(
    buildFortuneUrl('https://example.test/api/daily', context),
    /^https:\/\/example\.test\/api\/daily\?sign=gemini&date=2026-12-30&profile=hunter-a&birthday=2000-06-20$/
  );

  const calls = [];
  const provider = createFortuneHttpProvider({
    endpoint: 'https://example.test/api/{sign}',
    headers: { 'X-Test': '1' },
    format: 'standard',
    fetch: async (url, options) => {
      calls.push({ url, options });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          level: '中吉',
          line: '遠端運勢',
          good: '散步',
          bad: '爭執',
          color: '藍色',
          direction: '西',
          luckyNumber: 3
        })
      };
    }
  });
  const remote = await provider.fetchDaily(context);
  assert.equal(remote.source, 'remote');
  assert.equal(remote.line, '遠端運勢');
  assert.equal(remote.signName, '雙子座');
  assert.equal(calls[0].url, 'https://example.test/api/gemini');
  assert.equal(calls[0].options.headers['X-Test'], '1');

  assert.equal(providerFromConfig({ provider: 'local' }), localFortuneProvider);
  assert.equal(providerFromConfig({ provider: 'http', endpoint: '' }), localFortuneProvider);
  assert.equal(providerFromConfig({ provider: 'deckaura', endpoint: 'https://example.test/{sign}' }).format, 'deckaura');

  const merged = await resolveDailyFortune(context, provider);
  assert.equal(merged.source, 'remote');
  assert.equal(merged.line, '遠端運勢');
  assert.equal(merged.signName, '雙子座');

  const failed = await resolveDailyFortune(context, {
    id: 'http',
    fetchDaily: async () => {
      throw new Error('offline');
    }
  });
  assert.equal(failed.source, 'local');
  assert.equal(failed.fallback, true);
  assert.equal(failed.signName, '雙子座');
});

if (failures.length > 0) process.exitCode = 1;
