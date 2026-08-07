/**
 * js/modules/rooms/rooms.view.js
 * Room Management: card grid, search/filter, add/edit, quick status
 * toggles (cleaning/maintenance), and archive/restore (soft delete).
 */

import { getRooms, archiveRoom, restoreRoom, updateRoom } from './rooms.api.js';
import { openRoomFormModal } from './rooms.form.js';
import { toast } from '../../components/toast.js';
import { formatCurrency, statusBadgeClass } from '../../utils/format.js';

let allRooms = [];
let filters = { search: '', type: 'all', status: 'all', showInactive: false };

export const roomsController = {
  async mount(container) {
    // Reset filters each time the module is entered fresh.
    filters = { search: '', type: 'all', status: 'all', showInactive: false };
    container.innerHTML = renderSkeleton();

    try {
      allRooms = await getRooms({ includeInactive: false });
    } catch (err) {
      container.innerHTML = renderLoadError(err.message);
      container.querySelector('#rooms-retry-btn')?.addEventListener('click', () => roomsController.mount(container));
      return () => {};
    }

    container.innerHTML = renderPage();
    wirePage(container);

    return () => {};
  }
};

function renderSkeleton() {
  return `
    <div class="page-header"><div><h1>Rooms</h1><p>Manage room inventory, pricing, and status.</p></div></div>
    <div class="nav-card-grid">
      ${Array.from({ length: 6 }).map(() => `<div class="skeleton" style="height:150px;border-radius:20px;"></div>`).join('')}
    </div>`;
}

function renderLoadError(message) {
  return `
    <div class="page-header"><h1>Rooms</h1></div>
    <div class="state-panel card">
      <i class="bi bi-exclamation-triangle"></i>
      <h3>Couldn't load rooms</h3>
      <p>${escapeHtml(message)}</p>
      <button class="btn btn--primary" id="rooms-retry-btn" style="margin-top:16px;">Try again</button>
    </div>`;
}

function renderPage() {
  return `
    <div class="page-header">
      <div>
        <h1>Rooms</h1>
        <p>${allRooms.length} room${allRooms.length === 1 ? '' : 's'} · manage inventory, pricing, and status.</p>
      </div>
      <button class="btn btn--primary" id="add-room-btn"><i class="bi bi-plus-lg"></i> Add Room</button>
    </div>

    <div class="card" style="margin-bottom:20px; display:flex; gap:16px; flex-wrap:wrap; align-items:flex-end;">
      <div class="field" style="min-width:220px; flex:1;">
        <label for="room-search">Search</label>
        <input class="input" id="room-search" placeholder="Room number or name…" />
      </div>
      <div class="field">
        <label for="room-filter-type">Type</label>
        <select class="select" id="room-filter-type">
          <option value="all">All Types</option>
          <option value="AC">AC</option>
          <option value="NON-AC">NON AC</option>
        </select>
      </div>
      <div class="field">
        <label for="room-filter-status">Status</label>
        <select class="select" id="room-filter-status">
          <option value="all">All Status</option>
          <option value="Available">Available</option>
          <option value="Cleaning">Cleaning</option>
          <option value="Maintenance">Maintenance</option>
        </select>
      </div>
      <label style="display:flex; align-items:center; gap:8px; font-size:var(--fs-sm); color:var(--text-secondary); padding-bottom:11px;">
        <input type="checkbox" id="room-filter-inactive" /> Show archived
      </label>
    </div>

    <div id="rooms-grid"></div>
  `;
}

function applyFilters(rooms) {
  return rooms.filter((r) => {
    if (!filters.showInactive && r.isActive === false) return false;
    if (filters.showInactive && r.isActive !== false) return false;
    if (filters.type !== 'all' && r.roomType !== filters.type) return false;
    if (filters.status !== 'all' && r.status !== filters.status) return false;
    if (filters.search) {
      const q = filters.search.toLowerCase();
      const haystack = `${r.roomNumber} ${r.roomName}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

function renderGrid(container) {
  const grid = container.querySelector('#rooms-grid');
  const rooms = applyFilters(allRooms);

  if (rooms.length === 0) {
    grid.innerHTML = `
      <div class="state-panel card">
        <i class="bi bi-door-closed"></i>
        <h3>No rooms match your filters</h3>
        <p>Try clearing the search or filters, or add a new room.</p>
      </div>`;
    return;
  }

  grid.innerHTML = `
    <div class="nav-card-grid" style="grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));">
      ${rooms.map(renderRoomCard).join('')}
    </div>`;

  wireCardActions(container);
}

function renderRoomCard(room) {
  const badgeClass = statusBadgeClass(room.status);
  const archived = room.isActive === false;

  return `
    <div class="card" data-room-id="${room.roomId}" style="display:flex; flex-direction:column; gap:12px; ${archived ? 'opacity:0.6;' : ''}">
      <div style="display:flex; justify-content:space-between; align-items:flex-start;">
        <div>
          <div style="font-size:var(--fs-lg); font-weight:800;">${escapeHtml(room.roomNumber)}</div>
          <div style="font-size:var(--fs-sm); color:var(--text-secondary);">${escapeHtml(room.roomName)}</div>
        </div>
        <span class="badge ${badgeClass}">${room.status}</span>
      </div>

      <div style="display:flex; gap:14px; font-size:var(--fs-xs); color:var(--text-secondary); flex-wrap:wrap;">
        <span><i class="bi bi-snow2"></i> ${room.roomType}</span>
        <span><i class="bi bi-people"></i> ${room.capacity} guests</span>
        ${room.floor ? `<span><i class="bi bi-building"></i> ${escapeHtml(room.floor)}</span>` : ''}
      </div>

      <div style="display:flex; justify-content:space-between; align-items:baseline; padding-top:8px; border-top:1px solid var(--border);">
        <div>
          <div style="font-weight:700; font-size:var(--fs-base);">${formatCurrency(room.defaultPrice)}<span style="font-weight:400; color:var(--text-muted); font-size:var(--fs-xs);">/night</span></div>
          <div style="font-size:var(--fs-xs); color:var(--text-muted);">Weekend: ${formatCurrency(room.weekendPrice)}</div>
        </div>
      </div>

      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        ${archived ? `
          <button class="btn btn--secondary btn--sm restore-room-btn" data-room-id="${room.roomId}" style="flex:1;">
            <i class="bi bi-arrow-counterclockwise"></i> Restore
          </button>
        ` : `
          <button class="btn btn--outline btn--sm edit-room-btn" data-room-id="${room.roomId}" style="flex:1;">
            <i class="bi bi-pencil"></i> Edit
          </button>
          <button class="btn btn--secondary btn--sm toggle-cleaning-btn" data-room-id="${room.roomId}" title="Toggle cleaning status">
            <i class="bi bi-stars"></i>
          </button>
          <button class="btn btn--secondary btn--sm toggle-maintenance-btn" data-room-id="${room.roomId}" title="Toggle maintenance status">
            <i class="bi bi-tools"></i>
          </button>
          <button class="btn btn--danger btn--sm archive-room-btn" data-room-id="${room.roomId}" title="Archive room">
            <i class="bi bi-archive"></i>
          </button>
        `}
      </div>
    </div>`;
}

function wirePage(container) {
  renderGrid(container);

  const searchInput = container.querySelector('#room-search');
  const typeSelect = container.querySelector('#room-filter-type');
  const statusSelect = container.querySelector('#room-filter-status');
  const inactiveCheckbox = container.querySelector('#room-filter-inactive');

  let searchDebounce;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      filters.search = searchInput.value.trim();
      renderGrid(container);
    }, 200);
  });

  typeSelect.addEventListener('change', () => {
    filters.type = typeSelect.value;
    renderGrid(container);
  });

  statusSelect.addEventListener('change', () => {
    filters.status = statusSelect.value;
    renderGrid(container);
  });

  inactiveCheckbox.addEventListener('change', async () => {
    filters.showInactive = inactiveCheckbox.checked;
    try {
      allRooms = await getRooms({ includeInactive: filters.showInactive });
    } catch (err) {
      toast.error(err.message || 'Could not load rooms.');
      inactiveCheckbox.checked = !filters.showInactive;
      filters.showInactive = !filters.showInactive;
      return;
    }
    renderGrid(container);
  });

  container.querySelector('#add-room-btn').addEventListener('click', () => {
    openRoomFormModal({
      onSaved: (savedRoom) => {
        allRooms.push(savedRoom);
        renderGrid(container);
      }
    });
  });
}

function wireCardActions(container) {
  container.querySelectorAll('.edit-room-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const room = allRooms.find((r) => r.roomId === btn.dataset.roomId);
      openRoomFormModal({
        room,
        onSaved: (saved) => {
          allRooms = allRooms.map((r) => (r.roomId === saved.roomId ? saved : r));
          renderGrid(container);
        }
      });
    });
  });

  container.querySelectorAll('.toggle-cleaning-btn').forEach((btn) => {
    btn.addEventListener('click', () => quickToggle(container, btn.dataset.roomId, 'cleaningStatus', ['Clean', 'Needs Cleaning']));
  });

  container.querySelectorAll('.toggle-maintenance-btn').forEach((btn) => {
    btn.addEventListener('click', () => quickToggle(container, btn.dataset.roomId, 'maintenanceStatus', ['Operational', 'Under Maintenance']));
  });

  container.querySelectorAll('.archive-room-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const room = allRooms.find((r) => r.roomId === btn.dataset.roomId);
      if (!window.confirm(`Archive room ${room.roomNumber}? It will be hidden from booking forms but historical data is preserved.`)) return;
      try {
        await archiveRoom(room.roomId);
        allRooms = allRooms.filter((r) => r.roomId !== room.roomId);
        renderGrid(container);
        toast.success(`Room ${room.roomNumber} archived.`);
      } catch (err) {
        toast.error(err.message || 'Could not archive room.');
      }
    });
  });

  container.querySelectorAll('.restore-room-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const room = allRooms.find((r) => r.roomId === btn.dataset.roomId);
      try {
        const restored = await restoreRoom(room.roomId);
        allRooms = allRooms.map((r) => (r.roomId === restored.roomId ? restored : r));
        renderGrid(container);
        toast.success(`Room ${room.roomNumber} restored.`);
      } catch (err) {
        toast.error(err.message || 'Could not restore room.');
      }
    });
  });
}

async function quickToggle(container, roomId, field, cycle) {
  const room = allRooms.find((r) => r.roomId === roomId);
  if (!room) return;
  const currentIndex = cycle.indexOf(room[field]);
  const nextValue = cycle[(currentIndex + 1) % cycle.length];

  try {
    const updated = await updateRoom({ roomId, [field]: nextValue });
    allRooms = allRooms.map((r) => (r.roomId === updated.roomId ? updated : r));
    renderGrid(container);
    toast.success(`${room.roomNumber} marked "${nextValue}".`);
  } catch (err) {
    toast.error(err.message || 'Could not update room status.');
  }
}

function escapeHtml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
