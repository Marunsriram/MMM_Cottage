/**
 * js/modules/invoices/invoice.pdf.js
 * "Download PDF" — real .pdf via jsPDF (window.jspdf, already loaded
 * from cdnjs for the Reports/Bookings modules). Same booking data and
 * calculations as the on-screen invoice — presentation only.
 *
 * Image embedding (logo, UPI QR) is best-effort: Drive-hosted images
 * can fail canvas export due to CORS, so a failure there is swallowed
 * and the PDF still generates without that image.
 */

import { formatPhone } from '../../utils/format.js';

function nights(booking) {
  if (!booking.checkInDate || !booking.checkOutDate) return 0;
  const ms = new Date(booking.checkOutDate) - new Date(booking.checkInDate);
  return Math.max(1, Math.round(ms / 86400000));
}

/**
 * "Rs." instead of "₹" — jsPDF's standard fonts (helvetica/times/courier)
 * don't include the ₹ glyph, so it was rendering as garbled fallback
 * characters ("random small numbers") in the downloaded PDF. This is the
 * actual fix for that bug; "Rs." is ASCII-only and renders reliably in
 * every PDF viewer.
 */
function money(amount) {
  const value = Number(amount) || 0;
  return 'Rs. ' + value.toLocaleString('en-IN');
}

async function tryLoadImageDataUrl(url) {
  if (!url) return null;
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  } catch (err) {
    return null; // CORS-blocked or failed to load — invoice still generates without it
  }
}

export async function generateInvoicePdf(booking, settings = {}) {
  const jspdfLib = window.jspdf;
  if (!jspdfLib || !jspdfLib.jsPDF) {
    throw new Error('PDF library did not load. Check your internet connection and try again.');
  }

  const { jsPDF } = jspdfLib;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 44;
  const n = nights(booking);
  const balanceDue = Number(booking.balance) || 0;
  const invoiceDate = booking.createdAt ? new Date(booking.createdAt).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN');

  // ---- Payment status stamp (rotated, top-right, doesn't cover the
  // payment table below it) ----
  const isPaid = balanceDue <= 0;
  doc.setTextColor(isPaid ? 22 : 217, isPaid ? 163 : 119, isPaid ? 74 : 6);
  doc.setFontSize(15);
  doc.setFont(undefined, 'bold');
  doc.text(isPaid ? 'PAID' : 'PARTIALLY PAID', pageWidth - 90, 60, { angle: 20, align: 'center' });
  doc.setFont(undefined, 'normal');
  doc.setTextColor(0);

  // ---- Header: logo + business info (left), invoice meta (right) ----
  let headerTextX = marginX;
  const logoDataUrl = await tryLoadImageDataUrl(settings.logoUrl);
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', marginX, 40, 46, 46);
      headerTextX = marginX + 58;
    } catch (err) {
      headerTextX = marginX;
    }
  }

  let y = 54;
  doc.setFontSize(17);
  doc.setFont(undefined, 'bold');
  doc.text(settings.businessName || 'MMM Cottage', headerTextX, y);
  doc.setFont(undefined, 'normal');
  y += 16;
  doc.setFontSize(9.5);
  doc.setTextColor(90);
  const addressLine = [settings.address, settings.city, settings.state].filter(Boolean).join(', ');
  if (addressLine) { doc.text(addressLine, headerTextX, y); y += 13; }
  if (settings.phone) { doc.text(formatPhone(settings.phone), headerTextX, y); }
  doc.setTextColor(0);

  const rightX = pageWidth - marginX;
  doc.setFontSize(13);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(10, 29, 58);
  doc.text('INVOICE', rightX, 54, { align: 'right' });
  doc.setFont(undefined, 'normal');
  doc.setTextColor(90);
  doc.setFontSize(9.5);
  doc.text(`Invoice #: ${booking.invoiceNumber || '-'}`, rightX, 72, { align: 'right' });
  doc.text(`Booking ID: ${booking.bookingId}`, rightX, 85, { align: 'right' });
  doc.text(`Invoice Date: ${invoiceDate}`, rightX, 98, { align: 'right' });
  doc.setTextColor(0);

  y = 122;
  doc.setDrawColor(10, 29, 58);
  doc.setLineWidth(1.4);
  doc.line(marginX, y, rightX, y);
  y += 26;

  // ---- Customer Details / Stay Details (two columns) ----
  const col2X = marginX + 260;
  const sectionLabel = (text, x, yPos) => {
    doc.setFontSize(9);
    doc.setTextColor(90);
    doc.text(text.toUpperCase(), x, yPos);
    doc.setTextColor(0);
  };

  sectionLabel('Customer Details', marginX, y);
  sectionLabel('Stay Details', col2X, y);
  y += 16;

  doc.setFontSize(10);
  const customerLines = [
    `Name: ${booking.customerName}`,
    `Mobile: ${formatPhone(booking.mobile)}`,
    `Room Number: ${booking.roomNumber || '-'}`,
    `Room Type: ${booking.roomType || '-'}`
  ];
  if (booking.referralCode) customerLines.push(`Referral Code: ${booking.referralCode}`);

  const stayLines = [
    `Check-in: ${booking.checkInDate || '-'}${booking.checkInTime ? '  ' + booking.checkInTime : ''}`,
    `Check-out: ${booking.checkOutDate || '-'}${booking.checkOutTime ? '  ' + booking.checkOutTime : ''}`,
    `Nights: ${n}`
  ];

  const maxLines = Math.max(customerLines.length, stayLines.length);
  for (let i = 0; i < maxLines; i++) {
    if (customerLines[i]) doc.text(customerLines[i], marginX, y);
    if (stayLines[i]) doc.text(stayLines[i], col2X, y);
    y += 15;
  }

  y += 14;

  // ---- Payment Details table ----
  sectionLabel('Payment Details', marginX, y);
  y += 14;

  doc.setFillColor(240, 245, 252);
  doc.rect(marginX, y - 11, rightX - marginX, 20, 'F');
  doc.setFontSize(9.5);
  doc.setTextColor(22, 52, 95);
  doc.text('Description', marginX + 6, y + 3);
  doc.text('Amount', rightX - 6, y + 3, { align: 'right' });
  doc.setTextColor(0);
  y += 20;

  const chargeRows = [
    [`Room Charge (${n} night${n === 1 ? '' : 's'} x ${money(booking.pricePerNight || 0)})`, money((booking.pricePerNight || 0) * n), false],
    booking.extraCharges ? ['Extra Charges', money(booking.extraCharges), false] : null,
    booking.laundryCharges ? ['Laundry Charges', money(booking.laundryCharges), false] : null,
    booking.foodCharges ? ['Food Charges', money(booking.foodCharges), false] : null,
    booking.otherCharges ? ['Other Charges', money(booking.otherCharges), false] : null,
    ['Discount', '- ' + money(booking.discount), false],
    ['Grand Total', money(booking.total), true],
    ['Advance Paid', money(booking.advance), false],
    booking.finalBalancePaid ? ['Balance Paid', money(booking.finalBalancePaid), false] : null,
    ['Balance Due', money(balanceDue), true],
    ['Payment Type', booking.paymentMethod || '-', false]
  ].filter(Boolean);

  doc.setFontSize(10);
  chargeRows.forEach(([label, value, bold]) => {
    doc.setFont(undefined, bold ? 'bold' : 'normal');
    if (label === 'Balance Due') {
      doc.setTextColor(balanceDue > 0 ? 217 : 22, balanceDue > 0 ? 119 : 163, balanceDue > 0 ? 6 : 74);
    }
    doc.text(label, marginX + 6, y);
    doc.text(String(value), rightX - 6, y, { align: 'right' });
    doc.setTextColor(0);
    y += 17;
  });
  doc.setFont(undefined, 'normal');

  if (booking.remarks) {
    y += 8;
    doc.setFontSize(9);
    doc.setTextColor(90);
    doc.text(`Remarks: ${booking.remarks}`, marginX, y, { maxWidth: rightX - marginX });
    doc.setTextColor(0);
    y += 20;
  }

  // ---- Footer: thank-you, business contact, UPI QR, disclaimer ----
  y = Math.max(y + 20, doc.internal.pageSize.getHeight() - 150);
  doc.setDrawColor(227, 232, 240);
  doc.setLineWidth(0.8);
  doc.line(marginX, y, rightX, y);
  y += 20;

  doc.setFontSize(11);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(10, 29, 58);
  doc.text(`Thank you for choosing ${settings.businessName || 'MMM Cottage'}.`, marginX, y);
  doc.setFont(undefined, 'normal');
  doc.setTextColor(90);
  y += 15;
  doc.setFontSize(9);
  if (settings.phone) { doc.text(formatPhone(settings.phone), marginX, y); y += 13; }
  if (addressLine) { doc.text(addressLine, marginX, y); y += 13; }
  if (settings.invoiceFooter) { doc.text(settings.invoiceFooter, marginX, y, { maxWidth: 340 }); y += 13; }
  doc.setFont(undefined, 'italic');
  doc.setTextColor(150);
  doc.text('This is a computer-generated invoice. No signature required.', marginX, y + 6);
  doc.setFont(undefined, 'normal');
  doc.setTextColor(0);

  const qrDataUrl = await tryLoadImageDataUrl(settings.upiQrUrl);
  if (qrDataUrl) {
    try {
      const qrSize = 70;
      doc.addImage(qrDataUrl, 'PNG', rightX - qrSize, y - 60, qrSize, qrSize);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text('Scan to pay', rightX - qrSize / 2, y + 16, { align: 'center' });
      doc.setTextColor(0);
    } catch (err) {
      // QR embed failed — invoice still generates without it
    }
  }

  doc.save(`invoice-${booking.invoiceNumber || booking.bookingId}.pdf`);
}
