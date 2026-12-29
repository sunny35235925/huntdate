import { STORAGE_KEY, createEmptyState, createSeedState, normalizeState } from './model.js';

/**
 * Local-only persistence. The app talks to this small interface (load/save)
 * instead of localStorage directly, leaving a clear seam for a future
 * RemoteQuestRepository backed by a sync API.
 */
export class LocalQuestRepository {
  constructor(options = {}) {
    this.key = options.key || STORAGE_KEY;
    this.now = options.now || (() => new Date());
    this.seed = options.seed !== false;
    this.storage = options.storage !== undefined ? options.storage : getBrowserStorage();
    this.memory = null;
  }

  get persistent() {
    return Boolean(this.storage);
  }

  load() {
    let raw = null;
    try {
      raw = this.storage ? this.storage.getItem(this.key) : this.memory;
    } catch (error) {
      raw = null;
    }

    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        const state = normalizeState(parsed, this.now());
        if (state) return state;
        this._backupUnreadable(raw);
      } catch (error) {
        this._backupUnreadable(raw);
      }
    }

    const fresh = this.seed ? createSeedState(this.now()) : createEmptyState();
    try {
      this.save(fresh);
    } catch (error) {
      // The app will notice that persistence failed on its next save attempt.
    }
    return fresh;
  }

  save(state) {
    const payload = JSON.stringify(state);
    if (this.storage) {
      this.storage.setItem(this.key, payload);
    } else {
      this.memory = payload;
    }
  }

  _backupUnreadable(raw) {
    try {
      if (this.storage) this.storage.setItem(`${this.key}:recovery`, raw);
    } catch (error) {
      // A recovery copy is best-effort only.
    }
  }
}

function getBrowserStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch (error) {
    return null;
  }
}
