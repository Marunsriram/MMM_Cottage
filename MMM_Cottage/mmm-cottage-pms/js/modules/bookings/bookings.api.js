/**
 * js/modules/bookings/bookings.api.js
 * Talks to apps-script/Bookings.gs via the shared API client.
 * Action names here match apps-script/Code.js's POST_ACTIONS/GET_ACTIONS exactly.
 */

import { api } from '../../api/client.js';

export function getBookings(filters = {}) {
  // filters: { status, roomId, bookingSource, partner, dateFrom, dateTo, search }
  return api.get('getBookings', filters);
}

export function getAvailableRooms({ checkInDate, checkOutDate, roomType, excludeBookingId } = {}) {
  return api.get('getAvailableRooms', { checkInDate, checkOutDate, roomType, excludeBookingId });
}

export function createBooking(booking) {
  return api.post('createBooking', booking);
}

/**
 * Also used to "complete" a pre-booking into a regular booking —
 * pass { bookingId, bookingType: 'regular', ...remaining fields }.
 * The backend generates the invoice number at that point if missing.
 */
export function updateBooking(booking) {
  return api.post('updateBooking', booking);
}

export function checkInBooking(bookingId) {
  return api.post('checkInBooking', { bookingId });
}

export function checkOutBooking({ bookingId, allowPendingPayment = false }) {
  return api.post('checkOutBooking', { bookingId, allowPendingPayment });
}

export function cancelBooking(bookingId, reason) {
  return api.post('cancelBooking', { bookingId, reason });
}

/** FIX 3: collect the remaining balance on a Checked-in booking before checkout. */
export function recordBookingPayment({ bookingId, balanceReceived, paymentType, remarks }) {
  return api.post('recordBookingPayment', { bookingId, balanceReceived, paymentType, remarks });
}
