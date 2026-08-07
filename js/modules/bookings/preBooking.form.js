/**
 * js/modules/bookings/preBooking.form.js
 *
 * The "+ Pre Booking" form: captures just enough to hold a guest's
 * intent to stay, with no room allocation required. Reception later
 * opens it and clicks "Convert to Booking" (see bookingDetails.form.js)
 * to assign a room and complete the remaining details.
 *
 * Uses the already-existing createBooking() with bookingType: 'pre' —
 * the backend's pre-booking validation/creation path was already built
 * and needs no changes for this form.
 */

import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { validators, runValidation } from '../../utils/validate.js';
import { toISODate } from '../../utils/date.js';
import { createBooking } from './bookings.api.js';

const BOOKING_SOURCES = ['Walk-in', 'Phone Call', 'Auto Driver', 'Travel Agent', 'Referral'];
const ROOM_TYPES = ['AC', 'NON-AC'];

const VALIDATION_SCHEMA = {
  customerName: [(v) => validators.required(v, 'Customer name')],
  mobile: [(v) => validators.required(v, 'Mobile number'), (v) => validators.mobile(v, 'Mobile number')],
  checkInDate: [(v) => validators.required(v, 'Expected check-in date')],
  checkOutDate: [(v) => validators.required(v, 'Expected check-out date')],
  preferredRoomType: [(v) => validators.required(v, 'Preferred room type')]
};

export function openPreBookingFormModal({ onSaved }) {
  const close = openModal({
    title: 'New Pre-Booking',
    bodyHtml: renderForm(),
    closeOnOverlayClick: false,
    onMount: (overlay) => wireForm(overlay, { onSaved, closeSelf: () => close() })
  });
  return close;
}

function renderForm() {
  const today = toISODate(new Date());
  return `
    <form id="pre-booking-form" novalidate>
      <div class="form-grid">
        <div class="field">
          <label for="pbf-customerName">Customer Name *</label>
          <input class="input" id="pbf-customerName" name="customerName" />
          <div class="error" data-error="customerName"></div>
        </div>
        <div class="field">
          <label for="pbf-mobile">Mobile Number *</label>
          <input class="input" id="pbf-mobile" name="mobile" maxlength="10" />
          <div class="error" data-error="mobile"></div>
        </div>

        <div class="field">
          <label for="pbf-checkInDate">Expected Check-in Date *</label>
          <input class="input" id="pbf-checkInDate" name="checkInDate" type="date" value="${today}" />
          <div class="error" data-error="checkInDate"></div>
        </div>
        <div class="field">
          <label for="pbf-checkOutDate">Expected Check-out Date *</label>
          <input class="input" id="pbf-checkOutDate" name="checkOutDate" type="date" />
          <div class="error" data-error="checkOutDate"></div>
        </div>

        <div class="field">
          <label for="pbf-preferredRoomType">Preferred Room Type *</label>
          <select class="select" id="pbf-preferredRoomType" name="preferredRoomType">
            <option value="">Select</option>
            ${ROOM_TYPES.map((t) => `<option value="${t}">${t === 'NON-AC' ? 'NON AC' : t}</option>`).join('')}
          </select>
          <div class="error" data-error="preferredRoomType"></div>
        </div>
        <div class="field">
          <label for="pbf-advance">Advance Amount (₹)</label>
          <input class="input" id="pbf-advance" name="advance" type="number" min="0" value="0" />
        </div>

        <div class="field">
          <label for="pbf-bookingSource">Booking Source</label>
          <select class="select" id="pbf-bookingSource" name="bookingSource">
            <option value="">Select</option>
            ${BOOKING_SOURCES.map((s) => `<option value="${s}">${s}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="pbf-partnerId">Partner</label>
          <input class="input" id="pbf-partnerId" name="partnerId" placeholder="Driver / agency / guide name" />
        </div>

        <div class="field field--full">
          <label for="pbf-remarks">Remarks</label>
          <textarea class="textarea" id="pbf-remarks" name="remarks" rows="2"></textarea>
        </div>
      </div>

      <div class="hint" style="margin-top:16px;">No room is assigned yet — you can complete this booking later from the list ("Convert to Booking").</div>

      <div class="form-actions">
        <button type="button" class="btn btn--outline" id="pre-booking-cancel">Cancel</button>
        <button type="submit" class="btn btn--primary" id="pre-booking-submit">
          <i class="bi bi-check-lg"></i> Save Pre-Booking
        </button>
      </div>
    </form>`;
}

function wireForm(overlay, { onSaved, closeSelf }) {
  const form = overlay.querySelector('#pre-booking-form');
  overlay.querySelector('#pre-booking-cancel').addEventListener('click', closeSelf);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const formData = new FormData(form);
    const values = Object.fromEntries(formData.entries());

    overlay.querySelectorAll('[data-error]').forEach((el) => (el.textContent = ''));
    overlay.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));

    const errors = runValidation(values, VALIDATION_SCHEMA);
    if (values.checkInDate && values.checkOutDate && new Date(values.checkOutDate) <= new Date(values.checkInDate)) {
      errors.checkOutDate = 'Check-out date must be after check-in date.';
    }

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

    const submitBtn = overlay.querySelector('#pre-booking-submit');
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Saving…`;

    try {
      const saved = await createBooking({
        bookingType: 'pre',
        customerName: values.customerName,
        mobile: values.mobile,
        checkInDate: values.checkInDate,
        checkOutDate: values.checkOutDate,
        preferredRoomType: values.preferredRoomType,
        advance: values.advance || 0,
        bookingSource: values.bookingSource,
        partnerId: values.partnerId,
        remarks: values.remarks
      });

      toast.success(`Pre-booking ${saved.bookingId} saved for ${saved.customerName}.`);
      closeSelf();
      onSaved(saved);
    } catch (err) {
      toast.error(err.message || 'Could not save the pre-booking.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="bi bi-check-lg"></i> Save Pre-Booking`;
    }
  });
}
