/**
 * js/modules/invoices/invoices.view.js
 *
 * Invoices: search regular bookings (reuses the existing getBookings()
 * API — no new backend endpoint), preview an invoice, and
 * Download PDF / Print / Share via WhatsApp from that preview.
 * Only regular bookings have an invoice (pre-bookings never get one).
 */

import { getBookings } from '../bookings/bookings.api.js';
import { renderInvoiceHtml } from './invoice.render.js';
import { generateInvoicePdf } from './invoice.pdf.js';
import { shareInvoiceViaWhatsApp } from './invoice.share.js';
import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { formatCurrency, formatPhone } from '../../utils/format.js';
import { store } from '../../state/store.js';

let searchDebounce;

export const invoicesController = {
  async mount(container) {
    container.innerHTML = renderShell();
    wireSearch(container);
    await loadInvoices(container, '');
    return () => {};
  }
};

function renderShell() {
  return `
    <div class="page-header">
      <div>
        <h1>Invoices</h1>
        <p>Search a booking to preview, download, print, or share its invoice.</p>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px;">
      <div class="field" style="max-width:420px;">
        <label for="invoice-search">Search</label>
        <input class="input" id="invoice-search" placeholder="Booking ID, invoice #, name, or mobile…" />
      </div>
    </div>

    <div id="invoices-list-region"></div>
  `;
}

function wireSearch(container) {
  const input = container.querySelector('#invoice-search');
  input.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => loadInvoices(container, input.value.trim()), 300);
  });
}

async function loadInvoices(container, search) {
  const region = container.querySelector('#invoices-list-region');
  region.innerHTML = renderLoading();

  try {
    const bookings = await getBookings(search ? { search } : {});
    // Only regular bookings ever get an invoice number.
    const invoiced = bookings.filter((b) => b.bookingType === 'regular');
    region.innerHTML = renderList(invoiced);
    wireRowActions(container, invoiced);
  } catch (err) {
    region.innerHTML = `
      <div class="state-panel card">
        <i class="bi bi-exclamation-triangle"></i>
        <h3>Couldn't load invoices</h3>
        <p>${escapeHtml(err.message || 'An unexpected error occurred.')}</p>
        <button class="btn btn--primary" id="invoices-retry-btn" style="margin-top:16px;">Try again</button>
      </div>`;
    container.querySelector('#invoices-retry-btn')?.addEventListener('click', () => loadInvoices(container, search));
  }
}

function renderLoading() {
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Invoice #</th><th>Booking ID</th><th>Guest</th><th>Mobile</th><th>Total</th><th>Balance</th><th></th></tr></thead>
        <tbody>
          ${Array.from({ length: 5 }).map(() => `
            <tr>${Array.from({ length: 7 }).map(() => `<td><div class="skeleton" style="height:16px;"></div></td>`).join('')}</tr>
          `).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderList(bookings) {
  if (bookings.length === 0) {
    return `
      <div class="state-panel card">
        <i class="bi bi-receipt"></i>
        <h3>No invoices found</h3>
        <p>Try a different search — only regular (non pre-booking) bookings have an invoice.</p>
      </div>`;
  }

  return `
    <div class="table-wrap">
      <table class="data-table invoice-table">
        <thead><tr><th>Invoice #</th><th>Booking ID</th><th>Guest</th><th>Mobile</th><th>Total</th><th>Balance</th><th></th></tr></thead>
        <tbody>
          ${bookings.map((b) => `
            <tr data-booking-id="${b.bookingId}">
              <td data-label="Invoice #">${b.invoiceNumber || '—'}</td>
              <td data-label="Booking ID">${b.bookingId}</td>
              <td data-label="Guest">${escapeHtml(b.customerName)}</td>
              <td data-label="Mobile">${formatPhone(b.mobile)}</td>
              <td data-label="Total">${b.total === '' ? '—' : formatCurrency(b.total)}</td>
              <td data-label="Balance">${b.balance === '' ? '—' : formatCurrency(b.balance)}</td>
              <td data-label="">
                <button class="btn btn--outline btn--sm preview-invoice-btn" data-booking-id="${b.bookingId}">
                  <i class="bi bi-eye"></i> Preview
                </button>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function wireRowActions(container, bookings) {
  container.querySelectorAll('.preview-invoice-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const booking = bookings.find((b) => b.bookingId === btn.dataset.bookingId);
      if (booking) openInvoicePreviewModal(booking);
    });
  });
}

function openInvoicePreviewModal(booking) {
  const settings = store.get('settings') || {};

  const bodyHtml = `
    <div style="max-height:60vh; overflow-y:auto; border:1px solid var(--border); border-radius:var(--radius-md); margin-bottom:16px;">
      ${renderInvoiceHtml(booking, settings)}
    </div>
    <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:flex-end;">
      <button type="button" class="btn btn--outline btn--sm" id="invoice-print-btn"><i class="bi bi-printer"></i> Print</button>
      <button type="button" class="btn btn--outline btn--sm" id="invoice-pdf-btn"><i class="bi bi-file-earmark-pdf"></i> Download PDF</button>
      <button type="button" class="btn btn--primary btn--sm" id="invoice-whatsapp-btn"><i class="bi bi-whatsapp"></i> Share via WhatsApp</button>
    </div>`;

  openModal({
    title: `Invoice ${booking.invoiceNumber || booking.bookingId}`,
    bodyHtml,
    onMount: (overlay) => {
      overlay.querySelector('#invoice-print-btn').addEventListener('click', () => printInvoice(booking, settings));

      overlay.querySelector('#invoice-pdf-btn').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          await generateInvoicePdf(booking, settings);
          toast.success('Invoice PDF downloaded.');
        } catch (err) {
          toast.error(err.message || 'Could not generate the PDF.');
        } finally {
          btn.disabled = false;
        }
      });

      overlay.querySelector('#invoice-whatsapp-btn').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          await shareInvoiceViaWhatsApp(booking, settings);
        } catch (err) {
          toast.error(err.message || 'Could not share the invoice.');
        } finally {
          btn.disabled = false;
        }
      });
    }
  });
}

function printInvoice(booking, settings) {
  const win = window.open('', '_blank', 'width=800,height=900');
  if (!win) {
    toast.error('Pop-up blocked. Allow pop-ups for this site to print.');
    return;
  }
  win.document.write(`
    <html>
      <head>
        <title>Invoice ${booking.invoiceNumber || booking.bookingId}</title>
        <style>body{margin:0;} @media print { button { display:none; } }</style>
      </head>
      <body>${renderInvoiceHtml(booking, settings, { forPrint: true })}</body>
    </html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
