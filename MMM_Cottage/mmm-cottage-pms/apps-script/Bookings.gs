/**
 * Bookings.gs — Booking Management backend (Module 3).
 *
 * Owns the Reserved -> CheckedIn -> Completed / Cancelled state machine,
 * room double-booking prevention, customer upsert-on-booking, and the
 * booking-aware portion of room status (consumed by Rooms.gs).
 *
 * IMPORTANT: This file must be deployed in the SAME Apps Script project
 * as Rooms.gs / Utils.gs / Code.js — computeRoomOverallStatus_() in
 * Rooms.gs calls computeRoomBookingStatus_() defined here.
 */

var BOOKING_SOURCES = ['Walk-in', 'Phone', 'OTA', 'Partner Referral', 'Other'];
var PAYMENT_METHODS = ['Cash', 'UPI', 'Bank Transfer', 'Mixed'];
var ID_TYPES = ['Aadhar', 'Passport', 'Driving License', 'Voter ID', 'Other'];

/* ============================================================
   ID / CODE GENERATORS
   ============================================================ */

function nextBookingId_() {
  var todayStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Etc/UTC', 'yyyyMMdd');
  var bookings = readAllRows_(SHEET_NAMES.BOOKINGS);
  var countToday = bookings.filter(function (b) {
    return String(b.bookingId || '').indexOf('BK-' + todayStr) === 0;
  }).length;
  var seq = String(countToday + 1);
  while (seq.length < 4) seq = '0' + seq;
  return 'BK-' + todayStr + '-' + seq;
}

function nextInvoiceNumber_() {
  return nextId_('INV', SHEET_NAMES.BOOKINGS, 'invoiceNumber', 4);
}

function computeReferralCode_(mobile) {
  var digits = String(mobile || '').replace(/\D/g, '');
  var last4 = digits.slice(-4);
  while (last4.length < 4) last4 = '0' + last4;
  return 'MMM' + last4;
}

/**
 * Resolves an entered referral code to the referring customer's ID.
 * Returns '' if the code is blank, doesn't match any customer, or
 * would be a self-referral (a customer using their own code).
 */
function resolveReferrer_(referralCodeUsed, thisBookingsCustomerId) {
  if (!referralCodeUsed) return '';
  var code = String(referralCodeUsed).trim().toUpperCase();
  var match = readAllRows_(SHEET_NAMES.CUSTOMERS).filter(function (c) {
    return String(c.referralCode || '').toUpperCase() === code;
  })[0];
  if (!match) return '';
  if (match.customerId === thisBookingsCustomerId) return ''; // no self-referral credit
  return match.customerId;
}

/* ============================================================
   CUSTOMER UPSERT (keeps Customers sheet in sync automatically)
   ============================================================ */

function upsertCustomer_(data) {
  var phoneDigits = String(data.mobile || '').replace(/\D/g, '');
  var customers = readAllRows_(SHEET_NAMES.CUSTOMERS);
  var existing = customers.filter(function (c) {
    return String(c.phone || '').replace(/\D/g, '') === phoneDigits;
  })[0];

  var now = nowIso_();

  if (existing) {
    var patch = { updatedAt: now };
    if (data.customerName) patch.name = data.customerName;
    if (data.address) patch.address = data.address;
    if (data.city) patch.city = data.city;
    if (data.state) patch.state = data.state;
    if (data.pincode) patch.pincode = data.pincode;
    if (data.altMobile) patch.altPhone = data.altMobile;
    var updated = updateRowByKey_(SHEET_NAMES.CUSTOMERS, 'customerId', existing.customerId, patch);
    return updated.customerId;
  }

  var customerId = nextId_('CUST', SHEET_NAMES.CUSTOMERS, 'customerId');
  appendRow_(SHEET_NAMES.CUSTOMERS, {
    customerId: customerId,
    name: data.customerName || '',
    phone: phoneDigits,
    altPhone: data.altMobile || '',
    address: data.address || '',
    city: data.city || '',
    state: data.state || '',
    pincode: data.pincode || '',
    referralCode: computeReferralCode_(phoneDigits),
    totalVisits: 0,
    lifetimeRevenue: 0,
    favouriteRoomId: '',
    remarks: '',
    createdAt: now,
    updatedAt: now
  });
  return customerId;
}

/* ============================================================
   AVAILABILITY (prevents double booking)
   ============================================================ */

function isRoomAvailableForDates_(roomId, checkInDate, checkOutDate, excludeBookingId) {
  if (!roomId || !checkInDate || !checkOutDate) return false;
  var newIn = new Date(checkInDate);
  var newOut = new Date(checkOutDate);

  var conflicts = readAllRows_(SHEET_NAMES.BOOKINGS).filter(function (b) {
    if (b.roomId !== roomId) return false;
    if (excludeBookingId && b.bookingId === excludeBookingId) return false;
    if (b.status !== 'Reserved' && b.status !== 'CheckedIn') return false;
    if (!b.checkInDate || !b.checkOutDate) return false;
    var exIn = new Date(b.checkInDate);
    var exOut = new Date(b.checkOutDate);
    // Standard hotel overlap rule: a checkout on day X and a new check-in
    // on day X do NOT conflict (same-day turnover is allowed).
    return newIn < exOut && newOut > exIn;
  });

  return conflicts.length === 0;
}

function handleGetAvailableRooms(params) {
  if (!params.checkInDate || !params.checkOutDate) {
    return errorResponse_('checkInDate and checkOutDate are required.', 'BAD_REQUEST');
  }

  var rooms = readAllRows_(SHEET_NAMES.ROOMS).filter(function (r) {
    var active = r.isActive !== false && r.isActive !== 'false';
    var notUnderMaintenance = r.maintenanceStatus !== 'Under Maintenance';
    return active && notUnderMaintenance;
  });

  if (params.roomType) {
    rooms = rooms.filter(function (r) { return r.roomType === params.roomType; });
  }

  var available = rooms.filter(function (r) {
    return isRoomAvailableForDates_(r.roomId, params.checkInDate, params.checkOutDate, params.excludeBookingId || null);
  });

  return successResponse_(available.map(decorateRoom_));
}

/**
 * Consumed by Rooms.gs's computeRoomOverallStatus_() so the Rooms grid
 * reflects real bookings for today's date without Rooms.gs needing to
 * know anything about booking internals.
 */
/**
 * A room is "Reserved"/"Occupied" as soon as ANY of its bookings has that
 * status — not gated to bookings covering today's date. This matches the
 * explicit workflow: Available -> Booking Created -> Reserved -> Check In
 * -> Occupied -> Check Out -> Available again, with no date-window
 * exception. (Earlier this was date-gated so a future-dated reservation
 * wouldn't visually block today's status; that nuance was removed here
 * per explicit instruction — actual double-booking prevention is
 * unaffected, since isRoomAvailableForDates_ still does real date-range
 * overlap checking independently of this display status.)
 */
function computeLiveRoomStatus_(roomId) {
  var bookings = readAllRows_(SHEET_NAMES.BOOKINGS).filter(function (b) {
    return b.roomId === roomId && (b.status === 'CheckedIn' || b.status === 'Reserved');
  });

  if (bookings.some(function (b) { return b.status === 'CheckedIn'; })) return 'Occupied';
  if (bookings.some(function (b) { return b.status === 'Reserved'; })) return 'Reserved';

  return null; // no active booking for this room — Rooms.gs falls back to cleaning/available
}

/* ============================================================
   VALIDATION
   ============================================================ */

function validatePreBookingPayload_(p) {
  if (!p.customerName || String(p.customerName).trim() === '') return 'Customer name is required.';
  if (!p.mobile || String(p.mobile).replace(/\D/g, '').length !== 10) return 'A valid 10-digit mobile number is required.';
  if (!p.checkInDate) return 'Expected check-in date is required.';
  if (!p.checkOutDate) return 'Expected check-out date is required.';
  if (new Date(p.checkOutDate) <= new Date(p.checkInDate)) return 'Check-out date must be after check-in date.';
  if (!p.preferredRoomType) return 'Preferred room type is required.';
  return null;
}

function validateRegularBookingPayload_(p) {
  if (!p.customerName || String(p.customerName).trim() === '') return 'Customer name is required.';
  if (!p.mobile || String(p.mobile).replace(/\D/g, '').length !== 10) return 'A valid 10-digit mobile number is required.';
  if (!p.checkInDate) return 'Check-in date is required.';
  if (!p.checkOutDate) return 'Check-out date is required.';
  if (new Date(p.checkOutDate) <= new Date(p.checkInDate)) return 'Check-out date must be after check-in date.';
  if (!p.roomId) return 'A room must be selected.';
  if (!p.roomType) return 'Room type is required.';
  if (p.adults === undefined || p.adults === '' || Number(p.adults) < 1) return 'At least 1 adult is required.';
  if (p.pricePerNight === undefined || p.pricePerNight === '' || Number(p.pricePerNight) < 0) return 'Price per night is required.';
  if (!p.paymentMethod) return 'Payment method is required.';
  if (!p.bookingSource) return 'Booking source is required.';
  return null;
}

/* ============================================================
   CALCULATIONS
   ============================================================ */

function computeNights_(checkInDate, checkOutDate) {
  var msPerDay = 24 * 60 * 60 * 1000;
  var nights = Math.round((new Date(checkOutDate) - new Date(checkInDate)) / msPerDay);
  return nights > 0 ? nights : 1;
}

function computeBookingTotals_(p) {
  var nights = computeNights_(p.checkInDate, p.checkOutDate);
  var roomCharge = nights * (Number(p.pricePerNight) || 0);
  var extras = (Number(p.extraCharges) || 0) + (Number(p.laundryCharges) || 0)
    + (Number(p.foodCharges) || 0) + (Number(p.otherCharges) || 0);
  var discount = Number(p.discount) || 0;
  var total = Math.max(0, roomCharge + extras - discount);
  var advance = Number(p.advance) || 0;
  var balance = total - advance;
  return { nights: nights, roomCharge: roomCharge, total: total, balance: balance };
}

/* ============================================================
   READ / DECORATE
   ============================================================ */

function buildRoomsMap_() {
  var rooms = readAllRows_(SHEET_NAMES.ROOMS);
  var map = {};
  rooms.forEach(function (r) { map[r.roomId] = r; });
  return map;
}

function decorateBooking_(booking, roomsMap) {
  booking.adults = booking.adults === '' ? '' : Number(booking.adults) || 0;
  booking.children = booking.children === '' ? '' : Number(booking.children) || 0;
  booking.pricePerNight = booking.pricePerNight === '' ? '' : Number(booking.pricePerNight) || 0;
  booking.discount = booking.discount === '' ? '' : Number(booking.discount) || 0;
  booking.extraCharges = booking.extraCharges === '' ? '' : Number(booking.extraCharges) || 0;
  booking.laundryCharges = booking.laundryCharges === '' ? '' : Number(booking.laundryCharges) || 0;
  booking.foodCharges = booking.foodCharges === '' ? '' : Number(booking.foodCharges) || 0;
  booking.otherCharges = booking.otherCharges === '' ? '' : Number(booking.otherCharges) || 0;
  booking.advance = Number(booking.advance) || 0;
  booking.balance = booking.balance === '' ? '' : Number(booking.balance) || 0;
  booking.total = booking.total === '' ? '' : Number(booking.total) || 0;
  booking.finalBalancePaid = Number(booking.finalBalancePaid) || 0;

  var room = roomsMap && roomsMap[booking.roomId];
  booking.roomNumber = room ? room.roomNumber : '';
  booking.roomName = room ? room.roomName : '';
  return booking;
}

function handleGetBookings(params) {
  var roomsMap = buildRoomsMap_();
  var bookings = readAllRows_(SHEET_NAMES.BOOKINGS).map(function (b) { return decorateBooking_(b, roomsMap); });

  if (params.status) {
    bookings = bookings.filter(function (b) { return b.status === params.status; });
  }
  if (params.bookingType) {
    bookings = bookings.filter(function (b) { return b.bookingType === params.bookingType; });
  }
  if (params.roomId) {
    bookings = bookings.filter(function (b) { return b.roomId === params.roomId; });
  }
  if (params.bookingSource) {
    bookings = bookings.filter(function (b) { return b.bookingSource === params.bookingSource; });
  }
  if (params.partner) {
    var p = params.partner.toLowerCase();
    bookings = bookings.filter(function (b) { return String(b.partnerId || '').toLowerCase().indexOf(p) !== -1; });
  }
  if (params.dateFrom) {
    bookings = bookings.filter(function (b) { return b.checkInDate && b.checkInDate >= params.dateFrom; });
  }
  if (params.dateTo) {
    bookings = bookings.filter(function (b) { return b.checkInDate && b.checkInDate <= params.dateTo; });
  }
  if (params.search) {
    var q = params.search.toLowerCase();
    bookings = bookings.filter(function (b) {
      var haystack = [b.bookingId, b.customerName, b.mobile, b.roomNumber, b.invoiceNumber].join(' ').toLowerCase();
      return haystack.indexOf(q) !== -1;
    });
  }

  bookings.sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });

  return successResponse_(bookings);
}

/* ============================================================
   CREATE
   ============================================================ */

function handleCreateBooking(payload) {
  var bookingType = payload.bookingType === 'regular' ? 'regular' : 'pre';

  if (bookingType === 'pre') {
    var preErr = validatePreBookingPayload_(payload);
    if (preErr) return errorResponse_(preErr, 'VALIDATION_ERROR');

    if (payload.preferredRoom) {
      var freeForPre = isRoomAvailableForDates_(payload.preferredRoom, payload.checkInDate, payload.checkOutDate, null);
      if (!freeForPre) {
        return errorResponse_(
          'The preferred room is already booked for those dates. Choose another room or leave it unassigned for now.',
          'ROOM_UNAVAILABLE'
        );
      }
    }

    var customerIdPre = upsertCustomer_(payload);
    var bookingIdPre = nextBookingId_();
    var nowPre = nowIso_();
    var referrerIdPre = resolveReferrer_(payload.referralCodeUsed, customerIdPre);

    var preBooking = {
      bookingId: bookingIdPre,
      bookingType: 'pre',
      customerId: customerIdPre,
      invoiceNumber: '',
      referralCode: computeReferralCode_(payload.mobile),
      customerName: payload.customerName,
      mobile: String(payload.mobile).replace(/\D/g, ''),
      altMobile: '', address: '', city: '', state: '', pincode: '',
      adults: '', children: '', vehicleNumber: '', idType: '', idNumber: '',
      checkInDate: payload.checkInDate, checkInTime: '',
      checkOutDate: payload.checkOutDate, checkOutTime: '',
      roomId: payload.preferredRoom || '',
      roomType: payload.preferredRoomType,
      pricePerNight: '', discount: '', extraCharges: '', laundryCharges: '', foodCharges: '', otherCharges: '',
      advance: Number(payload.advance) || 0,
      balance: '', total: '',
      paymentMethod: '',
      bookingSource: payload.bookingSource || '',
      partnerId: payload.partnerId || '',
      status: 'Reserved',
      remarks: payload.remarks || '',
      referralCodeUsed: payload.referralCodeUsed || '',
      referrerCustomerId: referrerIdPre,
      createdAt: nowPre, updatedAt: nowPre
    };

    appendRow_(SHEET_NAMES.BOOKINGS, preBooking);
    logAudit_('reception', 'CREATE', 'Booking', bookingIdPre, { bookingType: 'pre' });

    return successResponse_(decorateBooking_(preBooking, buildRoomsMap_()), 'Pre-booking created.');
  }

  // ---- Regular booking ----
  var regErr = validateRegularBookingPayload_(payload);
  if (regErr) return errorResponse_(regErr, 'VALIDATION_ERROR');

  if (!isRoomAvailableForDates_(payload.roomId, payload.checkInDate, payload.checkOutDate, null)) {
    return errorResponse_('This room is already booked for the selected dates.', 'ROOM_UNAVAILABLE');
  }

  var totals = computeBookingTotals_(payload);
  var customerId = upsertCustomer_(payload);
  var bookingId = nextBookingId_();
  var invoiceNumber = nextInvoiceNumber_();
  var now = nowIso_();
  var referrerId = resolveReferrer_(payload.referralCodeUsed, customerId);

  var booking = {
    bookingId: bookingId,
    bookingType: 'regular',
    customerId: customerId,
    invoiceNumber: invoiceNumber,
    referralCode: computeReferralCode_(payload.mobile),
    customerName: payload.customerName,
    mobile: String(payload.mobile).replace(/\D/g, ''),
    altMobile: payload.altMobile || '',
    address: payload.address || '', city: payload.city || '', state: payload.state || '', pincode: payload.pincode || '',
    adults: Number(payload.adults) || 1,
    children: Number(payload.children) || 0,
    vehicleNumber: payload.vehicleNumber || '',
    idType: payload.idType || '', idNumber: payload.idNumber || '',
    checkInDate: payload.checkInDate, checkInTime: payload.checkInTime || '',
    checkOutDate: payload.checkOutDate, checkOutTime: payload.checkOutTime || '',
    roomId: payload.roomId, roomType: payload.roomType,
    pricePerNight: Number(payload.pricePerNight) || 0,
    discount: Number(payload.discount) || 0,
    extraCharges: Number(payload.extraCharges) || 0,
    laundryCharges: Number(payload.laundryCharges) || 0,
    foodCharges: Number(payload.foodCharges) || 0,
    otherCharges: Number(payload.otherCharges) || 0,
    advance: Number(payload.advance) || 0,
    balance: totals.balance,
    total: totals.total,
    paymentMethod: payload.paymentMethod,
    bookingSource: payload.bookingSource,
    partnerId: payload.partnerId || '',
    status: 'Reserved',
    remarks: payload.remarks || '',
    referralCodeUsed: payload.referralCodeUsed || '',
    referrerCustomerId: referrerId,
    createdAt: now, updatedAt: now
  };

  appendRow_(SHEET_NAMES.BOOKINGS, booking);
  logAudit_('reception', 'CREATE', 'Booking', bookingId, { bookingType: 'regular', total: totals.total });

  return successResponse_(decorateBooking_(booking, buildRoomsMap_()), 'Booking created.');
}

/* ============================================================
   UPDATE (edit details, or "complete" a pre-booking into regular)
   ============================================================ */

function handleUpdateBooking(payload) {
  if (!payload.bookingId) return errorResponse_('bookingId is required.', 'BAD_REQUEST');

  var existing = findRowByKey_(SHEET_NAMES.BOOKINGS, 'bookingId', payload.bookingId);
  if (!existing) return errorResponse_('Booking not found.', 'NOT_FOUND');

  // Editing (including converting a pre-booking) is only allowed while
  // Reserved — CheckedIn is now explicitly blocked too, per the Booking
  // Management validation rules ("Cannot edit Checked In bookings").
  if (existing.status !== 'Reserved') {
    return errorResponse_('Only a Reserved booking can be edited (this one is ' + existing.status + ').', 'BOOKING_NOT_EDITABLE');
  }

  var merged = Object.assign({}, existing, payload);
  var upgradingToRegular = existing.bookingType === 'pre' && payload.bookingType === 'regular';

  var validationError = (merged.bookingType === 'regular')
    ? validateRegularBookingPayload_(merged)
    : validatePreBookingPayload_(merged);
  if (validationError) return errorResponse_(validationError, 'VALIDATION_ERROR');

  if (merged.roomId && (payload.roomId || payload.checkInDate || payload.checkOutDate)) {
    if (!isRoomAvailableForDates_(merged.roomId, merged.checkInDate, merged.checkOutDate, payload.bookingId)) {
      return errorResponse_('This room is already booked for the selected dates.', 'ROOM_UNAVAILABLE');
    }
  }

  var editableFields = ['customerName', 'mobile', 'altMobile', 'address', 'city', 'state', 'pincode',
    'adults', 'children', 'vehicleNumber', 'idType', 'idNumber', 'checkInDate', 'checkInTime',
    'checkOutDate', 'checkOutTime', 'roomId', 'roomType', 'pricePerNight', 'discount', 'extraCharges',
    'laundryCharges', 'foodCharges', 'otherCharges', 'advance', 'paymentMethod', 'bookingSource',
    'partnerId', 'remarks', 'referralCodeUsed'];

  var patch = {};
  editableFields.forEach(function (k) {
    if (payload[k] !== undefined) patch[k] = payload[k];
  });

  if (payload.referralCodeUsed !== undefined) {
    patch.referrerCustomerId = resolveReferrer_(payload.referralCodeUsed, existing.customerId);
  }

  if (merged.bookingType === 'regular') {
    var totals = computeBookingTotals_(Object.assign({}, merged, patch));
    patch.total = totals.total;
    patch.balance = totals.balance;
  }

  if (upgradingToRegular) {
    patch.bookingType = 'regular';
    if (!existing.invoiceNumber) patch.invoiceNumber = nextInvoiceNumber_();
  }

  // Keep the Customers sheet in sync with any edited contact/address info.
  upsertCustomer_(Object.assign({}, merged, patch));

  patch.updatedAt = nowIso_();
  var updated = updateRowByKey_(SHEET_NAMES.BOOKINGS, 'bookingId', payload.bookingId, patch);
  logAudit_('reception', 'UPDATE', 'Booking', payload.bookingId, patch);

  return successResponse_(decorateBooking_(updated, buildRoomsMap_()), 'Booking updated.');
}

/* ============================================================
   STATUS WORKFLOW: Check-in / Check-out / Cancel
   ============================================================ */

function handleCheckInBooking(payload) {
  if (!payload.bookingId) return errorResponse_('bookingId is required.', 'BAD_REQUEST');

  var existing = findRowByKey_(SHEET_NAMES.BOOKINGS, 'bookingId', payload.bookingId);
  if (!existing) return errorResponse_('Booking not found.', 'NOT_FOUND');
  // This status guard is also what prevents checking in twice: once status
  // moves to CheckedIn, a repeat call fails here with INVALID_STATUS.
  if (existing.status !== 'Reserved') return errorResponse_('Only a Reserved booking can be checked in.', 'INVALID_STATUS');
  if (!existing.roomId) return errorResponse_('Assign a room to this booking before checking in.', 'ROOM_REQUIRED');

  var now = nowIso_();
  var updated = updateRowByKey_(SHEET_NAMES.BOOKINGS, 'bookingId', payload.bookingId, {
    status: 'CheckedIn',
    actualCheckInAt: now,
    updatedAt: now
  });

  logAudit_('reception', 'CHECK_IN', 'Booking', payload.bookingId, {});
  return successResponse_(decorateBooking_(updated, buildRoomsMap_()), 'Guest checked in.');
}

/**
 * Checkout collapses "Checked Out" and "Completed" into one transition
 * (status becomes Completed directly), matching the Module 1 architecture
 * decision that a checked-out stay is immediately financially closed.
 * If there's a pending balance, this requires explicit confirmation via
 * allowPendingPayment — the frontend re-sends the same request with that
 * flag set after reception staff confirms.
 */
/**
 * Records the remaining balance payment for a Checked-in booking
 * (reception opens the booking again, mid-stay, to collect the balance
 * before checkout). Only Balance Received / Payment Type / Remarks are
 * writable here — everything else about the booking is untouched.
 *
 * The original `advance` is never overwritten (so it's never lost) —
 * this payment is tracked separately in finalBalancePaid so both figures
 * remain visible afterward. Booking `total` never changes here.
 */
function handleRecordBookingPayment(payload) {
  if (!payload.bookingId) return errorResponse_('bookingId is required.', 'BAD_REQUEST');

  var existing = findRowByKey_(SHEET_NAMES.BOOKINGS, 'bookingId', payload.bookingId);
  if (!existing) return errorResponse_('Booking not found.', 'NOT_FOUND');
  if (existing.status !== 'CheckedIn') {
    return errorResponse_('Payment can only be recorded for a Checked-in booking (this one is ' + existing.status + ').', 'INVALID_STATUS');
  }

  var amountReceived = Number(payload.balanceReceived);
  var currentBalance = Number(existing.balance) || 0;
  if (!amountReceived || amountReceived <= 0) {
    return errorResponse_('Balance Received must be greater than 0.', 'VALIDATION_ERROR');
  }
  if (amountReceived > currentBalance) {
    return errorResponse_('Balance Received cannot exceed the current balance of ' + currentBalance + '.', 'VALIDATION_ERROR');
  }

  var now = nowIso_();
  var alreadyPaid = Number(existing.finalBalancePaid) || 0;
  var patch = {
    finalBalancePaid: alreadyPaid + amountReceived,
    finalPaymentDate: now,
    finalPaymentType: payload.paymentType || existing.finalPaymentType || '',
    balance: currentBalance - amountReceived, // total stays untouched — only balance moves
    remarks: payload.remarks !== undefined ? payload.remarks : existing.remarks,
    updatedAt: now
  };

  var updated = updateRowByKey_(SHEET_NAMES.BOOKINGS, 'bookingId', payload.bookingId, patch);
  logAudit_('reception', 'PAYMENT', 'Booking', payload.bookingId, { amountReceived: amountReceived });

  return successResponse_(decorateBooking_(updated, buildRoomsMap_()), 'Payment recorded.');
}

function handleCheckOutBooking(payload) {
  if (!payload.bookingId) return errorResponse_('bookingId is required.', 'BAD_REQUEST');

  var existing = findRowByKey_(SHEET_NAMES.BOOKINGS, 'bookingId', payload.bookingId);
  if (!existing) return errorResponse_('Booking not found.', 'NOT_FOUND');
  // This status guard covers two of the required validations at once:
  // "cannot check out before check in" (a Reserved booking fails here)
  // and "cannot check out twice" (a Completed booking fails here too).
  if (existing.status !== 'CheckedIn') return errorResponse_('Only a Checked-in booking can be checked out.', 'INVALID_STATUS');

  var balance = Number(existing.balance) || 0;
  if (balance > 0 && !payload.allowPendingPayment) {
    return errorResponse_(
      'There is a pending balance of ' + balance + '. Confirm to check out with pending payment, or collect payment first.',
      'BALANCE_PENDING'
    );
  }

  var now = nowIso_();
  var updated = updateRowByKey_(SHEET_NAMES.BOOKINGS, 'bookingId', payload.bookingId, {
    status: 'Completed',
    actualCheckOutAt: now,
    updatedAt: now
  });

  if (existing.roomId) {
    // Room becomes Available immediately on checkout, per this phase's
    // requirement. (Earlier behavior set cleaningStatus to "Needs Cleaning"
    // instead — deliberately changed here since this phase's spec is
    // explicit: "Room status becomes Available".)
    updateRowByKey_(SHEET_NAMES.ROOMS, 'roomId', existing.roomId, {
      cleaningStatus: 'Clean',
      updatedAt: now
    });
  }

  var customer = findRowByKey_(SHEET_NAMES.CUSTOMERS, 'customerId', existing.customerId);
  if (customer) {
    updateRowByKey_(SHEET_NAMES.CUSTOMERS, 'customerId', existing.customerId, {
      totalVisits: (Number(customer.totalVisits) || 0) + 1,
      lifetimeRevenue: (Number(customer.lifetimeRevenue) || 0) + (Number(existing.total) || 0),
      favouriteRoomId: customer.favouriteRoomId || existing.roomId,
      updatedAt: now
    });
  }

  logAudit_('reception', 'CHECK_OUT', 'Booking', payload.bookingId, { total: existing.total });
  return successResponse_(decorateBooking_(updated, buildRoomsMap_()), 'Guest checked out.');
}

function handleCancelBooking(payload) {
  if (!payload.bookingId) return errorResponse_('bookingId is required.', 'BAD_REQUEST');

  var existing = findRowByKey_(SHEET_NAMES.BOOKINGS, 'bookingId', payload.bookingId);
  if (!existing) return errorResponse_('Booking not found.', 'NOT_FOUND');
  // Cancellation is only allowed while Reserved — CheckedIn is now
  // explicitly blocked too, per "Cannot cancel Checked In bookings".
  if (existing.status !== 'Reserved') {
    return errorResponse_('Only a Reserved booking can be cancelled (this one is ' + existing.status + ').', 'BOOKING_NOT_CANCELLABLE');
  }

  var reasonNote = payload.reason ? ('Cancelled: ' + payload.reason) : 'Cancelled.';
  var updated = updateRowByKey_(SHEET_NAMES.BOOKINGS, 'bookingId', payload.bookingId, {
    status: 'Cancelled',
    remarks: (existing.remarks ? existing.remarks + ' | ' : '') + reasonNote,
    updatedAt: nowIso_()
  });

  logAudit_('reception', 'CANCEL', 'Booking', payload.bookingId, { reason: payload.reason || '' });
  return successResponse_(decorateBooking_(updated, buildRoomsMap_()), 'Booking cancelled.');
}
