import {
  CATEGORIES,
  SCHEMA_VERSION,
  applyVisibleOrder,
  archiveOldCompleted,
  createQuest,
  createRewardCoupon,
  deleteRewardCoupon,
  deleteQuest,
  filterQuests,
  formatDate,
  formatFullScheduled,
  formatScheduled,
  formatTodayLabel,
  getActiveQuests,
  getArchivedQuests,
  getHunterProgress,
  getProfileInitial,
  getQuestById,
  getQuestFlavor,
  getQuestStats,
  getRewardBalance,
  getRewardBalanceDetails,
  getRewardPointsEarned,
  getRewardPointsSpent,
  normalizeState,
  normalizeBirthday,
  redeemRewardCoupon,
  reorderQuests,
  setActiveProfile,
  setProfileBirthdays,
  setProfileNames,
  setQuestStatus,
  toLocalDateTimeInput,
  toggleQuestStatus,
  updateQuest,
  validateQuestDraft
} from './model.js';
import { LocalQuestRepository } from './repository.js';
import { GuildMap, MapPicker } from './map.js';
import { QuestBoardSorter } from './sortable.js';
import { isSoundEnabled, primeAudio, setSoundEnabled, sfx } from './sfx.js';
import { buildWeatherUrl, describeWeather, getDailyNotice } from './daily.js';
import { DailyGallery } from './gallery.js';
import {
  formatBirthday,
  getLocalFortune,
  getZodiacSign,
  localFortuneProvider,
  providerFromConfig,
  resolveDailyFortune
} from './fortune.js';
import {
  clearAiSettings,
  describeAiError,
  getAiSettings,
  requestQuestContinuation,
  saveAiSettings
} from './ai.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SYNC_CHANNEL = 'huntdate-guild-sync';
const APP_VERSION = '0.5.0';
const WEATHER_STORAGE_KEY = 'huntdate:weather:v1';
const WEATHER_TTL_MS = 30 * 60 * 1000;
const DIFFICULTY_LABELS = {
  1: '1 星 · 輕鬆一下',
  2: '2 星 · 小約會',
  3: '3 星 · 認真計劃',
  4: '4 星 · 大工程',
  5: '5 星 · 史詩級遠征'
};
const STATUS_FILTERS = ['all', 'open', 'done', 'archived'];
const QUEST_PAGE_SIZE = 30;
const CARD_TILTS = [-0.7, 0.5, -0.4, 0.65, -0.55, 0.35];
const SEAL_PARTICLE_COUNT = 14;
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

const ui = {
  view: 'quests',
  filter: 'all',
  mapFilter: 'all',
  listLimit: QUEST_PAGE_SIZE,
  selectedMapId: null,
  detailId: null,
  highlightId: null,
  form: null,
  mapUnavailable: false,
  focusAfterRender: null
};

const dom = {};
const modalStack = [];
let repo = null;
let state = null;
let channel = null;
let mainMapController = null;
let mapPickerController = null;
let confirmAction = null;
let deferredInstallPrompt = null;
let toastTimer = null;
let toastActionHandler = null;
let installListenerAttached = false;
let boardSorter = null;
let levelUpTimer = null;
let lastHoverSfxAt = 0;
let dailyGallery = null;
let weatherInfo = null;
let weatherLoading = null;
let aiBusy = false;
let aiRequestSeq = 0;
let fortuneProvider = localFortuneProvider;
let fortuneRequestKey = '';
let fortuneRequestSeq = 0;

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function byId(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`找不到頁面元素 #${id}`);
  return element;
}

function $(selector, root = document) {
  return root.querySelector(selector);
}

function $$(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

function h(tag, className = '', text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function svgIcon(name, className = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `icon${className ? ` ${className}` : ''}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#icon-${name}`);
  svg.appendChild(use);
  return svg;
}

function setButtonContent(button, iconName, label) {
  button.replaceChildren(svgIcon(iconName), document.createTextNode(label));
}

function cloneState(value) {
  return JSON.parse(JSON.stringify(value));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function getProfile(id) {
  return state.settings.profiles.find((profile) => profile.id === id) || null;
}

function getActiveProfile() {
  return getProfile(state.settings.activeProfileId) || state.settings.profiles[0];
}

function profileName(id) {
  const profile = getProfile(id);
  return profile ? profile.name : '未知獵人';
}

function profileTone(id) {
  const profile = getProfile(id);
  return profile && profile.tone === 'jade' ? 'jade' : 'gold';
}

function avatar(initial, tone, extraClass = '') {
  const node = h('span', `avatar avatar--${tone === 'jade' ? 'jade' : 'gold'}${extraClass ? ` ${extraClass}` : ''}`, initial);
  node.setAttribute('aria-hidden', 'true');
  return node;
}

function sortQuests(quests) {
  // The array order is the manual board order, persisted by drag / keyboard
  // sorting. New quests are unshifted to the front in createQuest().
  return Array.isArray(quests) ? quests.slice() : [];
}

function isOpen(element) {
  return Boolean(element) && !element.hidden;
}

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function setPressed(buttons, attribute, value) {
  buttons.forEach((button) => {
    const active = button.dataset[attribute] === value;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

/* -------------------------------------------------------------------------- */
/* DOM cache                                                                  */
/* -------------------------------------------------------------------------- */

function cacheDom() {
  const ids = [
    'profileChip',
    'profileChipAvatar',
    'profileChipName',
    'soundToggle',
    'soundToggleIcon',
    'settingsBtn',
    'brandHome',
    'offlineBanner',
    'comboMeter',
    'comboMeterText',
    'viewQuests',
    'todayLabel',
    'greeting',
    'weatherMain',
    'weatherSub',
    'weatherIconUse',
    'fortuneLevel',
    'fortuneMain',
    'fortuneSub',
    'noticeText',
    'dailyGallery',
    'dailyGalleryImage',
    'dailyGalleryCaption',
    'galleryCounter',
    'galleryPrev',
    'galleryNext',
    'heroAddBtn',
    'heroMapBtn',
    'progressRing',
    'progressPercent',
    'progressCaption',
    'statOpen',
    'statDone',
    'statTotal',
    'hunterStatus',
    'hunterLevel',
    'hunterName',
    'hunterTitle',
    'hunterExpText',
    'hunterExpBar',
    'hunterExpFill',
    'hunterExpHint',
    'rewardOpenBtn',
    'rewardOpenBalance',
    'hunterDoneCount',
    'hunterComboCount',
    'filterTabs',
    'reorderHint',
    'questBoard',
    'questGrid',
    'loadMoreBtn',
    'emptyState',
    'emptyTitle',
    'emptyText',
    'emptyAction',
    'viewMap',
    'mapFilter',
    'mainMap',
    'mapNotice',
    'mapFitBtn',
    'mapEmpty',
    'mapEmptyTitle',
    'mapEmptyText',
    'mapEmptyAdd',
    'mapPreview',
    'navAddBtn',
    'sheetBackdrop',
    'questSheet',
    'detailContent',
    'formSheet',
    'formKicker',
    'formHeading',
    'questForm',
    'formGeneralError',
    'titleField',
    'questTitle',
    'titleCount',
    'titleError',
    'categoryGroup',
    'categoryError',
    'difficultyGroup',
    'difficultyLabel',
    'difficultyError',
    'locationField',
    'locationName',
    'pickLocationBtn',
    'locationBtnTitle',
    'locationStatus',
    'locationError',
    'questWhen',
    'whenError',
    'questNotes',
    'notesCount',
    'notesError',
    'aiContinueBtn',
    'aiContinueLabel',
    'aiContinueStatus',
    'publisherField',
    'publisherLabel',
    'publisherGroup',
    'publisherEditNote',
    'publisherError',
    'formCancelBtn',
    'formSubmitBtn',
    'settingsSheet',
    'profileForm',
    'profileEditors',
    'profileSaveBtn',
    'profileError',
    'activeProfileGroup',
    'installBtn',
    'installHelp',
    'dataSummary',
    'dataMessage',
    'exportBtn',
    'importBtn',
    'importFile',
    'clearSamplesBtn',
    'clearAllBtn',
    'aiForm',
    'aiApiKey',
    'aiSaveBtn',
    'aiClearBtn',
    'aiMessage',
    'settingsVersion',
    'rewardSheet',
    'rewardBalanceMine',
    'rewardBalanceMineHint',
    'rewardBalanceTheirs',
    'rewardBalanceTheirsHint',
    'rewardDirection',
    'rewardForm',
    'rewardGift',
    'rewardCost',
    'rewardGiftError',
    'rewardCostError',
    'rewardFormError',
    'rewardIncomingList',
    'rewardOutgoingList',
    'rewardHistoryList',
    'mapPickerSheet',
    'confirmLocationBtn',
    'confirmDialog',
    'confirmTitle',
    'confirmMessage',
    'confirmCancelBtn',
    'confirmOkBtn',
    'toast',
    'toastIcon',
    'toastMessage',
    'toastAction',
    'levelUpOverlay',
    'levelUpText',
    'fxLayer'
  ];
  ids.forEach((id) => {
    dom[id] = byId(id);
  });
  // The markup uses id="questSheet"; the rest of the app refers to it by role.
  dom.detailSheet = dom.questSheet;
  dom.pickerSheet = dom.mapPickerSheet;
  dom.navItems = $$('.nav-item[data-view]');
}

/* -------------------------------------------------------------------------- */
/* Modal handling                                                             */
/* -------------------------------------------------------------------------- */

function getFocusable(container) {
  return $$(FOCUSABLE_SELECTOR, container).filter(
    (element) =>
      element.getAttribute('aria-hidden') !== 'true' &&
      !element.hidden &&
      !element.closest('[hidden]') &&
      element.getClientRects().length > 0
  );
}

function focusModal(element, initialFocus) {
  let target = null;
  if (initialFocus instanceof HTMLElement) target = initialFocus;
  else if (typeof initialFocus === 'string') target = $(initialFocus, element);
  if (!target) target = getFocusable(element)[0] || element;
  try {
    target.focus({ preventScroll: true });
  } catch (error) {
    target.focus();
  }
}

function openModal(element, options = {}) {
  if (!element) return;
  const existingIndex = modalStack.findIndex((entry) => entry.el === element);
  if (existingIndex !== -1) {
    const [existing] = modalStack.splice(existingIndex, 1);
    modalStack.push(existing);
  } else {
    const active = document.activeElement;
    modalStack.push({
      el: element,
      returnFocus: active && typeof active.focus === 'function' ? active : null
    });
  }

  for (const entry of modalStack) {
    const isTop = entry.el === element;
    entry.el.hidden = false;
    entry.el.inert = !isTop;
    entry.el.setAttribute('aria-hidden', isTop ? 'false' : 'true');
  }
  dom.sheetBackdrop.hidden = false;
  document.body.classList.add('modal-open');
  focusModal(element, options.initialFocus || null);
}

function handleModalClosed(element) {
  if (element === dom.detailSheet) {
    ui.detailId = null;
  } else if (element === dom.formSheet) {
    ui.form = null;
  } else if (element === dom.pickerSheet) {
    if (mapPickerController) mapPickerController.close();
  } else if (element === dom.confirmDialog) {
    confirmAction = null;
  }
}

function closeModal(element, options = {}) {
  if (!element) return;
  const index = modalStack.findIndex((entry) => entry.el === element);
  if (index === -1) {
    element.hidden = true;
    return;
  }
  const [entry] = modalStack.splice(index, 1);
  element.hidden = true;
  element.inert = false;
  element.setAttribute('aria-hidden', 'true');
  handleModalClosed(element);

  const topEntry = modalStack[modalStack.length - 1];
  if (topEntry) {
    topEntry.el.inert = false;
    topEntry.el.setAttribute('aria-hidden', 'false');
    if (options.restoreFocus !== false) {
      const preferred =
        entry.returnFocus && topEntry.el.contains(entry.returnFocus) ? entry.returnFocus : null;
      focusModal(topEntry.el, preferred);
    }
    return;
  }

  dom.sheetBackdrop.hidden = true;
  document.body.classList.remove('modal-open');
  if (options.restoreFocus !== false) {
    const target = entry.returnFocus;
    if (
      target &&
      document.contains(target) &&
      !target.disabled &&
      target.getClientRects().length > 0
    ) {
      try {
        target.focus({ preventScroll: true });
      } catch (error) {
        target.focus();
      }
    } else if (dom.navAddBtn && dom.navAddBtn.getClientRects().length > 0) {
      try {
        dom.navAddBtn.focus({ preventScroll: true });
      } catch (error) {
        // Nothing else to do.
      }
    }
  }
}

function closeTopModal(options = {}) {
  if (!modalStack.length) return;
  closeModal(modalStack[modalStack.length - 1].el, options);
}

function handleGlobalKeydown(event) {
  if (!modalStack.length) return;
  const top = modalStack[modalStack.length - 1].el;

  if (event.key === 'Escape') {
    if (top === dom.pickerSheet && mapPickerController) {
      const results = byId('pickerResults');
      if (!results.hidden) {
        mapPickerController.closeResults();
        return;
      }
    }
    event.preventDefault();
    closeTopModal();
    return;
  }

  if (event.key !== 'Tab') return;
  const focusable = getFocusable(top);
  if (focusable.length === 0) {
    event.preventDefault();
    top.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  const activeInside = top.contains(active) && active !== top;

  if (event.shiftKey) {
    if (!activeInside || active === first) {
      event.preventDefault();
      last.focus();
    }
  } else if (!activeInside || active === last) {
    event.preventDefault();
    first.focus();
  }
}

/* -------------------------------------------------------------------------- */
/* State + rendering                                                          */
/* -------------------------------------------------------------------------- */

function getMapVisibleQuests() {
  return sortQuests(filterQuests(state.quests, ui.mapFilter));
}

function sanitizeUiState() {
  if (!STATUS_FILTERS.includes(ui.filter)) ui.filter = 'all';
  if (!STATUS_FILTERS.includes(ui.mapFilter)) ui.mapFilter = 'all';
  if (ui.view !== 'quests' && ui.view !== 'map') ui.view = 'quests';
  if (ui.detailId && !getQuestById(state, ui.detailId)) ui.detailId = null;

  const visible = getMapVisibleQuests();
  if (ui.selectedMapId && !visible.some((quest) => quest.id === ui.selectedMapId)) {
    ui.selectedMapId = null;
  }
  if (!ui.selectedMapId) {
    const preferred = visible.find((quest) => quest.status === 'open') || visible[0];
    ui.selectedMapId = preferred ? preferred.id : null;
  }
}

function renderAll() {
  sanitizeUiState();
  renderHeader();
  renderDailyBriefing();
  renderHunterStatus();
  renderQuests();
  renderMapView();

  if (isOpen(dom.detailSheet)) {
    if (ui.detailId && getQuestById(state, ui.detailId)) {
      renderDetail();
    } else {
      ui.detailId = null;
      closeModal(dom.detailSheet, { restoreFocus: false });
    }
  }

  if (isOpen(dom.settingsSheet)) refreshSettingsOpen();
  if (isOpen(dom.rewardSheet)) renderRewardSheet();

  const focusCallback = ui.focusAfterRender;
  ui.focusAfterRender = null;
  if (typeof focusCallback === 'function') {
    let target = null;
    try {
      target = focusCallback();
    } catch (error) {
      target = null;
    }
    if (
      target &&
      document.contains(target) &&
      !target.disabled &&
      target.getAttribute('aria-hidden') !== 'true' &&
      target.getClientRects().length > 0
    ) {
      try {
        target.focus({ preventScroll: true });
      } catch (error) {
        target.focus();
      }
    }
  }
}

function commitState(nextState, options = {}) {
  try {
    repo.save(nextState);
  } catch (error) {
    showToast('未能儲存，請檢查瀏覽器儲存空間後再試。', {
      icon: 'info',
      tone: 'error',
      duration: 6500
    });
    return false;
  }
  state = nextState;
  if (options.focusAfterRender) ui.focusAfterRender = options.focusAfterRender;
  if (channel) {
    try {
      channel.postMessage({ type: 'state-changed' });
    } catch (error) {
      // Other tabs will still pick up the storage event where supported.
    }
  }
  renderAll();
  return true;
}

function reloadFromStorage() {
  try {
    state = repo.load();
    if (!archiveStateIfNeeded()) renderAll();
  } catch (error) {
    showToast('未能讀取最新資料，請重新整理頁面。', { icon: 'info', tone: 'error' });
  }
}

/** Move completed quests older than 30 days into history. Returns true if changed. */
function archiveStateIfNeeded(now = new Date()) {
  const next = archiveOldCompleted(state, now);
  const changed = next.quests.some((quest, index) => {
    const current = state.quests[index];
    return Boolean(current) && Boolean(quest.archived) !== Boolean(current.archived);
  });
  if (!changed) return false;
  return commitState(next);
}

function setupSync() {
  window.addEventListener('storage', (event) => {
    if (event.key === repo.key) reloadFromStorage();
  });
  if ('BroadcastChannel' in window) {
    try {
      channel = new BroadcastChannel(SYNC_CHANNEL);
      channel.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'state-changed') reloadFromStorage();
      });
    } catch (error) {
      channel = null;
    }
  }
}

function renderHeader() {
  const profile = getActiveProfile();
  const now = new Date();
  dom.profileChipAvatar.className = `avatar avatar--${profile.tone === 'jade' ? 'jade' : 'gold'}`;
  dom.profileChipAvatar.textContent = getProfileInitial(profile.name);
  dom.profileChipName.textContent = profile.name;
  dom.profileChip.setAttribute('aria-label', `目前由 ${profile.name} 使用。點擊開啟設定或切換獵人。`);
  dom.greeting.textContent = `${profile.name} 的值勤簡報`;
  dom.todayLabel.textContent = formatTodayLabel(now);
}

function applyFortuneDisplay(fortune, profile) {
  dom.fortuneLevel.textContent = fortune.level;
  dom.fortuneMain.textContent = fortune.line;
  const sign = fortune.signName || (getZodiacSign(profile.birthday) || {}).name || '';
  const lucky = Number.isFinite(Number(fortune.luckyNumber)) ? ` · 幸運數字 ${fortune.luckyNumber}` : '';
  dom.fortuneSub.textContent = `${sign ? `${sign} · ` : ''}宜：${fortune.good} · 忌：${fortune.bad} · 幸運色：${fortune.color} · 方位：${fortune.direction}${lucky}`;
}

function renderDailyBriefing() {
  const now = new Date();
  const profile = getActiveProfile();
  const local = getLocalFortune({ now, profile });
  applyFortuneDisplay(local, profile);
  dom.noticeText.textContent = getDailyNotice(now);

  if (fortuneProvider && fortuneProvider.id !== 'local') {
    const key = `${now.toDateString()}|${profile.id}|${profile.birthday || ''}`;
    if (key !== fortuneRequestKey) {
      fortuneRequestKey = key;
      const seq = ++fortuneRequestSeq;
      resolveDailyFortune({ now, profile }, fortuneProvider)
        .then((result) => {
          if (seq !== fortuneRequestSeq) return;
          if (result && result.source === 'remote') applyFortuneDisplay(result, profile);
        })
        .catch(() => {});
    }
  }
}

async function initFortuneProvider() {
  try {
    const response = await fetch('./fortune-api.json', { cache: 'no-store' });
    if (!response.ok) return;
    const config = await response.json();
    const nextProvider = providerFromConfig(config);
    if (nextProvider && nextProvider !== fortuneProvider) {
      fortuneProvider = nextProvider;
      fortuneRequestKey = '';
      renderDailyBriefing();
    }
  } catch (error) {
    // Local fortune remains the default when the config cannot be loaded.
  }
}

function setWeatherIcon(iconName) {
  dom.weatherIconUse.setAttribute('href', `#icon-${iconName || 'cloud'}`);
}

function applyWeatherDisplay(info) {
  if (!info) {
    setWeatherIcon('cloud');
    dom.weatherMain.textContent = '正在查看天氣…';
    dom.weatherSub.textContent = '出門前記得看看天色。';
    return;
  }
  setWeatherIcon(info.icon);
  dom.weatherMain.textContent = info.main;
  dom.weatherSub.textContent = info.sub;
}

function applyWeatherFallback() {
  setWeatherIcon('cloud');
  dom.weatherMain.textContent = '未能取得即時天氣';
  dom.weatherSub.textContent = '出門前請查看香港天文台。';
}

function readWeatherCache() {
  try {
    const raw = window.localStorage.getItem(WEATHER_STORAGE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (!cached || typeof cached !== 'object') return null;
    if (!Number.isFinite(Number(cached.fetchedAt))) return null;
    if (typeof cached.main !== 'string' || typeof cached.sub !== 'string') return null;
    return { ...cached, fetchedAt: Number(cached.fetchedAt) };
  } catch (error) {
    return null;
  }
}

function writeWeatherCache(info) {
  try {
    window.localStorage.setItem(WEATHER_STORAGE_KEY, JSON.stringify(info));
  } catch (error) {
    // The weather cache is optional.
  }
}

function refreshWeather(force = false) {
  if (weatherLoading) return weatherLoading;
  const now = Date.now();
  if (!weatherInfo) {
    const cached = readWeatherCache();
    if (cached) {
      weatherInfo = cached;
      applyWeatherDisplay(cached);
    }
  }
  if (weatherInfo && !force && now - weatherInfo.fetchedAt < WEATHER_TTL_MS) {
    applyWeatherDisplay(weatherInfo);
    return Promise.resolve();
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (weatherInfo) applyWeatherDisplay(weatherInfo);
    else applyWeatherFallback();
    return Promise.resolve();
  }
  if (typeof fetch !== 'function') {
    applyWeatherFallback();
    return Promise.resolve();
  }
  weatherLoading = (async () => {
    try {
      const response = await fetch(buildWeatherUrl(), { cache: 'no-store' });
      if (!response.ok) throw new Error(`Weather HTTP ${response.status}`);
      const data = await response.json();
      const described = describeWeather(data);
      if (!described) throw new Error('Weather response incomplete');
      weatherInfo = { ...described, fetchedAt: Date.now() };
      writeWeatherCache(weatherInfo);
      applyWeatherDisplay(weatherInfo);
    } catch (error) {
      if (weatherInfo) applyWeatherDisplay(weatherInfo);
      else applyWeatherFallback();
    } finally {
      weatherLoading = null;
    }
  })();
  return weatherLoading;
}

function initGallery() {
  if (dailyGallery) return;
  dailyGallery = new DailyGallery({
    image: dom.dailyGalleryImage,
    caption: dom.dailyGalleryCaption,
    counter: dom.galleryCounter,
    prevButton: dom.galleryPrev,
    nextButton: dom.galleryNext,
    container: dom.dailyGallery
  });
  dailyGallery.init().catch(() => {});
}

function renderHunterStatus() {
  const profile = getActiveProfile();
  const progress = getHunterProgress(state.quests, profile.id, new Date());
  dom.hunterLevel.textContent = String(progress.level);
  dom.hunterName.textContent = profile.name;
  dom.hunterTitle.textContent = progress.title;
  dom.hunterExpText.textContent = `${progress.levelXp} / ${progress.levelSpan}`;
  dom.hunterExpFill.style.width = `${progress.percent}%`;
  dom.hunterExpBar.setAttribute('aria-valuemax', String(progress.levelSpan));
  dom.hunterExpBar.setAttribute('aria-valuenow', String(progress.levelXp));
  dom.hunterExpBar.setAttribute(
    'aria-valuetext',
    `第 ${progress.level} 級，${progress.levelXp} / ${progress.levelSpan} 經驗`
  );
  dom.hunterExpHint.textContent =
    progress.remaining > 0
      ? `再賺 ${progress.remaining} EXP 晉升 Lv.${progress.level + 1}`
      : `已達 Lv.${progress.level}，繼續累積賞金吧`;
  const rewardBalance = getRewardBalance(state, profile.id);
  dom.rewardOpenBalance.textContent = String(rewardBalance);
  dom.rewardOpenBtn.setAttribute('aria-label', `獎勵分 ${rewardBalance}，點擊打開獎勵券`);
  dom.hunterDoneCount.textContent = String(progress.completed);
  dom.hunterComboCount.textContent = String(progress.combo);
  dom.hunterStatus.dataset.level = String(progress.level);

  const hasCombo = progress.combo >= 2;
  dom.comboMeter.hidden = !hasCombo;
  if (hasCombo) {
    dom.comboMeterText.textContent = `${progress.combo}x COMBO!`;
    dom.comboMeter.dataset.count = String(progress.combo);
  } else {
    dom.comboMeter.classList.remove('is-pulsing');
    dom.comboMeter.dataset.count = '0';
  }
  return progress;
}

function syncSoundToggle() {
  const enabled = isSoundEnabled();
  dom.soundToggle.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  dom.soundToggle.setAttribute('aria-label', enabled ? '音效已開啟，點擊靜音' : '音效已靜音，點擊開啟');
  dom.soundToggle.title = enabled ? '音效開關：開啟' : '音效開關：靜音';
  dom.soundToggle.classList.toggle('is-muted', !enabled);
  dom.soundToggleIcon.setAttribute('href', enabled ? '#icon-sound-on' : '#icon-sound-off');
}

function handleSoundToggle() {
  const next = !isSoundEnabled();
  setSoundEnabled(next);
  syncSoundToggle();
  if (next) {
    primeAudio();
    sfx.tick();
  }
  showToast(next ? '音效已開啟' : '音效已靜音', {
    icon: next ? 'sound-on' : 'sound-off',
    duration: 2200
  });
}

function pulseComboMeter() {
  if (!dom.comboMeter || dom.comboMeter.hidden) return;
  dom.comboMeter.classList.remove('is-pulsing');
  void dom.comboMeter.offsetWidth;
  dom.comboMeter.classList.add('is-pulsing');
}

function hideLevelUp() {
  if (levelUpTimer) {
    window.clearTimeout(levelUpTimer);
    levelUpTimer = null;
  }
  dom.levelUpOverlay.hidden = true;
  dom.levelUpOverlay.classList.remove('is-active');
}

function showLevelUp(progress) {
  dom.levelUpText.textContent = `晉升 Lv.${progress.level} · ${progress.title}`;
  dom.levelUpOverlay.hidden = true;
  dom.levelUpOverlay.classList.remove('is-active');
  void dom.levelUpOverlay.offsetWidth;
  dom.levelUpOverlay.hidden = false;
  dom.levelUpOverlay.classList.add('is-active');
  if (levelUpTimer) window.clearTimeout(levelUpTimer);
  levelUpTimer = window.setTimeout(hideLevelUp, prefersReducedMotion() ? 1900 : 2700);
  if (!prefersReducedMotion()) {
    sfx.levelUp();
    if (typeof window.navigator.vibrate === 'function') {
      try {
        window.navigator.vibrate([18, 40, 18, 40, 30]);
      } catch (error) {
        // Haptics are optional.
      }
    }
  }
}

function buildCategoryChip(categoryKey) {
  const category = CATEGORIES[categoryKey] || CATEGORIES.daily;
  const chip = h('span', `category-chip category-chip--${CATEGORIES[categoryKey] ? categoryKey : 'daily'}`);
  chip.append(svgIcon(category.icon), h('span', '', category.label));
  return chip;
}

function buildStars(difficulty) {
  const stars = h('span', 'stars');
  stars.setAttribute('role', 'img');
  stars.setAttribute('aria-label', `難度 ${difficulty} 星`);
  for (let level = 1; level <= 5; level += 1) {
    stars.append(svgIcon('star', `stars__star ${level <= difficulty ? 'is-filled' : 'is-empty'}`));
  }
  return stars;
}

function buildStatusStamp(status) {
  const done = status === 'done';
  const stamp = h('span', `status-stamp status-stamp--${done ? 'done' : 'open'}`, done ? 'CLEAR!' : '待出發');
  stamp.setAttribute('aria-label', done ? '已完成' : '待出發');
  return stamp;
}

function buildFlavoredTitle(quest, tagName = 'h3', className = '') {
  const flavor = getQuestFlavor(quest.category);
  const title = h(tagName, className);
  title.append(
    h('span', 'quest-title__type', `【${flavor.questType}】`),
    h('span', 'quest-title__verb', `${flavor.verb}：`),
    h('span', 'quest-title__name', quest.title)
  );
  return title;
}

function buildMetaLine(iconName, text, extraClass = '') {
  const line = h('div', `meta-line${extraClass ? ` ${extraClass}` : ''}`);
  line.append(svgIcon(iconName), h('span', '', text));
  return line;
}

function buildQuestToggle(quest) {
  const done = quest.status === 'done';
  const archived = quest.archived === true && done;
  const button = h('button', `quest-check${done ? ' is-done' : ''}`);
  button.type = 'button';
  button.dataset.action = 'toggle';
  button.setAttribute(
    'aria-label',
    archived
      ? `把「${quest.title}」重新開啟並移回待出發`
      : done
        ? `把「${quest.title}」改回待出發`
        : `把「${quest.title}」蓋章完成`
  );
  const box = h('span', 'quest-check__box');
  box.setAttribute('aria-hidden', 'true');
  box.append(svgIcon(archived ? 'undo' : 'check'));
  button.append(box, h('span', '', archived ? '重新開啟' : done ? '已達成' : '蓋章完成'));
  return button;
}

function buildQuestCard(quest, index = 0) {
  const done = quest.status === 'done';
  const archived = quest.archived === true && done;
  const card = h(
    'article',
    `quest-card${done ? ' quest-card--done' : ''}${archived ? ' quest-card--archived' : ''}`
  );
  card.dataset.questId = quest.id;
  card.tabIndex = 0;
  card.style.setProperty('--tilt', `${CARD_TILTS[index % CARD_TILTS.length]}deg`);

  const pin = h('span', 'quest-card__pin');
  pin.setAttribute('aria-hidden', 'true');
  card.append(pin);

  const top = h('div', 'quest-card__top');
  if (archived) {
    top.append(h('span', 'archive-chip', '歷史'), buildCategoryChip(quest.category), buildStars(quest.difficulty), buildStatusStamp(quest.status));
  } else {
    const dragHandle = h('button', 'quest-drag-handle');
    dragHandle.type = 'button';
    dragHandle.dataset.dragHandle = 'true';
    dragHandle.setAttribute('aria-label', `拖曳或按方向鍵調整「${quest.title}」的次序`);
    dragHandle.title = '按住拖曳，或用方向鍵移動';
    dragHandle.append(svgIcon('grip'));
    top.append(dragHandle, buildCategoryChip(quest.category), buildStars(quest.difficulty), buildStatusStamp(quest.status));
  }
  card.append(top);

  card.append(buildFlavoredTitle(quest, 'h3', 'quest-card__title'));
  if (quest.notes) card.append(h('p', 'quest-card__notes', quest.notes));

  const meta = h('div', 'quest-card__meta');
  meta.append(buildMetaLine('pin', quest.location.name));
  if (quest.scheduledAt) meta.append(buildMetaLine('clock', formatScheduled(quest.scheduledAt)));
  if (archived) meta.append(buildMetaLine('check', `達成於 ${formatDate(quest.completedAt)} · 已收進歷史`));
  card.append(meta);

  const footer = h('footer', 'quest-card__footer');
  const creator = getProfile(quest.createdBy);
  const byline = h('span', 'byline');
  byline.append(
    avatar(getProfileInitial(creator ? creator.name : ''), creator && creator.tone === 'jade' ? 'jade' : 'gold')
  );
  if (creator) {
    const text = h('span');
    text.append(document.createTextNode('由 '), h('b', '', creator.name), document.createTextNode(' 張貼'));
    byline.append(text);
  } else {
    byline.append(h('span', '', '由未知獵人張貼'));
  }
  footer.append(byline, buildQuestToggle(quest));
  card.append(footer);

  return card;
}

function findQuestCard(id) {
  return Array.from(dom.questGrid.querySelectorAll('.quest-card')).find((card) => card.dataset.questId === id) || null;
}

function renderQuests() {
  const now = new Date();
  const activeQuests = getActiveQuests(state.quests);
  const archivedQuests = getArchivedQuests(state.quests);
  const stats = getQuestStats(activeQuests);
  dom.progressPercent.textContent = `${stats.percent}%`;
  dom.progressRing.style.setProperty('--p', String(stats.percent));
  dom.progressRing.setAttribute('aria-label', `委託完成度 ${stats.percent}%`);
  dom.statOpen.textContent = String(stats.open);
  dom.statDone.textContent = String(stats.done);
  dom.statTotal.textContent = String(stats.total);

  if (stats.total === 0) {
    dom.progressCaption.textContent =
      archivedQuests.length > 0
        ? `目前未有新委託，歷史收起了 ${archivedQuests.length} 項達成紀錄。`
        : '未有委託，貼上第一張委託吧。';
  } else if (stats.percent === 100) {
    dom.progressCaption.textContent = '全部委託達成，今晚好好慶祝！';
  } else {
    dom.progressCaption.textContent = `已完成 ${stats.done} 項，仲有 ${stats.open} 項等緊你們。`;
  }

  if (!Number.isInteger(ui.listLimit) || ui.listLimit < QUEST_PAGE_SIZE) ui.listLimit = QUEST_PAGE_SIZE;
  const filterCounts = {
    all: activeQuests.length,
    open: stats.open,
    done: stats.done,
    archived: archivedQuests.length
  };
  $$('[data-filter-count]', dom.filterTabs).forEach((element) => {
    const key = element.dataset.filterCount;
    element.textContent = String(filterCounts[key] === undefined ? 0 : filterCounts[key]);
  });
  setPressed($$('.filter-tab', dom.filterTabs), 'filter', ui.filter);
  $$('.filter-tab', dom.filterTabs).forEach((button) => {
    if (button.dataset.filter === ui.filter) button.setAttribute('aria-pressed', 'true');
  });

  const filtered = filterQuests(state.quests, ui.filter);
  const ordered =
    ui.filter === 'archived'
      ? filtered
          .slice()
          .sort((a, b) => new Date(b.completedAt || 0).getTime() - new Date(a.completedAt || 0).getTime())
      : sortQuests(filtered);
  const visible = ordered.slice(0, ui.listLimit);
  const remaining = Math.max(0, ordered.length - visible.length);
  dom.questGrid.replaceChildren();

  if (visible.length === 0) {
    dom.questGrid.hidden = true;
    dom.emptyState.hidden = false;
    let action = 'new';
    let actionLabel = '張貼新委託';

    if (ui.filter === 'archived') {
      dom.emptyTitle.textContent = '歷史還沒有紀錄';
      dom.emptyText.textContent = '完成超過 30 天的委託會自動收進這裡。';
      action = 'all';
      actionLabel = '返回目前委託';
    } else if (activeQuests.length === 0 && archivedQuests.length > 0) {
      dom.emptyTitle.textContent = '目前未有新委託';
      dom.emptyText.textContent = '過往達成的委託已收進「歷史」，可以再貼一張新委託。';
      action = 'new';
      actionLabel = '張貼新委託';
    } else if (activeQuests.length === 0) {
      dom.emptyTitle.textContent = '委託板還空空如也';
      dom.emptyText.textContent = '把第一個想一起去的地方寫成委託，讓日常變成冒險。';
      action = 'new';
      actionLabel = '張貼第一個委託';
    } else if (ui.filter === 'open') {
      dom.emptyTitle.textContent = '所有委託都達成了！';
      dom.emptyText.textContent = '好好慶祝一下，或者再貼一張新委託。';
      action = 'new';
      actionLabel = '張貼新委託';
    } else if (ui.filter === 'done') {
      dom.emptyTitle.textContent = '還沒有達成的委託';
      dom.emptyText.textContent = '完成委託後，它會蓋上印章出現在這裡。';
      action = 'open';
      actionLabel = '查看待出發';
    } else {
      dom.emptyTitle.textContent = '這個篩選下沒有委託';
      dom.emptyText.textContent = '切換其他篩選，或貼上一張新委託。';
      action = 'all';
      actionLabel = '查看全部委託';
    }
    dom.emptyAction.hidden = false;
    dom.emptyAction.dataset.emptyAction = action;
    dom.emptyAction.textContent = actionLabel;
    dom.loadMoreBtn.hidden = true;
  } else {
    dom.emptyState.hidden = true;
    dom.questGrid.hidden = false;
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < visible.length; index += 1) {
      const quest = visible[index];
      const card = buildQuestCard(quest, index);
      if (ui.highlightId === quest.id) card.classList.add('is-new');
      fragment.append(card);
    }
    dom.questGrid.append(fragment);
    dom.loadMoreBtn.hidden = remaining === 0;
    if (remaining > 0) {
      dom.loadMoreBtn.textContent = `再顯示 ${Math.min(QUEST_PAGE_SIZE, remaining)} 張（尚餘 ${remaining} 張）`;
    }
  }

  ui.highlightId = null;

  // Keep the initial hero date fresh when a tab is restored after midnight.
  dom.todayLabel.textContent = formatTodayLabel(now);
}

function renderMapPreview(visibleQuests) {
  dom.mapPreview.replaceChildren();
  const quest = visibleQuests.find((item) => item.id === ui.selectedMapId) || null;

  if (!quest) {
    const empty = h('div', 'map-preview__empty');
    empty.append(svgIcon('compass'));
    empty.append(h('h2', '', '揀一個目的地'));
    empty.append(h('p', '', '點選地圖上的圖釘，查看委託詳情及蓋章達成。'));
    dom.mapPreview.append(empty);
    return;
  }

  const done = quest.status === 'done';
  const preview = h('div', 'map-preview');
  const top = h('div', 'map-preview__top');
  top.append(buildCategoryChip(quest.category), buildStars(quest.difficulty), buildStatusStamp(quest.status));
  preview.append(top);

  const previewTitle = buildFlavoredTitle(quest, 'h2', `map-preview__title${done ? ' map-preview__title--done' : ''}`);
  preview.append(previewTitle);
  preview.append(h('p', 'map-preview__notes', quest.notes || '沒有委託備註。'));

  const meta = h('div', 'map-preview__meta');
  meta.append(buildMetaLine('pin', quest.location.name, 'meta-line--light'));
  if (quest.scheduledAt) meta.append(buildMetaLine('clock', formatScheduled(quest.scheduledAt), 'meta-line--light'));
  preview.append(meta);

  const creator = getProfile(quest.createdBy);
  const byline = h('div', 'map-preview__byline');
  byline.append(avatar(getProfileInitial(creator ? creator.name : ''), creator && creator.tone === 'jade' ? 'jade' : 'gold', 'avatar--sm'));
  if (creator) {
    const text = h('span');
    text.append(document.createTextNode('由 '), h('b', '', creator.name), document.createTextNode(' 張貼'));
    byline.append(text);
  }
  preview.append(byline);

  const actions = h('div', 'map-preview__actions');
  const toggle = h('button', `btn btn--sm ${done ? 'btn--outline-light' : 'btn--primary'}`);
  toggle.type = 'button';
  toggle.dataset.mapAction = 'toggle';
  toggle.append(svgIcon(done ? 'undo' : 'check'), document.createTextNode(done ? '改回待出發' : '蓋章完成'));
  const detail = h('button', 'btn btn--sm btn--outline-light');
  detail.type = 'button';
  detail.dataset.mapAction = 'detail';
  detail.append(document.createTextNode('委託詳情'), svgIcon('chevron-right'));
  actions.append(toggle, detail);
  preview.append(actions);

  dom.mapPreview.append(preview);
}

function renderMapView(options = {}) {
  const activeQuests = getActiveQuests(state.quests);
  const stats = getQuestStats(activeQuests);
  const mapCounts = { all: stats.total, open: stats.open, done: stats.done };
  $$('[data-map-count]', dom.mapFilter).forEach((element) => {
    const key = element.dataset.mapCount;
    element.textContent = String(mapCounts[key] === undefined ? 0 : mapCounts[key]);
  });
  setPressed($$('.map-filter', dom.mapFilter), 'mapFilter', ui.mapFilter);

  const visible = getMapVisibleQuests();
  if (!visible.some((quest) => quest.id === ui.selectedMapId)) {
    const preferred = visible.find((quest) => quest.status === 'open') || visible[0];
    ui.selectedMapId = preferred ? preferred.id : null;
  }

  if (ui.mapUnavailable) {
    dom.mapEmptyTitle.textContent = '地圖未能載入';
    dom.mapEmptyText.textContent = '地圖圖層未能啟動，請重新整理頁面再試。';
    dom.mapEmptyAdd.hidden = true;
    dom.mapEmpty.hidden = false;
  } else if (visible.length === 0) {
    dom.mapEmpty.hidden = false;
    dom.mapEmptyAdd.hidden = activeQuests.length !== 0;
    if (activeQuests.length === 0) {
      dom.mapEmptyTitle.textContent = '未有委託標記';
      dom.mapEmptyText.textContent = '張貼委託時在地圖上釘選出沒地點，圖釘就會出現在這裡。';
    } else {
      dom.mapEmptyTitle.textContent = '這個篩選下沒有委託';
      dom.mapEmptyText.textContent = '切換上方篩選，或者張貼一張新委託。';
    }
  } else {
    dom.mapEmpty.hidden = true;
  }

  dom.mapFitBtn.hidden = ui.mapUnavailable || visible.length === 0;
  renderMapPreview(visible);

  if (mainMapController && !ui.mapUnavailable) {
    mainMapController.setQuests(visible, {
      selectedId: ui.selectedMapId,
      fit: Boolean(options.fit),
      focusId: options.focusId || null
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Quest detail                                                               */
/* -------------------------------------------------------------------------- */

function infoRow(iconName, label, value, options = {}) {
  const row = h('div', 'info-row');
  const iconWrap = h('span', 'info-row__icon');
  iconWrap.setAttribute('aria-hidden', 'true');
  iconWrap.append(svgIcon(iconName));
  const body = h('span', 'info-row__body');
  body.append(h('span', 'info-row__label', label), h('span', 'info-row__value', value));
  row.append(iconWrap, body);
  if (options.action && options.actionLabel) {
    const link = h('button', 'info-row__link');
    link.type = 'button';
    link.dataset[options.action] = 'true';
    link.append(document.createTextNode(options.actionLabel), svgIcon(options.chevron || 'chevron-right'));
    row.append(link);
  }
  return row;
}

function renderDetail() {
  const quest = ui.detailId ? getQuestById(state, ui.detailId) : null;
  if (!quest) return;
  const done = quest.status === 'done';
  const archived = quest.archived === true && done;
  dom.detailContent.replaceChildren();
  dom.detailContent.className = `detail${done ? ' detail--done' : ''}`;

  const top = h('div', 'detail__top');
  top.append(buildCategoryChip(quest.category), buildStars(quest.difficulty), buildStatusStamp(quest.status));
  dom.detailContent.append(top);

  const title = buildFlavoredTitle(quest, 'h2', 'detail__title');
  title.id = 'detailTitle';
  dom.detailContent.append(title);

  dom.detailContent.append(
    h('p', `detail__notes${quest.notes ? '' : ' detail__notes--empty'}`, quest.notes || '沒有委託備註。')
  );

  const meta = h('div', 'detail__meta');
  meta.append(
    infoRow(
      'pin',
      '出沒地點',
      quest.location.name,
      archived ? {} : { action: 'detailMap', actionLabel: '地圖', chevron: 'chevron-right' }
    )
  );
  if (quest.scheduledAt) {
    meta.append(infoRow('clock', '出發時間', formatFullScheduled(quest.scheduledAt)));
  }
  meta.append(infoRow('compass', '委託難度', `${quest.difficulty} 星 · ${(DIFFICULTY_LABELS[quest.difficulty] || '').split(' · ')[1] || ''}`));
  dom.detailContent.append(meta);

  const byline = h('div', 'detail__byline');
  byline.append(avatar(getProfileInitial(profileName(quest.createdBy)), profileTone(quest.createdBy), 'avatar--sm'));
  const bylineText = h('span');
  bylineText.append(
    document.createTextNode('由 '),
    h('b', '', profileName(quest.createdBy)),
    document.createTextNode(` 張貼 · ${formatDate(quest.createdAt)}`)
  );
  byline.append(bylineText);
  if (done && quest.completedBy) {
    byline.append(
      avatar(getProfileInitial(profileName(quest.completedBy)), profileTone(quest.completedBy), 'avatar--sm')
    );
    const completedText = h('span');
    completedText.append(
      document.createTextNode('由 '),
      h('b', '', profileName(quest.completedBy)),
      document.createTextNode(` 達成 · ${formatDate(quest.completedAt)}`)
    );
    byline.append(completedText);
  }
  if (archived) byline.append(h('span', 'sample-tag archive-tag', '歷史紀錄'));
  if (quest.isSample) byline.append(h('span', 'sample-tag', '範例委託'));
  dom.detailContent.append(byline);

  const actions = h('div', 'detail__actions');
  const toggle = h('button', `btn ${done && !archived ? 'btn--jade' : 'btn--primary'}`);
  toggle.type = 'button';
  toggle.dataset.detailToggle = 'true';
  toggle.setAttribute(
    'aria-label',
    archived ? '把委託重新開啟並移回待出發' : done ? '把委託改回待出發' : '把委託蓋章完成'
  );
  toggle.append(
    svgIcon(done ? 'undo' : 'check'),
    document.createTextNode(archived ? '重新開啟 · 移回待出發' : done ? '已達成 · 改回待出發' : '蓋章完成')
  );

  const edit = h('button', 'icon-button');
  edit.type = 'button';
  edit.dataset.detailEdit = 'true';
  edit.setAttribute('aria-label', '編輯委託');
  edit.append(svgIcon('edit'));
  const remove = h('button', 'icon-button');
  remove.type = 'button';
  remove.dataset.detailDelete = 'true';
  remove.setAttribute('aria-label', '刪除委託');
  remove.append(svgIcon('trash'));
  actions.append(toggle, edit, remove);
  dom.detailContent.append(actions);
}

function openDetail(id) {
  const quest = getQuestById(state, id);
  if (!quest) return;
  sfx.paper();
  ui.detailId = id;
  renderDetail();
  openModal(dom.detailSheet, {
    initialFocus: dom.detailSheet.querySelector('.sheet__close--floating') || dom.detailSheet
  });
}

/* -------------------------------------------------------------------------- */
/* Map picker + form                                                          */
/* -------------------------------------------------------------------------- */

function ensureMainMap() {
  if (mainMapController || ui.mapUnavailable) return;
  const controller = new GuildMap(dom.mainMap, {
    onSelect: handleMapSelect,
    noticeEl: dom.mapNotice
  });
  if (!controller.init()) {
    ui.mapUnavailable = true;
    mainMapController = null;
    return;
  }
  mainMapController = controller;
}

function switchView(view, options = {}) {
  const nextView = view === 'map' ? 'map' : 'quests';
  ui.view = nextView;
  dom.viewQuests.hidden = nextView !== 'quests';
  dom.viewMap.hidden = nextView !== 'map';
  dom.navItems.forEach((button) => {
    const active = button.dataset.view === nextView;
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });

  if (nextView === 'map') {
    ensureMainMap();
    if (mainMapController) mainMapController.invalidate();
    renderMapView({ fit: Boolean(options.fit) && !options.focusId, focusId: options.focusId || null });
    window.requestAnimationFrame(() => {
      if (!mainMapController) return;
      mainMapController.invalidate();
      if (options.focusId) mainMapController.focusQuest(options.focusId);
    });
  } else {
    renderQuests();
  }

  if (options.scroll !== false && modalStack.length === 0) {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }
}

function handleMapSelect(id) {
  const visible = getMapVisibleQuests();
  if (!visible.some((quest) => quest.id === id)) return;
  ui.selectedMapId = id;
  renderMapView();
  if (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 979px)').matches) {
    window.requestAnimationFrame(() => {
      try {
        dom.mapPreview.scrollIntoView({
          block: 'nearest',
          behavior: prefersReducedMotion() ? 'auto' : 'smooth'
        });
      } catch (error) {
        // Older browsers without scroll options still render the preview.
      }
    });
  }
}

function initMapPicker() {
  mapPickerController = new MapPicker(dom.mapPickerSheet);
}

function clearFormErrors() {
  [
    dom.titleError,
    dom.categoryError,
    dom.difficultyError,
    dom.locationError,
    dom.whenError,
    dom.notesError,
    dom.publisherError
  ].forEach((element) => {
    element.textContent = '';
  });
  dom.titleField.classList.remove('is-invalid');
  dom.locationField.classList.remove('is-invalid');
  [dom.categoryGroup, dom.difficultyGroup, dom.questWhen, dom.questNotes, dom.publisherGroup].forEach((element) => {
    const field = element.closest('.field');
    if (field) field.classList.remove('is-invalid');
    element.removeAttribute('aria-invalid');
  });
  [dom.questTitle, dom.locationName, dom.pickLocationBtn].forEach((element) => element.removeAttribute('aria-invalid'));
  dom.formGeneralError.hidden = true;
  dom.formGeneralError.textContent = '';
}

function clearFormError(key) {
  if (key === 'title') {
    dom.titleError.textContent = '';
    dom.titleField.classList.remove('is-invalid');
    dom.questTitle.removeAttribute('aria-invalid');
  } else if (key === 'category') {
    dom.categoryError.textContent = '';
    const field = dom.categoryGroup.closest('.field');
    if (field) field.classList.remove('is-invalid');
    dom.categoryGroup.removeAttribute('aria-invalid');
  } else if (key === 'difficulty') {
    dom.difficultyError.textContent = '';
    const field = dom.difficultyGroup.closest('.field');
    if (field) field.classList.remove('is-invalid');
    dom.difficultyGroup.removeAttribute('aria-invalid');
  } else if (key === 'location') {
    dom.locationError.textContent = '';
    dom.locationField.classList.remove('is-invalid');
    dom.locationName.removeAttribute('aria-invalid');
    dom.pickLocationBtn.removeAttribute('aria-invalid');
  } else if (key === 'when') {
    dom.whenError.textContent = '';
    const field = dom.questWhen.closest('.field');
    if (field) field.classList.remove('is-invalid');
    dom.questWhen.removeAttribute('aria-invalid');
  } else if (key === 'notes') {
    dom.notesError.textContent = '';
    const field = dom.questNotes.closest('.field');
    if (field) field.classList.remove('is-invalid');
    dom.questNotes.removeAttribute('aria-invalid');
  } else if (key === 'publisher') {
    dom.publisherError.textContent = '';
    dom.publisherField.classList.remove('is-invalid');
    dom.publisherGroup.removeAttribute('aria-invalid');
  }
}

function applyFormErrors(errors) {
  clearFormErrors();
  if (errors.title) {
    dom.titleError.textContent = errors.title;
    dom.titleField.classList.add('is-invalid');
    dom.questTitle.setAttribute('aria-invalid', 'true');
  }
  if (errors.category) {
    dom.categoryError.textContent = errors.category;
    const field = dom.categoryGroup.closest('.field');
    if (field) field.classList.add('is-invalid');
    dom.categoryGroup.setAttribute('aria-invalid', 'true');
  }
  if (errors.difficulty) {
    dom.difficultyError.textContent = errors.difficulty;
    const field = dom.difficultyGroup.closest('.field');
    if (field) field.classList.add('is-invalid');
    dom.difficultyGroup.setAttribute('aria-invalid', 'true');
  }
  if (errors.locationName || errors.locationCoords) {
    dom.locationError.textContent = [errors.locationName, errors.locationCoords].filter(Boolean).join('；');
    dom.locationField.classList.add('is-invalid');
    if (errors.locationName) dom.locationName.setAttribute('aria-invalid', 'true');
    if (errors.locationCoords) dom.pickLocationBtn.setAttribute('aria-invalid', 'true');
  }
  if (errors.scheduledAt) {
    dom.whenError.textContent = errors.scheduledAt;
    const field = dom.questWhen.closest('.field');
    if (field) field.classList.add('is-invalid');
    dom.questWhen.setAttribute('aria-invalid', 'true');
  }
  if (errors.notes) {
    dom.notesError.textContent = errors.notes;
    const field = dom.questNotes.closest('.field');
    if (field) field.classList.add('is-invalid');
    dom.questNotes.setAttribute('aria-invalid', 'true');
  }
  if (errors.createdBy) {
    dom.publisherError.textContent = errors.createdBy;
    dom.publisherField.classList.add('is-invalid');
    dom.publisherGroup.setAttribute('aria-invalid', 'true');
  }
  if (errors.general) {
    dom.formGeneralError.textContent = errors.general;
    dom.formGeneralError.hidden = false;
  }
}

function focusFirstFormError(errors) {
  if (errors.title) {
    dom.questTitle.focus();
  } else if (errors.category) {
    const first = $('.option-chip', dom.categoryGroup);
    if (first) first.focus();
  } else if (errors.difficulty) {
    const first = $('.star-btn', dom.difficultyGroup);
    if (first) first.focus();
  } else if (errors.locationName) {
    dom.locationName.focus();
  } else if (errors.locationCoords) {
    dom.pickLocationBtn.focus();
  } else if (errors.scheduledAt) {
    dom.questWhen.focus();
  } else if (errors.notes) {
    dom.questNotes.focus();
  } else if (errors.createdBy) {
    const first = $('.profile-choice', dom.publisherGroup);
    if (first) first.focus();
  }
}

function syncFormCounts() {
  dom.titleCount.textContent = `${dom.questTitle.value.length} / 40`;
  dom.notesCount.textContent = `${dom.questNotes.value.length} / 200`;
}

function syncCategoryUi() {
  if (!ui.form) return;
  setPressed($$('[data-category]', dom.categoryGroup), 'category', ui.form.category);
}

function syncDifficultyUi() {
  if (!ui.form) return;
  $$('[data-difficulty]', dom.difficultyGroup).forEach((button) => {
    const level = Number(button.dataset.difficulty);
    const selected = level === ui.form.difficulty;
    button.classList.toggle('is-on', level <= ui.form.difficulty);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
  dom.difficultyLabel.textContent = DIFFICULTY_LABELS[ui.form.difficulty] || '';
}

function renderPublisherChoices() {
  dom.publisherGroup.replaceChildren();
  for (const profile of state.settings.profiles) {
    const button = h('button', 'profile-choice');
    button.type = 'button';
    button.dataset.publisher = profile.id;
    button.setAttribute('aria-pressed', 'false');
    button.append(avatar(getProfileInitial(profile.name), profile.tone, 'avatar--sm'), h('span', '', profile.name));
    dom.publisherGroup.append(button);
  }
}

function syncPublisherUi() {
  if (!ui.form) return;
  $$('[data-publisher]', dom.publisherGroup).forEach((button) => {
    const active = button.dataset.publisher === ui.form.publisherId;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function syncLocationUi() {
  if (!ui.form) return;
  const hasLocation = Number.isFinite(ui.form.lat) && Number.isFinite(ui.form.lng);
  dom.pickLocationBtn.classList.toggle('is-set', hasLocation);
  dom.locationBtnTitle.textContent = hasLocation ? '已釘選位置' : '在地圖上釘選位置';
  dom.locationStatus.textContent = hasLocation
    ? `${Number(ui.form.lat).toFixed(5)}, ${Number(ui.form.lng).toFixed(5)} · 點擊可修改`
    : '尚未釘選出沒地點';
}

function resetFormForOpen(quest = null) {
  dom.questForm.reset();
  dom.questTitle.value = quest ? quest.title : '';
  dom.locationName.value = quest ? quest.location.name : '';
  dom.questWhen.value = quest ? toLocalDateTimeInput(quest.scheduledAt) : '';
  dom.questNotes.value = quest ? quest.notes : '';
  ui.form = {
    editingId: quest ? quest.id : null,
    category: quest ? quest.category : 'food',
    difficulty: quest ? quest.difficulty : 2,
    publisherId: quest ? quest.createdBy : state.settings.activeProfileId,
    lat: quest ? quest.location.lat : null,
    lng: quest ? quest.location.lng : null
  };

  clearFormErrors();
  aiRequestSeq += 1;
  setAiBusy(false);
  setAiStatus(
    quest
      ? 'AI 續寫可以幫你重寫名稱、難度同備註；完成後請再檢查一次。'
      : '只寫「買菜」都可以，AI 會補成完整委託（需要 DeepSeek API）。'
  );
  dom.titleField.classList.remove('is-ai-filled');
  syncFormCounts();
  renderPublisherChoices();
  syncCategoryUi();
  syncDifficultyUi();
  syncPublisherUi();
  syncLocationUi();

  if (quest) {
    dom.formKicker.textContent = '修改委託';
    dom.formHeading.textContent = '修改委託';
    setButtonContent(dom.formSubmitBtn, 'check', '儲存修改');
    dom.publisherLabel.textContent = '張貼人';
    dom.publisherGroup.hidden = true;
    dom.publisherEditNote.hidden = false;
    dom.publisherEditNote.textContent = `由 ${profileName(quest.createdBy)} 張貼；修改內容不會改變張貼人。`;
  } else {
    dom.formKicker.textContent = '新委託';
    dom.formHeading.textContent = '張貼新委託';
    setButtonContent(dom.formSubmitBtn, 'check', '張貼委託');
    dom.publisherLabel.textContent = '由哪位獵人張貼？';
    dom.publisherGroup.hidden = false;
    dom.publisherEditNote.hidden = true;
    dom.publisherEditNote.textContent = '';
  }
  dom.formSubmitBtn.disabled = false;
}

function setAiStatus(message, tone = '') {
  dom.aiContinueStatus.textContent = message;
  dom.aiContinueStatus.classList.toggle('is-error', tone === 'error');
  dom.aiContinueStatus.classList.toggle('is-ok', tone === 'ok');
}

function setAiBusy(busy) {
  aiBusy = Boolean(busy);
  dom.aiContinueBtn.disabled = aiBusy;
  dom.aiContinueBtn.classList.toggle('is-busy', aiBusy);
  dom.aiContinueLabel.textContent = aiBusy ? '續寫中…' : 'AI 續寫';
  dom.aiContinueBtn.setAttribute('aria-busy', aiBusy ? 'true' : 'false');
}

async function handleAiContinue() {
  if (!ui.form || aiBusy) return;
  const title = dom.questTitle.value.trim();
  if (!title) {
    setAiStatus('先寫幾個字，例如：買菜', 'error');
    dom.questTitle.focus();
    return;
  }
  const formRef = ui.form;
  const seq = ++aiRequestSeq;
  setAiBusy(true);
  setAiStatus('公會文書正在整理委託…');
  try {
    const result = await requestQuestContinuation({
      title,
      category: formRef.category,
      difficulty: formRef.difficulty,
      notes: dom.questNotes.value
    });
    if (seq !== aiRequestSeq || ui.form !== formRef || dom.formSheet.hidden) return;
    dom.questTitle.value = result.title;
    formRef.category = result.category;
    formRef.difficulty = result.difficulty;
    dom.questNotes.value = result.notes;
    clearFormError('title');
    clearFormError('category');
    clearFormError('difficulty');
    clearFormError('notes');
    syncFormCounts();
    syncCategoryUi();
    syncDifficultyUi();
    dom.titleField.classList.remove('is-ai-filled');
    void dom.titleField.offsetWidth;
    dom.titleField.classList.add('is-ai-filled');
    setAiStatus('已續寫，請檢查內容，再釘選出沒地點就可以張貼。', 'ok');
    sfx.unlock();
  } catch (error) {
    if (seq !== aiRequestSeq) return;
    setAiStatus(describeAiError(error), 'error');
  } finally {
    if (seq === aiRequestSeq) setAiBusy(false);
  }
}

function openNewForm(options = {}) {
  if (!options.silent) sfx.paper();
  resetFormForOpen(null);
  openModal(dom.formSheet, { initialFocus: dom.questTitle });
}

function openEditForm(quest) {
  sfx.paper();
  resetFormForOpen(quest);
  openModal(dom.formSheet, { initialFocus: dom.questTitle });
}

function openLocationPicker() {
  if (!ui.form) return;
  const hasLocation = Number.isFinite(ui.form.lat) && Number.isFinite(ui.form.lng);
  let center = null;
  let zoom = 11;

  if (!hasLocation) {
    const firstQuest = getMapVisibleQuests()[0] || sortQuests(getActiveQuests(state.quests))[0] || null;
    if (firstQuest) {
      center = { lat: firstQuest.location.lat, lng: firstQuest.location.lng };
      zoom = 13;
    } else if (mainMapController) {
      center = mainMapController.getCenter();
      zoom = 12;
    }
  }

  openModal(dom.pickerSheet, { initialFocus: dom.pickerSheet });
  if (mapPickerController) {
    mapPickerController.open({
      lat: hasLocation ? ui.form.lat : null,
      lng: hasLocation ? ui.form.lng : null,
      center,
      zoom: hasLocation ? 15 : zoom
    });
    window.requestAnimationFrame(() => mapPickerController.invalidate());
  }
}

function confirmLocationPicker() {
  const value = mapPickerController ? mapPickerController.getValue() : null;
  if (!value || !ui.form) return;
  ui.form.lat = value.lat;
  ui.form.lng = value.lng;
  if (value.name && !dom.locationName.value.trim()) {
    dom.locationName.value = value.name;
  }
  clearFormError('location');
  syncLocationUi();
  closeTopModal();
  window.requestAnimationFrame(() => {
    if (!isOpen(dom.formSheet)) return;
    if (!dom.locationName.value.trim()) {
      dom.locationName.focus({ preventScroll: true });
    } else {
      dom.pickLocationBtn.focus({ preventScroll: true });
    }
  });
}

function handleQuestSubmit(event) {
  event.preventDefault();
  if (!ui.form) return;

  let scheduledAt = null;
  const rawWhen = dom.questWhen.value.trim();
  if (rawWhen) {
    const parsed = new Date(rawWhen);
    scheduledAt = Number.isNaN(parsed.getTime()) ? 'invalid' : parsed.toISOString();
  }

  const draft = {
    title: dom.questTitle.value,
    category: ui.form.category,
    difficulty: ui.form.difficulty,
    notes: dom.questNotes.value,
    location: { name: dom.locationName.value, lat: ui.form.lat, lng: ui.form.lng },
    scheduledAt
  };
  const validation = validateQuestDraft(draft);
  const errors = { ...validation.errors };
  if (!ui.form.editingId && !getProfile(ui.form.publisherId)) {
    errors.createdBy = '請選擇張貼人';
  }
  if (Object.keys(errors).length > 0) {
    applyFormErrors(errors);
    focusFirstFormError(errors);
    return;
  }
  applyFormErrors({});

  const editingId = ui.form.editingId;
  let nextState;
  try {
    if (editingId) {
      nextState = updateQuest(state, editingId, validation.value, { now: new Date() });
    } else {
      nextState = createQuest(state, validation.value, {
        createdBy: ui.form.publisherId,
        now: new Date()
      });
    }
  } catch (error) {
    if (error && error.code === 'QUEST_NOT_FOUND') {
      dom.formGeneralError.textContent = '這項委託已被刪除，未能儲存今次修改。';
      dom.formGeneralError.hidden = false;
    } else if (error && error.code === 'QUEST_INVALID') {
      applyFormErrors(error.errors || {});
      dom.formGeneralError.textContent = '未能儲存，請檢查填寫的資料。';
      dom.formGeneralError.hidden = false;
    } else {
      dom.formGeneralError.textContent = '未能儲存委託，請稍後再試。';
      dom.formGeneralError.hidden = false;
    }
    return;
  }

  const savedTitle = validation.value.title;
  const newId = editingId || nextState.quests[0].id;
  if (!commitState(nextState)) {
    dom.formGeneralError.textContent = '未能儲存委託，請檢查瀏覽器是否仍有可用空間。';
    dom.formGeneralError.hidden = false;
    return;
  }

  closeModal(dom.formSheet);

  if (editingId) {
    sfx.paper();
    openDetail(newId);
    showToast('委託已更新', { icon: 'check' });
    return;
  }

  sfx.unlock();
  ui.filter = 'all';
  ui.listLimit = QUEST_PAGE_SIZE;
  ui.highlightId = newId;
  if (ui.view !== 'quests') {
    switchView('quests', { scroll: false });
  } else {
    renderQuests();
  }
  window.requestAnimationFrame(() => {
    const card = findQuestCard(newId);
    if (!card) return;
    try {
      card.scrollIntoView({
        block: 'center',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth'
      });
    } catch (error) {
      // Keep the current scroll position if smooth scrolling is unsupported.
    }
  });
  showToast(`已張貼「${savedTitle}」`, { icon: 'check' });
}

/* -------------------------------------------------------------------------- */
/* Quest actions                                                              */
/* -------------------------------------------------------------------------- */

function createCompletionSeal() {
  const seal = h('span', 'completion-seal');
  seal.setAttribute('aria-hidden', 'true');
  const ring = h('span', 'completion-seal__ring');
  ring.append(
    h('span', 'completion-seal__top', '委託達成'),
    h('strong', 'completion-seal__word', '完成'),
    h('span', 'completion-seal__bottom', 'QUEST CLEAR')
  );
  seal.append(ring);
  return seal;
}

function createSealParticles() {
  const burst = h('span', 'seal-burst');
  burst.setAttribute('aria-hidden', 'true');
  const colors = ['var(--seal)', 'var(--seal-deep)', 'var(--gold-400)', 'var(--gold-500)'];
  for (let index = 0; index < SEAL_PARTICLE_COUNT; index += 1) {
    const particle = h('i', 'seal-particle');
    const angle = (360 / SEAL_PARTICLE_COUNT) * index + (Math.random() * 16 - 8);
    const distance = 44 + Math.random() * 52;
    const size = 4 + Math.random() * 5;
    particle.style.setProperty('--a', `${angle}deg`);
    particle.style.setProperty('--d', `${distance}px`);
    particle.style.setProperty('--s', `${size}px`);
    particle.style.setProperty('--delay', `${Math.random() * 0.07}s`);
    particle.style.setProperty('--c', colors[index % colors.length]);
    burst.append(particle);
  }
  return burst;
}

function playCardCompletion(card) {
  if (prefersReducedMotion()) return;
  card.classList.add('is-completing');
  const impact = h('span', 'seal-impact', '砰！');
  impact.setAttribute('aria-hidden', 'true');
  card.append(createCompletionSeal(), createSealParticles(), impact);
  window.setTimeout(() => {
    card.classList.remove('is-completing');
    card.querySelectorAll('.completion-seal, .seal-burst, .seal-impact').forEach((node) => node.remove());
  }, 1850);
}

function playGlobalCompletion(originRect) {
  if (prefersReducedMotion()) return;
  const centerX = originRect ? originRect.left + originRect.width / 2 : window.innerWidth / 2;
  const centerY = originRect ? originRect.top + originRect.height / 2 : window.innerHeight / 2;
  const stage = h('div', 'stamp-fx');
  stage.style.left = `${clamp(centerX, 86, window.innerWidth - 86)}px`;
  stage.style.top = `${clamp(centerY, 110, window.innerHeight - 110)}px`;
  const impact = h('span', 'seal-impact', '砰！');
  impact.setAttribute('aria-hidden', 'true');
  stage.append(createCompletionSeal(), createSealParticles(), impact);
  const flash = h('div', 'completion-flash');
  dom.fxLayer.append(stage, flash);
  window.setTimeout(() => stage.remove(), 1500);
  window.setTimeout(() => flash.remove(), 560);
}

function toggleQuestFromUi(id, focusCallback) {
  const before = getQuestById(state, id);
  if (!before) return;
  const actorId = state.settings.activeProfileId;
  const wasDone = before.status === 'done';
  const now = new Date();
  const beforeProgress = getHunterProgress(state.quests, actorId, now);
  const existingCard = findQuestCard(id);
  const originEl =
    (existingCard && existingCard.querySelector('[data-action="toggle"]')) ||
    dom.detailContent.querySelector('[data-detail-toggle]') ||
    dom.mapPreview.querySelector('[data-map-action="toggle"]');
  const originRect = originEl ? originEl.getBoundingClientRect() : null;
  let nextState;
  try {
    nextState = toggleQuestStatus(state, id, actorId, now);
  } catch (error) {
    showToast('未能更新委託狀態，請再試一次。', { icon: 'info', tone: 'error' });
    return;
  }
  if (!commitState(nextState, { focusAfterRender: focusCallback })) return;
  const afterProgress = getHunterProgress(state.quests, actorId, new Date());

  if (!wasDone) {
    const card = findQuestCard(id);
    const cardInView = card && ui.view === 'quests' && !isOpen(dom.detailSheet);
    if (cardInView) playCardCompletion(card);
    else playGlobalCompletion(originRect);
    sfx.stamp();
    window.setTimeout(() => sfx.chord(), 130);
    if (typeof window.navigator.vibrate === 'function') {
      try {
        window.navigator.vibrate([14, 30, 22]);
      } catch (error) {
        // Haptics are optional.
      }
    }
    if (afterProgress.combo >= 2) {
      pulseComboMeter();
      sfx.combo();
      if (afterProgress.combo === 3) sfx.vibrate();
    }
    if (afterProgress.level > beforeProgress.level) {
      const targetLevel = afterProgress.level;
      window.setTimeout(
        () => {
          if (state.settings.activeProfileId !== actorId) return;
          const current = getHunterProgress(state.quests, actorId, new Date());
          if (current.level < targetLevel) return;
          showLevelUp(current);
        },
        prefersReducedMotion() ? 0 : 1050
      );
    }
    showToast(
      `「${before.title}」達成！${afterProgress.combo >= 2 ? ` · ${afterProgress.combo}x COMBO!` : ''}`,
      {
        icon: 'check',
        actionLabel: '復原',
        duration: 6500,
        onAction: () => {
          const current = getQuestById(state, id);
          if (!current) return;
          if (current.status === before.status) {
            hideToast();
            return;
          }
          try {
            const restored = setQuestStatus(state, id, before.status === 'done', state.settings.activeProfileId, new Date());
            if (commitState(restored)) {
              hideLevelUp();
              sfx.undo();
              showToast('已復原', { icon: 'undo' });
            }
          } catch (error) {
            showToast('未能復原，請再試一次。', { icon: 'info', tone: 'error' });
          }
        }
      }
    );
  } else {
    hideLevelUp();
    sfx.undo();
    showToast(before.archived ? '已重新開啟，移回「待出發」' : '已改回「待出發」', {
      icon: 'undo',
      actionLabel: '復原',
      duration: 6500,
      onAction: () => {
        const current = getQuestById(state, id);
        if (!current) return;
        if (current.status === before.status) {
          hideToast();
          return;
        }
        try {
          let restored = setQuestStatus(state, id, before.status === 'done', state.settings.activeProfileId, new Date());
          if (before.archived === true) {
            restored = cloneState(restored);
            const restoredQuest = restored.quests.find((item) => item.id === id);
            if (restoredQuest) restoredQuest.archived = true;
          }
          if (commitState(restored)) showToast('已復原', { icon: 'undo' });
        } catch (error) {
          showToast('未能復原，請再試一次。', { icon: 'info', tone: 'error' });
        }
      }
    });
  }
}

function startEditQuest(id) {
  const quest = getQuestById(state, id);
  if (!quest) return;
  closeTopModal({ restoreFocus: false });
  openEditForm(quest);
}

function handleBoardReorder({ orderedIds, source, movedId, position }) {
  const allIds = state.quests.map((quest) => quest.id);
  let merged;
  try {
    merged = applyVisibleOrder(allIds, orderedIds);
  } catch (error) {
    return;
  }
  if (merged.join('|') === allIds.join('|')) return;
  let nextState;
  try {
    nextState = reorderQuests(state, merged);
  } catch (error) {
    return;
  }
  const focusAfterRender =
    source === 'keyboard' && movedId
      ? () => {
          const card = findQuestCard(movedId);
          return card ? card.querySelector('[data-drag-handle]') : null;
        }
      : null;
  if (!commitState(nextState, { focusAfterRender })) return;
  sfx.paper();
  if (source === 'keyboard') {
    showToast(`已移到第 ${position} 位`, { icon: 'grip', duration: 1800 });
  } else {
    showToast('委託次序已更新', { icon: 'grip', duration: 1600 });
  }
}

function setupBoardSorter() {
  if (boardSorter || !dom.questGrid) return;
  boardSorter = new QuestBoardSorter({
    container: dom.questGrid,
    onReorder: handleBoardReorder,
    onDragStart: () => sfx.paper()
  });
}

function requestDeleteQuest(id) {
  const quest = getQuestById(state, id);
  if (!quest) return;
  openConfirm({
    title: '刪除這張委託？',
    message: `「${quest.title}」會被永久移除，之後無法復原。`,
    confirmLabel: '刪除委託',
    tone: 'danger',
    onConfirm: () => {
      if (isOpen(dom.detailSheet)) closeTopModal({ restoreFocus: false });
      if (commitState(deleteQuest(state, id))) {
        sfx.delete();
        showToast(`已刪除「${quest.title}」`, { icon: 'trash' });
      }
    }
  });
}

function showQuestOnMap(id) {
  const quest = getQuestById(state, id);
  if (!quest) return;
  ui.mapFilter = 'all';
  ui.selectedMapId = id;
  if (modalStack.length > 0) closeTopModal({ restoreFocus: false });
  switchView('map', { fit: false, focusId: id });
}

/* -------------------------------------------------------------------------- */
/* Couple reward coupons                                                      */
/* -------------------------------------------------------------------------- */

function getOtherProfile(profileId) {
  return state.settings.profiles.find((profile) => profile.id !== profileId) || state.settings.profiles[0];
}

function rewardCoupons() {
  return state && state.rewards && Array.isArray(state.rewards.coupons) ? state.rewards.coupons : [];
}

function clearRewardFormErrors() {
  dom.rewardGiftError.textContent = '';
  dom.rewardCostError.textContent = '';
  dom.rewardFormError.textContent = '';
  dom.rewardFormError.hidden = true;
  dom.rewardGift.removeAttribute('aria-invalid');
  dom.rewardCost.removeAttribute('aria-invalid');
}

function buildRewardCard(coupon, mode, activeProfile) {
  const card = h('article', `reward-card reward-card--${mode}`);
  const head = h('div', 'reward-card__head');
  head.append(h('h4', 'reward-card__gift', coupon.gift), h('span', 'reward-card__cost', `${coupon.cost} 分`));
  card.append(head);
  const giver = getProfile(coupon.giverId);
  const receiver = getProfile(coupon.receiverId);
  card.append(
    h(
      'p',
      'reward-card__meta',
      `由 ${giver ? giver.name : '未知獵人'} 送給 ${receiver ? receiver.name : '未知獵人'} · ${formatDate(coupon.createdAt)}`
    )
  );

  if (mode === 'incoming') {
    const balance = getRewardBalance(state, activeProfile.id);
    const affordable = balance >= coupon.cost;
    const actions = h('div', 'reward-card__actions');
    const redeem = h('button', 'btn btn--primary btn--sm');
    redeem.type = 'button';
    redeem.dataset.rewardRedeem = coupon.id;
    redeem.disabled = !affordable;
    redeem.textContent = affordable ? `用 ${coupon.cost} 分兌換` : `還差 ${coupon.cost - balance} 分`;
    redeem.setAttribute(
      'aria-label',
      affordable
        ? `兌換「${coupon.gift}」，扣除 ${coupon.cost} 獎勵分`
        : `獎勵分不足，兌換「${coupon.gift}」還差 ${coupon.cost - balance} 分`
    );
    actions.append(redeem);
    if (!affordable) actions.append(h('span', 'reward-card__hint', '完成委託可賺獎勵分'));
    card.append(actions);
  } else if (mode === 'outgoing') {
    const actions = h('div', 'reward-card__actions');
    const remove = h('button', 'btn btn--paper-ghost btn--sm', '收回');
    remove.type = 'button';
    remove.dataset.rewardDelete = coupon.id;
    remove.setAttribute('aria-label', `收回獎勵券「${coupon.gift}」`);
    actions.append(remove);
    card.append(actions);
  } else {
    const redeemedBy = getProfile(coupon.redeemedBy);
    card.append(
      h(
        'p',
        'reward-card__meta reward-card__meta--done',
        `已於 ${formatDate(coupon.redeemedAt)} 由 ${redeemedBy ? redeemedBy.name : '對方'} 兌換`
      )
    );
  }
  return card;
}

function fillRewardList(container, items, mode, activeProfile, emptyText) {
  container.replaceChildren();
  if (items.length === 0) {
    container.append(h('p', 'reward-empty', emptyText));
    return;
  }
  for (const coupon of items) {
    container.append(buildRewardCard(coupon, mode, activeProfile));
  }
}

function renderRewardSheet() {
  if (!state || !dom.rewardSheet) return;
  const active = getActiveProfile();
  const other = getOtherProfile(active.id);
  const mine = getRewardBalanceDetails(state, active.id);
  const theirs = getRewardBalanceDetails(state, other.id);
  dom.rewardBalanceMine.textContent = String(mine.balance);
  dom.rewardBalanceMineHint.textContent = `${active.name} · 已賺 ${mine.earned} · 已用 ${mine.spent}`;
  dom.rewardBalanceTheirs.textContent = String(theirs.balance);
  dom.rewardBalanceTheirsHint.textContent = `${other.name} · 已賺 ${theirs.earned} · 已用 ${theirs.spent}`;
  dom.rewardDirection.textContent = `以 ${active.name} 名義，寫給 ${other.name}（對方可用自己賺到的獎勵分兌換）：`;

  const coupons = rewardCoupons();
  const byNewest = (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  const incoming = coupons
    .filter((coupon) => !coupon.redeemedAt && coupon.receiverId === active.id)
    .sort(byNewest);
  const outgoing = coupons
    .filter((coupon) => !coupon.redeemedAt && coupon.giverId === active.id)
    .sort(byNewest);
  const history = coupons
    .filter((coupon) => Boolean(coupon.redeemedAt))
    .sort((a, b) => new Date(b.redeemedAt).getTime() - new Date(a.redeemedAt).getTime());

  fillRewardList(dom.rewardIncomingList, incoming, 'incoming', active, '暫時未有送給你的獎勵券。');
  fillRewardList(dom.rewardOutgoingList, outgoing, 'outgoing', active, '你還未寫過獎勵券，試下寫一張給對方。');
  fillRewardList(dom.rewardHistoryList, history, 'history', active, '還未有兌換紀錄。');
}

function openRewardSheet() {
  if (!state) return;
  sfx.paper();
  clearRewardFormErrors();
  dom.rewardGift.value = '';
  dom.rewardCost.value = '50';
  renderRewardSheet();
  openModal(dom.rewardSheet, { initialFocus: dom.rewardGift });
}

function handleRewardCreate(event) {
  event.preventDefault();
  if (!state) return;
  clearRewardFormErrors();
  const active = getActiveProfile();
  const other = getOtherProfile(active.id);
  let next;
  try {
    next = createRewardCoupon(
      state,
      { gift: dom.rewardGift.value, cost: dom.rewardCost.value },
      { giverId: active.id, receiverId: other.id, now: new Date() }
    );
  } catch (error) {
    if (error && error.code === 'REWARD_INVALID' && error.errors) {
      if (error.errors.gift) {
        dom.rewardGiftError.textContent = error.errors.gift;
        dom.rewardGift.setAttribute('aria-invalid', 'true');
      }
      if (error.errors.cost) {
        dom.rewardCostError.textContent = error.errors.cost;
        dom.rewardCost.setAttribute('aria-invalid', 'true');
      }
      if (error.errors.giverId || error.errors.receiverId) {
        dom.rewardFormError.textContent = error.errors.receiverId || error.errors.giverId;
        dom.rewardFormError.hidden = false;
      }
      if (error.errors.gift) dom.rewardGift.focus();
      else if (error.errors.cost) dom.rewardCost.focus();
      return;
    }
    dom.rewardFormError.textContent = '未能寫下獎勵券，請再試一次。';
    dom.rewardFormError.hidden = false;
    return;
  }
  const created = next.rewards.coupons[0];
  if (
    commitState(next, {
      focusAfterRender: () => dom.rewardGift
    })
  ) {
    dom.rewardGift.value = '';
    dom.rewardCost.value = '50';
    clearRewardFormErrors();
    sfx.unlock();
    showToast(`已寫給 ${other.name}：「${created.gift}」· ${created.cost} 分`, { icon: 'check' });
  }
}

function handleRewardRedeem(couponId) {
  const active = getActiveProfile();
  const coupon = rewardCoupons().find((item) => item.id === couponId);
  if (!coupon) return;
  let next;
  try {
    next = redeemRewardCoupon(state, couponId, active.id, new Date());
  } catch (error) {
    if (error && error.code === 'REWARD_POINTS_INSUFFICIENT') {
      showToast(`獎勵分不足，還差 ${Math.max(0, error.required - error.balance)} 分。`, {
        icon: 'info',
        tone: 'error'
      });
    } else if (error && error.code === 'COUPON_NOT_FOR_YOU') {
      showToast('這張獎勵券是給對方的，要切換使用者才能兌換。', { icon: 'info', tone: 'error' });
    } else if (error && error.code === 'COUPON_ALREADY_REDEEMED') {
      showToast('這張獎勵券已經兌換了。', { icon: 'info', tone: 'error' });
    } else {
      showToast('未能兌換獎勵券，請再試一次。', { icon: 'info', tone: 'error' });
    }
    return;
  }
  if (
    commitState(next, {
      focusAfterRender: () => dom.rewardSheet.querySelector('[data-reward-redeem]') || dom.rewardGift
    })
  ) {
    sfx.unlock();
    showToast(`已兌換「${coupon.gift}」，扣除 ${coupon.cost} 獎勵分。`, { icon: 'check' });
  }
}

function requestDeleteRewardCoupon(couponId) {
  const coupon = rewardCoupons().find((item) => item.id === couponId);
  if (!coupon) return;
  openConfirm({
    title: '收回這張獎勵券？',
    message: `「${coupon.gift}」（${coupon.cost} 分）會從對方的可兌換清單移除，已兌換的紀錄不受影響。`,
    confirmLabel: '收回',
    tone: 'danger',
    onConfirm: () => {
      try {
        const next = deleteRewardCoupon(state, couponId, state.settings.activeProfileId);
        if (commitState(next)) {
          sfx.delete();
          showToast('已收回獎勵券', { icon: 'trash' });
        }
      } catch (error) {
        showToast(
          error && error.code === 'COUPON_ALREADY_REDEEMED'
            ? '這張獎勵券已被兌換，不能收回。'
            : '未能收回獎勵券，請再試一次。',
          { icon: 'info', tone: 'error' }
        );
      }
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Settings                                                                   */
/* -------------------------------------------------------------------------- */

function clearSettingsFeedback() {
  dom.profileError.textContent = '';
  dom.dataMessage.hidden = true;
  dom.dataMessage.textContent = '';
  dom.dataMessage.classList.remove('is-ok');
  dom.aiMessage.hidden = true;
  dom.aiMessage.textContent = '';
  dom.aiMessage.classList.remove('is-ok');
  $$('.profile-editor', dom.profileEditors).forEach((row) => row.classList.remove('is-invalid'));
  $$('input', dom.profileEditors).forEach((input) => input.removeAttribute('aria-invalid'));
}

function showSettingsMessage(message, isOk = false) {
  dom.dataMessage.textContent = message;
  dom.dataMessage.hidden = false;
  dom.dataMessage.classList.toggle('is-ok', Boolean(isOk));
}

function showAiMessage(message, isOk = false) {
  dom.aiMessage.textContent = message;
  dom.aiMessage.hidden = false;
  dom.aiMessage.classList.toggle('is-ok', Boolean(isOk));
}

function renderAiSettings() {
  const settings = getAiSettings();
  dom.aiApiKey.value = settings.apiKey || '';
}

function handleAiSettingsSave(event) {
  event.preventDefault();
  const key = dom.aiApiKey.value.trim();
  saveAiSettings({ apiKey: key });
  showAiMessage(
    key
      ? 'API Key 已儲存在這部裝置的瀏覽器（不會寫入備份）。'
      : '未填 Key；如伺服器已設定 DEEPSEEK_API_KEY 環境變數仍可使用。',
    true
  );
  sfx.tick();
}

function handleAiSettingsClear() {
  clearAiSettings();
  dom.aiApiKey.value = '';
  showAiMessage('已清除這部裝置上的 API Key。', true);
  sfx.tick();
}

function renderSettingsEditors() {
  dom.profileEditors.replaceChildren();
  const today = new Date();
  const maxDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate()
  ).padStart(2, '0')}`;
  state.settings.profiles.forEach((profile, index) => {
    const row = h('div', 'profile-editor');
    const fields = h('div', 'profile-editor__fields');
    const nameField = h('label', 'profile-editor__field');
    const inputId = `profile-name-${index}`;
    const input = h('input', 'text-input profile-editor__input');
    input.id = inputId;
    input.type = 'text';
    input.maxLength = 12;
    input.value = profile.name;
    input.autocomplete = 'off';
    input.dataset.profileId = profile.id;
    input.setAttribute('aria-label', `獵人 ${index + 1} 的稱呼`);
    nameField.append(h('span', 'profile-editor__label', '稱呼'), input);

    const birthdayField = h('label', 'profile-editor__field');
    const birthdayId = `profile-birthday-${index}`;
    const birthdayInput = h('input', 'text-input profile-editor__birthday');
    birthdayInput.id = birthdayId;
    birthdayInput.type = 'date';
    birthdayInput.min = '1900-01-01';
    birthdayInput.max = maxDate;
    birthdayInput.value = profile.birthday || '';
    birthdayInput.dataset.profileBirthday = profile.id;
    birthdayInput.setAttribute('aria-label', `獵人 ${index + 1} 的生日`);
    birthdayField.append(h('span', 'profile-editor__label', '生日'), birthdayInput);
    fields.append(nameField, birthdayField);

    const zodiac = h('span', 'profile-editor__zodiac');
    const updateZodiac = () => {
      const sign = getZodiacSign(birthdayInput.value);
      zodiac.textContent = sign
        ? `${formatBirthday(birthdayInput.value)} · ${sign.name}（${sign.element}）`
        : '尚未設定生日';
      zodiac.classList.toggle('is-empty', !sign);
    };
    updateZodiac();
    birthdayInput.addEventListener('input', updateZodiac);
    fields.append(zodiac);

    row.append(avatar(getProfileInitial(profile.name), profile.tone), fields);
    dom.profileEditors.append(row);
  });
}

function renderActiveProfileGroup() {
  dom.activeProfileGroup.replaceChildren();
  for (const profile of state.settings.profiles) {
    const active = profile.id === state.settings.activeProfileId;
    const button = h('button', `profile-choice${active ? ' is-active' : ''}`);
    button.type = 'button';
    button.dataset.activeProfile = profile.id;
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
    button.append(
      avatar(getProfileInitial(profile.name), profile.tone, 'avatar--sm'),
      h('span', '', profile.name),
      ...(active ? [svgIcon('check', 'profile-choice__check')] : [])
    );
    dom.activeProfileGroup.append(button);
  }
}

function renderDataSection() {
  const activeQuests = getActiveQuests(state.quests);
  const archivedCount = getArchivedQuests(state.quests).length;
  const stats = getQuestStats(activeQuests);
  const sampleCount = state.quests.filter((quest) => quest.isSample).length;
  const couponCount = state.rewards && Array.isArray(state.rewards.coupons) ? state.rewards.coupons.length : 0;
  dom.dataSummary.textContent =
    stats.total === 0 && archivedCount === 0
      ? '目前未有委託。資料只保存在這部裝置的瀏覽器。'
      : `目前有 ${stats.total} 項委託（${stats.open} 項待出發、${stats.done} 項已完成）；歷史有 ${archivedCount} 項達成紀錄；獎勵券 ${couponCount} 張。資料只保存在這部裝置的瀏覽器。`;
  dom.clearSamplesBtn.disabled = sampleCount === 0;
  dom.clearAllBtn.disabled = state.quests.length === 0 && couponCount === 0;
  dom.settingsVersion.textContent = `任務清單 v${APP_VERSION} · 資料格式 v${SCHEMA_VERSION} · ${
    repo.persistent ? '本機儲存' : '記憶體暫存'
  }`;
}

function renderInstallState() {
  const standalone =
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;
  const canPrompt = Boolean(deferredInstallPrompt) && !standalone;
  dom.installBtn.hidden = !canPrompt;

  if (standalone) {
    dom.installHelp.innerHTML =
      '<p><strong>已用 App 模式開啟。</strong>可以將這個頁面留在主畫面，隨時打開。</p>';
  } else if (canPrompt) {
    dom.installHelp.innerHTML =
      '<p>點擊上面的按鈕，把「任務清單」安裝到主畫面。安裝後可全螢幕打開，亦可以離線查看委託。</p>';
  } else {
    dom.installHelp.innerHTML =
      '<p><strong>iPhone / iPad（Safari）：</strong>點下方分享按鈕，再選「加入主畫面」。</p>' +
      '<p><strong>Android / 華為：</strong>在瀏覽器選單選「加入主畫面」或「安裝應用程式」，不同瀏覽器的名稱可能略有不同。</p>' +
      '<p>要用到地圖及地點搜尋時需要連線；其餘委託操作可離線使用。</p>';
  }
}

function refreshSettingsOpen() {
  if (!dom.profileEditors.children.length) renderSettingsEditors();
  renderActiveProfileGroup();
  renderDataSection();
  renderInstallState();
}

function openSettings() {
  if (!state) return;
  clearSettingsFeedback();
  renderSettingsEditors();
  renderActiveProfileGroup();
  renderAiSettings();
  renderDataSection();
  renderInstallState();
  openModal(dom.settingsSheet, { initialFocus: dom.settingsSheet });
}

function handleProfileSave(event) {
  event.preventDefault();
  const inputs = $$('input[data-profile-id]', dom.profileEditors);
  const birthdayInputs = $$('input[data-profile-birthday]', dom.profileEditors);
  const names = {};
  const birthdays = {};
  let error = '';
  inputs.forEach((input) => {
    const row = input.closest('.profile-editor');
    if (row) row.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
    names[input.dataset.profileId] = input.value.trim();
  });
  birthdayInputs.forEach((input) => {
    const row = input.closest('.profile-editor');
    if (row) row.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
    birthdays[input.dataset.profileBirthday] = input.value.trim();
  });

  for (const profile of state.settings.profiles) {
    const value = names[profile.id] || '';
    const input = inputs.find((item) => item.dataset.profileId === profile.id);
    if (!value) {
      error = error || '請填寫兩位獵人的稱呼。';
      markProfileInputInvalid(input);
    } else if (value.length > 12) {
      error = error || '稱呼最多 12 個字。';
      markProfileInputInvalid(input);
    }
    const birthdayRaw = (birthdays[profile.id] || '').trim();
    const birthdayInput = birthdayInputs.find((item) => item.dataset.profileBirthday === profile.id);
    if (birthdayRaw && !normalizeBirthday(birthdayRaw)) {
      error = error || '請輸入有效的生日日期（YYYY-MM-DD）。';
      markProfileInputInvalid(birthdayInput);
    } else {
      birthdays[profile.id] = birthdayRaw ? normalizeBirthday(birthdayRaw) : '';
    }
  }
  const values = state.settings.profiles.map((profile) => names[profile.id] || '');
  if (!error && values.length === 2 && values[0] === values[1]) {
    error = '兩位獵人的稱呼不可以相同。';
  }
  if (error) {
    dom.profileError.textContent = error;
    const firstInvalid = [...inputs, ...birthdayInputs].find(
      (input) => input.getAttribute('aria-invalid') === 'true'
    );
    (firstInvalid || inputs[0] || dom.profileSaveBtn).focus();
    return;
  }

  dom.profileError.textContent = '';
  if (commitState(setProfileBirthdays(setProfileNames(state, names), birthdays))) {
    showToast('稱呼與生日已更新', { icon: 'check' });
  } else {
    dom.profileError.textContent = '未能儲存稱呼或生日，請檢查瀏覽器儲存空間。';
  }
}

function markProfileInputInvalid(input) {
  if (!input) return;
  input.setAttribute('aria-invalid', 'true');
  const row = input.closest('.profile-editor');
  if (row) row.classList.add('is-invalid');
}

function handleActiveProfileChange(profileId) {
  if (!profileId || profileId === state.settings.activeProfileId || !getProfile(profileId)) return;
  const nextState = setActiveProfile(state, profileId);
  if (
    commitState(nextState, {
      focusAfterRender: () =>
        $$('[data-active-profile]', dom.activeProfileGroup).find((button) => button.dataset.activeProfile === profileId) || null
    })
  ) {
    showToast(`已由 ${profileName(profileId)} 使用這部裝置`, { icon: 'check' });
  }
}

function exportData() {
  try {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const today = new Date();
    const stamp = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    link.href = url;
    link.download = `huntdate-backup-${stamp}.json`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showSettingsMessage('備份已匯出，請把檔案保存到安全的地方。', true);
    showToast('備份已匯出', { icon: 'download' });
  } catch (error) {
    showSettingsMessage('匯出失敗，請檢查瀏覽器是否允許下載檔案。');
  }
}

function handleImportFile(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    showSettingsMessage('檔案太大，備份檔應為 JSON 格式且小於 2 MB。');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try {
      parsed = JSON.parse(String(reader.result || ''));
    } catch (error) {
      showSettingsMessage('未能讀取備份檔，請確認檔案是有效的 JSON。');
      return;
    }
    const imported = normalizeState(parsed, new Date());
    if (!imported) {
      showSettingsMessage('備份檔格式或版本不相容，無法匯入。');
      return;
    }
    const originalCount = Array.isArray(parsed.quests) ? parsed.quests.length : 0;
    const skipped = Math.max(0, originalCount - imported.quests.length);
    openConfirm({
      title: '匯入這份備份？',
      message:
        `匯入會取代這部裝置目前的所有委託、歷史、獎勵券及稱呼設定${skipped ? `（有 ${skipped} 項格式不正確的委託會被略過）` : ''}。此操作無法復原。`,
      confirmLabel: '確認匯入',
      tone: 'danger',
      onConfirm: () => {
        if (!commitState(imported)) return;
        archiveStateIfNeeded();
        ui.detailId = null;
        renderSettingsEditors();
        renderActiveProfileGroup();
        renderDataSection();
        clearSettingsFeedback();
        showSettingsMessage('備份已還原。', true);
        showToast('備份已還原', { icon: 'check' });
      }
    });
  };
  reader.onerror = () => showSettingsMessage('未能讀取檔案，請再試一次。');
  reader.readAsText(file);
}

function requestClearSamples() {
  const samples = state.quests.filter((quest) => quest.isSample);
  if (samples.length === 0) return;
  openConfirm({
    title: '清除範例委託？',
    message: `會移除 ${samples.length} 項範例委託，你新增的委託不會受到影響。`,
    confirmLabel: '清除範例',
    tone: 'danger',
    onConfirm: () => {
      const nextState = cloneState(state);
      nextState.quests = nextState.quests.filter((quest) => !quest.isSample);
      if (commitState(nextState)) {
        showSettingsMessage(`已清除 ${samples.length} 項範例委託。`, true);
        showToast('已清除範例委託', { icon: 'trash' });
        sfx.delete();
      }
    }
  });
}

function requestClearAll() {
  const couponCount = state.rewards && Array.isArray(state.rewards.coupons) ? state.rewards.coupons.length : 0;
  if (state.quests.length === 0 && couponCount === 0) return;
  openConfirm({
    title: '清除全部資料？',
    message: `目前 ${state.quests.length} 項委託（包括歷史）及 ${couponCount} 張獎勵券會被全部移除，兩位獵人的稱呼會保留。此操作無法復原。`,
    confirmLabel: '清除全部',
    tone: 'danger',
    onConfirm: () => {
      const nextState = cloneState(state);
      nextState.quests = [];
      nextState.rewards = { coupons: [] };
      if (commitState(nextState)) {
        showSettingsMessage('所有委託及獎勵券已清除。', true);
        showToast('所有委託及獎勵券已清除', { icon: 'trash' });
        sfx.delete();
      }
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Confirm + toast                                                            */
/* -------------------------------------------------------------------------- */

function openConfirm(options) {
  dom.confirmTitle.textContent = options.title || '確定嗎？';
  dom.confirmMessage.textContent = options.message || '';
  dom.confirmOkBtn.textContent = options.confirmLabel || '確認';
  dom.confirmOkBtn.className = `btn ${options.tone === 'danger' ? 'btn--danger' : 'btn--primary'}`;
  dom.confirmCancelBtn.textContent = options.cancelLabel || '取消';
  confirmAction = typeof options.onConfirm === 'function' ? options.onConfirm : null;
  openModal(dom.confirmDialog, {
    initialFocus: options.tone === 'danger' ? dom.confirmCancelBtn : dom.confirmOkBtn
  });
}

function hideToast() {
  if (toastTimer) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }
  toastActionHandler = null;
  dom.toast.hidden = true;
}

function showToast(message, options = {}) {
  const {
    icon = 'check',
    tone = 'success',
    actionLabel = null,
    onAction = null,
    duration = 4200
  } = options;

  if (toastTimer) window.clearTimeout(toastTimer);
  dom.toast.hidden = true;
  dom.toastMessage.textContent = message;
  dom.toastIcon.replaceChildren(svgIcon(icon));
  dom.toast.classList.toggle('is-error', tone === 'error');

  if (actionLabel && typeof onAction === 'function') {
    dom.toastAction.hidden = false;
    dom.toastAction.textContent = actionLabel;
    toastActionHandler = onAction;
  } else {
    dom.toastAction.hidden = true;
    dom.toastAction.textContent = '';
    toastActionHandler = null;
  }
  // Restart the entrance animation when a toast replaces an earlier one.
  dom.toast.style.animation = 'none';
  void dom.toast.offsetWidth;
  dom.toast.style.animation = '';
  dom.toast.hidden = false;

  toastTimer = window.setTimeout(hideToast, duration);
}

/* -------------------------------------------------------------------------- */
/* Connectivity, install prompt, service worker                               */
/* -------------------------------------------------------------------------- */

function updateConnectivity() {
  const online = window.navigator.onLine !== false;
  dom.offlineBanner.hidden = online;
  if (online) refreshWeather();
}

async function handleInstallClick() {
  if (!deferredInstallPrompt) {
    renderInstallState();
    return;
  }
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  dom.installBtn.hidden = true;
  try {
    promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice && choice.outcome === 'accepted') {
      showToast('已接受安裝，請在主畫面尋找「任務清單」。', { icon: 'smartphone' });
    } else {
      showToast('已取消安裝，你仍然可以繼續在瀏覽器使用。', { icon: 'info' });
    }
  } catch (error) {
    showToast('未能打開安裝提示，請用瀏覽器選單加入主畫面。', { icon: 'info', tone: 'error' });
  }
  renderInstallState();
}

function setupInstallPrompt() {
  if (installListenerAttached) return;
  installListenerAttached = true;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (isOpen(dom.settingsSheet)) renderInstallState();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (isOpen(dom.settingsSheet)) renderInstallState();
    showToast('已安裝「任務清單」到主畫面', { icon: 'smartphone' });
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const localHost = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!window.isSecureContext && !localHost) return;
  navigator.serviceWorker.register('./sw.js').catch((error) => {
    console.warn('Service worker registration failed:', error);
  });
}

/* -------------------------------------------------------------------------- */
/* Event wiring                                                               */
/* -------------------------------------------------------------------------- */

function bindEvents() {
  document.addEventListener('keydown', handleGlobalKeydown);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && boardSorter) boardSorter.cancelDrag();
  });

  const primeOnGesture = () => {
    primeAudio();
    window.removeEventListener('pointerdown', primeOnGesture, true);
    window.removeEventListener('keydown', primeOnGesture, true);
  };
  window.addEventListener('pointerdown', primeOnGesture, { capture: true, passive: true });
  window.addEventListener('keydown', primeOnGesture, { capture: true });

  dom.soundToggle.addEventListener('click', handleSoundToggle);
  dom.brandHome.addEventListener('click', () => {
    sfx.tick();
    switchView('quests', { scroll: false });
  });
  dom.profileChip.addEventListener('click', () => {
    sfx.paper();
    openSettings();
  });
  dom.settingsBtn.addEventListener('click', () => {
    sfx.paper();
    openSettings();
  });
  dom.heroAddBtn.addEventListener('click', openNewForm);
  dom.navAddBtn.addEventListener('click', openNewForm);
  dom.heroMapBtn.addEventListener('click', () => {
    sfx.paper();
    switchView('map', { fit: true });
  });
  dom.mapEmptyAdd.addEventListener('click', openNewForm);

  dom.navItems.forEach((button) => {
    button.addEventListener('click', () => {
      sfx.paper();
      if (button.dataset.view === 'map') switchView('map', { fit: true });
      else switchView('quests');
    });
  });

  dom.filterTabs.addEventListener('click', (event) => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    const nextFilter = button.dataset.filter;
    if (!STATUS_FILTERS.includes(nextFilter) || nextFilter === ui.filter) return;
    ui.filter = nextFilter;
    ui.listLimit = QUEST_PAGE_SIZE;
    sfx.tick();
    renderQuests();
  });

  dom.emptyAction.addEventListener('click', () => {
    const action = dom.emptyAction.dataset.emptyAction;
    if (action === 'open' || action === 'all') {
      ui.filter = action;
      ui.listLimit = QUEST_PAGE_SIZE;
      renderQuests();
    } else {
      openNewForm();
    }
  });

  dom.loadMoreBtn.addEventListener('click', () => {
    ui.listLimit += QUEST_PAGE_SIZE;
    renderQuests();
  });

  dom.questGrid.addEventListener('click', (event) => {
    if (event.target.closest('[data-drag-handle]')) return;
    const toggle = event.target.closest('[data-action="toggle"]');
    const card = event.target.closest('.quest-card');
    if (!card) return;
    const id = card.dataset.questId;
    if (toggle) {
      event.stopPropagation();
      toggleQuestFromUi(id, () => {
        const currentCard = findQuestCard(id);
        return currentCard ? currentCard.querySelector('[data-action="toggle"]') : null;
      });
      return;
    }
    openDetail(id);
  });

  dom.questGrid.addEventListener('mouseover', (event) => {
    if (typeof window.matchMedia !== 'function' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const card = target ? target.closest('.quest-card') : null;
    if (!card) return;
    if (event.relatedTarget instanceof Node && card.contains(event.relatedTarget)) return;
    const now = performance.now();
    if (now - lastHoverSfxAt < 140) return;
    lastHoverSfxAt = now;
    sfx.hover();
  });

  dom.questGrid.addEventListener('keydown', (event) => {
    if (event.target.matches('.quest-card') && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      openDetail(event.target.dataset.questId);
    }
  });

  dom.mapFilter.addEventListener('click', (event) => {
    const button = event.target.closest('[data-map-filter]');
    if (!button) return;
    const nextFilter = button.dataset.mapFilter;
    if (!STATUS_FILTERS.includes(nextFilter) || nextFilter === ui.mapFilter) return;
    ui.mapFilter = nextFilter;
    sfx.tick();
    renderMapView();
    if (mainMapController && !ui.mapUnavailable) mainMapController.fit();
  });

  dom.mapPreview.addEventListener('click', (event) => {
    const actionButton = event.target.closest('[data-map-action]');
    if (!actionButton) return;
    const id = ui.selectedMapId;
    if (!id) return;
    if (actionButton.dataset.mapAction === 'toggle') {
      toggleQuestFromUi(id, () => {
        if (ui.selectedMapId !== id) return null;
        return $('[data-map-action="toggle"]', dom.mapPreview);
      });
    } else if (actionButton.dataset.mapAction === 'detail') {
      openDetail(id);
    }
  });

  dom.mapFitBtn.addEventListener('click', () => {
    if (mainMapController && !ui.mapUnavailable) mainMapController.fit();
  });

  dom.detailContent.addEventListener('click', (event) => {
    const id = ui.detailId;
    if (!id) return;
    if (event.target.closest('[data-detail-toggle]')) {
      toggleQuestFromUi(id, () => $('[data-detail-toggle]', dom.detailContent));
    } else if (event.target.closest('[data-detail-edit]')) {
      startEditQuest(id);
    } else if (event.target.closest('[data-detail-delete]')) {
      requestDeleteQuest(id);
    } else if (event.target.closest('[data-detail-map]')) {
      showQuestOnMap(id);
    }
  });

  dom.questTitle.addEventListener('input', () => {
    syncFormCounts();
    clearFormError('title');
  });
  dom.questNotes.addEventListener('input', () => {
    syncFormCounts();
    clearFormError('notes');
  });
  dom.aiContinueBtn.addEventListener('click', handleAiContinue);
  dom.locationName.addEventListener('input', () => clearFormError('location'));
  dom.questWhen.addEventListener('input', () => clearFormError('when'));
  dom.questWhen.addEventListener('change', () => clearFormError('when'));

  dom.categoryGroup.addEventListener('click', (event) => {
    const button = event.target.closest('[data-category]');
    if (!button || !ui.form) return;
    ui.form.category = button.dataset.category;
    sfx.tick();
    clearFormError('category');
    syncCategoryUi();
  });

  dom.difficultyGroup.addEventListener('click', (event) => {
    const button = event.target.closest('[data-difficulty]');
    if (!button || !ui.form) return;
    ui.form.difficulty = Number(button.dataset.difficulty);
    sfx.tick();
    clearFormError('difficulty');
    syncDifficultyUi();
  });

  dom.publisherGroup.addEventListener('click', (event) => {
    const button = event.target.closest('[data-publisher]');
    if (!button || !ui.form) return;
    ui.form.publisherId = button.dataset.publisher;
    sfx.tick();
    clearFormError('publisher');
    syncPublisherUi();
  });

  dom.pickLocationBtn.addEventListener('click', openLocationPicker);
  dom.questForm.addEventListener('submit', handleQuestSubmit);
  dom.formCancelBtn.addEventListener('click', () => closeModal(dom.formSheet));

  dom.profileForm.addEventListener('submit', handleProfileSave);
  dom.aiForm.addEventListener('submit', handleAiSettingsSave);
  dom.aiClearBtn.addEventListener('click', handleAiSettingsClear);
  dom.profileEditors.addEventListener('input', (event) => {
    const input = event.target.closest('input[data-profile-id], input[data-profile-birthday]');
    if (!input) return;
    const row = input.closest('.profile-editor');
    if (row) {
      row.classList.remove('is-invalid');
      $$('input', row).forEach((item) => item.removeAttribute('aria-invalid'));
    }
    dom.profileError.textContent = '';
  });

  dom.activeProfileGroup.addEventListener('click', (event) => {
    const button = event.target.closest('[data-active-profile]');
    if (!button) return;
    handleActiveProfileChange(button.dataset.activeProfile);
  });

  dom.rewardOpenBtn.addEventListener('click', openRewardSheet);
  dom.rewardForm.addEventListener('submit', handleRewardCreate);
  dom.rewardSheet.addEventListener('click', (event) => {
    const redeemButton = event.target.closest('[data-reward-redeem]');
    if (redeemButton) {
      handleRewardRedeem(redeemButton.dataset.rewardRedeem);
      return;
    }
    const deleteButton = event.target.closest('[data-reward-delete]');
    if (deleteButton) requestDeleteRewardCoupon(deleteButton.dataset.rewardDelete);
  });
  dom.rewardGift.addEventListener('input', () => {
    dom.rewardGiftError.textContent = '';
    dom.rewardGift.removeAttribute('aria-invalid');
    dom.rewardFormError.hidden = true;
  });
  dom.rewardCost.addEventListener('input', () => {
    dom.rewardCostError.textContent = '';
    dom.rewardCost.removeAttribute('aria-invalid');
    dom.rewardFormError.hidden = true;
  });

  dom.installBtn.addEventListener('click', handleInstallClick);
  dom.exportBtn.addEventListener('click', exportData);
  dom.importBtn.addEventListener('click', () => dom.importFile.click());
  dom.importFile.addEventListener('change', handleImportFile);
  dom.clearSamplesBtn.addEventListener('click', requestClearSamples);
  dom.clearAllBtn.addEventListener('click', requestClearAll);

  dom.confirmLocationBtn.addEventListener('click', confirmLocationPicker);
  dom.confirmCancelBtn.addEventListener('click', () => closeTopModal());
  dom.confirmOkBtn.addEventListener('click', () => {
    const action = confirmAction;
    closeTopModal();
    if (action) action();
  });

  dom.sheetBackdrop.addEventListener('click', () => {
    if (modalStack.length > 0) closeTopModal();
  });

  document.addEventListener('click', (event) => {
    const closer = event.target.closest('[data-close-modal]');
    if (!closer) return;
    const modal = closer.closest('.sheet');
    if (modal) closeModal(modal);
  });

  dom.toastAction.addEventListener('click', () => {
    const action = toastActionHandler;
    hideToast();
    if (action) action();
  });

  window.addEventListener('online', updateConnectivity);
  window.addEventListener('offline', updateConnectivity);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      archiveStateIfNeeded();
      renderHeader();
      renderDailyBriefing();
      renderHunterStatus();
      refreshWeather();
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Boot                                                                       */
/* -------------------------------------------------------------------------- */

function init() {
  cacheDom();
  repo = new LocalQuestRepository();
  state = repo.load();
  initMapPicker();
  setupBoardSorter();
  initGallery();
  initFortuneProvider();
  refreshWeather();
  setupSync();
  setupInstallPrompt();
  bindEvents();
  syncSoundToggle();

  renderAll();
  switchView('quests', { scroll: false });
  archiveStateIfNeeded();
  window.setInterval(() => {
    if (!document.hidden) archiveStateIfNeeded();
  }, 60 * 60 * 1000);
  updateConnectivity();
  registerServiceWorker();

  if (!repo.persistent) {
    showToast('這個瀏覽器未能使用本機儲存，重新整理後資料可能會流失。', {
      icon: 'info',
      tone: 'error',
      duration: 8000
    });
  }

  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('action') === 'new') {
      url.searchParams.delete('action');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      openNewForm({ silent: true });
    }
  } catch (error) {
    // URL shortcuts are a progressive enhancement only.
  }
}

init();
