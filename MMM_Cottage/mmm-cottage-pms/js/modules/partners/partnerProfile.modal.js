/**
 * js/modules/partners/partnerProfile.modal.js
 * Read-only partner profile: info, booking history, totals, latest booking.
 */

import { openModal } from '../../components/modal.js';
import { getPartnerDetail } from './partners.api.js';
import { formatCurrency, formatPhone, statusBadgeClass } from '../../utils/format.js';
import { formatShortDate } from '../../utils/date.js';

export async function openPartnerProfileModal(partnerId) {
  openModal({
    title: 'Partner Profile',
    bodyHtml: `<div class="skeleton" style="height:180px;"></div>`,
    onMount: async (overlay) => {
      try {
        const { partner, bookings } = await getPartnerDetail(partnerId);
        overlay.querySelector('.modal__body').innerHTML = renderProfile(partner, bookings);
      } catch (err) {
        overlay.querySelector('.modal__body').innerHTML = `
          <div class="state-panel">
            <i class="bi bi-exclamation-triangle"></i>
            <h3>Couldn't load this partner</h3>
            <p>${escapeHtml(err.message || 'An unexpected error occurred.')}</p>
          </div>`;
      }
    }
  });
}

function renderProfile(partner, bookings) {
  const latest = bookings[0] || null;

  return `
    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
      <div>
        <div style="font-size:var(--fs-lg); font-weight:800;">${escapeHtml(partner.name)}</div>
        <div style="color:var(--text-secondary); font-size:var(--fs-sm);">${partner.partnerId} · ${formatPhone(partner.phone)} · ${partner.type}</div>
      </div>
      <span class="badge ${partner.status === 'Active' ? 'badge--available' : 'badge--maintenance'}">${partner.status}</span>
    </div>

    <div class="nav-card-grid" style="grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); margin-bottom:24px;">
      <div class="stat-card">
        <div class="stat-card__icon"><i class="bi bi-journal-check"></i></div>
        <div><div class="stat-card__value">${partner.totalBookings || 0}</div><div class="stat-card__label">Total Bookings</div></div>
      </div>
      <div class="stat-card">
        <div class="stat-card__icon"><i class="bi bi-cash-coin"></i></div>
        <div><div class="stat-card__value">${formatCurrency(partner.totalCommission || 0)}</div><div class="stat-card__label">Total Commission Earned</div></div>
      </div>
      <div class="stat-card">
        <div class="stat-card__icon"><i class="bi bi-clock-history"></i></div>
        <div><div class="stat-card__value">${partner.latestBookingId || '—'}</div><div class="stat-card__label">Latest Booking</div></div>
      </div>
    </div>

    <h3 style="font-size:var(--fs-base); margin-bottom:10px;">Partner Information</h3>
    <div class="table-wrap" style="border:none; margin-bottom:24px;">
      <table class="data-table">
        <tbody>
          <tr><td style="width:38%; color:var(--text-secondary); font-weight:600;">Mobile</td><td>${formatPhone(partner.phone)}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Type</td><td>${partner.type}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Commission</td><td>${partner.commissionType ? `${partner.commissionType} — ${partner.commissionType === 'Percentage' ? partner.commissionValue + '%' : formatCurrency(partner.commissionValue)}` : '—'}</td></tr>
          ${partner.remarks ? `<tr><td style="color:var(--text-secondary); font-weight:600;">Remarks</td><td>${escapeHtml(partner.remarks)}</td></tr>` : ''}
        </tbody>
      </table>
    </div>

    <h3 style="font-size:var(--fs-base); margin-bottom:10px;">Booking History (${bookings.length})</h3>
    ${renderHistoryTable(bookings)}
  `;
}

function renderHistoryTable(bookings) {
  if (bookings.length === 0) {
    return `<p class="hint">No bookings referred yet.</p>`;
  }

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Booking ID</th><th>Guest</th><th>Check-in</th><th>Status</th><th>Total</th><th>Commission</th></tr>
        </thead>
        <tbody>
          ${bookings.map((b) => `
            <tr>
              <td data-label="Booking ID">${b.bookingId}${b.bookingType === 'pre' ? '<div class="hint">Pre-Booking</div>' : ''}</td>
              <td data-label="Guest">${escapeHtml(b.customerName)}</td>
              <td data-label="Check-in">${formatShortDate(b.checkInDate)}</td>
              <td data-label="Status"><span class="badge ${statusBadgeClass(b.status)}">${b.status === 'CheckedIn' ? 'Checked In' : b.status}</span></td>
              <td data-label="Total">${b.total === '' ? '—' : formatCurrency(b.total)}</td>
              <td data-label="Commission">${formatCurrency(b.commissionAmount || 0)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
