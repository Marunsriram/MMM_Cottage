/**
 * js/modules/partners/partners.form.js
 * Add/Edit Partner modal form.
 */

import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { validators, runValidation } from '../../utils/validate.js';
import { createPartner, updatePartner } from './partners.api.js';

const PARTNER_TYPES = ['Auto Driver', 'Travel Agent', 'Tourist Guide', 'Friend / Referral', 'Other'];
const COMMISSION_TYPES = ['Fixed Amount', 'Percentage'];
const STATUSES = ['Active', 'Inactive'];

const VALIDATION_SCHEMA = {
  name: [(v) => validators.required(v, 'Partner name')],
  phone: [(v) => validators.required(v, 'Mobile number'), (v) => validators.mobile(v, 'Mobile number')]
};

export function openPartnerFormModal({ partner = null, onSaved }) {
  const isEdit = Boolean(partner);
  const values = {
    name: partner?.name || '',
    phone: partner?.phone || '',
    type: partner?.type || PARTNER_TYPES[0],
    commissionType: partner?.commissionType || '',
    commissionValue: partner?.commissionValue ?? '',
    remarks: partner?.remarks || '',
    status: partner?.status || 'Active'
  };

  const bodyHtml = `
    <form id="partner-form" novalidate>
      <div class="field">
        <label>Partner ID</label>
        <input class="input" value="${isEdit ? partner.partnerId : '(auto-generated on save)'}" disabled />
      </div>

      <div class="form-grid" style="margin-top:16px;">
        <div class="field">
          <label for="pf-name">Partner Name *</label>
          <input class="input" id="pf-name" name="name" value="${escapeAttr(values.name)}" />
          <div class="error" data-error="name"></div>
        </div>
        <div class="field">
          <label for="pf-phone">Mobile Number *</label>
          <input class="input" id="pf-phone" name="phone" maxlength="10" value="${escapeAttr(values.phone)}" />
          <div class="error" data-error="phone"></div>
        </div>

        <div class="field">
          <label for="pf-type">Partner Type</label>
          <select class="select" id="pf-type" name="type">
            ${PARTNER_TYPES.map((t) => `<option value="${t}" ${values.type === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="pf-status">Status</label>
          <select class="select" id="pf-status" name="status">
            ${STATUSES.map((s) => `<option value="${s}" ${values.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>

        <div class="field">
          <label for="pf-commissionType">Commission Type</label>
          <select class="select" id="pf-commissionType" name="commissionType">
            <option value="">None</option>
            ${COMMISSION_TYPES.map((c) => `<option value="${c}" ${values.commissionType === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="pf-commissionValue" id="pf-commissionValue-label">Commission Value</label>
          <input class="input" id="pf-commissionValue" name="commissionValue" type="number" min="0" step="0.01" value="${escapeAttr(values.commissionValue)}" />
          <div class="hint" id="pf-commissionValue-hint">₹ per booking, or % of booking total</div>
        </div>

        <div class="field field--full">
          <label for="pf-remarks">Remarks</label>
          <textarea class="textarea" id="pf-remarks" name="remarks" rows="2">${escapeHtml(values.remarks)}</textarea>
        </div>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn--outline" id="partner-form-cancel">Cancel</button>
        <button type="submit" class="btn btn--primary" id="partner-form-submit">
          <i class="bi bi-check-lg"></i> ${isEdit ? 'Save Changes' : 'Add Partner'}
        </button>
      </div>
    </form>`;

  const close = openModal({
    title: isEdit ? `Edit Partner ${partner.partnerId}` : 'Add Partner',
    bodyHtml,
    onMount: (overlay) => wireForm(overlay, { isEdit, partnerId: partner?.partnerId, onSaved, close: () => close() })
  });

  return close;
}

function wireForm(overlay, { isEdit, partnerId, onSaved, close }) {
  const form = overlay.querySelector('#partner-form');
  overlay.querySelector('#partner-form-cancel').addEventListener('click', close);

  const commissionTypeSelect = overlay.querySelector('#pf-commissionType');
  const commissionHint = overlay.querySelector('#pf-commissionValue-hint');
  commissionTypeSelect.addEventListener('change', () => {
    commissionHint.textContent = commissionTypeSelect.value === 'Percentage'
      ? '% of the booking total'
      : commissionTypeSelect.value === 'Fixed Amount'
        ? '₹ flat amount per booking'
        : '₹ per booking, or % of booking total';
  });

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

    const submitBtn = overlay.querySelector('#partner-form-submit');
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Saving…`;

    try {
      let saved;
      if (isEdit) {
        saved = await updatePartner({ partnerId, ...values });
        toast.success(`Partner ${saved.name} updated.`);
      } else {
        saved = await createPartner(values);
        toast.success(`Partner ${saved.name} added.`);
      }
      close();
      onSaved(saved);
    } catch (err) {
      toast.error(err.message || 'Could not save the partner.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="bi bi-check-lg"></i> ${isEdit ? 'Save Changes' : 'Add Partner'}`;
    }
  });
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(str = '') {
  return escapeHtml(str).replace(/"/g, '&quot;');
}
