// Image gallery for the daily briefing. With `npm start`, /api/gallery lists the
// files currently in images/gallery/ so dropping in a new picture is enough.
// On a static host the manifest (images/gallery.json) is used instead.

const IMAGE_EXTENSION = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i;
const DEFAULT_INTERVAL_MS = 8000;
const MIN_INTERVAL_MS = 3000;
const MAX_INTERVAL_MS = 60000;

export const DEFAULT_GALLERY = Object.freeze([
  Object.freeze({
    src: './images/gallery/rabbit.svg',
    caption: '月下祈願 · 兔子',
    alt: '月下兔子插畫'
  })
]);

export function prettyCaption(filename) {
  let name = String(filename || '').split('/').pop() || '';
  try {
    name = decodeURIComponent(name);
  } catch (error) {
    // Keep the raw name when it is not valid percent-encoding.
  }
  name = name.replace(IMAGE_EXTENSION, '').replace(/^\d+[-_\s]*/, '');
  const caption = name.replace(/[-_]+/g, ' · ').trim();
  return caption || '今日插畫';
}

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function gallerySrc(value) {
  const raw = cleanText(value);
  if (!raw) return '';
  if (/^(?:https?:|data:|\/|\.\/)/i.test(raw)) return raw;
  return `./images/gallery/${encodeURIComponent(raw)}`;
}

function manifestItemFor(manifestItems, file) {
  return (
    manifestItems.find((item) => {
      const name = cleanText(item.file);
      const src = cleanText(item.src);
      return name === file || src === file || src.endsWith(`/${file}`);
    }) || null
  );
}

/** Merge the dev-server file listing with optional captions from the manifest. */
export function resolveGalleryItems(apiFiles, manifest) {
  const manifestItems =
    manifest && Array.isArray(manifest.images)
      ? manifest.images.filter((item) => item && typeof item === 'object')
      : [];

  if (Array.isArray(apiFiles) && apiFiles.length > 0) {
    const items = apiFiles
      .filter((file) => typeof file === 'string' && IMAGE_EXTENSION.test(file))
      .map((file) => {
        const known = manifestItemFor(manifestItems, file);
        const caption = cleanText(known && known.caption) || prettyCaption(file);
        return {
          src: `./images/gallery/${encodeURIComponent(file)}`,
          caption,
          alt: cleanText(known && known.alt) || `今日插畫：${caption}`,
          file
        };
      });
    if (items.length > 0) return items;
  }

  const items = manifestItems
    .map((item) => {
      const file = cleanText(item.file);
      const rawSrc = cleanText(item.src);
      const src = rawSrc ? gallerySrc(rawSrc) : file ? gallerySrc(file) : '';
      if (!src) return null;
      const caption = cleanText(item.caption) || prettyCaption(file || rawSrc);
      return {
        src,
        caption,
        alt: cleanText(item.alt) || `今日插畫：${caption}`,
        file: file || rawSrc
      };
    })
    .filter(Boolean);
  return items.length > 0 ? items : DEFAULT_GALLERY.map((item) => ({ ...item }));
}

export function normalizeGalleryInterval(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return DEFAULT_INTERVAL_MS;
  return Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, Math.round(number)));
}

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export class DailyGallery {
  constructor(elements, options = {}) {
    this.image = elements.image;
    this.caption = elements.caption;
    this.counter = elements.counter;
    this.prevButton = elements.prevButton;
    this.nextButton = elements.nextButton;
    this.container = elements.container;
    this.runAfterLoad = typeof options.onReady === 'function' ? options.onReady : null;
    this.items = [];
    this.index = 0;
    this.intervalMs = DEFAULT_INTERVAL_MS;
    this.timer = null;
    this.hovering = false;
    this.failed = new Set();
    this.imageFailed = false;

    this.handlePrev = () => this.userStep(-1);
    this.handleNext = () => this.userStep(1);
    this.handleMouseEnter = () => {
      this.hovering = true;
      this.stop();
    };
    this.handleMouseLeave = () => {
      this.hovering = false;
      this.start();
    };
    this.handleFocusIn = () => {
      this.hovering = true;
      this.stop();
    };
    this.handleFocusOut = (event) => {
      if (this.container.contains(event.relatedTarget)) return;
      this.hovering = false;
      this.start();
    };
    this.handleVisibility = () => {
      if (document.hidden) this.stop();
      else this.start();
    };
    this.handleImageError = () => this.onImageError();

    if (this.prevButton) this.prevButton.addEventListener('click', this.handlePrev);
    if (this.nextButton) this.nextButton.addEventListener('click', this.handleNext);
    if (this.container) {
      this.container.addEventListener('mouseenter', this.handleMouseEnter);
      this.container.addEventListener('mouseleave', this.handleMouseLeave);
      this.container.addEventListener('focusin', this.handleFocusIn);
      this.container.addEventListener('focusout', this.handleFocusOut);
    }
    if (this.image) this.image.addEventListener('error', this.handleImageError);
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  async init() {
    await this.load();
    this.render();
    this.start();
    if (this.runAfterLoad) this.runAfterLoad();
  }

  async load() {
    let manifest = null;
    try {
      const response = await fetch('./images/gallery.json', { cache: 'no-store' });
      if (response.ok) manifest = await response.json();
    } catch (error) {
      manifest = null;
    }
    let files = null;
    try {
      const response = await fetch('./api/gallery', { cache: 'no-store' });
      if (response.ok) {
        const data = await response.json();
        if (data && Array.isArray(data.images)) files = data.images;
      }
    } catch (error) {
      files = null;
    }
    this.items = resolveGalleryItems(files, manifest);
    this.intervalMs = normalizeGalleryInterval(manifest && manifest.intervalMs);
    this.index = 0;
    this.failed.clear();
  }

  render() {
    if (!this.items.length) return;
    const item = this.items[this.index];
    this.imageFailed = false;
    if (this.image) {
      this.image.classList.remove('is-broken');
      this.image.src = item.src;
      this.image.alt = item.alt || item.caption;
    }
    if (this.caption) this.caption.textContent = item.caption;
    if (this.counter) this.counter.textContent = `${this.index + 1} / ${this.items.length}`;
    const single = this.items.length <= 1;
    if (this.prevButton) this.prevButton.disabled = single;
    if (this.nextButton) this.nextButton.disabled = single;
    if (this.container) {
      this.container.dataset.count = String(this.items.length);
      this.container.classList.toggle('is-single', single);
    }
  }

  onImageError() {
    const item = this.items[this.index];
    if (item) this.failed.add(item.src);
    if (this.items.length > 1 && this.failed.size < this.items.length) {
      this.step(1, { skipFailed: true });
      return;
    }
    this.imageFailed = true;
    if (this.image) this.image.classList.add('is-broken');
    if (this.caption) this.caption.textContent = '未能載入圖片，請把圖片放入 images/gallery';
  }

  step(delta, options = {}) {
    if (this.items.length <= 1) return;
    let next = this.index;
    for (let attempt = 0; attempt < this.items.length; attempt += 1) {
      next = (next + delta + this.items.length) % this.items.length;
      if (!options.skipFailed || !this.failed.has(this.items[next].src)) break;
    }
    this.index = next;
    this.render();
  }

  userStep(delta) {
    this.step(delta);
    this.restart();
  }

  start() {
    this.stop();
    if (this.items.length <= 1 || prefersReducedMotion() || document.hidden || this.hovering) return;
    this.timer = window.setInterval(() => {
      if (this.imageFailed) return;
      this.step(1);
    }, this.intervalMs);
  }

  restart() {
    this.stop();
    this.start();
  }

  stop() {
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  destroy() {
    this.stop();
    if (this.prevButton) this.prevButton.removeEventListener('click', this.handlePrev);
    if (this.nextButton) this.nextButton.removeEventListener('click', this.handleNext);
    if (this.container) {
      this.container.removeEventListener('mouseenter', this.handleMouseEnter);
      this.container.removeEventListener('mouseleave', this.handleMouseLeave);
      this.container.removeEventListener('focusin', this.handleFocusIn);
      this.container.removeEventListener('focusout', this.handleFocusOut);
    }
    if (this.image) this.image.removeEventListener('error', this.handleImageError);
    document.removeEventListener('visibilitychange', this.handleVisibility);
  }
}
