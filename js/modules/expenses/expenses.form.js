/**
 * js/modules/expenses/expenses.form.js
 * Add/Edit Expense modal form.
 */

import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { validators, runValidation } from '../../utils/validate.js';
import { toISODate } from '../../utils/date.js';
import { createExpense, updateExpense } from './expenses.api.js';

const CATEGORIES = [
  'Electricity', 'Water', 'Laundry', 'Staff Salary', 'Cleaning',
  'Commission', 'Maintenance', 'Tax', 'Supplies', 'Other'
];
const PAYMENT_TYPES = ['Cash', 'UPI'];

const VALIDATION_SCHEMA = {
  date: [(v) => validators.required(v, 'Date')],
  category: [(v) => validators.required(v, 'Category')],
  amount: [(v) => validators.required(v, 'Amount'), (v) => validators.min(v, 0.01, 'Amount')]
};

export function openExpenseFormModal({ expense = null, onSaved }) {
  const isEdit = Boolean(expense);
  const values = {
    date: expense?.date || toISODate(new Date()),
    category: expense?.category || '',
    amount: expense?.amount ?? '',
    paymentType: expense?.paymentType || '',
    remarks: expense?.remarks || ''
  };

  const bodyHtml = `
    <form id="expense-form" novalidate>
      <div class="field">
        <label>Expense ID</label>
        <input class="input" value="${isEdit ? expense.expenseId : '(auto-generated on save)'}" disabled />
      </div>

      <div class="form-grid" style="margin-top:16px;">
        <div class="field">
          <label for="ef-date">Date *</label>
          <input class="input" id="ef-date" name="date" type="date" value="${values.date}" />
          <div class="error" data-error="date"></div>
        </div>
        <div class="field">
          <label for="ef-category">Category *</label>
          <select class="select" id="ef-category" name="category">
            <option value="">Select</option>
            ${CATEGORIES.map((c) => `<option value="${c}" ${values.category === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
          <div class="error" data-error="category"></div>
        </div>

        <div class="field">
          <label for="ef-amount">Amount (₹) *</label>
          <input class="input" id="ef-amount" name="amount" type="number" min="0.01" step="0.01" value="${values.amount}" />
          <div class="error" data-error="amount"></div>
        </div>
        <div class="field">
          <label for="ef-paymentType">Payment Type</label>
          <select class="select" id="ef-paymentType" name="paymentType">
            <option value="">Select</option>
            ${PAYMENT_TYPES.map((p) => `<option value="${p}" ${values.paymentType === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </div>

        <div class="field field--full">
          <label for="ef-remarks">Remarks</label>
          <textarea class="textarea" id="ef-remarks" name="remarks" rows="2">${escapeHtml(values.remarks)}</textarea>
        </div>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn--outline" id="expense-form-cancel">Cancel</button>
        <button type="submit" class="btn btn--primary" id="expense-form-submit">
          <i class="bi bi-check-lg"></i> ${isEdit ? 'Save Changes' : 'Add Expense'}
        </button>
      </div>
    </form>`;

  const close = openModal({
    title: isEdit ? `Edit Expense ${expense.expenseId}` : 'Add Expense',
    bodyHtml,
    onMount: (overlay) => wireForm(overlay, { isEdit, expenseId: expense?.expenseId, onSaved, close: () => close() })
  });

  return close;
}

function wireForm(overlay, { isEdit, expenseId, onSaved, close }) {
  const form = overlay.querySelector('#expense-form');
  overlay.querySelector('#expense-form-cancel').addEventListener('click', close);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const formData = new FormData(form);
    const values = Object.fromEntries(formData.entries());

    overlay.querySelectorAll('[data-error]').forEach((el) => (el.textContent = ''));
    overlay.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));

    const errors = runValidation(values, VALIDATION_SCHEMA);
    const errorKeys = Object.keys(errors);
    if (errorKeys.length > 0) {
      errorKeys.forEach((key) => {
        const errorEl = overlay.querySelector(`[data-error="${key}"]`);
        const inputEl = overlay.querySelector(`[name="${key}"]`);
        if (errorEl) errorEl.textContent = errors[key];
        if (inputEl) inputEl.classList.add('is-invalid');
      });
      toast.error('Please fix the highlighted fields.');
      return;
    }

    const submitBtn = overlay.querySelector('#expense-form-submit');
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Saving…`;

    try {
      let saved;
      if (isEdit) {
        saved = await updateExpense({ expenseId, ...values });
        toast.success(`Expense ${saved.expenseId} updated.`);
      } else {
        saved = await createExpense(values);
        toast.success(`Expense ${saved.expenseId} added.`);
      }
      close();
      onSaved(saved);
    } catch (err) {
      toast.error(err.message || 'Could not save the expense.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="bi bi-check-lg"></i> ${isEdit ? 'Save Changes' : 'Add Expense'}`;
    }
  });
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
