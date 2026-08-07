/**
 * js/modules/invoices/invoice.share.js
 *
 * "Share via WhatsApp" using only free browser functionality (wa.me),
 * NOT the WhatsApp Business API. wa.me cannot attach a file directly —
 * that's a WhatsApp platform limitation, not something the free web
 * link supports. So this: (1) downloads the invoice PDF, then
 * (2) opens WhatsApp with a prefilled message, so staff attach the
 * just-downloaded PDF manually in the WhatsApp chat that opens.
 */

import { generateInvoicePdf } from './invoice.pdf.js';
import { formatCurrency } from '../../utils/format.js';
import { toast } from '../../components/toast.js';

export async function shareInvoiceViaWhatsApp(booking, settings = {}) {
  const defaultNumber = booking.mobile || '';
  const input = window.prompt(
    'Send to which WhatsApp number? (10-digit mobile, India)',
    defaultNumber
  );
  if (!input) return; // cancelled

  const digits = String(input).replace(/\D/g, '');
  if (digits.length !== 10) {
    toast.error('Enter a valid 10-digit mobile number.');
    return;
  }

  await generateInvoicePdf(booking, settings);
  toast.success('Invoice PDF downloaded — attach it in the WhatsApp chat that just opened.');

  const message = [
    `Hi ${booking.customerName},`,
    `Here's your invoice from ${settings.businessName || 'MMM Cottage'}.`,
    `Booking: ${booking.bookingId}${booking.invoiceNumber ? ` (Invoice #${booking.invoiceNumber})` : ''}`,
    `Total: ${formatCurrency(booking.total)} · Balance: ${formatCurrency(booking.balance)}`,
    `The invoice PDF has just been downloaded — please find it attached.`
  ].join('\n');

  const waNumber = '91' + digits; // India country code
  const url = `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
  window.open(url, '_blank');
}
