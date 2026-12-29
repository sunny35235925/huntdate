// Pure helpers for the "今日出勤簡報" panel: deterministic daily fortune and
// notice picks, plus WMO weather-code descriptions for the Open-Meteo response.

export const FORTUNES = Object.freeze([
  Object.freeze({
    level: '大吉',
    line: '宜主動出擊，今日適合把想了很久的委託付諸行動。',
    good: '主動約人',
    bad: '臨時改期',
    color: '朱砂紅',
    direction: '東南'
  }),
  Object.freeze({
    level: '中吉',
    line: '行程不必排得太滿，留白反而容易遇到驚喜。',
    good: '慢慢散步',
    bad: '趕時間',
    color: '松石綠',
    direction: '正東'
  }),
  Object.freeze({
    level: '吉',
    line: '適合食一餐好飯，順路留意街角的小店。',
    good: '試新店',
    bad: '餓住等位',
    color: '杏子黃',
    direction: '東北'
  }),
  Object.freeze({
    level: '小吉',
    line: '貴人就在身邊，開口問一句會比獨自煩惱順利。',
    good: '互相幫忙',
    bad: '自己硬撐',
    color: '米白',
    direction: '西南'
  }),
  Object.freeze({
    level: '中吉',
    line: '近水的地方令人放鬆，海旁或河邊是好選擇。',
    good: '吹吹風',
    bad: '困在室內',
    color: '海鹽藍',
    direction: '正南'
  }),
  Object.freeze({
    level: '大吉',
    line: '靈感最旺的一日，想到的怪念頭不妨寫成委託。',
    good: '即興出發',
    bad: '想得太多',
    color: '柿子橙',
    direction: '西北'
  }),
  Object.freeze({
    level: '吉',
    line: '適合把小事做好：買齊材料、行一段路、準時赴約。',
    good: '準時',
    bad: '拖延',
    color: '墨綠',
    direction: '正西'
  }),
  Object.freeze({
    level: '小吉',
    line: '慢慢行、慢慢食，今日的節奏宜鬆不宜緊。',
    good: '早少少出門',
    bad: '臨出門才搵鎖匙',
    color: '陶土棕',
    direction: '東北'
  })
]);

export const NOTICES = Object.freeze([
  '出發前先確認店舖營業時間，免得白行一趟。',
  '帶把遮，天色話變就變；穿對鞋，行遠少少都舒服。',
  '行山記得帶水同外套，日落後山頂會涼。',
  '食飯前先訂位，熱門時段可以少等半個鐘。',
  '預留少少車程 buffer，遲到就唔夠型喇。',
  '記得帶環保袋同充電寶，呢兩樣永遠有用。',
  '今日影相會好靚，記得清一清手機儲存空間。',
  '如果會行夜路，帶備小電筒或確保手機夠電。',
  '打算試新店的話，先睇下會唔會休息日或售罄。',
  '出門前飲杯水；行完一日，記得多謝陪你去嘅人。'
]);

function pad2(value) {
  return String(value).padStart(2, '0');
}

function validDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function getDayKey(now = new Date()) {
  const date = validDate(now);
  if (!date) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function hashString(text) {
  let hash = 2166136261;
  const source = String(text);
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Deterministic per day and per hunter, so both devices agree on a replay. */
export function getDailyFortune(now = new Date(), profileId = 'hunter-a', birthday = '') {
  const dateKey = getDayKey(now);
  const seed = birthday ? `${dateKey}|${profileId}|${birthday}` : `${dateKey}|${profileId}`;
  const index = dateKey ? hashString(seed) % FORTUNES.length : 0;
  return { ...FORTUNES[index], dateKey };
}

export function getDailyNotice(now = new Date()) {
  const dateKey = getDayKey(now);
  const index = dateKey ? hashString(`${dateKey}|notice`) % NOTICES.length : 0;
  return NOTICES[index];
}

/** Our default briefing location: Hong Kong. */
export const BRIEFING_LOCATION = Object.freeze({
  name: '香港',
  lat: 22.3193,
  lng: 114.1694
});

export function buildWeatherUrl(location = BRIEFING_LOCATION) {
  const lat = Number(location && location.lat);
  const lng = Number(location && location.lng);
  const params = new URLSearchParams({
    latitude: String(Number.isFinite(lat) ? lat : BRIEFING_LOCATION.lat),
    longitude: String(Number.isFinite(lng) ? lng : BRIEFING_LOCATION.lng),
    current: 'temperature_2m,apparent_temperature,weather_code,is_day',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'Asia/Hong_Kong',
    forecast_days: '1'
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

export function getWeatherInfo(code, isDay = true) {
  const value = Number(code);
  if (!Number.isFinite(value)) return { label: '天氣未明', icon: 'cloud' };
  if (value === 0) return { label: '晴朗', icon: isDay ? 'sun' : 'moon' };
  if (value === 1) return { label: '大致晴朗', icon: isDay ? 'sun' : 'moon' };
  if (value === 2) return { label: '部分多雲', icon: 'cloud' };
  if (value === 3) return { label: '多雲', icon: 'cloud' };
  if (value === 45 || value === 48) return { label: '有霧', icon: 'cloud' };
  if (value >= 51 && value <= 57) return { label: '毛毛雨', icon: 'rain' };
  if (value >= 61 && value <= 67) return { label: '有雨', icon: 'rain' };
  if (value >= 71 && value <= 77) return { label: '落雪', icon: 'snow' };
  if (value >= 80 && value <= 82) return { label: '驟雨', icon: 'rain' };
  if (value >= 85 && value <= 86) return { label: '陣雪', icon: 'snow' };
  if (value >= 95 && value <= 99) return { label: '雷暴', icon: 'storm' };
  return { label: '多雲', icon: 'cloud' };
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function firstNumber(value) {
  return Array.isArray(value) ? finiteNumber(value[0]) : null;
}

/** Turn an Open-Meteo forecast response into short display strings. */
export function describeWeather(data) {
  if (!data || typeof data !== 'object' || !data.current) return null;
  const current = data.current;
  const temperature = finiteNumber(current.temperature_2m);
  if (temperature === null) return null;
  const feelsLike = finiteNumber(current.apparent_temperature);
  const info = getWeatherInfo(current.weather_code, current.is_day !== 0 && current.is_day !== false);
  const daily = data.daily && typeof data.daily === 'object' ? data.daily : {};
  const min = firstNumber(daily.temperature_2m_min);
  const max = firstNumber(daily.temperature_2m_max);
  const rainChance = firstNumber(daily.precipitation_probability_max);

  const roundedTemp = Math.round(temperature);
  let main = `${info.label} ${roundedTemp}°C`;
  if (feelsLike !== null && Math.abs(feelsLike - temperature) >= 2) {
    main += `（體感 ${Math.round(feelsLike)}°C）`;
  }
  const parts = [];
  if (min !== null && max !== null) parts.push(`今日 ${Math.round(min)}–${Math.round(max)}°C`);
  if (rainChance !== null) parts.push(`降雨機會 ${Math.round(rainChance)}%`);
  return {
    icon: info.icon,
    label: info.label,
    main,
    sub: parts.join(' · ') || '出門前記得看看天色。'
  };
}
