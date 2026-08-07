/**
 * js/components/modal.js — reusable modal dialog.
 *
 * Usage:
 *   const close = openModal({ title: 'Add Room', bodyHtml: '<form>...</form>' });
 *   // later: close();
 */

export function openModal({ title, bodyHtml, onMount, closeOnOverlayClick = true }) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal__header">
        <h2 id="modal-title">${title}</h2>
        <button type="button" class="icon-btn" id="modal-close-btn" aria-label="Close">
          <i class="bi bi-x-lg"></i>
        </button>
      </div>
      <div class="modal__body">${bodyHtml}</div>
    </div>`;

  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';

  function close() {
    overlay.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKeydown);
  }

  function onKeydown(e) {
    if (e.key === 'Escape') close();
  }

  overlay.querySelector('#modal-close-btn').addEventListener('click', close);
  if (closeOnOverlayClick) {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
  }
  document.addEventListener('keydown', onKeydown);

  if (typeof onMount === 'function') {
    onMount(overlay, close);
  }

  return close;
}
