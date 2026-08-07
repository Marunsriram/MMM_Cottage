/**
 * js/modules/customers/customers.api.js
 * Talks to apps-script/Customers.gs via the shared API client.
 */

import { api } from '../../api/client.js';

export function getCustomers({ search } = {}) {
  return api.get('getCustomers', { search });
}

export function getCustomerDetail(customerId) {
  return api.get('getCustomerDetail', { customerId });
}

export function updateCustomerReferral({ customerId, offerEligible, offerGiven, remarks }) {
  return api.post('updateCustomerReferral', { customerId, offerEligible, offerGiven, remarks });
}
