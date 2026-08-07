/**
 * js/modules/bookings/newBooking.form.js
 *
 * The "New Booking Form" — a single, simplified regular-booking form for
 * a small cottage operation. This intentionally does NOT include the
 * fuller field set (adults/children/ID proof/pre-booking toggle) from
 * the broader Booking Management spec — those are separate, later phases.
 *
 * Two deliberate decisions worth flagging:
 *
 * 1. The backend's validateRegularBookingPayload_() requires `adults` to
 *    be >= 1, but this simplified form doesn't collect it. Rather than
 *    touch the working backend validation, this form silently sends
 *    `adults: 1` as a sane default for a small cottage's regular booking.
 *
 * 2. The spec's calculation note ("Total = Room Price - Discount") omits
 *    nights, but the backend (handleCreateBooking -> computeBookingTotals_)
 *    always computes Total = nights x Room Price - Discount from the
 *    actual check-in/check-out dates. This form's live preview uses the
 *    same nights x price formula so what reception sees before saving
 *    always matches what actually gets saved — showing a 1-night total
 *    for a 3-night stay would be a real bug, not a simplification.
 */

import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { validators, runValidation } from '../../utils/validate.js';
import { formatCurrency } from '../../utils/format.js';
import { toISODate } from '../../utils/date.js';
import { createBooking, getAvailableRooms } from './bookings.api.js';
import { getPartners } from '../partners/partners.api.js';
import { store } from '../../state/store.js';

const PAYMENT_TYPES = ['UPI', 'Cash'];
const BOOKING_SOURCES = ['Walk-in', 'Phone Call', 'Auto Driver', 'Travel Agent', 'Referral'];

const VALIDATION_SCHEMA = {
  customerName: [(v) => validators.required(v, 'Customer name')],
  mobile: [(v) => validators.required(v, 'Mobile number'), (v) => validators.mobile(v, 'Mobile number')],
  checkInDate: [(v) => validators.required(v, 'Check-in date')],
  checkOutDate: [(v) => validators.required(v, 'Check-out date')],
  roomId: [(v) => validators.required(v, 'Room')]
};

function computeReferralCodePreview(mobile) {
  const digits = String(mobile || '').replace(/\D/g, '');
  if (digits.length < 4) return '—';
  return 'MMM' + digits.slice(-4);
}

/**
 * Loads Active partners into a <select name="partnerId">. Shared shape
 * with bookingDetails.form.js's version — kept small enough that
 * duplicating it in both files is simpler than a shared import for
 * something this tiny, given each file already prefers self-contained
 * helpers over cross-form utilities.
 */
async function populatePartnerDropdown(selectEl, currentPartnerId = '') {
  try {
    const partners = await getPartners({ status: 'Active' });
    const options = [`<option value="">No partner</option>`]
      .concat(partners.map((p) => `<option value="${p.partnerId}" ${p.partnerId === currentPartnerId ? 'selected' : ''}>${escapeHtml(p.name)} (${p.type})</option>`));

    if (currentPartnerId && !partners.some((p) => p.partnerId === currentPartnerId)) {
      options.push(`<option value="${currentPartnerId}" selected>${escapeHtml(currentPartnerId)} (no longer active)</option>`);
    }

    selectEl.innerHTML = options.join('');
  } catch (err) {
    selectEl.innerHTML = `<option value="">Could not load partners</option>`;
  }
}

export function openNewBookingFormModal({ onSaved }) {
  const settings = store.get('settings') || {};

  const state = {
    customerName: '',
    mobile: '',
    address: '',
    checkInDate: toISODate(new Date()),
    checkInTime: settings.checkInTime || '',
    checkOutDate: '',
    checkOutTime: settings.checkOutTime || '',
    roomId: '',
    roomType: '',
    roomPrice: '',
    discount: 0,
    advance: 0,
    paymentMethod: '',
    bookingSource: '',
    partnerId: '',
    remarks: ''
  };

  let availableRooms = []; // populated once dates are chosen

  const close = openModal({
    title: 'New Booking',
    bodyHtml: renderForm(state),
    closeOnOverlayClick: false,
    onMount: (overlay) => wireForm(overlay, { state, availableRooms, onSaved, closeSelf: () => close() })
  });

  return close;
}

function renderForm(state) {
  return `
    <form id="new-booking-form" novalidate>
      <div class="form-grid">
        <div class="field">
          <label>Booking ID</label>
          <input class="input" value="(auto-generated on save)" disabled />
        </div>
        <div class="field">
          <label>Referral Code</label>
          <input class="input" id="nbf-referralCode" value="—" disabled />
          <div class="hint">MMM + last 4 digits of mobile number</div>
        </div>

        <div class="field">
          <label for="nbf-customerName">Customer Name *</label>
          <input class="input" id="nbf-customerName" name="customerName" value="${escapeAttr(state.customerName)}" />
          <div class="error" data-error="customerName"></div>
        </div>
        <div class="field">
          <label for="nbf-mobile">Mobile Number *</label>
          <input class="input" id="nbf-mobile" name="mobile" maxlength="10" value="${escapeAttr(state.mobile)}" />
          <div class="error" data-error="mobile"></div>
        </div>

        <div class="field field--full">
          <label for="nbf-address">Address</label>
          <input class="input" id="nbf-address" name="address" value="${escapeAttr(state.address)}" />
        </div>

        <div class="field">
          <label for="nbf-checkInDate">Check-in Date *</label>
          <input class="input" id="nbf-checkInDate" name="checkInDate" type="date" value="${escapeAttr(state.checkInDate)}" />
          <div class="error" data-error="checkInDate"></div>
        </div>
        <div class="field">
          <label for="nbf-checkInTime">Check-in Time</label>
          <input class="input" id="nbf-checkInTime" name="checkInTime" type="time" value="${escapeAttr(state.checkInTime)}" />
        </div>

        <div class="field">
          <label for="nbf-checkOutDate">Expected Check-out Date *</label>
          <input class="input" id="nbf-checkOutDate" name="checkOutDate" type="date" value="${escapeAttr(state.checkOutDate)}" />
          <div class="error" data-error="checkOutDate"></div>
        </div>
        <div class="field">
          <label for="nbf-checkOutTime">Expected Check-out Time</label>
          <input class="input" id="nbf-checkOutTime" name="checkOutTime" type="time" value="${escapeAttr(state.checkOutTime)}" />
        </div>

        <div class="field">
          <label for="nbf-roomId">Room Number *</label>
          <select class="select" id="nbf-roomId" name="roomId">
            <option value="">Select dates first…</option>
          </select>
          <div class="error" data-error="roomId"></div>
          <div class="hint" id="nbf-room-hint"></div>
        </div>
        <div class="field">
          <label>Room Type</label>
          <input class="input" id="nbf-roomType" value="—" disabled />
        </div>

        <div class="field">
          <label>Room Price (₹/night)</label>
          <input class="input" id="nbf-roomPrice" value="—" disabled />
        </div>
        <div class="field">
          <label for="nbf-discount">Discount (₹)</label>
          <input class="input" id="nbf-discount" name="discount" type="number" min="0" value="${escapeAttr(state.discount)}" />
        </div>

        <div class="field">
          <label for="nbf-advance">Advance Paid (₹)</label>
          <input class="input" id="nbf-advance" name="advance" type="number" min="0" value="${escapeAttr(state.advance)}" />
          <div class="error" data-error="advance"></div>
        </div>
        <div class="field">
          <label>Balance</label>
          <input class="input" id="nbf-balance" value="₹0" disabled />
        </div>

        <div class="field">
          <label for="nbf-paymentMethod">Payment Type</label>
          <select class="select" id="nbf-paymentMethod" name="paymentMethod">
            <option value="">Select</option>
            ${PAYMENT_TYPES.map((p) => `<option value="${p}">${p}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="nbf-bookingSource">Booking Source</label>
          <select class="select" id="nbf-bookingSource" name="bookingSource">
            <option value="">Select</option>
            ${BOOKING_SOURCES.map((s) => `<option value="${s}">${s}</option>`).join('')}
          </select>
        </div>

        <div class="field">
          <label for="nbf-partnerId">Partner</label>
          <select class="select" id="nbf-partnerId" name="partnerId">
            <option value="">Loading partners…</option>
          </select>
          <div class="hint">Only Active partners are listed. Selecting one calculates their commission automatically.</div>
        </div>

        <div class="field">
          <label for="nbf-referralCodeUsed">Referral Code (optional)</label>
          <input class="input" id="nbf-referralCodeUsed" name="referralCodeUsed" placeholder="e.g. MMM1234" style="text-transform:uppercase;" />
          <div class="hint">If it matches an existing customer, they're credited automatically.</div>
        </div>

        <div class="field field--full">
          <label for="nbf-remarks">Remarks</label>
          <textarea class="textarea" id="nbf-remarks" name="remarks" rows="2"></textarea>
        </div>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn--outline" id="new-booking-cancel">Cancel</button>
        <button type="submit" class="btn btn--primary" id="new-booking-submit">
          <i class="bi bi-check-lg"></i> Save Booking
        </button>
      </div>
    </form>`;
}

function wireForm(overlay, { state, availableRooms, onSaved, closeSelf }) {
  const form = overlay.querySelector('#new-booking-form');

  overlay.querySelector('#new-booking-cancel').addEventListener('click', closeSelf);

  // ---- Load Active partners into the dropdown ----
  populatePartnerDropdown(overlay.querySelector('#nbf-partnerId'));

  // ---- Live referral code preview ----
  const mobileInput = overlay.querySelector('#nbf-mobile');
  const referralField = overlay.querySelector('#nbf-referralCode');
  mobileInput.addEventListener('input', () => {
    referralField.value = computeReferralCodePreview(mobileInput.value);
  });

  // ---- Room availability lookup once both dates are set ----
  ['#nbf-checkInDate', '#nbf-checkOutDate'].forEach((sel) => {
    overlay.querySelector(sel).addEventListener('change', () => refreshAvailableRooms(overlay, availableRooms));
  });

  // ---- Room selection auto-fills type & price, and updates totals ----
  overlay.querySelector('#nbf-roomId').addEventListener('change', (e) => {
    const room = availableRooms.find((r) => r.roomId === e.target.value);
    overlay.querySelector('#nbf-roomType').value = room ? room.roomType : '—';
    overlay.querySelector('#nbf-roomPrice').value = room ? formatCurrency(room.defaultPrice) : '—';
    updateTotals(overlay);
  });

  // ---- Live totals: recalculate on any relevant change ----
  ['#nbf-checkInDate', '#nbf-checkOutDate', '#nbf-discount', '#nbf-advance'].forEach((sel) => {
    overlay.querySelector(sel).addEventListener('input', () => updateTotals(overlay));
  });

  // ---- Submit ----
  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const formData = new FormData(form);
    const values = Object.fromEntries(formData.entries());
    const selectedRoom = availableRooms.find((r) => r.roomId === values.roomId);

    overlay.querySelectorAll('[data-error]').forEach((el) => (el.textContent = ''));
    overlay.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));

    const errors = runValidation(values, VALIDATION_SCHEMA);

    if (values.checkInDate && values.checkOutDate && new Date(values.checkOutDate) <= new Date(values.checkInDate)) {
      errors.checkOutDate = 'Check-out date must be after check-in date.';
    }

    const totals = computeTotals(values, selectedRoom);
    if (Number(values.advance) > totals.total) {
      errors.advance = `Advance cannot exceed the total (${formatCurrency(totals.total)}).`;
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

    const submitBtn = overlay.querySelector('#new-booking-submit');
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Saving…`;

    try {
      const saved = await createBooking({
        bookingType: 'regular',
        customerName: values.customerName,
        mobile: values.mobile,
        address: values.address,
        checkInDate: values.checkInDate,
        checkInTime: values.checkInTime,
        checkOutDate: values.checkOutDate,
        checkOutTime: values.checkOutTime,
        roomId: values.roomId,
        roomType: selectedRoom ? selectedRoom.roomType : '',
        pricePerNight: selectedRoom ? selectedRoom.defaultPrice : 0,
        discount: values.discount || 0,
        advance: values.advance || 0,
        paymentMethod: values.paymentMethod,
        bookingSource: values.bookingSource,
        partnerId: values.partnerId,
        remarks: values.remarks,
        referralCodeUsed: values.referralCodeUsed,
        // This simplified form doesn't collect adults; the backend requires
        // at least 1, so we send a sane default for a small-cottage booking.
        adults: 1
      });

      toast.success(`Booking ${saved.bookingId} created. Room ${saved.roomNumber || ''} is now Reserved.`);
      closeSelf();
      onSaved(saved);
    } catch (err) {
      toast.error(err.message || 'Could not save the booking.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="bi bi-check-lg"></i> Save Booking`;
    }
  });
}

async function refreshAvailableRooms(overlay, availableRooms) {
  const checkInDate = overlay.querySelector('#nbf-checkInDate').value;
  const checkOutDate = overlay.querySelector('#nbf-checkOutDate').value;
  const roomSelect = overlay.querySelector('#nbf-roomId');
  const hint = overlay.querySelector('#nbf-room-hint');

  if (!checkInDate || !checkOutDate) {
    roomSelect.innerHTML = `<option value="">Select dates first…</option>`;
    return;
  }
  if (new Date(checkOutDate) <= new Date(checkInDate)) {
    roomSelect.innerHTML = `<option value="">Check-out must be after check-in</option>`;
    hint.textContent = '';
    return;
  }

  roomSelect.innerHTML = `<option value="">Loading available rooms…</option>`;
  roomSelect.disabled = true;

  try {
    const rooms = await getAvailableRooms({ checkInDate, checkOutDate });
    availableRooms.length = 0;
    availableRooms.push(...rooms);

    if (rooms.length === 0) {
      roomSelect.innerHTML = `<option value="">No rooms available for these dates</option>`;
      hint.textContent = 'Every room is already booked for this date range — try different dates.';
    } else {
      roomSelect.innerHTML = [`<option value="">Select a room</option>`]
        .concat(rooms.map((r) => `
          <option value="${r.roomId}">
            ${escapeHtml(r.roomNumber)} — ${escapeHtml(r.roomName)} (${r.roomType}, ₹${r.defaultPrice}/night)
          </option>`))
        .join('');
      hint.textContent = `${rooms.length} room${rooms.length === 1 ? '' : 's'} available for these dates.`;
    }
    roomSelect.disabled = false;

    // Selection changed underneath the user (new date range) — clear the
    // dependent read-only fields until they pick again.
    overlay.querySelector('#nbf-roomType').value = '—';
    overlay.querySelector('#nbf-roomPrice').value = '—';
    updateTotals(overlay);
  } catch (err) {
    roomSelect.innerHTML = `<option value="">Could not load rooms</option>`;
    roomSelect.disabled = false;
    toast.error(err.message || 'Could not load available rooms.');
  }
}

function computeTotals(values, selectedRoom) {
  const checkIn = values.checkInDate ? new Date(values.checkInDate) : null;
  const checkOut = values.checkOutDate ? new Date(values.checkOutDate) : null;
  const nights = (checkIn && checkOut && checkOut > checkIn)
    ? Math.round((checkOut - checkIn) / 86400000)
    : 0;

  const price = selectedRoom ? Number(selectedRoom.defaultPrice) || 0 : 0;
  const discount = Number(values.discount) || 0;
  const advance = Number(values.advance) || 0;
  const total = Math.max(0, nights * price - discount);
  const balance = total - advance;

  return { nights, price, total, balance };
}

function updateTotals(overlay) {
  const form = overlay.querySelector('#new-booking-form');
  const formData = new FormData(form);
  const values = Object.fromEntries(formData.entries());
  const roomSelect = overlay.querySelector('#nbf-roomId');
  const roomPriceField = overlay.querySelector('#nbf-roomPrice');

  // Re-derive the selected room's price from the read-only display we
  // already filled on selection, since we don't have the room list here.
  const price = roomPriceField.value && roomPriceField.value !== '—'
    ? Number(roomPriceField.value.replace(/[^\d.]/g, '')) || 0
    : 0;

  const totals = computeTotals(values, price ? { defaultPrice: price } : null);
  overlay.querySelector('#nbf-balance').value = formatCurrency(totals.balance);
  overlay.querySelector('#nbf-balance').style.color = totals.balance > 0 ? 'var(--status-reserved)' : 'var(--status-available)';
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(str = '') {
  return escapeHtml(str).replace(/"/g, '&quot;');
}
