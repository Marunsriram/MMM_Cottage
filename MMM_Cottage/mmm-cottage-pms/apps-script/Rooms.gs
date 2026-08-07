/**
 * Rooms.gs — Room Management backend.
 *
 * Room status shown to the frontend is computed, in priority order:
 *   1. maintenanceStatus === 'Under Maintenance' -> "Maintenance"
 *   2. a booking is CheckedIn for this room (any date) -> "Occupied"
 *   3. a booking is Reserved for this room (any date) -> "Reserved"
 *   4. cleaningStatus === 'Needs Cleaning' -> "Cleaning"
 *   5. otherwise -> "Available"
 * Steps 2-3 are computed by computeLiveRoomStatus_() in Bookings.gs
 * (Module 3) by checking the Bookings sheet — this is the Rooms-side
 * half of the Rooms <-> Bookings integration described in the
 * architecture doc.
 */

var ROOM_TYPES = ['AC', 'NON-AC'];
var CLEANING_STATUSES = ['Clean', 'Needs Cleaning'];
var MAINTENANCE_STATUSES = ['Operational', 'Under Maintenance'];

function computeRoomOverallStatus_(room) {
  if (room.maintenanceStatus === 'Under Maintenance') return 'Maintenance';

  // computeLiveRoomStatus_ lives in Bookings.gs. Apps Script merges every
  // .gs file in the project into one global scope at runtime, so this
  // works regardless of file load order — guarded anyway in case
  // Bookings.gs is ever removed from the project.
  var liveStatus = (typeof computeLiveRoomStatus_ === 'function')
    ? computeLiveRoomStatus_(room.roomId)
    : null;

  if (liveStatus === 'Occupied') return 'Occupied';
  if (liveStatus === 'Reserved') return 'Reserved';

  if (room.cleaningStatus === 'Needs Cleaning') return 'Cleaning';
  return 'Available';
}

function decorateRoom_(room) {
  room.status = computeRoomOverallStatus_(room);
  room.capacity = Number(room.capacity) || 0;
  room.defaultPrice = Number(room.defaultPrice) || 0;
  room.weekendPrice = Number(room.weekendPrice) || 0;
  room.extraPersonCharge = Number(room.extraPersonCharge) || 0;
  room.isActive = room.isActive === true || room.isActive === 'true' || room.isActive === '';
  return room;
}

function handleGetRooms(params) {
  var includeInactive = params.includeInactive === 'true';
  var rooms = readAllRows_(SHEET_NAMES.ROOMS)
    .filter(function (r) { return includeInactive ? true : r.isActive !== false && r.isActive !== 'false'; })
    .map(decorateRoom_)
    .sort(function (a, b) { return String(a.roomNumber).localeCompare(String(b.roomNumber), undefined, { numeric: true }); });

  return successResponse_(rooms);
}

function validateRoomPayload_(payload, isCreate) {
  if (!payload.roomNumber || String(payload.roomNumber).trim() === '') {
    return 'Room number is required.';
  }
  if (!payload.roomName || String(payload.roomName).trim() === '') {
    return 'Room name is required.';
  }
  if (ROOM_TYPES.indexOf(payload.roomType) === -1) {
    return 'Room type must be AC or NON-AC.';
  }
  if (payload.capacity === undefined || Number(payload.capacity) <= 0) {
    return 'Capacity must be a positive number.';
  }
  if (payload.defaultPrice === undefined || Number(payload.defaultPrice) < 0) {
    return 'Default price must be 0 or more.';
  }
  if (payload.weekendPrice === undefined || Number(payload.weekendPrice) < 0) {
    return 'Weekend price must be 0 or more.';
  }
  if (payload.extraPersonCharge !== undefined && Number(payload.extraPersonCharge) < 0) {
    return 'Extra person charge cannot be negative.';
  }
  if (payload.cleaningStatus && CLEANING_STATUSES.indexOf(payload.cleaningStatus) === -1) {
    return 'Invalid cleaning status.';
  }
  if (payload.maintenanceStatus && MAINTENANCE_STATUSES.indexOf(payload.maintenanceStatus) === -1) {
    return 'Invalid maintenance status.';
  }
  return null;
}

function isRoomNumberTaken_(roomNumber, excludeRoomId) {
  var rooms = readAllRows_(SHEET_NAMES.ROOMS);
  return rooms.some(function (r) {
    return String(r.roomNumber).trim().toLowerCase() === String(roomNumber).trim().toLowerCase()
      && r.roomId !== excludeRoomId
      && r.isActive !== false && r.isActive !== 'false';
  });
}

function handleCreateRoom(payload) {
  var validationError = validateRoomPayload_(payload, true);
  if (validationError) return errorResponse_(validationError, 'VALIDATION_ERROR');

  if (isRoomNumberTaken_(payload.roomNumber, null)) {
    return errorResponse_('Room number "' + payload.roomNumber + '" already exists.', 'DUPLICATE_ROOM_NUMBER');
  }

  var roomId = nextId_('RM', SHEET_NAMES.ROOMS, 'roomId');
  var now = nowIso_();

  var room = {
    roomId: roomId,
    roomNumber: String(payload.roomNumber).trim(),
    roomName: String(payload.roomName).trim(),
    roomType: payload.roomType,
    floor: payload.floor || '',
    capacity: Number(payload.capacity),
    defaultPrice: Number(payload.defaultPrice),
    weekendPrice: Number(payload.weekendPrice),
    extraPersonCharge: Number(payload.extraPersonCharge) || 0,
    roomStatusOverride: '',
    cleaningStatus: payload.cleaningStatus || 'Clean',
    maintenanceStatus: payload.maintenanceStatus || 'Operational',
    description: payload.description || '',
    notes: payload.notes || '',
    isActive: true,
    createdAt: now,
    updatedAt: now
  };

  appendRow_(SHEET_NAMES.ROOMS, room);
  logAudit_('reception', 'CREATE', 'Room', roomId, room);

  return successResponse_(decorateRoom_(room), 'Room created.');
}

function handleUpdateRoom(payload) {
  if (!payload.roomId) return errorResponse_('roomId is required.', 'BAD_REQUEST');

  var existing = findRowByKey_(SHEET_NAMES.ROOMS, 'roomId', payload.roomId);
  if (!existing) return errorResponse_('Room not found.', 'NOT_FOUND');

  var merged = Object.assign({}, existing, payload);
  var validationError = validateRoomPayload_(merged, false);
  if (validationError) return errorResponse_(validationError, 'VALIDATION_ERROR');

  if (payload.roomNumber && isRoomNumberTaken_(payload.roomNumber, payload.roomId)) {
    return errorResponse_('Room number "' + payload.roomNumber + '" already exists.', 'DUPLICATE_ROOM_NUMBER');
  }

  // Pricing changes here only affect the template — Bookings (Module 3)
  // always snapshot pricePerNight at creation time, so past bookings
  // and invoices are never rewritten by this update.
  var patch = {
    roomNumber: payload.roomNumber,
    roomName: payload.roomName,
    roomType: payload.roomType,
    floor: payload.floor,
    capacity: payload.capacity !== undefined ? Number(payload.capacity) : undefined,
    defaultPrice: payload.defaultPrice !== undefined ? Number(payload.defaultPrice) : undefined,
    weekendPrice: payload.weekendPrice !== undefined ? Number(payload.weekendPrice) : undefined,
    extraPersonCharge: payload.extraPersonCharge !== undefined ? Number(payload.extraPersonCharge) : undefined,
    cleaningStatus: payload.cleaningStatus,
    maintenanceStatus: payload.maintenanceStatus,
    description: payload.description,
    notes: payload.notes,
    updatedAt: nowIso_()
  };

  Object.keys(patch).forEach(function (k) { if (patch[k] === undefined) delete patch[k]; });

  var updated = updateRowByKey_(SHEET_NAMES.ROOMS, 'roomId', payload.roomId, patch);
  logAudit_('reception', 'UPDATE', 'Room', payload.roomId, patch);

  return successResponse_(decorateRoom_(updated), 'Room updated.');
}

/** Soft delete — keeps historical bookings/invoices referencing this room intact. */
function handleArchiveRoom(payload) {
  if (!payload.roomId) return errorResponse_('roomId is required.', 'BAD_REQUEST');
  var updated = updateRowByKey_(SHEET_NAMES.ROOMS, 'roomId', payload.roomId, {
    isActive: false,
    updatedAt: nowIso_()
  });
  if (!updated) return errorResponse_('Room not found.', 'NOT_FOUND');
  logAudit_('reception', 'ARCHIVE', 'Room', payload.roomId, {});
  return successResponse_(decorateRoom_(updated), 'Room archived.');
}

function handleRestoreRoom(payload) {
  if (!payload.roomId) return errorResponse_('roomId is required.', 'BAD_REQUEST');
  var updated = updateRowByKey_(SHEET_NAMES.ROOMS, 'roomId', payload.roomId, {
    isActive: true,
    updatedAt: nowIso_()
  });
  if (!updated) return errorResponse_('Room not found.', 'NOT_FOUND');
  logAudit_('reception', 'RESTORE', 'Room', payload.roomId, {});
  return successResponse_(decorateRoom_(updated), 'Room restored.');
}
