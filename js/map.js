// Leaflet-powered map views. All map code lives behind these two classes so the
// rest of the app never touches Leaflet directly.

import { CATEGORIES } from './model.js';

const HK_CENTER = [22.3193, 114.1694];
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

function iconMarkup(name, extraClass = '') {
  return `<svg class="icon ${extraClass}" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
}

function createTileLayer() {
  return window.L.tileLayer(TILE_URL, {
    maxZoom: 19,
    minZoom: 3,
    attribution: ATTRIBUTION
  });
}

function attachTileNotice(tileLayer, noticeEl) {
  if (!noticeEl) return;
  tileLayer.on('tileerror', () => {
    noticeEl.hidden = false;
  });
  tileLayer.on('tileload', () => {
    if (noticeEl) noticeEl.hidden = true;
  });
}

function questMarkerIcon(quest, selected) {
  const isDone = quest.status === 'done';
  const category = CATEGORIES[quest.category] || CATEGORIES.daily;
  const glyph = isDone ? 'check' : category.icon;
  const classes = ['quest-marker'];
  if (isDone) classes.push('quest-marker--done');
  if (selected) classes.push('is-selected');
  return window.L.divIcon({
    className: 'quest-marker-wrap',
    html: `<div class="${classes.join(' ')}"><span class="quest-marker__pin">${iconMarkup(glyph)}</span></div>`,
    iconSize: [42, 52],
    iconAnchor: [21, 49]
  });
}

function pickerMarkerIcon() {
  return window.L.divIcon({
    className: 'picker-marker-wrap',
    html: `<div class="picker-marker"><span class="picker-marker__pin">${iconMarkup('pin')}</span></div>`,
    iconSize: [46, 56],
    iconAnchor: [23, 52]
  });
}

/** The map on the dedicated "地圖" view. */
export class GuildMap {
  constructor(container, options = {}) {
    this.container = container;
    this.onSelect = options.onSelect || null;
    this.noticeEl = options.noticeEl || null;
    this.map = null;
    this.markersLayer = null;
    this.markers = new Map();
    this.quests = [];
    this.selectedId = null;
    this.resizeObserver = null;
  }

  init() {
    if (this.map) return true;
    if (!window.L) return false;
    const map = window.L.map(this.container, {
      zoomControl: false,
      attributionControl: true,
      minZoom: 3,
      maxZoom: 19,
      worldCopyJump: true,
      keyboard: true
    });
    window.L.control.zoom({ position: 'topright' }).addTo(map);
    const tiles = createTileLayer();
    attachTileNotice(tiles, this.noticeEl);
    tiles.addTo(map);
    this.markersLayer = window.L.layerGroup().addTo(map);
    map.setView(HK_CENTER, 11);
    this.map = map;
    this.tiles = tiles;

    if ('ResizeObserver' in window) {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.map && this.container.offsetParent !== null) {
          this.map.invalidateSize({ pan: false });
        }
      });
      this.resizeObserver.observe(this.container);
    }
    return true;
  }

  setQuests(quests, options = {}) {
    this.quests = Array.isArray(quests) ? quests.slice() : [];
    this.selectedId = options.selectedId || null;
    if (!this.init()) return;

    this.markersLayer.clearLayers();
    this.markers.clear();

    for (const quest of this.quests) {
      const lat = Number(quest.location && quest.location.lat);
      const lng = Number(quest.location && quest.location.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const marker = window.L.marker([lat, lng], {
        icon: questMarkerIcon(quest, quest.id === this.selectedId),
        title: quest.title,
        alt: quest.title,
        keyboard: true,
        riseOnHover: true
      });
      marker.on('click', () => {
        if (typeof this.onSelect === 'function') this.onSelect(quest.id);
      });
      marker.addTo(this.markersLayer);
      const element = marker.getElement();
      if (element) {
        element.setAttribute(
          'aria-label',
          `任務：${quest.title}，${quest.status === 'done' ? '已完成' : '待出發'}。按 Enter 查看。`
        );
      }
      this.markers.set(quest.id, marker);
    }

    if (options.fit) this.fit();
    else if (options.focusId) this.focusQuest(options.focusId);
  }

  fit() {
    if (!this.map || this.markers.size === 0) return;
    const points = this.quests
      .filter((quest) => this.markers.has(quest.id))
      .map((quest) => [Number(quest.location.lat), Number(quest.location.lng)]);
    if (points.length === 1) {
      this.map.setView(points[0], 14, { animate: false });
      return;
    }
    const bounds = window.L.latLngBounds(points);
    this.map.fitBounds(bounds.pad(0.22), { padding: [46, 46], maxZoom: 14, animate: false });
  }

  focusQuest(id) {
    if (!this.map) return;
    const marker = this.markers.get(id);
    if (!marker) return;
    const zoom = Math.max(this.map.getZoom(), 14);
    this.map.setView(marker.getLatLng(), zoom, { animate: false });
  }

  invalidate() {
    if (this.map) this.map.invalidateSize({ pan: false });
  }

  getCenter() {
    if (!this.map) return null;
    const center = this.map.getCenter();
    return { lat: center.lat, lng: center.lng };
  }
}

/** Full-screen place picker used by the create/edit form. */
export class MapPicker {
  constructor(root) {
    this.root = root;
    this.mapEl = root.querySelector('#pickerMap');
    this.searchForm = root.querySelector('#pickerSearchForm');
    this.searchInput = root.querySelector('#pickerSearchInput');
    this.searchBtn = root.querySelector('#pickerSearchBtn');
    this.noteEl = root.querySelector('#pickerSearchNote');
    this.resultsEl = root.querySelector('#pickerResults');
    this.tileNoticeEl = root.querySelector('#pickerTileNotice');
    this.statusEl = root.querySelector('#pickerStatus');
    this.selectionEl = root.querySelector('#pickerSelection');
    this.confirmBtn = root.querySelector('#confirmLocationBtn');
    this.useLocationBtn = root.querySelector('#useLocationBtn');

    this.map = null;
    this.tiles = null;
    this.marker = null;
    this.selected = null;
    this.suggestedName = null;
    this.searchAbort = null;
    this.searchSeq = 0;
    this.searchTimer = null;
    this.resizeObserver = null;

    this._bindStaticEvents();
  }

  _bindStaticEvents() {
    if (this.searchForm) {
      this.searchForm.addEventListener('submit', (event) => {
        event.preventDefault();
        this.search(this.searchInput ? this.searchInput.value : '');
      });
    }
    if (this.useLocationBtn) {
      this.useLocationBtn.addEventListener('click', () => this.useCurrentLocation());
    }
  }

  init() {
    if (this.map) return true;
    if (!window.L) return false;

    const map = window.L.map(this.mapEl, {
      zoomControl: false,
      attributionControl: true,
      minZoom: 3,
      maxZoom: 19,
      keyboard: true
    });
    window.L.control.zoom({ position: 'topright' }).addTo(map);
    const tiles = createTileLayer();
    attachTileNotice(tiles, this.tileNoticeEl);
    tiles.addTo(map);
    map.setView(HK_CENTER, 11);

    map.on('click', (event) => {
      this.setSelection(event.latlng.lat, event.latlng.lng, null);
      this.setNote('已在地圖上標記位置，可拖動圖釘微調。');
      this.closeResults();
    });

    this.marker = window.L.marker(HK_CENTER, {
      icon: pickerMarkerIcon(),
      draggable: true,
      keyboard: false,
      title: '所選地點'
    });
    this.marker.on('dragend', () => {
      const point = this.marker.getLatLng();
      this.setSelection(point.lat, point.lng, null);
      this.setNote('已在地圖上標記位置，可拖動圖釘微調。');
    });

    this.map = map;
    this.tiles = tiles;

    if ('ResizeObserver' in window) {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.map && this.mapEl.offsetParent !== null) {
          this.map.invalidateSize({ pan: false });
        }
      });
      this.resizeObserver.observe(this.mapEl);
    }
    return true;
  }

  /**
   * Open with an existing point, or no point yet. `center`/`zoom` let the app
   * start near the visible quest area when available.
   */
  open(options = {}) {
    const { lat = null, lng = null, center = null, zoom = 11 } = options;
    this.abortSearch();
    this.closeResults();
    this.searchInput.value = '';
    this.setNote('');
    this.setBusy(false);

    if (!this.init()) {
      this.selected = null;
      this.setNote('地圖載入失敗，請重新載入頁面。', true);
      this.updateUi();
      return;
    }

    const hasPoint =
      lat !== null &&
      lat !== undefined &&
      lng !== null &&
      lng !== undefined &&
      Number.isFinite(Number(lat)) &&
      Number.isFinite(Number(lng));

    this.map.invalidateSize({ pan: false });
    if (hasPoint) {
      this.setSelection(Number(lat), Number(lng), null, { center: true, zoom: Math.max(15, Number(zoom) || 15) });
    } else {
      this.selected = null;
      this.suggestedName = null;
      if (this.marker && this.map.hasLayer(this.marker)) this.map.removeLayer(this.marker);
      const startCenter =
        center && Number.isFinite(Number(center.lat)) && Number.isFinite(Number(center.lng))
          ? [Number(center.lat), Number(center.lng)]
          : HK_CENTER;
      this.map.setView(startCenter, Number(zoom) || 11, { animate: false });
      this.updateUi();
    }

    window.requestAnimationFrame(() => {
      if (!this.map) return;
      this.map.invalidateSize({ pan: false });
      if (this.selected) {
        this.map.setView([this.selected.lat, this.selected.lng], Math.max(15, Number(zoom) || 15), {
          animate: false
        });
      }
    });
    window.setTimeout(() => {
      if (this.map) this.map.invalidateSize({ pan: false });
    }, 90);
  }

  close() {
    this.abortSearch();
    this.closeResults();
  }

  invalidate() {
    if (this.map) this.map.invalidateSize({ pan: false });
  }

  getValue() {
    if (!this.selected) return null;
    return {
      lat: this.selected.lat,
      lng: this.selected.lng,
      name: this.suggestedName || null
    };
  }

  setSelection(lat, lng, suggestedName = null, options = {}) {
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return;
    }
    this.selected = { lat: latitude, lng: longitude };
    this.suggestedName =
      typeof suggestedName === 'string' && suggestedName.trim() ? suggestedName.trim() : null;

    if (!this.map || !this.marker) {
      this.updateUi();
      return;
    }

    this.marker.setLatLng([latitude, longitude]);
    if (!this.map.hasLayer(this.marker)) this.marker.addTo(this.map);

    if (options.center) {
      const targetZoom = options.zoom || Math.max(this.map.getZoom(), 15);
      this.map.setView([latitude, longitude], targetZoom, { animate: false });
    }
    this.updateUi();
  }

  updateUi() {
    if (!this.selectionEl || !this.statusEl || !this.confirmBtn) return;
    if (this.selected) {
      this.selectionEl.classList.add('is-set');
      this.statusEl.textContent = `已選擇位置：${this.selected.lat.toFixed(5)}, ${this.selected.lng.toFixed(5)}`;
      this.confirmBtn.disabled = false;
    } else {
      this.selectionEl.classList.remove('is-set');
      this.statusEl.textContent = '在地圖上點一下，或先搜尋地點。';
      this.confirmBtn.disabled = true;
    }
  }

  setBusy(busy) {
    if (this.searchBtn) {
      this.searchBtn.disabled = busy;
      this.searchBtn.classList.toggle('is-busy', busy);
    }
  }

  setNote(message, isError = false) {
    if (!this.noteEl) return;
    this.noteEl.textContent = message || '';
    this.noteEl.classList.toggle('is-error', Boolean(isError));
  }

  closeResults() {
    if (this.resultsEl) this.resultsEl.hidden = true;
  }

  abortSearch() {
    this.searchSeq += 1;
    if (this.searchAbort) {
      try {
        this.searchAbort.abort();
      } catch (error) {
        // Ignore an already-settled request.
      }
      this.searchAbort = null;
    }
    this.setBusy(false);
  }

  async search(rawQuery) {
    const query = String(rawQuery || '').trim();
    if (!query) {
      this.setNote('請先輸入想搜尋的地點。', true);
      if (this.searchInput) this.searchInput.focus();
      return;
    }
    if (typeof fetch !== 'function') {
      this.setNote('這個瀏覽器未能使用地點搜尋，請直接在地圖上選點。', true);
      return;
    }

    this.abortSearch();
    const seq = this.searchSeq;
    const controller = new AbortController();
    this.searchAbort = controller;
    const timer = window.setTimeout(() => {
      try {
        controller.abort();
      } catch (error) {
        // Ignore.
      }
    }, 10000);

    this.setBusy(true);
    this.closeResults();
    this.setNote('正在搜尋地點…');

    try {
      const params = new URLSearchParams({
        q: query,
        format: 'jsonv2',
        limit: '5',
        'accept-language': 'zh-Hant,zh-HK,en'
      });
      const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) throw new Error(`Search failed with ${response.status}`);
      const data = await response.json();
      if (seq !== this.searchSeq) return;
      if (!Array.isArray(data) || data.length === 0) {
        this.setNote('找不到相符的地點。可以直接在地圖上點選，或試試更短的名稱。', true);
        return;
      }
      this.showResults(data.slice(0, 5));
      this.setNote(`找到 ${Math.min(data.length, 5)} 個建議地點，點選一個放到地圖上。`);
    } catch (error) {
      if (seq !== this.searchSeq) return;
      if (error && error.name === 'AbortError') {
        this.setNote('搜尋超時，請直接在地圖上點選位置。', true);
      } else {
        this.setNote('地點搜尋暫時未能使用，請直接在地圖上點選位置。', true);
      }
    } finally {
      window.clearTimeout(timer);
      if (this.searchAbort === controller) this.searchAbort = null;
      if (seq === this.searchSeq) this.setBusy(false);
    }
  }

  showResults(results) {
    if (!this.resultsEl) return;
    this.resultsEl.replaceChildren();
    let rendered = 0;

    for (const item of results) {
      const lat = Number(item && item.lat);
      const lng = Number(item && item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const displayName = String((item && item.display_name) || '').trim();
      const shortName = String((item && item.name) || displayName.split(',')[0] || '未命名地點').trim();

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-result';
      button.innerHTML =
        '<svg class="icon" aria-hidden="true"><use href="#icon-pin"></use></svg>' +
        '<span class="search-result__text"><span class="search-result__name"></span><span class="search-result__addr"></span></span>';
      const nameEl = button.querySelector('.search-result__name');
      const addrEl = button.querySelector('.search-result__addr');
      if (nameEl) nameEl.textContent = shortName;
      if (addrEl) addrEl.textContent = displayName && displayName !== shortName ? displayName : '';

      button.addEventListener('click', () => {
        this.setSelection(lat, lng, shortName, { center: true, zoom: 15 });
        if (this.searchInput) this.searchInput.value = shortName;
        this.closeResults();
        this.setNote(`已標記「${shortName}」，可拖動圖釘微調。`);
      });
      this.resultsEl.appendChild(button);
      rendered += 1;
    }

    if (rendered === 0) {
      this.setNote('找不到相符的地點。可以直接在地圖上點選，或試試更短的名稱。', true);
      this.resultsEl.hidden = true;
      return;
    }
    this.resultsEl.hidden = false;
  }

  useCurrentLocation() {
    if (!navigator.geolocation) {
      this.setNote('這個瀏覽器不支援定位，請直接在地圖上選點。', true);
      return;
    }
    const button = this.useLocationBtn;
    if (button) button.disabled = true;
    this.setNote('正在取得目前位置…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (button) button.disabled = false;
        this.setSelection(position.coords.latitude, position.coords.longitude, null, {
          center: true,
          zoom: 15
        });
        this.closeResults();
        this.setNote('已移到目前位置，可拖動圖釘微調。');
      },
      (error) => {
        if (button) button.disabled = false;
        if (error && error.code === 1) {
          this.setNote('未能取得定位權限，請直接在地圖上選點，或在瀏覽器設定允許定位。', true);
        } else {
          this.setNote('暫時未能取得目前位置，請直接在地圖上選點。', true);
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }
}
