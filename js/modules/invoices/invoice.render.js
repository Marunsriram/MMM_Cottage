/**
 * js/modules/invoices/invoice.render.js
 * Shared HTML template for the invoice — used by the in-app Preview
 * modal and by Print (opened in a new window). No backend calls here;
 * everything is derived from the already-fetched booking + settings —
 * same data and calculations as before, presentation only.
 */

import { formatPhone } from '../../utils/format.js';
import { formatShortDate } from '../../utils/date.js';

function nights(booking) {
  if (!booking.checkInDate || !booking.checkOutDate) return 0;
  const ms = new Date(booking.checkOutDate) - new Date(booking.checkInDate);
  return Math.max(1, Math.round(ms / 86400000));
}

/**
 * "Rs." instead of "₹" throughout the invoice document. This is a
 * presentation-only choice local to the invoice — jsPDF's standard
 * fonts don't include the ₹ glyph, so it was rendering as garbled
 * fallback characters ("random small numbers") in the downloaded PDF.
 * Using "Rs." here keeps the on-screen/print and PDF versions of the
 * same document visually consistent, per instruction.
 */
function money(amount) {
  const value = Number(amount) || 0;
  return 'Rs. ' + value.toLocaleString('en-IN');
}

export function renderInvoiceHtml(booking, settings, { forPrint = false } = {}) {
  const n = nights(booking);
  const roomCharge = (booking.pricePerNight || 0) * n;
  const balanceDue = Number(booking.balance) || 0;
  const invoiceDate = booking.createdAt ? formatShortDate(booking.createdAt) : formatShortDate(new Date());

  return `
    <div class="invoice-doc" style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif; color:#101828; max-width:720px; margin:0 auto; ${forPrint ? 'padding:40px;' : 'padding:8px;'}">

      <!-- Header -->
      <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:3px solid #0a1d3a; padding-bottom:18px; margin-bottom:24px;">
        <div style="display:flex; gap:14px; align-items:center;">
          ${settings.logoUrl ? `<img src="${settings.logoUrl}" alt="Logo" style="width:60px;height:60px;border-radius:10px;object-fit:cover;flex-shrink:0;" />` : ''}
          <div>
            <div style="font-size:21px; font-weight:800; letter-spacing:-0.01em;">${escapeHtml(settings.businessName || 'MMM Cottage')}</div>
            <div style="font-size:12px; color:#5a6b85; margin-top:2px;">${escapeHtml([settings.address, settings.city, settings.state].filter(Boolean).join(', ')) || '&nbsp;'}</div>
            <div style="font-size:12px; color:#5a6b85;">${settings.phone ? formatPhone(settings.phone) : ''}</div>
          </div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:17px; font-weight:800; color:#0a1d3a; letter-spacing:0.04em;">INVOICE</div>
          <div style="font-size:12.5px; color:#5a6b85; margin-top:6px;">Invoice #: <strong style="color:#101828;">${booking.invoiceNumber || '—'}</strong></div>
          <div style="font-size:12.5px; color:#5a6b85;">Booking ID: <strong style="color:#101828;">${booking.bookingId}</strong></div>
          <div style="font-size:12.5px; color:#5a6b85;">Invoice Date: <strong style="color:#101828;">${invoiceDate}</strong></div>
        </div>
      </div>

      <!-- Customer Details + Stay Details -->
      <div style="display:flex; gap:40px; margin-bottom:24px; flex-wrap:wrap;">
        <div style="flex:1; min-width:220px;">
          <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; color:#5a6b85; font-weight:700; margin-bottom:8px;">Customer Details</div>
          <div style="font-size:13.5px; line-height:1.9;">
            <div><span style="color:#5a6b85;">Name:</span> <strong>${escapeHtml(booking.customerName)}</strong></div>
            <div><span style="color:#5a6b85;">Mobile:</span> ${formatPhone(booking.mobile)}</div>
            <div><span style="color:#5a6b85;">Room Number:</span> ${escapeHtml(booking.roomNumber || '—')}</div>
            <div><span style="color:#5a6b85;">Room Type:</span> ${booking.roomType || '—'}</div>
            ${booking.referralCode ? `<div><span style="color:#5a6b85;">Referral Code:</span> ${booking.referralCode}</div>` : ''}
          </div>
        </div>
        <div style="flex:1; min-width:220px;">
          <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; color:#5a6b85; font-weight:700; margin-bottom:8px;">Stay Details</div>
          <div style="font-size:13.5px; line-height:1.9;">
            <div><span style="color:#5a6b85;">Check-in:</span> ${formatShortDate(booking.checkInDate)}${booking.checkInTime ? ' · ' + booking.checkInTime : ''}</div>
            <div><span style="color:#5a6b85;">Check-out:</span> ${formatShortDate(booking.checkOutDate)}${booking.checkOutTime ? ' · ' + booking.checkOutTime : ''}</div>
            <div><span style="color:#5a6b85;">Nights:</span> ${n}</div>
          </div>
        </div>
      </div>

      <!-- Payment Details -->
      <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; color:#5a6b85; font-weight:700; margin-bottom:8px;">Payment Details</div>
      <table style="width:100%; border-collapse:collapse; margin-bottom:22px;">
        <thead>
          <tr style="background:#f0f5fc;">
            <th style="text-align:left; padding:9px 10px; font-size:12px; color:#16345f; border-bottom:1px solid #dbe6f6;">Description</th>
            <th style="text-align:right; padding:9px 10px; font-size:12px; color:#16345f; border-bottom:1px solid #dbe6f6;">Amount</th>
          </tr>
        </thead>
        <tbody style="font-size:13.5px;">
          <tr><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0;">Room Charge (${n} night${n === 1 ? '' : 's'} × ${money(booking.pricePerNight || 0)})</td><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0; text-align:right;">${money(roomCharge)}</td></tr>
          ${booking.extraCharges ? `<tr><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0;">Extra Charges</td><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0; text-align:right;">${money(booking.extraCharges)}</td></tr>` : ''}
          ${booking.laundryCharges ? `<tr><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0;">Laundry Charges</td><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0; text-align:right;">${money(booking.laundryCharges)}</td></tr>` : ''}
          ${booking.foodCharges ? `<tr><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0;">Food Charges</td><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0; text-align:right;">${money(booking.foodCharges)}</td></tr>` : ''}
          ${booking.otherCharges ? `<tr><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0;">Other Charges</td><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0; text-align:right;">${money(booking.otherCharges)}</td></tr>` : ''}
          <tr><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0;">Discount</td><td style="padding:8px 10px; border-bottom:1px solid #e3e8f0; text-align:right;">− ${money(booking.discount)}</td></tr>
          <tr style="font-weight:800; background:#f9fafb;"><td style="padding:10px;">Grand Total</td><td style="padding:10px; text-align:right;">${money(booking.total)}</td></tr>
          <tr><td style="padding:8px 10px; color:#5a6b85;">Advance Paid</td><td style="padding:8px 10px; text-align:right; color:#5a6b85;">${money(booking.advance)}</td></tr>
          ${booking.finalBalancePaid ? `<tr><td style="padding:8px 10px; color:#5a6b85;">Balance Paid</td><td style="padding:8px 10px; text-align:right; color:#5a6b85;">${money(booking.finalBalancePaid)}</td></tr>` : ''}
          <tr style="font-weight:800;"><td style="padding:10px; border-top:2px solid #0a1d3a;">Balance Due</td><td style="padding:10px; text-align:right; border-top:2px solid #0a1d3a; color:${balanceDue > 0 ? '#d97706' : '#16a34a'};">${money(balanceDue)}</td></tr>
          ${renderStatusStampRow(balanceDue)}
          <tr><td style="padding:8px 10px; color:#5a6b85;">Payment Type</td><td style="padding:8px 10px; text-align:right; color:#5a6b85;">${booking.paymentMethod || '—'}</td></tr>
        </tbody>
      </table>

      ${booking.remarks ? `<div style="font-size:12px; color:#5a6b85; margin-bottom:20px;"><strong>Remarks:</strong> ${escapeHtml(booking.remarks)}</div>` : ''}

      <!-- Footer -->
      <div style="border-top:1px solid #e3e8f0; padding-top:20px; margin-top:8px; display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:16px;">
        <div style="font-size:12px; color:#5a6b85; line-height:1.8;">
          <div style="font-weight:700; color:#0a1d3a; font-size:13.5px; margin-bottom:4px;">Thank you for choosing ${escapeHtml(settings.businessName || 'MMM Cottage')}.</div>
          ${settings.phone ? `<div>${formatPhone(settings.phone)}</div>` : ''}
          ${settings.address ? `<div>${escapeHtml([settings.address, settings.city, settings.state].filter(Boolean).join(', '))}</div>` : ''}
          ${settings.invoiceFooter ? `<div style="white-space:pre-line; margin-top:6px;">${escapeHtml(settings.invoiceFooter)}</div>` : ''}
          <div style="margin-top:10px; font-style:italic; color:#93a1b8;">This is a computer-generated invoice. No signature required.</div>
        </div>
        ${settings.upiQrUrl ? `
          <div style="text-align:center; flex-shrink:0;">
            <img src="${settings.upiQrUrl}" alt="UPI QR" style="width:88px;height:88px;object-fit:contain;border:1px solid #e3e8f0;border-radius:8px;padding:4px;" />
            <div style="font-size:10.5px; color:#93a1b8; margin-top:4px;">Scan to pay</div>
          </div>` : ''}
      </div>
    </div>`;
}

/**
 * Payment-status stamp — now an ordinary table row right after Balance
 * Due (was previously a page-absolute-positioned element in the top
 * corner, which is what this replaces). The tilt is a CSS transform on
 * a small inline-block badge inside a normally-flowed table cell, not
 * absolute positioning relative to the invoice — so it never overlaps
 * any other row.
 */
function renderStatusStampRow(balanceDue) {
  const isPaid = balanceDue <= 0;
  const label = isPaid ? 'PAID' : 'PARTIALLY PAID';
  const color = isPaid ? '#16a34a' : '#d97706';
  return `
    <tr>
      <td colspan="2" style="padding:8px 10px 4px; text-align:right;">
        <span style="display:inline-block; border:2px solid ${color}; color:${color}; font-weight:800; font-size:12.5px; letter-spacing:0.05em; padding:4px 14px; border-radius:6px; transform:rotate(-4deg);">${label}</span>
      </td>
    </tr>`;
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
