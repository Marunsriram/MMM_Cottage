/**
 * js/components/toast.js — lightweight toast notifications.
 * Any module can call: toast.success('Saved'), toast.error('Failed'), toast.info('...')
 */

function ensureStack() {
  let stack = document.querySelector('.toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'toast-stack';
    stack.setAttribute('role', 'status');
    stack.setAttribute('aria-live', 'polite');
    document.body.appendChild(stack);
  }
  return stack;
}

const ICONS = {
  success: 'bi-check-circle-fill',
  error: 'bi-exclamation-octagon-fill',
  info: 'bi-info-circle-fill'
};

function show(message, type = 'info', duration = 3800) {
  const stack = ensureStack();
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.innerHTML = `<i class="bi ${ICONS[type]}"></i><span>${message}</span>`;
  stack.appendChild(el);

  const remove = () => {
    el.style.transition = 'opacity 0.16s ease';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 180);
  };

  const timer = setTimeout(remove, duration);
  el.addEventListener('click', () => {
    clearTimeout(timer);
    remove();
  });
}

export const toast = {
  success: (msg, duration) => show(msg, 'success', duration),
  error: (msg, duration) => show(msg, 'error', duration),
  info: (msg, duration) => show(msg, 'info', duration)
};
