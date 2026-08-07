/**
 * js/modules/customers/customers.view.js
 *
 * Customer List: search (name/mobile/booking ID), responsive table/cards,
 * simple client-side pagination, empty state, loading skeleton. Clicking
 * a row opens the read-only profile modal.
 *
 * Customer records themselves are maintained automatically elsewhere
 * (upsertCustomer_ in Bookings.gs) — this module is read-only.
 */

import { getCustomers } from './customers.api.js';
import { openCustomerProfileModal } from './customerProfile.modal.js';
import { formatPhone } from '../../utils/format.js';
import { formatShortDate } from '../../utils/date.js';

const PAGE_SIZE = 15;

let allCustomers = [];
let currentPage = 1;
let searchDebounce;

export const customersController = {
  async mount(container) {
    currentPage = 1;
    container.innerHTML = renderShell();
    wireSearch(container);
    await loadCustomers(container, '');
    return () => {};
  }
};

function renderShell() {
  return `
    <div class="page-header">
      <div>
        <h1>Customers</h1>
        <p>Guest records are created automatically from bookings.</p>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px;">
      <div class="field" style="max-width:420px;">
        <label for="customer-search">Search</label>
        <input class="input" id="customer-search" placeholder="Name, mobile, or Booking ID…" />
      </div>
    </div>

    <div id="customers-list-region"></div>
  `;
}

function wireSearch(container) {
  const input = container.querySelector('#customer-search');
  input.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      currentPage = 1;
      loadCustomers(container, input.value.trim());
    }, 300);
  });
}

async function loadCustomers(container, search) {
  const region = container.querySelector('#customers-list-region');
  region.innerHTML = renderLoading();

  try {
    allCustomers = await getCustomers({ search });
    renderPage(container);
  } catch (err) {
    region.innerHTML = `
      <div class="state-panel card">
        <i class="bi bi-exclamation-triangle"></i>
        <h3>Couldn't load customers</h3>
        <p>${escapeHtml(err.message || 'An unexpected error occurred.')}</p>
        <button class="btn btn--primary" id="customers-retry-btn" style="margin-top:16px;">Try again</button>
      </div>`;
    container.querySelector('#customers-retry-btn')?.addEventListener('click', () => {
      loadCustomers(container, container.querySelector('#customer-search').value.trim());
    });
  }
}

function renderLoading() {
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Customer ID</th><th>Name</th><th>Mobile</th><th>Total Visits</th><th>Latest Booking</th><th>Latest Visit</th></tr>
        </thead>
        <tbody>
          ${Array.from({ length: 6 }).map(() => `
            <tr>${Array.from({ length: 6 }).map(() => `<td><div class="skeleton" style="height:16px;"></div></td>`).join('')}</tr>
          `).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderPage(container) {
  const region = container.querySelector('#customers-list-region');

  if (allCustomers.length === 0) {
    region.innerHTML = `
      <div class="state-panel card">
        <i class="bi bi-people"></i>
        <h3>No customers found</h3>
        <p>Try a different search — customer records are created automatically from bookings.</p>
      </div>`;
    return;
  }

  const totalPages = Math.max(1, Math.ceil(allCustomers.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = allCustomers.slice(start, start + PAGE_SIZE);

  region.innerHTML = `
    <div class="table-wrap">
      <table class="data-table customer-table">
        <thead>
          <tr><th>Customer ID</th><th>Name</th><th>Mobile</th><th>Total Visits</th><th>Latest Booking</th><th>Latest Visit</th></tr>
        </thead>
        <tbody>
          ${pageItems.map(renderRow).join('')}
        </tbody>
      </table>
    </div>
    ${totalPages > 1 ? renderPagination(totalPages) : ''}
  `;

  region.querySelectorAll('tr[data-customer-id]').forEach((row) => {
    row.addEventListener('click', () => openCustomerProfileModal(row.dataset.customerId));
  });

  if (totalPages > 1) wirePagination(container, totalPages);
}

function renderRow(c) {
  return `
    <tr data-customer-id="${c.customerId}" style="cursor:pointer;">
      <td data-label="Customer ID"><strong>${c.customerId}</strong></td>
      <td data-label="Name">${escapeHtml(c.name)}</td>
      <td data-label="Mobile">${formatPhone(c.phone)}</td>
      <td data-label="Total Visits">${c.totalVisits || 0}</td>
      <td data-label="Latest Booking">${c.latestBookingId || '—'}</td>
      <td data-label="Latest Visit">${c.latestVisitDate ? formatShortDate(c.latestVisitDate) : '—'}</td>
    </tr>`;
}

function renderPagination(totalPages) {
  return `
    <div style="display:flex; justify-content:center; align-items:center; gap:12px; margin-top:16px;">
      <button class="btn btn--outline btn--sm" id="customers-prev-page" ${currentPage === 1 ? 'disabled' : ''}>
        <i class="bi bi-chevron-left"></i> Prev
      </button>
      <span class="hint">Page ${currentPage} of ${totalPages}</span>
      <button class="btn btn--outline btn--sm" id="customers-next-page" ${currentPage === totalPages ? 'disabled' : ''}>
        Next <i class="bi bi-chevron-right"></i>
      </button>
    </div>`;
}

function wirePagination(container) {
  container.querySelector('#customers-prev-page')?.addEventListener('click', () => {
    currentPage -= 1;
    renderPage(container);
  });
  container.querySelector('#customers-next-page')?.addEventListener('click', () => {
    currentPage += 1;
    renderPage(container);
  });
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
