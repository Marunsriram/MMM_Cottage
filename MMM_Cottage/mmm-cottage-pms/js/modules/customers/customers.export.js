/**
 * js/modules/customers/customers.export.js
 *
 * "Export Customer History to Excel" — a real .xlsx via SheetJS
 * (window.XLSX, loaded from cdnjs in index.html), covering one
 * customer's full booking history from their profile.
 */

import { formatCurrency } from '../../utils/format.js';

export function exportCustomerHistoryExcel(customer, bookings) {
  const XLSX = window.XLSX;
  if (!XLSX) {
    throw new Error('Excel export library did not load. Check your internet connection and try again.');
  }

  const summarySheet = XLSX.utils.json_to_sheet([{
    'Customer ID': customer.customerId,
    'Name': customer.name,
    'Mobile': customer.phone,
    'Alternate Mobile': customer.altPhone || '',
    'Address': customer.address || '',
    'City': customer.city || '',
    'State': customer.state || '',
    'Pincode': customer.pincode || '',
    'Referral Code': customer.referralCode || '',
    'Total Visits': customer.totalVisits || 0,
    'Total Amount Paid': customer.lifetimeRevenue || 0,
    'Current Booking Status': customer.currentBookingStatus || ''
  }]);

  const historyRows = bookings.map((b) => ({
    'Booking ID': b.bookingId,
    'Type': b.bookingType,
    'Status': b.status,
    'Room': b.roomNumber || '',
    'Room Type': b.roomType || '',
    'Check-in': b.checkInDate || '',
    'Check-out': b.checkOutDate || '',
    'Total': b.total === '' ? '' : formatCurrency(b.total),
    'Advance': formatCurrency(b.advance),
    'Balance': b.balance === '' ? '' : formatCurrency(b.balance),
    'Payment Method': b.paymentMethod || '',
    'Booking Source': b.bookingSource || ''
  }));
  const historySheet = XLSX.utils.json_to_sheet(historyRows);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Customer');
  XLSX.utils.book_append_sheet(workbook, historySheet, 'Booking History');

  const safeName = (customer.name || 'customer').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  XLSX.writeFile(workbook, `${customer.customerId}-${safeName}-history.xlsx`);
}
