/**
 * js/modules/bookings/bookings.form.js
 *
 * One modal form drives three flows:
 *   mode: 'create'   — new booking, staff picks Pre-Booking or Regular Booking
 *   mode: 'edit'     — editing an existing open booking (any status before CheckedOut/Completed/Cancelled)
 *   mode: 'complete' — a pre-booking being completed into a full Regular Booking
 *                       (pre-filled from the pre-booking, type locked to Regular)
 *
 * Room selection is live: once check-in/check-out dates (and room type,
 * for Regular) are chosen, we call getAvailableRooms so double-booked
 * rooms never appear in the dropdown at all.
 */

import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { validators, runValidation } from '../../utils/validate.js';
import { formatCurrency } from '../../utils/format.js';
import { toISODate } from '../../utils/date.js';
import { createBooking, updateBooking, getAvailableRooms } from './bookings.api.js';

const BOOKING_SOURCES = ['Walk-in', 'Phone', 'OTA', 'Partner Referral', 'Other'];
const PAYMENT_METHODS = ['Cash', 'UPI', 'Bank Transfer', 'Mixed'];
const ID_TYPES = ['Aadhar', 'Passport', 'Driving License', 'Voter ID', 'Other'];
const ROOM_TYPES = ['AC', 'NON-AC'];

const PRE_SCHEMA = {
  customerName: [(v) => validators.required(v, 'Customer name')],
  mobile: [(v) => validators.required(v, 'Mobile number'), (v) => validators.mobile(v, 'Mobile number')],
  checkInDate: [(v) => validators.required(v, 'Expected check-in date')],
  checkOutDate: [(v) => validators.required(v, 'Expected check-out date')],
  preferredRoomType: [(v) => validators.required(v, 'Preferred room type')]
};

const REGULAR_SCHEMA = {
  customerName: [(v) => validators.required(v, 'Customer name')],
  mobile: [(v) => validators.required(v, 'Mobile number'), (v) => validators.mobile(v, 'Mobile number')],
  pincode: [(v) => validators.pincode(v, 'Pincode')],
  checkInDate: [(v) => validators.required(v, 'Check-in date')],
  checkOutDate: [(v) => validators.required(v, 'Check-out date')],
  roomId: [(v) => validators.required(v, 'Room')],
  adults: [(v) => validators.required(v, 'Adults'), (v) => validators.min(v, 1, 'Adults')],
  pricePerNight: [(v) => validators.required(v, 'Price per night'), (v) => validators.min(v, 0, 'Price per night')],
  paymentMethod: [(v) => validators.required(v, 'Payment method')],
  bookingSource: [(v) => validators.required(v, 'Booking source')]
};

let state = {}; // form working state, rebuilt fresh on every open

export function openBookingFormModal({ mode = 'create', booking = null, defaultType = 'regular', onSaved }) {
  const isComplete = mode === 'complete';
  const isEdit = mode === 'edit';

  state = {
    bookingId: booking?.bookingId || null,
    bookingType: isComplete ? 'regular' : (booking?.bookingType || defaultType),
    typeLocked: isComplete || (isEdit && booking?.bookingType === 'regular'),
    customerName: booking?.customerName || '',
    mobile: booking?.mobile || '',
    altMobile: booking?.altMobile || '',
    address: booking?.address || '',
    city: booking?.city || '',
    state: booking?.state || '',
    pincode: booking?.pincode || '',
    adults: booking?.adults ?? 1,
    children: booking?.children ?? 0,
    vehicleNumber: booking?.vehicleNumber || '',
    idType: booking?.idType || '',
    idNumber: booking?.idNumber || '',
    checkInDate: booking?.checkInDate || toISODate(new Date()),
    checkInTime: booking?.checkInTime || '',
    checkOutDate: booking?.checkOutDate || '',
    checkOutTime: booking?.checkOutTime || '',
    roomType: booking?.roomType || (isComplete ? booking?.roomType : ''),
    roomId: booking?.roomId || '',
    preferredRoomType: booking?.roomType || '',
    pricePerNight: booking?.pricePerNight ?? '',
    discount: booking?.discount ?? 0,
    extraCharges: booking?.extraCharges ?? 0,
    laundryCharges: booking?.laundryCharges ?? 0,
    foodCharges: booking?.foodCharges ?? 0,
    otherCharges: booking?.otherCharges ?? 0,
    advance: booking?.advance ?? 0,
    paymentMethod: booking?.paymentMethod || '',
    bookingSource: booking?.bookingSource || '',
    partnerId: booking?.partnerId || '',
    remarks: booking?.remarks || ''
  };

  const availableRoomsCache = []; // populated by refreshAvailableRooms

  const close = openModal({
    title: modalTitle(mode, booking),
    bodyHtml: renderForm(mode),
    closeOnOverlayClick: false,
    onMount: (overlay) => wireForm(overlay, { mode, booking, onSaved, closeSelf: () => close(), availableRoomsCache })
  });

  return close;
}

function modalTitle(mode, booking) {
  if (mode === 'complete') return `Complete Booking — ${booking.bookingId}`;
  if (mode === 'edit') return `Edit Booking — ${booking.bookingId}`;
  return 'New Booking';
}

function renderForm(mode) {
  const showTypeToggle = mode === 'create';
  const isRegular = state.bookingType === 'regular';

  return `
    <form id="booking-form" novalidate>
      ${showTypeToggle ? `
        <div class="field field--full" style="margin-bottom:20px;">
          <label>Booking Type</label>
          <div style="display:flex; gap:10px;">
            <button type="button" class="btn ${isRegular ? 'btn--primary' : 'btn--outline'} btn--sm" data-type-btn="regular" style="flex:1;">
              <i class="bi bi-journal-check"></i> Regular Booking
            </button>
            <button type="button" class="btn ${!isRegular ? 'btn--primary' : 'btn--outline'} btn--sm" data-type-btn="pre" style="flex:1;">
              <i class="bi bi-bookmark-star"></i> Pre-Booking
            </button>
          </div>
          <div class="hint">Pre-Booking captures just enough to hold a room — reception completes the rest at check-in.</div>
        </div>
      ` : ''}

      <div class="form-grid">
        <div class="field">
          <label for="bf-customerName">Customer Name *</label>
          <input class="input" id="bf-customerName" name="customerName" value="${escapeAttr(state.customerName)}" />
          <div class="error" data-error="customerName"></div>
        </div>
        <div class="field">
          <label for="bf-mobile">Mobile Number *</label>
          <input class="input" id="bf-mobile" name="mobile" maxlength="10" value="${escapeAttr(state.mobile)}" />
          <div class="error" data-error="mobile"></div>
        </div>

        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-altMobile">Alternate Mobile</label>
          <input class="input" id="bf-altMobile" name="altMobile" maxlength="10" value="${escapeAttr(state.altMobile)}" />
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-vehicleNumber">Vehicle Number</label>
          <input class="input" id="bf-vehicleNumber" name="vehicleNumber" value="${escapeAttr(state.vehicleNumber)}" />
        </div>

        <div class="field field--full" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-address">Address</label>
          <input class="input" id="bf-address" name="address" value="${escapeAttr(state.address)}" />
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-city">City</label>
          <input class="input" id="bf-city" name="city" value="${escapeAttr(state.city)}" />
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-state">State</label>
          <input class="input" id="bf-state" name="state" value="${escapeAttr(state.state)}" />
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-pincode">Pincode</label>
          <input class="input" id="bf-pincode" name="pincode" maxlength="6" value="${escapeAttr(state.pincode)}" />
          <div class="error" data-error="pincode"></div>
        </div>

        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-adults">Adults *</label>
          <input class="input" id="bf-adults" name="adults" type="number" min="1" value="${escapeAttr(state.adults)}" />
          <div class="error" data-error="adults"></div>
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-children">Children</label>
          <input class="input" id="bf-children" name="children" type="number" min="0" value="${escapeAttr(state.children)}" />
        </div>

        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-idType">ID Type</label>
          <select class="select" id="bf-idType" name="idType">
            <option value="">Select</option>
            ${ID_TYPES.map((t) => `<option value="${t}" ${state.idType === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-idNumber">ID Number</label>
          <input class="input" id="bf-idNumber" name="idNumber" value="${escapeAttr(state.idNumber)}" />
        </div>

        <div class="field">
          <label for="bf-checkInDate">${isRegular ? 'Check-in Date' : 'Expected Check-in'} *</label>
          <input class="input" id="bf-checkInDate" name="checkInDate" type="date" value="${escapeAttr(state.checkInDate)}" />
          <div class="error" data-error="checkInDate"></div>
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-checkInTime">Check-in Time</label>
          <input class="input" id="bf-checkInTime" name="checkInTime" type="time" value="${escapeAttr(state.checkInTime)}" />
        </div>
        <div class="field">
          <label for="bf-checkOutDate">${isRegular ? 'Check-out Date' : 'Expected Check-out'} *</label>
          <input class="input" id="bf-checkOutDate" name="checkOutDate" type="date" value="${escapeAttr(state.checkOutDate)}" />
          <div class="error" data-error="checkOutDate"></div>
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-checkOutTime">Check-out Time</label>
          <input class="input" id="bf-checkOutTime" name="checkOutTime" type="time" value="${escapeAttr(state.checkOutTime)}" />
        </div>

        <div class="field">
          <label for="bf-roomType">${isRegular ? 'Room Type' : 'Preferred Room Type'} *</label>
          <select class="select" id="bf-roomType" name="${isRegular ? 'roomType' : 'preferredRoomType'}">
            <option value="">Select</option>
            ${ROOM_TYPES.map((t) => `<option value="${t}" ${(isRegular ? state.roomType : state.preferredRoomType) === t ? 'selected' : ''}>${t === 'NON-AC' ? 'NON AC' : t}</option>`).join('')}
          </select>
          <div class="error" data-error="roomType"></div>
        </div>
        <div class="field">
          <label for="bf-roomId">${isRegular ? 'Room' : 'Preferred Room'} ${isRegular ? '*' : '(optional)'}</label>
          <select class="select" id="bf-roomId" name="roomId">
            <option value="">Select dates & type first…</option>
          </select>
          <div class="error" data-error="roomId"></div>
          <div class="hint" id="bf-room-hint"></div>
        </div>

        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-pricePerNight">Price per Night (₹) *</label>
          <input class="input" id="bf-pricePerNight" name="pricePerNight" type="number" min="0" value="${escapeAttr(state.pricePerNight)}" />
          <div class="error" data-error="pricePerNight"></div>
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-discount">Discount (₹)</label>
          <input class="input" id="bf-discount" name="discount" type="number" min="0" value="${escapeAttr(state.discount)}" />
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-extraCharges">Extra Charges (₹)</label>
          <input class="input" id="bf-extraCharges" name="extraCharges" type="number" min="0" value="${escapeAttr(state.extraCharges)}" />
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-laundryCharges">Laundry Charges (₹)</label>
          <input class="input" id="bf-laundryCharges" name="laundryCharges" type="number" min="0" value="${escapeAttr(state.laundryCharges)}" />
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-foodCharges">Food Charges (₹)</label>
          <input class="input" id="bf-foodCharges" name="foodCharges" type="number" min="0" value="${escapeAttr(state.foodCharges)}" />
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-otherCharges">Other Charges (₹)</label>
          <input class="input" id="bf-otherCharges" name="otherCharges" type="number" min="0" value="${escapeAttr(state.otherCharges)}" />
        </div>

        <div class="field">
          <label for="bf-advance">Advance Amount (₹)</label>
          <input class="input" id="bf-advance" name="advance" type="number" min="0" value="${escapeAttr(state.advance)}" />
        </div>
        <div class="field" data-regular-only style="${isRegular ? '' : 'display:none;'}">
          <label for="bf-paymentMethod">Payment Method *</label>
          <select class="select" id="bf-paymentMethod" name="paymentMethod">
            <option value="">Select</option>
            ${PAYMENT_METHODS.map((m) => `<option value="${m}" ${state.paymentMethod === m ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
          <div class="error" data-error="paymentMethod"></div>
        </div>

        <div class="field">
          <label for="bf-bookingSource">Booking Source ${isRegular ? '*' : ''}</label>
          <select class="select" id="bf-bookingSource" name="bookingSource">
            <option value="">Select</option>
            ${BOOKING_SOURCES.map((s) => `<option value="${s}" ${state.bookingSource === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
          <div class="error" data-error="bookingSource"></div>
        </div>
        <div class="field">
          <label for="bf-partnerId">Partner</label>
          <input class="input" id="bf-partnerId" name="partnerId" placeholder="Driver / agency / guide name" value="${escapeAttr(state.partnerId)}" />
          <div class="hint">Full partner directory & commission tracking arrives in a later module — enter their name here for now.</div>
        </div>

        <div class="field field--full">
          <label for="bf-remarks">Remarks</label>
          <textarea class="textarea" id="bf-remarks" name="remarks" rows="2">${escapeHtml(state.remarks)}</textarea>
        </div>
      </div>

      <div id="booking-totals-preview" data-regular-only style="${isRegular ? '' : 'display:none;'} margin-top:20px; padding:16px; background:var(--navy-50); border-radius:var(--radius-md);"></div>

      <div class="form-actions">
        <button type="button" class="btn btn--outline" id="booking-form-cancel">Cancel</button>
        <button type="submit" class="btn btn--primary" id="booking-form-submit">
          <i class="bi bi-check-lg"></i> ${mode === 'edit' ? 'Save Changes' : mode === 'complete' ? 'Complete Booking' : 'Create Booking'}
        </button>
      </div>
    </form>`;
}

function wireForm(overlay, { mode, booking, onSaved, closeSelf, availableRoomsCache }) {
  const form = overlay.querySelector('#booking-form');

  overlay.querySelector('#booking-form-cancel').addEventListener('click', closeSelf);

  // ---- Booking type toggle (create mode only) ----
  overlay.querySelectorAll('[data-type-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      captureFormIntoState(overlay);
      state.bookingType = btn.dataset.typeBtn;
      rerenderForm(overlay, mode, booking, { onSaved, closeSelf, availableRoomsCache });
    });
  });

  // ---- Live room availability lookup ----
  const dateAndTypeInputs = ['#bf-checkInDate', '#bf-checkOutDate', '#bf-roomType'];
  dateAndTypeInputs.forEach((sel) => {
    const el = overlay.querySelector(sel);
    if (el) el.addEventListener('change', () => refreshAvailableRooms(overlay, booking, availableRoomsCache));
  });

  // ---- Room selection autofills price ----
  const roomSelect = overlay.querySelector('#bf-roomId');
  if (roomSelect) {
    roomSelect.addEventListener('change', () => {
      const room = availableRoomsCache.find((r) => r.roomId === roomSelect.value);
      const priceInput = overlay.querySelector('#bf-pricePerNight');
      if (room && priceInput && (priceInput.value === '' || priceInput.dataset.autofilled === 'true')) {
        priceInput.value = room.defaultPrice;
        priceInput.dataset.autofilled = 'true';
      }
      updateTotalsPreview(overlay);
    });
  }

  // Manual edits to price stop future autofill overwrites.
  const priceInput = overlay.querySelector('#bf-pricePerNight');
  if (priceInput) priceInput.addEventListener('input', () => { priceInput.dataset.autofilled = 'false'; });

  // ---- Live totals preview (Regular only) ----
  ['#bf-checkInDate', '#bf-checkOutDate', '#bf-pricePerNight', '#bf-discount', '#bf-extraCharges',
    '#bf-laundryCharges', '#bf-foodCharges', '#bf-otherCharges', '#bf-advance'].forEach((sel) => {
    const el = overlay.querySelector(sel);
    if (el) el.addEventListener('input', () => updateTotalsPreview(overlay));
  });

  // Initial population if dates/type already present (edit/complete modes)
  if (state.checkInDate && state.checkOutDate && (state.bookingType === 'pre' ? state.preferredRoomType : state.roomType)) {
    refreshAvailableRooms(overlay, booking, availableRoomsCache);
  }
  updateTotalsPreview(overlay);

  // ---- Submit ----
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    captureFormIntoState(overlay);

    const isRegular = state.bookingType === 'regular';
    const values = buildPayload(mode);
    const schema = isRegular ? REGULAR_SCHEMA : PRE_SCHEMA;

    overlay.querySelectorAll('[data-error]').forEach((el) => (el.textContent = ''));
    overlay.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));

    const errors = runValidation(values, schema);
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

    const submitBtn = overlay.querySelector('#booking-form-submit');
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Saving…`;

    try {
      let saved;
      if (mode === 'edit' || mode === 'complete') {
        saved = await updateBooking({ bookingId: booking.bookingId, ...values });
        toast.success(mode === 'complete' ? `Booking ${saved.bookingId} completed.` : `Booking ${saved.bookingId} updated.`);
      } else {
        saved = await createBooking(values);
        toast.success(`${isRegular ? 'Booking' : 'Pre-booking'} ${saved.bookingId} created.`);
      }
      closeSelf();
      onSaved(saved);
    } catch (err) {
      toast.error(err.message || 'Could not save the booking.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="bi bi-check-lg"></i> ${mode === 'edit' ? 'Save Changes' : mode === 'complete' ? 'Complete Booking' : 'Create Booking'}`;
    }
  });
}

function rerenderForm(overlay, mode, booking, wireArgs) {
  const modal = overlay.querySelector('.modal__body');
  modal.innerHTML = renderForm(mode);
  wireForm(overlay, { mode, booking, ...wireArgs });
}

function captureFormIntoState(overlay) {
  const form = overlay.querySelector('#booking-form');
  if (!form) return;
  const formData = new FormData(form);
  for (const [key, value] of formData.entries()) {
    state[key] = value;
  }
}

function buildPayload(mode) {
  const isRegular = state.bookingType === 'regular';
  const base = {
    bookingType: state.bookingType,
    customerName: state.customerName,
    mobile: state.mobile,
    checkInDate: state.checkInDate,
    checkOutDate: state.checkOutDate,
    advance: state.advance || 0,
    bookingSource: state.bookingSource,
    partnerId: state.partnerId,
    remarks: state.remarks
  };

  if (!isRegular) {
    return {
      ...base,
      preferredRoomType: state.preferredRoomType,
      preferredRoom: state.roomId || ''
    };
  }

  return {
    ...base,
    altMobile: state.altMobile,
    address: state.address,
    city: state.city,
    state: state.state,
    pincode: state.pincode,
    adults: state.adults,
    children: state.children,
    vehicleNumber: state.vehicleNumber,
    idType: state.idType,
    idNumber: state.idNumber,
    checkInTime: state.checkInTime,
    checkOutTime: state.checkOutTime,
    roomId: state.roomId,
    roomType: state.roomType,
    pricePerNight: state.pricePerNight,
    discount: state.discount || 0,
    extraCharges: state.extraCharges || 0,
    laundryCharges: state.laundryCharges || 0,
    foodCharges: state.foodCharges || 0,
    otherCharges: state.otherCharges || 0,
    paymentMethod: state.paymentMethod
  };
}

async function refreshAvailableRooms(overlay, booking, availableRoomsCache) {
  captureFormIntoState(overlay);

  const isRegular = state.bookingType === 'regular';
  const roomType = isRegular ? state.roomType : state.preferredRoomType;
  const roomSelect = overlay.querySelector('#bf-roomId');
  const hint = overlay.querySelector('#bf-room-hint');
  if (!roomSelect) return;

  if (!state.checkInDate || !state.checkOutDate) {
    roomSelect.innerHTML = `<option value="">Select dates & type first…</option>`;
    return;
  }
  if (new Date(state.checkOutDate) <= new Date(state.checkInDate)) {
    roomSelect.innerHTML = `<option value="">Check-out must be after check-in</option>`;
    return;
  }

  roomSelect.innerHTML = `<option value="">Loading available rooms…</option>`;
  roomSelect.disabled = true;

  try {
    const rooms = await getAvailableRooms({
      checkInDate: state.checkInDate,
      checkOutDate: state.checkOutDate,
      roomType: roomType || undefined,
      excludeBookingId: booking?.bookingId || undefined
    });

    availableRoomsCache.length = 0;
    availableRoomsCache.push(...rooms);

    const currentRoomId = state.roomId;
    const currentStillListed = rooms.some((r) => r.roomId === currentRoomId);

    const options = [`<option value="">${isRegular ? 'Select a room' : 'No preference'}</option>`]
      .concat(rooms.map((r) => `
        <option value="${r.roomId}" ${r.roomId === currentRoomId ? 'selected' : ''}>
          ${escapeHtml(r.roomNumber)} — ${escapeHtml(r.roomName)} (₹${r.defaultPrice}/night, ${r.capacity} guests)
        </option>`));

    // Keep the currently-assigned room selectable even if something else
    // made it briefly unavailable, so editing an existing booking never
    // silently drops its own room.
    if (currentRoomId && !currentStillListed) {
      options.push(`<option value="${currentRoomId}" selected>Currently assigned room (kept)</option>`);
    }

    roomSelect.innerHTML = options.join('');
    roomSelect.disabled = false;

    if (hint) {
      hint.textContent = rooms.length === 0
        ? 'No rooms of this type are available for the selected dates.'
        : `${rooms.length} room${rooms.length === 1 ? '' : 's'} available for these dates.`;
    }

    updateTotalsPreview(overlay);
  } catch (err) {
    roomSelect.innerHTML = `<option value="">Could not load rooms</option>`;
    roomSelect.disabled = false;
    toast.error(err.message || 'Could not load available rooms.');
  }
}

function updateTotalsPreview(overlay) {
  const container = overlay.querySelector('#booking-totals-preview');
  if (!container || state.bookingType !== 'regular') return;

  captureFormIntoState(overlay);

  const checkIn = state.checkInDate ? new Date(state.checkInDate) : null;
  const checkOut = state.checkOutDate ? new Date(state.checkOutDate) : null;
  const nights = (checkIn && checkOut && checkOut > checkIn)
    ? Math.round((checkOut - checkIn) / 86400000)
    : 0;

  const price = Number(state.pricePerNight) || 0;
  const roomCharge = nights * price;
  const extras = (Number(state.extraCharges) || 0) + (Number(state.laundryCharges) || 0)
    + (Number(state.foodCharges) || 0) + (Number(state.otherCharges) || 0);
  const discount = Number(state.discount) || 0;
  const total = Math.max(0, roomCharge + extras - discount);
  const advance = Number(state.advance) || 0;
  const balance = total - advance;

  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; font-size:var(--fs-sm); margin-bottom:4px;">
      <span style="color:var(--text-secondary);">Nights × Price</span>
      <span>${nights} × ${formatCurrency(price)} = ${formatCurrency(roomCharge)}</span>
    </div>
    <div style="display:flex; justify-content:space-between; font-size:var(--fs-sm); margin-bottom:4px;">
      <span style="color:var(--text-secondary);">Extra / Laundry / Food / Other</span>
      <span>${formatCurrency(extras)}</span>
    </div>
    <div style="display:flex; justify-content:space-between; font-size:var(--fs-sm); margin-bottom:4px;">
      <span style="color:var(--text-secondary);">Discount</span>
      <span>−${formatCurrency(discount)}</span>
    </div>
    <div style="display:flex; justify-content:space-between; font-weight:700; padding-top:8px; border-top:1px solid var(--border-strong); margin-top:6px;">
      <span>Total</span><span>${formatCurrency(total)}</span>
    </div>
    <div style="display:flex; justify-content:space-between; font-size:var(--fs-sm);">
      <span style="color:var(--text-secondary);">Advance</span><span>${formatCurrency(advance)}</span>
    </div>
    <div style="display:flex; justify-content:space-between; font-weight:700; color:${balance > 0 ? 'var(--status-reserved)' : 'var(--status-available)'};">
      <span>Balance</span><span>${formatCurrency(balance)}</span>
    </div>`;
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(str = '') {
  return escapeHtml(str).replace(/"/g, '&quot;');
}
