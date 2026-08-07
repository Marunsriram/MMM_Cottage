/**
 * Code.js — single entry point for the Apps Script Web App.
 *
 * Deploy: Extensions > Apps Script > Deploy > New deployment > Web app.
 *   - Execute as: Me
 *   - Who has access: Anyone (auth is handled by the shared API_TOKEN below,
 *     not by Google account — reception staff don't need Google logins)
 *
 * Set API_TOKEN in Script Properties (Project Settings > Script Properties)
 * with key "API_TOKEN" — never hardcode secrets directly in source.
 *
 * Routing: every request carries an `action` string. GETs read query
 * params; POSTs send a JSON body { action, token, requestId, payload }.
 * New modules register their handlers in the GET_ACTIONS / POST_ACTIONS
 * maps below as they're built.
 */

var GET_ACTIONS = {
  getSettings: handleGetSettings,
  exportBackup: handleExportBackup,
  getRooms: handleGetRooms,
  getBookings: handleGetBookings,
  getAvailableRooms: handleGetAvailableRooms,
  getCustomers: handleGetCustomers,
  getCustomerDetail: handleGetCustomerDetail,
  getExpenses: handleGetExpenses,
  getReportSummary: handleGetReportSummary,
  getPartners: handleGetPartners,
  getPartnerDetail: handleGetPartnerDetail
  // Module 7+: getInvoice, globalSearch
};

var POST_ACTIONS = {
  updateSettings: handleUpdateSettings,
  uploadLogo: handleUploadLogo,
  uploadUpiQr: handleUploadUpiQr,
  restoreBackup: handleRestoreBackup,
  createRoom: handleCreateRoom,
  updateRoom: handleUpdateRoom,
  archiveRoom: handleArchiveRoom,
  restoreRoom: handleRestoreRoom,
  createBooking: handleCreateBooking,
  updateBooking: handleUpdateBooking,
  checkInBooking: handleCheckInBooking,
  checkOutBooking: handleCheckOutBooking,
  cancelBooking: handleCancelBooking,
  recordBookingPayment: handleRecordBookingPayment,
  createExpense: handleCreateExpense,
  updateExpense: handleUpdateExpense,
  deleteExpense: handleDeleteExpense,
  createPartner: handleCreatePartner,
  updatePartner: handleUpdatePartner,
  updateCustomerReferral: handleUpdateCustomerReferral
  // Module 7+: addPayment
};

// In-memory de-dupe for double-submits within the same execution isn't
// possible across requests (Apps Script has no shared memory between
// invocations), so we persist seen requestIds in Script Cache (6hr TTL).
function isDuplicateRequest_(requestId) {
  if (!requestId) return false;
  var cache = CacheService.getScriptCache();
  var key = 'req_' + requestId;
  if (cache.get(key)) return true;
  cache.put(key, '1', 21600); // 6 hours
  return false;
}

function checkAuth_(token) {
  var expected = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
  // If no token has been configured yet, allow through in development but
  // this MUST be set before going live with real guest/payment data.
  if (!expected) return true;
  return token === expected;
}

function doGet(e) {
  try {
    var action = e.parameter.action;
    if (!action) return errorResponse_('Missing "action" parameter.', 'MISSING_ACTION');

    if (!checkAuth_(e.parameter.token)) {
      return errorResponse_('Invalid or missing API token.', 'UNAUTHORIZED');
    }

    var handler = GET_ACTIONS[action];
    if (!handler) return errorResponse_('Unknown action: ' + action, 'UNKNOWN_ACTION');

    return handler(e.parameter);
  } catch (err) {
    return errorResponse_(err.message || 'Unexpected server error.', 'SERVER_ERROR', String(err));
  }
}

function doPost(e) {
  try {
    var body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return errorResponse_('Invalid JSON body.', 'BAD_REQUEST');
    }

    var action = body.action;
    if (!action) return errorResponse_('Missing "action" in request body.', 'MISSING_ACTION');

    if (!checkAuth_(body.token)) {
      return errorResponse_('Invalid or missing API token.', 'UNAUTHORIZED');
    }

    if (isDuplicateRequest_(body.requestId)) {
      return errorResponse_(
        'This request was already processed (duplicate submission detected).',
        'DUPLICATE_REQUEST'
      );
    }

    var handler = POST_ACTIONS[action];
    if (!handler) return errorResponse_('Unknown action: ' + action, 'UNKNOWN_ACTION');

    return handler(body.payload || {});
  } catch (err) {
    return errorResponse_(err.message || 'Unexpected server error.', 'SERVER_ERROR', String(err));
  }
}
