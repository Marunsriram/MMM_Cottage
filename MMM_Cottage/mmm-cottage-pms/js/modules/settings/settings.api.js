/**
 * js/modules/settings/settings.api.js
 * Talks to apps-script/Settings.gs via the shared API client.
 */

import { api } from '../../api/client.js';

export function getSettings() {
  return api.get('getSettings');
}

export function updateSettings(settings) {
  return api.post('updateSettings', settings);
}

/**
 * Uploads a logo image to the Drive folder the backend manages, and
 * returns { logoUrl }. base64Data must NOT include the
 * "data:image/png;base64," prefix — strip it before calling.
 */
export function uploadLogo({ base64Data, fileName, mimeType }) {
  return api.post('uploadLogo', { base64Data, fileName, mimeType });
}

/** Same pattern as uploadLogo, for the UPI QR image. */
export function uploadUpiQr({ base64Data, fileName, mimeType }) {
  return api.post('uploadUpiQr', { base64Data, fileName, mimeType });
}

export function exportBackup() {
  return api.get('exportBackup');
}

export function restoreBackup(backupData) {
  return api.post('restoreBackup', { backup: backupData });
}
