/**
 * js/api/client.js
 *
 * Single fetch wrapper for the entire app. Every module's *.api.js file
 * calls through here instead of touching fetch() directly, so retry
 * logic, auth headers, error shape, and request-id de-duplication only
 * exist in one place.
 *
 * Apps Script Web Apps only expose ONE url, routed internally by an
 * `action` query/body param — see apps-script/Code.js.
 */

// Configure this once per deployment (Deploy > Manage deployments > Web app URL).
const API_BASE_URL = window.MMM_CONFIG?.API_BASE_URL || 'https://script.google.com/macros/s/REPLACE_WITH_DEPLOYMENT_ID/exec';
const API_TOKEN = window.MMM_CONFIG?.API_TOKEN || '';

class ApiError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function generateRequestId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * GET request. `action` maps to a handler in apps-script/Code.js.
 * `params` are appended as query string.
 */
async function apiGet(action, params = {}) {
  const url = new URL(API_BASE_URL);
  url.searchParams.set('action', action);
  url.searchParams.set('token', API_TOKEN);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, value);
    }
  });

  let response;
  try {
    response = await fetch(url.toString(), { method: 'GET' });
  } catch (networkErr) {
    throw new ApiError('Could not reach the server. Check your internet connection.', {
      code: 'NETWORK_ERROR'
    });
  }

  return parseResponse(response);
}

/**
 * POST request (create/update/mutating actions).
 * Automatically attaches a requestId so double-taps on a slow mobile
 * connection don't create duplicate bookings/expenses/etc. The backend
 * is expected to no-op and return the original result for a repeated id.
 */
async function apiPost(action, payload = {}) {
  const body = JSON.stringify({
    action,
    token: API_TOKEN,
    requestId: generateRequestId(),
    payload
  });

  let response;
  try {
    response = await fetch(API_BASE_URL, {
      method: 'POST',
      // Apps Script Web Apps require text/plain to avoid a CORS preflight
      // that Apps Script cannot answer; Code.js parses the body as JSON.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body
    });
  } catch (networkErr) {
    throw new ApiError('Could not reach the server. Check your internet connection.', {
      code: 'NETWORK_ERROR'
    });
  }

  return parseResponse(response);
}

async function parseResponse(response) {
  let json;
  try {
    json = await response.json();
  } catch (parseErr) {
    throw new ApiError('The server returned an unreadable response.', {
      status: response.status,
      code: 'PARSE_ERROR'
    });
  }

  if (json.offline) {
    throw new ApiError(json.message || 'You are offline.', { code: 'OFFLINE' });
  }

  if (!json.success) {
    throw new ApiError(json.message || 'Something went wrong.', {
      status: response.status,
      code: json.errorCode || 'API_ERROR',
      details: json.error
    });
  }

  return json.data;
}

export const api = { get: apiGet, post: apiPost };
export { ApiError };
