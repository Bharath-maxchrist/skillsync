import { API_BASE } from './config.js';
import { getToken } from './auth.js';

/** Calls the FastAPI backend and returns parsed JSON (throws Error with a readable message). */
export async function api(path, { method = 'GET', body } = {}) {
  const token = await getToken();
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;

  let res;
  try {
    res = await fetch(API_BASE + '/api' + path, {
      method, headers, body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the SkillSync server. Is the backend running?');
  }
  if (!res.ok) {
    let msg = res.statusText || 'Request failed';
    try {
      const j = await res.json();
      msg = typeof j.detail === 'string' ? j.detail
        : Array.isArray(j.detail) ? j.detail.map(d => d.msg).join('; ') : msg;
    } catch { /* keep default */ }
    throw new Error(msg);
  }
  return res.json();
}
