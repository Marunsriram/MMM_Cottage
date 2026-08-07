/**
 * js/modules/bookings/recordPayment.form.js
 *
 * FIX 3: for a Checked-in booking, reception opens this to collect the
 * remaining balance before checkout. Only Balance Received / Payment
 * Type / Remarks are editable — everything else is shown read-only.
 * Booking Total is never touched; Balance is reduced by the amount
 * entered (reaching 0 when the full remaining balance is paid).
 */

import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { recordBookingPayment } from './bookings.api.js';
import { formatCurrency, formatPhone } from '../../utils/format.js';
import { formatShortDate } from '../../utils/date.js';

const PAYMENT_TYPES = ['UPI', 'Cash'];

export function openRecordPaymentModal({ booking, onSaved }) {
  const bodyHtml = `
    <div class="table-wrap" style="border:none; margin-bottom:20px;">
      <table class="data-table">
        <tbody>
          <tr><td style="width:38%; color:var(--text-secondary); font-weight:600;">Booking ID</td><td>${booking.bookingId}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Guest</td><td>${escapeHtml(booking.customerName)} (${formatPhone(booking.mobile)})</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Room</td><td>${booking.roomNumber || '—'}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Check-in</td><td>${formatShortDate(booking.checkInDate)}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Check-out</td><td>${formatShortDate(booking.checkOutDate)}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Total</td><td>${formatCurrency(booking.total)}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Advance Paid</td><td>${formatCurrency(booking.advance)}</td></tr>
          <tr><td style="color:var(--text-secondary); font-weight:600;">Current Balance</td><td style="font-weight:700; color:var(--status-reserved);">${formatCurrency(booking.balance)}</td></tr>
        </tbody>
      </table>
    </div>

    <form id="record-payment-form" novalidate>
      <div class="form-grid">
        <div class="field">
          <label for="rp-balanceReceived">Balance Received (₹) *</label>
          <input class="input" id="rp-balanceReceived" name="balanceReceived" type="number" min="0.01" step="0.01" max="${booking.balance}" value="${booking.balance}" />
          <div class="error" data-error="balanceReceived"></div>
        </div>
        <div class="field">
          <label for="rp-paymentType">Payment Type *</label>
          <select class="select" id="rp-paymentType" name="paymentType">
            <option value="">Select</option>
            ${PAYMENT_TYPES.map((p) => `<option value="${p}">${p}</option>`).join('')}
          </select>
          <div class="error" data-error="paymentType"></div>
        </div>
        <div class="field field--full">
          <label for="rp-remarks">Remarks</label>
          <textarea class="textarea" id="rp-remarks" name="remarks" rows="2">${escapeHtml(booking.remarks || '')}</textarea>
        </div>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn--outline" id="record-payment-cancel">Cancel</button>
        <button type="submit" class="btn btn--primary" id="record-payment-submit">
          <i class="bi bi-cash-coin"></i> Save Payment
        </button>
      </div>
    </form>`;

  const close = openModal({
    title: `Record Payment — ${booking.bookingId}`,
    bodyHtml,
    onMount: (overlay) => wireForm(overlay, { booking, onSaved, closeSelf: () => close() })
  });

  return close;
}

function wireForm(overlay, { booking, onSaved, closeSelf }) {
  const form = overlay.querySelector('#record-payment-form');
  overlay.querySelector('#record-payment-cancel').addEventListener('click', closeSelf);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const formData = new FormData(form);
    const values = Object.fromEntries(formData.entries());

    overlay.querySelectorAll('[data-error]').forEach((el) => (el.textContent = ''));
    overlay.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));

    const errors = {};
    const amount = Number(values.balanceReceived);
    if (!amount || amount <= 0) errors.balanceReceived = 'Enter an amount greater than 0.';
    else if (amount > Number(booking.balance)) errors.balanceReceived = `Cannot exceed the current balance of ${formatCurrency(booking.balance)}.`;
    if (!values.paymentType) errors.paymentType = 'Payment type is required.';

    const errorKeys = Object.keys(errors);
    if (errorKeys.length > 0) {
      errorKeys.forEach((key) => {
        const errorEl = overlay.querySelector(`[data-error="${key}"]`);
        const inputEl = overlay.querySelector(`[name="${key}"]`);
        if (errorEl) errorEl.textContent = errors[key];
        if (inputEl) inputEl.classList.add('is-invalid');
      });
      toast.error('Please fix the highlighted fields.');
      return;
    }

    const submitBtn = overlay.querySelector('#record-payment-submit');
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Saving…`;

    try {
      const updated = await recordBookingPayment({
        bookingId: booking.bookingId,
        balanceReceived: amount,
        paymentType: values.paymentType,
        remarks: values.remarks
      });
      toast.success(`Payment recorded. Balance is now ${formatCurrency(updated.balance)}.`);
      closeSelf();
      onSaved(updated);
    } catch (err) {
      toast.error(err.message || 'Could not record the payment.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="bi bi-cash-coin"></i> Save Payment`;
    }
  });
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
