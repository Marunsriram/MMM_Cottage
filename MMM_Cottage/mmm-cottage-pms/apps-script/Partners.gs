/**
 * Partners.gs — Partner Management backend.
 *
 * Design note on "automatically update partner statistics": rather than
 * storing/incrementing totalBookings and totalCommission as mutable
 * counters on the Partners sheet (which could drift if a booking is
 * later edited, its partner changed, or its total changed), both are
 * computed LIVE from the Bookings sheet every time a partner is read —
 * the same "derive from source, don't duplicate the calculation"
 * pattern already used for Room status, Customer visit stats display,
 * and Report totals. This makes the numbers always correct by
 * construction, with no stored state that can go stale.
 *
 * Commission is likewise never stored on the booking or partner row —
 * it's computed on the fly from (booking.total, partner.commissionType,
 * partner.commissionValue) whenever needed.
 */

var PARTNER_TYPES = ['Auto Driver', 'Travel Agent', 'Tourist Guide', 'Friend / Referral', 'Other'];
var COMMISSION_TYPES = ['Fixed Amount', 'Percentage'];
var PARTNER_STATUSES = ['Active', 'Inactive'];

function validatePartnerPayload_(p) {
  if (!p.name || String(p.name).trim() === '') return 'Partner name is required.';
  if (!p.phone || String(p.phone).replace(/\D/g, '').length !== 10) return 'A valid 10-digit mobile number is required.';
  if (p.commissionType && COMMISSION_TYPES.indexOf(p.commissionType) === -1) {
    return 'Commission type must be Fixed Amount or Percentage.';
  }
  if (p.commissionValue !== undefined && p.commissionValue !== '' && Number(p.commissionValue) < 0) {
    return 'Commission value cannot be negative.';
  }
  if (p.status && PARTNER_STATUSES.indexOf(p.status) === -1) return 'Status must be Active or Inactive.';
  return null;
}

/** Commission for one booking, given the partner who referred it. Regular bookings with a finalized total only — pre-bookings have no total yet. */
function computeCommissionForBooking_(partner, booking) {
  if (booking.bookingType !== 'regular') return 0;
  var total = Number(booking.total) || 0;
  if (!total) return 0;

  if (partner.commissionType === 'Percentage') {
    return total * ((Number(partner.commissionValue) || 0) / 100);
  }
  if (partner.commissionType === 'Fixed Amount') {
    return Number(partner.commissionValue) || 0;
  }
  return 0;
}

function buildBookingsByPartner_() {
  var bookings = readAllRows_(SHEET_NAMES.BOOKINGS);
  var byPartner = {};
  bookings.forEach(function (b) {
    if (!b.partnerId) return;
    if (!byPartner[b.partnerId]) byPartner[b.partnerId] = [];
    byPartner[b.partnerId].push(b);
  });
  Object.keys(byPartner).forEach(function (id) {
    byPartner[id].sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
  });
  return byPartner;
}

function decoratePartner_(partner, partnerBookings) {
  partnerBookings = partnerBookings || [];
  partner.commissionValue = partner.commissionValue === '' ? '' : Number(partner.commissionValue) || 0;
  partner.status = partner.status || 'Active';

  partner.totalBookings = partnerBookings.length;

  // Cancelled bookings never earned real revenue, so they don't count
  // toward commission owed (but they DO still count in totalBookings above).
  partner.totalCommission = partnerBookings
    .filter(function (b) { return b.status !== 'Cancelled'; })
    .reduce(function (sum, b) { return sum + computeCommissionForBooking_(partner, b); }, 0);

  var latest = partnerBookings.length > 0 ? partnerBookings[0] : null;
  partner.latestBookingId = latest ? latest.bookingId : '';
  partner.latestBookingDate = latest ? (latest.checkInDate || '') : '';

  return partner;
}

function handleGetPartners(params) {
  var bookingsByPartner = buildBookingsByPartner_();
  var partners = readAllRows_(SHEET_NAMES.PARTNERS).map(function (p) {
    return decoratePartner_(p, bookingsByPartner[p.partnerId] || []);
  });

  if (params.status) {
    partners = partners.filter(function (p) { return p.status === params.status; });
  }
  if (params.search) {
    var q = params.search.toLowerCase();
    partners = partners.filter(function (p) {
      return [p.partnerId, p.name, p.phone, p.type].join(' ').toLowerCase().indexOf(q) !== -1;
    });
  }

  partners.sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });

  return successResponse_(partners);
}

function handleGetPartnerDetail(params) {
  if (!params.partnerId) return errorResponse_('partnerId is required.', 'BAD_REQUEST');

  var partner = findRowByKey_(SHEET_NAMES.PARTNERS, 'partnerId', params.partnerId);
  if (!partner) return errorResponse_('Partner not found.', 'NOT_FOUND');

  var roomsMap = buildRoomsMap_();
  var bookings = readAllRows_(SHEET_NAMES.BOOKINGS)
    .filter(function (b) { return b.partnerId === params.partnerId; })
    .map(function (b) { return decorateBooking_(b, roomsMap); })
    .sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });

  decoratePartner_(partner, bookings);

  // Attach each booking's own computed commission for display in the history table.
  var bookingsWithCommission = bookings.map(function (b) {
    return Object.assign({}, b, { commissionAmount: b.status === 'Cancelled' ? 0 : computeCommissionForBooking_(partner, b) });
  });

  return successResponse_({ partner: partner, bookings: bookingsWithCommission });
}

function handleCreatePartner(payload) {
  var validationError = validatePartnerPayload_(payload);
  if (validationError) return errorResponse_(validationError, 'VALIDATION_ERROR');

  var partnerId = nextId_('PTR', SHEET_NAMES.PARTNERS, 'partnerId');
  var now = nowIso_();

  var partner = {
    partnerId: partnerId,
    name: payload.name,
    type: payload.type || 'Other',
    phone: String(payload.phone).replace(/\D/g, ''),
    address: '',
    commissionPercent: '',
    totalBookings: 0,
    commissionEarned: 0,
    commissionPaid: 0,
    commissionPending: 0,
    commissionType: payload.commissionType || '',
    commissionValue: payload.commissionValue || 0,
    status: payload.status || 'Active',
    remarks: payload.remarks || '',
    createdAt: now,
    updatedAt: now
  };

  appendRow_(SHEET_NAMES.PARTNERS, partner);
  logAudit_('reception', 'CREATE', 'Partner', partnerId, { name: partner.name });

  return successResponse_(decoratePartner_(partner, []), 'Partner added.');
}

function handleUpdatePartner(payload) {
  if (!payload.partnerId) return errorResponse_('partnerId is required.', 'BAD_REQUEST');

  var existing = findRowByKey_(SHEET_NAMES.PARTNERS, 'partnerId', payload.partnerId);
  if (!existing) return errorResponse_('Partner not found.', 'NOT_FOUND');

  var merged = Object.assign({}, existing, payload);
  var validationError = validatePartnerPayload_(merged);
  if (validationError) return errorResponse_(validationError, 'VALIDATION_ERROR');

  var patch = {
    name: payload.name,
    type: payload.type,
    phone: payload.phone ? String(payload.phone).replace(/\D/g, '') : existing.phone,
    commissionType: payload.commissionType,
    commissionValue: payload.commissionValue,
    status: payload.status,
    remarks: payload.remarks,
    updatedAt: nowIso_()
  };
  Object.keys(patch).forEach(function (k) { if (patch[k] === undefined) delete patch[k]; });

  var updated = updateRowByKey_(SHEET_NAMES.PARTNERS, 'partnerId', payload.partnerId, patch);
  logAudit_('reception', 'UPDATE', 'Partner', payload.partnerId, patch);

  var bookingsByPartner = buildBookingsByPartner_();
  return successResponse_(decoratePartner_(updated, bookingsByPartner[payload.partnerId] || []), 'Partner updated.');
}
