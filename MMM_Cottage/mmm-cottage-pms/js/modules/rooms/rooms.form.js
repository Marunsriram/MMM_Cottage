/**
 * js/modules/rooms/rooms.form.js
 * Builds and wires the Add/Edit Room form inside the shared modal component.
 * Used for both create (room = null) and edit (room = existing object).
 */

import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { validators, runValidation } from '../../utils/validate.js';
import { createRoom, updateRoom } from './rooms.api.js';

const VALIDATION_SCHEMA = {
  roomNumber: [(v) => validators.required(v, 'Room number')],
  roomName: [(v) => validators.required(v, 'Room name')],
  capacity: [(v) => validators.required(v, 'Capacity'), (v) => validators.min(v, 1, 'Capacity')],
  defaultPrice: [(v) => validators.required(v, 'Default price'), (v) => validators.min(v, 0, 'Default price')],
  weekendPrice: [(v) => validators.required(v, 'Weekend price'), (v) => validators.min(v, 0, 'Weekend price')],
  extraPersonCharge: [(v) => validators.min(v, 0, 'Extra person charge')]
};

export function openRoomFormModal({ room = null, onSaved }) {
  const isEdit = Boolean(room);
  const values = {
    roomNumber: room?.roomNumber || '',
    roomName: room?.roomName || '',
    roomType: room?.roomType || 'AC',
    floor: room?.floor || '',
    capacity: room?.capacity ?? '',
    defaultPrice: room?.defaultPrice ?? '',
    weekendPrice: room?.weekendPrice ?? '',
    extraPersonCharge: room?.extraPersonCharge ?? 0,
    cleaningStatus: room?.cleaningStatus || 'Clean',
    maintenanceStatus: room?.maintenanceStatus || 'Operational',
    description: room?.description || '',
    notes: room?.notes || ''
  };

  const bodyHtml = `
    <form id="room-form" novalidate>
      <div class="form-grid">
        <div class="field">
          <label for="rf-roomNumber">Room Number *</label>
          <input class="input" id="rf-roomNumber" name="roomNumber" value="${escapeAttr(values.roomNumber)}" />
          <div class="error" data-error="roomNumber"></div>
        </div>
        <div class="field">
          <label for="rf-roomName">Room Name *</label>
          <input class="input" id="rf-roomName" name="roomName" value="${escapeAttr(values.roomName)}" />
          <div class="error" data-error="roomName"></div>
        </div>

        <div class="field">
          <label for="rf-roomType">Room Type *</label>
          <select class="select" id="rf-roomType" name="roomType">
            <option value="AC" ${values.roomType === 'AC' ? 'selected' : ''}>AC</option>
            <option value="NON-AC" ${values.roomType === 'NON-AC' ? 'selected' : ''}>NON AC</option>
          </select>
        </div>
        <div class="field">
          <label for="rf-floor">Floor</label>
          <input class="input" id="rf-floor" name="floor" value="${escapeAttr(values.floor)}" placeholder="e.g. Ground, 1st" />
        </div>

        <div class="field">
          <label for="rf-capacity">Capacity (guests) *</label>
          <input class="input" id="rf-capacity" name="capacity" type="number" min="1" value="${escapeAttr(values.capacity)}" />
          <div class="error" data-error="capacity"></div>
        </div>
        <div class="field">
          <label for="rf-extraPersonCharge">Extra Person Charge (₹)</label>
          <input class="input" id="rf-extraPersonCharge" name="extraPersonCharge" type="number" min="0" value="${escapeAttr(values.extraPersonCharge)}" />
          <div class="error" data-error="extraPersonCharge"></div>
        </div>

        <div class="field">
          <label for="rf-defaultPrice">Default Price (₹/night) *</label>
          <input class="input" id="rf-defaultPrice" name="defaultPrice" type="number" min="0" value="${escapeAttr(values.defaultPrice)}" />
          <div class="error" data-error="defaultPrice"></div>
        </div>
        <div class="field">
          <label for="rf-weekendPrice">Weekend Price (₹/night) *</label>
          <input class="input" id="rf-weekendPrice" name="weekendPrice" type="number" min="0" value="${escapeAttr(values.weekendPrice)}" />
          <div class="error" data-error="weekendPrice"></div>
        </div>

        <div class="field">
          <label for="rf-cleaningStatus">Cleaning Status</label>
          <select class="select" id="rf-cleaningStatus" name="cleaningStatus">
            <option value="Clean" ${values.cleaningStatus === 'Clean' ? 'selected' : ''}>Clean</option>
            <option value="Needs Cleaning" ${values.cleaningStatus === 'Needs Cleaning' ? 'selected' : ''}>Needs Cleaning</option>
          </select>
        </div>
        <div class="field">
          <label for="rf-maintenanceStatus">Maintenance Status</label>
          <select class="select" id="rf-maintenanceStatus" name="maintenanceStatus">
            <option value="Operational" ${values.maintenanceStatus === 'Operational' ? 'selected' : ''}>Operational</option>
            <option value="Under Maintenance" ${values.maintenanceStatus === 'Under Maintenance' ? 'selected' : ''}>Under Maintenance</option>
          </select>
        </div>

        <div class="field field--full">
          <label for="rf-description">Description</label>
          <textarea class="textarea" id="rf-description" name="description" rows="2">${escapeHtml(values.description)}</textarea>
        </div>
        <div class="field field--full">
          <label for="rf-notes">Notes</label>
          <textarea class="textarea" id="rf-notes" name="notes" rows="2">${escapeHtml(values.notes)}</textarea>
        </div>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn--outline" id="room-form-cancel">Cancel</button>
        <button type="submit" class="btn btn--primary" id="room-form-submit">
          <i class="bi bi-check-lg"></i> ${isEdit ? 'Save Changes' : 'Add Room'}
        </button>
      </div>
    </form>`;

  const close = openModal({
    title: isEdit ? `Edit Room ${room.roomNumber}` : 'Add Room',
    bodyHtml,
    onMount: (overlay) => wireForm(overlay, { isEdit, roomId: room?.roomId, onSaved, close: () => close() })
  });

  return close;
}

function wireForm(overlay, { isEdit, roomId, onSaved, close }) {
  const form = overlay.querySelector('#room-form');

  overlay.querySelector('#room-form-cancel').addEventListener('click', close);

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

    const submitBtn = overlay.querySelector('#room-form-submit');
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Saving…`;

    try {
      let saved;
      if (isEdit) {
        saved = await updateRoom({ roomId, ...values });
        toast.success(`Room ${saved.roomNumber} updated.`);
      } else {
        saved = await createRoom(values);
        toast.success(`Room ${saved.roomNumber} added.`);
      }
      close();
      onSaved(saved);
    } catch (err) {
      toast.error(err.message || 'Could not save the room.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="bi bi-check-lg"></i> ${isEdit ? 'Save Changes' : 'Add Room'}`;
    }
  });
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(str = '') {
  return escapeHtml(str).replace(/"/g, '&quot;');
}
