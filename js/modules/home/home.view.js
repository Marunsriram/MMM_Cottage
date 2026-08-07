/**
 * js/modules/home/home.view.js
 *
 * Home is the ONLY dashboard (the separate Dashboard nav item was
 * removed — see js/components/sidebar.js). Shows a personalized
 * greeting, 7 clickable summary cards (each opens a modal with the
 * relevant detail list, reusing data already fetched for the cards —
 * no extra API calls), and the existing Quick Actions nav-card grid,
 * kept exactly as it was.
 */

import { getGreeting, formatLongDate, formatTime, startClock, toISODate } from '../../utils/date.js';
import { store } from '../../state/store.js';
import { getBookings } from '../bookings/bookings.api.js';
import { getRooms } from '../rooms/rooms.api.js';
import { getReportSummary } from '../reports/reports.api.js';
import { formatCurrency, formatPhone, statusBadgeClass } from '../../utils/format.js';
import { openModal } from '../../components/modal.js';
import { NAV_ITEMS } from '../../components/sidebar.js';

const CARD_DESCRIPTIONS_MAP = {
  rooms: 'Manage rooms & status',
  bookings: 'Pre-bookings & stays',
  customers: 'Guest profiles & history',
  partners: 'Drivers, agencies, guides',
  reports: 'Revenue & occupancy',
  expenses: 'Track business costs',
  invoices: 'Generate & print bills',
  settings: 'Business configuration'
};

// Cached from the last successful load, so clicking a card doesn't
// re-fetch data that's already on screen.
let cachedBookings = [];
let cachedRooms = [];
let cachedToday = '';

export const homeController = {
  async mount(container) {
    const settings = store.get('settings') || {};
    container.innerHTML = render(settings.ownerName || 'Owner');

    const stopClock = startClock((now) => {
      const greetingEl = document.getElementById('home-greeting');
      const dateEl = document.getElementById('home-date');
      const timeEl = document.getElementById('home-time');
      if (greetingEl) greetingEl.textContent = `${getGreeting(now)},`;
      if (dateEl) dateEl.textContent = formatLongDate(now);
      if (timeEl) timeEl.textContent = formatTime(now);
    }, 1000);

    loadTodayStats(container);

    return stopClock;
  }
};

/**
 * The 7 dashboard cards, computed from already-existing APIs —
 * getBookings() (Bookings), getRooms() (Rooms), getReportSummary()
 * (Reports' Today's Income). Pending Balance has no existing "all-time"
 * endpoint, so it's summed client-side from the same getBookings() call
 * already being made for the other counts (no extra API call).
 */
async function loadTodayStats(container) {
  const region = container.querySelector('#home-today-stats');
  if (!region) return;

  try {
    const today = toISODate(new Date());
    const [bookings, rooms, report] = await Promise.all([
      getBookings({}),
      getRooms({ includeInactive: false }),
      getReportSummary({ dateFrom: today, dateTo: today })
    ]);

    cachedBookings = bookings;
    cachedRooms = rooms;
    cachedToday = today;

    const todaysBookings = bookings.filter((b) => b.createdAt && b.createdAt.slice(0, 10) === today);
    const checkIns = bookings.filter((b) => b.checkInDate === today);
    const checkOuts = bookings.filter((b) => b.checkOutDate === today);
    const availableRooms = rooms.filter((r) => r.status === 'Available');
    const occupiedBookings = bookings.filter((b) => b.status === 'CheckedIn');
    const todaysCompletedPayments = bookings.filter((b) => {
      if (b.status !== 'Completed') return false;
      const attributionDate = b.checkOutDate || b.checkInDate;
      return attributionDate === today;
    });
    const pendingBookings = bookings.filter((b) => b.status !== 'Cancelled' && Number(b.balance) > 0);
    const pendingBalance = pendingBookings.reduce((sum, b) => sum + Number(b.balance), 0);

    const cards = [
      { icon: 'bi-journal-plus', value: todaysBookings.length, label: "Today's Bookings", key: 'todaysBookings' },
      { icon: 'bi-box-arrow-in-right', value: checkIns.length, label: "Today's Check-ins", key: 'checkIns' },
      { icon: 'bi-box-arrow-right', value: checkOuts.length, label: "Today's Check-outs", key: 'checkOuts' },
      { icon: 'bi-door-open', value: availableRooms.length, label: 'Available Rooms', key: 'availableRooms' },
      { icon: 'bi-door-closed', value: occupiedBookings.length, label: 'Occupied Rooms', key: 'occupiedRooms' },
      { icon: 'bi-cash-coin', value: formatCurrency(report.today.income), label: "Today's Revenue", key: 'todaysRevenue' },
      { icon: 'bi-exclamation-circle', value: formatCurrency(pendingBalance), label: 'Pending Balance', key: 'pendingBalance' }
    ];

    region.innerHTML = cards.map((c) => `
      <button type="button" class="stat-card home-stat-card" data-card="${c.key}" style="text-align:left; cursor:pointer; border:1px solid var(--border);">
        <div class="stat-card__icon"><i class="bi ${c.icon}"></i></div>
        <div><div class="stat-card__value">${c.value}</div><div class="stat-card__label">${c.label}</div></div>
      </button>`).join('');

    wireCardClicks(region);
  } catch (err) {
    region.innerHTML = ''; // non-critical widget — fail quietly, rest of Home still works
  }
}

function wireCardClicks(region) {
  region.querySelectorAll('.home-stat-card').forEach((btn) => {
    btn.addEventListener('click', () => openCardDetailModal(btn.dataset.card));
  });
}

function openCardDetailModal(cardKey) {
  const today = cachedToday;

  if (cardKey === 'todaysBookings') {
    const rows = cachedBookings.filter((b) => b.createdAt && b.createdAt.slice(0, 10) === today);
    return openListModal("Today's Bookings", ['Booking ID', 'Customer Name', 'Mobile Number', 'Room Number', 'Booking Status'], rows.map((b) => [
      b.bookingId, escapeHtml(b.customerName), formatPhone(b.mobile), b.roomNumber || '—', statusBadge(b.status)
    ]));
  }

  if (cardKey === 'checkIns') {
    const rows = cachedBookings.filter((b) => b.checkInDate === today);
    return openListModal("Today's Check-ins", ['Customer Name', 'Room Number', 'Check-in Time', 'Booking Status'], rows.map((b) => [
      escapeHtml(b.customerName), b.roomNumber || '—', b.checkInTime || '—', statusBadge(b.status)
    ]));
  }

  if (cardKey === 'checkOuts') {
    const rows = cachedBookings.filter((b) => b.checkOutDate === today);
    return openListModal("Today's Check-outs", ['Customer Name', 'Room Number', 'Check-out Time', 'Pending Balance'], rows.map((b) => [
      escapeHtml(b.customerName), b.roomNumber || '—', b.checkOutTime || '—', Number(b.balance) > 0 ? formatCurrency(b.balance) : '—'
    ]));
  }

  if (cardKey === 'availableRooms') {
    const rows = cachedRooms.filter((r) => r.status === 'Available');
    return openListModal('Available Rooms', ['Room Number', 'Room Name'], rows.map((r) => [r.roomNumber, escapeHtml(r.roomName)]));
  }

  if (cardKey === 'occupiedRooms') {
    const rows = cachedBookings.filter((b) => b.status === 'CheckedIn');
    return openListModal('Occupied Rooms', ['Room Number', 'Customer Name'], rows.map((b) => [b.roomNumber || '—', escapeHtml(b.customerName)]));
  }

  if (cardKey === 'todaysRevenue') {
    const rows = cachedBookings.filter((b) => {
      if (b.status !== 'Completed') return false;
      const attributionDate = b.checkOutDate || b.checkInDate;
      return attributionDate === today;
    });
    return openListModal("Today's Revenue", ['Booking ID', 'Customer Name', 'Room Number', 'Total'], rows.map((b) => [
      b.bookingId, escapeHtml(b.customerName), b.roomNumber || '—', formatCurrency(b.total)
    ]));
  }

  if (cardKey === 'pendingBalance') {
    const rows = cachedBookings.filter((b) => b.status !== 'Cancelled' && Number(b.balance) > 0);
    return openListModal('Pending Balance', ['Booking ID', 'Customer Name', 'Room Number', 'Balance'], rows.map((b) => [
      b.bookingId, escapeHtml(b.customerName), b.roomNumber || '—', formatCurrency(b.balance)
    ]));
  }
}

function statusBadge(status) {
  const label = status === 'CheckedIn' ? 'Checked In' : status;
  return `<span class="badge ${statusBadgeClass(status)}">${label}</span>`;
}

function openListModal(title, headers, rows) {
  const bodyHtml = rows.length === 0
    ? `<p class="hint">Nothing to show here right now.</p>`
    : `
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map((row) => `<tr>${row.map((cell, i) => `<td data-label="${headers[i]}">${cell}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>`;

  openModal({ title, bodyHtml });
}

function render(ownerName) {
  const cards = NAV_ITEMS.filter((item) => item.route !== 'home')
    .map(
      (item) => `
      <a href="#/${item.route}" class="nav-card">
        <div class="nav-card__icon"><i class="bi ${item.icon}"></i></div>
        <div>
          <div class="nav-card__title">${item.label}</div>
          <div class="nav-card__desc">${CARD_DESCRIPTIONS_MAP[item.route] || ''}</div>
        </div>
      </a>`
    )
    .join('');

  return `
    <section class="card" style="margin-bottom:24px; background:linear-gradient(135deg, var(--navy-950), var(--navy-700)); color:white; border:none;">
      <div id="home-greeting" style="font-size:var(--fs-lg); font-weight:700; opacity:0.9;">Good Day,</div>
      <div style="font-size:var(--fs-2xl); font-weight:800; margin-top:2px;">${escapeHtml(ownerName)}</div>
      <div style="display:flex; gap:20px; margin-top:16px; flex-wrap:wrap;">
        <div><i class="bi bi-calendar3"></i> <span id="home-date">Loading…</span></div>
        <div><i class="bi bi-clock"></i> <span id="home-time">--:--</span></div>
      </div>
    </section>

    <div class="nav-card-grid" id="home-today-stats" style="grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); margin-bottom:24px;">
      ${Array.from({ length: 7 }).map(() => `<div class="skeleton" style="height:88px; border-radius:20px;"></div>`).join('')}
    </div>

    <h2 style="font-size:var(--fs-md); margin-bottom:16px; color:var(--text-primary);">Quick Access</h2>
    <div class="nav-card-grid">
      ${cards}
    </div>`;
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
