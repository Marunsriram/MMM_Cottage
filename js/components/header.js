/**
 * js/components/header.js — sticky top header with global search + live clock
 */

import { formatLongDate, formatTime, startClock } from '../utils/date.js';
import { initials } from '../utils/format.js';

export function renderHeader(ownerName = 'Owner') {
  return `
    <header class="app-header">
      <div class="app-header__search">
        <i class="bi bi-search"></i>
        <input
          type="search"
          id="global-search-input"
          placeholder="Search bookings, guests, rooms, invoice #..."
          aria-label="Global search"
        />
      </div>
      <div class="app-header__right">
        <div class="app-header__clock">
          <div class="time" id="header-clock-time">--:--</div>
          <div class="date" id="header-clock-date">Loading date…</div>
        </div>
        <div class="app-header__avatar" title="${ownerName}">${initials(ownerName)}</div>
      </div>
    </header>`;
}

/**
 * Wires the live clock. Call once after renderHeader() is inserted into the DOM.
 * Returns a stop function to detach the interval (called by the router on unmount).
 */
export function mountHeaderClock() {
  const timeEl = document.getElementById('header-clock-time');
  const dateEl = document.getElementById('header-clock-date');
  if (!timeEl || !dateEl) return () => {};

  return startClock((now) => {
    timeEl.textContent = formatTime(now);
    dateEl.textContent = formatLongDate(now);
  }, 1000);
}

/**
 * Wires the global search box to a callback fired on Enter, debounced
 * as-you-type is intentionally NOT done here — search is a real API call
 * (globalSearch), so we only fire on explicit submit to avoid hammering
 * the Apps Script quota on every keystroke.
 */
export function mountHeaderSearch(onSearch) {
  const input = document.getElementById('global-search-input');
  if (!input) return;
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && input.value.trim()) {
      onSearch(input.value.trim());
    }
  });
}
