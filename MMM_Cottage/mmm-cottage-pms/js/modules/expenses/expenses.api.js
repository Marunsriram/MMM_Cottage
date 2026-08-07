/**
 * js/modules/expenses/expenses.api.js
 * Talks to apps-script/Expenses.gs via the shared API client.
 */

import { api } from '../../api/client.js';

export function getExpenses(filters = {}) {
  return api.get('getExpenses', filters);
}

export function createExpense(expense) {
  return api.post('createExpense', expense);
}

export function updateExpense(expense) {
  return api.post('updateExpense', expense);
}

export function deleteExpense(expenseId) {
  return api.post('deleteExpense', { expenseId });
}
