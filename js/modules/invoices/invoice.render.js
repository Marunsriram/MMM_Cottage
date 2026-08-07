/**
 * js/modules/invoices/invoice.render.js
 * Shared HTML template for the invoice — used by the in-app Preview
 * modal and by Print (opened in a new window). No backend calls here;
 * everything is derived from the already-fetched booking + settings.
 */

import { formatCurrency, formatPhone } from '../../utils/format.js';
import { formatShortDate } from '../../utils/date.js';

function nights(booking) {
  if (!booking.checkInDate || !booking.checkOutDate) return 0;
  const ms = new Date(booking.checkOutDate) - new Date(booking.checkInDate);
  return Math.max(1, Math.round(ms / 86400000));
}

export function renderInvoiceHtml(booking, settings, { forPrint = false } = {}) {
  const n = nights(booking);
  const roomCharge = (booking.pricePerNight || 0) * n;

  return `
    <div class="invoice-doc" style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif; color:#101828; ${forPrint ? 'padding:32px;' : ''}">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #0a1d3a; padding-bottom:16px; margin-bottom:20px;">
        <div style="display:flex; gap:14px; align-items:center;">
          ${settings.logoUrl ? `<img src="${settings.logoUrl}" alt="Logo" style="width:56px;height:56px;border-radius:10px;object-fit:cover;" />` : ''}
          <div>
            <div style="font-size:20px; font-weight:800;">${escapeHtml(settings.businessName || 'MMM Cottage')}</div>
            <div style="font-size:12px; color:#5a6b85;">${escapeHtml([settings.address, settings.city, settings.state].filter(Boolean).join(', '))}</div>
            <div style="font-size:12px; color:#5a6b85;">${settings.phone ? formatPhone(settings.phone) : ''}${settings.email ? ' · ' + escapeHtml(settings.email) : ''}</div>
          </div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:16px; font-weight:800;">INVOICE</div>
          <div style="font-size:12px; color:#5a6b85;">#${booking.invoiceNumber || '—'}</div>
          <div style="font-size:12px; color:#5a6b85;">Booking: ${booking.bookingId}</div>
        </div>
      </div>

      <div style="display:flex; gap:32px; margin-bottom:20px;">
        <div style="flex:1;">
          <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.03em; color:#5a6b85; font-weight:700; margin-bottom:6px;">Customer</div>
          <div style="font-weight:700;">${escapeHtml(booking.customerName)}</div>
          <div style="font-size:13px; color:#5a6b85;">${formatPhone(booking.mobile)}</div>
          ${booking.address ? `<div style="font-size:13px; color:#5a6b85;">${escapeHtml(booking.address)}</div>` : ''}
        </div>
        <div style="flex:1;">
          <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.03em; color:#5a6b85; font-weight:700; margin-bottom:6px;">Room</div>
          <div style="font-weight:700;">${escapeHtml(booking.roomNumber || '—')} ${booking.roomName ? '— ' + escapeHtml(booking.roomName) : ''}</div>
          <div style="font-size:13px; color:#5a6b85;">${booking.roomType || ''}</div>
        </div>
        <div style="flex:1;">
          <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.03em; color:#5a6b85; font-weight:700; margin-bottom:6px;">Stay</div>
          <div style="font-size:13px;">Check-in: ${formatShortDate(booking.checkInDate)}</div>
          <div style="font-size:13px;">Check-out: ${formatShortDate(booking.checkOutDate)}</div>
          <div style="font-size:13px;">${n} night${n === 1 ? '' : 's'}</div>
        </div>
      </div>

      <table style="width:100%; border-collapse:collapse; margin-bottom:16px;">
        <thead>
          <tr style="background:#f0f5fc;">
            <th style="text-align:left; padding:8px; font-size:12px; color:#16345f;">Charge</th>
            <th style="text-align:right; padding:8px; font-size:12px; color:#16345f;">Amount</th>
          </tr>
        </thead>
        <tbody style="font-size:13px;">
          <tr><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0;">Room Charge (${n} × ${formatCurrency(booking.pricePerNight || 0)})</td><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0; text-align:right;">${formatCurrency(roomCharge)}</td></tr>
          ${booking.extraCharges ? `<tr><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0;">Extra Charges</td><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0; text-align:right;">${formatCurrency(booking.extraCharges)}</td></tr>` : ''}
          ${booking.laundryCharges ? `<tr><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0;">Laundry Charges</td><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0; text-align:right;">${formatCurrency(booking.laundryCharges)}</td></tr>` : ''}
          ${booking.foodCharges ? `<tr><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0;">Food Charges</td><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0; text-align:right;">${formatCurrency(booking.foodCharges)}</td></tr>` : ''}
          ${booking.otherCharges ? `<tr><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0;">Other Charges</td><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0; text-align:right;">${formatCurrency(booking.otherCharges)}</td></tr>` : ''}
          <tr><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0;">Discount</td><td style="padding:7px 8px; border-bottom:1px solid #e3e8f0; text-align:right;">−${formatCurrency(booking.discount)}</td></tr>
          <tr style="font-weight:800;"><td style="padding:9px 8px;">Total</td><td style="padding:9px 8px; text-align:right;">${formatCurrency(booking.total)}</td></tr>
          <tr><td style="padding:7px 8px; color:#5a6b85;">Advance Paid</td><td style="padding:7px 8px; text-align:right; color:#5a6b85;">${formatCurrency(booking.advance)}</td></tr>
          <tr style="font-weight:800;"><td style="padding:9px 8px; border-top:2px solid #0a1d3a;">Balance Due</td><td style="padding:9px 8px; text-align:right; border-top:2px solid #0a1d3a; color:${booking.balance > 0 ? '#d97706' : '#16a34a'};">${formatCurrency(booking.balance)}</td></tr>
        </tbody>
      </table>

      <div style="display:flex; gap:32px; font-size:13px; margin-bottom:20px;">
        <div><span style="color:#5a6b85;">Payment Type:</span> ${booking.paymentMethod || '—'}</div>
        ${booking.referralCode ? `<div><span style="color:#5a6b85;">Referral Code:</span> ${booking.referralCode}</div>` : ''}
      </div>

      ${booking.remarks ? `<div style="font-size:12px; color:#5a6b85; margin-bottom:16px;"><strong>Remarks:</strong> ${escapeHtml(booking.remarks)}</div>` : ''}

      <div style="text-align:center; font-weight:700; margin:24px 0 8px; color:#0a1d3a;">
        Thank you for choosing ${escapeHtml(settings.businessName || 'MMM Cottage')}!
      </div>
      ${settings.invoiceFooter ? `<div style="text-align:center; font-size:12px; color:#5a6b85; white-space:pre-line;">${escapeHtml(settings.invoiceFooter)}</div>` : ''}
    </div>`;
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
