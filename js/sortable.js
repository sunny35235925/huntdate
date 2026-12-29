// Pointer / keyboard sorting for the quest board. The whole card can be dragged
// with a mouse; touch and keyboard users get a dedicated grip handle. The
// controller only reports the new visible order — app.js persists it.

const DRAG_THRESHOLD_MOUSE = 7;
const DRAG_THRESHOLD_HANDLE = 4;
const CLICK_SUPPRESS_MS = 320;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export class QuestBoardSorter {
  constructor(options = {}) {
    this.container = options.container;
    this.onReorder = typeof options.onReorder === 'function' ? options.onReorder : null;
    this.onDragStart = typeof options.onDragStart === 'function' ? options.onDragStart : null;
    this.onDragEnd = typeof options.onDragEnd === 'function' ? options.onDragEnd : null;

    this.pending = null;
    this.suppressClick = false;
    this.suppressTimer = null;

    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerUp = this.handlePointerUp.bind(this);
    this.handlePointerCancel = this.handlePointerCancel.bind(this);
    this.handleClickCapture = this.handleClickCapture.bind(this);
    this.handleKeydown = this.handleKeydown.bind(this);
    this.handleBlur = this.handleBlur.bind(this);

    this.container.addEventListener('pointerdown', this.handlePointerDown);
    this.container.addEventListener('pointermove', this.handlePointerMove);
    this.container.addEventListener('pointerup', this.handlePointerUp);
    this.container.addEventListener('pointercancel', this.handlePointerCancel);
    this.container.addEventListener('click', this.handleClickCapture, true);
    this.container.addEventListener('keydown', this.handleKeydown);
    window.addEventListener('blur', this.handleBlur);
  }

  destroy() {
    this.cancelDrag();
    this.container.removeEventListener('pointerdown', this.handlePointerDown);
    this.container.removeEventListener('pointermove', this.handlePointerMove);
    this.container.removeEventListener('pointerup', this.handlePointerUp);
    this.container.removeEventListener('pointercancel', this.handlePointerCancel);
    this.container.removeEventListener('click', this.handleClickCapture, true);
    this.container.removeEventListener('keydown', this.handleKeydown);
    window.removeEventListener('blur', this.handleBlur);
  }

  getCards() {
    return Array.from(this.container.querySelectorAll('.quest-card'));
  }

  getVisibleIds() {
    return this.getCards()
      .map((card) => card.dataset.questId)
      .filter(Boolean);
  }

  getColumnCount() {
    const template = window.getComputedStyle(this.container).gridTemplateColumns;
    if (!template || template === 'none') return 1;
    return template.trim().split(/\s+/).length;
  }

  suppressClickForAWhile() {
    this.suppressClick = true;
    if (this.suppressTimer) window.clearTimeout(this.suppressTimer);
    this.suppressTimer = window.setTimeout(() => {
      this.suppressClick = false;
      this.suppressTimer = null;
    }, CLICK_SUPPRESS_MS);
  }

  handleClickCapture(event) {
    if (!this.suppressClick) return;
    this.suppressClick = false;
    if (this.suppressTimer) {
      window.clearTimeout(this.suppressTimer);
      this.suppressTimer = null;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  handlePointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    if (this.pending) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const card = target.closest('.quest-card');
    if (!card || !this.container.contains(card)) return;
    if (card.classList.contains('quest-card--archived')) return;

    const handle = target.closest('[data-drag-handle]');
    const interactive = target.closest('button, a, input, textarea, select, label, summary');
    const isTouchLike = event.pointerType === 'touch' || event.pointerType === 'pen';
    if (interactive && !handle) return;
    if (isTouchLike && !handle) return;

    const rect = card.getBoundingClientRect();
    this.pending = {
      pointerId: event.pointerId,
      pointerType: event.pointerType || 'mouse',
      card,
      fromHandle: Boolean(handle),
      startX: event.clientX,
      startY: event.clientY,
      offsetX: clamp(event.clientX - rect.left, 0, rect.width),
      offsetY: clamp(event.clientY - rect.top, 0, rect.height),
      started: false,
      ghost: null,
      originalOrder: null,
      lastTargetKey: null
    };
    try {
      card.setPointerCapture(event.pointerId);
    } catch (error) {
      // Pointer capture is an optimisation; document-level tracking still works.
    }
  }

  handlePointerMove(event) {
    const pending = this.pending;
    if (!pending || event.pointerId !== pending.pointerId) return;
    if (!pending.started) {
      const dx = event.clientX - pending.startX;
      const dy = event.clientY - pending.startY;
      const threshold = pending.fromHandle ? DRAG_THRESHOLD_HANDLE : DRAG_THRESHOLD_MOUSE;
      if (Math.hypot(dx, dy) < threshold) return;
      this.startDrag(event, pending);
    }
    if (!pending.started) return;
    if (event.cancelable) event.preventDefault();
    this.moveGhost(pending, event.clientX, event.clientY);
    this.reorderAround(pending, event.clientX, event.clientY);
  }

  startDrag(event, pending) {
    const { card } = pending;
    const rect = card.getBoundingClientRect();
    const ghost = card.cloneNode(true);
    ghost.classList.remove('is-new', 'is-completing', 'is-drag-placeholder');
    ghost.classList.add('quest-drag-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.removeAttribute('data-quest-id');
    ghost.removeAttribute('tabindex');
    ghost.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
    ghost.querySelectorAll('button, a, input, textarea, select').forEach((element) => {
      element.setAttribute('tabindex', '-1');
    });
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.left = '0';
    ghost.style.top = '0';
    ghost.style.transform = '';
    document.body.appendChild(ghost);

    pending.started = true;
    pending.ghost = ghost;
    pending.originalOrder = this.getVisibleIds();
    pending.lastTargetKey = null;
    this.getCards().forEach((item) => {
      item._questSortRect = item === card ? undefined : item.getBoundingClientRect();
    });
    pending.card.classList.add('is-drag-placeholder');
    this.container.classList.add('is-sorting');
    document.body.classList.add('is-sorting');
    const handle = card.querySelector('[data-drag-handle]');
    if (handle) handle.setAttribute('aria-grabbed', 'true');
    if (this.onDragStart) this.onDragStart(card);
    this.moveGhost(pending, event.clientX, event.clientY);
  }

  moveGhost(pending, clientX, clientY) {
    if (!pending.ghost) return;
    const x = clientX - pending.offsetX;
    const y = clientY - pending.offsetY;
    pending.ghost.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(2.4deg) scale(1.035)`;
  }

  findDropTarget(pending, clientX, clientY) {
    const cards = this.getCards().filter((card) => card !== pending.card);
    if (cards.length === 0) return null;
    const rects = cards.map((card) => ({ card, rect: card.getBoundingClientRect() }));
    const minTop = Math.min(...rects.map((item) => item.rect.top));
    const maxBottom = Math.max(...rects.map((item) => item.rect.bottom));
    const last = rects[rects.length - 1];
    const first = rects[0];
    if (clientY < minTop) return { card: first.card, position: 'before' };
    if (clientY > maxBottom) return { card: last.card, position: 'after' };

    let nearest = null;
    let nearestDistance = Infinity;
    for (const item of rects) {
      const { rect } = item;
      const closestX = clamp(clientX, rect.left, rect.right);
      const closestY = clamp(clientY, rect.top, rect.bottom);
      const distance = Math.hypot(clientX - closestX, clientY - closestY);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = item;
      }
    }
    if (!nearest) return null;
    const columns = this.getColumnCount();
    const after =
      columns > 1
        ? clientX > nearest.rect.left + nearest.rect.width / 2
        : clientY > nearest.rect.top + nearest.rect.height / 2;
    return { card: nearest.card, position: after ? 'after' : 'before' };
  }

  reorderAround(pending, clientX, clientY) {
    const target = this.findDropTarget(pending, clientX, clientY);
    if (!target) return;
    const targetCard = target.card;
    const targetKey = `${targetCard.dataset.questId}:${target.position}`;
    if (targetKey === pending.lastTargetKey) return;
    if (target.position === 'before') {
      if (targetCard.previousElementSibling === pending.card) return;
      targetCard.before(pending.card);
    } else {
      if (targetCard.nextElementSibling === pending.card) return;
      targetCard.after(pending.card);
    }
    pending.lastTargetKey = targetKey;
    this.flipSiblings(pending.card);
  }

  /**
   * FLIP: siblings were measured before the placeholder moved. Animate them
   * from that old layout position back to their new slot so the board feels
   * physical instead of jumping.
   */
  flipSiblings(excludeCard) {
    const cards = this.getCards().filter((card) => card !== excludeCard);
    cards.forEach((card) => {
      card.style.transition = 'none';
      card.style.transform = '';
    });
    const placements = cards.map((card) => ({ card, rect: card.getBoundingClientRect() }));
    for (const { card, rect } of placements) {
      const previous = card._questSortRect;
      card._questSortRect = rect;
      if (!previous) continue;
      const dx = previous.left - rect.left;
      const dy = previous.top - rect.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      card.style.transition = 'none';
      card.style.transform = `translate(${dx}px, ${dy}px) rotate(var(--tilt, 0deg))`;
      void card.offsetWidth;
      window.requestAnimationFrame(() => {
        card.style.transition = '';
        card.style.transform = '';
      });
    }
  }

  handlePointerUp(event) {
    const pending = this.pending;
    if (!pending || event.pointerId !== pending.pointerId) return;
    this.pending = null;
    try {
      pending.card.releasePointerCapture(event.pointerId);
    } catch (error) {
      // Nothing to release.
    }
    if (!pending.started) return;
    if (event.cancelable) event.preventDefault();
    this.endDrag(pending, false);
  }

  handlePointerCancel(event) {
    const pending = this.pending;
    if (!pending || event.pointerId !== pending.pointerId) return;
    this.pending = null;
    if (pending.started) this.endDrag(pending, true);
  }

  handleBlur() {
    const pending = this.pending;
    this.pending = null;
    if (pending && pending.started) this.endDrag(pending, true);
  }

  restoreOrder(pending) {
    if (!pending.originalOrder) return;
    const cards = this.getCards();
    const byId = new Map(cards.map((card) => [card.dataset.questId, card]));
    for (const id of pending.originalOrder) {
      const card = byId.get(id);
      if (card) this.container.appendChild(card);
    }
  }

  endDrag(pending, cancelled) {
    const { card, ghost } = pending;
    if (ghost) ghost.remove();
    card.classList.remove('is-drag-placeholder');
    card.style.transform = '';
    card.style.transition = '';
    this.getCards().forEach((item) => {
      item._questSortRect = undefined;
      if (item !== card) {
        item.style.transition = '';
        item.style.transform = '';
      }
    });
    const handle = card.querySelector('[data-drag-handle]');
    if (handle) handle.removeAttribute('aria-grabbed');
    this.container.classList.remove('is-sorting');
    document.body.classList.remove('is-sorting');

    if (cancelled) {
      this.restoreOrder(pending);
      this.suppressClickForAWhile();
      if (this.onDragEnd) this.onDragEnd({ cancelled: true, changed: false });
      return;
    }

    const orderedIds = this.getVisibleIds();
    const changed = orderedIds.join('|') !== pending.originalOrder.join('|');
    this.suppressClickForAWhile();
    if (changed && this.onReorder) {
      this.onReorder({
        orderedIds,
        source: 'pointer',
        movedId: pending.originalOrder.includes(card.dataset.questId)
          ? card.dataset.questId
          : pending.originalOrder[0]
      });
    }
    if (this.onDragEnd) this.onDragEnd({ cancelled: false, changed });
  }

  cancelDrag() {
    if (this.pending && this.pending.started) {
      this.endDrag(this.pending, true);
    }
    this.pending = null;
  }

  handleKeydown(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const handle = target.closest('[data-drag-handle]');
    if (!handle) return;
    const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const card = handle.closest('.quest-card');
    if (!card) return;
    const cards = this.getCards();
    const index = cards.indexOf(card);
    if (index === -1) return;
    let targetIndex = index;
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') targetIndex = index - 1;
    else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') targetIndex = index + 1;
    else if (event.key === 'Home') targetIndex = 0;
    else if (event.key === 'End') targetIndex = cards.length - 1;
    event.preventDefault();
    if (targetIndex < 0 || targetIndex >= cards.length || targetIndex === index) return;
    const orderedIds = cards.map((item) => item.dataset.questId);
    const movedId = orderedIds[index];
    orderedIds.splice(index, 1);
    orderedIds.splice(targetIndex, 0, movedId);
    if (this.onReorder) {
      this.onReorder({
        orderedIds,
        source: 'keyboard',
        movedId,
        position: targetIndex + 1
      });
    }
  }
}
