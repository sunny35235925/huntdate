// Pure domain logic for 任務清單. No DOM or browser APIs are required here, so the
// same functions can later run behind an app shell or a cloud sync layer.

export const SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'huntdate:guild:v1';

export const CATEGORIES = Object.freeze({
  food: Object.freeze({ label: '美食', icon: 'bowl', questType: '物資補給', verb: '調達' }),
  stroll: Object.freeze({ label: '散步', icon: 'footsteps', questType: '巡遊委託', verb: '巡遊' }),
  play: Object.freeze({ label: '玩樂', icon: 'sparkles', questType: '遊興委託', verb: '行樂' }),
  adventure: Object.freeze({ label: '冒險', icon: 'mountain', questType: '緊急委託', verb: '討伐' }),
  daily: Object.freeze({ label: '日常', icon: 'heart', questType: '日常委託', verb: '處理' })
});

export const CATEGORY_KEYS = Object.freeze(Object.keys(CATEGORIES));

// Gamification is derived from the quest log, so EXP, bounty and combos never
// drift out of sync after undo, imports, deletes or cross-tab reloads.
export const XP_BASE = 20;
export const XP_PER_DIFFICULTY = 20;
export const BOUNTY_PER_DIFFICULTY = 10;
export const HUNTER_TITLES = Object.freeze(['見習獵人', '初出茅廬', '可靠夥伴', '公會名人', '傳說搭檔']);
export const ARCHIVE_AFTER_DAYS = 30;
export const REWARD_GIFT_MAX = 40;
export const REWARD_COST_MAX = 9999;
export const DEFAULT_BIRTHDAYS = Object.freeze({
  'hunter-a': '2000-06-20',
  'hunter-b': '2001-01-31'
});

export const DEFAULT_PROFILES = Object.freeze([
  Object.freeze({ id: 'hunter-a', name: '獵人 A', tone: 'gold', birthday: '2000-06-20' }),
  Object.freeze({ id: 'hunter-b', name: '獵人 B', tone: 'jade', birthday: '2001-01-31' })
]);

const WEEKDAYS_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
const WEEKDAYS_FULL = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function trimString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** Canonical YYYY-MM-DD birthday, or '' when empty/invalid. */
export function normalizeBirthday(value) {
  const raw = trimString(value);
  if (!raw) return '';
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return '';
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function toValidDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function nowDate(value) {
  const date = value === undefined ? new Date() : toValidDate(value);
  if (!date) throw new RangeError('Invalid date value');
  return date;
}

function isoOrNull(value) {
  if (value === null || value === undefined || value === '') {
    return { ok: true, value: null };
  }
  const date = toValidDate(value);
  return date ? { ok: true, value: date.toISOString() } : { ok: false, value: null };
}

function hasProfile(state, profileId) {
  return Boolean(
    state &&
      state.settings &&
      Array.isArray(state.settings.profiles) &&
      state.settings.profiles.some((profile) => profile.id === profileId)
  );
}

function questError(code, message, errors) {
  const error = new Error(message);
  error.code = code;
  if (errors) error.errors = errors;
  return error;
}

export function makeId(prefix = 'id') {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return `${prefix}_${cryptoObj.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createEmptyState() {
  return {
    version: SCHEMA_VERSION,
    settings: {
      profiles: DEFAULT_PROFILES.map((profile) => ({ ...profile })),
      activeProfileId: DEFAULT_PROFILES[0].id
    },
    quests: [],
    rewards: { coupons: [] }
  };
}

function localIso(base, dayOffset, hour, minute) {
  const date = new Date(base);
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function nextFutureIso(base, hour, minute) {
  const date = new Date(base);
  date.setHours(hour, minute, 0, 0);
  if (date.getTime() <= base.getTime()) date.setDate(date.getDate() + 1);
  return date.toISOString();
}

function hoursBefore(base, hours) {
  return new Date(base.getTime() - hours * HOUR).toISOString();
}

export function createSeedState(now = new Date()) {
  const base = nowDate(now);
  const createdAtOne = hoursBefore(base, 1);
  const createdAtTwo = hoursBefore(base, 2);
  const createdAtThree = hoursBefore(base, 3);
  const completedAt = localIso(base, -1, 21, 40);

  return {
    version: SCHEMA_VERSION,
    settings: {
      profiles: DEFAULT_PROFILES.map((profile) => ({ ...profile })),
      activeProfileId: DEFAULT_PROFILES[0].id
    },
    rewards: { coupons: [] },
    quests: [
      {
        id: 'sample-market',
        title: '街市尋寶：兩餸一湯',
        category: 'food',
        difficulty: 2,
        notes: '買齊兩餸一湯嘅材料，返屋企開爐。記得帶環保袋。',
        location: { name: '深水埗北河街街市', lat: 22.3304, lng: 114.1622 },
        scheduledAt: nextFutureIso(base, 17, 45),
        status: 'open',
        createdBy: 'hunter-b',
        createdAt: createdAtOne,
        updatedAt: createdAtOne,
        completedBy: null,
        completedAt: null,
        archived: false,
        isSample: true
      },
      {
        id: 'sample-promenade',
        title: '海旁散步，順便食雞蛋仔',
        category: 'stroll',
        difficulty: 2,
        notes: '由星光大道慢慢行到鐘樓，睇完日落再決定食咩。記得帶件外套。',
        location: { name: '尖沙咀海濱花園', lat: 22.293, lng: 114.1725 },
        scheduledAt: localIso(base, 1, 18, 30),
        status: 'open',
        createdBy: 'hunter-a',
        createdAt: createdAtTwo,
        updatedAt: createdAtTwo,
        completedBy: null,
        completedAt: null,
        archived: false,
        isSample: true
      },
      {
        id: 'sample-peak',
        title: '山頂睇夜景小遠征',
        category: 'adventure',
        difficulty: 3,
        notes: '搭山頂纜車上去，行埋凌霄閣。帶相機同薄外套。',
        location: { name: '太平山頂', lat: 22.2711, lng: 114.1499 },
        scheduledAt: localIso(base, 3, 19, 0),
        status: 'open',
        createdBy: 'hunter-a',
        createdAt: createdAtThree,
        updatedAt: createdAtThree,
        completedBy: null,
        completedAt: null,
        archived: false,
        isSample: true
      },
      {
        id: 'sample-dessert',
        title: '飯後一碗糖水',
        category: 'daily',
        difficulty: 1,
        notes: '行完海旁，去附近搵碗熱糖水。',
        location: { name: '尖沙咀麼地道', lat: 22.2976, lng: 114.173 },
        scheduledAt: localIso(base, -1, 21, 0),
        status: 'done',
        createdBy: 'hunter-b',
        createdAt: localIso(base, -2, 19, 30),
        updatedAt: completedAt,
        completedBy: 'hunter-a',
        completedAt,
        archived: false,
        isSample: true
      }
    ]
  };
}

/**
 * Validate and normalise user input for a quest. Keeping validation pure makes
 * it reusable in the web form, tests, imports, and a future API.
 */
export function validateQuestDraft(draft) {
  const input = draft && typeof draft === 'object' ? draft : {};
  const errors = {};

  const title = trimString(input.title);
  if (!title) errors.title = '請填寫委託名稱';
  else if (title.length > 40) errors.title = '委託名稱最多 40 個字';

  const category =
    typeof input.category === 'string' && Object.prototype.hasOwnProperty.call(CATEGORIES, input.category)
      ? input.category
      : '';
  if (!category) errors.category = '請選擇委託類別';

  const difficultyNumber = Number(input.difficulty);
  const difficulty =
    Number.isInteger(difficultyNumber) && difficultyNumber >= 1 && difficultyNumber <= 5 ? difficultyNumber : 0;
  if (!difficulty) errors.difficulty = '難度要選 1 至 5 星';

  const notes = trimString(input.notes);
  if (notes.length > 200) errors.notes = '委託備註最多 200 個字';

  const rawLocation = input.location && typeof input.location === 'object' ? input.location : {};
  const locationName = trimString(rawLocation.name);
  if (!locationName) errors.locationName = '請填寫出沒地點';
  else if (locationName.length > 80) errors.locationName = '出沒地點最多 80 個字';

  const hasLat = rawLocation.lat !== null && rawLocation.lat !== undefined && rawLocation.lat !== '';
  const hasLng = rawLocation.lng !== null && rawLocation.lng !== undefined && rawLocation.lng !== '';
  const lat = hasLat ? Number(rawLocation.lat) : NaN;
  const lng = hasLng ? Number(rawLocation.lng) : NaN;
  const coordsOk =
    Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  if (!coordsOk) errors.locationCoords = '請在地圖上標記委託地點';

  const when = isoOrNull(input.scheduledAt);
  if (!when.ok) errors.scheduledAt = '出發時間格式不正確';

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    value: {
      title,
      category,
      difficulty,
      notes,
      location: {
        name: locationName,
        lat: coordsOk ? lat : null,
        lng: coordsOk ? lng : null
      },
      scheduledAt: when.ok ? when.value : null
    }
  };
}

export function getQuestById(state, id) {
  return state.quests.find((quest) => quest.id === id) || null;
}

export function createQuest(state, draft, options = {}) {
  const { createdBy, now = new Date() } = options;
  let { id = makeId('quest') } = options;
  const result = validateQuestDraft(draft);
  if (!result.valid) throw questError('QUEST_INVALID', 'Quest validation failed', result.errors);
  if (!hasProfile(state, createdBy)) throw questError('QUEST_INVALID', 'Unknown creator', { createdBy: '找不到發佈人' });
  if (state.quests.some((quest) => quest.id === id)) id = makeId('quest');

  const timestamp = nowDate(now).toISOString();
  const quest = {
    id,
    ...result.value,
    status: 'open',
    createdBy,
    createdAt: timestamp,
    updatedAt: timestamp,
    completedBy: null,
    completedAt: null,
    archived: false,
    isSample: false
  };
  const next = clone(state);
  next.quests.unshift(quest);
  return next;
}

export function updateQuest(state, id, draft, options = {}) {
  const index = state.quests.findIndex((quest) => quest.id === id);
  if (index === -1) throw questError('QUEST_NOT_FOUND', 'Quest not found');
  const result = validateQuestDraft(draft);
  if (!result.valid) throw questError('QUEST_INVALID', 'Quest validation failed', result.errors);

  const next = clone(state);
  next.quests[index] = {
    ...next.quests[index],
    ...result.value,
    updatedAt: nowDate(options.now).toISOString()
  };
  return next;
}

export function setQuestStatus(state, id, done, profileId, now = new Date()) {
  const index = state.quests.findIndex((quest) => quest.id === id);
  if (index === -1) throw questError('QUEST_NOT_FOUND', 'Quest not found');
  if (typeof done !== 'boolean') throw new TypeError('done must be a boolean');
  if (done && !hasProfile(state, profileId)) {
    throw questError('QUEST_INVALID', 'Unknown profile', { completedBy: '找不到完成人' });
  }

  const timestamp = nowDate(now).toISOString();
  const next = clone(state);
  const quest = next.quests[index];
  quest.status = done ? 'done' : 'open';
  quest.completedBy = done ? profileId : null;
  quest.completedAt = done ? timestamp : null;
  quest.archived = false;
  quest.updatedAt = timestamp;
  return next;
}

export function toggleQuestStatus(state, id, profileId, now = new Date()) {
  const quest = getQuestById(state, id);
  if (!quest) throw questError('QUEST_NOT_FOUND', 'Quest not found');
  return setQuestStatus(state, id, quest.status !== 'done', profileId, now);
}

export function deleteQuest(state, id) {
  const next = clone(state);
  next.quests = next.quests.filter((quest) => quest.id !== id);
  return next;
}

export function setActiveProfile(state, profileId) {
  const next = clone(state);
  if (hasProfile(state, profileId)) next.settings.activeProfileId = profileId;
  return next;
}

/** Set display names from a map of `{ profileId: newName }`. */
export function setProfileNames(state, names) {
  const next = clone(state);
  const source = names && typeof names === 'object' ? names : {};
  next.settings.profiles = next.settings.profiles.map((profile) => {
    const candidate = trimString(source[profile.id]);
    return candidate ? { ...profile, name: candidate } : profile;
  });
  return next;
}

/** Set birthdays from a map of `{ profileId: 'YYYY-MM-DD' }`; empty clears it. */
export function setProfileBirthdays(state, birthdays) {
  const next = clone(state);
  const source = birthdays && typeof birthdays === 'object' ? birthdays : {};
  next.settings.profiles = next.settings.profiles.map((profile) => {
    if (!Object.prototype.hasOwnProperty.call(source, profile.id)) return profile;
    return { ...profile, birthday: normalizeBirthday(source[profile.id]) };
  });
  return next;
}

export function filterQuests(quests, status = 'all') {
  const list = Array.isArray(quests) ? quests : [];
  if (status === 'archived') {
    return list.filter((quest) => quest && quest.archived === true);
  }
  const active = list.filter((quest) => quest && quest.archived !== true);
  if (status === 'open' || status === 'done') {
    return active.filter((quest) => quest.status === status);
  }
  return active;
}

export function getActiveQuests(quests) {
  return Array.isArray(quests) ? quests.filter((quest) => quest && quest.archived !== true) : [];
}

export function getArchivedQuests(quests) {
  return Array.isArray(quests) ? quests.filter((quest) => quest && quest.archived === true) : [];
}

/**
 * Mark completed quests older than `days` as archived. Archive means "moved to
 * history" — the quest is kept (and still counts for EXP/rewards), never deleted.
 */
export function archiveOldCompleted(state, now = new Date(), days = ARCHIVE_AFTER_DAYS) {
  const current = nowDate(now);
  const windowDays = Number.isFinite(Number(days)) && Number(days) >= 0 ? Number(days) : ARCHIVE_AFTER_DAYS;
  const cutoff = current.getTime() - windowDays * DAY;
  const next = clone(state);
  if (!Array.isArray(next.quests)) next.quests = [];
  for (const quest of next.quests) {
    if (!quest || quest.status !== 'done' || quest.archived === true) continue;
    const completedAt = toValidDate(quest.completedAt) || toValidDate(quest.updatedAt) || toValidDate(quest.createdAt);
    if (completedAt && completedAt.getTime() < cutoff) {
      quest.archived = true;
    }
  }
  return next;
}

export function getQuestStats(quests) {
  const total = quests.length;
  const done = quests.filter((quest) => quest.status === 'done').length;
  const open = total - done;
  return {
    total,
    open,
    done,
    percent: total === 0 ? 0 : Math.round((done / total) * 100)
  };
}

function clampDifficulty(difficulty) {
  const value = Number(difficulty);
  if (!Number.isFinite(value)) return 1;
  return Math.min(5, Math.max(1, Math.round(value)));
}

/** EXP earned for the difficulty of a quest (1 star = 40, 5 stars = 120). */
export function getQuestXp(quest) {
  return XP_BASE + clampDifficulty(quest && quest.difficulty) * XP_PER_DIFFICULTY;
}

/** Bounty coins earned for the difficulty of a quest. */
export function getQuestBounty(quest) {
  return clampDifficulty(quest && quest.difficulty) * BOUNTY_PER_DIFFICULTY;
}

/** Cumulative XP required to reach a level. Level 1 starts at 0 XP. */
export function getXpForLevel(level) {
  const n = Math.max(1, Math.floor(Number(level) || 1));
  return 25 * (n - 1) * (n + 2);
}

export function getHunterTitle(level) {
  const n = Math.max(1, Math.floor(Number(level) || 1));
  return HUNTER_TITLES[Math.min(n - 1, HUNTER_TITLES.length - 1)];
}

export function getLevelProgress(totalXp) {
  const xp = Math.max(0, Math.floor(Number(totalXp) || 0));
  let level = 1;
  while (level < 999 && xp >= getXpForLevel(level + 1)) level += 1;
  const base = getXpForLevel(level);
  const next = getXpForLevel(level + 1);
  const span = next - base;
  return {
    level,
    title: getHunterTitle(level),
    totalXp: xp,
    levelXp: xp - base,
    levelSpan: span,
    nextLevelXp: next,
    remaining: next - xp,
    percent: span <= 0 ? 100 : Math.min(100, Math.max(0, Math.round(((xp - base) / span) * 100)))
  };
}

/**
 * A hunter's live status: level/EXP, bounty and how many quests they completed
 * today (the combo counter). Every value is derived from the quest list.
 */
export function getHunterProgress(quests, profileId, now = new Date()) {
  const list = Array.isArray(quests) ? quests : [];
  const current = toValidDate(now) || new Date();
  const dayStart = startOfLocalDay(current).getTime();
  const dayEnd = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1).getTime();

  let totalXp = 0;
  let bounty = 0;
  let completed = 0;
  let todayCompleted = 0;
  for (const quest of list) {
    if (!quest || quest.status !== 'done' || quest.completedBy !== profileId) continue;
    completed += 1;
    totalXp += getQuestXp(quest);
    bounty += getQuestBounty(quest);
    const completedAt = toValidDate(quest.completedAt);
    if (completedAt && completedAt.getTime() >= dayStart && completedAt.getTime() < dayEnd) {
      todayCompleted += 1;
    }
  }
  return {
    ...getLevelProgress(totalXp),
    bounty,
    completed,
    combo: todayCompleted,
    todayCompleted
  };
}

/* -------------------------------------------------------------------------- */
/* Couple reward coupons                                                      */
/* -------------------------------------------------------------------------- */

function couponsOf(state) {
  return state && state.rewards && Array.isArray(state.rewards.coupons) ? state.rewards.coupons : [];
}

/** Reward points earned from completed quests; independent from EXP/levels. */
export function getRewardPointsEarned(quests, profileId) {
  const list = Array.isArray(quests) ? quests : [];
  let total = 0;
  for (const quest of list) {
    if (!quest || quest.status !== 'done' || quest.completedBy !== profileId) continue;
    total += getQuestBounty(quest);
  }
  return total;
}

export function getRewardPointsSpent(state, profileId) {
  let total = 0;
  for (const coupon of couponsOf(state)) {
    if (!coupon || !coupon.redeemedAt || coupon.redeemedBy !== profileId) continue;
    total += Math.max(0, Math.floor(Number(coupon.cost) || 0));
  }
  return total;
}

export function getRewardBalance(state, profileId) {
  const earned = getRewardPointsEarned(state && state.quests, profileId);
  const spent = getRewardPointsSpent(state, profileId);
  return Math.max(0, earned - spent);
}

export function getRewardBalanceDetails(state, profileId) {
  const earned = getRewardPointsEarned(state && state.quests, profileId);
  const spent = getRewardPointsSpent(state, profileId);
  return { earned, spent, balance: Math.max(0, earned - spent) };
}

export function validateRewardDraft(draft) {
  const input = draft && typeof draft === 'object' ? draft : {};
  const errors = {};
  const gift = trimString(input.gift !== undefined ? input.gift : input.title);
  if (!gift) errors.gift = '請寫下禮物或獎勵內容';
  else if (gift.length > REWARD_GIFT_MAX) errors.gift = `獎勵內容最多 ${REWARD_GIFT_MAX} 個字`;

  const costNumber = Number(input.cost);
  const costValid = Number.isInteger(costNumber) && costNumber >= 1 && costNumber <= REWARD_COST_MAX;
  if (!costValid) errors.cost = `分數要填 1 至 ${REWARD_COST_MAX} 的整數`;

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    value: { gift, cost: costValid ? costNumber : 0 }
  };
}

/** Write a reward coupon from one hunter to the other. */
export function createRewardCoupon(state, draft, options = {}) {
  const { giverId, receiverId, now = new Date() } = options;
  const result = validateRewardDraft(draft);
  const errors = { ...result.errors };
  if (!hasProfile(state, giverId)) errors.giverId = '找不到送出獎勵券的獵人';
  let targetId = receiverId;
  if (!targetId) {
    const other = state && state.settings && Array.isArray(state.settings.profiles)
      ? state.settings.profiles.find((profile) => profile.id !== giverId)
      : null;
    targetId = other ? other.id : '';
  }
  if (targetId === giverId) errors.receiverId = '獎勵券要送給對方，不能送給自己';
  else if (!hasProfile(state, targetId)) errors.receiverId = '找不到收獎勵券的獵人';
  if (Object.keys(errors).length > 0) {
    throw questError('REWARD_INVALID', 'Reward validation failed', errors);
  }
  const next = clone(state);
  if (!next.rewards || typeof next.rewards !== 'object') next.rewards = { coupons: [] };
  if (!Array.isArray(next.rewards.coupons)) next.rewards.coupons = [];
  const coupon = {
    id: makeId('coupon'),
    gift: result.value.gift,
    cost: result.value.cost,
    giverId,
    receiverId: targetId,
    createdAt: nowDate(now).toISOString(),
    redeemedAt: null,
    redeemedBy: null
  };
  next.rewards.coupons.unshift(coupon);
  return next;
}

/** Redeem a coupon with the receiver's own reward points (not EXP). */
export function redeemRewardCoupon(state, couponId, redeemerId, now = new Date()) {
  const coupons = couponsOf(state);
  const index = coupons.findIndex((coupon) => coupon && coupon.id === couponId);
  if (index === -1) throw questError('COUPON_NOT_FOUND', 'Reward coupon not found');
  const coupon = coupons[index];
  if (coupon.redeemedAt) throw questError('COUPON_ALREADY_REDEEMED', 'Reward coupon already redeemed');
  if (coupon.receiverId !== redeemerId) throw questError('COUPON_NOT_FOR_YOU', 'Reward coupon is for someone else');
  if (!hasProfile(state, redeemerId)) throw questError('COUPON_NOT_FOR_YOU', 'Unknown profile');
  const balance = getRewardBalance(state, redeemerId);
  if (balance < coupon.cost) {
    const error = questError('REWARD_POINTS_INSUFFICIENT', 'Not enough reward points');
    error.required = coupon.cost;
    error.balance = balance;
    throw error;
  }
  const timestamp = nowDate(now).toISOString();
  const next = clone(state);
  const target = next.rewards.coupons.find((item) => item && item.id === couponId);
  target.redeemedAt = timestamp;
  target.redeemedBy = redeemerId;
  return next;
}

/** A giver can take back an unredeemed coupon; redeemed history stays. */
export function deleteRewardCoupon(state, couponId, profileId) {
  const coupons = couponsOf(state);
  const coupon = coupons.find((item) => item && item.id === couponId);
  if (!coupon) throw questError('COUPON_NOT_FOUND', 'Reward coupon not found');
  if (coupon.redeemedAt) throw questError('COUPON_ALREADY_REDEEMED', 'Redeemed coupons cannot be deleted');
  if (coupon.giverId !== profileId) throw questError('COUPON_NOT_OWNER', 'Only the giver can delete this coupon');
  const next = clone(state);
  next.rewards.coupons = next.rewards.coupons.filter((item) => item && item.id !== couponId);
  return next;
}

function normalizeRewardCoupons(rawRewards, profileIds, now) {
  const coupons = [];
  const seenIds = new Set();
  const rawList =
    rawRewards && typeof rawRewards === 'object' && Array.isArray(rawRewards.coupons) ? rawRewards.coupons : [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const id = trimString(item.id);
    if (!id || seenIds.has(id)) continue;
    const validated = validateRewardDraft({ gift: item.gift, cost: item.cost });
    if (!validated.valid) continue;
    const giverId = trimString(item.giverId);
    const receiverId = trimString(item.receiverId);
    if (!profileIds.has(giverId) || !profileIds.has(receiverId) || giverId === receiverId) continue;
    const created = isoOrNull(item.createdAt);
    const redeemed = isoOrNull(item.redeemedAt);
    seenIds.add(id);
    coupons.push({
      id,
      gift: validated.value.gift,
      cost: validated.value.cost,
      giverId,
      receiverId,
      createdAt: created.ok && created.value ? created.value : now.toISOString(),
      redeemedAt: redeemed.ok ? redeemed.value : null,
      redeemedBy: redeemed.ok && redeemed.value ? receiverId : null
    });
  }
  return { coupons };
}

/** World-view framing for a quest category. */
export function getQuestFlavor(categoryKey) {
  const category = CATEGORIES[categoryKey] || CATEGORIES.daily;
  return { questType: category.questType, verb: category.verb };
}

/** Display headline such as「【物資補給】調達：兩餸一湯材料」. */
export function getQuestHeadline(quest) {
  if (!quest || typeof quest.title !== 'string') return '';
  const flavor = getQuestFlavor(quest.category);
  return `【${flavor.questType}】${flavor.verb}：${quest.title}`;
}

/**
 * Persist a full manual order. Every existing quest id must appear exactly
 * once; the array order of state.quests is the board order.
 */
export function reorderQuests(state, orderedIds) {
  if (!Array.isArray(orderedIds)) throw new TypeError('orderedIds must be an array');
  const currentIds = state.quests.map((quest) => quest.id);
  const byId = new Map(state.quests.map((quest) => [quest.id, quest]));
  if (orderedIds.length !== currentIds.length) {
    throw questError('QUEST_ORDER_INVALID', 'orderedIds must include every quest exactly once');
  }
  const seen = new Set();
  const nextQuests = [];
  for (const id of orderedIds) {
    if (typeof id !== 'string' || seen.has(id) || !byId.has(id)) {
      throw questError('QUEST_ORDER_INVALID', 'orderedIds must include every quest exactly once');
    }
    seen.add(id);
    nextQuests.push(byId.get(id));
  }
  const next = clone(state);
  next.quests = nextQuests;
  return next;
}

/**
 * Merge a reordered filtered view back into the full order: visible quests are
 * written into the slots they already occupied, hidden quests stay untouched.
 */
export function applyVisibleOrder(allIds, visibleOrder) {
  if (!Array.isArray(allIds) || !Array.isArray(visibleOrder)) {
    throw new TypeError('allIds and visibleOrder must be arrays');
  }
  const allSet = new Set(allIds);
  const visibleSet = new Set(visibleOrder);
  if (visibleSet.size !== visibleOrder.length) {
    throw new RangeError('visibleOrder contains duplicate quest ids');
  }
  for (const id of visibleOrder) {
    if (!allSet.has(id)) throw new RangeError('visibleOrder contains an unknown quest id');
  }
  let cursor = 0;
  return allIds.map((id) => (visibleSet.has(id) ? visibleOrder[cursor++] : id));
}

function normalizeStoredQuest(item, profileIds, now, seenIds) {
  if (!item || typeof item !== 'object') return null;
  const id = trimString(item.id);
  if (!id || seenIds.has(id)) return null;

  const result = validateQuestDraft({
    title: item.title,
    category: item.category,
    difficulty: item.difficulty,
    notes: item.notes,
    location: item.location,
    scheduledAt: item.scheduledAt
  });
  if (!result.valid) return null;
  if (item.status !== 'open' && item.status !== 'done') return null;
  if (typeof item.createdBy !== 'string' || !profileIds.has(item.createdBy)) return null;

  const fallbackTimestamp = now.toISOString();
  const created = isoOrNull(item.createdAt);
  const updated = isoOrNull(item.updatedAt);
  const createdAt = created.ok && created.value ? created.value : fallbackTimestamp;
  const updatedAt = updated.ok && updated.value ? updated.value : createdAt;

  let completedBy = null;
  let completedAt = null;
  if (item.status === 'done') {
    completedBy =
      typeof item.completedBy === 'string' && profileIds.has(item.completedBy) ? item.completedBy : null;
    const completed = isoOrNull(item.completedAt);
    completedAt = completed.ok && completed.value ? completed.value : updatedAt;
  }

  seenIds.add(id);
  return {
    id,
    ...result.value,
    status: item.status,
    createdBy: item.createdBy,
    createdAt,
    updatedAt,
    completedBy,
    completedAt,
    archived: item.status === 'done' && item.archived === true,
    isSample: item.isSample === true
  };
}

function normalizeV1(raw, now) {
  const settings = raw.settings;
  if (!settings || typeof settings !== 'object') return null;
  if (!Array.isArray(settings.profiles) || settings.profiles.length !== 2) return null;
  if (!Array.isArray(raw.quests)) return null;

  const profiles = [];
  const profileIds = new Set();
  for (const item of settings.profiles) {
    if (!item || typeof item !== 'object') return null;
    const id = trimString(item.id);
    const name = trimString(item.name);
    if (!id || !name || name.length > 12 || profileIds.has(id)) return null;
    profileIds.add(id);
    const birthday = normalizeBirthday(item.birthday) || DEFAULT_BIRTHDAYS[id] || '';
    profiles.push({ id, name, tone: item.tone === 'jade' ? 'jade' : 'gold', birthday });
  }
  if (profiles.length !== 2) return null;

  const activeProfileId =
    typeof settings.activeProfileId === 'string' && profileIds.has(settings.activeProfileId)
      ? settings.activeProfileId
      : profiles[0].id;

  const seenIds = new Set();
  const quests = [];
  for (const item of raw.quests) {
    const quest = normalizeStoredQuest(item, profileIds, now, seenIds);
    if (quest) quests.push(quest);
  }

  return {
    version: SCHEMA_VERSION,
    settings: { profiles, activeProfileId },
    quests,
    rewards: normalizeRewardCoupons(raw.rewards, profileIds, now)
  };
}

/**
 * Hydrate persisted/imported data. Returns null for unknown or malformed data.
 * Future schema versions get an explicit migration case here.
 */
export function normalizeState(raw, now = new Date()) {
  if (!raw || typeof raw !== 'object') return null;
  switch (raw.version) {
    case 1:
      return normalizeV1(raw, nowDate(now));
    default:
      return null;
  }
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function startOfLocalDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function localDayDifference(date, now) {
  return Math.round((startOfLocalDay(date).getTime() - startOfLocalDay(now).getTime()) / (24 * HOUR));
}

export function formatScheduled(iso, now = new Date()) {
  const date = toValidDate(iso);
  if (!date) return '時間待定';
  const current = toValidDate(now) || new Date();
  const difference = localDayDifference(date, current);
  let dayLabel;
  if (difference === 0) dayLabel = '今日';
  else if (difference === 1) dayLabel = '明日';
  else if (difference === 2) dayLabel = '後日';
  else if (difference === -1) dayLabel = '昨日';
  else dayLabel = `${date.getMonth() + 1}月${date.getDate()}日（星期${WEEKDAYS_SHORT[date.getDay()]}）`;
  return `${dayLabel} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatFullScheduled(iso) {
  const date = toValidDate(iso);
  if (!date) return '時間待定';
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日（${WEEKDAYS_FULL[date.getDay()]}）${pad2(
    date.getHours()
  )}:${pad2(date.getMinutes())}`;
}

export function formatDate(iso) {
  const date = toValidDate(iso);
  if (!date) return '—';
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

export function formatTodayLabel(now = new Date()) {
  const date = toValidDate(now) || new Date();
  return `${date.getMonth() + 1}月${date.getDate()}日 · ${WEEKDAYS_FULL[date.getDay()]}`;
}

export function getGreeting(now = new Date()) {
  const hour = (toValidDate(now) || new Date()).getHours();
  if (hour < 5) return '夜深了';
  if (hour < 12) return '早安';
  if (hour < 18) return '午安';
  return '晚安';
}

export function getProfileInitial(name) {
  const raw = String(name || '').trim();
  // "獵人 A" / "獵人 B" are generic placeholders; their letter is clearer than
  // showing "獵" on both avatars. Real names still use their first character.
  const placeholder = raw.match(/^獵人\s*(.+)$/u);
  const source = placeholder && placeholder[1].trim() ? placeholder[1].trim() : raw;
  const characters = Array.from(source);
  return characters[0] || '獵';
}

/** Convert a stored UTC ISO timestamp into a value for <input type="datetime-local">. */
export function toLocalDateTimeInput(iso) {
  const date = toValidDate(iso);
  if (!date) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(
    date.getMinutes()
  )}`;
}
