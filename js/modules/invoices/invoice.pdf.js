/**
 * js/modules/invoices/invoice.pdf.js
 * "Download PDF" — real .pdf via jsPDF (window.jspdf, already loaded
 * from cdnjs for the Reports/Bookings modules). Logo embedding is
 * best-effort: Drive-hosted images can fail canvas export due to CORS,
 * so a failure there is swallowed and the PDF is generated without it
 * rather than blocking the whole download.
 */

import { formatCurrency, formatPhone } from '../../utils/format.js';

function nights(booking) {
  if (!booking.checkInDate || !booking.checkOutDate) return 0;
  const ms = new Date(booking.checkOutDate) - new Date(booking.checkInDate);
  return Math.max(1, Math.round(ms / 86400000));
}

async function tryLoadLogoDataUrl(logoUrl) {
  if (!logoUrl) return null;
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = logoUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  } catch (err) {
    return null; // CORS-blocked or failed to load — invoice still generates without the logo
  }
}

export async function generateInvoicePdf(booking, settings = {}) {
  const jspdfLib = window.jspdf;
  if (!jspdfLib || !jspdfLib.jsPDF) {
    throw new Error('PDF library did not load. Check your internet connection and try again.');
  }

  const { jsPDF } = jspdfLib;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const n = nights(booking);
  let y = 48;
  let textX = 40;

  const logoDataUrl = await tryLoadLogoDataUrl(settings.logoUrl);
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', 40, y - 12, 44, 44);
      textX = 96;
    } catch (err) {
      textX = 40;
    }
  }

  doc.setFontSize(16);
  doc.text(settings.businessName || 'MMM Cottage', textX, y);
  y += 16;
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text([settings.address, settings.city, settings.state].filter(Boolean).join(', '), textX, y);
  doc.setTextColor(0);

  doc.setFontSize(11);
  doc.text(`INVOICE #${booking.invoiceNumber || '—'}`, 400, 48);
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(`Booking: ${booking.bookingId}`, 400, 62);
  doc.setTextColor(0);

  y = 110;
  doc.setDrawColor(10, 29, 58);
  doc.line(40, y, 555, y);
  y += 24;

  const infoRows = [
    ['Customer', `${booking.customerName} (${formatPhone(booking.mobile)})`],
    ['Room', `${booking.roomNumber || '—'} ${booking.roomName || ''} (${booking.roomType || ''})`],
    ['Check-in', booking.checkInDate || '—'],
    ['Check-out', booking.checkOutDate || '—'],
    ['Nights', String(n)]
  ];
  doc.setFontSize(10);
  infoRows.forEach(([label, value]) => {
    doc.setTextColor(90);
    doc.text(label, 40, y);
    doc.setTextColor(0);
    doc.text(String(value), 160, y);
    y += 16;
  });

  y += 10;
  const chargeRows = [
    [`Room Charge (${n} x ${formatCurrency(booking.pricePerNight || 0)})`, formatCurrency((booking.pricePerNight || 0) * n)],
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
    doc.text(String(value), 250, y);
    y += 16;
  });
  doc.setFont(undefined, 'normal');

  y += 8;
  doc.text(`Payment Type: ${booking.paymentMethod || '—'}`, 40, y);
  if (booking.referralCode) doc.text(`Referral Code: ${booking.referralCode}`, 250, y);
  y += 20;

  if (booking.remarks) {
    doc.setFontSize(9);
    doc.setTextColor(90);
    doc.text(`Remarks: ${booking.remarks}`, 40, y, { maxWidth: 500 });
    doc.setTextColor(0);
    y += 24;
  }

  y += 16;
  doc.setFontSize(11);
  doc.setFont(undefined, 'bold');
  doc.text(`Thank you for choosing ${settings.businessName || 'MMM Cottage'}!`, 297, y, { align: 'center' });
  doc.setFont(undefined, 'normal');

  if (settings.invoiceFooter) {
    y += 16;
    doc.setFontSize(9);
    doc.setTextColor(90);
    doc.text(settings.invoiceFooter, 297, y, { align: 'center', maxWidth: 460 });
  }

  doc.save(`invoice-${booking.invoiceNumber || booking.bookingId}.pdf`);
}
