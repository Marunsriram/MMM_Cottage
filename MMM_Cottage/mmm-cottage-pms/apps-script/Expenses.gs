/**
 * Expenses.gs — Expense Management backend.
 * Simple CRUD: Add / Edit / Delete, no approval workflow, no vendor
 * management — matches the "keep it simple" scope for this module.
 */

var EXPENSE_CATEGORIES = [
  'Electricity', 'Water', 'Laundry', 'Staff Salary', 'Cleaning',
  'Commission', 'Maintenance', 'Tax', 'Supplies', 'Other'
];
var EXPENSE_PAYMENT_TYPES = ['Cash', 'UPI'];

function decorateExpense_(expense) {
  expense.amount = Number(expense.amount) || 0;
  return expense;
}

function validateExpensePayload_(p) {
  if (!p.date) return 'Date is required.';
  if (!p.category || EXPENSE_CATEGORIES.indexOf(p.category) === -1) return 'A valid category is required.';
  if (p.amount === undefined || p.amount === '' || Number(p.amount) <= 0) return 'Amount must be greater than 0.';
  if (p.paymentType && EXPENSE_PAYMENT_TYPES.indexOf(p.paymentType) === -1) return 'Payment type must be Cash or UPI.';
  return null;
}

function handleGetExpenses(params) {
  var expenses = readAllRows_(SHEET_NAMES.EXPENSES).map(decorateExpense_);

  if (params.dateFrom) {
    expenses = expenses.filter(function (e) { return e.date && e.date >= params.dateFrom; });
  }
  if (params.dateTo) {
    expenses = expenses.filter(function (e) { return e.date && e.date <= params.dateTo; });
  }
  if (params.category) {
    expenses = expenses.filter(function (e) { return e.category === params.category; });
  }
  if (params.search) {
    var q = params.search.toLowerCase();
    expenses = expenses.filter(function (e) {
      return [e.expenseId, e.category, e.remarks].join(' ').toLowerCase().indexOf(q) !== -1;
    });
  }

  expenses.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });

  return successResponse_(expenses);
}

function handleCreateExpense(payload) {
  var validationError = validateExpensePayload_(payload);
  if (validationError) return errorResponse_(validationError, 'VALIDATION_ERROR');

  var expenseId = nextId_('EXP', SHEET_NAMES.EXPENSES, 'expenseId');
  var now = nowIso_();

  var expense = {
    expenseId: expenseId,
    date: payload.date,
    category: payload.category,
    amount: Number(payload.amount),
    paidBy: '',
    remarks: payload.remarks || '',
    paymentType: payload.paymentType || '',
    createdAt: now,
    updatedAt: now
  };

  appendRow_(SHEET_NAMES.EXPENSES, expense);
  logAudit_('reception', 'CREATE', 'Expense', expenseId, { category: expense.category, amount: expense.amount });

  return successResponse_(decorateExpense_(expense), 'Expense added.');
}

function handleUpdateExpense(payload) {
  if (!payload.expenseId) return errorResponse_('expenseId is required.', 'BAD_REQUEST');

  var existing = findRowByKey_(SHEET_NAMES.EXPENSES, 'expenseId', payload.expenseId);
  if (!existing) return errorResponse_('Expense not found.', 'NOT_FOUND');

  var merged = Object.assign({}, existing, payload);
  var validationError = validateExpensePayload_(merged);
  if (validationError) return errorResponse_(validationError, 'VALIDATION_ERROR');

  var patch = {
    date: payload.date,
    category: payload.category,
    amount: Number(payload.amount),
    paymentType: payload.paymentType || '',
    remarks: payload.remarks || '',
    updatedAt: nowIso_()
  };

  var updated = updateRowByKey_(SHEET_NAMES.EXPENSES, 'expenseId', payload.expenseId, patch);
  logAudit_('reception', 'UPDATE', 'Expense', payload.expenseId, patch);

  return successResponse_(decorateExpense_(updated), 'Expense updated.');
}

function handleDeleteExpense(payload) {
  if (!payload.expenseId) return errorResponse_('expenseId is required.', 'BAD_REQUEST');

  var existing = findRowByKey_(SHEET_NAMES.EXPENSES, 'expenseId', payload.expenseId);
  if (!existing) return errorResponse_('Expense not found.', 'NOT_FOUND');

  deleteRowByKey_(SHEET_NAMES.EXPENSES, 'expenseId', payload.expenseId);
  logAudit_('reception', 'DELETE', 'Expense', payload.expenseId, {});

  return successResponse_({ expenseId: payload.expenseId }, 'Expense deleted.');
}
