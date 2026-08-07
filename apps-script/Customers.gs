/**
 * Customers.gs — Customer Management backend (read-only).
 *
 * Customer RECORDS are already created/updated automatically by
 * upsertCustomer_() in Bookings.gs on every createBooking/updateBooking
 * call (keyed by phone number, deduped) — that part needed no changes.
 *
 * This file only adds the two read endpoints the Customer Management UI
 * needs: a searchable list with booking-derived summary fields, and a
 * single customer's full profile + booking history.
 */

function buildBookingsByCustomer_() {
  var bookings = readAllRows_(SHEET_NAMES.BOOKINGS);
  var byCustomer = {};
  bookings.forEach(function (b) {
    if (!b.customerId) return;
    if (!byCustomer[b.customerId]) byCustomer[b.customerId] = [];
    byCustomer[b.customerId].push(b);
  });
  // Most recent first, by creation time.
  Object.keys(byCustomer).forEach(function (id) {
    byCustomer[id].sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
  });
  return byCustomer;
}

/** Groups all bookings that used someone's referral code, by that referrer's customerId. */
function buildBookingsByReferrer_() {
  var bookings = readAllRows_(SHEET_NAMES.BOOKINGS);
  var byReferrer = {};
  bookings.forEach(function (b) {
    if (!b.referrerCustomerId) return;
    if (!byReferrer[b.referrerCustomerId]) byReferrer[b.referrerCustomerId] = [];
    byReferrer[b.referrerCustomerId].push(b);
  });
  Object.keys(byReferrer).forEach(function (id) {
    byReferrer[id].sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
  });
  return byReferrer;
}

function decorateCustomer_(customer, customerBookings) {
  customer.totalVisits = Number(customer.totalVisits) || 0;
  customer.lifetimeRevenue = Number(customer.lifetimeRevenue) || 0;
  customer.offerEligible = customer.offerEligible === true || customer.offerEligible === 'true';
  customer.offerGiven = customer.offerGiven === true || customer.offerGiven === 'true';

  var latest = (customerBookings && customerBookings.length > 0) ? customerBookings[0] : null;
  customer.latestBookingId = latest ? latest.bookingId : '';
  customer.latestVisitDate = latest ? latest.checkInDate : '';
  customer.currentBookingStatus = latest ? latest.status : '';

  return customer;
}

/**
 * Adds referralCount, referralRevenue, referredCustomers, lastReferralDate
 * to a customer, computed live from bookings that used their code —
 * same "derive from source" pattern as Partner commission.
 */
function decorateCustomerReferrals_(customer, referredBookings) {
  referredBookings = referredBookings || [];
  customer.referralCount = referredBookings.length;
  customer.referralRevenue = referredBookings
    .filter(function (b) { return b.status === 'Completed'; })
    .reduce(function (sum, b) { return sum + (Number(b.total) || 0); }, 0);

  var seen = {};
  customer.referredCustomers = [];
  referredBookings.forEach(function (b) {
    if (!b.customerId || seen[b.customerId]) return;
    seen[b.customerId] = true;
    customer.referredCustomers.push({ customerId: b.customerId, name: b.customerName });
  });

  customer.lastReferralDate = referredBookings.length > 0
    ? (referredBookings[0].checkInDate || referredBookings[0].createdAt || '')
    : '';

  return customer;
}

function handleGetCustomers(params) {
  var bookingsByCustomer = buildBookingsByCustomer_();
  var bookingsByReferrer = buildBookingsByReferrer_();
  var customers = readAllRows_(SHEET_NAMES.CUSTOMERS).map(function (c) {
    decorateCustomer_(c, bookingsByCustomer[c.customerId] || []);
    decorateCustomerReferrals_(c, bookingsByReferrer[c.customerId] || []);
    return c;
  });

  if (params.search) {
    var q = params.search.toLowerCase();
    customers = customers.filter(function (c) {
      var ownBookingIds = (bookingsByCustomer[c.customerId] || []).map(function (b) { return b.bookingId; }).join(' ');
      var haystack = [c.customerId, c.name, c.phone, ownBookingIds].join(' ').toLowerCase();
      return haystack.indexOf(q) !== -1;
    });
  }

  // Most recently active customers first.
  customers.sort(function (a, b) { return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')); });

  return successResponse_(customers);
}

function handleGetCustomerDetail(params) {
  if (!params.customerId) return errorResponse_('customerId is required.', 'BAD_REQUEST');

  var customer = findRowByKey_(SHEET_NAMES.CUSTOMERS, 'customerId', params.customerId);
  if (!customer) return errorResponse_('Customer not found.', 'NOT_FOUND');

  var roomsMap = buildRoomsMap_();
  var allBookings = readAllRows_(SHEET_NAMES.BOOKINGS).map(function (b) { return decorateBooking_(b, roomsMap); });

  var bookings = allBookings
    .filter(function (b) { return b.customerId === params.customerId; })
    .sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });

  var referredBookings = allBookings
    .filter(function (b) { return b.referrerCustomerId === params.customerId; })
    .sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });

  decorateCustomer_(customer, bookings);
  decorateCustomerReferrals_(customer, referredBookings);

  // Per spec: Booking ID, Booking Date, Revenue, Referred Customer.
  var referralHistory = referredBookings.map(function (b) {
    return {
      bookingId: b.bookingId,
      bookingDate: b.checkInDate,
      revenue: b.status === 'Completed' ? (Number(b.total) || 0) : 0,
      referredCustomer: b.customerName
    };
  });

  return successResponse_({ customer: customer, bookings: bookings, referralHistory: referralHistory });
}

/** Patches only the manually-set referral fields (offer eligibility/given/remarks). */
function handleUpdateCustomerReferral(payload) {
  if (!payload.customerId) return errorResponse_('customerId is required.', 'BAD_REQUEST');

  var existing = findRowByKey_(SHEET_NAMES.CUSTOMERS, 'customerId', payload.customerId);
  if (!existing) return errorResponse_('Customer not found.', 'NOT_FOUND');

  var patch = { updatedAt: nowIso_() };
  if (payload.offerEligible !== undefined) patch.offerEligible = payload.offerEligible === true || payload.offerEligible === 'true';
  if (payload.offerGiven !== undefined) patch.offerGiven = payload.offerGiven === true || payload.offerGiven === 'true';
  if (payload.remarks !== undefined) patch.referralRemarks = payload.remarks;

  var updated = updateRowByKey_(SHEET_NAMES.CUSTOMERS, 'customerId', payload.customerId, patch);
  logAudit_('reception', 'UPDATE', 'CustomerReferral', payload.customerId, patch);

  return successResponse_(decorateCustomer_(updated, []), 'Referral info updated.');
}
