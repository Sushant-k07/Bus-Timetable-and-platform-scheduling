// api.js: the one place the screens talk to the backend REST API.
// Adds the login token to every request and turns error responses
// ({ error, message }) into ApiError objects the screens can show.

// ApiError: a failed request. status 0 means the server could not be reached
// (no network, backend stopped), which the conductor's offline queue uses.
export class ApiError extends Error {
  constructor(status, code, message, field = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

let token = null;
let onUnauthorized = () => {};

// setToken: remembers the login token for later requests (null = logged out).
export function setToken(value) {
  token = value;
}

// getToken: the current token (the WebSocket needs it in its URL).
export function getToken() {
  return token;
}

// setUnauthorizedHandler: what to do when the server says 401 (token expired):
// the auth layer logs the user out.
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

// api: one request. Returns the parsed JSON body, or throws ApiError.
export async function api(method, path, body) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  let res;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your connection.');
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    // A 5xx without our JSON error body comes from a proxy in front of the
    // backend (e.g. the Vite dev proxy answers 500 when the backend is
    // stopped): treat it as "not reachable", so the conductor's outbox keeps
    // the action and retries instead of dropping it.
    if (res.status >= 500 && !data?.error) throw new ApiError(0, 'NETWORK', 'The server is not reachable right now.');
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiError(res.status, data?.error ?? 'ERROR', data?.message ?? `Request failed (${res.status})`, data?.field ?? null);
  }
  return data;
}

// Short forms for the common methods.
export const get = (path) => api('GET', path);
export const post = (path, body) => api('POST', path, body ?? {});
export const patch = (path, body) => api('PATCH', path, body);
