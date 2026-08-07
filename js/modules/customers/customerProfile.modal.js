/**
 * js/modules/customers/customerProfile.modal.js
 *
 * Read-only customer profile: info, latest booking, full booking
 * history, totals, current status, and "Export History to Excel".
 */

import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { getCustomerDetail, updateCustomerReferral } from './customers.api.js';
import { exportCustomerHistoryExcel } from './customers.export.js';
import { formatCurrency, formatPhone, statusBadgeClass } from '../../utils/format.js';
import { formatShortDate } from '../../utils/date.js';

export async function openCustomerProfileModal(customerId) {
  const close = openModal({
    title: 'Customer Profile',
    bodyHtml: `<div class="skeleton" style="height:180px;"></div>`,
    onMount: async (overlay) => {
      try {
        const { customer, bookings, referralHistory } = await getCustomerDetail(customerId);
        overlay.querySelector('.modal__body').innerHTML = renderProfile(customer, bookings, referralHistory);
        overlay.querySelector('#export-customer-history-btn')?.addEventListener('click', () => {
          try {
            exportCustomerHistoryExcel(customer, bookings);
            toast.success('Booking history exported.');
          } catch (err) {
            toast.error(err.message || 'Could not export booking history.');
          }
        });
        wireReferralOfferForm(overlay, customer);
      } catch (err) {
        overlay.querySelector('.modal__body').innerHTML = `
          <div class="state-panel">
            <i class="bi bi-exclamation-triangle"></i>
            <h3>Couldn't load this customer</h3>
            <p>${escapeHtml(err.message || 'An unexpected error occurred.')}</p>
          </div>`;
      }
    }
  });
  return close;
}

function renderProfile(customer, bookings, referralHistory) {
  const latest = bookings[0] || null;

  return `
    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
      <div>
        <div style="font-size:var(--fs-lg); font-weight:800;">${escapeHtml(customer.name)}</div>
        <div style="color:var(--text-secondary); font-size:var(--fs-sm);">${customer.customerId} · ${formatPhone(customer.phone)}</div>
      </div>
      <button class="btn btn--outline btn--sm" id="export-customer-history-btn">
        <i class="bi bi-file-earmark-excel"></i> Export History to Excel
      </button>
    </div>

    <div class="nav-card-grid" style="grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); margin-bottom:24px;">
      <div class="stat-card">
        <div class="stat-card__icon"><i class="bi bi-arrow-repeat"></i></div>
        <div><div class="stat-card__value">${customer.totalVisits || 0}</div><div class="stat-card__label">Total Visits</div></div>
      </div>
      <div class="stat-card">
        <div class="stat-card__icon"><i class="bi bi-cash-coin"></i></div>
        <div><div class="stat-card__value">${formatCurrency(customer.lifetimeRevenue || 0)}</div><div class="stat-card__label">Total Amount Paid</div></div>
      </div>
      <div class="stat-card">
        <div class="stat-card__icon"><i class="bi bi-flag"></i></div>
        <div>
          <div class="stat-card__value">${latest ? `<span class="badge ${statusBadgeClass(latest.status)}">${latest.status === 'CheckedIn' ? 'Checked In' : latest.status}</span>` : '—'}</div>
          <div class="stat-card__label">Current Booking Status</div>
        </div>
      </div>
    </div>

    <h3 style="font-size:var(--fs-base); margin-bottom:10px;">Customer Information</h3>
    <div class="table-wrap" style="border:none; margin-bottom:24px;">
      <table class="data-table">
        <tbody>
          <tr><td style="width:38%; color:var(--text-secondary); font-weight:600;">Mobile</td><td>${formatPhone(customer.phone)}</td></tr>
          ${customer.altPhone ? `<tr><td style="color:var(--text-secondary); font-weight:600;">Alternate Mobile</td><td>${formatPhone(customer.altPhone)}</td></tr>` : ''}
          <tr><td style="color:var(--text-secondary); font-weight:600;">Address</td><td>${escapeHtml([customer.address, customer.city, customer.state, customer.pincode].filter(Boolean).join(', ')) || '—'}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Referral Code</td><td>${customer.referralCode || '—'}</td></tr>
        </tbody>
      </table>
    </div>

    <h3 style="font-size:var(--fs-base); margin-bottom:10px;">Latest Booking</h3>
    ${latest ? renderLatestBooking(latest) : `<p class="hint" style="margin-bottom:24px;">No bookings yet.</p>`}

    <h3 style="font-size:var(--fs-base); margin-bottom:10px;">Complete Booking History (${bookings.length})</h3>
    ${renderHistoryTable(bookings)}

    <h3 style="font-size:var(--fs-base); margin: 24px 0 10px;">Referrals</h3>
    ${renderReferralSection(customer, referralHistory)}
  `;
}

function renderReferralSection(customer, referralHistory = []) {
  const referredList = (customer.referredCustomers || [])
    .map((c) => escapeHtml(c.name)).join(', ') || '—';

  return `
    <div class="nav-card-grid" style="grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); margin-bottom:16px;">
      <div class="stat-card">
        <div class="stat-card__icon"><i class="bi bi-people"></i></div>
        <div><div class="stat-card__value">${customer.referralCount || 0}</div><div class="stat-card__label">Referral Count</div></div>
      </div>
      <div class="stat-card">
        <div class="stat-card__icon"><i class="bi bi-cash-coin"></i></div>
        <div><div class="stat-card__value">${formatCurrency(customer.referralRevenue || 0)}</div><div class="stat-card__label">Referral Revenue</div></div>
      </div>
      <div class="stat-card">
        <div class="stat-card__icon"><i class="bi bi-calendar-check"></i></div>
        <div><div class="stat-card__value">${customer.lastReferralDate ? formatShortDate(customer.lastReferralDate) : '—'}</div><div class="stat-card__label">Last Referral Date</div></div>
      </div>
    </div>

    <div class="table-wrap" style="border:none; margin-bottom:16px;">
      <table class="data-table">
        <tbody>
          <tr><td style="width:38%; color:var(--text-secondary); font-weight:600;">Referred Customers</td><td>${referredList}</td></tr>
        </tbody>
      </table>
    </div>

    ${referralHistory.length > 0 ? `
      <div class="table-wrap" style="margin-bottom:16px;">
        <table class="data-table">
          <thead><tr><th>Booking ID</th><th>Booking Date</th><th>Referred Customer</th><th>Revenue</th></tr></thead>
          <tbody>
            ${referralHistory.map((r) => `
              <tr>
                <td data-label="Booking ID">${r.bookingId}</td>
                <td data-label="Booking Date">${formatShortDate(r.bookingDate)}</td>
                <td data-label="Referred Customer">${escapeHtml(r.referredCustomer)}</td>
                <td data-label="Revenue">${formatCurrency(r.revenue)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>` : `<p class="hint" style="margin-bottom:16px;">No referrals yet.</p>`}

    <div class="card" style="padding:16px;">
      <div class="form-grid">
        <label style="display:flex; align-items:center; gap:8px; font-size:var(--fs-sm);">
          <input type="checkbox" id="offer-eligible-checkbox" ${customer.offerEligible ? 'checked' : ''} /> Offer Eligible
        </label>
        <label style="display:flex; align-items:center; gap:8px; font-size:var(--fs-sm);">
          <input type="checkbox" id="offer-given-checkbox" ${customer.offerGiven ? 'checked' : ''} /> Offer Given
        </label>
        <div class="field field--full">
          <label for="referral-remarks-input">Remarks</label>
          <textarea class="textarea" id="referral-remarks-input" rows="2">${escapeHtml(customer.referralRemarks || '')}</textarea>
        </div>
      </div>
      <div style="margin-top:12px; text-align:right;">
        <button type="button" class="btn btn--primary btn--sm" id="save-referral-offer-btn">
          <i class="bi bi-check-lg"></i> Save
        </button>
      </div>
    </div>`;
}

function wireReferralOfferForm(overlay, customer) {
  const saveBtn = overlay.querySelector('#save-referral-offer-btn');
  if (!saveBtn) return;

  saveBtn.addEventListener('click', async () => {
    const offerEligible = overlay.querySelector('#offer-eligible-checkbox').checked;
    const offerGiven = overlay.querySelector('#offer-given-checkbox').checked;
    const remarks = overlay.querySelector('#referral-remarks-input').value;

    saveBtn.disabled = true;
    try {
      await updateCustomerReferral({ customerId: customer.customerId, offerEligible, offerGiven, remarks });
      toast.success('Referral info updated.');
    } catch (err) {
      toast.error(err.message || 'Could not save referral info.');
    } finally {
      saveBtn.disabled = false;
    }
  });
}

function renderLatestBooking(b) {
  return `
    <div class="table-wrap" style="border:none; margin-bottom:24px;">
      <table class="data-table">
        <tbody>
          <tr><td style="width:38%; color:var(--text-secondary); font-weight:600;">Booking ID</td><td>${b.bookingId}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Room</td><td>${b.roomNumber ? `${escapeHtml(b.roomNumber)} — ${escapeHtml(b.roomName || '')}` : 'Unassigned'}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Check-in</td><td>${formatShortDate(b.checkInDate)}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Check-out</td><td>${formatShortDate(b.checkOutDate)}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Total</td><td>${b.total === '' ? '—' : formatCurrency(b.total)}</td></tr>
        </tbody>
      </table>
    </div>`;
}

function renderHistoryTable(bookings) {
  if (bookings.length === 0) {
    return `<p class="hint">No booking history.</p>`;
  }

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Booking ID</th><th>Room</th><th>Check-in</th><th>Check-out</th><th>Status</th><th>Total</th><th>Advance Paid</th><th>Final Payment</th><th>Payment Completed</th><th>Current Balance</th></tr>
        </thead>
        <tbody>
          ${bookings.map((b) => `
            <tr>
              <td data-label="Booking ID">${b.bookingId}${b.bookingType === 'pre' ? '<div class="hint">Pre-Booking</div>' : ''}</td>
              <td data-label="Room">${b.roomNumber || '—'}</td>
              <td data-label="Check-in">${formatShortDate(b.checkInDate)}</td>
              <td data-label="Check-out">${formatShortDate(b.checkOutDate)}</td>
              <td data-label="Status"><span class="badge ${statusBadgeClass(b.status)}">${b.status === 'CheckedIn' ? 'Checked In' : b.status}</span></td>
              <td data-label="Total">${b.total === '' ? '—' : formatCurrency(b.total)}</td>
              <td data-label="Advance Paid">${formatCurrency(b.advance)}</td>
              <td data-label="Final Payment">${b.finalBalancePaid ? formatCurrency(b.finalBalancePaid) : '—'}</td>
              <td data-label="Payment Completed">${b.finalPaymentDate ? formatShortDate(b.finalPaymentDate) : '—'}</td>
              <td data-label="Current Balance">${b.balance === '' ? '—' : formatCurrency(b.balance)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
