/**
 * js/modules/reports/reports.api.js
 * Talks to apps-script/Reports.gs via the shared API client.
 */

import { api } from '../../api/client.js';

export function getReportSummary({ dateFrom, dateTo } = {}) {
  return api.get('getReportSummary', { dateFrom, dateTo });
}
