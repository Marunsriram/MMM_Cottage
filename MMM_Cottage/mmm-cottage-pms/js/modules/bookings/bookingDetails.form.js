/**
 * js/modules/bookings/bookingDetails.form.js
 *
 * One form, two modes, because they need almost identical fields:
 *
 *   mode: 'edit'    — an existing Reserved REGULAR booking. Booking ID
 *                      and Referral Code are shown but locked (never
 *                      change). Uses updateBooking().
 *   mode: 'convert' — an existing Reserved PRE-booking being completed
 *                      into a regular booking ("Convert to Booking").
 *                      Prefills the pre-booking's fields, adds room
 *                      selection + remaining charge fields. Uses
 *                      updateBooking({ bookingType: 'regular', ... }),
 *                      which the backend already handles as an upgrade.
 *
 * Both call the same already-existing updateBooking() — no new backend
 * action was needed for this form.
 *
 * Price-on-edit rule: if the assigned room doesn't change, the original
 * pricePerNight is preserved (in case it was ever manually adjusted).
 * If the room IS changed, the new room's current defaultPrice is used.
 */

import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { validators, runValidation } from '../../utils/validate.js';
import { formatCurrency } from '../../utils/format.js';
import { updateBooking, getAvailableRooms } from './bookings.api.js';
import { getPartners } from '../partners/partners.api.js';

const PAYMENT_TYPES = ['UPI', 'Cash'];
const BOOKING_SOURCES = ['Walk-in', 'Phone Call', 'Auto Driver', 'Travel Agent', 'Referral'];

const VALIDATION_SCHEMA = {
  customerName: [(v) => validators.required(v, 'Customer name')],
  mobile: [(v) => validators.required(v, 'Mobile number'), (v) => validators.mobile(v, 'Mobile number')],
  checkInDate: [(v) => validators.required(v, 'Check-in date')],
  checkOutDate: [(v) => validators.required(v, 'Check-out date')],
  roomId: [(v) => validators.required(v, 'Room')]
};

export function openBookingDetailsFormModal({ mode, booking, onSaved }) {
  const isConvert = mode === 'convert';
  const originalRoomId = booking.roomId || '';
  const originalPricePerNight = booking.pricePerNight || 0;

  let availableRooms = [];

  const close = openModal({
    title: isConvert ? `Convert to Booking — ${booking.bookingId}` : `Edit Booking — ${booking.bookingId}`,
    bodyHtml: renderForm({ mode, booking }),
    closeOnOverlayClick: false,
    onMount: (overlay) => wireForm(overlay, {
      mode, booking, availableRooms, originalRoomId, originalPricePerNight, onSaved, closeSelf: () => close()
    })
  });

  return close;
}

function renderForm({ mode, booking }) {
  const isConvert = mode === 'convert';

  return `
    <form id="booking-details-form" novalidate>
      <div class="form-grid">
        <div class="field">
          <label>Booking ID</label>
          <input class="input" value="${booking.bookingId}" disabled />
        </div>
        <div class="field">
          <label>Referral Code</label>
          <input class="input" value="${booking.referralCode || '—'}" disabled />
        </div>

        <div class="field">
          <label for="bdf-customerName">Customer Name *</label>
          <input class="input" id="bdf-customerName" name="customerName" value="${escapeAttr(booking.customerName)}" />
          <div class="error" data-error="customerName"></div>
        </div>
        <div class="field">
          <label for="bdf-mobile">Mobile Number *</label>
          <input class="input" id="bdf-mobile" name="mobile" maxlength="10" value="${escapeAttr(booking.mobile)}" />
          <div class="error" data-error="mobile"></div>
        </div>

        <div class="field field--full">
          <label for="bdf-address">Address</label>
          <input class="input" id="bdf-address" name="address" value="${escapeAttr(booking.address || '')}" />
        </div>

        <div class="field">
          <label for="bdf-checkInDate">Check-in Date *</label>
          <input class="input" id="bdf-checkInDate" name="checkInDate" type="date" value="${escapeAttr(booking.checkInDate)}" />
          <div class="error" data-error="checkInDate"></div>
        </div>
        <div class="field">
          <label for="bdf-checkInTime">Check-in Time</label>
          <input class="input" id="bdf-checkInTime" name="checkInTime" type="time" value="${escapeAttr(booking.checkInTime || '')}" />
        </div>

        <div class="field">
          <label for="bdf-checkOutDate">Check-out Date *</label>
          <input class="input" id="bdf-checkOutDate" name="checkOutDate" type="date" value="${escapeAttr(booking.checkOutDate)}" />
          <div class="error" data-error="checkOutDate"></div>
        </div>
        <div class="field">
          <label for="bdf-checkOutTime">Check-out Time</label>
          <input class="input" id="bdf-checkOutTime" name="checkOutTime" type="time" value="${escapeAttr(booking.checkOutTime || '')}" />
        </div>

        <div class="field">
          <label for="bdf-roomId">Room ${isConvert ? '*' : '*'}</label>
          <select class="select" id="bdf-roomId" name="roomId">
            <option value="">Loading available rooms…</option>
          </select>
          <div class="error" data-error="roomId"></div>
          <div class="hint" id="bdf-room-hint"></div>
        </div>
        <div class="field">
          <label>Room Type</label>
          <input class="input" id="bdf-roomType" value="${booking.roomType || '—'}" disabled />
        </div>

        <div class="field">
          <label>Room Price (₹/night)</label>
          <input class="input" id="bdf-roomPrice" value="${booking.pricePerNight ? formatCurrency(booking.pricePerNight) : '—'}" disabled />
        </div>
        <div class="field">
          <label for="bdf-discount">Discount (₹)</label>
          <input class="input" id="bdf-discount" name="discount" type="number" min="0" value="${escapeAttr(booking.discount || 0)}" />
        </div>

        <div class="field">
          <label for="bdf-advance">Advance Paid (₹)</label>
          <input class="input" id="bdf-advance" name="advance" type="number" min="0" value="${escapeAttr(booking.advance || 0)}" />
          <div class="error" data-error="advance"></div>
        </div>
        <div class="field">
          <label>Balance</label>
          <input class="input" id="bdf-balance" value="—" disabled />
        </div>

        <div class="field">
          <label for="bdf-paymentMethod">Payment Type</label>
          <select class="select" id="bdf-paymentMethod" name="paymentMethod">
            <option value="">Select</option>
            ${PAYMENT_TYPES.map((p) => `<option value="${p}" ${booking.paymentMethod === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="bdf-bookingSource">Booking Source</label>
          <select class="select" id="bdf-bookingSource" name="bookingSource">
            <option value="">Select</option>
            ${BOOKING_SOURCES.map((s) => `<option value="${s}" ${booking.bookingSource === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>

        <div class="field">
          <label for="bdf-partnerId">Partner</label>
          <select class="select" id="bdf-partnerId" name="partnerId">
            <option value="">Loading partners…</option>
          </select>
          <div class="hint">Only Active partners are listed. Selecting one calculates their commission automatically.</div>
        </div>

        <div class="field">
          <label for="bdf-referralCodeUsed">Referral Code (optional)</label>
          <input class="input" id="bdf-referralCodeUsed" name="referralCodeUsed" value="${escapeAttr(booking.referralCodeUsed || '')}" style="text-transform:uppercase;" />
          <div class="hint">If it matches an existing customer, they're credited automatically.</div>
        </div>

        <div class="field field--full">
          <label for="bdf-remarks">Remarks</label>
          <textarea class="textarea" id="bdf-remarks" name="remarks" rows="2">${escapeHtml(booking.remarks || '')}</textarea>
        </div>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn--outline" id="booking-details-cancel">Cancel</button>
        <button type="submit" class="btn btn--primary" id="booking-details-submit">
          <i class="bi bi-check-lg"></i> ${isConvert ? 'Complete Booking' : 'Save Changes'}
        </button>
      </div>
    </form>`;
}

function wireForm(overlay, { mode, booking, availableRooms, originalRoomId, originalPricePerNight, onSaved, closeSelf }) {
  const form = overlay.querySelector('#booking-details-form');
  overlay.querySelector('#booking-details-cancel').addEventListener('click', closeSelf);

  populatePartnerDropdown(overlay.querySelector('#bdf-partnerId'), booking.partnerId || '');

  ['#bdf-checkInDate', '#bdf-checkOutDate'].forEach((sel) => {
    overlay.querySelector(sel).addEventListener('change', () => refreshAvailableRooms(overlay, booking, availableRooms, originalRoomId, originalPricePerNight));
  });

  overlay.querySelector('#bdf-roomId').addEventListener('change', (e) => {
    const room = availableRooms.find((r) => r.roomId === e.target.value);
    const roomTypeField = overlay.querySelector('#bdf-roomType');
    const roomPriceField = overlay.querySelector('#bdf-roomPrice');

    if (room) {
      roomTypeField.value = room.roomType;
      // Preserve the original price if the room is unchanged; use the
      // room's current price if it changed to a different room.
      roomPriceField.value = formatCurrency(e.target.value === originalRoomId ? originalPricePerNight : room.defaultPrice);
    }
    updateTotals(overlay);
  });

  ['#bdf-checkInDate', '#bdf-checkOutDate', '#bdf-discount', '#bdf-advance'].forEach((sel) => {
    overlay.querySelector(sel).addEventListener('input', () => updateTotals(overlay));
  });

  // Initial load
  refreshAvailableRooms(overlay, booking, availableRooms, originalRoomId, originalPricePerNight);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const formData = new FormData(form);
    const values = Object.fromEntries(formData.entries());
    const selectedRoom = availableRooms.find((r) => r.roomId === values.roomId);
    const priceToUse = values.roomId === originalRoomId ? originalPricePerNight : (selectedRoom ? selectedRoom.defaultPrice : 0);

    overlay.querySelectorAll('[data-error]').forEach((el) => (el.textContent = ''));
    overlay.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));

    const errors = runValidation(values, VALIDATION_SCHEMA);
    if (values.checkInDate && values.checkOutDate && new Date(values.checkOutDate) <= new Date(values.checkInDate)) {
      errors.checkOutDate = 'Check-out date must be after check-in date.';
    }

    const nights = computeNights(values.checkInDate, values.checkOutDate);
    const total = Math.max(0, nights * priceToUse - (Number(values.discount) || 0));
    if (Number(values.advance) > total) {
      errors.advance = `Advance cannot exceed the total (${formatCurrency(total)}).`;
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

    const submitBtn = overlay.querySelector('#booking-details-submit');
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Saving…`;

    try {
      const saved = await updateBooking({
        bookingId: booking.bookingId,
        bookingType: 'regular',
        customerName: values.customerName,
        mobile: values.mobile,
        address: values.address,
        checkInDate: values.checkInDate,
        checkInTime: values.checkInTime,
        checkOutDate: values.checkOutDate,
        checkOutTime: values.checkOutTime,
        roomId: values.roomId,
        roomType: selectedRoom ? selectedRoom.roomType : booking.roomType,
        pricePerNight: priceToUse,
        discount: values.discount || 0,
        advance: values.advance || 0,
        paymentMethod: values.paymentMethod,
        bookingSource: values.bookingSource,
        partnerId: values.partnerId,
        remarks: values.remarks,
        referralCodeUsed: values.referralCodeUsed,
        // Regular bookings always need adults >= 1 server-side; this form
        // doesn't expose it, so we preserve whatever it already was (an
        // edited regular booking always has one) or default to 1 when
        // converting a pre-booking (which never collected it).
        adults: booking.adults || 1
      });

      toast.success(mode === 'convert' ? `Booking ${saved.bookingId} completed.` : `Booking ${saved.bookingId} updated.`);
      closeSelf();
      onSaved(saved);
    } catch (err) {
      toast.error(err.message || 'Could not save this booking.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="bi bi-check-lg"></i> ${mode === 'convert' ? 'Complete Booking' : 'Save Changes'}`;
    }
  });
}

async function refreshAvailableRooms(overlay, booking, availableRooms, originalRoomId, originalPricePerNight) {
  const checkInDate = overlay.querySelector('#bdf-checkInDate').value;
  const checkOutDate = overlay.querySelector('#bdf-checkOutDate').value;
  const roomSelect = overlay.querySelector('#bdf-roomId');
  const hint = overlay.querySelector('#bdf-room-hint');

  if (!checkInDate || !checkOutDate) {
    roomSelect.innerHTML = `<option value="">Select dates first…</option>`;
    return;
  }
  if (new Date(checkOutDate) <= new Date(checkInDate)) {
    roomSelect.innerHTML = `<option value="">Check-out must be after check-in</option>`;
    return;
  }

  roomSelect.innerHTML = `<option value="">Loading available rooms…</option>`;
  roomSelect.disabled = true;

  try {
    const rooms = await getAvailableRooms({ checkInDate, checkOutDate, excludeBookingId: booking.bookingId });
    availableRooms.length = 0;
    availableRooms.push(...rooms);

    const currentRoomId = originalRoomId;
    const currentStillListed = rooms.some((r) => r.roomId === currentRoomId);

    const options = [`<option value="">Select a room</option>`]
      .concat(rooms.map((r) => `
        <option value="${r.roomId}" ${r.roomId === currentRoomId ? 'selected' : ''}>
          ${escapeHtml(r.roomNumber)} — ${escapeHtml(r.roomName)} (${r.roomType}, ₹${r.defaultPrice}/night)
        </option>`));

    if (currentRoomId && !currentStillListed) {
      options.push(`<option value="${currentRoomId}" selected>Currently assigned room (kept)</option>`);
    }

    roomSelect.innerHTML = options.join('');
    roomSelect.disabled = false;

    if (hint) {
      hint.textContent = rooms.length === 0
        ? 'No rooms are available for these dates.'
        : `${rooms.length} room${rooms.length === 1 ? '' : 's'} available for these dates.`;
    }

    // Reflect the currently-selected room's type/price into the read-only fields.
    const selected = rooms.find((r) => r.roomId === roomSelect.value);
    if (selected) {
      overlay.querySelector('#bdf-roomType').value = selected.roomType;
      overlay.querySelector('#bdf-roomPrice').value = formatCurrency(
        roomSelect.value === originalRoomId ? originalPricePerNight : selected.defaultPrice
      );
    }

    updateTotals(overlay);
  } catch (err) {
    roomSelect.innerHTML = `<option value="">Could not load rooms</option>`;
    roomSelect.disabled = false;
    toast.error(err.message || 'Could not load available rooms.');
  }
}

function computeNights(checkInDate, checkOutDate) {
  if (!checkInDate || !checkOutDate) return 0;
  const checkIn = new Date(checkInDate);
  const checkOut = new Date(checkOutDate);
  if (checkOut <= checkIn) return 0;
  return Math.round((checkOut - checkIn) / 86400000);
}

function updateTotals(overlay) {
  const checkInDate = overlay.querySelector('#bdf-checkInDate').value;
  const checkOutDate = overlay.querySelector('#bdf-checkOutDate').value;
  const discount = Number(overlay.querySelector('#bdf-discount').value) || 0;
  const advance = Number(overlay.querySelector('#bdf-advance').value) || 0;
  const priceField = overlay.querySelector('#bdf-roomPrice').value;
  const price = priceField && priceField !== '—' ? Number(priceField.replace(/[^\d.]/g, '')) || 0 : 0;

  const nights = computeNights(checkInDate, checkOutDate);
  const total = Math.max(0, nights * price - discount);
  const balance = total - advance;

  const balanceField = overlay.querySelector('#bdf-balance');
  balanceField.value = formatCurrency(balance);
  balanceField.style.color = balance > 0 ? 'var(--status-reserved)' : 'var(--status-available)';
}

/**
 * Loads Active partners into a <select name="partnerId">, preselecting
 * currentPartnerId if given. If that partner is no longer Active (or is
 * a legacy free-text value from before the Partners module existed), it's
 * kept as a disabled-looking trailing option so saving doesn't silently
 * wipe out whatever was already on the booking.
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

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(str = '') {
  return escapeHtml(str).replace(/"/g, '&quot;');
}
