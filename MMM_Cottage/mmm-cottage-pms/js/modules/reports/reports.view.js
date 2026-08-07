/**
 * js/modules/reports/reports.view.js
 *
 * Reports page: summary cards (Today / Current Month — always live,
 * unaffected by the date filter — plus range-based booking/occupancy
 * stats that DO respond to the Start/End date filter), two simple
 * charts, and Excel/PDF export.
 */

import { getReportSummary } from './reports.api.js';
import { renderIncomeVsExpenseChart, renderMonthlyRevenueChart, destroyCharts } from './reports.charts.js';
import { exportReportExcel, exportReportPdf } from './reports.export.js';
import { toast } from '../../components/toast.js';
import { formatCurrency } from '../../utils/format.js';
import { toISODate } from '../../utils/date.js';
import { store } from '../../state/store.js';

let dateFrom = '';
let dateTo = '';
let latestReport = null;
let filterDebounce;

export const reportsController = {
  async mount(container) {
    const now = new Date();
    dateFrom = toISODate(new Date(now.getFullYear(), now.getMonth(), 1));
    dateTo = toISODate(now);

    container.innerHTML = renderShell();
    wireControls(container);
    await loadReport(container);

    return () => destroyCharts();
  }
};

function renderShell() {
  return `
    <div class="page-header">
      <div>
        <h1>Reports</h1>
        <p>Income, expenses, profit, and occupancy at a glance.</p>
      </div>
      <div style="display:flex; gap:10px;">
        <button class="btn btn--outline" id="export-report-excel-btn"><i class="bi bi-file-earmark-excel"></i> Download Excel</button>
        <button class="btn btn--outline" id="export-report-pdf-btn"><i class="bi bi-file-earmark-pdf"></i> Download PDF</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px; display:flex; gap:16px; flex-wrap:wrap; align-items:flex-end;">
      <div class="field">
        <label>Quick Filters</label>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn--outline btn--sm" id="quick-filter-today">Today</button>
          <button type="button" class="btn btn--outline btn--sm" id="quick-filter-month">This Month</button>
        </div>
      </div>
      <div class="field">
        <label for="report-date-from">Start Date</label>
        <input class="input" id="report-date-from" type="date" value="${dateFrom}" />
      </div>
      <div class="field">
        <label for="report-date-to">End Date</label>
        <input class="input" id="report-date-to" type="date" value="${dateTo}" />
      </div>
      <button type="button" class="btn btn--primary btn--sm" id="generate-report-btn"><i class="bi bi-arrow-repeat"></i> Generate Report</button>
      <div class="hint">Bookings/occupancy figures below reflect this range (Custom Date Range = pick Start/End above). Today's and Current Month's figures are always live.</div>
    </div>

    <div id="reports-content-region"></div>
  `;
}

function wireControls(container) {
  container.querySelector('#report-date-from').addEventListener('change', (e) => {
    dateFrom = e.target.value;
    debouncedReload(container);
  });
  container.querySelector('#report-date-to').addEventListener('change', (e) => {
    dateTo = e.target.value;
    debouncedReload(container);
  });

  container.querySelector('#quick-filter-today').addEventListener('click', () => {
    const today = toISODate(new Date());
    dateFrom = today;
    dateTo = today;
    container.querySelector('#report-date-from').value = dateFrom;
    container.querySelector('#report-date-to').value = dateTo;
    loadReport(container);
  });

  container.querySelector('#quick-filter-month').addEventListener('click', () => {
    const now = new Date();
    dateFrom = toISODate(new Date(now.getFullYear(), now.getMonth(), 1));
    dateTo = toISODate(now);
    container.querySelector('#report-date-from').value = dateFrom;
    container.querySelector('#report-date-to').value = dateTo;
    loadReport(container);
  });

  container.querySelector('#generate-report-btn').addEventListener('click', () => loadReport(container));

  container.querySelector('#export-report-excel-btn').addEventListener('click', () => {
    if (!latestReport) return;
    try {
      exportReportExcel(latestReport, store.get('settings') || {});
      toast.success('Report exported to Excel.');
    } catch (err) {
      toast.error(err.message || 'Could not export the report.');
    }
  });

  container.querySelector('#export-report-pdf-btn').addEventListener('click', () => {
    if (!latestReport) return;
    try {
      exportReportPdf(latestReport, store.get('settings') || {});
      toast.success('Report exported to PDF.');
    } catch (err) {
      toast.error(err.message || 'Could not export the report.');
    }
  });
}

function debouncedReload(container) {
  clearTimeout(filterDebounce);
  filterDebounce = setTimeout(() => loadReport(container), 250);
}

async function loadReport(container) {
  const region = container.querySelector('#reports-content-region');
  region.innerHTML = renderLoading();

  if (dateFrom && dateTo && new Date(dateTo) < new Date(dateFrom)) {
    region.innerHTML = `<div class="state-panel card"><i class="bi bi-exclamation-triangle"></i><h3>Invalid date range</h3><p>End Date must be on or after Start Date.</p></div>`;
    return;
  }

  try {
    const report = await getReportSummary({ dateFrom, dateTo });
    latestReport = report;
    region.innerHTML = renderReport(report);
    renderIncomeVsExpenseChart(container.querySelector('#chart-income-vs-expense'), report.charts.incomeVsExpense);
    renderMonthlyRevenueChart(container.querySelector('#chart-monthly-revenue'), report.charts.monthlyRevenue);
  } catch (err) {
    region.innerHTML = `
      <div class="state-panel card">
        <i class="bi bi-exclamation-triangle"></i>
        <h3>Couldn't load the report</h3>
        <p>${escapeHtml(err.message || 'An unexpected error occurred.')}</p>
        <button class="btn btn--primary" id="report-retry-btn" style="margin-top:16px;">Try again</button>
      </div>`;
    container.querySelector('#report-retry-btn')?.addEventListener('click', () => loadReport(container));
  }
}

function renderLoading() {
  return `
    <div class="nav-card-grid" style="grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); margin-bottom:24px;">
      ${Array.from({ length: 10 }).map(() => `<div class="skeleton" style="height:88px; border-radius:20px;"></div>`).join('')}
    </div>
    <div class="nav-card-grid" style="grid-template-columns: 1fr 1fr;">
      <div class="skeleton" style="height:280px; border-radius:20px;"></div>
      <div class="skeleton" style="height:280px; border-radius:20px;"></div>
    </div>`;
}

function statCard(icon, label, value) {
  return `
    <div class="stat-card">
      <div class="stat-card__icon"><i class="bi ${icon}"></i></div>
      <div><div class="stat-card__value">${value}</div><div class="stat-card__label">${label}</div></div>
    </div>`;
}

function renderReport(report) {
  return `
    <h3 style="font-size:var(--fs-base); margin-bottom:12px;">Today</h3>
    <div class="nav-card-grid" style="grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); margin-bottom:24px;">
      ${statCard('bi-cash-coin', "Today's Income", formatCurrency(report.today.income))}
      ${statCard('bi-wallet2', "Today's Expenses", formatCurrency(report.today.expenses))}
      ${statCard('bi-graph-up-arrow', "Today's Profit", formatCurrency(report.today.profit))}
    </div>

    <h3 style="font-size:var(--fs-base); margin-bottom:12px;">Current Month</h3>
    <div class="nav-card-grid" style="grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); margin-bottom:24px;">
      ${statCard('bi-cash-coin', 'Month Income', formatCurrency(report.currentMonth.income))}
      ${statCard('bi-wallet2', 'Month Expenses', formatCurrency(report.currentMonth.expenses))}
      ${statCard('bi-graph-up-arrow', 'Month Profit', formatCurrency(report.currentMonth.profit))}
    </div>

    <h3 style="font-size:var(--fs-base); margin-bottom:12px;">Selected Range (${report.range.dateFrom} to ${report.range.dateTo})</h3>
    <div class="nav-card-grid" style="grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); margin-bottom:24px;">
      ${statCard('bi-journal-check', 'Total Bookings', report.range.totalBookings)}
      ${statCard('bi-check-circle', 'Completed Bookings', report.range.completedBookings)}
      ${statCard('bi-x-circle', 'Cancelled Bookings', report.range.cancelledBookings)}
      ${statCard('bi-door-open', 'Occupancy %', report.range.occupancyPercent + '%')}
      ${statCard('bi-exclamation-circle', 'Pending Balance', formatCurrency(report.range.pendingBalance))}
    </div>

    <div class="nav-card-grid reports-chart-grid" style="grid-template-columns: 1fr 1fr;">
      <div class="card">
        <h3 style="font-size:var(--fs-base); margin-bottom:16px;">Income vs Expense</h3>
        <div style="height:240px;"><canvas id="chart-income-vs-expense"></canvas></div>
      </div>
      <div class="card">
        <h3 style="font-size:var(--fs-base); margin-bottom:16px;">Monthly Revenue (last 6 months)</h3>
        <div style="height:240px;"><canvas id="chart-monthly-revenue"></canvas></div>
      </div>
    </div>
  `;
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
