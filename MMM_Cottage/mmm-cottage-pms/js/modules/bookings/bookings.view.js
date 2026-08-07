/**
 * js/modules/bookings/bookings.view.js
 *
 * SCOPE OF THIS FILE (accumulated across development phases):
 *   - Booking List: fetch, display, search, filter, status counters.
 *   - "+ New Booking" -> newBooking.form.js (create a regular booking).
 *   - "+ Pre Booking" -> preBooking.form.js (create a pre-booking, no room).
 *   - "View" -> read-only details modal, available on every row regardless
 *     of status (non-destructive, so never hidden).
 *   - "Edit" (Reserved regular bookings only) and "Convert to Booking"
 *     (Reserved pre-bookings only) both open bookingDetails.form.js.
 *   - "Cancel" (Reserved bookings only, both types) opens a small
 *     confirm-with-optional-reason modal, then calls cancelBooking().
 *   - Check In / Check Out: status-conditional, Check Out requires
 *     confirmation.
 *   - Customers, Reports, Expenses, Partners, Settings: intentionally
 *     NOT touched by this file.
 */

import { getBookings, checkInBooking, checkOutBooking, cancelBooking } from './bookings.api.js';
import { getRooms } from '../rooms/rooms.api.js';
import { openNewBookingFormModal } from './newBooking.form.js';
import { openPreBookingFormModal } from './preBooking.form.js';
import { openBookingDetailsFormModal } from './bookingDetails.form.js';
import { openRecordPaymentModal } from './recordPayment.form.js';
import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { formatCurrency, formatPhone, statusBadgeClass } from '../../utils/format.js';
import { formatShortDate } from '../../utils/date.js';

// 'PreBooking' is a distinct filter dimension (bookingType, not status) —
// handled specially in loadBookings() below.
const STATUS_FILTER_OPTIONS = [
  { value: 'Reserved', label: 'Reserved' },
  { value: 'CheckedIn', label: 'Checked In' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Cancelled', label: 'Cancelled' },
  { value: 'PreBooking', label: 'Pre Booking' }
];

const COUNTER_DEFS = [
  { key: 'Reserved', label: 'Reserved', icon: 'bi-bookmark-star' },
  { key: 'CheckedIn', label: 'Checked In', icon: 'bi-box-arrow-in-right' },
  { key: 'Completed', label: 'Completed', icon: 'bi-check-circle' },
  { key: 'Cancelled', label: 'Cancelled', icon: 'bi-x-circle' },
  { key: 'PreBooking', label: 'Pre-Booking', icon: 'bi-bookmark-plus' }
];

let allRooms = [];
let filters = { search: '', status: 'all', roomId: 'all', date: '' };
let searchDebounce;

export const bookingsController = {
  async mount(container) {
    filters = { search: '', status: 'all', roomId: 'all', date: '' };
    container.innerHTML = renderShell();

    try {
      allRooms = await getRooms({ includeInactive: false });
    } catch (err) {
      // Room filter is a nice-to-have here; don't block the whole list over it.
      allRooms = [];
      console.warn('Could not load rooms for the filter dropdown:', err.message);
    }

    wireFilters(container);
    await Promise.all([loadCounts(container), loadBookings(container)]);

    return () => {};
  }
};

function renderShell() {
  return `
    <div class="page-header">
      <div>
        <h1>Bookings</h1>
        <p>Pre-bookings and regular bookings, in one place.</p>
      </div>
      <div style="display:flex; gap:10px;">
        <button class="btn btn--outline" id="new-pre-booking-btn"><i class="bi bi-bookmark-plus"></i> Pre Booking</button>
        <button class="btn btn--primary" id="new-booking-btn"><i class="bi bi-plus-lg"></i> New Booking</button>
      </div>
    </div>

    <div id="bookings-counters" class="nav-card-grid" style="grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); margin-bottom:20px;"></div>

    <div class="card" style="margin-bottom:20px; display:flex; gap:16px; flex-wrap:wrap; align-items:flex-end;">
      <div class="field" style="min-width:240px; flex:1;">
        <label for="booking-search">Search</label>
        <input class="input" id="booking-search" placeholder="Name, mobile, or Booking ID…" />
      </div>
      <div class="field">
        <label for="booking-filter-status">Status</label>
        <select class="select" id="booking-filter-status">
          <option value="all">All</option>
          ${STATUS_FILTER_OPTIONS.map((o) => `<option value="${o.value}">${o.label}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="booking-filter-room">Room</label>
        <select class="select" id="booking-filter-room">
          <option value="all">All Rooms</option>
        </select>
      </div>
      <div class="field">
        <label for="booking-filter-date">Check-in Date</label>
        <input class="input" id="booking-filter-date" type="date" />
      </div>
      <button class="btn btn--outline btn--sm" id="booking-filter-clear">Clear</button>
    </div>

    <div id="bookings-list-region"></div>
  `;
}

function populateRoomFilter(container) {
  const select = container.querySelector('#booking-filter-room');
  if (!select) return;
  const options = allRooms
    .map((r) => `<option value="${r.roomId}">${escapeHtml(r.roomNumber)} — ${escapeHtml(r.roomName)}</option>`)
    .join('');
  select.insertAdjacentHTML('beforeend', options);
}

function wireFilters(container) {
  populateRoomFilter(container);

  container.querySelector('#new-booking-btn').addEventListener('click', () => {
    openNewBookingFormModal({
      onSaved: () => refreshAll(container)
    });
  });

  container.querySelector('#new-pre-booking-btn').addEventListener('click', () => {
    openPreBookingFormModal({
      onSaved: () => refreshAll(container)
    });
  });

  const searchInput = container.querySelector('#booking-search');
  searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      filters.search = searchInput.value.trim();
      loadBookings(container);
    }, 300);
  });

  container.querySelector('#booking-filter-status').addEventListener('change', (e) => {
    filters.status = e.target.value;
    loadBookings(container);
  });

  container.querySelector('#booking-filter-room').addEventListener('change', (e) => {
    filters.roomId = e.target.value;
    loadBookings(container);
  });

  container.querySelector('#booking-filter-date').addEventListener('change', (e) => {
    filters.date = e.target.value;
    loadBookings(container);
  });

  container.querySelector('#booking-filter-clear').addEventListener('click', () => {
    filters = { search: '', status: 'all', roomId: 'all', date: '' };
    container.querySelector('#booking-search').value = '';
    container.querySelector('#booking-filter-status').value = 'all';
    container.querySelector('#booking-filter-room').value = 'all';
    container.querySelector('#booking-filter-date').value = '';
    loadBookings(container);
  });
}

function refreshAll(container) {
  return Promise.all([loadCounts(container), loadBookings(container)]);
}

/**
 * Counters reflect the FULL dataset (ignoring current filters) so they
 * always show the true totals — a separate, unfiltered fetch from the
 * table's filtered fetch.
 */
async function loadCounts(container) {
  const region = container.querySelector('#bookings-counters');
  if (!region) return;

  try {
    const all = await getBookings({});
    const counts = { Reserved: 0, CheckedIn: 0, Completed: 0, Cancelled: 0, PreBooking: 0 };
    all.forEach((b) => {
      if (b.bookingType === 'pre') counts.PreBooking += 1;
      if (counts[b.status] !== undefined) counts[b.status] += 1;
    });

    region.innerHTML = COUNTER_DEFS.map((def) => `
      <button type="button" class="stat-card counter-filter-btn" data-status="${def.key}" style="text-align:left; cursor:pointer; border:1px solid var(--border);">
        <div class="stat-card__icon"><i class="bi ${def.icon}"></i></div>
        <div>
          <div class="stat-card__value">${counts[def.key]}</div>
          <div class="stat-card__label">${def.label}</div>
        </div>
      </button>`).join('');

    region.querySelectorAll('.counter-filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        filters.status = btn.dataset.status;
        container.querySelector('#booking-filter-status').value = btn.dataset.status;
        loadBookings(container);
      });
    });
  } catch (err) {
    region.innerHTML = ''; // counters are a convenience — fail quietly, table below still shows the real error if relevant
    console.warn('Could not load booking counters:', err.message);
  }
}

async function loadBookings(container) {
  const region = container.querySelector('#bookings-list-region');
  region.innerHTML = renderLoading();

  const params = {};
  if (filters.search) params.search = filters.search;
  if (filters.status === 'PreBooking') {
    params.bookingType = 'pre';
  } else if (filters.status !== 'all') {
    params.status = filters.status;
  }
  if (filters.roomId !== 'all') params.roomId = filters.roomId;
  if (filters.date) {
    params.dateFrom = filters.date;
    params.dateTo = filters.date;
  }

  try {
    const bookings = await getBookings(params);
    region.innerHTML = renderList(bookings);
    wireRowActions(container, bookings);
  } catch (err) {
    region.innerHTML = `
      <div class="state-panel card">
        <i class="bi bi-exclamation-triangle"></i>
        <h3>Couldn't load bookings</h3>
        <p>${escapeHtml(err.message || 'An unexpected error occurred.')}</p>
        <button class="btn btn--primary" id="bookings-retry-btn" style="margin-top:16px;">Try again</button>
      </div>`;
    container.querySelector('#bookings-retry-btn')?.addEventListener('click', () => loadBookings(container));
  }
}

function renderLoading() {
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Booking ID</th><th>Guest</th><th>Mobile</th><th>Room</th><th>Type</th>
            <th>Check-in</th><th>Check-out</th><th>Status</th><th>Balance</th><th>Payment</th><th></th>
          </tr>
        </thead>
        <tbody>
          ${Array.from({ length: 5 }).map(() => `
            <tr>${Array.from({ length: 11 }).map(() => `<td><div class="skeleton" style="height:16px;"></div></td>`).join('')}</tr>
          `).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderList(bookings) {
  if (bookings.length === 0) {
    return `
      <div class="state-panel card">
        <i class="bi bi-journal-x"></i>
        <h3>No bookings found</h3>
        <p>Try adjusting your search or filters, or create a new booking.</p>
      </div>`;
  }

  return `
    <div class="table-wrap">
      <table class="data-table booking-table">
        <thead>
          <tr>
            <th>Booking ID</th>
            <th>Guest</th>
            <th>Mobile</th>
            <th>Room</th>
            <th>Type</th>
            <th>Check-in</th>
            <th>Check-out</th>
            <th>Status</th>
            <th>Balance</th>
            <th>Payment</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${bookings.map(renderRow).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderRow(b) {
  const badgeClass = statusBadgeClass(b.status);
  const statusLabel = b.status === 'CheckedIn' ? 'Checked In' : b.status;
  const balanceDisplay = b.balance === '' || b.balance === undefined ? '—' : formatCurrency(b.balance);

  return `
    <tr data-booking-id="${b.bookingId}">
      <td data-label="Booking ID"><strong>${b.bookingId}</strong>${b.bookingType === 'pre' ? '<div class="hint" style="margin-top:2px;">Pre-Booking</div>' : ''}</td>
      <td data-label="Guest">${escapeHtml(b.customerName)}</td>
      <td data-label="Mobile">${formatPhone(b.mobile)}</td>
      <td data-label="Room">${b.roomNumber ? escapeHtml(b.roomNumber) : '<span class="hint">Unassigned</span>'}</td>
      <td data-label="Type">${b.roomType || '—'}</td>
      <td data-label="Check-in">${formatShortDate(b.checkInDate)}</td>
      <td data-label="Check-out">${formatShortDate(b.checkOutDate)}</td>
      <td data-label="Status"><span class="badge ${badgeClass}">${statusLabel}</span></td>
      <td data-label="Balance">${balanceDisplay}</td>
      <td data-label="Payment">${b.paymentMethod || '—'}</td>
      <td data-label="" class="booking-row-actions">
        <button class="icon-btn view-booking-btn" data-booking-id="${b.bookingId}" title="View"><i class="bi bi-eye"></i></button>
        ${renderStatusActions(b)}
      </td>
    </tr>`;
}

/**
 * Status/type-conditional action buttons:
 *   Reserved + regular -> Edit, Check In, Cancel
 *   Reserved + pre     -> Convert to Booking, Cancel
 *   CheckedIn          -> Check Out
 *   Completed/Cancelled -> nothing extra (View above already covers them)
 */
function renderStatusActions(b) {
  if (b.status === 'Reserved') {
    const primaryAction = b.bookingType === 'pre'
      ? `<button class="btn btn--primary btn--sm convert-booking-btn" data-booking-id="${b.bookingId}">
           <i class="bi bi-arrow-right-circle"></i> Convert to Booking
         </button>`
      : `<button class="btn btn--primary btn--sm checkin-booking-btn" data-booking-id="${b.bookingId}">
           <i class="bi bi-box-arrow-in-right"></i> Check In
         </button>`;

    const editButton = b.bookingType === 'regular'
      ? `<button class="icon-btn edit-booking-btn" data-booking-id="${b.bookingId}" title="Edit"><i class="bi bi-pencil"></i></button>`
      : '';

    return `
      ${editButton}
      ${primaryAction}
      <button class="icon-btn cancel-booking-btn" data-booking-id="${b.bookingId}" title="Cancel"><i class="bi bi-x-circle"></i></button>`;
  }

  if (b.status === 'CheckedIn') {
    const paymentButton = Number(b.balance) > 0
      ? `<button class="icon-btn record-payment-btn" data-booking-id="${b.bookingId}" title="Record Payment"><i class="bi bi-cash-coin"></i></button>`
      : '';
    return `
      ${paymentButton}
      <button class="btn btn--outline btn--sm checkout-booking-btn" data-booking-id="${b.bookingId}">
        <i class="bi bi-box-arrow-right"></i> Check Out
      </button>`;
  }

  return ''; // Completed / Cancelled: View (already rendered) is the only applicable action
}

function wireRowActions(container, bookings) {
  const findBooking = (id) => bookings.find((b) => b.bookingId === id);

  container.querySelectorAll('.view-booking-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const booking = findBooking(btn.dataset.bookingId);
      if (booking) openBookingDetailsModal(booking);
    });
  });

  container.querySelectorAll('.edit-booking-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const booking = findBooking(btn.dataset.bookingId);
      if (booking) {
        openBookingDetailsFormModal({
          mode: 'edit',
          booking,
          onSaved: () => refreshAll(container)
        });
      }
    });
  });

  container.querySelectorAll('.convert-booking-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const booking = findBooking(btn.dataset.bookingId);
      if (booking) {
        openBookingDetailsFormModal({
          mode: 'convert',
          booking,
          onSaved: () => refreshAll(container)
        });
      }
    });
  });

  container.querySelectorAll('.cancel-booking-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const booking = findBooking(btn.dataset.bookingId);
      if (booking) openCancelConfirmModal(container, booking);
    });
  });

  container.querySelectorAll('.record-payment-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const booking = findBooking(btn.dataset.bookingId);
      if (booking) {
        openRecordPaymentModal({
          booking,
          onSaved: () => refreshAll(container)
        });
      }
    });
  });

  container.querySelectorAll('.checkin-booking-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const booking = findBooking(btn.dataset.bookingId);
      if (booking) handleCheckIn(container, booking, btn);
    });
  });

  container.querySelectorAll('.checkout-booking-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const booking = findBooking(btn.dataset.bookingId);
      if (booking) handleCheckOut(container, booking, btn);
    });
  });
}

async function handleCheckIn(container, booking, btn) {
  // No confirmation dialog for check-in — only check-out and cancel require one, per spec.
  btn.disabled = true;
  const originalHtml = btn.innerHTML;
  btn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Checking in…`;

  try {
    const updated = await checkInBooking(booking.bookingId);
    toast.success(`${updated.customerName} checked in to Room ${updated.roomNumber || booking.roomNumber}. Room is now Occupied.`);
    await refreshAll(container);
  } catch (err) {
    toast.error(err.message || 'Could not check in this booking.');
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
}

async function handleCheckOut(container, booking, btn) {
  const confirmed = window.confirm(
    `Check out ${booking.customerName} from Room ${booking.roomNumber || 'this room'}?\n\nThis will mark the stay as Completed and free up the room.`
  );
  if (!confirmed) return;

  await performCheckOut(container, booking, btn, false);
}

async function performCheckOut(container, booking, btn, allowPendingPayment) {
  btn.disabled = true;
  const originalHtml = btn.innerHTML;
  btn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Checking out…`;

  try {
    const updated = await checkOutBooking({ bookingId: booking.bookingId, allowPendingPayment });
    toast.success(`${updated.customerName} checked out. Room ${updated.roomNumber || booking.roomNumber} is now Available.`);
    await refreshAll(container);
  } catch (err) {
    if (err.code === 'BALANCE_PENDING') {
      const confirmPending = window.confirm(`${err.message}\n\nCheck out anyway with the balance still pending?`);
      if (confirmPending) {
        await performCheckOut(container, booking, btn, true);
        return;
      }
      btn.disabled = false;
      btn.innerHTML = originalHtml;
      return;
    }
    toast.error(err.message || 'Could not check out this booking.');
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
}

/**
 * Small confirm-with-optional-reason modal for cancellation, per spec
 * ("Show confirmation dialog. Reason (optional).").
 */
function openCancelConfirmModal(container, booking) {
  const bodyHtml = `
    <p style="margin-bottom:16px;">
      Cancel booking <strong>${booking.bookingId}</strong> for <strong>${escapeHtml(booking.customerName)}</strong>?
      This will free up ${booking.roomNumber ? `Room ${escapeHtml(booking.roomNumber)}` : 'the preferred room type'} and cannot be undone.
    </p>
    <div class="field">
      <label for="cancel-reason">Reason (optional)</label>
      <textarea class="textarea" id="cancel-reason" rows="2" placeholder="e.g. Guest changed plans"></textarea>
    </div>
    <div class="form-actions">
      <button type="button" class="btn btn--outline" id="cancel-modal-back">Back</button>
      <button type="button" class="btn btn--danger" id="cancel-modal-confirm">
        <i class="bi bi-x-circle"></i> Cancel Booking
      </button>
    </div>`;

  const close = openModal({
    title: 'Cancel Booking',
    bodyHtml,
    onMount: (overlay) => {
      overlay.querySelector('#cancel-modal-back').addEventListener('click', close);
      overlay.querySelector('#cancel-modal-confirm').addEventListener('click', async () => {
        const reason = overlay.querySelector('#cancel-reason').value.trim();
        const confirmBtn = overlay.querySelector('#cancel-modal-confirm');
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Cancelling…`;

        try {
          await cancelBooking(booking.bookingId, reason || undefined);
          toast.success(`Booking ${booking.bookingId} cancelled.`);
          close();
          await refreshAll(container);
        } catch (err) {
          toast.error(err.message || 'Could not cancel this booking.');
          confirmBtn.disabled = false;
          confirmBtn.innerHTML = `<i class="bi bi-x-circle"></i> Cancel Booking`;
        }
      });
    }
  });
}

function openBookingDetailsModal(b) {
  const isRegular = b.bookingType === 'regular';
  const statusLabel = b.status === 'CheckedIn' ? 'Checked In' : b.status;

  const rows = [
    ['Booking ID', b.bookingId],
    ['Type', isRegular ? 'Regular Booking' : 'Pre-Booking'],
    ['Status', `<span class="badge ${statusBadgeClass(b.status)}">${statusLabel}</span>`],
    ['Guest', escapeHtml(b.customerName)],
    ['Mobile', formatPhone(b.mobile)],
    ['Room', b.roomNumber ? `${escapeHtml(b.roomNumber)} — ${escapeHtml(b.roomName || '')}` : 'Unassigned'],
    ['Room Type', b.roomType || '—'],
    ['Check-in', `${formatShortDate(b.checkInDate)} ${b.checkInTime || ''}`.trim()],
    ['Check-out', `${formatShortDate(b.checkOutDate)} ${b.checkOutTime || ''}`.trim()],
    ['Advance', formatCurrency(b.advance)]
  ];

  if (b.actualCheckInAt) rows.push(['Actual Check-in', new Date(b.actualCheckInAt).toLocaleString('en-IN')]);
  if (b.actualCheckOutAt) rows.push(['Actual Check-out', new Date(b.actualCheckOutAt).toLocaleString('en-IN')]);

  if (isRegular) {
    rows.push(
      ['Price / Night', b.pricePerNight === '' ? '—' : formatCurrency(b.pricePerNight)],
      ['Discount', b.discount === '' ? '—' : formatCurrency(b.discount)],
      ['Extra Charges', b.extraCharges === '' ? '—' : formatCurrency(b.extraCharges)],
      ['Laundry Charges', b.laundryCharges === '' ? '—' : formatCurrency(b.laundryCharges)],
      ['Food Charges', b.foodCharges === '' ? '—' : formatCurrency(b.foodCharges)],
      ['Other Charges', b.otherCharges === '' ? '—' : formatCurrency(b.otherCharges)],
      ['Total', b.total === '' ? '—' : formatCurrency(b.total)],
      ['Balance', b.balance === '' ? '—' : formatCurrency(b.balance)],
      ['Payment Method', b.paymentMethod || '—']
    );
    if (b.finalBalancePaid) {
      rows.push(
        ['Final Balance Paid', formatCurrency(b.finalBalancePaid)],
        ['Final Payment Date', b.finalPaymentDate ? new Date(b.finalPaymentDate).toLocaleString('en-IN') : '—'],
        ['Final Payment Type', b.finalPaymentType || '—']
      );
    }
  }

  rows.push(
    ['Booking Source', b.bookingSource || '—'],
    ['Partner', b.partnerId || '—'],
    ['Referral Code', b.referralCode || '—'],
    ['Remarks', b.remarks || '—']
  );

  const bodyHtml = `
    <div class="table-wrap" style="border:none;">
      <table class="data-table">
        <tbody>
          ${rows.map(([label, value]) => `
            <tr>
              <td style="width:38%; color:var(--text-secondary); font-weight:600;">${label}</td>
              <td>${value}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  openModal({ title: `Booking ${b.bookingId}`, bodyHtml });
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
