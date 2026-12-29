import assert from 'node:assert/strict';
import {
  archiveOldCompleted,
  applyVisibleOrder,
  CATEGORIES,
  SCHEMA_VERSION,
  createEmptyState,
  createQuest,
  createRewardCoupon,
  createSeedState,
  deleteRewardCoupon,
  deleteQuest,
  filterQuests,
  formatFullScheduled,
  formatScheduled,
  formatTodayLabel,
  getActiveQuests,
  getArchivedQuests,
  getGreeting,
  getHunterProgress,
  getLevelProgress,
  getProfileInitial,
  getQuestBounty,
  getQuestHeadline,
  getQuestById,
  getQuestStats,
  getQuestXp,
  getRewardBalance,
  getRewardBalanceDetails,
  getRewardPointsEarned,
  getRewardPointsSpent,
  getXpForLevel,
  normalizeState,
  redeemRewardCoupon,
  reorderQuests,
  setActiveProfile,
  setProfileNames,
  setQuestStatus,
  toLocalDateTimeInput,
  toggleQuestStatus,
  updateQuest,
  validateQuestDraft,
  validateRewardDraft
} from '../js/model.js';
import { LocalQuestRepository } from '../js/repository.js';

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL  ${name}`);
  }
}

const NOW = new Date(2026, 11, 30, 12, 0, 0, 0);
const NOW_ISO = NOW.toISOString();

function draft(overrides = {}) {
  return {
    title: '  測試任務  ',
    category: 'food',
    difficulty: 2,
    notes: '  記得帶外套  ',
    location: { name: '  尖沙咀  ', lat: 22.293, lng: 114.1725 },
    scheduledAt: null,
    ...overrides
  };
}

function addOne(overrides = {}) {
  const base = createEmptyState();
  return createQuest(base, draft(), {
    createdBy: 'hunter-a',
    now: NOW,
    id: 'q_test',
    ...overrides
  });
}

test('empty state has two profiles and no quests', () => {
  const state = createEmptyState();
  assert.equal(state.version, SCHEMA_VERSION);
  assert.equal(state.settings.profiles.length, 2);
  assert.equal(state.settings.activeProfileId, 'hunter-a');
  assert.deepEqual(state.quests, []);
  assert.deepEqual(getQuestStats(state.quests), { total: 0, open: 0, done: 0, percent: 0 });
});

test('seed state has four samples, three open and one done', () => {
  const state = createSeedState(NOW);
  assert.equal(state.quests.length, 4);
  assert.equal(state.quests.filter((quest) => quest.isSample).length, 4);
  assert.deepEqual(getQuestStats(state.quests), { total: 4, open: 3, done: 1, percent: 25 });
  assert.equal(state.quests.find((quest) => quest.id === 'sample-dessert').completedBy, 'hunter-a');
  assert.equal(state.quests.filter((quest) => quest.status === 'open').every((quest) => new Date(quest.scheduledAt) > NOW), true);
});

test('validation trims data and accepts a complete draft', () => {
  const result = validateQuestDraft(draft());
  assert.equal(result.valid, true);
  assert.equal(result.value.title, '測試任務');
  assert.equal(result.value.notes, '記得帶外套');
  assert.equal(result.value.location.name, '尖沙咀');
  assert.equal(result.value.difficulty, 2);
  assert.equal(result.value.scheduledAt, null);
  assert.deepEqual(result.errors, {});
});

test('validation reports all missing or invalid fields', () => {
  const result = validateQuestDraft({
    title: '',
    category: 'not-a-category',
    difficulty: 7,
    notes: 'x'.repeat(201),
    location: { name: '', lat: null, lng: null },
    scheduledAt: 'not-a-date'
  });
  assert.equal(result.valid, false);
  assert.deepEqual(Object.keys(result.errors).sort(), [
    'category',
    'difficulty',
    'locationCoords',
    'locationName',
    'notes',
    'scheduledAt',
    'title'
  ]);
});

test('validation rejects out-of-range coordinates and overlong title', () => {
  const result = validateQuestDraft(
    draft({ title: '題'.repeat(41), location: { name: '地點', lat: 91, lng: 114 } })
  );
  assert.equal(result.errors.title, '委託名稱最多 40 個字');
  assert.equal(result.errors.locationCoords, '請在地圖上標記委託地點');
});

test('validation accepts a valid ISO datetime', () => {
  const when = new Date(2027, 0, 2, 19, 30).toISOString();
  const result = validateQuestDraft(draft({ scheduledAt: when }));
  assert.equal(result.valid, true);
  assert.equal(result.value.scheduledAt, when);
});

test('creating a quest normalises, stamps and adds it to the front', () => {
  const state = addOne();
  const quest = state.quests[0];
  assert.equal(state.quests.length, 1);
  assert.equal(quest.id, 'q_test');
  assert.equal(quest.title, '測試任務');
  assert.equal(quest.status, 'open');
  assert.equal(quest.createdBy, 'hunter-a');
  assert.equal(quest.createdAt, NOW_ISO);
  assert.equal(quest.updatedAt, NOW_ISO);
  assert.equal(quest.completedBy, null);
  assert.equal(quest.completedAt, null);
  assert.equal(quest.isSample, false);
});

test('creating validates input and creator', () => {
  const base = createEmptyState();
  assert.throws(
    () => createQuest(base, draft({ title: '' }), { createdBy: 'hunter-a', now: NOW }),
    (error) => error.code === 'QUEST_INVALID' && Boolean(error.errors.title)
  );
  assert.throws(
    () => createQuest(base, draft(), { createdBy: 'nobody', now: NOW }),
    (error) => error.code === 'QUEST_INVALID' && Boolean(error.errors.createdBy)
  );
});

test('toggling status stores and clears completion metadata', () => {
  const base = addOne();
  const doneAt = new Date(2026, 11, 30, 19, 15).toISOString();
  const done = setQuestStatus(base, 'q_test', true, 'hunter-b', doneAt);
  let quest = getQuestById(done, 'q_test');
  assert.equal(quest.status, 'done');
  assert.equal(quest.completedBy, 'hunter-b');
  assert.equal(quest.completedAt, doneAt);
  assert.equal(quest.updatedAt, doneAt);
  assert.equal(getQuestById(base, 'q_test').status, 'open', 'original state is not mutated');

  const reopened = toggleQuestStatus(done, 'q_test', 'hunter-a', new Date(2026, 11, 30, 20, 0));
  quest = getQuestById(reopened, 'q_test');
  assert.equal(quest.status, 'open');
  assert.equal(quest.completedBy, null);
  assert.equal(quest.completedAt, null);
});

test('status updates reject bad input', () => {
  const base = addOne();
  assert.throws(
    () => setQuestStatus(base, 'missing', true, 'hunter-a', NOW),
    (error) => error.code === 'QUEST_NOT_FOUND'
  );
  assert.throws(
    () => setQuestStatus(base, 'q_test', true, 'nobody', NOW),
    (error) => error.code === 'QUEST_INVALID'
  );
  assert.throws(() => setQuestStatus(base, 'q_test', 'yes', 'hunter-a', NOW), TypeError);
});

test('updating a quest preserves its identity and completion state', () => {
  const base = addOne();
  const done = setQuestStatus(base, 'q_test', true, 'hunter-b', NOW);
  const later = new Date(2026, 11, 31, 9, 0);
  const updated = updateQuest(
    done,
    'q_test',
    draft({
      title: '修改後的名稱',
      category: 'adventure',
      difficulty: 5,
      location: { name: '太平山頂', lat: 22.2711, lng: 114.1499 }
    }),
    { now: later }
  );
  const quest = getQuestById(updated, 'q_test');
  assert.equal(quest.title, '修改後的名稱');
  assert.equal(quest.category, 'adventure');
  assert.equal(quest.difficulty, 5);
  assert.equal(quest.location.name, '太平山頂');
  assert.equal(quest.status, 'done');
  assert.equal(quest.completedBy, 'hunter-b');
  assert.equal(quest.createdAt, NOW_ISO);
  assert.equal(quest.updatedAt, later.toISOString());
});

test('updating or toggling a missing quest throws QUEST_NOT_FOUND', () => {
  assert.throws(
    () => updateQuest(createEmptyState(), 'missing', draft(), { now: NOW }),
    (error) => error.code === 'QUEST_NOT_FOUND'
  );
  assert.throws(
    () => toggleQuestStatus(createEmptyState(), 'missing', 'hunter-a', NOW),
    (error) => error.code === 'QUEST_NOT_FOUND'
  );
});

test('deleting removes only the selected quest', () => {
  const state = createSeedState(NOW);
  const next = deleteQuest(state, 'sample-peak');
  assert.equal(next.quests.length, 3);
  assert.equal(getQuestById(next, 'sample-peak'), null);
  assert.equal(state.quests.length, 4, 'original state is not mutated');
});

test('profile switching and renaming work without mutating the source', () => {
  const base = createEmptyState();
  const switched = setActiveProfile(base, 'hunter-b');
  assert.equal(switched.settings.activeProfileId, 'hunter-b');
  assert.equal(base.settings.activeProfileId, 'hunter-a');
  assert.equal(setActiveProfile(base, 'nobody').settings.activeProfileId, 'hunter-a');

  const renamed = setProfileNames(switched, { 'hunter-a': '  阿甲  ', 'hunter-b': '  阿乙  ' });
  assert.deepEqual(
    renamed.settings.profiles.map((profile) => profile.name),
    ['阿甲', '阿乙']
  );
  assert.equal(renamed.quests.length, base.quests.length);
  assert.equal(setProfileNames(base, { 'hunter-a': '   ' }).settings.profiles[0].name, '獵人 A');
});

test('filtering and statistics reflect task status', () => {
  const state = createSeedState(NOW);
  assert.equal(filterQuests(state.quests, 'all').length, 4);
  assert.equal(filterQuests(state.quests, 'open').length, 3);
  assert.equal(filterQuests(state.quests, 'done').length, 1);
  assert.equal(filterQuests(state.quests, 'bogus').length, 4);

  const allDone = [...state.quests.filter((quest) => quest.id !== 'sample-dessert'), ...filterQuests(state.quests, 'done')].map(
    (quest) => ({ ...quest, status: 'done' })
  );
  assert.deepEqual(getQuestStats(allDone), { total: 4, open: 0, done: 4, percent: 100 });
  assert.equal(getQuestStats([]).percent, 0);
});

test('category metadata is complete', () => {
  assert.deepEqual(Object.keys(CATEGORIES), ['food', 'stroll', 'play', 'adventure', 'daily']);
  for (const category of Object.values(CATEGORIES)) {
    assert.ok(category.label);
    assert.ok(category.icon);
    assert.ok(category.questType);
    assert.ok(category.verb);
  }
});

test('quest flavour turns categories into guild contract headlines', () => {
  assert.equal(getQuestHeadline({ category: 'food', title: '兩餸一湯材料' }), '【物資補給】調達：兩餸一湯材料');
  assert.equal(getQuestHeadline({ category: 'adventure', title: '季度財務報表' }), '【緊急委託】討伐：季度財務報表');
  assert.equal(getQuestHeadline({ category: 'mystery', title: '買牛奶' }), '【日常委託】處理：買牛奶');
  assert.equal(getQuestHeadline(null), '');
});

test('quest XP and bounty scale with difficulty', () => {
  assert.equal(getQuestXp({ difficulty: 1 }), 40);
  assert.equal(getQuestXp({ difficulty: 3 }), 80);
  assert.equal(getQuestXp({ difficulty: 5 }), 120);
  assert.equal(getQuestXp({ difficulty: 99 }), 120);
  assert.equal(getQuestXp({}), 40);
  assert.equal(getQuestBounty({ difficulty: 3 }), 30);
  assert.equal(getQuestBounty({ difficulty: 0 }), 10);
});

test('level curve and level progress are monotonic', () => {
  assert.equal(getXpForLevel(1), 0);
  assert.equal(getXpForLevel(2), 100);
  assert.equal(getXpForLevel(3), 250);
  assert.equal(getXpForLevel(4), 450);
  const fresh = getLevelProgress(0);
  assert.equal(fresh.level, 1);
  assert.equal(fresh.percent, 0);
  assert.equal(fresh.title, '見習獵人');
  const levelTwo = getLevelProgress(100);
  assert.equal(levelTwo.level, 2);
  assert.equal(levelTwo.levelXp, 0);
  assert.equal(levelTwo.levelSpan, 150);
  assert.equal(levelTwo.remaining, 150);
  const almostThree = getLevelProgress(249);
  assert.equal(almostThree.level, 2);
  assert.equal(almostThree.percent, 99);
  assert.equal(getLevelProgress(250).level, 3);
  assert.equal(getLevelProgress(-50).totalXp, 0);
});

test('hunter progress derives EXP, bounty and today combo from completed quests', () => {
  const fresh = createSeedState(NOW);
  const seeded = getHunterProgress(fresh.quests, 'hunter-a', NOW);
  assert.equal(seeded.totalXp, 40, 'yesterday sample is worth one star');
  assert.equal(seeded.bounty, 10);
  assert.equal(seeded.level, 1);
  assert.equal(seeded.completed, 1);
  assert.equal(seeded.combo, 0, 'combo only counts today');
  assert.equal(getHunterProgress(fresh.quests, 'hunter-b', NOW).totalXp, 0);

  let state = fresh;
  state = setQuestStatus(state, 'sample-peak', true, 'hunter-a', NOW);
  state = setQuestStatus(state, 'sample-market', true, 'hunter-a', new Date(NOW.getTime() + 60 * 60 * 1000));
  state = setQuestStatus(state, 'sample-promenade', true, 'hunter-a', new Date(NOW.getTime() + 2 * 60 * 60 * 1000));
  const later = new Date(NOW.getTime() + 2 * 60 * 60 * 1000);
  const progress = getHunterProgress(state.quests, 'hunter-a', later);
  assert.equal(progress.totalXp, 240);
  assert.equal(progress.level, 2);
  assert.equal(progress.levelXp, 140);
  assert.equal(progress.percent, 93);
  assert.equal(progress.bounty, 80);
  assert.equal(progress.completed, 4);
  assert.equal(progress.combo, 3);
  assert.equal(progress.title, '初出茅廬');

  const undone = setQuestStatus(state, 'sample-peak', false, 'hunter-a', later);
  const afterUndo = getHunterProgress(undone.quests, 'hunter-a', later);
  assert.equal(afterUndo.totalXp, 160);
  assert.equal(afterUndo.bounty, 50);
  assert.equal(afterUndo.completed, 3);
  assert.equal(afterUndo.combo, 2);
});

test('manual ordering reorders every quest and keeps the source immutable', () => {
  const state = createSeedState(NOW);
  const [a, b, c, d] = state.quests.map((quest) => quest.id);
  const next = reorderQuests(state, [c, a, d, b]);
  assert.deepEqual(next.quests.map((quest) => quest.id), [c, a, d, b]);
  assert.deepEqual(state.quests.map((quest) => quest.id), [a, b, c, d]);
  assert.throws(
    () => reorderQuests(state, [c, a, d]),
    (error) => error.code === 'QUEST_ORDER_INVALID'
  );
  assert.throws(
    () => reorderQuests(state, [c, a, d, d]),
    (error) => error.code === 'QUEST_ORDER_INVALID'
  );
  assert.throws(() => reorderQuests(state, [c, a, d, 'unknown']), (error) => error.code === 'QUEST_ORDER_INVALID');
  assert.throws(() => reorderQuests(state, null), TypeError);
});

test('filtered ordering merges visible quests back into their slots', () => {
  const all = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(applyVisibleOrder(all, ['e', 'b', 'd']), ['a', 'e', 'c', 'b', 'd']);
  assert.deepEqual(applyVisibleOrder(all, [...all].reverse()), ['e', 'd', 'c', 'b', 'a']);
  assert.deepEqual(applyVisibleOrder(all, ['a']), all);
  assert.throws(() => applyVisibleOrder(all, ['a', 'a']), RangeError);
  assert.throws(() => applyVisibleOrder(all, ['zzz']), RangeError);
  assert.throws(() => applyVisibleOrder('nope', ['a']), TypeError);
});

test('scheduled labels handle relative days and absolute dates', () => {
  const tomorrow = new Date(2026, 11, 31, 18, 30).toISOString();
  const twoDays = new Date(2027, 0, 1, 9, 5).toISOString();
  const later = new Date(2027, 0, 5, 8, 0).toISOString();
  assert.equal(formatScheduled(tomorrow, NOW), '明日 18:30');
  assert.equal(formatScheduled(twoDays, NOW), '後日 09:05');
  assert.equal(formatScheduled(NOW_ISO, NOW), '今日 12:00');
  assert.equal(formatScheduled(later, NOW), '1月5日（星期二） 08:00');
  assert.equal(formatScheduled(null, NOW), '時間待定');
  assert.equal(formatScheduled('nonsense', NOW), '時間待定');
  assert.equal(formatFullScheduled(tomorrow), '2026年12月31日（星期四）18:30');
  assert.equal(formatTodayLabel(NOW), '12月30日 · 星期三');
  assert.equal(getGreeting(NOW), '午安');
  assert.equal(getGreeting(new Date(2026, 11, 30, 2, 0)), '夜深了');
  assert.equal(getGreeting(new Date(2026, 11, 30, 8, 0)), '早安');
  assert.equal(getGreeting(new Date(2026, 11, 30, 20, 0)), '晚安');
});

test('datetime-local conversion keeps local wall time', () => {
  const localIso = new Date(2026, 11, 31, 18, 30, 0).toISOString();
  assert.equal(toLocalDateTimeInput(localIso), '2026-12-31T18:30');
  assert.equal(toLocalDateTimeInput(null), '');
  assert.equal(new Date(toLocalDateTimeInput(localIso)).toISOString(), localIso);
});

test('profile initials handle ASCII, CJK and empty names', () => {
  assert.equal(getProfileInitial('獵人 A'), 'A');
  assert.equal(getProfileInitial('獵人 阿明'), '阿');
  assert.equal(getProfileInitial('阿乙'), '阿');
  assert.equal(getProfileInitial('  Zoe'), 'Z');
  assert.equal(getProfileInitial(''), '獵');
});

test('normalising a valid state is a round trip', () => {
  const seed = createSeedState(NOW);
  const parsed = JSON.parse(JSON.stringify(seed));
  assert.deepEqual(normalizeState(parsed, NOW), seed);
});

test('normalising rejects malformed or unknown versions', () => {
  assert.equal(normalizeState(null, NOW), null);
  assert.equal(normalizeState({}, NOW), null);
  assert.equal(normalizeState({ ...createSeedState(NOW), version: 2 }, NOW), null);
  assert.equal(normalizeState({ ...createSeedState(NOW), quests: null }, NOW), null);
  assert.equal(normalizeState({ ...createSeedState(NOW), settings: { profiles: [], activeProfileId: 'x' } }, NOW), null);
  assert.equal(
    normalizeState(
      { ...createSeedState(NOW), settings: { profiles: [{ id: 'a', name: 'A', tone: 'gold' }], activeProfileId: 'a' } },
      NOW
    ),
    null
  );
});

test('normalising drops invalid quests but recovers safe defaults', () => {
  const seed = createSeedState(NOW);
  seed.quests.push({ ...seed.quests[0], id: 'bad-title', title: '' });
  seed.quests.push({ ...seed.quests[0], id: 'sample-market' });
  seed.quests.push({ ...seed.quests[0], id: 'bad-creator', createdBy: 'stranger' });
  seed.quests[0].status = 'done';
  seed.quests[0].completedBy = null;
  seed.quests[0].completedAt = null;
  seed.settings.activeProfileId = 'missing';
  const state = normalizeState(seed, NOW);
  assert.equal(state.quests.length, 4);
  assert.equal(state.quests.some((quest) => quest.id === 'bad-title'), false);
  assert.equal(state.settings.activeProfileId, 'hunter-a');
  assert.equal(state.quests[0].completedAt !== null, true);
});

test('local repository seeds, persists and reloads through a storage adapter', () => {
  const backing = new Map();
  const storage = {
    getItem(key) {
      return backing.has(key) ? backing.get(key) : null;
    },
    setItem(key, value) {
      backing.set(key, value);
    }
  };
  const repo = new LocalQuestRepository({ storage, now: () => NOW, key: 'test-key' });
  assert.equal(repo.persistent, true);
  const first = repo.load();
  assert.equal(first.quests.length, 4);
  assert.equal(backing.has('test-key'), true);

  const changed = createEmptyState();
  repo.save(changed);
  assert.equal(repo.load().quests.length, 0, 'existing data is not re-seeded');
});

test('local repository falls back to seed on corrupt JSON and keeps a recovery copy', () => {
  const backing = new Map([['test-key', '{broken']]);
  const storage = {
    getItem(key) {
      return backing.has(key) ? backing.get(key) : null;
    },
    setItem(key, value) {
      backing.set(key, value);
    }
  };
  const repo = new LocalQuestRepository({ storage, now: () => NOW, key: 'test-key' });
  const state = repo.load();
  assert.equal(state.quests.length, 4);
  assert.equal(backing.get('test-key:recovery'), '{broken');
});

test('local repository can run without storage for graceful degradation', () => {
  const repo = new LocalQuestRepository({ storage: null, seed: false });
  assert.equal(repo.persistent, false);
  const loaded = repo.load();
  assert.deepEqual(loaded.quests, []);
  repo.save(loaded);
  assert.equal(repo.load().quests.length, 0);
});

test('completed quests older than 30 days move to history without losing EXP', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const state = setQuestStatus(createSeedState(NOW), 'sample-market', true, 'hunter-a', new Date(NOW.getTime() - 31 * DAY));
  const next = archiveOldCompleted(state, NOW);
  const archivedQuest = getQuestById(next, 'sample-market');
  assert.equal(archivedQuest.archived, true);
  assert.equal(archivedQuest.status, 'done');
  assert.equal(getQuestById(state, 'sample-market').archived, false, 'source state is not mutated');
  assert.equal(getQuestById(next, 'sample-dessert').archived, false, 'recent completions stay active');

  const active = getActiveQuests(next.quests);
  const archived = getArchivedQuests(next.quests);
  assert.equal(active.length, 3);
  assert.equal(archived.length, 1);
  assert.equal(filterQuests(next.quests, 'all').length, 3);
  assert.equal(filterQuests(next.quests, 'open').length, 2);
  assert.equal(filterQuests(next.quests, 'done').length, 1);
  assert.equal(filterQuests(next.quests, 'archived').length, 1);

  const archivedProgress = getHunterProgress(next.quests, 'hunter-a', NOW);
  const beforeProgress = getHunterProgress(state.quests, 'hunter-a', NOW);
  assert.deepEqual(archivedProgress, beforeProgress, 'history still counts toward EXP, bounty and combo');
  assert.equal(archivedProgress.totalXp, 100);
  assert.equal(archivedProgress.level, 2);

  const reopened = setQuestStatus(next, 'sample-market', false, 'hunter-a', NOW);
  const restored = getQuestById(reopened, 'sample-market');
  assert.equal(restored.status, 'open');
  assert.equal(restored.archived, false);
  assert.equal(restored.completedAt, null);
});

test('auto archive uses a strict 30-day boundary and ignores open quests', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const exactly = setQuestStatus(createSeedState(NOW), 'sample-market', true, 'hunter-a', new Date(NOW.getTime() - 30 * DAY));
  assert.equal(getQuestById(archiveOldCompleted(exactly, NOW), 'sample-market').archived, false);
  const over = setQuestStatus(createSeedState(NOW), 'sample-market', true, 'hunter-a', new Date(NOW.getTime() - 30 * DAY - 1));
  assert.equal(getQuestById(archiveOldCompleted(over, NOW), 'sample-market').archived, true);
  const oldOpen = createQuest(createEmptyState(), draft(), { createdBy: 'hunter-a', now: new Date(NOW.getTime() - 90 * DAY), id: 'old_open' });
  assert.equal(getQuestById(archiveOldCompleted(oldOpen, NOW), 'old_open').archived, false);
});

test('reward coupons are validated and separate from EXP', () => {
  assert.deepEqual(validateRewardDraft({ gift: '  請你飲珍珠奶茶  ', cost: '30' }).value, {
    gift: '請你飲珍珠奶茶',
    cost: 30
  });
  const invalid = validateRewardDraft({ gift: '', cost: 0 });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.gift);
  assert.ok(invalid.errors.cost);
  assert.equal(validateRewardDraft({ gift: 'x', cost: 1.5 }).valid, false);
  assert.equal(validateRewardDraft({ gift: 'x', cost: 10000 }).valid, false);
  assert.equal(validateRewardDraft({ gift: '字'.repeat(41), cost: 1 }).valid, false);
});

test('coupon creation, redemption and balances stay independent from EXP', () => {
  const base = createSeedState(NOW);
  assert.equal(getRewardPointsEarned(base.quests, 'hunter-a'), 10);
  assert.equal(getRewardBalance(base, 'hunter-a'), 10);
  assert.equal(getRewardBalance(base, 'hunter-b'), 0);

  let state = createRewardCoupon(
    base,
    { gift: '請你飲珍珠奶茶', cost: 10 },
    { giverId: 'hunter-a', now: NOW }
  );
  const coupon = state.rewards.coupons[0];
  assert.equal(coupon.giverId, 'hunter-a');
  assert.equal(coupon.receiverId, 'hunter-b');
  assert.equal(coupon.cost, 10);
  assert.equal(coupon.redeemedAt, null);

  assert.throws(
    () => redeemRewardCoupon(state, coupon.id, 'hunter-b', NOW),
    (error) => error.code === 'REWARD_POINTS_INSUFFICIENT' && error.required === 10 && error.balance === 0
  );
  assert.throws(
    () => redeemRewardCoupon(state, coupon.id, 'hunter-a', NOW),
    (error) => error.code === 'COUPON_NOT_FOR_YOU'
  );

  state = setQuestStatus(state, 'sample-market', true, 'hunter-b', NOW);
  assert.equal(getRewardPointsEarned(state.quests, 'hunter-b'), 20);
  const progressBefore = getHunterProgress(state.quests, 'hunter-b', NOW);
  const redeemed = redeemRewardCoupon(state, coupon.id, 'hunter-b', new Date(NOW.getTime() + 1000));
  const redeemedCoupon = redeemed.rewards.coupons[0];
  assert.ok(redeemedCoupon.redeemedAt);
  assert.equal(redeemedCoupon.redeemedBy, 'hunter-b');
  assert.deepEqual(getRewardBalanceDetails(redeemed, 'hunter-b'), { earned: 20, spent: 10, balance: 10 });
  assert.equal(getRewardPointsSpent(redeemed, 'hunter-b'), 10);
  assert.equal(getRewardBalance(redeemed, 'hunter-a'), 10, 'giver balance is untouched');
  assert.deepEqual(getHunterProgress(redeemed.quests, 'hunter-b', NOW), progressBefore, 'EXP is untouched by redemption');

  assert.throws(
    () => redeemRewardCoupon(redeemed, coupon.id, 'hunter-b', NOW),
    (error) => error.code === 'COUPON_ALREADY_REDEEMED'
  );
  assert.throws(
    () => deleteRewardCoupon(redeemed, coupon.id, 'hunter-b'),
    (error) => error.code === 'COUPON_ALREADY_REDEEMED'
  );

  const second = createRewardCoupon(redeemed, { gift: '按摩十分鐘', cost: 5 }, { giverId: 'hunter-a', now: NOW });
  const secondId = second.rewards.coupons[0].id;
  assert.throws(() => deleteRewardCoupon(second, secondId, 'hunter-b'), (error) => error.code === 'COUPON_NOT_OWNER');
  assert.equal(deleteRewardCoupon(second, secondId, 'hunter-a').rewards.coupons.length, 1);
  assert.throws(
    () => createRewardCoupon(base, { gift: '自己去玩', cost: 5 }, { giverId: 'hunter-a', receiverId: 'hunter-a', now: NOW }),
    (error) => error.code === 'REWARD_INVALID' && Boolean(error.errors.receiverId)
  );
  assert.throws(
    () => createRewardCoupon(base, { gift: '', cost: 0 }, { giverId: 'hunter-a', now: NOW }),
    (error) => error.code === 'REWARD_INVALID' && Boolean(error.errors.gift) && Boolean(error.errors.cost)
  );
});

test('reward coupons survive normalisation and legacy states without rewards still load', () => {
  let state = createRewardCoupon(
    createSeedState(NOW),
    { gift: '手寫卡一張', cost: 20 },
    { giverId: 'hunter-b', now: NOW }
  );
  const couponId = state.rewards.coupons[0].id;
  state = setQuestStatus(state, 'sample-promenade', true, 'hunter-a', NOW);
  state = redeemRewardCoupon(state, couponId, 'hunter-a', NOW);
  const parsed = JSON.parse(JSON.stringify(state));
  assert.deepEqual(normalizeState(parsed, NOW), state);

  const legacy = JSON.parse(JSON.stringify(createSeedState(NOW)));
  delete legacy.rewards;
  legacy.quests[0].archived = true;
  const normalizedLegacy = normalizeState(legacy, NOW);
  assert.deepEqual(normalizedLegacy.rewards, { coupons: [] });
  assert.equal(normalizedLegacy.quests[0].archived, false, 'only done quests can be archived');

  const corrupted = JSON.parse(JSON.stringify(createSeedState(NOW)));
  corrupted.rewards = {
    coupons: [
      { id: 'good', gift: '晚餐', cost: 30, giverId: 'hunter-a', receiverId: 'hunter-b', createdAt: NOW.toISOString(), redeemedAt: null },
      { id: 'bad-cost', gift: '免費', cost: 0, giverId: 'hunter-a', receiverId: 'hunter-b' },
      { id: 'self', gift: '自己', cost: 10, giverId: 'hunter-b', receiverId: 'hunter-b' },
      { id: 'good', gift: '重複', cost: 10, giverId: 'hunter-b', receiverId: 'hunter-a' }
    ]
  };
  const normalized = normalizeState(corrupted, NOW);
  assert.equal(normalized.rewards.coupons.length, 1);
  assert.equal(normalized.rewards.coupons[0].id, 'good');
  assert.equal(normalized.rewards.coupons[0].redeemedBy, null);
});

if (failures.length > 0) process.exitCode = 1;
