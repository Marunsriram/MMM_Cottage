/**
 * js/modules/bookings/bookings.export.js
 *
 * Print Booking -> print-friendly voucher in a new window (window.print()).
 * Export PDF    -> real .pdf via jsPDF (window.jspdf, loaded from cdnjs in index.html).
 * Export Excel  -> real .xlsx via SheetJS (window.XLSX, loaded from cdnjs in index.html).
 *
 * Both libraries are loaded as plain <script> tags in index.html (no
 * bundler in this stack), so they're available as globals by the time
 * these functions run.
 */

import { formatCurrency, formatPhone } from '../../utils/format.js';
import { formatShortDate } from '../../utils/date.js';
import { toast } from '../../components/toast.js';

function nights(booking) {
  if (!booking.checkInDate || !booking.checkOutDate) return 0;
  const ms = new Date(booking.checkOutDate) - new Date(booking.checkInDate);
  return Math.max(1, Math.round(ms / 86400000));
}

function voucherHtml(booking, settings) {
  const isRegular = booking.bookingType === 'regular';
  const n = nights(booking);

  return `
    <html>
    <head>
      <title>${booking.bookingId} — ${settings.businessName || 'MMM Cottage'}</title>
      <style>
        body { font-family: -apple-system, Segoe UI, Roboto, Arial, sans-serif; padding: 32px; color: #101828; }
        h1 { font-size: 20px; margin-bottom: 2px; }
        .muted { color: #667085; font-size: 12.5px; }
        table { width: 100%; border-collapse: collapse; margin-top: 18px; }
        td, th { padding: 7px 4px; text-align: left; font-size: 13px; border-bottom: 1px solid #e3e8f0; }
        .totals td { font-weight: 700; }
        .badge { display:inline-block; padding:3px 10px; border-radius:999px; background:#e6edfa; color:#2f63b8; font-size:11px; font-weight:700; }
        @media print { button { display: none; } }
      </style>
    </head>
    <body>
      <h1>${settings.businessName || 'MMM Cottage'}</h1>
      <div class="muted">${settings.address || ''} ${settings.phone ? '· ' + settings.phone : ''}</div>
      <hr style="margin:16px 0; border:none; border-top:1px solid #e3e8f0;" />

      <div style="display:flex; justify-content:space-between;">
        <div>
          <div><strong>Booking ID:</strong> ${booking.bookingId}</div>
          <div><strong>Type:</strong> ${isRegular ? 'Regular Booking' : 'Pre-Booking'}</div>
          ${booking.invoiceNumber ? `<div><strong>Invoice #:</strong> ${booking.invoiceNumber}</div>` : ''}
        </div>
        <div><span class="badge">${booking.status}</span></div>
      </div>

      <table>
        <tr><td class="muted">Guest</td><td>${booking.customerName}</td></tr>
        <tr><td class="muted">Mobile</td><td>${formatPhone(booking.mobile)}</td></tr>
        ${booking.referralCode ? `<tr><td class="muted">Referral Code</td><td>${booking.referralCode}</td></tr>` : ''}
        <tr><td class="muted">Room</td><td>${booking.roomNumber || '—'} ${booking.roomName ? '(' + booking.roomName + ')' : ''}</td></tr>
        <tr><td class="muted">Check-in</td><td>${formatShortDate(booking.checkInDate)} ${booking.checkInTime || ''}</td></tr>
        <tr><td class="muted">Check-out</td><td>${formatShortDate(booking.checkOutDate)} ${booking.checkOutTime || ''}</td></tr>
        ${isRegular ? `<tr><td class="muted">Nights</td><td>${n}</td></tr>` : ''}
      </table>

      ${isRegular ? `
      <table>
        <tr><td class="muted">Room Charge</td><td>${formatCurrency((booking.pricePerNight || 0) * n)}</td></tr>
        <tr><td class="muted">Extra Charges</td><td>${formatCurrency(booking.extraCharges)}</td></tr>
        <tr><td class="muted">Laundry Charges</td><td>${formatCurrency(booking.laundryCharges)}</td></tr>
        <tr><td class="muted">Food Charges</td><td>${formatCurrency(booking.foodCharges)}</td></tr>
        <tr><td class="muted">Other Charges</td><td>${formatCurrency(booking.otherCharges)}</td></tr>
        <tr><td class="muted">Discount</td><td>−${formatCurrency(booking.discount)}</td></tr>
        <tr class="totals"><td>Total</td><td>${formatCurrency(booking.total)}</td></tr>
        <tr><td class="muted">Advance Paid</td><td>${formatCurrency(booking.advance)}</td></tr>
        <tr class="totals"><td>Balance Due</td><td>${formatCurrency(booking.balance)}</td></tr>
      </table>` : `
      <table><tr><td class="muted">Advance Paid</td><td>${formatCurrency(booking.advance)}</td></tr></table>`}

      ${booking.remarks ? `<p class="muted" style="margin-top:16px;"><strong>Remarks:</strong> ${booking.remarks}</p>` : ''}

      <p class="muted" style="margin-top:28px;">Generated ${new Date().toLocaleString('en-IN')}</p>
    </body>
    </html>`;
}

export function printBookingVoucher(booking, settings = {}) {
  const win = window.open('', '_blank', 'width=760,height=900');
  if (!win) {
    toast.error('Pop-up blocked. Allow pop-ups for this site to print.');
    return;
  }
  win.document.write(voucherHtml(booking, settings));
  win.document.close();
  win.focus();
  // Give the new window a tick to finish rendering before invoking print.
  setTimeout(() => win.print(), 300);
}

export function exportBookingPdf(booking, settings = {}) {
  const jspdfLib = window.jspdf;
  if (!jspdfLib || !jspdfLib.jsPDF) {
    toast.error('PDF library did not load. Check your internet connection and try again.');
    return;
  }

  const { jsPDF } = jspdfLib;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const isRegular = booking.bookingType === 'regular';
  const n = nights(booking);
  let y = 48;

  doc.setFontSize(16);
  doc.text(settings.businessName || 'MMM Cottage', 40, y);
  y += 18;
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`${settings.address || ''}  ${settings.phone || ''}`, 40, y);
  doc.setTextColor(0);
  y += 24;

  doc.setFontSize(12);
  doc.text(`Booking ${booking.bookingId} — ${isRegular ? 'Regular Booking' : 'Pre-Booking'} — ${booking.status}`, 40, y);
  y += 20;

  const rows = [
    ['Guest', booking.customerName],
    ['Mobile', booking.mobile],
    ['Room', `${booking.roomNumber || '—'} ${booking.roomName || ''}`.trim()],
    ['Check-in', `${booking.checkInDate || ''} ${booking.checkInTime || ''}`.trim()],
    ['Check-out', `${booking.checkOutDate || ''} ${booking.checkOutTime || ''}`.trim()]
  ];
  if (isRegular) rows.push(['Nights', String(n)]);

  doc.setFontSize(10);
  rows.forEach(([label, value]) => {
    doc.setTextColor(100);
    doc.text(label, 40, y);
    doc.setTextColor(0);
    doc.text(String(value || '—'), 160, y);
    y += 16;
  });

  y += 8;
  if (isRegular) {
    const chargeRows = [
      ['Room Charge', formatCurrency((booking.pricePerNight || 0) * n)],
      ['Extra Charges', formatCurrency(booking.extraCharges)],
      ['Laundry Charges', formatCurrency(booking.laundryCharges)],
      ['Food Charges', formatCurrency(booking.foodCharges)],
      ['Other Charges', formatCurrency(booking.otherCharges)],
      ['Discount', '-' + formatCurrency(booking.discount)],
      ['Total', formatCurrency(booking.total)],
      ['Advance Paid', formatCurrency(booking.advance)],
      ['Balance Due', formatCurrency(booking.balance)]
    ];
    chargeRows.forEach(([label, value], i) => {
      const bold = i === 6 || i === 8;
      doc.setFont(undefined, bold ? 'bold' : 'normal');
      doc.text(label, 40, y);
      doc.text(String(value), 200, y);
      y += 16;
    });
    doc.setFont(undefined, 'normal');
  } else {
    doc.text('Advance Paid', 40, y);
    doc.text(formatCurrency(booking.advance), 200, y);
    y += 16;
  }

  if (booking.remarks) {
    y += 12;
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Remarks: ${booking.remarks}`, 40, y, { maxWidth: 500 });
  }

  doc.save(`${booking.bookingId}.pdf`);
}

export function exportBookingsExcel(bookings) {
  const XLSX = window.XLSX;
  if (!XLSX) {
    toast.error('Excel export library did not load. Check your internet connection and try again.');
    return;
  }

  const rows = bookings.map((b) => ({
    'Booking ID': b.bookingId,
    'Type': b.bookingType,
    'Status': b.status,
    'Guest': b.customerName,
    'Mobile': b.mobile,
    'Room': b.roomNumber || '',
    'Room Type': b.roomType || '',
    'Check-in': b.checkInDate || '',
    'Check-out': b.checkOutDate || '',
    'Advance': b.advance || 0,
    'Total': b.total || '',
    'Balance': b.balance || '',
    'Payment Method': b.paymentMethod || '',
    'Booking Source': b.bookingSource || '',
    'Partner': b.partnerId || '',
    'Invoice #': b.invoiceNumber || '',
    'Referral Code': b.referralCode || '',
    'Remarks': b.remarks || ''
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Bookings');

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `mmm-cottage-bookings-${stamp}.xlsx`);
}
