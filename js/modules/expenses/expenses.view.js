/**
 * js/modules/expenses/expenses.view.js
 * Expense List: filters, responsive table/cards, add/edit/delete
 * (delete requires confirmation), empty state, loading skeleton.
 */

import { getExpenses, deleteExpense } from './expenses.api.js';
import { openExpenseFormModal } from './expenses.form.js';
import { toast } from '../../components/toast.js';
import { formatCurrency } from '../../utils/format.js';
import { formatShortDate } from '../../utils/date.js';

const CATEGORIES = [
  'Electricity', 'Water', 'Laundry', 'Staff Salary', 'Cleaning',
  'Commission', 'Maintenance', 'Tax', 'Supplies', 'Other'
];

let filters = { search: '', category: 'all', dateFrom: '', dateTo: '' };
let searchDebounce;

export const expensesController = {
  async mount(container) {
    filters = { search: '', category: 'all', dateFrom: '', dateTo: '' };
    container.innerHTML = renderShell();
    wireFilters(container);
    await loadExpenses(container);
    return () => {};
  }
};

function renderShell() {
  return `
    <div class="page-header">
      <div>
        <h1>Expenses</h1>
        <p>Track day-to-day business costs.</p>
      </div>
      <button class="btn btn--primary" id="add-expense-btn"><i class="bi bi-plus-lg"></i> Add Expense</button>
    </div>

    <div class="card" style="margin-bottom:20px; display:flex; gap:16px; flex-wrap:wrap; align-items:flex-end;">
      <div class="field" style="min-width:200px; flex:1;">
        <label for="expense-search">Search</label>
        <input class="input" id="expense-search" placeholder="Expense ID or remarks…" />
      </div>
      <div class="field">
        <label for="expense-filter-category">Category</label>
        <select class="select" id="expense-filter-category">
          <option value="all">All Categories</option>
          ${CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="expense-filter-from">From</label>
        <input class="input" id="expense-filter-from" type="date" />
      </div>
      <div class="field">
        <label for="expense-filter-to">To</label>
        <input class="input" id="expense-filter-to" type="date" />
      </div>
      <button class="btn btn--outline btn--sm" id="expense-filter-clear">Clear</button>
    </div>

    <div id="expenses-total-region" style="margin-bottom:16px;"></div>
    <div id="expenses-list-region"></div>
  `;
}

function wireFilters(container) {
  container.querySelector('#add-expense-btn').addEventListener('click', () => {
    openExpenseFormModal({ onSaved: () => loadExpenses(container) });
  });

  const searchInput = container.querySelector('#expense-search');
  searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      filters.search = searchInput.value.trim();
      loadExpenses(container);
    }, 300);
  });

  container.querySelector('#expense-filter-category').addEventListener('change', (e) => {
    filters.category = e.target.value;
    loadExpenses(container);
  });
  container.querySelector('#expense-filter-from').addEventListener('change', (e) => {
    filters.dateFrom = e.target.value;
    loadExpenses(container);
  });
  container.querySelector('#expense-filter-to').addEventListener('change', (e) => {
    filters.dateTo = e.target.value;
    loadExpenses(container);
  });

  container.querySelector('#expense-filter-clear').addEventListener('click', () => {
    filters = { search: '', category: 'all', dateFrom: '', dateTo: '' };
    container.querySelector('#expense-search').value = '';
    container.querySelector('#expense-filter-category').value = 'all';
    container.querySelector('#expense-filter-from').value = '';
    container.querySelector('#expense-filter-to').value = '';
    loadExpenses(container);
  });
}

async function loadExpenses(container) {
  const region = container.querySelector('#expenses-list-region');
  region.innerHTML = renderLoading();
  container.querySelector('#expenses-total-region').innerHTML = '';

  const params = {};
  if (filters.search) params.search = filters.search;
  if (filters.category !== 'all') params.category = filters.category;
  if (filters.dateFrom) params.dateFrom = filters.dateFrom;
  if (filters.dateTo) params.dateTo = filters.dateTo;

  try {
    const expenses = await getExpenses(params);
    const total = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    container.querySelector('#expenses-total-region').innerHTML = expenses.length > 0
      ? `<div class="hint">Showing ${expenses.length} expense${expenses.length === 1 ? '' : 's'} · Total: <strong style="color:var(--text-primary);">${formatCurrency(total)}</strong></div>`
      : '';
    region.innerHTML = renderList(expenses);
    wireRowActions(container, expenses);
  } catch (err) {
    region.innerHTML = `
      <div class="state-panel card">
        <i class="bi bi-exclamation-triangle"></i>
        <h3>Couldn't load expenses</h3>
        <p>${escapeHtml(err.message || 'An unexpected error occurred.')}</p>
        <button class="btn btn--primary" id="expenses-retry-btn" style="margin-top:16px;">Try again</button>
      </div>`;
    container.querySelector('#expenses-retry-btn')?.addEventListener('click', () => loadExpenses(container));
  }
}

function renderLoading() {
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Expense ID</th><th>Date</th><th>Category</th><th>Amount</th><th>Payment</th><th>Remarks</th><th></th></tr></thead>
        <tbody>
          ${Array.from({ length: 5 }).map(() => `
            <tr>${Array.from({ length: 7 }).map(() => `<td><div class="skeleton" style="height:16px;"></div></td>`).join('')}</tr>
          `).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderList(expenses) {
  if (expenses.length === 0) {
    return `
      <div class="state-panel card">
        <i class="bi bi-cash-stack"></i>
        <h3>No expenses found</h3>
        <p>Try adjusting your filters, or add a new expense.</p>
      </div>`;
  }

  return `
    <div class="table-wrap">
      <table class="data-table expense-table">
        <thead>
          <tr><th>Expense ID</th><th>Date</th><th>Category</th><th>Amount</th><th>Payment</th><th>Remarks</th><th></th></tr>
        </thead>
        <tbody>
          ${expenses.map(renderRow).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderRow(e) {
  return `
    <tr data-expense-id="${e.expenseId}">
      <td data-label="Expense ID"><strong>${e.expenseId}</strong></td>
      <td data-label="Date">${formatShortDate(e.date)}</td>
      <td data-label="Category">${escapeHtml(e.category)}</td>
      <td data-label="Amount">${formatCurrency(e.amount)}</td>
      <td data-label="Payment">${e.paymentType || '—'}</td>
      <td data-label="Remarks">${e.remarks ? escapeHtml(e.remarks) : '—'}</td>
      <td data-label="" class="booking-row-actions">
        <button class="icon-btn edit-expense-btn" data-expense-id="${e.expenseId}" title="Edit"><i class="bi bi-pencil"></i></button>
        <button class="icon-btn delete-expense-btn" data-expense-id="${e.expenseId}" title="Delete"><i class="bi bi-trash"></i></button>
      </td>
    </tr>`;
}

function wireRowActions(container, expenses) {
  const findExpense = (id) => expenses.find((e) => e.expenseId === id);

  container.querySelectorAll('.edit-expense-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const expense = findExpense(btn.dataset.expenseId);
      if (expense) openExpenseFormModal({ expense, onSaved: () => loadExpenses(container) });
    });
  });

  container.querySelectorAll('.delete-expense-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const expense = findExpense(btn.dataset.expenseId);
      if (!expense) return;
      const confirmed = window.confirm(
        `Delete expense ${expense.expenseId} (${expense.category}, ${formatCurrency(expense.amount)})?\n\nThis cannot be undone.`
      );
      if (!confirmed) return;

      try {
        await deleteExpense(expense.expenseId);
        toast.success(`Expense ${expense.expenseId} deleted.`);
        loadExpenses(container);
      } catch (err) {
        toast.error(err.message || 'Could not delete this expense.');
      }
    });
  });
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
