/**
 * js/modules/partners/partners.export.js
 * "Export Partner Report to Excel" — a real .xlsx via SheetJS
 * (window.XLSX, already loaded from cdnjs for the Customers module).
 */

export function exportPartnersReportExcel(partners) {
  const XLSX = window.XLSX;
  if (!XLSX) {
    throw new Error('Excel export library did not load. Check your internet connection and try again.');
  }

  const rows = partners.map((p) => ({
    'Partner ID': p.partnerId,
    'Name': p.name,
    'Mobile': p.phone,
    'Type': p.type,
    'Status': p.status,
    'Commission Type': p.commissionType || '',
    'Commission Value': p.commissionValue === '' ? '' : p.commissionValue,
    'Total Bookings': p.totalBookings || 0,
    'Total Commission': p.totalCommission || 0,
    'Latest Booking ID': p.latestBookingId || '',
    'Remarks': p.remarks || ''
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Partners');

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `mmm-cottage-partners-report-${stamp}.xlsx`);
}
