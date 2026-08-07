/**
 * Settings.gs — business settings, logo upload, and full-system backup/restore.
 * Settings sheet is a simple key/value table (2 columns), not a normal
 * object-per-row table, since there's only ever one "settings record".
 */

var SETTINGS_DEFAULTS = {
  businessName: '',
  ownerName: '',
  logoUrl: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  phone: '',
  email: '',
  upiId: '',
  upiQrUrl: '',
  gstNumber: '',
  checkInTime: '12:00',
  checkOutTime: '11:00',
  taxPercent: '0',
  cancellationPolicy: '',
  invoiceFooter: ''
};

var LOGO_DRIVE_FOLDER_NAME = 'MMM Cottage Assets';

function readSettingsMap_() {
  var rows = readAllRows_(SHEET_NAMES.SETTINGS);
  var map = {};
  rows.forEach(function (row) {
    map[row.key] = normalizeSettingsValue_(row.value);
  });
  return Object.assign({}, SETTINGS_DEFAULTS, map);
}

/**
 * Settings' 'value' column is generic (holds text, times, etc. for many
 * different keys), so readAllRows_'s field-name-based date normalization
 * can't target it. Google Sheets represents a time-only value (e.g. from
 * checkInTime="12:00") as a Date on its "zero date" of Dec 30, 1899 — a
 * reliable signal to reformat it back to "HH:mm" instead of leaving a
 * raw Date object in the settings map.
 */
function normalizeSettingsValue_(value) {
  if (!(value instanceof Date)) return value;
  var tz = getBusinessTimeZone_();
  if (value.getFullYear() === 1899) return Utilities.formatDate(value, tz, 'HH:mm');
  return Utilities.formatDate(value, tz, 'yyyy-MM-dd');
}

function writeSettingsMap_(patch) {
  var sheet = getSheet_(SHEET_NAMES.SETTINGS);
  var rows = readAllRows_(SHEET_NAMES.SETTINGS);
  var existingKeys = rows.map(function (r) { return r.key; });

  Object.keys(patch).forEach(function (key) {
    if (SETTINGS_DEFAULTS[key] === undefined) return; // ignore unknown fields
    var value = patch[key];
    var rowIndex = existingKeys.indexOf(key);
    if (rowIndex === -1) {
      appendRow_(SHEET_NAMES.SETTINGS, { key: key, value: value });
      existingKeys.push(key);
    } else {
      // rowIndex is 0-based within data rows; +2 for header + 1-index
      sheet.getRange(rowIndex + 2, 2).setValue(value);
    }
  });

  return readSettingsMap_();
}

function handleGetSettings() {
  return successResponse_(readSettingsMap_());
}

function handleUpdateSettings(payload) {
  var updated = writeSettingsMap_(payload);
  logAudit_('reception', 'UPDATE', 'Settings', 'business-settings', payload);
  return successResponse_(updated, 'Settings updated.');
}

function getOrCreateLogoFolder_() {
  var folders = DriveApp.getFoldersByName(LOGO_DRIVE_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(LOGO_DRIVE_FOLDER_NAME);
}

function handleUploadLogo(payload) {
  if (!payload.base64Data || !payload.mimeType) {
    return errorResponse_('Missing image data.', 'BAD_REQUEST');
  }

  var folder = getOrCreateLogoFolder_();
  var bytes = Utilities.base64Decode(payload.base64Data);
  var blob = Utilities.newBlob(bytes, payload.mimeType, payload.fileName || 'logo');
  var file = folder.createFile(blob);

  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  // Direct-view URL that works inline in <img> tags and invoice PDFs.
  // NOTE: uc?export=view is unreliable as an <img src> target — Google
  // frequently blocks it for inline hotlinking even when sharing
  // permissions are correct, which is why the logo wasn't previewing.
  // The thumbnail endpoint is the reliable one for this use case.
  var logoUrl = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w500';

  writeSettingsMap_({ logoUrl: logoUrl });
  logAudit_('reception', 'UPLOAD', 'Settings', 'logo', { fileId: file.getId() });

  return successResponse_({ logoUrl: logoUrl }, 'Logo uploaded.');
}

/** Same upload pattern as handleUploadLogo, storing to upiQrUrl instead. */
function handleUploadUpiQr(payload) {
  if (!payload.base64Data || !payload.mimeType) {
    return errorResponse_('Missing image data.', 'BAD_REQUEST');
  }

  var folder = getOrCreateLogoFolder_();
  var bytes = Utilities.base64Decode(payload.base64Data);
  var blob = Utilities.newBlob(bytes, payload.mimeType, payload.fileName || 'upi-qr');
  var file = folder.createFile(blob);

  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  var upiQrUrl = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w500';

  writeSettingsMap_({ upiQrUrl: upiQrUrl });
  logAudit_('reception', 'UPLOAD', 'Settings', 'upiQr', { fileId: file.getId() });

  return successResponse_({ upiQrUrl: upiQrUrl }, 'UPI QR uploaded.');
}

/**
 * Exports every sheet's data rows as { SheetName: [ {..row}, ... ] }.
 * Used by the Settings > Backup & Restore tab to download a full snapshot.
 */
function handleExportBackup() {
  var backup = { exportedAt: nowIso_(), sheets: {} };
  Object.keys(SHEET_NAMES).forEach(function (key) {
    var sheetName = SHEET_NAMES[key];
    backup.sheets[sheetName] = readAllRows_(sheetName);
  });
  return successResponse_(backup);
}

/**
 * Restores every sheet from a backup object shaped like handleExportBackup's
 * output. Existing data rows are cleared first (header row is preserved).
 * This is destructive and irreversible by design — the frontend confirms
 * with the user before calling this.
 */
function handleRestoreBackup(payload) {
  var backup = payload.backup;
  if (!backup || !backup.sheets) {
    return errorResponse_('Backup file is missing or malformed.', 'BAD_REQUEST');
  }

  var restoredSheets = [];

  Object.keys(SHEET_SCHEMAS).forEach(function (sheetName) {
    var incomingRows = backup.sheets[sheetName];
    if (!incomingRows) return; // sheet not present in this backup, leave untouched

    var sheet = getSheet_(sheetName);
    var headers = SHEET_SCHEMAS[sheetName];

    // Clear existing data rows (keep header row 1).
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).clearContent();
    }

    if (incomingRows.length > 0) {
      var values = incomingRows.map(function (rowObj) {
        return headers.map(function (h) { return rowObj[h] !== undefined ? rowObj[h] : ''; });
      });
      sheet.getRange(2, 1, values.length, headers.length).setValues(values);
    }

    restoredSheets.push(sheetName);
  });

  logAudit_('reception', 'RESTORE', 'System', 'full-backup', { restoredSheets: restoredSheets });

  return successResponse_({ restoredSheets: restoredSheets }, 'Backup restored successfully.');
}
