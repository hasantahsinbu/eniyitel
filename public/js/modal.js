/* ==========================================================================
   En İyi Tel — erişilebilir modal yönetimi
   Açılışta odak tuzağı, Escape ile kapatma, kapanışta odağı geri verme.
   ========================================================================== */
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(', ');

let activeModal = null;
let restoreFocusTo = null;
let modalA11yReady = false;

function getFocusable(modal) {
  if (!modal) return [];
  return Array.from(modal.querySelectorAll(FOCUSABLE_SELECTOR))
    .filter((el) => !el.hasAttribute('hidden') && !el.closest('[hidden]') && el.getClientRects().length > 0);
}

function focusFirst(modal) {
  const target = modal.querySelector('.modal-close') || getFocusable(modal)[0] || modal.querySelector('.modal-panel') || modal;
  if (target === modal || target.classList?.contains('modal-panel')) {
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  }
  try {
    target.focus({ preventScroll: true });
  } catch {
    target.focus();
  }
}

function onModalKeydown(event) {
  if (!activeModal) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeModal(activeModal);
    return;
  }
  if (event.key !== 'Tab') return;

  const focusable = getFocusable(activeModal);
  if (!focusable.length) {
    event.preventDefault();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const current = document.activeElement;
  if (event.shiftKey) {
    if (current === first || !activeModal.contains(current)) {
      event.preventDefault();
      last.focus();
    }
  } else if (current === last || !activeModal.contains(current)) {
    event.preventDefault();
    first.focus();
  }
}

function onModalFocusIn(event) {
  if (!activeModal || activeModal.contains(event.target)) return;
  const target = getFocusable(activeModal)[0] || activeModal.querySelector('.modal-close');
  if (target) target.focus({ preventScroll: true });
}

export function initModalA11y() {
  if (modalA11yReady || typeof document === 'undefined') return;
  modalA11yReady = true;
  document.addEventListener('keydown', onModalKeydown);
  document.addEventListener('focusin', onModalFocusIn);
  document.querySelectorAll('.modal').forEach((modal) => {
    if (modal.classList.contains('hidden')) modal.setAttribute('aria-hidden', 'true');
  });
}

export function openModal(id) {
  const modal = typeof id === 'string' ? document.getElementById(id) : id;
  if (!modal) return;
  if (!activeModal) {
    const current = document.activeElement;
    restoreFocusTo = current && current !== document.body ? current : null;
  }
  activeModal = modal;
  modal.classList.remove('hidden');
  modal.removeAttribute('aria-hidden');
  document.body.style.overflow = 'hidden';
  const body = modal.querySelector('.modal-body');
  if (body) body.scrollTop = 0;
  focusFirst(modal);
}

export function closeModal(modal) {
  const target = typeof modal === 'string' ? document.getElementById(modal) : modal;
  if (!target || target.classList.contains('hidden')) return;
  target.classList.add('hidden');
  target.setAttribute('aria-hidden', 'true');
  if (activeModal === target) activeModal = null;

  const stillOpen = document.querySelector('.modal:not(.hidden)');
  if (stillOpen) {
    activeModal = stillOpen;
    return;
  }

  document.body.style.overflow = '';
  const restore = restoreFocusTo;
  restoreFocusTo = null;
  if (restore && restore.isConnected && typeof restore.focus === 'function') {
    try {
      restore.focus({ preventScroll: true });
    } catch {
      restore.focus();
    }
  }
}

if (typeof window !== 'undefined') {
  window.EnIyiTelModal = Object.freeze({ openModal, closeModal });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initModalA11y, { once: true });
  else initModalA11y();
}
