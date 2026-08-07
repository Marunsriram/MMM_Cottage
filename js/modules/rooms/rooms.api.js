/**
 * js/modules/rooms/rooms.api.js
 * Talks to apps-script/Rooms.gs via the shared API client.
 */

import { api } from '../../api/client.js';

export function getRooms({ includeInactive = false } = {}) {
  return api.get('getRooms', { includeInactive: includeInactive ? 'true' : 'false' });
}

export function createRoom(room) {
  return api.post('createRoom', room);
}

export function updateRoom(room) {
  return api.post('updateRoom', room);
}

export function archiveRoom(roomId) {
  return api.post('archiveRoom', { roomId });
}

export function restoreRoom(roomId) {
  return api.post('restoreRoom', { roomId });
}
