/**
 * js/modules/partners/partners.view.js
 * Partner List: search, responsive table/cards, add partner, export,
 * empty state, loading skeleton. Clicking a row opens the profile modal.
 */

import { getPartners } from './partners.api.js';
import { openPartnerFormModal } from './partners.form.js';
import { openPartnerProfileModal } from './partnerProfile.modal.js';
import { exportPartnersReportExcel } from './partners.export.js';
import { toast } from '../../components/toast.js';
import { formatCurrency, formatPhone } from '../../utils/format.js';

let allPartners = [];
let filters = { search: '', status: 'all' };
let searchDebounce;

export const partnersController = {
  async mount(container) {
    filters = { search: '', status: 'all' };
    container.innerHTML = renderShell();
    wireControls(container);
    await loadPartners(container);
    return () => {};
  }
};

function renderShell() {
  return `
    <div class="page-header">
      <div>
        <h1>Partners</h1>
        <p>Auto drivers, travel agents, guides, and other referral partners.</p>
      </div>
      <div style="display:flex; gap:10px;">
        <button class="btn btn--outline" id="export-partners-btn"><i class="bi bi-file-earmark-excel"></i> Export Report</button>
        <button class="btn btn--primary" id="add-partner-btn"><i class="bi bi-plus-lg"></i> Add Partner</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px; display:flex; gap:16px; flex-wrap:wrap; align-items:flex-end;">
      <div class="field" style="min-width:240px; flex:1;">
        <label for="partner-search">Search</label>
        <input class="input" id="partner-search" placeholder="Name, mobile, or type…" />
      </div>
      <div class="field">
        <label for="partner-filter-status">Status</label>
        <select class="select" id="partner-filter-status">
          <option value="all">All</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>
    </div>

    <div id="partners-list-region"></div>
  `;
}

function wireControls(container) {
  container.querySelector('#add-partner-btn').addEventListener('click', () => {
    openPartnerFormModal({ onSaved: () => loadPartners(container) });
  });

  container.querySelector('#export-partners-btn').addEventListener('click', () => {
    if (allPartners.length === 0) {
      toast.error('No partners to export.');
      return;
    }
    try {
      exportPartnersReportExcel(allPartners);
      toast.success('Partner report exported.');
    } catch (err) {
      toast.error(err.message || 'Could not export the report.');
    }
  });

  const searchInput = container.querySelector('#partner-search');
  searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      filters.search = searchInput.value.trim();
      loadPartners(container);
    }, 300);
  });

  container.querySelector('#partner-filter-status').addEventListener('change', (e) => {
    filters.status = e.target.value;
    loadPartners(container);
  });
}

async function loadPartners(container) {
  const region = container.querySelector('#partners-list-region');
  region.innerHTML = renderLoading();

  const params = {};
  if (filters.search) params.search = filters.search;
  if (filters.status !== 'all') params.status = filters.status;

  try {
    allPartners = await getPartners(params);
    region.innerHTML = renderList(allPartners);
    wireRowClicks(container, allPartners);
  } catch (err) {
    region.innerHTML = `
      <div class="state-panel card">
        <i class="bi bi-exclamation-triangle"></i>
        <h3>Couldn't load partners</h3>
        <p>${escapeHtml(err.message || 'An unexpected error occurred.')}</p>
        <button class="btn btn--primary" id="partners-retry-btn" style="margin-top:16px;">Try again</button>
      </div>`;
    container.querySelector('#partners-retry-btn')?.addEventListener('click', () => loadPartners(container));
  }
}

function renderLoading() {
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Partner ID</th><th>Name</th><th>Mobile</th><th>Type</th><th>Total Bookings</th><th>Total Commission</th><th>Status</th></tr>
        </thead>
        <tbody>
          ${Array.from({ length: 5 }).map(() => `
            <tr>${Array.from({ length: 7 }).map(() => `<td><div class="skeleton" style="height:16px;"></div></td>`).join('')}</tr>
          `).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderList(partners) {
  if (partners.length === 0) {
    return `
      <div class="state-panel card">
        <i class="bi bi-person-badge"></i>
        <h3>No partners found.</h3>
        <p>Try a different search, or add a new partner.</p>
      </div>`;
  }

  return `
    <div class="table-wrap">
      <table class="data-table partner-table">
        <thead>
          <tr><th>Partner ID</th><th>Name</th><th>Mobile</th><th>Type</th><th>Total Bookings</th><th>Total Commission</th><th>Status</th></tr>
        </thead>
        <tbody>
          ${partners.map(renderRow).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderRow(p) {
  return `
    <tr data-partner-id="${p.partnerId}" style="cursor:pointer;">
      <td data-label="Partner ID"><strong>${p.partnerId}</strong></td>
      <td data-label="Name">${escapeHtml(p.name)}</td>
      <td data-label="Mobile">${formatPhone(p.phone)}</td>
      <td data-label="Type">${p.type}</td>
      <td data-label="Total Bookings">${p.totalBookings || 0}</td>
      <td data-label="Total Commission">${formatCurrency(p.totalCommission || 0)}</td>
      <td data-label="Status"><span class="badge ${p.status === 'Active' ? 'badge--available' : 'badge--maintenance'}">${p.status}</span></td>
    </tr>`;
}

function wireRowClicks(container, partners) {
  container.querySelectorAll('tr[data-partner-id]').forEach((row) => {
    row.addEventListener('click', () => openPartnerProfileModal(row.dataset.partnerId));
  });
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
