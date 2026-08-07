/**
 * js/modules/settings/settings.view.js
 *
 * Full Settings module: Business Info, Operations (times/tax/policy),
 * and Backup & Restore. Room-price editing lives in the Rooms module
 * (Module 2) once it exists — Settings only owns business-level fields.
 */

import { getSettings, updateSettings, uploadLogo, uploadUpiQr, exportBackup, restoreBackup } from './settings.api.js';
import { getRooms, updateRoom } from '../rooms/rooms.api.js';
import { validators, runValidation } from '../../utils/validate.js';
import { toast } from '../../components/toast.js';
import { store } from '../../state/store.js';

const TABS = [
  { id: 'business', label: 'Business Info', icon: 'bi-building' },
  { id: 'operations', label: 'Operations', icon: 'bi-clock-history' },
  { id: 'room-prices', label: 'Room Prices', icon: 'bi-tags' },
  { id: 'backup', label: 'Backup & Restore', icon: 'bi-cloud-arrow-down' }
];

const VALIDATION_SCHEMA = {
  businessName: [(v) => validators.required(v, 'Business name')],
  ownerName: [(v) => validators.required(v, 'Owner name')],
  phone: [(v) => validators.required(v, 'Phone'), (v) => validators.mobile(v, 'Phone')],
  email: [(v) => validators.email(v, 'Email')],
  gstNumber: [(v) => validators.gst(v, 'GST number')],
  upiId: [(v) => validators.upiId(v, 'UPI ID')],
  pincode: [(v) => validators.pincode(v, 'Pincode')],
  taxPercent: [(v) => validators.number(v, 'Tax percent'), (v) => validators.min(v, 0, 'Tax percent')]
};

let formState = {};
let isDirty = false;
let roomPricesLoaded = false;

export const settingsController = {
  async mount(container) {
    container.innerHTML = renderSkeleton();

    let settings;
    try {
      settings = await getSettings();
    } catch (err) {
      container.innerHTML = renderLoadError(err.message);
      wireRetry(container);
      return () => {};
    }

    formState = { ...defaults(), ...settings };
    isDirty = false;
    roomPricesLoaded = false;
    store.set('settings', formState);

    container.innerHTML = renderPage(formState);
    wireTabs(container);
    wireForm(container);
    wireBackup(container);

    return () => {
      // no timers/listeners outside `container` to clean up
    };
  }
};

function defaults() {
  return {
    businessName: '',
    ownerName: '',
    logoUrl: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    phone: '',
    email: '',
    upiId: '',
    upiQrUrl: '',
    gstNumber: '',
    checkInTime: '12:00',
    checkOutTime: '11:00',
    taxPercent: '0',
    cancellationPolicy: '',
    invoiceFooter: ''
  };
}

function renderSkeleton() {
  return `
    <div class="page-header">
      <div>
        <h1>Settings</h1>
        <p>Business details, policies, and data backup.</p>
      </div>
    </div>
    <div class="card">
      <div class="skeleton" style="height:22px;width:220px;margin-bottom:16px;"></div>
      <div class="skeleton" style="height:44px;width:100%;margin-bottom:12px;"></div>
      <div class="skeleton" style="height:44px;width:100%;margin-bottom:12px;"></div>
      <div class="skeleton" style="height:44px;width:60%;"></div>
    </div>`;
}

function renderLoadError(message) {
  return `
    <div class="page-header"><h1>Settings</h1></div>
    <div class="state-panel card">
      <i class="bi bi-exclamation-triangle"></i>
      <h3>Couldn't load settings</h3>
      <p>${escapeHtml(message)}</p>
      <button class="btn btn--primary" id="settings-retry-btn" style="margin-top:16px;">Try again</button>
    </div>`;
}

function wireRetry(container) {
  container.querySelector('#settings-retry-btn')?.addEventListener('click', () => {
    settingsController.mount(container);
  });
}

function renderPage(s) {
  return `
    <div class="page-header">
      <div>
        <h1>Settings</h1>
        <p>Business details, policies, and data backup.</p>
      </div>
    </div>

    <div class="settings-layout">
      <div class="settings-tabs" role="tablist">
        ${TABS.map(
          (t, i) => `
          <button type="button" class="settings-tabs__item ${i === 0 ? 'is-active' : ''}" data-tab="${t.id}" role="tab">
            <i class="bi ${t.icon}"></i><span>${t.label}</span>
          </button>`
        ).join('')}
      </div>

      <div>
        <form id="settings-form" novalidate>
          <div class="settings-panel is-active" data-panel="business">
            ${renderBusinessTab(s)}
          </div>
          <div class="settings-panel" data-panel="operations">
            ${renderOperationsTab(s)}
          </div>
        </form>

        <div class="settings-panel" data-panel="room-prices">
          ${renderRoomPricesTab()}
        </div>

        <div class="settings-panel" data-panel="backup">
          ${renderBackupTab()}
        </div>

        <div class="settings-save-bar" id="settings-save-bar" style="display:none;">
          <span id="settings-dirty-label">You have unsaved changes</span>
          <div style="display:flex; gap:12px;">
            <button type="button" class="btn btn--ghost" id="settings-discard-btn" style="color:white;">Reset</button>
            <button type="submit" form="settings-form" class="btn btn--primary" id="settings-save-btn">
              <i class="bi bi-check-lg"></i> Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>`;
}

function renderBusinessTab(s) {
  return `
    <div class="card">
      <h3 style="margin-bottom:20px;">Business Info</h3>
      <div class="form-grid">
        <div class="field field--full">
          <label>Logo</label>
          <div style="display:flex; align-items:center; gap:16px;">
            <img id="logo-preview" src="${s.logoUrl || ''}" alt="Business logo"
              style="width:64px;height:64px;border-radius:14px;object-fit:cover;background:var(--surface);border:1px solid var(--border); ${s.logoUrl ? '' : 'display:none;'}" />
            <div id="logo-placeholder" style="width:64px;height:64px;border-radius:14px;background:var(--navy-50);display:${s.logoUrl ? 'none' : 'flex'};align-items:center;justify-content:center;color:var(--navy-400);border:1px dashed var(--border-strong);">
              <i class="bi bi-image" style="font-size:22px;"></i>
            </div>
            <div>
              <input type="file" id="logo-file-input" accept="image/png,image/jpeg,image/webp" class="sr-only" />
              <button type="button" class="btn btn--outline btn--sm" id="logo-upload-btn">Upload Logo</button>
              <div class="hint" id="logo-upload-status" style="margin-top:6px;"></div>
            </div>
          </div>
        </div>

        <div class="field">
          <label for="businessName">Business Name *</label>
          <input class="input" id="businessName" name="businessName" value="${escapeAttr(s.businessName)}" />
          <div class="error" data-error="businessName"></div>
        </div>
        <div class="field">
          <label for="ownerName">Owner Name *</label>
          <input class="input" id="ownerName" name="ownerName" value="${escapeAttr(s.ownerName)}" />
          <div class="error" data-error="ownerName"></div>
        </div>

        <div class="field">
          <label for="phone">Phone *</label>
          <input class="input" id="phone" name="phone" value="${escapeAttr(s.phone)}" maxlength="10" />
          <div class="error" data-error="phone"></div>
        </div>
        <div class="field">
          <label for="email">Email</label>
          <input class="input" id="email" name="email" type="email" value="${escapeAttr(s.email)}" />
          <div class="error" data-error="email"></div>
        </div>

        <div class="field field--full">
          <label for="address">Address</label>
          <input class="input" id="address" name="address" value="${escapeAttr(s.address)}" />
        </div>
        <div class="field">
          <label for="city">City</label>
          <input class="input" id="city" name="city" value="${escapeAttr(s.city)}" />
        </div>
        <div class="field">
          <label for="state">State</label>
          <input class="input" id="state" name="state" value="${escapeAttr(s.state)}" />
        </div>
        <div class="field">
          <label for="pincode">Pincode</label>
          <input class="input" id="pincode" name="pincode" value="${escapeAttr(s.pincode)}" maxlength="6" />
          <div class="error" data-error="pincode"></div>
        </div>

        <div class="field">
          <label for="upiId">UPI ID</label>
          <input class="input" id="upiId" name="upiId" placeholder="name@bank" value="${escapeAttr(s.upiId)}" />
          <div class="error" data-error="upiId"></div>
        </div>
        <div class="field">
          <label>UPI QR</label>
          <div style="display:flex; align-items:center; gap:16px;">
            <img id="upi-qr-preview" src="${s.upiQrUrl || ''}" alt="UPI QR code"
              style="width:64px;height:64px;border-radius:14px;object-fit:cover;background:var(--surface);border:1px solid var(--border); ${s.upiQrUrl ? '' : 'display:none;'}" />
            <div id="upi-qr-placeholder" style="width:64px;height:64px;border-radius:14px;background:var(--navy-50);display:${s.upiQrUrl ? 'none' : 'flex'};align-items:center;justify-content:center;color:var(--navy-400);border:1px dashed var(--border-strong);">
              <i class="bi bi-qr-code" style="font-size:22px;"></i>
            </div>
            <div>
              <input type="file" id="upi-qr-file-input" accept="image/png,image/jpeg,image/webp" class="sr-only" />
              <button type="button" class="btn btn--outline btn--sm" id="upi-qr-upload-btn">Upload QR</button>
              <div class="hint" id="upi-qr-upload-status" style="margin-top:6px;"></div>
            </div>
          </div>
        </div>
        <div class="field">
          <label for="gstNumber">GST Number</label>
          <input class="input" id="gstNumber" name="gstNumber" value="${escapeAttr(s.gstNumber)}" style="text-transform:uppercase;" />
          <div class="error" data-error="gstNumber"></div>
        </div>
      </div>
    </div>`;
}

function renderOperationsTab(s) {
  return `
    <div class="card">
      <h3 style="margin-bottom:20px;">Operations</h3>
      <div class="form-grid">
        <div class="field">
          <label for="checkInTime">Default Check-in Time</label>
          <input class="input" id="checkInTime" name="checkInTime" type="time" value="${escapeAttr(s.checkInTime)}" />
        </div>
        <div class="field">
          <label for="checkOutTime">Default Check-out Time</label>
          <input class="input" id="checkOutTime" name="checkOutTime" type="time" value="${escapeAttr(s.checkOutTime)}" />
        </div>
        <div class="field">
          <label for="taxPercent">Tax (%)</label>
          <input class="input" id="taxPercent" name="taxPercent" type="number" min="0" step="0.01" value="${escapeAttr(s.taxPercent)}" />
          <div class="error" data-error="taxPercent"></div>
        </div>
        <div class="field field--full">
          <label for="cancellationPolicy">Cancellation Policy</label>
          <textarea class="textarea" id="cancellationPolicy" name="cancellationPolicy" rows="5">${escapeHtml(s.cancellationPolicy)}</textarea>
          <div class="hint">Shown on invoices and pre-booking confirmations.</div>
        </div>
        <div class="field field--full">
          <label for="invoiceFooter">Invoice Footer</label>
          <textarea class="textarea" id="invoiceFooter" name="invoiceFooter" rows="3">${escapeHtml(s.invoiceFooter)}</textarea>
          <div class="hint">Printed at the bottom of invoices/receipts (e.g. "Thank you for staying with us").</div>
        </div>
      </div>
    </div>`;
}

function renderRoomPricesTab() {
  return `
    <div class="card">
      <h3 style="margin-bottom:8px;">Room Prices</h3>
      <p class="hint" style="margin-bottom:16px;">
        Changing a price here only affects future bookings — a booking already made keeps the price it was created with.
      </p>
      <div id="room-prices-list"><div class="skeleton" style="height:120px;"></div></div>
    </div>`;
}

function renderBackupTab() {
  return `
    <div class="card">
      <h3 style="margin-bottom:8px;">Backup & Restore</h3>
      <p style="color:var(--text-secondary); font-size:var(--fs-sm); margin-bottom:20px;">
        Export a complete snapshot of every sheet (Rooms, Bookings, Customers, Partners, Expenses,
        Payments, Invoices, Settings) as a JSON file, or restore from a previously exported file.
      </p>
      <div style="display:flex; gap:12px; flex-wrap:wrap;">
        <button type="button" class="btn btn--primary" id="export-backup-btn">
          <i class="bi bi-download"></i> Export Backup
        </button>
        <button type="button" class="btn btn--outline" id="restore-backup-btn">
          <i class="bi bi-upload"></i> Restore from File
        </button>
        <input type="file" id="restore-file-input" accept="application/json" class="sr-only" />
      </div>
      <div id="backup-status" class="hint" style="margin-top:14px;"></div>
    </div>`;
}

/* ---------------- Tab switching ---------------- */

function wireTabs(container) {
  const tabButtons = container.querySelectorAll('.settings-tabs__item');
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      tabButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
      container.querySelectorAll('.settings-panel').forEach((panel) => {
        panel.classList.toggle('is-active', panel.dataset.panel === tab);
      });
      if (tab === 'room-prices' && !roomPricesLoaded) {
        roomPricesLoaded = true;
        loadRoomPrices(container);
      }
    });
  });
}

async function loadRoomPrices(container) {
  const region = container.querySelector('#room-prices-list');
  try {
    const rooms = await getRooms({ includeInactive: false });
    if (rooms.length === 0) {
      region.innerHTML = `<p class="hint">No rooms yet — add rooms in the Rooms page first.</p>`;
      return;
    }
    region.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Room</th><th>Default Price</th><th>Weekend Price</th><th></th></tr></thead>
          <tbody>
            ${rooms.map((r) => `
              <tr data-room-id="${r.roomId}">
                <td data-label="Room">${escapeHtml(r.roomNumber)} — ${escapeHtml(r.roomName)}</td>
                <td data-label="Default Price"><input class="input room-price-default" type="number" min="0" value="${r.defaultPrice}" style="max-width:120px;" /></td>
                <td data-label="Weekend Price"><input class="input room-price-weekend" type="number" min="0" value="${r.weekendPrice}" style="max-width:120px;" /></td>
                <td data-label=""><button type="button" class="btn btn--outline btn--sm room-price-save-btn">Save</button></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;

    region.querySelectorAll('.room-price-save-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = btn.closest('tr');
        const roomId = row.dataset.roomId;
        const defaultPrice = row.querySelector('.room-price-default').value;
        const weekendPrice = row.querySelector('.room-price-weekend').value;

        btn.disabled = true;
        try {
          await updateRoom({ roomId, defaultPrice, weekendPrice });
          toast.success('Room price updated. Only future bookings are affected.');
        } catch (err) {
          toast.error(err.message || 'Could not update room price.');
        } finally {
          btn.disabled = false;
        }
      });
    });
  } catch (err) {
    region.innerHTML = `<p class="hint">Could not load rooms: ${escapeHtml(err.message || 'unknown error')}</p>`;
  }
}

/* ---------------- Form (Business + Operations) ---------------- */

function wireForm(container) {
  const form = container.querySelector('#settings-form');
  const saveBar = container.querySelector('#settings-save-bar');

  form.addEventListener('input', (e) => {
    const { name, value } = e.target;
    if (!name) return;
    formState[name] = value;
    isDirty = true;
    saveBar.style.display = 'flex';
  });

  container.querySelector('#settings-discard-btn').addEventListener('click', () => {
    settingsController.mount(container.closest('#app-main') || container);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errors = runValidation(formState, VALIDATION_SCHEMA);

    container.querySelectorAll('[data-error]').forEach((el) => (el.textContent = ''));
    container.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));

    const errorKeys = Object.keys(errors);
    if (errorKeys.length > 0) {
      errorKeys.forEach((key) => {
        const errorEl = container.querySelector(`[data-error="${key}"]`);
        const inputEl = container.querySelector(`[name="${key}"]`);
        if (errorEl) errorEl.textContent = errors[key];
        if (inputEl) inputEl.classList.add('is-invalid');
      });
      toast.error('Please fix the highlighted fields.');
      return;
    }

    const saveBtn = container.querySelector('#settings-save-btn');
    saveBtn.disabled = true;
    saveBtn.innerHTML = `<i class="bi bi-arrow-repeat"></i> Saving…`;

    try {
      const saved = await updateSettings(formState);
      formState = { ...formState, ...saved };
      store.set('settings', formState);
      isDirty = false;
      saveBar.style.display = 'none';
      toast.success('Settings saved.');
    } catch (err) {
      toast.error(err.message || 'Could not save settings.');
    } finally {
      saveBtn.disabled = false;
      saveBtn.innerHTML = `<i class="bi bi-check-lg"></i> Save Changes`;
    }
  });

  wireLogoUpload(container);
  wireUpiQrUpload(container);
}

function wireLogoUpload(container) {
  const fileInput = container.querySelector('#logo-file-input');
  const uploadBtn = container.querySelector('#logo-upload-btn');
  const statusEl = container.querySelector('#logo-upload-status');
  const preview = container.querySelector('#logo-preview');
  const placeholder = container.querySelector('#logo-placeholder');

  uploadBtn.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error('Logo must be under 2MB.');
      return;
    }

    statusEl.textContent = 'Uploading…';
    uploadBtn.disabled = true;

    try {
      const base64Data = await fileToBase64(file);
      const result = await uploadLogo({
        base64Data,
        fileName: file.name,
        mimeType: file.type
      });

      formState.logoUrl = result.logoUrl;
      preview.src = result.logoUrl;
      preview.style.display = 'block';
      placeholder.style.display = 'none';
      statusEl.textContent = 'Logo uploaded. Click "Save Changes" is not needed — logo saves immediately.';
      toast.success('Logo uploaded.');
    } catch (err) {
      statusEl.textContent = '';
      toast.error(err.message || 'Logo upload failed.');
    } finally {
      uploadBtn.disabled = false;
      fileInput.value = '';
    }
  });
}

function wireUpiQrUpload(container) {
  const fileInput = container.querySelector('#upi-qr-file-input');
  const uploadBtn = container.querySelector('#upi-qr-upload-btn');
  const statusEl = container.querySelector('#upi-qr-upload-status');
  const preview = container.querySelector('#upi-qr-preview');
  const placeholder = container.querySelector('#upi-qr-placeholder');

  uploadBtn.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error('QR image must be under 2MB.');
      return;
    }

    statusEl.textContent = 'Uploading…';
    uploadBtn.disabled = true;

    try {
      const base64Data = await fileToBase64(file);
      const result = await uploadUpiQr({
        base64Data,
        fileName: file.name,
        mimeType: file.type
      });

      formState.upiQrUrl = result.upiQrUrl;
      preview.src = result.upiQrUrl;
      preview.style.display = 'block';
      placeholder.style.display = 'none';
      statusEl.textContent = 'QR uploaded and saved.';
      toast.success('UPI QR uploaded.');
    } catch (err) {
      statusEl.textContent = '';
      toast.error(err.message || 'QR upload failed.');
    } finally {
      uploadBtn.disabled = false;
      fileInput.value = '';
    }
  });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      // strip the "data:image/png;base64," prefix — backend expects raw base64
      const result = reader.result;
      const commaIndex = result.indexOf(',');
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

/* ---------------- Backup & Restore ---------------- */

function wireBackup(container) {
  const exportBtn = container.querySelector('#export-backup-btn');
  const restoreBtn = container.querySelector('#restore-backup-btn');
  const restoreInput = container.querySelector('#restore-file-input');
  const statusEl = container.querySelector('#backup-status');

  exportBtn.addEventListener('click', async () => {
    exportBtn.disabled = true;
    statusEl.textContent = 'Preparing backup…';
    try {
      const data = await exportBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `mmm-cottage-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      statusEl.textContent = 'Backup downloaded.';
      toast.success('Backup exported.');
    } catch (err) {
      statusEl.textContent = '';
      toast.error(err.message || 'Backup export failed.');
    } finally {
      exportBtn.disabled = false;
    }
  });

  restoreBtn.addEventListener('click', () => restoreInput.click());

  restoreInput.addEventListener('change', async () => {
    const file = restoreInput.files[0];
    if (!file) return;

    const confirmed = window.confirm(
      'Restoring will overwrite current data in every sheet with the contents of this backup file. This cannot be undone. Continue?'
    );
    if (!confirmed) {
      restoreInput.value = '';
      return;
    }

    statusEl.textContent = 'Restoring…';
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await restoreBackup(parsed);
      statusEl.textContent = 'Restore complete. Reloading settings…';
      toast.success('Backup restored.');
      settingsController.mount(container.closest('#app-main') || container);
    } catch (err) {
      statusEl.textContent = '';
      toast.error(err.message || 'Restore failed. Check the file and try again.');
    } finally {
      restoreInput.value = '';
    }
  });
}

/* ---------------- helpers ---------------- */

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(str = '') {
  return escapeHtml(str).replace(/"/g, '&quot;');
}
