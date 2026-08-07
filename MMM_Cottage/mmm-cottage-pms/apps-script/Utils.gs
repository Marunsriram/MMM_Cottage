/**
 * Utils.gs — shared helpers used by every backend module.
 * Deploy this alongside Code.js and the module .gs files in the SAME
 * Apps Script project (bound to your Google Sheet, or standalone with
 * SPREADSHEET_ID set below).
 */

// If this script is bound to the Sheet (Extensions > Apps Script from
// inside the Sheet), leave this blank and getSpreadsheet() will use
// SpreadsheetApp.getActiveSpreadsheet(). If it's a standalone script,
// paste the Sheet ID here.
var SPREADSHEET_ID = '';

var SHEET_NAMES = {
  ROOMS: 'Rooms',
  BOOKINGS: 'Bookings',
  CUSTOMERS: 'Customers',
  PARTNERS: 'Partners',
  PAYMENTS: 'Payments',
  EXPENSES: 'Expenses',
  INVOICES: 'Invoices',
  SETTINGS: 'Settings',
  AUDIT_LOG: 'AuditLog'
};

// Canonical header row for every sheet. Used both to create the sheet
// on first run and to map rows <-> objects consistently everywhere.
var SHEET_SCHEMAS = {
  Rooms: ['roomId', 'roomNumber', 'roomName', 'roomType', 'floor', 'capacity',
    'defaultPrice', 'weekendPrice', 'extraPersonCharge', 'roomStatusOverride',
    'cleaningStatus', 'maintenanceStatus', 'description', 'notes', 'isActive',
    'createdAt', 'updatedAt'],
  Bookings: ['bookingId', 'bookingType', 'customerId', 'invoiceNumber', 'referralCode',
    'customerName', 'mobile', 'altMobile', 'address', 'city', 'state', 'pincode',
    'adults', 'children', 'vehicleNumber', 'idType', 'idNumber',
    'checkInDate', 'checkInTime', 'checkOutDate', 'checkOutTime',
    'roomId', 'roomType', 'pricePerNight', 'discount', 'extraCharges',
    'laundryCharges', 'foodCharges', 'otherCharges', 'advance', 'balance', 'total',
    'paymentMethod', 'bookingSource', 'partnerId', 'status', 'remarks',
    'createdAt', 'updatedAt',
    'actualCheckInAt', 'actualCheckOutAt',
    'referralCodeUsed', 'referrerCustomerId',
    'finalBalancePaid', 'finalPaymentDate', 'finalPaymentType'],
  Customers: ['customerId', 'name', 'phone', 'altPhone', 'address', 'city', 'state',
    'pincode', 'referralCode', 'totalVisits', 'lifetimeRevenue', 'favouriteRoomId',
    'remarks', 'createdAt', 'updatedAt',
    'offerEligible', 'offerGiven', 'referralRemarks'],
  Partners: ['partnerId', 'name', 'type', 'phone', 'address', 'commissionPercent',
    'totalBookings', 'commissionEarned', 'commissionPaid', 'commissionPending',
    'createdAt', 'updatedAt',
    'commissionType', 'commissionValue', 'status', 'remarks'],
  Payments: ['paymentId', 'bookingId', 'date', 'amount', 'type', 'method', 'remarks',
    'createdAt'],
  Expenses: ['expenseId', 'date', 'category', 'amount', 'paidBy', 'remarks',
    'createdAt', 'updatedAt', 'paymentType'],
  Invoices: ['invoiceNumber', 'bookingId', 'issuedDate', 'subtotal', 'discount', 'tax',
    'grandTotal', 'pdfUrl', 'createdAt'],
  Settings: ['key', 'value'],
  AuditLog: ['id', 'timestamp', 'user', 'action', 'entity', 'entityId', 'details']
};

function getSpreadsheet_() {
  return SPREADSHEET_ID
    ? SpreadsheetApp.openById(SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * The Sheet's own configured timezone (File > Settings in Google Sheets)
 * is a more reliable source of "the business's local time" than
 * Session.getScriptTimeZone(), which reflects the Apps Script project's
 * manifest setting and often doesn't match the business's actual locale
 * (e.g. defaults to a US timezone for a project created without
 * explicitly changing it). Using the wrong timezone here silently shifts
 * "today" by a day for part of the day, which breaks every date-based
 * calculation (Reports' Today/date-range figures, date normalization,
 * etc.) without throwing any visible error.
 */
function getBusinessTimeZone_() {
  try {
    var tz = getSpreadsheet_().getSpreadsheetTimeZone();
    if (tz) return tz;
  } catch (err) {
    // fall through to the script's timezone
  }
  return Session.getScriptTimeZone() || 'Etc/UTC';
}

/**
 * Returns the sheet, creating it with the correct header row if it
 * doesn't exist yet. This makes the whole app self-provisioning on
 * first deploy — no manual sheet setup required.
 */
function getSheet_(sheetName) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(sheetName);
  var headers = SHEET_SCHEMAS[sheetName];

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    if (headers) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    }
    return sheet;
  }

  // Self-migration: if SHEET_SCHEMAS has grown since this sheet was first
  // created (e.g. actualCheckInAt/actualCheckOutAt added for the
  // Check-in/Check-out workflow), append any missing header columns so an
  // already-deployed sheet doesn't need manual editing. This only works
  // correctly if new fields are always appended to the END of a schema
  // array in Utils.gs — never inserted in the middle — since appendRow_/
  // updateRowByKey_ rely on column position matching SHEET_SCHEMAS order.
  if (headers && sheet.getLastRow() >= 1) {
    var lastCol = Math.max(sheet.getLastColumn(), 1);
    var existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var missing = headers.filter(function (h) { return existingHeaders.indexOf(h) === -1; });
    if (missing.length > 0) {
      var startCol = sheet.getLastColumn() + 1;
      sheet.getRange(1, startCol, 1, missing.length).setValues([missing]);
    }
  }

  return sheet;
}

var DATE_ONLY_FIELDS_ = { checkInDate: 1, checkOutDate: 1, date: 1 };
var TIME_ONLY_FIELDS_ = { checkInTime: 1, checkOutTime: 1 };

/**
 * Google Sheets auto-converts date/time-LOOKING strings (e.g. "2026-08-15",
 * "14:30") into actual Date-typed cells when written via setValues(), so
 * getValues() can hand back native Date objects instead of the plain
 * strings the rest of the app expects — a well-known Sheets/Apps Script
 * gotcha. Left unfixed, this silently breaks every string-based date
 * comparison in the app (Reports date filters, booking date filters,
 * etc.) without throwing any visible error. This restores the original
 * string shape at the single point every sheet is read.
 */
function normalizeCellValue_(header, value) {
  if (!(value instanceof Date)) return value;
  var tz = getBusinessTimeZone_();
  if (DATE_ONLY_FIELDS_[header]) return Utilities.formatDate(value, tz, 'yyyy-MM-dd');
  if (TIME_ONLY_FIELDS_[header]) return Utilities.formatDate(value, tz, 'HH:mm');
  return value.toISOString(); // timestamp-ish fields (createdAt, actualCheckInAt, etc.)
}

/** Reads all data rows of a sheet into an array of plain objects keyed by header. */
function readAllRows_(sheetName) {
  var sheet = getSheet_(sheetName);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2) return [];

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  return values.map(function (row) {
    var obj = {};
    headers.forEach(function (header, i) {
      obj[header] = normalizeCellValue_(header, row[i]);
    });
    return obj;
  });
}

/** Appends one object as a new row, in schema column order. */
function appendRow_(sheetName, rowObject) {
  var sheet = getSheet_(sheetName);
  var headers = SHEET_SCHEMAS[sheetName];
  var row = headers.map(function (h) { return rowObject[h] !== undefined ? rowObject[h] : ''; });
  sheet.appendRow(row);
}

/**
 * Updates the first row whose `keyField` matches `keyValue` with the
 * fields present in `patch`. Returns the merged object, or null if not found.
 */
function updateRowByKey_(sheetName, keyField, keyValue, patch) {
  var sheet = getSheet_(sheetName);
  var headers = SHEET_SCHEMAS[sheetName];
  var keyCol = headers.indexOf(keyField);
  if (keyCol === -1) throw new Error('Unknown key field "' + keyField + '" for sheet ' + sheetName);

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  var range = sheet.getRange(2, 1, lastRow - 1, headers.length);
  var values = range.getValues();

  for (var i = 0; i < values.length; i++) {
    if (String(values[i][keyCol]) === String(keyValue)) {
      var merged = {};
      headers.forEach(function (h, idx) { merged[h] = values[i][idx]; });
      Object.keys(patch).forEach(function (k) {
        if (headers.indexOf(k) !== -1) merged[k] = patch[k];
      });
      var newRow = headers.map(function (h) { return merged[h] !== undefined ? merged[h] : ''; });
      sheet.getRange(i + 2, 1, 1, headers.length).setValues([newRow]);
      return merged;
    }
  }
  return null;
}

function findRowByKey_(sheetName, keyField, keyValue) {
  var rows = readAllRows_(sheetName);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][keyField]) === String(keyValue)) return rows[i];
  }
  return null;
}

/**
 * Permanently removes the first row whose `keyField` matches `keyValue`.
 * Returns true if a row was deleted, false if no match was found.
 * Unlike Rooms (soft delete via isActive) or Bookings (cancel, never
 * removed), Expenses genuinely needs hard delete per its spec.
 */
function deleteRowByKey_(sheetName, keyField, keyValue) {
  var sheet = getSheet_(sheetName);
  var headers = SHEET_SCHEMAS[sheetName];
  var keyCol = headers.indexOf(keyField);
  if (keyCol === -1) throw new Error('Unknown key field "' + keyField + '" for sheet ' + sheetName);

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;

  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][keyCol]) === String(keyValue)) {
      sheet.deleteRow(i + 2); // +2: header row + 1-index
      return true;
    }
  }
  return false;
}

function nowIso_() {
  return new Date().toISOString();
}

/** Zero-padded sequential ID generator, e.g. nextId_('RM', 'Rooms', 'roomId') -> "RM-004" */
function nextId_(prefix, sheetName, keyField, padLength) {
  padLength = padLength || 3;
  var rows = readAllRows_(sheetName);
  var maxNum = 0;
  rows.forEach(function (row) {
    var val = String(row[keyField] || '');
    var match = val.match(/(\d+)$/);
    if (match) {
      var num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  });
  var next = String(maxNum + 1);
  while (next.length < padLength) next = '0' + next;
  return prefix + '-' + next;
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function successResponse_(data, message) {
  return jsonResponse_({ success: true, data: data, message: message || '' });
}

function errorResponse_(message, errorCode, details) {
  return jsonResponse_({
    success: false,
    message: message || 'Something went wrong.',
    errorCode: errorCode || 'API_ERROR',
    error: details || null
  });
}

function logAudit_(user, action, entity, entityId, details) {
  appendRow_(SHEET_NAMES.AUDIT_LOG, {
    id: Utilities.getUuid(),
    timestamp: nowIso_(),
    user: user || 'system',
    action: action,
    entity: entity,
    entityId: entityId,
    details: typeof details === 'string' ? details : JSON.stringify(details || {})
  });
}

/* ---------------------------------------------------------------
 * Date helpers (added for Bookings module — dates are always
 * stored/compared as 'YYYY-MM-DD' strings, which sort/compare
 * correctly with plain string operators, so most of this avoids
 * timezone-sensitive Date math entirely.
 * --------------------------------------------------------------- */

function todayISO_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/** Whole nights between two 'YYYY-MM-DD' strings, minimum 1. */
function daysBetweenDates_(checkInDate, checkOutDate) {
  var start = new Date(checkInDate + 'T00:00:00');
  var end = new Date(checkOutDate + 'T00:00:00');
  var diff = Math.round((end.getTime() - start.getTime()) / 86400000);
  return diff > 0 ? diff : 1;
}

/** True if date range [startA, endA) overlaps [startB, endB). All args 'YYYY-MM-DD' strings. */
function rangesOverlap_(startA, endA, startB, endB) {
  return String(startA) < String(endB) && String(startB) < String(endA);
}
