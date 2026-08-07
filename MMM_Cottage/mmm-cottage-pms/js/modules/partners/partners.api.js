/**
 * js/modules/partners/partners.api.js
 * Talks to apps-script/Partners.gs via the shared API client.
 */

import { api } from '../../api/client.js';

export function getPartners({ status, search } = {}) {
  return api.get('getPartners', { status, search });
}

export function getPartnerDetail(partnerId) {
  return api.get('getPartnerDetail', { partnerId });
}

export function createPartner(partner) {
  return api.post('createPartner', partner);
}

export function updatePartner(partner) {
  return api.post('updatePartner', partner);
}
